import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Users, Settings, MapPin, Globe, Mail, Search, Loader2, UserPlus, LogOut, X, Building2, AlertCircle, Trash2 } from 'lucide-react';
import { orgsApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { useToast } from '@components/ui/Toast';
import RepoCard from '@components/repository/RepoCard';
import EmptyState from '@components/ui/EmptyState';
import { ROLES } from '@components/repository/CollaboratorsSection';
import { getAvatarUrl, formatCount, cn } from '@utils/index';
import { Organization, OrgMember, OrgRole, OrgRepoPermission, Repository } from '@/types';

const NAME_RULE = /^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/;

const ListLoading = () => (
  <div className="card divide-y divide-border-muted" aria-busy="true">
    {[...Array(3)].map((_, i) => <div key={i} className="p-4"><div className="skeleton h-4 w-1/3 mb-2" /><div className="skeleton h-3 w-2/3" /></div>)}
  </div>
);

// ─── New organization ────────────────────────────────────────────────────────

export const NewOrgPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [description, setDescription] = useState('');
  const nameError = name && !NAME_RULE.test(name) ? 'Use letters, numbers and single hyphens, with no hyphen at the start or end.' : '';

  const create = useMutation({
    mutationFn: () => orgsApi.create({ name: name.trim(), displayName: displayName.trim() || undefined, description: description.trim() || undefined }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['my-orgs'] });
      navigate(`/${res.data.data.organization.username}`);
    },
  });

  return (
    <div className="page-container py-10 max-w-2xl">
      <h1 className="page-title mb-3">Create an organization</h1>
      <p className="text-sm text-fg-muted mb-8 max-w-prose">
        An organization owns repositories on behalf of a group. Its owners control every repository it owns; members get the access you choose for them.
      </p>
      {create.isError && (
        <div role="alert" className="flex items-start gap-2 p-3 mb-5 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{getApiError(create.error)}</span>
        </div>
      )}
      <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); if (name && !nameError) create.mutate(); }}>
        <div>
          <label htmlFor="org-name" className="block text-sm font-medium text-fg mb-1.5">Organization name <span className="text-danger-fg">*</span></label>
          <input id="org-name" className={cn('input max-w-sm', nameError && 'input-error')} value={name} maxLength={39} autoFocus
            onChange={(e) => setName(e.target.value)} aria-invalid={!!nameError} aria-describedby="org-name-hint" placeholder="acme" />
          <p id="org-name-hint" className={cn('mt-1 text-xs', nameError ? 'text-danger-fg' : 'text-fg-muted')}>
            {nameError || (name ? <>Its page and repositories will live at <span className="text-accent-fg">/{name.toLowerCase()}</span>. People and organizations share names, so it can’t match a username.</> : 'Shared with usernames: it must not be taken by a person or another organization.')}
          </p>
        </div>
        <div>
          <label htmlFor="org-display" className="block text-sm font-medium text-fg mb-1.5">Display name <span className="text-fg-subtle">(optional)</span></label>
          <input id="org-display" className="input max-w-sm" value={displayName} maxLength={100} onChange={(e) => setDisplayName(e.target.value)} placeholder="Acme Inc." />
        </div>
        <div>
          <label htmlFor="org-desc" className="block text-sm font-medium text-fg mb-1.5">Description <span className="text-fg-subtle">(optional)</span></label>
          <input id="org-desc" className="input" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} placeholder="What the group works on" />
        </div>
        <div className="divider" />
        <button type="submit" className="btn-primary" disabled={!name || !!nameError || create.isPending}>
          {create.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Create organization
        </button>
      </form>
    </div>
  );
};

// ─── Organization profile ────────────────────────────────────────────────────

type TabKey = 'repositories' | 'people' | 'settings';

/**
 * Shown at /:name when no user has that name. Renders `notFound` when no organization does either.
 */
export const OrgProfile: React.FC<{ name: string; notFound: React.ReactNode }> = ({ name, notFound }) => {
  const [params, setParams] = useSearchParams();
  const { data: org, isLoading, isError } = useQuery({
    queryKey: ['org', name],
    queryFn: () => orgsApi.get(name).then((r) => r.data.data.organization as Organization),
    retry: false,
  });

  if (isLoading) return <div className="page-container py-8" aria-busy="true"><div className="skeleton h-20 w-80 mb-6" /><div className="skeleton h-40" /></div>;
  if (isError || !org) return <>{notFound}</>;

  const isOwner = org.viewerRole === 'owner';
  const tabs: TabKey[] = isOwner ? ['repositories', 'people', 'settings'] : ['repositories', 'people'];
  const tab: TabKey = tabs.includes(params.get('tab') as TabKey) ? (params.get('tab') as TabKey) : 'repositories';
  const setTab = (t: TabKey) => setParams(t === 'repositories' ? {} : { tab: t });
  const label: Record<TabKey, React.ReactNode> = {
    repositories: <><BookOpen className="w-4 h-4" /> Repositories <span className="tab-counter">{formatCount(org.repositoriesCount)}</span></>,
    people: <><Users className="w-4 h-4" /> People <span className="tab-counter">{formatCount(org.membersCount)}</span></>,
    settings: <><Settings className="w-4 h-4" /> Settings</>,
  };

  return (
    <div className="page-container py-8">
      <header className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5 mb-6">
        <img src={getAvatarUrl(org.avatar, org.username)} alt="" className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg border border-border shrink-0" />
        <div className="min-w-0">
          <h1 className="display-title text-[1.75rem] break-words">{org.displayName || org.username}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted mt-1">
            <span className="inline-flex items-center gap-1.5"><Building2 className="w-4 h-4" /> Organization · {org.username}</span>
            {org.location && <span className="inline-flex items-center gap-1.5"><MapPin className="w-4 h-4" /> {org.location}</span>}
            {org.website && (
              <a href={/^https?:\/\//.test(org.website) ? org.website : `https://${org.website}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 min-w-0">
                <Globe className="w-4 h-4 shrink-0" /> <span className="truncate">{org.website.replace(/^https?:\/\//, '')}</span>
              </a>
            )}
            {org.email && <a href={`mailto:${org.email}`} className="inline-flex items-center gap-1.5"><Mail className="w-4 h-4" /> {org.email}</a>}
          </p>
          {org.description && <p className="text-fg mt-2 max-w-prose break-words">{org.description}</p>}
        </div>
      </header>

      <nav aria-label="Organization sections" className="tab-rail mb-6 overflow-x-auto no-scrollbar">
        {tabs.map((t) => (
          <button key={t} className={cn('tab-item', tab === t && 'active')} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>{label[t]}</button>
        ))}
      </nav>

      {tab === 'repositories' && <OrgRepositories org={org} />}
      {tab === 'people' && <OrgPeople org={org} />}
      {tab === 'settings' && isOwner && <OrgSettings org={org} />}
    </div>
  );
};

const OrgRepositories: React.FC<{ org: Organization }> = ({ org }) => {
  const [filter, setFilter] = useState('');
  const { data, isLoading } = useQuery({
    queryKey: ['org-repos', org.username],
    queryFn: () => orgsApi.repositories(org.username).then((r) => (r.data.data?.repositories || []) as Repository[]),
  });
  const { data: mine } = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => orgsApi.mine().then((r) => r.data.data.organizations as { username: string; canCreateRepos: boolean }[]),
    enabled: !!org.viewerRole,
  });
  const canCreate = !!mine?.find((o) => o.username === org.username)?.canCreateRepos;
  const list = (data || []).filter((r) => r.name.toLowerCase().includes(filter.toLowerCase()));
  const newHref = `/new?owner=${encodeURIComponent(org.username)}`;

  return (
    <section aria-label="Repositories">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative flex-1 min-w-[12rem] max-w-sm">
          <label htmlFor="org-repo-filter" className="sr-only">Find a repository</label>
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" aria-hidden />
          <input id="org-repo-filter" type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a repository" className="input pl-8" />
        </div>
        {canCreate && <Link to={newHref} className="btn-primary ml-auto">New repository</Link>}
      </div>
      {isLoading ? <ListLoading /> : list.length ? (
        <ul className="card divide-y divide-border-muted">{list.map((r) => <li key={r._id} className="px-4"><RepoCard repo={r} /></li>)}</ul>
      ) : (
        <div className="card">
          <EmptyState compact preset="noRepos"
            title={filter ? `No repository matches “${filter}”` : `${org.displayName || org.username} has no ${org.viewerRole === 'owner' ? '' : 'visible '}repositories yet`}
            description={filter ? '' : canCreate ? 'Create one here, or move one of yours in from its Settings page.' : ''}
            action={canCreate && !filter ? { label: 'Create a repository', href: newHref } : undefined} />
        </div>
      )}
    </section>
  );
};

const OrgPeople: React.FC<{ org: Organization }> = ({ org }) => {
  const { user: me } = useAuthStore();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const isOwner = org.viewerRole === 'owner';
  const [username, setUsername] = useState('');
  const [role, setRole] = useState<OrgRole>('member');
  const key = ['org-members', org.username];

  const { data: members, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => orgsApi.members(org.username).then((r) => r.data.data.members as OrgMember[]),
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['org', org.username] });
    queryClient.invalidateQueries({ queryKey: ['my-orgs'] });
  };

  const add = useMutation({
    mutationFn: () => orgsApi.setMember(org.username, username.trim(), role),
    onSuccess: (res) => { toast.success(`${res.data.data.user} is now ${role === 'owner' ? 'an owner' : 'a member'}`); setUsername(''); refresh(); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const change = useMutation({
    mutationFn: (v: { username: string; role: OrgRole }) => orgsApi.setMember(org.username, v.username, v.role),
    onSuccess: refresh,
    onError: (err) => { toast.error(getApiError(err)); refresh(); },
  });
  const remove = useMutation({
    mutationFn: (who: string) => orgsApi.removeMember(org.username, who),
    onSuccess: (_r, who) => {
      if (who === me?.username) { toast.success(`You left ${org.username}`); queryClient.invalidateQueries({ queryKey: ['my-orgs'] }); navigate('/'); return; }
      toast.success(`Removed ${who}`);
      refresh();
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <section aria-label="People" className="max-w-3xl space-y-4">
      {isOwner && (
        <form className="card p-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (username.trim()) add.mutate(); }}>
          <div className="flex-1 min-w-[12rem]">
            <label htmlFor="org-add-user" className="block text-sm font-medium text-fg mb-1.5">Add someone by username</label>
            <input id="org-add-user" className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="username" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="org-add-role" className="block text-sm font-medium text-fg mb-1.5">Role</label>
            <select id="org-add-role" className="input w-32" value={role} onChange={(e) => setRole(e.target.value as OrgRole)}>
              <option value="member">Member</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <button type="submit" className="btn-primary" disabled={!username.trim() || add.isPending}>
            {add.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Add
          </button>
          <p className="basis-full text-xs text-fg-muted">They’re added straight away and get a notification. Owners control everything; members get the access set under Settings.</p>
        </form>
      )}

      {isLoading ? <ListLoading /> : (
        <ul className="card divide-y divide-border-muted">
          {(members || []).map((m) => {
            const self = m.user.username === me?.username;
            return (
              <li key={m.user._id} className="flex items-center gap-3 px-4 py-3">
                <img src={getAvatarUrl(m.user.avatar, m.user.username)} alt="" className="w-9 h-9 avatar shrink-0" />
                <Link to={`/${m.user.username}`} className="min-w-0 flex-1 hover:no-underline">
                  <span className="block font-semibold text-fg truncate">{m.user.displayName || m.user.username}{self && <span className="text-fg-muted font-normal"> (you)</span>}</span>
                  <span className="block text-sm text-fg-muted truncate">{m.user.username}</span>
                </Link>
                {isOwner ? (
                  <>
                    <label htmlFor={`role-${m.user._id}`} className="sr-only">Role for {m.user.username}</label>
                    <select id={`role-${m.user._id}`} className="input w-28 h-8 text-sm" value={m.role} disabled={change.isPending}
                      onChange={(e) => change.mutate({ username: m.user.username, role: e.target.value as OrgRole })}>
                      <option value="member">Member</option>
                      <option value="owner">Owner</option>
                    </select>
                    <button className="btn-icon" aria-label={self ? 'Leave organization' : `Remove ${m.user.username}`} title={self ? 'Leave' : 'Remove'}
                      onClick={() => { if (window.confirm(self ? `Leave ${org.username}?` : `Remove ${m.user.username} from ${org.username}?`)) remove.mutate(m.user.username); }}>
                      {self ? <LogOut className="w-4 h-4" /> : <X className="w-4 h-4" />}
                    </button>
                  </>
                ) : (
                  <span className={cn('badge', m.role === 'owner' ? 'badge-success' : 'badge-default')}>{m.role === 'owner' ? 'Owner' : 'Member'}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {org.viewerRole === 'member' && (
        <button className="btn-secondary" disabled={remove.isPending}
          onClick={() => { if (window.confirm(`Leave ${org.username}? You'll lose access to its private repositories.`)) remove.mutate(me!.username); }}>
          <LogOut className="w-4 h-4" /> Leave organization
        </button>
      )}
    </section>
  );
};

const PERMISSIONS: { value: OrgRepoPermission; label: string; hint: string }[] = [
  { value: 'none', label: 'No access', hint: 'Members see only public repositories, plus ones they’re added to' },
  ...ROLES,
];

const OrgSettings: React.FC<{ org: Organization }> = ({ org }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ displayName: '', description: '', website: '', location: '', email: '' });
  const [perm, setPerm] = useState<OrgRepoPermission>('read');
  const [canCreate, setCanCreate] = useState(true);
  const [confirm, setConfirm] = useState('');

  useEffect(() => {
    setForm({ displayName: org.displayName, description: org.description, website: org.website, location: org.location, email: org.email });
    setPerm(org.defaultRepoPermission ?? 'read');
    setCanCreate(org.membersCanCreateRepos ?? true);
  }, [org]);

  const save = useMutation({
    mutationFn: (data: Record<string, unknown>) => orgsApi.update(org.username, data),
    onSuccess: () => { toast.success('Saved'); queryClient.invalidateQueries({ queryKey: ['org', org.username] }); queryClient.invalidateQueries({ queryKey: ['my-orgs'] }); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const del = useMutation({
    mutationFn: () => orgsApi.remove(org.username),
    onSuccess: () => { toast.success(`${org.username} deleted`); queryClient.invalidateQueries({ queryKey: ['my-orgs'] }); navigate('/'); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const field = (key: keyof typeof form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`org-${key}`} className="block text-sm font-medium text-fg mb-1.5">{label}</label>
      <input id={`org-${key}`} className="input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />
    </div>
  );

  return (
    <div className="max-w-2xl space-y-8">
      <section className="card p-6">
        <h2 className="section-title mb-5">Profile</h2>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(form); }}>
          {field('displayName', 'Display name', { maxLength: 100, required: true })}
          {field('description', 'Description', { maxLength: 500 })}
          <div className="grid sm:grid-cols-2 gap-4">
            {field('website', 'Website', { type: 'url', placeholder: 'https://' })}
            {field('location', 'Location', { maxLength: 100 })}
          </div>
          {field('email', 'Public email', { type: 'email' })}
          <button type="submit" className="btn-primary" disabled={save.isPending}>{save.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Save profile</button>
        </form>
      </section>

      <section className="card p-6">
        <h2 className="section-title mb-1">Member access</h2>
        <p className="text-sm text-fg-muted mb-5">Owners always have full access. This sets what members can do in every repository the organization owns; a repository’s Collaborators list can give someone more, never less.</p>
        <fieldset className="space-y-2 mb-5">
          <legend className="block text-sm font-medium text-fg mb-2">Base permission</legend>
          {PERMISSIONS.map((p) => (
            <label key={p.value} className={cn('flex items-start gap-3 p-3 rounded-lg border cursor-pointer', perm === p.value ? 'border-accent-emphasis bg-accent-subtle' : 'border-border')}>
              <input type="radio" name="base-perm" className="mt-1 accent-accent-emphasis" checked={perm === p.value} onChange={() => setPerm(p.value)} />
              <span><span className="block font-medium text-fg">{p.label}</span><span className="block text-sm text-fg-muted">{p.hint}</span></span>
            </label>
          ))}
        </fieldset>
        <label className="flex items-start gap-3 mb-5 cursor-pointer">
          <input type="checkbox" className="mt-1 accent-accent-emphasis" checked={canCreate} onChange={(e) => setCanCreate(e.target.checked)} />
          <span><span className="block font-medium text-fg">Members can create repositories</span><span className="block text-sm text-fg-muted">Otherwise only owners can create repositories here or move them in.</span></span>
        </label>
        <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate({ defaultRepoPermission: perm, membersCanCreateRepos: canCreate })}>
          {save.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Save access
        </button>
      </section>

      <section className="card border-danger-emphasis p-6">
        <h2 className="section-title text-danger-fg mb-1">Delete this organization</h2>
        <p className="text-sm text-fg-muted mb-3">
          {org.repositoriesCount > 0
            ? `It still owns ${org.repositoriesCount} ${org.repositoriesCount === 1 ? 'repository' : 'repositories'}. Transfer or delete them first.`
            : 'This removes the organization and its member list. It can’t be undone.'}
        </p>
        <label htmlFor="org-delete-confirm" className="block text-sm text-fg-muted mb-2">Type <code className="badge-danger badge font-mono">{org.username}</code> to confirm:</label>
        <input id="org-delete-confirm" className="input mb-3 max-w-xs" value={confirm} onChange={(e) => setConfirm(e.target.value)} disabled={org.repositoriesCount > 0} />
        <div>
          <button className="btn-danger btn" disabled={confirm !== org.username || org.repositoriesCount > 0 || del.isPending} onClick={() => del.mutate()}>
            {del.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete organization
          </button>
        </div>
      </section>
    </div>
  );
};
