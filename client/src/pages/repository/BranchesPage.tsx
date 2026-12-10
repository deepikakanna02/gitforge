import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, GitPullRequest, Trash2, Plus, Loader2, GitCompare } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { BranchInfo, Repository, RepoPermissions } from '@/types';
import { getAvatarUrl, timeAgo } from '@utils/index';
import { refUrl } from '@utils/ref';
import { useToast } from '@components/ui/Toast';
import Modal from '@components/ui/Modal';
import { branchNameProblem, useCreateBranch } from '@components/repository/BranchMenu';

const NewBranchForm: React.FC<{ owner: string; repo: string; branches: string[]; defaultBranch: string; onDone: () => void }> = ({ owner, repo, branches, defaultBranch, onDone }) => {
  const [name, setName] = useState('');
  const [from, setFrom] = useState(defaultBranch);
  const [touched, setTouched] = useState(false);
  const create = useCreateBranch(owner, repo, onDone);
  const trimmed = name.trim();
  const problem = branches.includes(trimmed) ? 'A branch with this name already exists' : branchNameProblem(trimmed);

  return (
    <form
      className="card p-4 mb-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end"
      onSubmit={(e) => { e.preventDefault(); setTouched(true); if (!problem) create.mutate({ name: trimmed, from }); }}
    >
      <div>
        <label htmlFor="new-branch-name" className="block text-sm font-semibold mb-1.5">Branch name</label>
        <input id="new-branch-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} onBlur={() => setTouched(true)}
          className="input font-mono text-[13px]" placeholder="feature/short-description" autoComplete="off" spellCheck={false}
          aria-invalid={touched && !!problem} aria-describedby="new-branch-help" />
      </div>
      <div>
        <label htmlFor="new-branch-from" className="block text-sm font-semibold mb-1.5">Start from</label>
        <select id="new-branch-from" value={from} onChange={(e) => setFrom(e.target.value)} className="input font-mono text-[13px]">
          {branches.map((b) => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>
      <div className="flex gap-2">
        <button type="submit" className="btn-primary" disabled={create.isPending}>
          {create.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Create branch
        </button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
      <p id="new-branch-help" className={touched && problem ? 'text-xs text-danger-fg sm:col-span-3' : 'text-xs text-fg-muted sm:col-span-3'}>
        {touched && problem ? problem : 'The new branch starts with a copy of every file on the branch you pick.'}
      </p>
    </form>
  );
};

const BranchRow: React.FC<{ b: BranchInfo; owner: string; repo: string; defaultBranch: string; canWrite: boolean; onDelete: (name: string) => void }> = ({ b, owner, repo, defaultBranch, canWrite, onDelete }) => {
  const author = b.commit?.author;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex items-center gap-2 min-w-0">
          <GitBranch className="w-4 h-4 text-fg-muted shrink-0" />
          <Link to={refUrl(owner, repo, 'tree', b.name)} className="font-mono text-[13px] font-semibold text-fg hover:text-accent-fg truncate">{b.name}</Link>
          {b.isDefault && <span className="badge-default shrink-0">default</span>}
        </div>
        {b.commit ? (
          <p className="mt-1 text-xs text-fg-muted flex items-center gap-1.5 min-w-0">
            {author?.user && <img src={getAvatarUrl(author.user.avatar, author.user.username)} alt="" className="w-4 h-4 avatar shrink-0" />}
            <Link to={`/${owner}/${repo}/commit/${b.commit.sha}`} className="truncate text-fg-muted hover:text-accent-fg">{b.commit.message.split('\n')[0]}</Link>
            <span className="shrink-0">· {author?.user?.username ?? author?.name} · {timeAgo(b.commit.date)}</span>
          </p>
        ) : (
          <p className="mt-1 text-xs text-fg-muted">No commits on this branch yet</p>
        )}
      </div>
      <div className="flex items-center gap-2 ml-auto">
        {b.pullRequest ? (
          <Link to={`/${owner}/${repo}/pull/${b.pullRequest.number}`} className="badge-success" title={b.pullRequest.title}>
            <GitPullRequest className="w-3 h-3" /> #{b.pullRequest.number} open
          </Link>
        ) : !b.isDefault ? (
          <Link to={`/${owner}/${repo}/compare?base=${encodeURIComponent(defaultBranch)}&head=${encodeURIComponent(b.name)}`} className="btn-secondary btn-sm">
            <GitCompare className="w-3.5 h-3.5" /> Compare
          </Link>
        ) : null}
        {canWrite && !b.isDefault && (
          <button
            className="btn-ghost btn-icon w-8 h-8 text-fg-muted hover:text-danger-fg"
            aria-label={`Delete branch ${b.name}`}
            title={b.pullRequest ? `Merge or close #${b.pullRequest.number} first` : `Delete ${b.name}`}
            disabled={!!b.pullRequest}
            onClick={() => onDelete(b.name)}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </li>
  );
};

const BranchesPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);

  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });
  const repository: Repository | undefined = repoData?.repository;
  const permissions: RepoPermissions | undefined = repoData?.permissions;

  const { data: branches, isLoading, isError, refetch } = useQuery({
    queryKey: ['branches', owner, repo],
    queryFn: () => reposApi.listBranches(owner!, repo!).then((r) => r.data.data.branches as BranchInfo[]),
    enabled: !!repository,
  });

  const remove = useMutation({
    mutationFn: (name: string) => reposApi.deleteBranch(owner!, repo!, name),
    onSuccess: (_r, name) => {
      setConfirm(null);
      toast.success(`Deleted ${name}`);
      queryClient.invalidateQueries({ queryKey: ['branches', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  if (!repository) return null;
  const canWrite = !!permissions?.canWrite;

  return (
    <div className="page-container py-6 max-w-4xl">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="page-title mr-auto">Branches</h1>
        {canWrite && !creating && (
          <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> New branch</button>
        )}
      </div>

      {creating && (
        <NewBranchForm owner={owner!} repo={repo!} branches={repository.branches} defaultBranch={repository.defaultBranch} onDone={() => setCreating(false)} />
      )}

      {isLoading ? (
        <div className="card divide-y divide-border-muted" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="px-4 py-4"><div className="skeleton h-4 w-48 mb-2" /><div className="skeleton h-3 w-72" /></div>)}
        </div>
      ) : isError ? (
        <div className="card p-6 text-center" role="alert">
          <p className="text-fg-muted mb-3">Couldn't load the branches.</p>
          <button className="btn-secondary" onClick={() => refetch()}>Try again</button>
        </div>
      ) : (
        <>
          <p className="text-sm text-fg-muted mb-3">
            {branches!.length} {branches!.length === 1 ? 'branch' : 'branches'}, most recently changed first
          </p>
          <ul className="card divide-y divide-border-muted" aria-label="Branches">
            {branches!.map((b) => (
              <BranchRow key={b.name} b={b} owner={owner!} repo={repo!} defaultBranch={repository.defaultBranch} canWrite={canWrite} onDelete={setConfirm} />
            ))}
          </ul>
        </>
      )}

      <Modal isOpen={!!confirm} onClose={() => !remove.isPending && setConfirm(null)} title="Delete branch?" size="sm">
        <div className="px-5 py-4">
        <p className="text-sm text-fg-muted mb-5">
          <span className="font-mono text-fg">{confirm}</span> and its files will be removed. Its past commits stay in the history of any branch they were merged into. This can't be undone.
        </p>
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={() => setConfirm(null)} disabled={remove.isPending}>Cancel</button>
          <button className="btn-danger" onClick={() => confirm && remove.mutate(confirm)} disabled={remove.isPending}>
            {remove.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete branch
          </button>
        </div>
        </div>
      </Modal>
    </div>
  );
};

export default BranchesPage;
