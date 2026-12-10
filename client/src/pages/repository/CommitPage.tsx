import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { GitBranch, ArrowLeft } from 'lucide-react';
import { reposApi } from '@services/api';
import { Commit, User } from '@/types';
import { getAvatarUrl, timeAgo } from '@utils/index';
import { refUrl } from '@utils/ref';
import DiffView from '@components/repository/DiffView';
import EmptyState from '@components/ui/EmptyState';

/** One commit: message, author, parents and its line changes. URL: /:owner/:repo/commit/:sha */
const CommitPage: React.FC = () => {
  const { owner, repo, sha } = useParams<{ owner: string; repo: string; sha: string }>();
  const { data: commit, isLoading, isError } = useQuery({
    queryKey: ['commit', owner, repo, sha],
    queryFn: () => reposApi.getCommit(owner!, repo!, sha!).then((r) => r.data.data.commit as Commit),
    retry: false,
  });

  if (isLoading) {
    return <div className="page-container py-8 space-y-4" aria-busy="true"><div className="skeleton h-8 w-2/3" /><div className="skeleton h-48 w-full" /></div>;
  }
  if (isError || !commit) {
    return (
      <div className="page-container py-16">
        <EmptyState title="Commit not found" description={<>No commit in this repository starts with <code>{sha}</code>. <Link to={`/${owner}/${repo}/commits`}>See the history</Link>.</>} />
      </div>
    );
  }

  const user = typeof commit.author.user === 'object' ? (commit.author.user as User) : null;
  return (
    <div className="page-container py-6 space-y-8">
      <div>
        <Link to={`/${owner}/${repo}/commits/${commit.branch}`} className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg mb-4">
          <ArrowLeft className="w-4 h-4" /> History of {commit.branch}
        </Link>
        <header className="card p-5">
          <h1 className="content-title text-[1.6rem] break-words">{commit.message}</h1>
          {commit.description && <p className="mt-3 text-fg-muted whitespace-pre-wrap break-words">{commit.description}</p>}
          <div className="mt-4 pt-4 border-t border-border-muted flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span className="flex items-center gap-2">
              <img src={getAvatarUrl(user?.avatar, user?.username ?? commit.author.name)} alt="" className="w-6 h-6 avatar" />
              {user ? <Link to={`/${user.username}`} className="font-semibold text-fg">{user.username}</Link> : <span className="font-semibold">{commit.author.name}</span>}
              <span className="text-fg-muted">committed <time dateTime={commit.createdAt}>{timeAgo(commit.createdAt)}</time></span>
            </span>
            <Link to={refUrl(owner!, repo!, 'tree', commit.branch)} className="badge-accent font-mono"><GitBranch className="w-3 h-3" /> {commit.branch}</Link>
            <span className="sm:ml-auto flex flex-wrap items-center gap-3 text-xs text-fg-muted">
              {commit.parents.length > 0 && (
                <span>
                  {commit.parents.length === 1 ? 'Parent' : 'Parents'}{' '}
                  {commit.parents.map((p, i) => (
                    <React.Fragment key={p}>{i > 0 && ' + '}<Link to={`/${owner}/${repo}/commit/${p}`} className="font-mono">{p.slice(0, 7)}</Link></React.Fragment>
                  ))}
                </span>
              )}
              <span>Commit <code className="select-all">{commit.sha}</code></span>
            </span>
          </div>
        </header>
      </div>

      <DiffView
        files={commit.files}
        fileHref={(path) => refUrl(owner!, repo!, 'blob', commit.branch, path)}
        missingNote="This commit was made before line-by-line changes were recorded, so only the counts are available."
      />
    </div>
  );
};

export default CommitPage;
