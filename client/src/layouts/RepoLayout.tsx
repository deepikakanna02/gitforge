import React, { useCallback, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Star, Eye, GitFork, Lock, Code2, CircleDot, GitPullRequest, Settings, Archive, Link2, Check } from 'lucide-react';
import { reposApi, issuesApi, pullsApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Repository, RepoPermissions } from '@/types';
import { cn, formatCount } from '@utils/index';
import { useRepoEvents } from '@/hooks/useRepoEvents';
import { useDismiss } from '@/hooks/useDismiss';
import PathRail from '@components/brand/PathRail';
import { useToast } from '@components/ui/Toast';

/** Copy the repository's address. Git clone is not available, so no .git URL is offered. */
const ShareButton: React.FC<{ fullName: string }> = ({ fullName }) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close, btn);
  const url = `${window.location.origin}/${fullName}`;
  return (
    <div ref={ref} className="relative">
      <button ref={btn} className="btn-secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Link2 className="w-4 h-4" /> <span className="hidden sm:inline">Share</span>
      </button>
      {open && (
        <div role="dialog" aria-label="Share repository" className="menu right-0 top-full mt-2 w-[min(20rem,calc(100vw-2rem))] p-3">
          <label htmlFor="repo-url" className="block text-xs font-semibold mb-1.5">Link to this repository</label>
          <div className="flex gap-1.5">
            <input id="repo-url" readOnly value={url} className="input text-xs font-mono" onFocus={(e) => e.target.select()} />
            <button
              className="btn-secondary w-8 px-0 shrink-0"
              aria-label={copied ? 'Copied' : 'Copy link'}
              onClick={() => navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined)}
            >
              {copied ? <Check className="w-4 h-4 text-success-fg" /> : <Link2 className="w-4 h-4" />}
            </button>
          </div>
          <p className="mt-2 text-xs text-fg-muted">Git command-line access (clone, push) isn't available yet; files are edited in the browser.</p>
        </div>
      )}
    </div>
  );
};

const RepoLayout: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
    retry: false,
  });
  const repository: Repository | undefined = data?.repository;
  const permissions: RepoPermissions | undefined = data?.permissions;
  useRepoEvents(owner, repo, repository?._id);

  const { data: issueCount } = useQuery({
    queryKey: ['issue-count', owner, repo],
    queryFn: () => issuesApi.list(owner!, repo!, { state: 'open', limit: '1' }).then((r) => r.data.data?.counts?.open ?? r.data.meta?.total ?? 0),
    enabled: !!repository,
  });
  const { data: prCount } = useQuery({
    queryKey: ['pr-count', owner, repo],
    queryFn: () => pullsApi.list(owner!, repo!, { state: 'open', limit: '1' }).then((r) => r.data.meta?.total ?? 0),
    enabled: !!repository,
  });

  const star = useMutation({
    mutationFn: () => reposApi.star(owner!, repo!),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['repo', owner, repo] });
      const prev = queryClient.getQueryData(['repo', owner, repo]);
      queryClient.setQueryData(['repo', owner, repo], (d: typeof data) =>
        d ? { ...d, isStarred: !d.isStarred, repository: { ...d.repository, starsCount: d.repository.starsCount + (d.isStarred ? -1 : 1) } } : d
      );
      return { prev };
    },
    onError: (err, _v, ctx) => {
      queryClient.setQueryData(['repo', owner, repo], ctx?.prev);
      toast.error(getApiError(err));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] }),
  });

  const watch = useMutation({
    mutationFn: () => reposApi.watch(owner!, repo!),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['repo', owner, repo] });
      const prev = queryClient.getQueryData(['repo', owner, repo]);
      queryClient.setQueryData(['repo', owner, repo], (d: typeof data) =>
        d ? { ...d, isWatching: !d.isWatching, repository: { ...d.repository, watchersCount: Math.max(0, d.repository.watchersCount + (d.isWatching ? -1 : 1)) } } : d
      );
      return { prev };
    },
    onSuccess: (res) => {
      // Say what watching does, once, at the moment it starts.
      if (res.data.data?.watching) toast.success('Watching. You’ll be notified about new issues, pull requests, merges and releases.');
    },
    onError: (err, _v, ctx) => {
      queryClient.setQueryData(['repo', owner, repo], ctx?.prev);
      toast.error(getApiError(err));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] }),
  });

  const fork = useMutation({
    mutationFn: () => reposApi.fork(owner!, repo!),
    onSuccess: (res) => {
      const f = res.data.data?.repository;
      toast.success('Fork created');
      if (f?.fullName) navigate(`/${f.fullName}`);
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  if (isError && status !== 404 && status !== 403) {
    return (
      <div className="page-container py-24 text-center" role="alert">
        <h1 className="text-2xl font-semibold mb-2">{status === 429 ? 'Too many requests' : "Couldn't load this repository"}</h1>
        <p className="text-fg-muted mb-6 max-w-[48ch] mx-auto">
          {status === 429 ? 'You have made a lot of requests in a short time. Wait a minute, then try again.' : "The server didn't respond as expected. Check your connection and try again."}
        </p>
        <button className="btn-secondary" onClick={() => refetch()}>Try again</button>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="page-container py-24 flex flex-col items-center text-center">
        <svg width="140" height="64" viewBox="0 0 140 64" aria-hidden className="mb-8">
          <path d="M10 50 H60 C80 50 80 14 100 14 H118" className="fill-none stroke-fg-subtle" strokeWidth="2" strokeLinecap="round" />
          <circle cx="10" cy="50" r="5" strokeWidth="2" className="fill-canvas stroke-fg-subtle" />
          <circle cx="60" cy="50" r="5" strokeWidth="2" className="fill-canvas stroke-fg-subtle" />
          <circle cx="124" cy="14" r="6" strokeWidth="2" strokeDasharray="3 3" className="fill-none stroke-accent-fg" />
        </svg>
        <h1 className="text-2xl font-semibold mb-2">Repository not found</h1>
        <p className="text-fg-muted mb-6 max-w-[48ch] mx-auto">
          <span className="font-mono">{owner}/{repo}</span> doesn't exist, or it's private and you don't have access.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          {user ? <Link to="/" className="btn-primary">Go to your dashboard</Link>
            : <Link to={`/login?next=${encodeURIComponent(pathname)}`} className="btn-primary">Sign in</Link>}
          <Link to={`/${owner}`} className="btn-secondary">View {owner}'s profile</Link>
          <Link to="/explore" className="btn-ghost">Explore projects</Link>
        </div>
      </div>
    );
  }

  const base = `/${owner}/${repo}`;
  const section = pathname.startsWith(`${base}/issues`) || pathname.startsWith(`${base}/labels`) || pathname.startsWith(`${base}/milestones`) ? 'issues'
    : pathname.startsWith(`${base}/pull`) || pathname.startsWith(`${base}/compare`) ? 'pulls'
    : pathname.startsWith(`${base}/settings`) ? 'settings' : 'code';
  const tab = (key: string) => cn('tab-item', section === key && 'active');
  const requireSignIn = () => navigate(`/login?next=${encodeURIComponent(pathname)}`);

  return (
    <div>
      <div className="border-b border-border-muted">
        <div className="page-container pt-7">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <PathRail size="lg" label="Repository" items={[{ label: owner, to: `/${owner}` }, { label: repo }]} />
              {repository?.isPrivate && <span className="badge-default"><Lock className="w-3 h-3" /> Private</span>}
              {repository?.isArchived && <span className="badge-warning"><Archive className="w-3 h-3" /> Archived</span>}
            </div>
            {repository && (
              <div className="flex items-center gap-2">
                <ShareButton fullName={repository.fullName} />
                {!permissions?.isOwner && (
                  <button
                    className="btn-secondary"
                    disabled={fork.isPending}
                    onClick={() => (user ? fork.mutate() : requireSignIn())}
                    aria-label={`Fork, ${repository.forksCount} forks`}
                  >
                    <GitFork className="w-4 h-4" /> <span className="hidden sm:inline">Fork</span>
                    <span className="tab-counter">{formatCount(repository.forksCount)}</span>
                  </button>
                )}
                <button
                  className={cn('btn-secondary', data?.isWatching && 'text-accent-fg')}
                  aria-pressed={!!data?.isWatching}
                  disabled={watch.isPending}
                  onClick={() => (user ? watch.mutate() : requireSignIn())}
                  aria-label={`${data?.isWatching ? 'Stop watching' : 'Watch'}, ${repository.watchersCount} watching`}
                  title={data?.isWatching ? 'Stop getting notifications for this repository' : 'Get notified about new issues, pull requests, merges and releases'}
                >
                  <Eye className={cn('w-4 h-4', data?.isWatching && 'fill-accent-subtle')} />
                  <span className="hidden sm:inline">{data?.isWatching ? 'Watching' : 'Watch'}</span>
                  <span className="tab-counter">{formatCount(repository.watchersCount)}</span>
                </button>
                <button
                  className={cn('btn-secondary', data?.isStarred && 'text-warning-fg')}
                  aria-pressed={!!data?.isStarred}
                  onClick={() => (user ? star.mutate() : requireSignIn())}
                  aria-label={`${data?.isStarred ? 'Unstar' : 'Star'}, ${repository.starsCount} stars`}
                >
                  <Star className={cn('w-4 h-4', data?.isStarred && 'fill-current')} />
                  <span className="hidden sm:inline">{data?.isStarred ? 'Starred' : 'Star'}</span>
                  <span className="tab-counter">{formatCount(repository.starsCount)}</span>
                </button>
              </div>
            )}
          </div>
          {repository?.forkedFrom && (
            <p className="text-xs text-fg-muted -mt-1 mb-2">Forked from another repository</p>
          )}

          <nav aria-label="Repository" className="tab-rail border-b-0 -mb-px">
            <NavLink to={base} end className={() => tab('code')} aria-current={section === 'code' ? 'page' : undefined}>
              <Code2 className="w-4 h-4" /> Code
            </NavLink>
            {(repository?.hasIssues ?? true) && (
              <NavLink to={`${base}/issues`} className={() => tab('issues')} aria-current={section === 'issues' ? 'page' : undefined}>
                <CircleDot className="w-4 h-4" /> Issues
                {!!issueCount && <span className="tab-counter">{formatCount(issueCount)}</span>}
              </NavLink>
            )}
            <NavLink to={`${base}/pull`} className={() => tab('pulls')} aria-current={section === 'pulls' ? 'page' : undefined}>
              <GitPullRequest className="w-4 h-4" /> Pull requests
              {!!prCount && <span className="tab-counter">{formatCount(prCount)}</span>}
            </NavLink>
            {permissions?.canAdmin && (
              <NavLink to={`${base}/settings`} className={() => tab('settings')} aria-current={section === 'settings' ? 'page' : undefined}>
                <Settings className="w-4 h-4" /> Settings
              </NavLink>
            )}
          </nav>
        </div>
      </div>

      {isLoading ? (
        <div className="page-container py-6 space-y-3" aria-busy="true">
          <div className="skeleton h-8 w-64" />
          <div className="skeleton h-64 w-full" />
        </div>
      ) : (
        <Outlet />
      )}
    </div>
  );
};

export default RepoLayout;
