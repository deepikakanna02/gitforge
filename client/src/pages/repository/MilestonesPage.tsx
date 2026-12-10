import React, { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Loader2, Milestone as MilestoneIcon, CalendarClock, CheckCircle2, RotateCcw } from 'lucide-react';
import { issuesApi, reposApi, getApiError } from '@services/api';
import { Milestone, RepoPermissions } from '@/types';
import { cn } from '@utils/index';
import { useToast } from '@components/ui/Toast';
import Modal from '@components/ui/Modal';
import EmptyState from '@components/ui/EmptyState';
import { StateTabs } from '@components/repository/Items';

/** Due dates are calendar days, stored at midnight UTC; show them in UTC so they never shift a day. */
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const toInputDate = (iso?: string) => (iso ? iso.slice(0, 10) : '');

function dueText(m: Milestone): { text: string; late: boolean } {
  if (m.state === 'closed') return { text: m.closedAt ? `Closed ${dayLabel(m.closedAt)}` : 'Closed', late: false };
  if (!m.dueDate) return { text: 'No due date', late: false };
  const endOfDue = new Date(m.dueDate).getTime() + 24 * 60 * 60 * 1000;
  const late = Date.now() > endOfDue;
  return { text: late ? `Past due since ${dayLabel(m.dueDate)}` : `Due ${dayLabel(m.dueDate)}`, late };
}

interface Draft { title: string; description: string; dueDate: string }

const MilestoneForm: React.FC<{ initial: Draft; submitLabel: string; pending: boolean; onSubmit: (d: Draft) => void; onCancel: () => void; idPrefix: string }> = ({ initial, submitLabel, pending, onSubmit, onCancel, idPrefix }) => {
  const [d, setD] = useState<Draft>(initial);
  const ok = d.title.trim().length > 0;
  return (
    <form className="p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) onSubmit({ ...d, title: d.title.trim() }); }}>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <div>
          <label htmlFor={`${idPrefix}-title`} className="block text-sm font-semibold mb-1.5">Title</label>
          <input id={`${idPrefix}-title`} autoFocus value={d.title} maxLength={256} onChange={(e) => setD({ ...d, title: e.target.value })} className="input" placeholder="v1.0" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-due`} className="block text-sm font-semibold mb-1.5">Due date <span className="font-normal text-fg-muted">(optional)</span></label>
          <input id={`${idPrefix}-due`} type="date" value={d.dueDate} onChange={(e) => setD({ ...d, dueDate: e.target.value })} className="input" />
        </div>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-desc`} className="block text-sm font-semibold mb-1.5">Description <span className="font-normal text-fg-muted">(optional)</span></label>
        <textarea id={`${idPrefix}-desc`} value={d.description} maxLength={2000} rows={3} onChange={(e) => setD({ ...d, description: e.target.value })} className="input h-auto py-2" />
      </div>
      <div className="flex gap-2 justify-end">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={pending || !ok}>{pending && <Loader2 className="w-4 h-4 animate-spin" />} {submitLabel}</button>
      </div>
    </form>
  );
};

const MilestonesPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const [params, setParams] = useSearchParams();
  const state = params.get('state') === 'closed' ? 'closed' : 'open';
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<Milestone | null>(null);

  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });
  const canWrite = !!(repoData?.permissions as RepoPermissions | undefined)?.canWrite;

  const { data: all, isLoading, isError, refetch } = useQuery({
    queryKey: ['milestones', owner, repo, 'all'],
    queryFn: () => issuesApi.listMilestones(owner!, repo!).then((r) => (r.data.data?.milestones || []) as Milestone[]),
    enabled: !!owner && !!repo,
  });
  const shown = (all ?? []).filter((m) => m.state === state);
  const counts = { open: (all ?? []).filter((m) => m.state === 'open').length, closed: (all ?? []).filter((m) => m.state === 'closed').length };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['milestones', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['issue', owner, repo] });
  };
  const body = (d: Draft) => ({ title: d.title, description: d.description, dueDate: d.dueDate || null });
  const create = useMutation({
    mutationFn: (d: Draft) => issuesApi.createMilestone(owner!, repo!, { title: d.title, description: d.description, ...(d.dueDate && { dueDate: d.dueDate }) }),
    onSuccess: (_r, d) => { setCreating(false); refresh(); setParams({}, { replace: true }); toast.success(`Created ${d.title}`); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const save = useMutation({
    mutationFn: (v: { number: number; data: Record<string, unknown> }) => issuesApi.updateMilestone(owner!, repo!, v.number, v.data),
    onSuccess: (_r, v) => {
      setEditing(null);
      refresh();
      if (v.data.state) toast.success(v.data.state === 'closed' ? 'Milestone closed' : 'Milestone reopened');
      else toast.success('Milestone saved');
    },
    onError: (err) => toast.error(getApiError(err)),
  });
  const remove = useMutation({
    mutationFn: (m: Milestone) => issuesApi.deleteMilestone(owner!, repo!, m.number),
    onSuccess: (_r, m) => { setDeleting(null); refresh(); toast.success(`Deleted ${m.title}`); },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <div className="page-container py-6 max-w-4xl">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="page-title mr-auto">Milestones</h1>
        {canWrite && !creating && <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> New milestone</button>}
      </div>

      {creating && (
        <div className="card mb-6">
          <MilestoneForm idPrefix="new-milestone" initial={{ title: '', description: '', dueDate: '' }} submitLabel="Create milestone"
            pending={create.isPending} onSubmit={(d) => create.mutate(d)} onCancel={() => setCreating(false)} />
        </div>
      )}

      {isLoading ? (
        <div className="card divide-y divide-border-muted" aria-busy="true">
          {[0, 1].map((i) => <div key={i} className="px-4 py-5"><div className="skeleton h-5 w-40 mb-3" /><div className="skeleton h-2 w-full" /></div>)}
        </div>
      ) : isError ? (
        <div className="card p-6 text-center" role="alert">
          <p className="text-fg-muted mb-3">Couldn't load the milestones.</p>
          <button className="btn-secondary" onClick={() => refetch()}>Try again</button>
        </div>
      ) : all!.length === 0 ? (
        <EmptyState icon={<MilestoneIcon className="w-5 h-5" />} title="No milestones yet"
          description={canWrite ? 'A milestone groups issues toward one goal or release, and shows how far along it is.' : 'Nobody has added milestones to this repository yet.'}
          action={canWrite && !creating ? { label: 'New milestone', onClick: () => setCreating(true) } : undefined} />
      ) : (
        <div className="card overflow-hidden">
          <div className="card-header rounded-none py-1.5">
            <StateTabs
              value={state}
              onChange={(v) => setParams(v === 'open' ? {} : { state: v }, { replace: true })}
              options={[
                { value: 'open', label: 'Open', count: counts.open, icon: <MilestoneIcon className="w-4 h-4" /> },
                { value: 'closed', label: 'Closed', count: counts.closed, icon: <CheckCircle2 className="w-4 h-4" /> },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-fg-muted">No {state} milestones.</p>
          ) : (
            <ul className="divide-y divide-border-muted" aria-label={`${state} milestones`}>
              {shown.map((m) => {
                if (editing === m.number) {
                  return (
                    <li key={m._id}>
                      <MilestoneForm idPrefix={`edit-${m.number}`} initial={{ title: m.title, description: m.description || '', dueDate: toInputDate(m.dueDate) }} submitLabel="Save changes"
                        pending={save.isPending} onSubmit={(d) => save.mutate({ number: m.number, data: body(d) })} onCancel={() => setEditing(null)} />
                    </li>
                  );
                }
                const total = m.openIssues + m.closedIssues;
                const pct = total ? Math.round((m.closedIssues / total) * 100) : 0;
                const due = dueText(m);
                const issuesHref = (s: 'open' | 'closed') => `/${owner}/${repo}/issues?milestone=${m._id}${s === 'closed' ? '&state=closed' : ''}`;
                return (
                  <li key={m._id} className="grid gap-x-8 gap-y-3 px-4 py-4 md:grid-cols-[minmax(0,1fr)_18rem]">
                    <div className="min-w-0">
                      <Link to={issuesHref('open')} className="content-title text-lg text-fg hover:text-accent-fg">{m.title}</Link>
                      <p className={cn('mt-1 flex items-center gap-1.5 text-xs', due.late ? 'text-danger-fg font-semibold' : 'text-fg-muted')}>
                        <CalendarClock className="w-3.5 h-3.5" /> {due.text}
                      </p>
                      {m.description && <p className="mt-2 text-sm text-fg-muted line-clamp-2 whitespace-pre-line">{m.description}</p>}
                    </div>
                    <div>
                      <div className="h-2 rounded-full bg-canvas-subtle overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${m.title} progress`}>
                        <div className="h-full bg-success-emphasis rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-2 flex flex-wrap gap-x-3 text-xs text-fg-muted tabular">
                        <span><strong className="text-fg">{pct}%</strong> complete</span>
                        <Link to={issuesHref('open')} className="text-fg-muted hover:text-accent-fg"><strong className="text-fg">{m.openIssues}</strong> open</Link>
                        <Link to={issuesHref('closed')} className="text-fg-muted hover:text-accent-fg"><strong className="text-fg">{m.closedIssues}</strong> closed</Link>
                      </p>
                      {canWrite && (
                        <div className="mt-3 flex flex-wrap gap-1">
                          <button className="btn-ghost btn-sm" onClick={() => setEditing(m.number)}><Pencil className="w-3.5 h-3.5" /> Edit</button>
                          <button className="btn-ghost btn-sm" disabled={save.isPending} onClick={() => save.mutate({ number: m.number, data: { state: m.state === 'open' ? 'closed' : 'open' } })}>
                            {m.state === 'open' ? <><CheckCircle2 className="w-3.5 h-3.5" /> Close</> : <><RotateCcw className="w-3.5 h-3.5" /> Reopen</>}
                          </button>
                          <button className="btn-ghost btn-sm hover:text-danger-fg" onClick={() => setDeleting(m)}><Trash2 className="w-3.5 h-3.5" /> Delete</button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <Modal isOpen={!!deleting} onClose={() => !remove.isPending && setDeleting(null)} title="Delete milestone?" size="sm">
        <div className="px-5 py-4">
        {deleting && (
          <>
            <p className="text-sm text-fg-muted mb-5">
              <strong className="text-fg">{deleting.title}</strong> will be deleted. Its {deleting.openIssues + deleting.closedIssues} issues stay, without a milestone. This can't be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setDeleting(null)} disabled={remove.isPending}>Cancel</button>
              <button className="btn-danger" onClick={() => remove.mutate(deleting)} disabled={remove.isPending}>
                {remove.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete milestone
              </button>
            </div>
          </>
        )}
        </div>
      </Modal>
    </div>
  );
};

export default MilestonesPage;
