import React from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, BookOpen, Users, AlertCircle } from 'lucide-react';
import { searchApi } from '@services/api';
import RepoCard from '@components/repository/RepoCard';
import EmptyState from '@components/ui/EmptyState';
import { SkeletonCard } from '@components/ui/Skeleton';
import { getAvatarUrl, formatCount } from '@utils/index';
import { Repository, User, Issue } from '@/types';
import { cn } from '@utils/index';

type SearchType = 'repositories' | 'users' | 'issues';

/** Search results populate the issue's repository; fall back to nothing if they ever don't. */
const repoName = (repo: Issue['repository']) => (typeof repo === 'object' ? repo?.fullName : '');

const LANGUAGES = ['JavaScript', 'TypeScript', 'Python', 'Go', 'Rust', 'Java', 'C++'];

const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') || '';
  const type = (searchParams.get('type') || 'repositories') as SearchType;
  const language = searchParams.get('language') || '';
  const sort = searchParams.get('sort') || '';

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value); else next.delete(key);
    setSearchParams(next);
  };

  const { data, isLoading } = useQuery({
    queryKey: ['search', q, type, language, sort],
    queryFn: () =>
      searchApi.search({ q, type, ...(language ? { language } : {}), ...(sort ? { sort } : {}) }).then((r) => r.data),
    enabled: !!q,
  });

  const results = data?.data?.results || [];
  const total = data?.meta?.total || 0;

  return (
    <div className="page-container py-8">
      {/* Search header */}
      <div className="mb-6">
        <h1 className="page-title break-words">
          {q ? (
            <>{total.toLocaleString()} {total === 1 ? "result" : "results"} for <span className="normal-case italic text-accent-fg">“{q}”</span></>
          ) : (
            'Search'
          )}
        </h1>
      </div>

      {!q ? (
        <div className="text-center py-20">
          <Search className="w-16 h-16 text-fg-subtle mx-auto mb-4 opacity-40" />
          <p className="text-fg-muted">Search for repositories, users, and issues</p>
        </div>
      ) : (
        <div className="flex gap-8">
          {/* Sidebar filters */}
          <aside className="hidden md:block w-56 shrink-0">
            {/* Type filter */}
            <div className="mb-6">
              <h3 className="section-title mb-3">Type</h3>
              {(['repositories', 'users', 'issues'] as SearchType[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setParam('type', t)}
                  className={cn('w-full text-left flex items-center gap-2 px-3 py-1.5 text-sm rounded-md mb-1 transition-all capitalize',
                    type === t ? 'bg-accent-muted text-accent-fg font-medium' : 'text-fg-muted hover:bg-canvas-subtle hover:text-fg')}
                >
                  {t === 'repositories' && <BookOpen className="w-4 h-4" />}
                  {t === 'users' && <Users className="w-4 h-4" />}
                  {t === 'issues' && <AlertCircle className="w-4 h-4" />}
                  {t}
                </button>
              ))}
            </div>

            {/* Language filter (repos only) */}
            {type === 'repositories' && (
              <div>
                <h3 className="section-title mb-3">Language</h3>
                <button
                  onClick={() => setParam('language', '')}
                  className={cn('w-full text-left px-3 py-1.5 text-sm rounded-md mb-1 transition-all', !language ? 'bg-accent-muted text-accent-fg font-medium' : 'text-fg-muted hover:bg-canvas-subtle')}
                >
                  Any language
                </button>
                {LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    onClick={() => setParam('language', lang)}
                    className={cn('w-full text-left px-3 py-1.5 text-sm rounded-md mb-1 transition-all', language === lang ? 'bg-accent-muted text-accent-fg font-medium' : 'text-fg-muted hover:bg-canvas-subtle')}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            )}
          </aside>

          {/* Results */}
          <div className="flex-1 min-w-0">
            {isLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => <SkeletonCard key={i} />)}
              </div>
            ) : results.length === 0 ? (
              <EmptyState preset="noResults" />
            ) : (
              <div className="card divide-y divide-border">
                {type === 'repositories' && results.map((repo: Repository, _i: number) => (
                  <div key={repo._id} className="px-4">
                    <RepoCard repo={repo} showOwner />
                  </div>
                ))}

                {type === 'users' && results.map((user: User, _i: number) => (
                  <div key={user._id}>
                    <Link to={`/${user.username}`} className="flex items-center gap-4 p-4 hover:bg-canvas-subtle transition-colors no-underline">
                      <img src={getAvatarUrl(user.avatar, user.username)} alt={user.username} className="w-12 h-12 rounded-full avatar" />
                      <div>
                        <p className="font-semibold text-fg">{user.displayName}</p>
                        <p className="text-sm text-fg-muted">{user.username}</p>
                        {user.bio && <p className="text-sm text-fg-subtle mt-0.5">{user.bio}</p>}
                      </div>
                      <p className="ml-auto text-sm text-fg-muted shrink-0">{formatCount(user.followers.length)} followers</p>
                    </Link>
                  </div>
                ))}

                {type === 'issues' && results.map((issue: Issue, _i: number) => (
                  <div key={issue._id}>
                    <div className="p-4 flex items-start gap-3">
                      <AlertCircle className="w-4 h-4 text-success-fg shrink-0 mt-0.5" />
                      <div>
                        <Link to={`/${repoName(issue.repository)}/issues/${issue.number}`} className="font-medium text-fg hover:text-accent-fg">
                          {issue.title}
                        </Link>
                        <p className="text-xs text-fg-muted mt-0.5">
                          {repoName(issue.repository)} #{issue.number}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SearchPage;
