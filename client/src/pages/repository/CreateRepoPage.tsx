import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Lock, Globe, Check, Loader2, X, AlertCircle } from 'lucide-react';
import { reposApi, orgsApi, getApiError } from '@services/api';
import { OrgMembership } from '@/types';
import { useAuthStore } from '@store/authStore';
import { cn, getAvatarUrl } from '@utils/index';

const schema = z.object({
  name: z
    .string()
    .min(1, 'Repository name is required')
    .max(100)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Only letters, numbers, periods, hyphens, underscores'),
  description: z.string().max(350).optional(),
  isPrivate: z.boolean(),
  initReadme: z.boolean().optional(),
  license: z.string().optional(),
  gitignore: z.string().optional(),
});

type FormData = z.infer<typeof schema>;

const LICENSES = ['None', 'MIT', 'Apache-2.0', 'GPL-3.0', 'BSD-3-Clause', 'ISC', 'MPL-2.0'];
const GITIGNORES = ['None', 'Node', 'Python', 'Java', 'Go', 'Rust', 'C++', 'Swift', 'Ruby'];

const CreateRepoPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [topics, setTopics] = useState<string[]>([]);
  const [topicInput, setTopicInput] = useState('');
  const [serverError, setServerError] = useState('');
  const [params] = useSearchParams();
  const { data: orgs } = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => orgsApi.mine().then((r) => (r.data.data?.organizations || []) as OrgMembership[]),
  });
  const owners = [
    { username: user?.username || '', avatar: user?.avatar, org: false },
    ...(orgs || []).filter((o) => o.canCreateRepos).map((o) => ({ username: o.username, avatar: o.avatar, org: true })),
  ];
  const [ownerChoice, setOwnerChoice] = useState(params.get('owner')?.toLowerCase() || '');
  const owner = owners.find((o) => o.username === ownerChoice) ?? owners[0];
  const ownerName = owner?.username || user?.username;

  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: { isPrivate: false, initReadme: true },
  });

  const nameValue = watch('name', '');
  const isPrivate = watch('isPrivate');

  const addTopic = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const topic = topicInput.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
      if (topic && !topics.includes(topic) && topics.length < 20) {
        setTopics([...topics, topic]);
        setTopicInput('');
      }
    }
  };

  const onSubmit = async (data: FormData) => {
    setServerError('');
    try {
      const res = await reposApi.create({
        ...data,
        initWithReadme: data.initReadme,
        topics,
        ...(owner?.org && { owner: owner.username }),
      });
      const repo = res.data.data?.repository;
      if (!repo?.fullName) {
        throw new Error('Repository created but no fullName returned');
      }
      navigate(`/${repo.fullName}`);
    } catch (err) {
      setServerError(getApiError(err));
    }
  };

  return (
    <div className="page-container py-10 max-w-2xl">
      <div>
        <h1 className="page-title mb-3">Create a new repository</h1>
        <p className="text-sm text-fg-muted mb-8">A repository contains all project files, including revision history.</p>

        {serverError && (
          <div className="flex items-start gap-2 p-3 mb-5 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Owner + Name */}
          <div>
            <div className="flex flex-wrap sm:flex-nowrap items-end gap-2">
              <div className="shrink-0">
                <label htmlFor="repo-owner" className="block text-sm font-medium text-fg mb-2">Owner</label>
                {owners.length > 1 ? (
                  <div className="relative">
                    <img src={getAvatarUrl(owner?.avatar, owner?.username)} alt="" className={cn('absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 pointer-events-none', owner?.org ? 'rounded' : 'rounded-full')} />
                    <select id="repo-owner" className="input pl-9 pr-8 w-auto max-w-[14rem]" value={owner?.username} onChange={(e) => setOwnerChoice(e.target.value)}>
                      <optgroup label="You"><option value={owners[0].username}>{owners[0].username}</option></optgroup>
                      <optgroup label="Organizations">{owners.slice(1).map((o) => <option key={o.username} value={o.username}>{o.username}</option>)}</optgroup>
                    </select>
                  </div>
                ) : (
                  <div id="repo-owner" className="flex items-center gap-2 px-3 h-9 bg-canvas-subtle border border-border rounded text-sm text-fg-muted">
                    <img src={getAvatarUrl(user?.avatar, user?.username)} alt="" className="w-5 h-5 rounded-full" />
                    {user?.username}
                  </div>
                )}
              </div>
              <span className="text-fg-subtle pb-2 hidden sm:inline" aria-hidden>/</span>
              <div className="flex-1 min-w-[12rem]">
                <label htmlFor="repo-name" className="block text-sm font-medium text-fg mb-2">Repository name <span className="text-danger-fg">*</span></label>
                <input
                  {...register('name')}
                  id="repo-name"
                  type="text"
                  className={cn('input w-full', errors.name && 'input-error')}
                  placeholder="my-awesome-project"
                  autoFocus
                />
              </div>
            </div>
            {errors.name && <p className="mt-1 text-xs text-danger-fg">{errors.name.message}</p>}
            {nameValue && !errors.name && (
              <p className="mt-1 text-xs text-fg-muted">
                Your repo will be at: <span className="text-accent-fg">{ownerName}/{nameValue}</span>
              </p>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-fg mb-1.5">Description <span className="text-fg-subtle">(optional)</span></label>
            <input {...register('description')} type="text" className="input" placeholder="A short description of your project" />
          </div>

          {/* Visibility */}
          <div>
            <label className="block text-sm font-medium text-fg mb-3">Visibility</label>
            <div className="space-y-2">
              {[
                { value: false, icon: Globe, label: 'Public', desc: 'Anyone on the internet can see this repository.' },
                { value: true, icon: Lock, label: 'Private', desc: owner?.org ? 'Only the organization’s members and collaborators you choose can see this repository.' : 'Only you and collaborators you choose can see this repository.' },
              ].map(({ value, icon: Icon, label, desc }) => (
                <label
                  key={String(value)}
                  className={cn(
                    'flex items-start gap-4 p-4 rounded-lg border cursor-pointer transition-all',
                    isPrivate === value ? 'border-accent-emphasis bg-accent-subtle' : 'border-border hover:border-accent-emphasis'
                  )}
                >
                  <input type="radio" name="visibility" className="sr-only" checked={isPrivate === value} onChange={() => setValue('isPrivate', value, { shouldDirty: true })} />
                  <div className={cn('w-8 h-8 rounded-full flex items-center justify-center shrink-0', isPrivate === value ? 'bg-accent-muted' : 'bg-canvas-subtle')}>
                    <Icon className={cn('w-4 h-4', isPrivate === value ? 'text-accent-fg' : 'text-fg-muted')} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-fg">{label}</span>
                      {isPrivate === value && <Check className="w-4 h-4 text-accent-fg" />}
                    </div>
                    <p className="text-sm text-fg-muted">{desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div className="divider" />

          {/* Initialize */}
          <div className="space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input {...register('initReadme')} type="checkbox" className="mt-0.5 w-4 h-4 rounded accent-accent-emphasis" />
              <div>
                <p className="text-sm font-medium text-fg">Add a README file</p>
                <p className="text-xs text-fg-muted">Describe your project so others can understand it.</p>
              </div>
            </label>

            <div>
              <label className="block text-sm font-medium text-fg mb-1.5">.gitignore template</label>
              <select {...register('gitignore')} className="input max-w-xs">
                {GITIGNORES.map((g) => <option key={g} value={g === 'None' ? '' : g}>{g}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-fg mb-1.5">License</label>
              <select {...register('license')} className="input max-w-xs">
                {LICENSES.map((l) => <option key={l} value={l === 'None' ? '' : l}>{l}</option>)}
              </select>
            </div>
          </div>

          {/* Topics */}
          <div>
            <label className="block text-sm font-medium text-fg mb-1.5">Topics</label>
            <input
              type="text"
              value={topicInput}
              onChange={(e) => setTopicInput(e.target.value)}
              onKeyDown={addTopic}
              className="input"
              placeholder="Add topics (press Enter or comma)"
            />
            {topics.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {topics.map((t) => (
                  <span key={t} className="badge-accent badge">
                    {t}
                    <button type="button" onClick={() => setTopics(topics.filter((x) => x !== t))} className="ml-1 hover:text-danger-fg">
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="divider" />

          <button type="submit" disabled={isSubmitting} className="btn-primary btn px-6 py-2">
            {isSubmitting ? <><Loader2 className="w-4 h-4 animate-spin" /> Creating...</> : 'Create repository'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default CreateRepoPage;
