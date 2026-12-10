import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Plus, Search, Tag, ChevronDown, MessageSquare, Check, ArrowDownUp, X, Milestone as MilestoneIcon } from 'lucide-react';
import { issuesApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Issue, Label, Milestone } from '@/types';
import { cn, timeAgo } from '@utils/index';
import { useDismiss } from '@/hooks/useDismiss';
import EmptyState from '@components/ui/EmptyState';
import { IssueStateIcon, LabelChip, StateTabs, Pagination } from '@components/repository/Items';

const SORTS = [
  { value: 'created', label: 'Newest' },
  { value: 'updated', label: 'Recently updated' },
  { value: 'comments', label: 'Most commented' },
] as const;

/** A small filter menu used for labels and sorting. */
const FilterMenu: React.FC<{ label: string; icon: React.ReactNode; active?: boolean; children: (close: () => void) => React.ReactNode }> = ({ label, icon, active, children }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close, btn);
  return (
    <div ref={ref} className="relative">
      <button ref={btn} className={cn('btn-ghost', active && 'text-accent-fg')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {icon} {label} <ChevronDown className="w-3 h-3" />
      </button>
      {open && <div role="menu" className="menu right-0 top-full mt-2 w-64 max-h-80 overflow-auto">{children(close)}</div>}
    </div>
  );
};

const IssuesPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const [params, setParams] = useSearchParams();
  const state = (params.get('state') === 'closed' ? 'closed' : 'open') as 'open' | 'closed';
  const label = params.get('label') || '';
  const milestone = params.get('milestone') || '';
  const sort = params.get('sort') || 'created';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const q = params.get('q') || '';
  const [draft, setDraft] = useState(q);

  const update = useCallback((patch: Record<string, string | null>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in patch)) next.delete('page');
      return next;
    }, { replace: true });
  }, [setParams]);

  // Debounce typing into the URL.
  useEffect(() => {
    if (draft === q) return;
    const t = setTimeout(() => update({ q: draft.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [draft, q, update]);

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ['issues', owner, repo, state, label, milestone, sort, q, page],
    queryFn: () => issuesApi.list(owner!, repo!, { state, sort, page: String(page), limit: '25', ...(label && { label }), ...(milestone && { milestone }), ...(q && { q }) }).then((r) => r.data),
    enabled: !!owner && !!repo,
    placeholderData: keepPreviousData,
  });
  const { data: labels } = useQuery({
    queryKey: ['labels', owner, repo],
    queryFn: () => issuesApi.listLabels(owner!, repo!).then((r) => (r.data.data?.labels || []) as Label[]),
    enabled: !!owner && !!repo,
  });

  const { data: milestones } = useQuery({
    queryKey: ['milestones', owner, repo, 'all'],
    queryFn: () => issuesApi.listMilestones(owner!, repo!).then((r) => (r.data.data?.milestones || []) as Milestone[]),
    enabled: !!owner && !!repo,
  });
  const milestoneTitle = milestones?.find((m) => m._id === milestone)?.title ?? (milestone ? 'a milestone' : '');

  const issues: Issue[] = data?.data?.issues || [];
  const counts = data?.data?.counts as { open: number; closed: number } | undefined;
  const filtered = !!(label || milestone || q);

  return (
    <div className="page-container py-6">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[14rem] max-w-xl">
          <label htmlFor="issue-search" className="sr-only">Search issues</label>
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" aria-hidden />
          <input id="issue-search" type="search" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Search issue titles" className="input pl-8" />
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <Link to={`/${owner}/${repo}/labels`} className="btn-secondary"><Tag className="w-4 h-4" /> Labels</Link>
          <Link to={`/${owner}/${repo}/milestones`} className="btn-secondary"><MilestoneIcon className="w-4 h-4" /> Milestones</Link>
          {user && (
            <Link to={`/${owner}/${repo}/issues/new`} className="btn-primary"><Plus className="w-4 h-4" /> New issue</Link>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="card-header rounded-none flex-wrap justify-between gap-y-1 py-1.5">
          <StateTabs
            value={state}
            onChange={(v) => update({ state: v === 'open' ? null : v })}
            options={[
              { value: 'open', label: 'Open', count: counts?.open, icon: <IssueStateIcon state="open" /> },
              { value: 'closed', label: 'Closed', count: counts?.closed, icon: <IssueStateIcon state="closed" /> },
            ]}
          />
          <div className="flex items-center">
            <FilterMenu label={label || 'Label'} icon={<Tag className="w-4 h-4" />} active={!!label}>
              {(close) => (
                <>
                  <button role="menuitemradio" aria-checked={!label} className="menu-item" onClick={() => { update({ label: null }); close(); }}>
                    <Check className={cn('w-4 h-4', label ? 'invisible' : 'text-accent-fg')} /> Any label
                  </button>
                  {(labels || []).map((l) => (
                    <button key={l._id} role="menuitemradio" aria-checked={label === l.name} className="menu-item" onClick={() => { update({ label: l.name }); close(); }}>
                      <Check className={cn('w-4 h-4', label === l.name ? 'text-accent-fg' : 'invisible')} />
                      <LabelChip label={l} />
                    </button>
                  ))}
                  {labels?.length === 0 && <p className="px-3 py-2 text-xs text-fg-muted">This repository has no labels yet.</p>}
                </>
              )}
            </FilterMenu>
            <FilterMenu label={milestone ? milestoneTitle : 'Milestone'} icon={<MilestoneIcon className="w-4 h-4" />} active={!!milestone}>
              {(close) => (
                <>
                  <button role="menuitemradio" aria-checked={!milestone} className="menu-item" onClick={() => { update({ milestone: null }); close(); }}>
                    <Check className={cn('w-4 h-4', milestone ? 'invisible' : 'text-accent-fg')} /> Any milestone
                  </button>
                  {(milestones || []).map((m) => (
                    <button key={m._id} role="menuitemradio" aria-checked={milestone === m._id} className="menu-item" onClick={() => { update({ milestone: m._id }); close(); }}>
                      <Check className={cn('w-4 h-4', milestone === m._id ? 'text-accent-fg' : 'invisible')} />
                      <span className="truncate">{m.title}</span>
                      {m.state === 'closed' && <span className="badge-default ml-auto">closed</span>}
                    </button>
                  ))}
                  {milestones?.length === 0 && <p className="px-3 py-2 text-xs text-fg-muted">This repository has no milestones yet.</p>}
                </>
              )}
            </FilterMenu>
            <FilterMenu label="Sort" icon={<ArrowDownUp className="w-4 h-4" />}>
              {(close) => SORTS.map((s) => (
                <button key={s.value} role="menuitemradio" aria-checked={sort === s.value} className="menu-item" onClick={() => { update({ sort: s.value === 'created' ? null : s.value }); close(); }}>
                  <Check className={cn('w-4 h-4', sort === s.value ? 'text-accent-fg' : 'invisible')} /> {s.label}
                </button>
              ))}
            </FilterMenu>
          </div>
        </div>

        {filtered && (
          <div className="flex items-center gap-2 px-4 py-2 border-b border-border-muted text-sm text-fg-muted">
            Filtered{label && <> by label <strong className="text-fg">{label}</strong></>}{milestone && <> in milestone <strong className="text-fg">{milestoneTitle}</strong></>}{q && <> matching <strong className="text-fg">“{q}”</strong></>}
            <button className="btn-ghost btn-sm ml-auto" onClick={() => { setDraft(''); update({ label: null, milestone: null, q: null }); }}><X className="w-3.5 h-3.5" /> Clear</button>
          </div>
        )}

        {isLoading ? (
          <div className="divide-y divide-border-muted" aria-busy="true">
            {[...Array(5)].map((_, i) => <div key={i} className="px-4 py-3"><div className="skeleton h-4 w-2/3 mb-2" /><div className="skeleton h-3 w-1/3" /></div>)}
          </div>
        ) : isError ? (
          <EmptyState compact title="Couldn't load issues" description="Check your connection and try again." />
        ) : issues.length === 0 ? (
          <EmptyState
            compact
            preset="noIssues"
            title={filtered ? 'No issues match' : state === 'open' ? 'No open issues' : 'No closed issues'}
            description={filtered ? 'Try another label or search term.' : state === 'open' ? 'Open an issue to report a bug or suggest an idea.' : 'Closed issues will be listed here.'}
            action={user && state === 'open' && !filtered ? { label: 'New issue', href: `/${owner}/${repo}/issues/new` } : undefined}
          />
        ) : (
          <ul className={cn('divide-y divide-border-muted transition-opacity', isFetching && 'opacity-60')}>
            {issues.map((issue) => (
              <li key={issue._id} className="flex items-start gap-3 px-4 py-3 hover:bg-canvas-subtle">
                <IssueStateIcon state={issue.state} reason={issue.stateReason} className="mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={`/${owner}/${repo}/issues/${issue.number}`} className="font-semibold text-fg hover:text-accent-fg">{issue.title}</Link>
                    {issue.labels.map((l) => <LabelChip key={l._id} label={l} />)}
                  </div>
                  <p className="text-xs text-fg-muted mt-1">
                    #{issue.number} opened <time dateTime={issue.createdAt}>{timeAgo(issue.createdAt)}</time> by{' '}
                    <Link to={`/${issue.author.username}`} className="text-fg-muted hover:text-accent-fg">{issue.author.username}</Link>
                    {issue.milestone && <> · {issue.milestone.title}</>}
                  </p>
                </div>
                {issue.comments > 0 && (
                  <Link to={`/${owner}/${repo}/issues/${issue.number}`} className="flex items-center gap-1 text-xs text-fg-muted shrink-0 tabular" aria-label={`${issue.comments} comments`}>
                    <MessageSquare className="w-4 h-4" /> {issue.comments}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pagination page={page} totalPages={data?.meta?.totalPages ?? 1} onChange={(p) => update({ page: p > 1 ? String(p) : null })} />
    </div>
  );
};

export default IssuesPage;
