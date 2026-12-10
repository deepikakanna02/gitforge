import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { pullsApi } from '@services/api';
import { PullFiles, PullRequest } from '@/types';
import DiffView from './DiffView';
import { LineCommentsApi, LineCommentsProvider } from './LineComments';
import CommitList from './CommitList';

export const usePullFiles = (owner: string, repo: string, pr: PullRequest) =>
  useQuery({
    queryKey: ['pr-files', owner, repo, pr.number, pr.state, pr.head.sha, pr.base.sha],
    queryFn: () => pullsApi.files(owner, repo, pr.number).then((r) => r.data.data as PullFiles),
    staleTime: 15_000,
  });

const Loading = () => (
  <div className="space-y-3" aria-busy="true">
    <div className="skeleton h-5 w-48" />
    <div className="skeleton h-40 w-full" />
  </div>
);

/** The pull request's "Files changed" tab. */
export const PullFilesTab: React.FC<{ owner: string; repo: string; pr: PullRequest; lineComments?: LineCommentsApi }> = ({ owner, repo, pr, lineComments }) => {
  const { data, isLoading, isError } = usePullFiles(owner, repo, pr);
  if (isLoading) return <Loading />;
  if (isError || !data) return <p className="card px-4 py-8 text-sm text-fg-muted text-center">Couldn't load the changes. Try again in a moment.</p>;

  if (data.source === 'missing_branch') {
    return (
      <p className="card px-4 py-8 text-sm text-fg-muted text-center">
        One of this pull request's branches was deleted, so its changes can't be shown.
      </p>
    );
  }

  const conflicts = data.conflicts ?? [];
  const notice = conflicts.length > 0 ? (
    <div role="note" className="card border-warning-fg/40 px-4 py-3 text-sm flex gap-3">
      <AlertTriangle className="w-4 h-4 text-warning-fg shrink-0 mt-0.5" aria-hidden />
      <p>
        <span className="font-semibold">{conflicts.length} {conflicts.length === 1 ? 'file was' : 'files were'} also changed on <code>{pr.base.branch}</code>.</span>{' '}
        For {conflicts.length === 1 ? 'it' : 'those'}, the diff is against <code>{pr.base.branch}</code> as it is now, and the merge stays blocked until the branches agree.
      </p>
    </div>
  ) : data.source === 'merge_commit' ? (
    <p className="text-sm text-fg-muted">
      Showing what the merge {data.mergeCommit ? <Link to={`/${owner}/${repo}/commit/${data.mergeCommit.sha}`} className="font-mono">{data.mergeCommit.shortSha}</Link> : 'commit'} changed on <code>{pr.base.branch}</code>.
    </p>
  ) : null;

  const headExists = data.source === 'branches';
  return (
    <LineCommentsProvider value={lineComments ?? null}>
      <DiffView
        files={data.files}
        notice={notice}
        fileHref={(path) => `/${owner}/${repo}/blob/${headExists ? pr.head.branch : pr.base.branch}/${path}`}
        missingNote="This pull request was merged before line-by-line changes were recorded, so only the counts are available."
      />
    </LineCommentsProvider>
  );
};

/** The pull request's "Commits" tab. */
export const PullCommitsTab: React.FC<{ owner: string; repo: string; pr: PullRequest }> = ({ owner, repo, pr }) => {
  const { data, isLoading } = usePullFiles(owner, repo, pr);
  if (isLoading) return <Loading />;
  if (pr.state === 'merged') {
    return (
      <p className="card px-4 py-8 text-sm text-fg-muted text-center">
        This pull request is merged. Its changes landed as one merge commit on <code>{pr.base.branch}</code>;{' '}
        <Link to={`/${owner}/${repo}/commits/${pr.base.branch}`}>see the history</Link>.
      </p>
    );
  }
  if (!data?.commits.length) return <p className="card px-4 py-8 text-sm text-fg-muted text-center">No commits on <code>{pr.head.branch}</code> since it branched.</p>;
  return <CommitList commits={data.commits} owner={owner} repo={repo} />;
};
