import React from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Plus, MessageSquare, ArrowLeft } from 'lucide-react';
import { pullsApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { PullRequest } from '@/types';
import { cn, timeAgo } from '@utils/index';
import EmptyState from '@components/ui/EmptyState';
import { PullStateIcon, LabelChip, StateTabs, Pagination } from '@components/repository/Items';

type State = 'open' | 'merged' | 'closed';

const PullRequestsPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const [params, setParams] = useSearchParams();
  const state = (['merged', 'closed'].includes(params.get('state') || '') ? params.get('state') : 'open') as State;
  const page = Math.max(1, Number(params.get('page')) || 1);
  const set = (patch: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      return next;
    }, { replace: true });

  const { data, isLoading, isError, isFetching } = useQuery({
    queryKey: ['pulls', owner, repo, state, page],
    queryFn: () => pullsApi.list(owner!, repo!, { state, page: String(page), limit: '25' }).then((r) => r.data),
    enabled: !!owner && !!repo,
    placeholderData: keepPreviousData,
  });
  const prs: PullRequest[] = data?.data?.pullRequests || [];
  const counts = data?.data?.counts as { open: number; closed: number; merged: number } | undefined;

  return (
    <div className="page-container py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p className="text-sm text-fg-muted max-w-[60ch]">Pull requests propose merging one branch into another. Reviewers can approve or ask for changes before it's merged.</p>
        {user && <Link to={`/${owner}/${repo}/compare`} className="btn-primary"><Plus className="w-4 h-4" /> New pull request</Link>}
      </div>

      <div className="card overflow-hidden">
        <div className="card-header rounded-none py-1.5">
          <StateTabs<State>
            value={state}
            onChange={(v) => set({ state: v === 'open' ? null : v, page: null })}
            options={[
              { value: 'open', label: 'Open', count: counts?.open, icon: <PullStateIcon state="open" /> },
              { value: 'merged', label: 'Merged', count: counts?.merged, icon: <PullStateIcon state="merged" /> },
              { value: 'closed', label: 'Closed', count: counts?.closed, icon: <PullStateIcon state="closed" /> },
            ]}
          />
        </div>

        {isLoading ? (
          <div className="divide-y divide-border-muted" aria-busy="true">
            {[...Array(4)].map((_, i) => <div key={i} className="px-4 py-3"><div className="skeleton h-4 w-2/3 mb-2" /><div className="skeleton h-3 w-1/3" /></div>)}
          </div>
        ) : isError ? (
          <EmptyState compact title="Couldn't load pull requests" description="Check your connection and try again." />
        ) : prs.length === 0 ? (
          <EmptyState
            compact
            preset="noPRs"
            title={`No ${state} pull requests`}
            description={state === 'open' ? 'Create a branch, change some files, then open a pull request to propose merging them.' : undefined}
            action={user && state === 'open' ? { label: 'New pull request', href: `/${owner}/${repo}/compare` } : undefined}
          />
        ) : (
          <ul className={cn('divide-y divide-border-muted transition-opacity', isFetching && 'opacity-60')}>
            {prs.map((pr) => (
              <li key={pr._id} className="flex items-start gap-3 px-4 py-3 hover:bg-canvas-subtle">
                <PullStateIcon state={pr.state} draft={pr.isDraft} className="mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link to={`/${owner}/${repo}/pull/${pr.number}`} className="font-semibold text-fg hover:text-accent-fg">{pr.title}</Link>
                    {pr.isDraft && <span className="badge-default">Draft</span>}
                    {pr.labels?.map((l) => <LabelChip key={l._id} label={l} />)}
                  </div>
                  <p className="text-xs text-fg-muted mt-1 flex flex-wrap items-center gap-x-1.5">
                    <span>#{pr.number} {pr.state === 'merged' && pr.mergedAt ? <>merged {timeAgo(pr.mergedAt)}</> : <>opened {timeAgo(pr.createdAt)}</>} by <Link to={`/${pr.author.username}`} className="text-fg-muted hover:text-accent-fg">{pr.author.username}</Link></span>
                    <span aria-hidden>·</span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      {pr.base.branch} <ArrowLeft className="w-3 h-3" aria-label="from" /> {pr.head.branch}
                    </span>
                  </p>
                </div>
                {pr.comments > 0 && (
                  <span className="flex items-center gap-1 text-xs text-fg-muted shrink-0 tabular" aria-label={`${pr.comments} comments`}>
                    <MessageSquare className="w-4 h-4" /> {pr.comments}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      <Pagination page={page} totalPages={data?.meta?.totalPages ?? 1} onChange={(p) => set({ page: p > 1 ? String(p) : null })} />
    </div>
  );
};

export default PullRequestsPage;
