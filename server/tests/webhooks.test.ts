import http from 'http';
import { AddressInfo } from 'net';
import { api, connectTestDb, clearTestDb, disconnectTestDb, createUser, createRepo, addCollaborator, TestUser } from './helpers';
import { flushWebhooks, sign, isBlockedAddress } from '../src/services/webhook.service';

interface Received { headers: http.IncomingHttpHeaders; body: string }

let server: http.Server;
let received: Received[] = [];
let replyStatus = 200;
let receiverUrl = '';

beforeAll(async () => {
  await connectTestDb();
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      received.push({ headers: req.headers, body });
      res.writeHead(replyStatus, { 'Content-Type': 'text/plain' });
      res.end(replyStatus < 300 ? 'thanks' : 'nope');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  receiverUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
});
afterAll(async () => {
  await flushWebhooks();
  await new Promise((r) => server.close(r));
  await disconnectTestDb();
});

let owner: TestUser;
let repo: { id: string; fullName: string; path: string };

beforeEach(async () => {
  await flushWebhooks();
  await clearTestDb();
  received = [];
  replyStatus = 200;
  process.env.WEBHOOK_ALLOW_PRIVATE = 'true'; // the test receiver runs on localhost
  owner = await createUser({ username: 'owner' });
  repo = await createRepo(owner, { name: 'project' });
});
afterEach(() => {
  delete process.env.WEBHOOK_ALLOW_PRIVATE;
});

const hooksPath = () => `${repo.path}/hooks`;
const createHook = (body: Record<string, unknown>) => api().post(hooksPath()).set(owner.auth).send({ url: receiverUrl, events: ['push', 'issues'], ...body });

describe('webhooks', () => {
  it('pings on create, signs deliveries, and never returns the secret', async () => {
    const res = await createHook({ secret: 's3cret' });
    expect(res.status).toBe(201);
    expect(res.body.data.hook).toMatchObject({ url: receiverUrl, events: ['push', 'issues'], active: true, hasSecret: true });
    expect(res.body.data.hook.secret).toBeUndefined();
    await flushWebhooks();

    expect(received).toHaveLength(1);
    const ping = received[0];
    expect(ping.headers['x-gitforge-event']).toBe('ping');
    expect(ping.headers['x-gitforge-signature-256']).toBe(sign('s3cret', ping.body));
    expect(JSON.parse(ping.body)).toMatchObject({ event: 'ping', repository: { full_name: 'owner/project' } });

    const list = await api().get(hooksPath()).set(owner.auth);
    expect(list.body.data.hooks[0].secret).toBeUndefined();
    expect(list.body.data.hooks[0].lastResponse).toMatchObject({ status: 200, ok: true });
  });

  it('delivers only the events a hook subscribes to', async () => {
    await createHook({ events: ['issues'] });
    await flushWebhooks();
    received = [];

    await api().post(`${repo.path}/files`).set(owner.auth).send({ path: 'a.md', content: 'a', message: 'Add a' });
    await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'Broken thing' });
    await flushWebhooks();

    expect(received).toHaveLength(1);
    const body = JSON.parse(received[0].body);
    expect(received[0].headers['x-gitforge-event']).toBe('issues');
    expect(body).toMatchObject({ event: 'issues', action: 'opened', issue: { number: 1, title: 'Broken thing' }, sender: { username: 'owner' } });
    expect(received[0].headers['x-gitforge-signature-256']).toBeUndefined();
  });

  it('logs failed deliveries and can redeliver them', async () => {
    const hook = (await createHook({ active: false })).body.data.hook;
    replyStatus = 500;
    const ping = await api().post(`${hooksPath()}/${hook._id}/pings`).set(owner.auth);
    expect(ping.status).toBe(200);
    expect(ping.body.data.delivery).toMatchObject({ ok: false, event: 'ping', response: { status: 500, body: 'nope' } });

    replyStatus = 200;
    const again = await api().post(`${hooksPath()}/${hook._id}/deliveries/${ping.body.data.delivery._id}/attempts`).set(owner.auth);
    expect(again.body.data.delivery).toMatchObject({ ok: true, redelivery: true, event: 'ping' });
    expect(received[1].body).toBe(received[0].body);
    expect(received[1].headers['x-gitforge-delivery']).not.toBe(received[0].headers['x-gitforge-delivery']);

    const log = (await api().get(`${hooksPath()}/${hook._id}/deliveries`).set(owner.auth)).body.data.deliveries;
    expect(log.map((d: { ok: boolean }) => d.ok)).toEqual([true, false]);
  });

  it('skips inactive hooks, and updates keep or clear the secret', async () => {
    const hook = (await createHook({ secret: 'one', active: false })).body.data.hook;
    await api().post(`${repo.path}/issues`).set(owner.auth).send({ title: 'x' });
    await flushWebhooks();
    expect(received).toHaveLength(0);

    const kept = await api().patch(`${hooksPath()}/${hook._id}`).set(owner.auth).send({ active: true });
    expect(kept.body.data.hook).toMatchObject({ active: true, hasSecret: true });
    const cleared = await api().patch(`${hooksPath()}/${hook._id}`).set(owner.auth).send({ secret: '' });
    expect(cleared.body.data.hook.hasSecret).toBe(false);
    expect((await api().patch(`${hooksPath()}/${hook._id}`).set(owner.auth).send({ events: [] })).status).toBe(422);
  });

  it('tells the forked repository about forks', async () => {
    await createHook({ events: ['fork'] });
    await flushWebhooks();
    received = [];
    const other = await createUser({ username: 'other' });
    await api().post(`${repo.path}/fork`).set(other.auth);
    await flushWebhooks();
    expect(received).toHaveLength(1);
    expect(JSON.parse(received[0].body)).toMatchObject({ event: 'fork', repository: { full_name: 'owner/project' }, forkee: { full_name: 'other/project' } });
  });

  it('is admin only', async () => {
    const writer = await createUser();
    await addCollaborator(repo.id, writer, 'write');
    expect((await api().get(hooksPath()).set(writer.auth)).status).toBe(403);
    expect((await api().post(hooksPath()).set(writer.auth).send({ url: receiverUrl, events: ['push'] })).status).toBe(403);
    expect((await api().get(hooksPath())).status).toBe(401);
  });
});

describe('webhook network safety', () => {
  beforeEach(() => {
    delete process.env.WEBHOOK_ALLOW_PRIVATE;
  });

  it('refuses private, loopback and metadata addresses', async () => {
    for (const url of ['http://127.0.0.1/x', 'http://localhost:8080/x', 'http://10.1.2.3/', 'http://169.254.169.254/latest', 'http://[::1]/', 'ftp://example.com/']) {
      const res = await api().post(hooksPath()).set(owner.auth).send({ url, events: ['push'] });
      expect(res.status).toBe(422);
    }
    expect(isBlockedAddress('192.168.1.5')).toBe(true);
    expect(isBlockedAddress('::ffff:10.0.0.1')).toBe(true);
    expect(isBlockedAddress('fd12::1')).toBe(true);
    expect(isBlockedAddress('93.184.216.34')).toBe(false);
  });

  it('blocks a delivery when the address turns private after the hook was saved', async () => {
    process.env.WEBHOOK_ALLOW_PRIVATE = 'true';
    const hook = (await createHook({ active: false })).body.data.hook;
    delete process.env.WEBHOOK_ALLOW_PRIVATE;
    const ping = await api().post(`${hooksPath()}/${hook._id}/pings`).set(owner.auth);
    expect(ping.body.data.delivery.ok).toBe(false);
    expect(ping.body.data.delivery.error).toMatch(/private network/);
    expect(received).toHaveLength(0);
  });

  it('checks the resolved address at send time, not just the name', async () => {
    // "localhost." slips past the name check but resolves to 127.0.0.1, which the DNS guard refuses.
    const port = new URL(receiverUrl).port;
    const hook = await api().post(hooksPath()).set(owner.auth).send({ url: `http://localhost.:${port}/hook`, events: ['push'], active: false });
    expect(hook.status).toBe(201);
    const ping = await api().post(`${hooksPath()}/${hook.body.data.hook._id}/pings`).set(owner.auth);
    expect(ping.body.data.delivery.ok).toBe(false);
    expect(ping.body.data.delivery.error).toMatch(/resolves to a private address/);
    expect(received).toHaveLength(0);
  });
});
