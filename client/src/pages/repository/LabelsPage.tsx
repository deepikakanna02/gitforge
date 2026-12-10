import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, Trash2, Loader2, RefreshCw, Tag } from 'lucide-react';
import { issuesApi, reposApi, getApiError } from '@services/api';
import { Label, RepoPermissions } from '@/types';
import { useToast } from '@components/ui/Toast';
import Modal from '@components/ui/Modal';
import EmptyState from '@components/ui/EmptyState';
import { LabelChip } from '@components/repository/Items';

/** Mid-tone swatches that read on light and dark; the chip picks black or white text itself. */
const SWATCHES = ['d73a4a', 'e99695', 'f9d0c4', 'fbca04', 'fef2c0', '0e8a16', 'c2e0c6', '5319e7', 'd4c5f9', '1d76db', 'bfdadc', '8b8b8b'];
const randomSwatch = (except?: string) => {
  const pool = SWATCHES.filter((c) => c !== except);
  return pool[Math.floor(Math.random() * pool.length)];
};
const HEX = /^[0-9a-f]{6}$/i;

type Draft = { name: string; description: string; color: string };

const LabelForm: React.FC<{
  initial: Draft;
  submitLabel: string;
  pending: boolean;
  onSubmit: (d: Draft) => void;
  onCancel: () => void;
  idPrefix: string;
}> = ({ initial, submitLabel, pending, onSubmit, onCancel, idPrefix }) => {
  const [d, setD] = useState<Draft>(initial);
  const color = d.color.replace('#', '');
  const colorOk = HEX.test(color);
  const nameOk = d.name.trim().length > 0 && d.name.trim().length <= 50;
  return (
    <form
      className="p-4 space-y-4"
      onSubmit={(e) => { e.preventDefault(); if (nameOk && colorOk) onSubmit({ ...d, name: d.name.trim(), description: d.description.trim(), color: color.toLowerCase() }); }}
    >
      <div className="min-h-6"><LabelChip label={{ name: d.name.trim() || 'Label preview', color: colorOk ? color : '8b8b8b' }} /></div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,11rem)]">
        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-sm font-semibold mb-1.5">Name</label>
          <input id={`${idPrefix}-name`} autoFocus value={d.name} maxLength={50} onChange={(e) => setD({ ...d, name: e.target.value })} className="input" placeholder="bug" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-desc`} className="block text-sm font-semibold mb-1.5">Description <span className="font-normal text-fg-muted">(optional)</span></label>
          <input id={`${idPrefix}-desc`} value={d.description} maxLength={100} onChange={(e) => setD({ ...d, description: e.target.value })} className="input" placeholder="Something isn't working" />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-color`} className="block text-sm font-semibold mb-1.5">Color</label>
          <div className="flex gap-1.5">
            <button type="button" className="btn-secondary w-9 px-0 shrink-0" aria-label="Pick a different color" onClick={() => setD({ ...d, color: randomSwatch(color) })}
              style={colorOk ? { background: `#${color}` } : undefined}>
              <RefreshCw className="w-4 h-4 mix-blend-difference text-white" />
            </button>
            <div className="relative flex-1">
              <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-subtle font-mono text-[13px]" aria-hidden>#</span>
              <input id={`${idPrefix}-color`} value={color} maxLength={7} onChange={(e) => setD({ ...d, color: e.target.value.replace('#', '') })}
                className="input pl-6 font-mono text-[13px]" aria-invalid={!colorOk} spellCheck={false} autoComplete="off" />
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested colors">
        {SWATCHES.map((c) => (
          <button key={c} type="button" onClick={() => setD({ ...d, color: c })} aria-label={`Use #${c}`} aria-pressed={c === color.toLowerCase()}
            className="w-6 h-6 rounded-md border border-border-muted aria-pressed:ring-2 aria-pressed:ring-accent-fg aria-pressed:ring-offset-1 aria-pressed:ring-offset-canvas"
            style={{ background: `#${c}` }} />
        ))}
      </div>
      {!colorOk && <p className="text-xs text-danger-fg">Use six hex digits, like d73a4a.</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={pending || !nameOk || !colorOk}>
          {pending && <Loader2 className="w-4 h-4 animate-spin" />} {submitLabel}
        </button>
      </div>
    </form>
  );
};

const LabelsPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Label | null>(null);

  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });
  const canWrite = !!(repoData?.permissions as RepoPermissions | undefined)?.canWrite;

  const { data: labels, isLoading, isError, refetch } = useQuery({
    queryKey: ['labels', owner, repo],
    queryFn: () => issuesApi.listLabels(owner!, repo!).then((r) => (r.data.data?.labels || []) as Label[]),
    enabled: !!owner && !!repo,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['labels', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['issues', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['issue', owner, repo] });
  };
  const create = useMutation({
    mutationFn: (d: Draft) => issuesApi.createLabel(owner!, repo!, d),
    onSuccess: (_r, d) => { setCreating(false); refresh(); toast.success(`Created ${d.name}`); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const save = useMutation({
    mutationFn: (v: { id: string; d: Draft }) => issuesApi.updateLabel(owner!, repo!, v.id, v.d),
    onSuccess: () => { setEditing(null); refresh(); toast.success('Label saved'); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const remove = useMutation({
    mutationFn: (l: Label) => issuesApi.deleteLabel(owner!, repo!, l._id),
    onSuccess: (_r, l) => { setDeleting(null); refresh(); toast.success(`Deleted ${l.name}`); },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <div className="page-container py-6 max-w-4xl">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="page-title mr-auto">Labels</h1>
        {canWrite && !creating && <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> New label</button>}
      </div>

      {creating && (
        <div className="card mb-6">
          <LabelForm idPrefix="new-label" initial={{ name: '', description: '', color: randomSwatch() }} submitLabel="Create label"
            pending={create.isPending} onSubmit={(d) => create.mutate(d)} onCancel={() => setCreating(false)} />
        </div>
      )}

      {isLoading ? (
        <div className="card divide-y divide-border-muted" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="px-4 py-4"><div className="skeleton h-5 w-24" /></div>)}
        </div>
      ) : isError ? (
        <div className="card p-6 text-center" role="alert">
          <p className="text-fg-muted mb-3">Couldn't load the labels.</p>
          <button className="btn-secondary" onClick={() => refetch()}>Try again</button>
        </div>
      ) : labels!.length === 0 ? (
        <EmptyState icon={<Tag className="w-5 h-5" />} title="No labels yet"
          description={canWrite ? 'Labels sort issues by kind or priority, like “bug” or “needs design”.' : 'Nobody has added labels to this repository yet.'}
          action={canWrite && !creating ? { label: 'New label', onClick: () => setCreating(true) } : undefined} />
      ) : (
        <>
          <p className="text-sm text-fg-muted mb-3">{labels!.length} {labels!.length === 1 ? 'label' : 'labels'}</p>
          <ul className="card divide-y divide-border-muted" aria-label="Labels">
            {labels!.map((l) => editing === l._id ? (
              <li key={l._id}>
                <LabelForm idPrefix={`edit-${l._id}`} initial={{ name: l.name, description: l.description || '', color: l.color }} submitLabel="Save changes"
                  pending={save.isPending} onSubmit={(d) => save.mutate({ id: l._id, d })} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={l._id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[14rem_minmax(0,1fr)_9rem_auto] items-center gap-x-4 gap-y-1 px-4 py-3">
                <div className="min-w-0"><LabelChip label={l} /></div>
                <p className="text-sm text-fg-muted truncate col-span-2 sm:col-span-1 row-start-2 sm:row-start-auto">{l.description}</p>
                <Link to={`/${owner}/${repo}/issues?label=${encodeURIComponent(l.name)}`} className="text-sm text-fg-muted hover:text-accent-fg tabular hidden sm:block">
                  {l.openIssues ?? 0} open {l.openIssues === 1 ? 'issue' : 'issues'}
                </Link>
                {canWrite ? (
                  <div className="flex gap-1 justify-end">
                    <button className="btn-ghost btn-icon w-8 h-8" aria-label={`Edit ${l.name}`} onClick={() => setEditing(l._id)}><Pencil className="w-4 h-4" /></button>
                    <button className="btn-ghost btn-icon w-8 h-8 hover:text-danger-fg" aria-label={`Delete ${l.name}`} onClick={() => setDeleting(l)}><Trash2 className="w-4 h-4" /></button>
                  </div>
                ) : <span />}
              </li>
            ))}
          </ul>
        </>
      )}

      <Modal isOpen={!!deleting} onClose={() => !remove.isPending && setDeleting(null)} title="Delete label?" size="sm">
        <div className="px-5 py-4">
        {deleting && (
          <>
            <p className="text-sm text-fg-muted mb-5">
              <LabelChip label={deleting} className="mr-1" /> will be removed from every issue and pull request that has it
              {deleting.openIssues ? ` (${deleting.openIssues} open ${deleting.openIssues === 1 ? 'issue' : 'issues'})` : ''}. This can't be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setDeleting(null)} disabled={remove.isPending}>Cancel</button>
              <button className="btn-danger" onClick={() => remove.mutate(deleting)} disabled={remove.isPending}>
                {remove.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete label
              </button>
            </div>
          </>
        )}
        </div>
      </Modal>
    </div>
  );
};

export default LabelsPage;
