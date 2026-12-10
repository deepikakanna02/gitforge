import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Trash2, Archive, ArchiveRestore, Save, GitBranch } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { useToast } from '@components/ui/Toast';
import { useForm } from 'react-hook-form';
import CollaboratorsSection from '@components/repository/CollaboratorsSection';
import WebhooksSection from '@components/repository/WebhooksSection';

const RepoSettingsPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
  });

  const repository = data?.repository;

  const { register, handleSubmit, formState: { isSubmitting, isDirty } } = useForm({
    defaultValues: {
      description: repository?.description || '',
      homepage: repository?.homepage || '',
      hasIssues: repository?.hasIssues ?? true,
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => reposApi.updateSettings(owner!, repo!, data),
    onSuccess: () => success('Settings saved!'),
    onError: (err) => error(getApiError(err)),
  });

  const [defaultDraft, setDefaultDraft] = useState<string | null>(null);
  const setDefault = useMutation({
    mutationFn: (branch: string) => reposApi.updateSettings(owner!, repo!, { defaultBranch: branch }),
    onSuccess: (_r, branch) => {
      setDefaultDraft(null);
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['branches', owner, repo] });
      success(`${branch} is now the default branch`);
    },
    onError: (err) => error(getApiError(err)),
  });

  const archive = useMutation({
    mutationFn: (isArchived: boolean) => reposApi.updateSettings(owner!, repo!, { isArchived }),
    onSuccess: (_r, isArchived) => {
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
      success(isArchived ? 'Repository archived. It is now read-only.' : 'Repository unarchived');
    },
    onError: (err) => error(getApiError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: () => reposApi.delete(owner!, repo!),
    onSuccess: () => {
      success('Repository deleted');
      navigate(`/${user?.username}`);
    },
    onError: (err) => error(getApiError(err)),
  });

  const onSave = (data: any) => updateMutation.mutate(data);

  return (
    <div className="page-container py-8 max-w-2xl">
      <h1 className="page-title mb-8">Settings</h1>

      {/* General */}
      <section className="card p-6 mb-6">
        <h2 className="section-title mb-5">General</h2>
        <form onSubmit={handleSubmit(onSave)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg mb-1.5">Repository name</label>
            <input type="text" defaultValue={repo} className="input max-w-sm" readOnly />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg mb-1.5">Description</label>
            <input {...register('description')} type="text" className="input" placeholder="Short description" />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg mb-1.5">Website</label>
            <input {...register('homepage')} type="url" className="input" placeholder="https://example.com" />
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-fg">Features</h3>
            {[
              { key: 'hasIssues', label: 'Issues' },
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-3 cursor-pointer">
                <input {...register(key as any)} type="checkbox" className="w-4 h-4 rounded accent-accent-emphasis" />
                <span className="text-sm text-fg">{label}</span>
              </label>
            ))}
          </div>

          <button type="submit" disabled={isSubmitting || !isDirty} className="btn-primary btn">
            {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</> : <><Save className="w-4 h-4" /> Save changes</>}
          </button>
        </form>
      </section>

      {repository && (
        <section className="card p-6 mb-6" aria-labelledby="default-branch-title">
          <h2 id="default-branch-title" className="section-title mb-1">Default branch</h2>
          <p className="text-sm text-fg-muted mb-4">The branch people see first, and the base for new pull requests and branches.</p>
          <form className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => { e.preventDefault(); if (defaultDraft && defaultDraft !== repository.defaultBranch) setDefault.mutate(defaultDraft); }}>
            <label htmlFor="default-branch" className="sr-only">Default branch</label>
            <div className="relative">
              <GitBranch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-muted pointer-events-none" aria-hidden />
              <select id="default-branch" value={defaultDraft ?? repository.defaultBranch} onChange={(e) => setDefaultDraft(e.target.value)}
                className="input pl-8 w-64 font-mono text-[13px]">
                {repository.branches.map((b: string) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <button type="submit" className="btn-secondary" disabled={!defaultDraft || defaultDraft === repository.defaultBranch || setDefault.isPending}>
              {setDefault.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Update
            </button>
          </form>
        </section>
      )}

      <CollaboratorsSection owner={owner!} repo={repo!} />
      <WebhooksSection owner={owner!} repo={repo!} />

      {/* Danger Zone */}
      <section className="card border-danger-emphasis p-6">
        <h2 className="section-title text-danger-fg mb-5 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5" /> Danger Zone
        </h2>

        <div className="space-y-5">
          {/* Archive */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-fg">Archive this repository</p>
              <p className="text-sm text-fg-muted">Mark this repository as archived and read-only.</p>
            </div>
            {repository?.isArchived ? (
              <button className="btn-secondary btn shrink-0" disabled={archive.isPending} onClick={() => archive.mutate(false)}>
                {archive.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArchiveRestore className="w-4 h-4" />} Unarchive
              </button>
            ) : (
              <button className="btn-danger btn shrink-0" disabled={archive.isPending}
                onClick={() => { if (window.confirm(`Archive ${owner}/${repo}? It becomes read-only until you unarchive it.`)) archive.mutate(true); }}>
                {archive.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Archive className="w-4 h-4" />} Archive
              </button>
            )}
          </div>

          <div className="divider" />

          {/* Delete */}
          <div>
            <p className="font-medium text-fg mb-1">Delete this repository</p>
            <p className="text-sm text-fg-muted mb-3">
              Once deleted, there is no going back. Please be certain.
            </p>
            <p className="text-sm text-fg-muted mb-2">
              Type <code className="badge-danger badge font-mono">{owner}/{repo}</code> to confirm:
            </p>
            <input
              type="text"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              placeholder={`${owner}/${repo}`}
              className="input mb-3 max-w-xs"
            />
            <div>
              <button
                onClick={() => deleteMutation.mutate()}
                disabled={deleteConfirm !== `${owner}/${repo}` || deleteMutation.isPending}
                className="btn-danger btn"
              >
                {deleteMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Trash2 className="w-4 h-4" /> Delete repository</>}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default RepoSettingsPage;
