import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Webhook as WebhookIcon, Plus, Loader2, Pencil, Trash2, Send, RotateCcw, ChevronRight, CheckCircle2, XCircle, CircleDashed } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { cn, timeAgo } from '@utils/index';
import { useToast } from '@components/ui/Toast';
import Modal from '@components/ui/Modal';

type HookEvent = 'push' | 'branch' | 'issues' | 'pull_request' | 'release' | 'star' | 'fork';

interface Hook {
  _id: string;
  url: string;
  events: HookEvent[];
  active: boolean;
  hasSecret: boolean;
  lastResponse?: { status: number | null; ok: boolean; error?: string; at: string };
  createdAt: string;
}

interface Delivery {
  _id: string;
  guid: string;
  event: string;
  action?: string;
  redelivery: boolean;
  ok: boolean;
  error?: string;
  durationMs: number;
  createdAt: string;
  request: { url: string; headers: Record<string, string>; body: string };
  response?: { status: number; headers: Record<string, string>; body: string };
}

const EVENTS: { value: HookEvent; label: string; hint: string }[] = [
  { value: 'push', label: 'Pushes', hint: 'Files added, edited or deleted' },
  { value: 'branch', label: 'Branches', hint: 'Created or deleted' },
  { value: 'issues', label: 'Issues', hint: 'Opened, closed or reopened' },
  { value: 'pull_request', label: 'Pull requests', hint: 'Opened, merged, closed or reopened' },
  { value: 'release', label: 'Releases', hint: 'Published' },
  { value: 'star', label: 'Stars', hint: 'Someone starred the repository' },
  { value: 'fork', label: 'Forks', hint: 'Someone forked the repository' },
];
const eventLabel = (e: string) => EVENTS.find((x) => x.value === e)?.label ?? e;

interface Draft { url: string; secret: string; events: HookEvent[]; active: boolean; keepSecret: boolean }

const HookForm: React.FC<{ initial?: Hook; pending: boolean; onSubmit: (d: Draft) => void; onCancel: () => void }> = ({ initial, pending, onSubmit, onCancel }) => {
  const [d, setD] = useState<Draft>({
    url: initial?.url ?? '',
    secret: '',
    events: initial?.events ?? ['push'],
    active: initial?.active ?? true,
    keepSecret: !!initial?.hasSecret,
  });
  const id = initial?._id ?? 'new';
  const urlOk = /^https?:\/\/\S+$/i.test(d.url.trim());
  const ok = urlOk && d.events.length > 0;
  const toggle = (e: HookEvent) => setD({ ...d, events: d.events.includes(e) ? d.events.filter((x) => x !== e) : [...d.events, e] });

  return (
    <form className="space-y-4 rounded-lg border border-border-muted p-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit({ ...d, url: d.url.trim() }); }}>
      <div>
        <label htmlFor={`hook-url-${id}`} className="block text-sm font-semibold mb-1.5">Payload URL</label>
        <input id={`hook-url-${id}`} type="url" autoFocus value={d.url} onChange={(e) => setD({ ...d, url: e.target.value })} className="input font-mono text-[13px]"
          placeholder="https://example.com/hooks/gitforge" spellCheck={false} autoComplete="off" />
        <p className="mt-1.5 text-xs text-fg-muted">We send a JSON POST here. Addresses on private networks are refused.</p>
      </div>
      <div>
        <label htmlFor={`hook-secret-${id}`} className="block text-sm font-semibold mb-1.5">Secret <span className="font-normal text-fg-muted">(optional)</span></label>
        {d.keepSecret ? (
          <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
            A secret is set and stays hidden.
            <button type="button" className="font-semibold text-accent-fg" onClick={() => setD({ ...d, keepSecret: false })}>Change or remove it</button>
          </p>
        ) : (
          <>
            <input id={`hook-secret-${id}`} type="password" value={d.secret} onChange={(e) => setD({ ...d, secret: e.target.value })} className="input" maxLength={256} autoComplete="new-password" />
            <p className="mt-1.5 text-xs text-fg-muted">
              With a secret, each delivery carries an <code>X-GitForge-Signature-256</code> header (HMAC SHA-256 of the body) so your server can check it came from here.
              {initial?.hasSecret && ' Leave it empty to remove the secret.'}
            </p>
          </>
        )}
      </div>
      <fieldset>
        <legend className="block text-sm font-semibold mb-2">Send me</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {EVENTS.map((e) => (
            <label key={e.value} className="flex items-start gap-2.5 text-sm cursor-pointer">
              <input type="checkbox" checked={d.events.includes(e.value)} onChange={() => toggle(e.value)} className="mt-0.5 w-4 h-4 rounded accent-accent-emphasis" />
              <span><span className="font-semibold">{e.label}</span> <span className="text-fg-muted">· {e.hint}</span></span>
            </label>
          ))}
        </div>
        {d.events.length === 0 && <p className="mt-2 text-xs text-danger-fg" role="status">Choose at least one event.</p>}
      </fieldset>
      <label className="flex items-start gap-2.5 text-sm cursor-pointer">
        <input type="checkbox" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} className="mt-0.5 w-4 h-4 rounded accent-accent-emphasis" />
        <span><span className="font-semibold">Active</span> <span className="text-fg-muted">· Deliveries are sent while this is on</span></span>
      </label>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={!ok || pending}>{pending && <Loader2 className="w-4 h-4 animate-spin" />} {initial ? 'Save webhook' : 'Add webhook'}</button>
      </div>
    </form>
  );
};

const StatusIcon: React.FC<{ hook: Hook }> = ({ hook }) => {
  const r = hook.lastResponse;
  if (!r?.at) return <CircleDashed className="w-4 h-4 text-fg-subtle shrink-0" aria-label="Nothing delivered yet" />;
  return r.ok
    ? <CheckCircle2 className="w-4 h-4 text-success-fg shrink-0" aria-label="Last delivery succeeded" />
    : <XCircle className="w-4 h-4 text-danger-fg shrink-0" aria-label="Last delivery failed" />;
};

const pretty = (body: string) => { try { return JSON.stringify(JSON.parse(body), null, 2); } catch { return body; } };

const DeliveryRow: React.FC<{ d: Delivery; onRedeliver: () => void; redelivering: boolean }> = ({ d, onRedeliver, redelivering }) => {
  const [open, setOpen] = useState(false);
  const outcome = d.response ? String(d.response.status) : 'No response';
  return (
    <li>
      <button type="button" className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-canvas-subtle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChevronRight className={cn('w-3.5 h-3.5 text-fg-muted shrink-0 transition-transform duration-150', open && 'rotate-90')} aria-hidden />
        {d.ok ? <CheckCircle2 className="w-4 h-4 text-success-fg shrink-0" aria-label="Delivered" /> : <XCircle className="w-4 h-4 text-danger-fg shrink-0" aria-label="Failed" />}
        <span className="font-mono text-[13px] text-fg">{d.event}{d.action ? `.${d.action}` : ''}</span>
        {d.redelivery && <span className="badge-default">redelivery</span>}
        <span className={cn('ml-auto tabular text-xs', d.ok ? 'text-fg-muted' : 'text-danger-fg')}>{outcome}</span>
        <span className="tabular text-xs text-fg-subtle w-14 text-right">{d.durationMs} ms</span>
        <time dateTime={d.createdAt} className="text-xs text-fg-subtle whitespace-nowrap text-right hidden sm:block">{timeAgo(d.createdAt)}</time>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-3 text-xs">
          {d.error && <p className="text-danger-fg" role="status">{d.error}</p>}
          <div>
            <p className="font-semibold text-fg mb-1">Request <span className="font-normal text-fg-muted font-mono">{d.guid}</span></p>
            <pre className="max-h-64 overflow-auto rounded-md bg-canvas-inset p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-all">
              {Object.entries(d.request.headers).map(([k, v]) => `${k}: ${v}`).join('\n')}{'\n\n'}{pretty(d.request.body)}
            </pre>
          </div>
          {d.response && (
            <div>
              <p className="font-semibold text-fg mb-1">Response {d.response.status}</p>
              <pre className="max-h-40 overflow-auto rounded-md bg-canvas-inset p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap break-all">{d.response.body || '(empty body)'}</pre>
            </div>
          )}
          <button type="button" className="btn-secondary btn-sm" onClick={onRedeliver} disabled={redelivering}>
            {redelivering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />} Redeliver
          </button>
        </div>
      )}
    </li>
  );
};

const Deliveries: React.FC<{ owner: string; repo: string; hook: Hook }> = ({ owner, repo, hook }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const key = ['hook-deliveries', owner, repo, hook._id];
  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => reposApi.listHookDeliveries(owner, repo, hook._id).then((r) => r.data.data.deliveries as Delivery[]),
  });
  const after = (d: Delivery, what: string) => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['hooks', owner, repo] });
    if (d.ok) toast.success(`${what}: ${d.response?.status}`);
    else toast.error(`${what} failed${d.error ? `: ${d.error}` : d.response ? ` with ${d.response.status}` : ''}`);
  };
  const redeliver = useMutation({
    mutationFn: (id: string) => reposApi.redeliverHook(owner, repo, hook._id, id).then((r) => r.data.data.delivery as Delivery),
    onSuccess: (d) => after(d, 'Redelivered'),
    onError: (err) => toast.error(getApiError(err)),
  });
  const ping = useMutation({
    mutationFn: () => reposApi.pingHook(owner, repo, hook._id).then((r) => r.data.data.delivery as Delivery),
    onSuccess: (d) => after(d, 'Test ping delivered'),
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <div className="border-t border-border-muted">
      <div className="flex items-center justify-between px-3 py-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Recent deliveries</h4>
        <button type="button" className="btn-ghost btn-sm" onClick={() => ping.mutate()} disabled={ping.isPending}>
          {ping.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />} Send test ping
        </button>
      </div>
      {isLoading ? (
        <div className="px-3 pb-3" aria-busy="true"><div className="skeleton h-8 w-full" /></div>
      ) : isError ? (
        <p className="px-3 pb-3 text-sm text-fg-muted" role="alert">Couldn't load deliveries.</p>
      ) : data!.length === 0 ? (
        <p className="px-3 pb-3 text-sm text-fg-muted">Nothing sent yet. Deliveries appear here as events happen.</p>
      ) : (
        <ul className="divide-y divide-border-muted" aria-label={`Deliveries to ${hook.url}`}>
          {data!.map((d) => (
            <DeliveryRow key={d._id} d={d} onRedeliver={() => redeliver.mutate(d._id)} redelivering={redeliver.isPending && redeliver.variables === d._id} />
          ))}
        </ul>
      )}
    </div>
  );
};

const WebhooksSection: React.FC<{ owner: string; repo: string }> = ({ owner, repo }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const key = ['hooks', owner, repo];
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Hook | null>(null);

  const { data: hooks, isLoading, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () => reposApi.listHooks(owner, repo).then((r) => r.data.data.hooks as Hook[]),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['hook-deliveries', owner, repo] });
  };
  const create = useMutation({
    mutationFn: (d: Draft) => reposApi.createHook(owner, repo, { url: d.url, events: d.events, active: d.active, ...(d.secret && { secret: d.secret }) }),
    onSuccess: (r) => {
      setCreating(false);
      const hook = r.data.data.hook as Hook;
      setExpanded(hook._id);
      toast.success(hook.active ? 'Webhook added. A test ping is on its way.' : 'Webhook added');
      // The ping runs in the background; look again shortly so its result shows.
      refresh();
      setTimeout(refresh, 1500);
    },
    onError: (err) => toast.error(getApiError(err)),
  });
  const save = useMutation({
    mutationFn: (v: { id: string; d: Draft }) => reposApi.updateHook(owner, repo, v.id, {
      url: v.d.url, events: v.d.events, active: v.d.active, ...(!v.d.keepSecret && { secret: v.d.secret }),
    }),
    onSuccess: () => { setEditing(null); refresh(); toast.success('Webhook saved'); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const remove = useMutation({
    mutationFn: (h: Hook) => reposApi.deleteHook(owner, repo, h._id),
    onSuccess: () => { setDeleting(null); refresh(); toast.success('Webhook deleted'); },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <section className="card p-6 mb-6" aria-labelledby="hooks-title">
      <div className="flex flex-wrap items-start gap-3 mb-5">
        <div className="mr-auto">
          <h2 id="hooks-title" className="section-title mb-1">Webhooks</h2>
          <p className="text-sm text-fg-muted">Tell another service when something happens here: a push, a new issue, a merged pull request, a release.</p>
        </div>
        {!creating && <button className="btn-secondary" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> Add webhook</button>}
      </div>

      {creating && <div className="mb-5"><HookForm pending={create.isPending} onSubmit={(d) => create.mutate(d)} onCancel={() => setCreating(false)} /></div>}

      {isLoading ? (
        <div className="space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="skeleton h-12 w-full" />)}</div>
      ) : isError ? (
        <p className="text-sm text-fg-muted" role="alert">Couldn't load webhooks. <button className="text-accent-fg font-semibold" onClick={() => refetch()}>Try again</button></p>
      ) : hooks!.length === 0 ? (
        !creating && (
          <p className="flex items-center gap-2 text-sm text-fg-muted border border-dashed border-border-muted rounded-lg px-4 py-4">
            <WebhookIcon className="w-4 h-4" /> No webhooks yet.
          </p>
        )
      ) : (
        <ul className="space-y-3" aria-label="Webhooks">
          {hooks!.map((h) => editing === h._id ? (
            <li key={h._id}><HookForm initial={h} pending={save.isPending} onSubmit={(d) => save.mutate({ id: h._id, d })} onCancel={() => setEditing(null)} /></li>
          ) : (
            <li key={h._id} className="rounded-lg border border-border-muted overflow-hidden">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                <StatusIcon hook={h} />
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[13px] text-fg truncate" title={h.url}>{h.url}</p>
                  <p className="text-xs text-fg-muted">
                    {h.events.map(eventLabel).join(', ')}
                    {!h.active && <> · <span className="font-semibold">Paused</span></>}
                    {h.lastResponse?.at && <> · last sent {timeAgo(h.lastResponse.at)}{!h.lastResponse.ok && <span className="text-danger-fg"> ({h.lastResponse.error ?? h.lastResponse.status})</span>}</>}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <button className="btn-ghost btn-sm" aria-expanded={expanded === h._id} onClick={() => setExpanded(expanded === h._id ? null : h._id)}>
                    Deliveries <ChevronRight className={cn('w-3.5 h-3.5 transition-transform duration-150', expanded === h._id && 'rotate-90')} />
                  </button>
                  <button className="btn-ghost btn-sm" aria-label={`Edit webhook ${h.url}`} onClick={() => setEditing(h._id)}><Pencil className="w-3.5 h-3.5" /></button>
                  <button className="btn-ghost btn-sm hover:text-danger-fg" aria-label={`Delete webhook ${h.url}`} onClick={() => setDeleting(h)}><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              {expanded === h._id && <Deliveries owner={owner} repo={repo} hook={h} />}
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={!!deleting} onClose={() => !remove.isPending && setDeleting(null)} title="Delete webhook?" size="sm">
        <div className="px-5 py-4">
          {deleting && (
            <>
              <p className="text-sm text-fg-muted mb-5 break-all">
                Nothing more will be sent to <span className="font-mono text-[13px] text-fg">{deleting.url}</span>, and its delivery log is deleted too. This can't be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button className="btn-ghost" onClick={() => setDeleting(null)} disabled={remove.isPending}>Cancel</button>
                <button className="btn-danger" onClick={() => remove.mutate(deleting)} disabled={remove.isPending}>
                  {remove.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete webhook
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </section>
  );
};

export default WebhooksSection;
