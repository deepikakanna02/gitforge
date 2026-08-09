import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Trash2, Archive, Save } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { useToast } from '@components/ui/Toast';
import { useForm } from 'react-hook-form';

const RepoSettingsPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [deleteConfirm, setDeleteConfirm] = useState('');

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
      hasWiki: repository?.hasWiki ?? true,
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => reposApi.updateSettings(owner!, repo!, data),
    onSuccess: () => success('Settings saved!'),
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
      <h1 className="text-2xl font-bold text-fg-DEFAULT mb-8">Repository Settings</h1>

      {/* General */}
      <section className="card p-6 mb-6">
        <h2 className="text-lg font-semibold text-fg-DEFAULT mb-5">General</h2>
        <form onSubmit={handleSubmit(onSave)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Repository name</label>
            <input type="text" defaultValue={repo} className="input max-w-sm" readOnly />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Description</label>
            <input {...register('description')} type="text" className="input" placeholder="Short description" />
          </div>
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Website</label>
            <input {...register('homepage')} type="url" className="input" placeholder="https://example.com" />
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-medium text-fg-DEFAULT">Features</h3>
            {[
              { key: 'hasIssues', label: 'Issues' },
              { key: 'hasWiki', label: 'Wiki' },
            ].map(({ key, label }) => (
              <label key={key} className="flex items-center gap-3 cursor-pointer">
                <input {...register(key as any)} type="checkbox" className="w-4 h-4 rounded accent-accent-emphasis" />
                <span className="text-sm text-fg-DEFAULT">{label}</span>
              </label>
            ))}
          </div>

          <button type="submit" disabled={isSubmitting || !isDirty} className="btn-primary btn">
            {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</> : <><Save className="w-4 h-4" /> Save changes</>}
          </button>
        </form>
      </section>

      {/* Danger Zone */}
      <section className="card border-danger-emphasis p-6">
        <h2 className="text-lg font-semibold text-danger-fg mb-5 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5" /> Danger Zone
        </h2>

        <div className="space-y-5">
          {/* Archive */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="font-medium text-fg-DEFAULT">Archive this repository</p>
              <p className="text-sm text-fg-muted">Mark this repository as archived and read-only.</p>
            </div>
            <button className="btn-danger btn shrink-0"><Archive className="w-4 h-4" /> Archive</button>
          </div>

          <div className="divider" />

          {/* Delete */}
          <div>
            <p className="font-medium text-fg-DEFAULT mb-1">Delete this repository</p>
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
