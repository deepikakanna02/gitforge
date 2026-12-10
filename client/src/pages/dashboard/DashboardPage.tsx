import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, Lock, Search } from 'lucide-react';
import { usersApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import RepoCard from '@components/repository/RepoCard';
import ContributionGraph from '@components/profile/ContributionGraph';
import EmptyState from '@components/ui/EmptyState';
import { getAvatarUrl } from '@utils/index';
import { Repository } from '@/types';

interface Dashboard { followingActivity: Repository[]; myRepositories: Repository[]; trending: Repository[] }

const ListSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-3 py-1" aria-busy="true">{[...Array(rows)].map((_, i) => <div key={i} className="skeleton h-4" style={{ width: `${55 + ((i * 13) % 35)}%` }} />)}</div>
);

const DashboardPage: React.FC = () => {
  const { user } = useAuthStore();
  const [filter, setFilter] = useState('');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => usersApi.getDashboard().then((r) => r.data.data as Dashboard),
    enabled: !!user,
  });
  const { data: contributions } = useQuery({
    queryKey: ['contributions', user?.username],
    queryFn: () => usersApi.getContributions(user!.username).then((r) => r.data.data?.contributions || []),
    enabled: !!user,
  });

  if (!user) return null;
  const mine = (data?.myRepositories || []).filter((r) => r.fullName.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="page-container py-8">
      <header className="mb-10 pb-8 border-b border-border-muted flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="section-title mb-3">Dashboard</p>
          <h1 className="display-title text-[clamp(2rem,4.6vw,3.5rem)] break-words">
            Welcome back, <span className="italic text-accent-fg">{user.username}.</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/new" className="btn-primary btn-lg"><Plus className="w-4 h-4" /> New repository</Link>
          <Link to="/explore" className="btn-secondary btn-lg">Explore projects</Link>
        </div>
      </header>
      <div className="grid lg:grid-cols-[16rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)_17rem] gap-8">
        {/* Your repositories */}
        <aside aria-labelledby="your-repos">
          <div className="flex items-center justify-between mb-3">
            <h2 id="your-repos" className="section-title">Your repositories</h2>
            <Link to="/new" className="btn-primary btn-sm"><Plus className="w-3.5 h-3.5" /> New</Link>
          </div>
          {(data?.myRepositories.length ?? 0) > 5 && (
            <div className="relative mb-2">
              <label htmlFor="repo-filter" className="sr-only">Find a repository</label>
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-fg-subtle" aria-hidden />
              <input id="repo-filter" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a repository" className="input h-8 pl-8 text-sm" />
            </div>
          )}
          {isLoading ? <ListSkeleton /> : isError ? (
            <p className="text-sm text-fg-muted">Couldn't load your repositories.</p>
          ) : data!.myRepositories.length === 0 ? (
            <p className="text-sm text-fg-muted">You don't have any repositories yet. <Link to="/new">Create one</Link> to start sharing a project.</p>
          ) : (
            <ul className="space-y-0.5">
              {mine.map((r) => (
                <li key={r._id}>
                  <Link to={`/${r.fullName}`} className="sidebar-item gap-2">
                    <img src={getAvatarUrl(typeof r.owner === 'object' ? r.owner.avatar : undefined, r.fullName.split('/')[0])} alt="" className="w-4 h-4 avatar" />
                    <span className="truncate">{r.fullName}</span>
                    {r.isPrivate && <Lock className="w-3 h-3 text-fg-subtle shrink-0 ml-auto" aria-label="Private" />}
                  </Link>
                </li>
              ))}
              {mine.length === 0 && <li className="px-3 py-2 text-sm text-fg-muted">No repository matches “{filter}”.</li>}
            </ul>
          )}
        </aside>

        {/* Main column */}
        <div className="min-w-0 flex flex-col gap-8">
          <section aria-labelledby="contrib-title" className="card p-4 order-2 lg:order-1">
            <h2 id="contrib-title" className="sr-only">Your contributions</h2>
            <ContributionGraph contributions={contributions || []} />
          </section>

          <section aria-labelledby="following-title" className="order-1 lg:order-2">
            <h2 id="following-title" className="section-title mb-1.5">From people you follow</h2>
            <p className="text-sm text-fg-muted mb-3">Public repositories they've updated most recently.</p>
            {isLoading ? (
              <div className="card p-4"><ListSkeleton rows={5} /></div>
            ) : data?.followingActivity.length ? (
              <ul className="card divide-y divide-border-muted">
                {data.followingActivity.map((repo) => <li key={repo._id} className="px-4"><RepoCard repo={repo} showOwner /></li>)}
              </ul>
            ) : (
              <div className="card">
                <EmptyState
                  compact
                  preset="noActivity"
                  title={user.following.length ? 'Nothing new from people you follow' : "You're not following anyone yet"}
                  description={user.following.length ? 'When they create or update a public repository it will show up here.' : 'Follow people from their profile to see their projects here.'}
                  action={{ label: 'Explore projects', href: '/explore' }}
                />
              </div>
            )}
          </section>
        </div>

        {/* Most starred */}
        <aside aria-labelledby="starred-title" className="hidden xl:block">
          <h2 id="starred-title" className="section-title mb-3">Most starred</h2>
          {isLoading ? <ListSkeleton rows={5} /> : (
            <ul className="space-y-1">
              {(data?.trending || []).map((repo) => <li key={repo._id}><RepoCard repo={repo} variant="compact" showOwner /></li>)}
            </ul>
          )}
          <Link to="/explore" className="text-sm mt-3 inline-block">Explore more projects</Link>
        </aside>
      </div>
    </div>
  );
};

export default DashboardPage;
