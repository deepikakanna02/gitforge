import React from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { reposApi } from '@services/api';
import { CommitSummary, Repository } from '@/types';
import { splitRef, refNames } from '@utils/ref';
import BranchMenu from '@components/repository/BranchMenu';
import CommitList from '@components/repository/CommitList';
import EmptyState from '@components/ui/EmptyState';

/** Commit history for one branch, 30 per page. URL: /:owner/:repo/commits/<branch>?page=n */
const CommitsPage: React.FC = () => {
  const params = useParams<{ owner: string; repo: string; '*': string }>();
  const { owner, repo } = params;
  const [search, setSearch] = useSearchParams();
  const page = Math.max(1, Number(search.get('page')) || 1);

  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
  });
  const repository: Repository | undefined = repoData?.repository;
  const { branch } = splitRef(params['*'] || '', refNames(repository), repository?.defaultBranch || 'main');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['commits', owner, repo, branch, 'page', page],
    queryFn: () => reposApi.getCommits(owner!, repo!, branch, page).then((r) => ({
      commits: (r.data.data?.commits ?? []) as CommitSummary[],
      meta: r.data.meta as { total: number; totalPages: number; hasNext: boolean; hasPrev: boolean },
    })),
    enabled: !!repository,
    placeholderData: keepPreviousData,
    retry: false,
  });

  if (!repository) return null;
  const go = (p: number) => { setSearch(p > 1 ? { page: String(p) } : {}); window.scrollTo({ top: 0 }); };

  return (
    <div className="page-container py-6 max-w-4xl">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="page-title mr-auto">History</h1>
        <BranchMenu
          branches={repository.branches}
          current={branch}
          defaultBranch={repository.defaultBranch}
          hrefFor={(b) => `/${owner}/${repo}/commits/${b.split('/').map(encodeURIComponent).join('/')}`}
          owner={owner}
          repo={repo}
        />
      </div>

      {isLoading ? (
        <div className="space-y-3" aria-busy="true">{[...Array(4)].map((_, i) => <div key={i} className="skeleton h-14 w-full" />)}</div>
      ) : isError ? (
        <EmptyState compact title="This branch doesn't exist" description={<>Go to the <Link to={`/${owner}/${repo}/commits/${repository.defaultBranch}`}>history of {repository.defaultBranch}</Link>.</>} />
      ) : !data?.commits.length ? (
        <EmptyState compact title="No commits yet" description="Commits on this branch will be listed here." />
      ) : (
        <>
          <p className="text-sm text-fg-muted mb-5 tabular">{data.meta.total} {data.meta.total === 1 ? 'commit' : 'commits'} on <code>{branch}</code></p>
          <CommitList commits={data.commits} owner={owner!} repo={repo!} />
          {data.meta.totalPages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-center gap-2 mt-8">
              <button className="btn-secondary" disabled={!data.meta.hasPrev} onClick={() => go(page - 1)}><ChevronLeft className="w-4 h-4" /> Newer</button>
              <span className="text-sm text-fg-muted tabular px-2">Page {page} of {data.meta.totalPages}</span>
              <button className="btn-secondary" disabled={!data.meta.hasNext} onClick={() => go(page + 1)}>Older <ChevronRight className="w-4 h-4" /></button>
            </nav>
          )}
        </>
      )}
    </div>
  );
};

export default CommitsPage;
