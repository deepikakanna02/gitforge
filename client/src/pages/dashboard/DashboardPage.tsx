import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Plus, BookOpen, Star, Users, GitCommit, RefreshCw } from 'lucide-react';
import { usersApi, reposApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import RepoCard from '@components/repository/RepoCard';
import ContributionGraph from '@components/profile/ContributionGraph';
import { SkeletonCard } from '@components/ui/Skeleton';
import EmptyState from '@components/ui/EmptyState';
import { getAvatarUrl, formatCount, timeAgo } from '@utils/index';
import { Repository } from '@/types';

const DashboardPage: React.FC = () => {
  const { user } = useAuthStore();

  const { data: dashboard, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => usersApi.getDashboard().then((r) => r.data.data),
    enabled: !!user,
  });

  const { data: contributions } = useQuery({
    queryKey: ['contributions', user?.username],
    queryFn: () => usersApi.getContributions(user!.username).then((r) => r.data.data?.contributions || []),
    enabled: !!user,
  });

  const { data: trendingData } = useQuery({
    queryKey: ['trending-repos'],
    queryFn: () => reposApi.getTrending('weekly').then((r) => r.data.data?.repositories || []),
  });

  return (
    <div className="page-container py-8">
      <div className="flex gap-8">
        {/* ─ Left Sidebar ── */}
        <aside className="hidden lg:block w-72 shrink-0">
          {user && (
            <div className="card p-4 mb-4">
              <Link to={`/${user.username}`}>
                <img
                  src={getAvatarUrl(user.avatar, user.username)}
                  alt={user.username}
                  className="w-14 h-14 rounded-full avatar mb-3"
                />
              </Link>
              <Link to={`/${user.username}`} className="block no-underline">
                <p className="font-semibold text-fg-DEFAULT hover:underline">{user.displayName}</p>
                <p className="text-sm text-fg-muted">{user.username}</p>
              </Link>
              {user.bio && <p className="text-sm text-fg-muted mt-2">{user.bio}</p>}

              <div className="flex items-center gap-4 mt-3 text-sm text-fg-muted">
                <Link to={`/${user.username}?tab=followers`} className="flex items-center gap-1 hover:text-accent-fg no-underline">
                  <Users className="w-3.5 h-3.5" />
                  <strong className="text-fg-DEFAULT">{formatCount(user.followers.length)}</strong> followers
                </Link>
                <Link to={`/${user.username}?tab=following`} className="hover:text-accent-fg no-underline">
                  <strong className="text-fg-DEFAULT">{formatCount(user.following.length)}</strong> following
                </Link>
              </div>
            </div>
          )}

          <h3 className="text-xs font-semibold text-fg-subtle uppercase tracking-wider mb-2">Quick Links</h3>
          <nav className="space-y-0.5 mb-6">
            <Link to="/new" className="sidebar-item"><Plus className="w-4 h-4" /> New repository</Link>
            <Link to={`/${user?.username}`} className="sidebar-item"><BookOpen className="w-4 h-4" /> Your repositories</Link>
            <Link to={`/${user?.username}?tab=stars`} className="sidebar-item"><Star className="w-4 h-4" /> Your stars</Link>
            <Link to="/explore" className="sidebar-item"><RefreshCw className="w-4 h-4" /> Explore</Link>
          </nav>
        </aside>

        {/* ─ Main Content ── */}
        <main className="flex-1 min-w-0">
          {/* Contribution graph */}
          {user && (
            <div className="card p-4 mb-6">
              <ContributionGraph contributions={contributions || []} />
            </div>
          )}

          {/* Following activity */}
          <div className="mb-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-fg-DEFAULT">Recent activity</h2>
            </div>

            {isLoading ? (
              <div className="space-y-3">
                {[...Array(5)].map((_, i) => <SkeletonCard key={i} />)}
              </div>
            ) : dashboard?.followingActivity?.length > 0 ? (
              <div className="card divide-y divide-border-DEFAULT">
                {(dashboard.followingActivity as Repository[]).map((repo) => (
                  <div key={repo._id} className="px-4">
                    <RepoCard repo={repo} showOwner variant="default" />
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                preset="noActivity"
                action={{ label: 'Explore repositories', href: '/explore' }}
              />
            )}
          </div>

          {/* My repos */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-fg-DEFAULT">Your repositories</h2>
              <Link to="/new" className="btn-primary btn-sm">New</Link>
            </div>
            <div className="card divide-y divide-border-DEFAULT">
              {dashboard?.myRepositories?.length > 0 ? (
                dashboard.myRepositories.map((repo: Repository) => (
                  <div key={repo._id} className="px-4">
                    <RepoCard repo={repo} />
                  </div>
                ))
              ) : (
                <EmptyState preset="noRepos" action={{ label: 'Create repository', href: '/new' }} />
              )}
            </div>
          </div>
        </main>

        {/* ─ Right Sidebar ── */}
        <aside className="hidden xl:block w-80 shrink-0">
          <div className="sticky top-20">
            <h3 className="text-xs font-semibold text-fg-subtle uppercase tracking-wider mb-3">Trending repositories</h3>
            <div className="card divide-y divide-border-DEFAULT">
              {trendingData?.slice(0, 5).map((repo: Repository, i: number) => (
                <motion.div
                  key={repo._id}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="p-3"
                >
                  <RepoCard repo={repo} variant="compact" showOwner />
                </motion.div>
              ))}
              {!trendingData && [...Array(5)].map((_, i) => (
                <div key={i} className="p-3"><div className="skeleton h-4 w-full" /></div>
              ))}
            </div>
            <Link to="/explore" className="text-sm text-accent-fg hover:underline mt-2 inline-block">
              Explore more →
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default DashboardPage;
