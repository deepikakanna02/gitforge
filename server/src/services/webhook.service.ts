import crypto from 'crypto';
import dns from 'dns';
import http from 'http';
import https from 'https';
import net from 'net';
import mongoose from 'mongoose';
import { Webhook, WebhookDelivery, IWebhook, WebhookEvent } from '@models/Webhook.model';
import { Repository } from '@models/Repository.model';
import { User } from '@models/User.model';
import type { EventPayload, EventType } from '@models/Event.model';
import { ApiError } from '@utils/ApiError';
import { env } from '@config/env';
import { logger } from '@config/logger';

type Id = mongoose.Types.ObjectId | string;

const TIMEOUT_MS = 10_000;
const RESPONSE_LIMIT = 4096;
const KEEP_DELIVERIES = 50;
export const MAX_HOOKS_PER_REPO = 20;

/* ------------------------------------------------------------------ network safety */

// Addresses a webhook must never reach: this machine, private networks, link-local
// (including cloud metadata at 169.254.169.254), carrier NAT, multicast and reserved ranges.
const blocked = new net.BlockList();
for (const [net4, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
] as const) blocked.addSubnet(net4, prefix, 'ipv4');
for (const [net6, prefix] of [['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) {
  blocked.addSubnet(net6, prefix, 'ipv6');
}

/** Local and private addresses are refused unless WEBHOOK_ALLOW_PRIVATE=true (for local development). */
const allowPrivate = () => process.env.WEBHOOK_ALLOW_PRIVATE === 'true';

export function isBlockedAddress(address: string): boolean {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isBlockedAddress(mapped[1]);
  const family = net.isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) return blocked.check(address, 'ipv6');
  return true;
}

/** Check a URL before saving it. Hostnames are checked again, after DNS, on every delivery. */
export function assertDeliverableUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw ApiError.unprocessable('Enter a full URL, like https://example.com/hooks');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw ApiError.unprocessable('Webhook URLs must start with https:// or http://');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate() && (host === 'localhost' || host.endsWith('.localhost') || (net.isIP(host) && isBlockedAddress(host)))) {
    throw ApiError.unprocessable('That address is on a private network, which webhooks can\'t reach');
  }
  return url;
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

/** DNS lookup that refuses private addresses, so a public name can't point a delivery inside the network. */
function guardedLookup(hostname: string, options: dns.LookupOptions, callback: LookupCb) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '');
    const list = addresses as dns.LookupAddress[];
    if (!allowPrivate() && list.some((a) => isBlockedAddress(a.address))) {
      return callback(Object.assign(new Error(`${hostname} resolves to a private address`), { code: 'EBLOCKED' }), '');
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

interface SendResult {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  error?: string;
  durationMs: number;
}

/** POST once. No redirects are followed and the response is read only up to 4 KB. */
function send(rawUrl: string, headers: Record<string, string>, body: string): Promise<SendResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    let url: URL;
    try {
      url = assertDeliverableUrl(rawUrl);
    } catch (err) {
      resolve({ error: (err as Error).message, durationMs: 0 });
      return;
    }
    const lib = url.protocol === 'https:' ? https : http;
    let settled = false;
    const finish = (r: Omit<SendResult, 'durationMs'>) => {
      if (settled) return;
      settled = true;
      resolve({ ...r, durationMs: Date.now() - started });
    };
    const req = lib.request(
      url,
      { method: 'POST', headers: { ...headers, 'Content-Length': String(Buffer.byteLength(body)) }, lookup: guardedLookup as never },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const done = () =>
          finish({
            status: res.statusCode ?? 0,
            headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v ?? '')])),
            body: Buffer.concat(chunks).toString('utf8').slice(0, RESPONSE_LIMIT),
          });
        res.on('data', (c: Buffer) => {
          if (size < RESPONSE_LIMIT) chunks.push(c);
          size += c.length;
          if (size >= RESPONSE_LIMIT) { done(); res.destroy(); }
        });
        res.on('end', done);
        res.on('error', done);
      }
    );
    req.setTimeout(TIMEOUT_MS, () => req.destroy(Object.assign(new Error(`No response within ${TIMEOUT_MS / 1000} seconds`), { code: 'ETIMEDOUT' })));
    req.on('error', (err: NodeJS.ErrnoException) => {
      const reason = err.code === 'EBLOCKED' ? err.message
        : err.code === 'ENOTFOUND' ? `Couldn't find ${url.hostname}`
        : err.code === 'ECONNREFUSED' ? 'The server refused the connection'
        : err.message;
      finish({ error: reason });
    });
    req.end(body);
  });
}

/* ------------------------------------------------------------------ delivery */

export const sign = (secret: string, body: string) => `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;

/** Deliveries in flight, so tests (and a graceful shutdown) can wait for them. */
const inFlight = new Set<Promise<unknown>>();
export const flushWebhooks = () => Promise.allSettled([...inFlight]);
function track<T>(p: Promise<T>): Promise<T> {
  inFlight.add(p);
  p.finally(() => inFlight.delete(p)).catch(() => undefined);
  return p;
}

async function deliver(hook: Pick<IWebhook, '_id' | 'repository' | 'url' | 'secret'>, event: string, action: string | undefined, body: string, redelivery = false) {
  const guid = crypto.randomUUID();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'GitForge-Hookshot/1',
    'X-GitForge-Event': event,
    'X-GitForge-Delivery': guid,
    'X-GitForge-Hook-ID': hook._id.toString(),
  };
  if (hook.secret) headers['X-GitForge-Signature-256'] = sign(hook.secret, body);

  const result = await send(hook.url, headers, body);
  const ok = !result.error && !!result.status && result.status >= 200 && result.status < 300;
  const delivery = await WebhookDelivery.create({
    webhook: hook._id,
    repository: hook.repository,
    guid,
    event,
    action,
    redelivery,
    request: { url: hook.url, headers, body },
    response: result.status ? { status: result.status, headers: result.headers ?? {}, body: result.body ?? '' } : undefined,
    ok,
    error: result.error,
    durationMs: result.durationMs,
  });
  await Webhook.updateOne({ _id: hook._id }, { $set: { lastResponse: { status: result.status ?? null, ok, error: result.error, at: new Date() } } });

  const stale = await WebhookDelivery.find({ webhook: hook._id }).sort({ createdAt: -1, _id: -1 }).skip(KEEP_DELIVERIES).select('_id').lean();
  if (stale.length) await WebhookDelivery.deleteMany({ _id: { $in: stale.map((d) => d._id) } });
  return delivery;
}

/* ------------------------------------------------------------------ payloads */

/** Which webhook event and action an activity event becomes. */
function classify(type: EventType): { event: WebhookEvent; action: string } | null {
  if (type === 'push') return { event: 'push', action: 'pushed' };
  if (type === 'branch_created') return { event: 'branch', action: 'created' };
  if (type === 'branch_deleted') return { event: 'branch', action: 'deleted' };
  if (type.startsWith('issue_')) return { event: 'issues', action: type.slice(6) };
  if (type.startsWith('pr_')) return { event: 'pull_request', action: type.slice(3) };
  if (type === 'release_published') return { event: 'release', action: 'published' };
  if (type === 'starred') return { event: 'star', action: 'created' };
  if (type === 'repo_forked') return { event: 'fork', action: 'created' };
  return null; // repo_created: the repository can't have webhooks yet
}

const webUrl = (path: string) => `${env.CLIENT_URL.replace(/\/+$/, '')}/${path}`;

function details(event: WebhookEvent, fullName: string, p: EventPayload, forkee?: { fullName: string }) {
  switch (event) {
    case 'push':
      return { ref: p.branch, after: p.sha, head_commit: p.sha ? { id: p.sha, message: p.message, url: webUrl(`${fullName}/commit/${p.sha}`) } : null };
    case 'branch':
      return { ref: p.branch };
    case 'issues':
      return { issue: { number: p.number, title: p.title, html_url: webUrl(`${fullName}/issues/${p.number}`) } };
    case 'pull_request':
      return { pull_request: { number: p.number, title: p.title, html_url: webUrl(`${fullName}/pull/${p.number}`), ...(p.branch && { base: p.branch }) } };
    case 'release':
      return { release: { tag_name: p.branch, name: p.title, html_url: webUrl(`${fullName}/releases/tag/${p.branch}`) } };
    case 'fork':
      return { forkee: forkee ? { full_name: forkee.fullName, html_url: webUrl(forkee.fullName) } : null };
    default:
      return {};
  }
}

/**
 * Send an activity event to the repository's matching webhooks. Never throws and never delays
 * the request that caused it: deliveries run in the background.
 */
export function dispatchEvent(actor: Id, type: EventType, repository: Id, payload: EventPayload): void {
  const kind = classify(type);
  if (!kind) return;
  track(
    (async () => {
      // A fork is news for the repository that was forked, not for the new copy.
      let targetId: Id = repository;
      let forkee: { fullName: string } | undefined;
      if (kind.event === 'fork') {
        const fork = await Repository.findById(repository).select('fullName forkedFrom').lean();
        if (!fork?.forkedFrom) return;
        targetId = fork.forkedFrom;
        forkee = { fullName: fork.fullName };
      }
      const hooks = await Webhook.find({ repository: targetId, active: true, events: kind.event }).select('+secret').lean();
      if (!hooks.length) return;
      const [repo, sender] = await Promise.all([
        Repository.findById(targetId).select('name fullName isPrivate').lean(),
        User.findById(actor).select('username').lean(),
      ]);
      if (!repo) return;
      const body = JSON.stringify({
        event: kind.event,
        action: kind.action,
        repository: { id: repo._id, name: repo.name, full_name: repo.fullName, private: repo.isPrivate, html_url: webUrl(repo.fullName) },
        sender: sender ? { id: sender._id, username: sender.username, html_url: webUrl(sender.username) } : null,
        ...details(kind.event, repo.fullName, payload, forkee),
        sent_at: new Date().toISOString(),
      });
      await Promise.allSettled(hooks.map((h) => deliver(h, kind.event, kind.action, body)));
    })().catch((err) => logger.warn(`Webhook dispatch for ${type} failed: ${(err as Error).message}`))
  );
}

/* ------------------------------------------------------------------ management */

/** A webhook as the API returns it: everything but the secret. */
const publicHook = <T extends { secret?: string }>(h: T) => {
  const { secret, ...rest } = h;
  return { ...rest, hasSecret: !!secret };
};

export const WebhookService = {
  async list(repoId: Id) {
    const hooks = await Webhook.find({ repository: repoId }).select('+secret').sort({ createdAt: 1 }).lean();
    return hooks.map((h) => publicHook(h));
  },

  async create(repoId: Id, userId: Id, input: { url: string; secret?: string; events: WebhookEvent[]; active?: boolean }) {
    assertDeliverableUrl(input.url);
    if ((await Webhook.countDocuments({ repository: repoId })) >= MAX_HOOKS_PER_REPO) {
      throw ApiError.unprocessable(`A repository can have up to ${MAX_HOOKS_PER_REPO} webhooks`);
    }
    const hook = await Webhook.create({ repository: repoId, createdBy: userId, url: input.url, secret: input.secret ?? '', events: input.events, active: input.active ?? true });
    // Say hello, like a real delivery, so the receiver can be checked straight away.
    if (hook.active) track(this.ping(repoId, hook._id.toString()).catch(() => undefined));
    return publicHook(hook.toObject());
  },

  async get(repoId: Id, hookId: string) {
    if (!mongoose.isValidObjectId(hookId)) throw ApiError.notFound('Webhook not found');
    const hook = await Webhook.findOne({ _id: hookId, repository: repoId }).select('+secret');
    if (!hook) throw ApiError.notFound('Webhook not found');
    return hook;
  },

  /** `secret: ''` removes the secret; leaving it out keeps the current one. */
  async update(repoId: Id, hookId: string, input: Partial<{ url: string; secret: string; events: WebhookEvent[]; active: boolean }>) {
    const hook = await this.get(repoId, hookId);
    if (input.url !== undefined) { assertDeliverableUrl(input.url); hook.url = input.url; }
    if (input.secret !== undefined) hook.secret = input.secret;
    if (input.events !== undefined) hook.events = input.events;
    if (input.active !== undefined) hook.active = input.active;
    await hook.save();
    return publicHook(hook.toObject());
  },

  async remove(repoId: Id, hookId: string) {
    const hook = await this.get(repoId, hookId);
    await Promise.all([Webhook.deleteOne({ _id: hook._id }), WebhookDelivery.deleteMany({ webhook: hook._id })]);
  },

  async deliveries(repoId: Id, hookId: string) {
    const hook = await this.get(repoId, hookId);
    return WebhookDelivery.find({ webhook: hook._id }).sort({ createdAt: -1, _id: -1 }).limit(KEEP_DELIVERIES).lean();
  },

  /** Send a test event now and return the result. */
  async ping(repoId: Id, hookId: string) {
    const hook = await this.get(repoId, hookId);
    const repo = await Repository.findById(repoId).select('name fullName isPrivate').lean();
    const body = JSON.stringify({
      event: 'ping',
      zen: 'Roots first, then branches.',
      hook_id: hook._id,
      hook: { url: hook.url, events: hook.events, active: hook.active },
      repository: repo ? { id: repo._id, name: repo.name, full_name: repo.fullName, private: repo.isPrivate, html_url: webUrl(repo.fullName) } : null,
      sent_at: new Date().toISOString(),
    });
    return deliver(hook, 'ping', undefined, body);
  },

  /** Send a past delivery's exact payload again, with a fresh delivery id and signature. */
  async redeliver(repoId: Id, hookId: string, deliveryId: string) {
    const hook = await this.get(repoId, hookId);
    if (!mongoose.isValidObjectId(deliveryId)) throw ApiError.notFound('Delivery not found');
    const past = await WebhookDelivery.findOne({ _id: deliveryId, webhook: hook._id }).lean();
    if (!past) throw ApiError.notFound('Delivery not found');
    return deliver(hook, past.event, past.action, past.request.body, true);
  },
};
