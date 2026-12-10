import React from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  GitCommitHorizontal, BookPlus, GitFork, GitBranchPlus, CircleDot, CheckCircle2, RotateCcw,
  GitPullRequest, GitMerge, GitPullRequestClosed, Star, Loader2, Trash2, Tag,
} from 'lucide-react';
import { ActivityEvent, ActivityPage } from '@/types';
import { cn, getAvatarUrl, timeAgo } from '@utils/index';
import EmptyState from '@components/ui/EmptyState';

const ICONS: Record<ActivityEvent['type'], { icon: React.ElementType; tone: string }> = {
  push: { icon: GitCommitHorizontal, tone: 'text-fg-muted' },
  repo_created: { icon: BookPlus, tone: 'text-accent-fg' },
  repo_forked: { icon: GitFork, tone: 'text-fg-muted' },
  branch_created: { icon: GitBranchPlus, tone: 'text-accent-fg' },
  branch_deleted: { icon: Trash2, tone: 'text-fg-muted' },
  issue_opened: { icon: CircleDot, tone: 'text-success-fg' },
  issue_closed: { icon: CheckCircle2, tone: 'text-done-fg' },
  issue_reopened: { icon: RotateCcw, tone: 'text-success-fg' },
  pr_opened: { icon: GitPullRequest, tone: 'text-success-fg' },
  pr_merged: { icon: GitMerge, tone: 'text-done-fg' },
  pr_closed: { icon: GitPullRequestClosed, tone: 'text-danger-fg' },
  pr_reopened: { icon: GitPullRequest, tone: 'text-success-fg' },
  starred: { icon: Star, tone: 'text-warning-fg' },
  release_published: { icon: Tag, tone: 'text-accent-fg' },
};

const Mono: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="font-mono text-[13px] text-fg">{children}</span>;

/** "opened issue #4 in owner/repo": the verb and object, optionally naming the repository. */
function describe(e: ActivityEvent, showRepo: boolean): { sentence: React.ReactNode; detail?: { text: string; to: string } } {
  const base = `/${e.repository.fullName}`;
  const repoLink = <Link to={base} className="font-semibold text-fg hover:text-accent-fg">{e.repository.fullName}</Link>;
  const inRepo = showRepo ? <> in {repoLink}</> : null;
  const p = e.payload;
  switch (e.type) {
    case 'push':
      return {
        sentence: <>pushed to <Mono>{p.branch}</Mono>{inRepo}</>,
        detail: p.sha && p.message ? { text: p.message, to: `${base}/commit/${p.sha}` } : undefined,
      };
    case 'repo_created':
      return { sentence: showRepo ? <>created {repoLink}</> : <>created this repository</> };
    case 'repo_forked':
      return { sentence: <>forked <Link to={`/${p.from}`} className="font-semibold text-fg hover:text-accent-fg">{p.from}</Link>{showRepo ? <> to {repoLink}</> : null}</> };
    case 'branch_created':
      return { sentence: <>created branch <Mono>{p.branch}</Mono>{inRepo}</> };
    case 'branch_deleted':
      return { sentence: <>deleted branch <Mono>{p.branch}</Mono>{inRepo}</> };
    case 'starred':
      return { sentence: showRepo ? <>starred {repoLink}</> : <>starred this repository</> };
    case 'release_published': {
      const to = `${base}/releases/tag/${(p.branch ?? '').split('/').map(encodeURIComponent).join('/')}`;
      return {
        sentence: <>published release <Mono>{p.branch}</Mono>{inRepo}</>,
        detail: p.title && p.title !== p.branch ? { text: p.title, to } : undefined,
      };
    }
    default: {
      const isPr = e.type.startsWith('pr_');
      const verb = e.type.split('_')[1];
      const noun = isPr ? 'pull request' : 'issue';
      const to = `${base}/${isPr ? 'pull' : 'issues'}/${p.number}`;
      return {
        sentence: <>{verb} {noun} <Link to={to} className="font-semibold text-fg hover:text-accent-fg">#{p.number}</Link>{inRepo}</>,
        detail: p.title ? { text: p.title, to } : undefined,
      };
    }
  }
}

export const ActivityItem: React.FC<{ event: ActivityEvent; showRepo: boolean }> = ({ event, showRepo }) => {
  const { icon: Icon, tone } = ICONS[event.type] ?? ICONS.push;
  const { sentence, detail } = describe(event, showRepo);
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      <span className="relative z-10 grid place-items-center w-8 h-8 rounded-full bg-canvas-subtle border border-border-muted shrink-0">
        <Icon className={cn('w-4 h-4', tone)} aria-hidden />
      </span>
      <div className="min-w-0 pt-1.5 text-sm">
        <p className="text-fg-muted leading-snug">
          <Link to={`/${event.actor.username}`} className="inline-flex items-center gap-1.5 font-semibold text-fg hover:text-accent-fg align-bottom">
            <img src={getAvatarUrl(event.actor.avatar, event.actor.username)} alt="" className="w-4 h-4 avatar" />
            {event.actor.username}
          </Link>{' '}
          {sentence}
          <span className="text-fg-subtle"> · <time dateTime={event.createdAt} title={new Date(event.createdAt).toLocaleString()}>{timeAgo(event.createdAt)}</time></span>
        </p>
        {detail && (
          <Link to={detail.to} className="mt-1 block truncate text-fg hover:text-accent-fg">{detail.text}</Link>
        )}
      </div>
    </li>
  );
};

interface ActivityFeedProps {
  queryKey: unknown[];
  fetchPage: (page: number) => Promise<ActivityPage>;
  /** Name the repository on each line (off on a repository's own feed). */
  showRepo?: boolean;
  /** Show only the first N events, with no "older" button. */
  limit?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  enabled?: boolean;
}

/**
 * A vertical rail of what happened, newest first. Events are recorded as they happen, so a
 * feed starts empty for anything done before activity tracking existed.
 */
const ActivityFeed: React.FC<ActivityFeedProps> = ({ queryKey, fetchPage, showRepo = true, limit, emptyTitle, emptyDescription, enabled = true }) => {
  const q = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (last.hasMore ? all.length + 1 : undefined),
    enabled,
  });

  if (q.isLoading) {
    return (
      <ul className="space-y-4" aria-busy="true" aria-label="Loading activity">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex gap-3"><div className="skeleton w-8 h-8 rounded-full" /><div className="flex-1 pt-1.5"><div className="skeleton h-3.5 w-3/4 mb-2" /><div className="skeleton h-3 w-1/2" /></div></li>
        ))}
      </ul>
    );
  }
  if (q.isError) {
    return (
      <div className="text-sm text-fg-muted" role="alert">
        Couldn't load activity. <button className="text-accent-fg font-semibold" onClick={() => q.refetch()}>Try again</button>
      </div>
    );
  }

  const all = q.data?.pages.flatMap((p) => p.events) ?? [];
  const events = limit ? all.slice(0, limit) : all;
  if (events.length === 0) {
    return <EmptyState preset="noActivity" compact title={emptyTitle} description={emptyDescription} />;
  }

  return (
    <div>
      <ol className="relative before:absolute before:left-4 before:top-2 before:bottom-2 before:w-px before:bg-border-muted" aria-label="Activity">
        {events.map((e) => <ActivityItem key={e._id} event={e} showRepo={showRepo} />)}
      </ol>
      {!limit && q.hasNextPage && (
        <button className="btn-secondary w-full mt-5" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
          {q.isFetchingNextPage ? <><Loader2 className="w-4 h-4 animate-spin" /> Loading</> : 'Show older activity'}
        </button>
      )}
    </div>
  );
};

export default ActivityFeed;
