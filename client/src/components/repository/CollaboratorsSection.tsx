import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Loader2, X, Users } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { User } from '@/types';
import { getAvatarUrl } from '@utils/index';
import { useToast } from '@components/ui/Toast';

type Permission = 'read' | 'triage' | 'write' | 'admin';
interface Collaborator { user: Pick<User, '_id' | 'username' | 'displayName' | 'avatar'>; permission: Permission }

/** What each role can do, in the words people see in the picker. */
export const ROLES: { value: Permission; label: string; hint: string }[] = [
  { value: 'read', label: 'Read', hint: 'Can see the code, and open and comment on issues and pull requests' },
  { value: 'triage', label: 'Triage', hint: 'Can also label, assign and close issues and pull requests' },
  { value: 'write', label: 'Write', hint: 'Can also edit files, create branches and merge pull requests' },
  { value: 'admin', label: 'Admin', hint: 'Can also change settings and manage who has access' },
];

const RoleSelect: React.FC<{ id: string; value: Permission; onChange: (p: Permission) => void; disabled?: boolean; label: string }> = ({ id, value, onChange, disabled, label }) => (
  <>
    <label htmlFor={id} className="sr-only">{label}</label>
    <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Permission)} className="input w-28 h-8 text-sm">
      {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
    </select>
  </>
);

const CollaboratorsSection: React.FC<{ owner: string; repo: string }> = ({ owner, repo }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [username, setUsername] = useState('');
  const [permission, setPermission] = useState<Permission>('write');
  const key = ['collaborators', owner, repo];

  const { data: people, isLoading, isError, refetch } = useQuery({
    queryKey: key,
    queryFn: () => reposApi.listCollaborators(owner, repo).then((r) => (r.data.data?.collaborators || []) as Collaborator[]),
  });

  const set = useMutation({
    mutationFn: (v: { username: string; permission: Permission }) => reposApi.setCollaborator(owner, repo, v),
    onSuccess: (_r, v) => {
      queryClient.invalidateQueries({ queryKey: key });
      const existed = people?.some((p) => p.user.username === v.username.toLowerCase());
      toast.success(existed ? `${v.username} now has ${v.permission} access` : `Added ${v.username} with ${v.permission} access`);
      if (!existed) setUsername('');
    },
    onError: (err) => toast.error(getApiError(err)),
  });
  const remove = useMutation({
    mutationFn: (name: string) => reposApi.removeCollaborator(owner, repo, name),
    onSuccess: (_r, name) => { queryClient.invalidateQueries({ queryKey: key }); toast.success(`Removed ${name}`); },
    onError: (err) => toast.error(getApiError(err)),
  });

  const trimmed = username.trim().replace(/^@/, '');
  const hint = ROLES.find((r) => r.value === permission)?.hint;

  return (
    <section className="card p-6 mb-6" aria-labelledby="collab-title">
      <h2 id="collab-title" className="section-title mb-1">Collaborators</h2>
      <p className="text-sm text-fg-muted mb-5">People you add here can work in this repository. They're told when you add them.</p>

      <form className="mb-5" onSubmit={(e) => { e.preventDefault(); if (trimmed) set.mutate({ username: trimmed, permission }); }}>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[12rem]">
            <label htmlFor="collab-username" className="block text-sm font-semibold mb-1.5">Username</label>
            <input id="collab-username" value={username} onChange={(e) => setUsername(e.target.value)} className="input" placeholder="their-username" autoComplete="off" spellCheck={false} />
          </div>
          <div>
            <label htmlFor="collab-role" className="block text-sm font-semibold mb-1.5">Role</label>
            <select id="collab-role" value={permission} onChange={(e) => setPermission(e.target.value as Permission)} className="input w-32">
              {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </div>
          <button type="submit" className="btn-primary" disabled={!trimmed || set.isPending}>
            {set.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />} Add
          </button>
        </div>
        <p className="mt-2 text-xs text-fg-muted" aria-live="polite">{hint}.</p>
      </form>

      {isLoading ? (
        <div className="space-y-2" aria-busy="true">{[0, 1].map((i) => <div key={i} className="skeleton h-10 w-full" />)}</div>
      ) : isError ? (
        <p className="text-sm text-fg-muted" role="alert">Couldn't load collaborators. <button className="text-accent-fg font-semibold" onClick={() => refetch()}>Try again</button></p>
      ) : people!.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted border border-dashed border-border-muted rounded-lg px-4 py-4">
          <Users className="w-4 h-4" /> Only you have access right now.
        </p>
      ) : (
        <ul className="border border-border-muted rounded-lg divide-y divide-border-muted" aria-label="Collaborators">
          {people!.map((p) => (
            <li key={p.user._id} className="flex items-center gap-3 px-3 py-2">
              <img src={getAvatarUrl(p.user.avatar, p.user.username)} alt="" className="w-7 h-7 avatar" />
              <Link to={`/${p.user.username}`} className="min-w-0 flex-1 truncate text-sm">
                <span className="font-semibold text-fg">{p.user.username}</span>
                {p.user.displayName && p.user.displayName !== p.user.username && <span className="text-fg-muted"> {p.user.displayName}</span>}
              </Link>
              <RoleSelect id={`role-${p.user._id}`} label={`Role for ${p.user.username}`} value={p.permission}
                disabled={set.isPending} onChange={(perm) => set.mutate({ username: p.user.username, permission: perm })} />
              <button className="btn-ghost btn-icon w-8 h-8 hover:text-danger-fg" aria-label={`Remove ${p.user.username}`}
                disabled={remove.isPending} onClick={() => remove.mutate(p.user.username)}>
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

export default CollaboratorsSection;
