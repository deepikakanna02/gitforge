import React, { useState } from 'react';
import { useParams, useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  MapPin, Globe, Building, Twitter, Users, BookOpen,
  Star, GitFork, Lock, UserPlus, UserMinus, Edit3, Package
} from 'lucide-react';
import { usersApi, reposApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Tabs, Tab, TabList, TabPanels, TabPanel } from '@components/ui/Tabs';
import RepoCard from '@components/repository/RepoCard';
import ContributionGraph from '@components/profile/ContributionGraph';
import EmptyState from '@components/ui/EmptyState';
import { SkeletonProfileHeader } from '@components/ui/Skeleton';
import { getAvatarUrl, formatCount, timeAgo } from '@utils/index';
import { Repository, User } from '@/types';

const ProfilePage: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const { user: currentUser } = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const { data: profileData, isLoading, isError } = useQuery({
    queryKey: ['profile', username],
    queryFn: () => usersApi.getProfile(username!).then((r) => r.data.data),
    enabled: !!username,
  });

  const { data: reposData } = useQuery({
    queryKey: ['user-repos', username],
    queryFn: () => reposApi.getUserRepos(username!).then((r) => r.data.data),
    enabled: !!username && activeTab === 'repositories',
  });

  const { data: contributionsData } = useQuery({
    queryKey: ['contributions', username],
    queryFn: () => usersApi.getContributions(username!).then((r) => r.data.data?.contributions || []),
    enabled: !!username,
  });

  const { data: followersData } = useQuery({
    queryKey: ['followers', username],
    queryFn: () => usersApi.getFollowers(username!).then((r) => r.data.data),
    enabled: !!username && activeTab === 'followers',
  });

  const { data: followingData } = useQuery({
    queryKey: ['following', username],
    queryFn: () => usersApi.getFollowing(username!).then((r) => r.data.data),
    enabled: !!username && activeTab === 'following',
  });

  const { data: starsData } = useQuery({
    queryKey: ['starred', username],
    queryFn: () => usersApi.getStarredRepos(username!).then((r) => r.data.data),
    enabled: !!username && activeTab === 'stars',
  });

  const followMutation = useMutation({
    mutationFn: () => usersApi.follow(username!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['profile', username] });
    },
  });

  const profile: User | null = profileData?.user || null;
  const isOwnProfile = currentUser?.username === username;
  const isFollowing = profile?.followers.includes(currentUser?._id || '') || false;

  if (isLoading) return <div className="page-container py-8"><SkeletonProfileHeader /></div>;
  if (isError || !profile) {
    return (
      <div className="page-container py-16 text-center">
        <h1 className="text-2xl font-bold text-fg-DEFAULT mb-2">User not found</h1>
        <p className="text-fg-muted mb-4">The user <strong>@{username}</strong> doesn't exist.</p>
        <Link to="/" className="btn-primary btn">Go home</Link>
      </div>
    );
  }

  return (
    <div className="page-container py-8">
      <div className="flex flex-col md:flex-row gap-8">
        {/* ─ Left Sidebar ── */}
        <aside className="md:w-72 shrink-0">
          <div className="flex flex-col items-center md:items-start">
            <img
              src={getAvatarUrl(profile.avatar, profile.username)}
              alt={profile.username}
              className="w-64 md:w-full max-w-[260px] rounded-full md:rounded-[2rem] avatar border-4 border-border-DEFAULT mb-4"
            />

            <h1 className="text-2xl font-bold text-fg-DEFAULT">{profile.displayName}</h1>
            <p className="text-lg text-fg-muted mb-3">{profile.username}</p>

            {profile.bio && <p className="text-sm text-fg-DEFAULT mb-4 text-center md:text-left">{profile.bio}</p>}

            {isOwnProfile ? (
              <Link to="/settings/profile" className="btn-secondary btn w-full mb-4">
                <Edit3 className="w-4 h-4" /> Edit profile
              </Link>
            ) : currentUser ? (
              <button
                onClick={() => followMutation.mutate()}
                disabled={followMutation.isPending}
                className={`btn w-full mb-4 ${isFollowing ? 'btn-secondary' : 'btn-primary'}`}
              >
                {isFollowing ? <><UserMinus className="w-4 h-4" /> Unfollow</> : <><UserPlus className="w-4 h-4" /> Follow</>}
              </button>
            ) : null}

            {/* Stats */}
            <div className="flex items-center gap-4 text-sm text-fg-muted mb-4 flex-wrap">
              <button onClick={() => setSearchParams({ tab: 'followers' })} className="flex items-center gap-1 hover:text-accent-fg">
                <Users className="w-4 h-4" />
                <strong className="text-fg-DEFAULT">{formatCount(profile.followers.length)}</strong> followers
              </button>
              <button onClick={() => setSearchParams({ tab: 'following' })} className="flex items-center gap-1 hover:text-accent-fg">
                <strong className="text-fg-DEFAULT">{formatCount(profile.following.length)}</strong> following
              </button>
            </div>

            {/* Info */}
            <div className="space-y-2 text-sm text-fg-muted w-full">
              {profile.company && <div className="flex items-center gap-2"><Building className="w-4 h-4 shrink-0" /> {profile.company}</div>}
              {profile.location && <div className="flex items-center gap-2"><MapPin className="w-4 h-4 shrink-0" /> {profile.location}</div>}
              {profile.website && (
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 shrink-0" />
                  <a href={profile.website} target="_blank" rel="noopener noreferrer" className="text-accent-fg hover:underline truncate">
                    {profile.website.replace(/^https?:\/\//, '')}
                  </a>
                </div>
              )}
              {profile.twitterUsername && (
                <div className="flex items-center gap-2">
                  <Twitter className="w-4 h-4 shrink-0" />
                  <a href={`https://twitter.com/${profile.twitterUsername}`} target="_blank" rel="noopener noreferrer" className="text-accent-fg hover:underline">
                    @{profile.twitterUsername}
                  </a>
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* ─ Main Content ── */}
        <main className="flex-1 min-w-0">
          <Tabs defaultTab={activeTab} onChange={(tab) => setSearchParams({ tab })}>
            <TabList className="mb-6">
              <Tab id="overview" icon={<BookOpen className="w-4 h-4" />}>Overview</Tab>
              <Tab id="repositories" icon={<Package className="w-4 h-4" />} count={profileData?.repositoriesCount}>
                Repositories
              </Tab>
              <Tab id="stars" icon={<Star className="w-4 h-4" />}>Stars</Tab>
              <Tab id="followers" icon={<Users className="w-4 h-4" />} count={profile.followers.length}>
                Followers
              </Tab>
              <Tab id="following" icon={<Users className="w-4 h-4" />}>Following</Tab>
            </TabList>

            <TabPanels>
              {/* Overview */}
              <TabPanel id="overview">
                <div className="card p-4 mb-6">
                  <ContributionGraph contributions={contributionsData || []} />
                </div>

                {/* Pinned repos */}
                {profile.pinnedRepositories.length > 0 && (
                  <div className="mb-6">
                    <h2 className="text-sm font-semibold text-fg-DEFAULT mb-3">Pinned</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {profile.pinnedRepositories.map((repoId) => (
                        <div key={repoId} className="skeleton h-28 rounded-lg" />
                      ))}
                    </div>
                  </div>
                )}
              </TabPanel>

              {/* Repositories */}
              <TabPanel id="repositories">
                <div className="flex items-center justify-between mb-4">
                  <input type="text" placeholder="Find a repository…" className="input max-w-xs" />
                  {isOwnProfile && <Link to="/new" className="btn-primary btn-sm">New</Link>}
                </div>
                <div className="card divide-y divide-border-DEFAULT">
                  {reposData?.repositories?.map((repo: Repository) => (
                    <div key={repo._id} className="px-4">
                      <RepoCard repo={repo} />
                    </div>
                  ))}
                  {!reposData?.repositories?.length && (
                    <EmptyState preset="noRepos" action={isOwnProfile ? { label: 'Create repository', href: '/new' } : undefined} />
                  )}
                </div>
              </TabPanel>

              {/* Stars */}
              <TabPanel id="stars">
                <div className="card divide-y divide-border-DEFAULT">
                  {starsData?.repositories?.map((repo: Repository) => (
                    <div key={repo._id} className="px-4">
                      <RepoCard repo={repo} showOwner />
                    </div>
                  ))}
                  {!starsData?.repositories?.length && <EmptyState preset="noStars" />}
                </div>
              </TabPanel>

              {/* Followers */}
              <TabPanel id="followers">
                {followersData?.followers?.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {followersData.followers.map((u: User) => (
                      <Link key={u._id} to={`/${u.username}`} className="card p-4 flex items-center gap-3 hover:border-accent-emphasis transition-colors no-underline">
                        <img src={getAvatarUrl(u.avatar, u.username)} alt={u.username} className="w-10 h-10 rounded-full avatar" />
                        <div>
                          <p className="font-medium text-fg-DEFAULT">{u.displayName}</p>
                          <p className="text-sm text-fg-muted">{u.username}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <EmptyState preset="noFollowers" />
                )}
              </TabPanel>

              {/* Following */}
              <TabPanel id="following">
                {followingData?.following?.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {followingData.following.map((u: User) => (
                      <Link key={u._id} to={`/${u.username}`} className="card p-4 flex items-center gap-3 hover:border-accent-emphasis transition-colors no-underline">
                        <img src={getAvatarUrl(u.avatar, u.username)} alt={u.username} className="w-10 h-10 rounded-full avatar" />
                        <div>
                          <p className="font-medium text-fg-DEFAULT">{u.displayName}</p>
                          <p className="text-sm text-fg-muted">{u.username}</p>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <EmptyState preset="noFollowers" />
                )}
              </TabPanel>
            </TabPanels>
          </Tabs>
        </main>
      </div>
    </div>
  );
};

export default ProfilePage;
