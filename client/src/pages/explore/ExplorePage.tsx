import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Flame, TrendingUp, Users } from 'lucide-react';
import { reposApi, usersApi } from '@services/api';
import RepoCard from '@components/repository/RepoCard';
import { SkeletonCard } from '@components/ui/Skeleton';
import { getAvatarUrl, formatCount } from '@utils/index';
import { Repository, User } from '@/types';
import { Link } from 'react-router-dom';
import { cn } from '@utils/index';

const LANGUAGES = [
  'All', 'JavaScript', 'TypeScript', 'Python', 'Go', 'Rust',
  'Java', 'C++', 'C#', 'Ruby', 'PHP', 'Swift', 'Kotlin',
];

const PERIODS = [
  { label: 'Today', value: 'daily' },
  { label: 'This week', value: 'weekly' },
  { label: 'This month', value: 'monthly' },
];

const ExplorePage: React.FC = () => {
  const [language, setLanguage] = useState('All');
  const [period, setPeriod] = useState('weekly');
  const [section, setSection] = useState<'repositories' | 'developers'>('repositories');

  const { data: reposData, isLoading: reposLoading } = useQuery({
    queryKey: ['trending-repos', period, language],
    queryFn: () =>
      reposApi.getTrending(period, language !== 'All' ? language : undefined)
        .then((r) => r.data.data?.repositories || []),
  });

  const { data: devsData, isLoading: devsLoading } = useQuery({
    queryKey: ['trending-devs'],
    queryFn: () => usersApi.getTrendingDevelopers().then((r) => r.data.data?.users || []),
    enabled: section === 'developers',
  });

  return (
    <div className="page-container py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-fg-DEFAULT mb-2">Explore</h1>
        <p className="text-fg-muted">Find your next project or discover developers you'd like to collaborate with.</p>
      </div>

      {/* Section toggle */}
      <div className="flex items-center gap-3 mb-6">
        <button
          onClick={() => setSection('repositories')}
          className={cn('btn', section === 'repositories' ? 'btn-secondary' : 'btn-ghost')}
        >
          <TrendingUp className="w-4 h-4" /> Trending Repositories
        </button>
        <button
          onClick={() => setSection('developers')}
          className={cn('btn', section === 'developers' ? 'btn-secondary' : 'btn-ghost')}
        >
          <Users className="w-4 h-4" /> Trending Developers
        </button>
      </div>

      {section === 'repositories' && (
        <>
          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-4 mb-6">
            {/* Period */}
            <div className="flex items-center gap-2 bg-canvas-subtle border border-border-DEFAULT rounded-lg p-1">
              {PERIODS.map((p) => (
                <button
                  key={p.value}
                  onClick={() => setPeriod(p.value)}
                  className={cn(
                    'px-3 py-1 text-sm rounded-md transition-all',
                    period === p.value ? 'bg-canvas text-fg-DEFAULT shadow-sm' : 'text-fg-muted hover:text-fg-DEFAULT'
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Language filter */}
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  onClick={() => setLanguage(lang)}
                  className={cn(
                    'px-3 py-1 text-xs rounded-full border transition-all',
                    language === lang
                      ? 'bg-accent-muted border-accent-emphasis text-accent-fg'
                      : 'border-border-DEFAULT text-fg-muted hover:border-border-DEFAULT hover:text-fg-DEFAULT'
                  )}
                >
                  {lang}
                </button>
              ))}
            </div>
          </div>

          {/* Repos */}
          <div className="card divide-y divide-border-DEFAULT">
            {reposLoading ? (
              [...Array(8)].map((_, i) => <div key={i} className="px-4"><SkeletonCard /></div>)
            ) : reposData?.length === 0 ? (
              <div className="p-12 text-center text-fg-muted">No trending repositories found.</div>
            ) : (
              reposData?.map((repo: Repository, i: number) => (
                <motion.div
                  key={repo._id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="px-4 flex items-center"
                >
                  <span className="text-lg font-bold text-fg-subtle w-8 shrink-0">{i + 1}</span>
                  <div className="flex-1"><RepoCard repo={repo} showOwner /></div>
                </motion.div>
              ))
            )}
          </div>
        </>
      )}

      {section === 'developers' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {devsLoading
            ? [...Array(9)].map((_, i) => <SkeletonCard key={i} />)
            : devsData?.map((dev: User, i: number) => (
                <motion.div
                  key={dev._id}
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.05 }}
                >
                  <Link to={`/${dev.username}`} className="card-hover p-5 flex items-start gap-4 block no-underline group">
                    <img src={getAvatarUrl(dev.avatar, dev.username)} alt={dev.username} className="w-14 h-14 rounded-full avatar shrink-0" />
                    <div className="min-w-0">
                      <p className="font-semibold text-fg-DEFAULT group-hover:text-accent-fg transition-colors truncate">{dev.displayName}</p>
                      <p className="text-sm text-fg-muted mb-1">@{dev.username}</p>
                      {dev.bio && <p className="text-xs text-fg-subtle line-clamp-2">{dev.bio}</p>}
                      <p className="text-xs text-fg-subtle mt-1">{formatCount(dev.followers.length)} followers</p>
                    </div>
                  </Link>
                </motion.div>
              ))}
        </div>
      )}
    </div>
  );
};

export default ExplorePage;
