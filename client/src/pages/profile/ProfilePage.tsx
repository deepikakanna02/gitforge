import React, { useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { MapPin, Globe, Building, AtSign, Users, BookOpen, Star, Pencil, UserPlus, UserMinus, Search } from 'lucide-react';
import { usersApi, reposApi, getApiError } from '@services/api';
import { OrgProfile } from '@pages/org/OrgPage';
import { useAuthStore } from '@store/authStore';
import RepoCard from '@components/repository/RepoCard';
import ContributionGraph from '@components/profile/ContributionGraph';
import ActivityFeed from '@components/activity/ActivityFeed';
import EmptyState from '@components/ui/EmptyState';
import { useToast } from '@components/ui/Toast';
import { getAvatarUrl, formatCount, cn } from '@utils/index';
import { Repository, User, ActivityPage, OrgMembership } from '@/types';

type TabKey = 'overview' | 'repositories' | 'stars' | 'followers' | 'following';
const TABS: TabKey[] = ['overview', 'repositories', 'stars', 'followers', 'following'];

const ListLoading = () => (
  <div className="card divide-y divide-border-muted" aria-busy="true">
    {[...Array(3)].map((_, i) => <div key={i} className="p-4"><div className="skeleton h-4 w-1/3 mb-2" /><div className="skeleton h-3 w-2/3" /></div>)}
  </div>
);

const PeopleGrid: React.FC<{ people?: User[]; loading: boolean; empty: React.ReactNode }> = ({ people, loading, empty }) =>
  loading ? <ListLoading /> : people?.length ? (
    <ul className="grid sm:grid-cols-2 gap-3">
      {people.map((u) => (
        <li key={u._id}>
          <Link to={`/${u.username}`} className="card card-hover p-3 flex items-center gap-3 hover:no-underline">
            <img src={getAvatarUrl(u.avatar, u.username)} alt="" className="w-10 h-10 avatar" />
            <span className="min-w-0">
              <span className="block font-semibold text-fg truncate">{u.displayName || u.username}</span>
              <span className="block text-sm text-fg-muted truncate">{u.username}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  ) : <div className="card">{empty}</div>;

const ProfilePage: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const [params, setParams] = useSearchParams();
  const tab: TabKey = TABS.includes(params.get('tab') as TabKey) ? (params.get('tab') as TabKey) : 'overview';
  const setTab = (t: TabKey) => setParams(t === 'overview' ? {} : { tab: t });
  const { user: me, updateUser } = useAuthStore();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState('');

  const { data: profileData, isLoading, isError } = useQuery({
    queryKey: ['profile', username],
    queryFn: () => usersApi.getProfile(username!).then((r) => r.data.data),
    enabled: !!username,
    retry: false,
  });
  const profile: User | undefined = profileData?.user;
  const stats = profileData?.stats as { repositories: number; starred: number } | undefined;

  const repos = useQuery({
    queryKey: ['user-repos', username],
    queryFn: () => reposApi.getUserRepos(username!).then((r) => (r.data.data?.repositories || []) as Repository[]),
    enabled: !!profile && (tab === 'overview' || tab === 'repositories'),
  });
  const contributions = useQuery({
    queryKey: ['contributions', username],
    queryFn: () => usersApi.getContributions(username!).then((r) => r.data.data?.contributions || []),
    enabled: !!profile && tab === 'overview',
  });
  const stars = useQuery({
    queryKey: ['starred', username],
    queryFn: () => usersApi.getStarredRepos(username!).then((r) => (r.data.data?.repositories || []) as Repository[]),
    enabled: !!profile && tab === 'stars',
  });
  const followers = useQuery({
    queryKey: ['followers', username],
    queryFn: () => usersApi.getFollowers(username!).then((r) => (r.data.data?.followers || []) as User[]),
    enabled: !!profile && tab === 'followers',
  });
  const orgs = useQuery({
    queryKey: ['user-orgs', username],
    queryFn: () => usersApi.getOrganizations(username!).then((r) => (r.data.data?.organizations || []) as OrgMembership[]),
    enabled: !!profile,
  });
  const following = useQuery({
    queryKey: ['following', username],
    queryFn: () => usersApi.getFollowing(username!).then((r) => (r.data.data?.following || []) as User[]),
    enabled: !!profile && tab === 'following',
  });

  const follow = useMutation({
    mutationFn: () => usersApi.follow(username!),
    onSuccess: (res) => {
      const now = !!res.data.data?.following;
      if (me && profile) updateUser({ following: now ? [...me.following, profile._id] : me.following.filter((id) => id !== profile._id) });
      queryClient.invalidateQueries({ queryKey: ['profile', username] });
      queryClient.invalidateQueries({ queryKey: ['followers', username] });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  if (isLoading) {
    return (
      <div className="page-container py-8 grid md:grid-cols-[16rem_minmax(0,1fr)] gap-8" aria-busy="true">
        <div><div className="skeleton w-32 h-32 md:w-full md:h-auto md:aspect-square rounded-full mb-4" /><div className="skeleton h-6 w-40 mb-2" /><div className="skeleton h-4 w-24" /></div>
        <div className="skeleton h-40" />
      </div>
    );
  }
  if (isError || !profile) {
    // Users and organizations share one namespace, so a name that isn't a person may be an organization.
    return (
      <OrgProfile
        name={username!}
        notFound={
          <div className="page-container py-24 text-center">
            <h1 className="display-title text-2xl mb-3">No one goes by <span className="normal-case italic text-accent-fg">“{username}”</span></h1>
            <p className="text-fg-muted mb-6">No person or organization has that name. Check the spelling, or search instead.</p>
            <Link to={`/search?q=${encodeURIComponent(username || '')}&type=users`} className="btn-secondary">Search people</Link>
          </div>
        }
      />
    );
  }

  const isSelf = me?.username === profile.username;
  const isFollowing = !!profileData?.isFollowing;
  const repoList = (repos.data || []).filter((r) => r.name.toLowerCase().includes(filter.toLowerCase()));
  const recent = (repos.data || []).slice(0, 6);
  const tabLabel: Record<TabKey, React.ReactNode> = {
    overview: <><BookOpen className="w-4 h-4" /> Overview</>,
    repositories: <><BookOpen className="w-4 h-4" /> Repositories <span className="tab-counter">{formatCount(stats?.repositories ?? 0)}</span></>,
    stars: <><Star className="w-4 h-4" /> Stars <span className="tab-counter">{formatCount(stats?.starred ?? 0)}</span></>,
    followers: <><Users className="w-4 h-4" /> Followers <span className="tab-counter">{formatCount(profile.followers.length)}</span></>,
    following: <><Users className="w-4 h-4" /> Following <span className="tab-counter">{formatCount(profile.following.length)}</span></>,
  };

  return (
    <div className="page-container py-8">
      <div className="grid grid-cols-1 md:grid-cols-[16rem_minmax(0,1fr)] gap-8">
        <aside aria-label="Profile">
          <div className="flex md:block items-center gap-4 mb-4">
            <img src={getAvatarUrl(profile.avatar, profile.username)} alt="" className="w-20 h-20 md:w-48 md:h-48 avatar border border-border md:mb-4" />
            <div className="min-w-0">
              <h1 className="display-title text-[1.75rem] break-words">{profile.displayName || profile.username}</h1>
              <p className="text-lg text-fg-muted">{profile.username}</p>
            </div>
          </div>
          {profile.bio && <p className="text-fg mb-4 break-words">{profile.bio}</p>}

          {isSelf ? (
            <Link to="/settings/profile" className="btn-secondary w-full mb-4"><Pencil className="w-4 h-4" /> Edit profile</Link>
          ) : me ? (
            <button onClick={() => follow.mutate()} disabled={follow.isPending} aria-pressed={isFollowing} className={cn('w-full mb-4', isFollowing ? 'btn-secondary' : 'btn-primary')}>
              {isFollowing ? <><UserMinus className="w-4 h-4" /> Unfollow</> : <><UserPlus className="w-4 h-4" /> Follow</>}
            </button>
          ) : null}

          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-fg-muted mb-4">
            <Users className="w-4 h-4" />
            <button className="hover:text-accent-fg" onClick={() => setTab('followers')}><strong className="text-fg tabular">{formatCount(profile.followers.length)}</strong> {profile.followers.length === 1 ? 'follower' : 'followers'}</button>
            <span aria-hidden>·</span>
            <button className="hover:text-accent-fg" onClick={() => setTab('following')}><strong className="text-fg tabular">{formatCount(profile.following.length)}</strong> following</button>
          </p>

          <ul className="space-y-1.5 text-sm text-fg">
            {profile.company && <li className="flex items-center gap-2"><Building className="w-4 h-4 text-fg-muted shrink-0" /> {profile.company}</li>}
            {profile.location && <li className="flex items-center gap-2"><MapPin className="w-4 h-4 text-fg-muted shrink-0" /> {profile.location}</li>}
            {profile.website && (
              <li className="flex items-center gap-2 min-w-0"><Globe className="w-4 h-4 text-fg-muted shrink-0" />
                <a href={/^https?:\/\//.test(profile.website) ? profile.website : `https://${profile.website}`} target="_blank" rel="noopener noreferrer me" className="truncate">{profile.website.replace(/^https?:\/\//, '')}</a>
              </li>
            )}
            {profile.twitterUsername && (
              <li className="flex items-center gap-2"><AtSign className="w-4 h-4 text-fg-muted shrink-0" />
                <a href={`https://x.com/${profile.twitterUsername}`} target="_blank" rel="noopener noreferrer me">{profile.twitterUsername}</a>
              </li>
            )}
          </ul>

          {!!orgs.data?.length && (
            <section aria-labelledby="profile-orgs" className="mt-6 pt-4 border-t border-border-muted">
              <h2 id="profile-orgs" className="text-sm font-semibold text-fg mb-2">Organizations</h2>
              <ul className="flex flex-wrap gap-1.5">
                {orgs.data.map((o) => (
                  <li key={o._id}>
                    <Link to={`/${o.username}`} title={o.displayName || o.username} aria-label={o.displayName || o.username}>
                      <img src={getAvatarUrl(o.avatar, o.username)} alt="" className="w-8 h-8 rounded-md border border-border" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>

        <div className="min-w-0">
          <nav aria-label="Profile sections" className="tab-rail mb-6 overflow-x-auto no-scrollbar">
            {TABS.map((t) => (
              <button key={t} className={cn('tab-item', tab === t && 'active')} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
                {tabLabel[t]}
              </button>
            ))}
          </nav>

          {tab === 'overview' && (
            <div className="space-y-8">
              <section aria-label="Contributions" className="card p-4">
                <ContributionGraph contributions={contributions.data || []} username={profile.username} />
              </section>
              <section aria-labelledby="recent-repos">
                <div className="flex items-center justify-between mb-3">
                  <h2 id="recent-repos" className="section-title">Recently updated</h2>
                  {(stats?.repositories ?? 0) > 6 && <button className="text-sm text-accent-fg hover:underline" onClick={() => setTab('repositories')}>All repositories</button>}
                </div>
                {repos.isLoading ? <ListLoading /> : recent.length ? (
                  <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {recent.map((r) => <li key={r._id} className="card card-hover px-4 flex"><RepoCard repo={r} className="flex-1" /></li>)}
                  </ul>
                ) : (
                  <div className="card"><EmptyState compact preset="noRepos" title={isSelf ? "You haven't created a repository yet" : `${profile.username} has no public repositories yet`} description={isSelf ? 'A repository holds a project’s files, issues and history.' : ''} action={isSelf ? { label: 'Create a repository', href: '/new' } : undefined} /></div>
                )}
              </section>
              <section aria-labelledby="profile-activity">
                <h2 id="profile-activity" className="section-title mb-3">Recent activity</h2>
                <div className="card p-4 sm:p-5">
                  <ActivityFeed
                    queryKey={['activity', 'user', profile.username]}
                    fetchPage={(page) => usersApi.getActivity(profile.username, page).then((r) => r.data.data as ActivityPage)}
                    emptyTitle="No recent activity"
                    emptyDescription={isSelf ? 'What you do in repositories from now on will be listed here.' : `What ${profile.username} does in repositories you can see will be listed here.`}
                  />
                </div>
              </section>
            </div>
          )}

          {tab === 'repositories' && (
            <section aria-label="Repositories">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <div className="relative flex-1 min-w-[12rem] max-w-sm">
                  <label htmlFor="profile-repo-filter" className="sr-only">Find a repository</label>
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" aria-hidden />
                  <input id="profile-repo-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a repository" className="input pl-8" />
                </div>
                {isSelf && <Link to="/new" className="btn-primary ml-auto">New repository</Link>}
              </div>
              {repos.isLoading ? <ListLoading /> : repoList.length ? (
                <ul className="card divide-y divide-border-muted">{repoList.map((r) => <li key={r._id} className="px-4"><RepoCard repo={r} /></li>)}</ul>
              ) : (
                <div className="card"><EmptyState compact preset="noRepos" title={filter ? `No repository matches “${filter}”` : 'No repositories yet'} description={filter ? '' : undefined} action={isSelf && !filter ? { label: 'Create a repository', href: '/new' } : undefined} /></div>
              )}
            </section>
          )}

          {tab === 'stars' && (
            <section aria-label="Starred repositories">
              {stars.isLoading ? <ListLoading /> : stars.data?.length ? (
                <ul className="card divide-y divide-border-muted">{stars.data.map((r) => <li key={r._id} className="px-4"><RepoCard repo={r} showOwner /></li>)}</ul>
              ) : <div className="card"><EmptyState compact preset="noStars" /></div>}
            </section>
          )}

          {tab === 'followers' && (
            <PeopleGrid people={followers.data} loading={followers.isLoading} empty={<EmptyState compact preset="noFollowers" />} />
          )}
          {tab === 'following' && (
            <PeopleGrid people={following.data} loading={following.isLoading}
              empty={<EmptyState compact preset="noFollowers" title={isSelf ? "You're not following anyone yet" : `${profile.username} isn't following anyone yet`} description="Following someone puts their public projects on your dashboard." />} />
          )}
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;
