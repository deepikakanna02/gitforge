import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { motion } from 'framer-motion';
import { Lock, Globe, BookOpen, Check, Loader2, X, AlertCircle } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { cn } from '@utils/index';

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

  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<FormData>({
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
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold text-fg-DEFAULT mb-2">Create a new repository</h1>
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
            <label className="block text-sm font-medium text-fg-DEFAULT mb-2">Repository name <span className="text-danger-fg">*</span></label>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-1.5 bg-canvas-subtle border border-border-DEFAULT rounded text-sm text-fg-muted">
                <img src={user?.avatar || ''} alt="" className="w-5 h-5 rounded-full" />
                {user?.username}
              </div>
              <span className="text-fg-subtle">/</span>
              <input
                {...register('name')}
                type="text"
                className={cn('input flex-1', errors.name && 'input-error')}
                placeholder="my-awesome-project"
                autoFocus
              />
            </div>
            {errors.name && <p className="mt-1 text-xs text-danger-fg">{errors.name.message}</p>}
            {nameValue && !errors.name && (
              <p className="mt-1 text-xs text-fg-muted">
                Your repo will be at: <span className="text-accent-fg">{user?.username}/{nameValue}</span>
              </p>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Description <span className="text-fg-subtle">(optional)</span></label>
            <input {...register('description')} type="text" className="input" placeholder="A short description of your project" />
          </div>

          {/* Visibility */}
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-3">Visibility</label>
            <div className="space-y-2">
              {[
                { value: false, icon: Globe, label: 'Public', desc: 'Anyone on the internet can see this repository.' },
                { value: true, icon: Lock, label: 'Private', desc: 'Only you and collaborators you choose can see this repository.' },
              ].map(({ value, icon: Icon, label, desc }) => (
                <label
                  key={String(value)}
                  className={cn(
                    'flex items-start gap-4 p-4 rounded-lg border cursor-pointer transition-all',
                    isPrivate === value ? 'border-accent-emphasis bg-accent-subtle' : 'border-border-DEFAULT hover:border-accent-emphasis'
                  )}
                >
                  <input type="radio" value={String(value)} className="hidden" {...register('isPrivate', { setValueAs: (v) => v === 'true' })} defaultChecked={!value} />
                  <div className={cn('w-8 h-8 rounded-full flex items-center justify-center shrink-0', isPrivate === value ? 'bg-accent-muted' : 'bg-canvas-subtle')}>
                    <Icon className={cn('w-4 h-4', isPrivate === value ? 'text-accent-fg' : 'text-fg-muted')} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-fg-DEFAULT">{label}</span>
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
                <p className="text-sm font-medium text-fg-DEFAULT">Add a README file</p>
                <p className="text-xs text-fg-muted">Describe your project so others can understand it.</p>
              </div>
            </label>

            <div>
              <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">.gitignore template</label>
              <select {...register('gitignore')} className="input max-w-xs">
                {GITIGNORES.map((g) => <option key={g} value={g === 'None' ? '' : g}>{g}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">License</label>
              <select {...register('license')} className="input max-w-xs">
                {LICENSES.map((l) => <option key={l} value={l === 'None' ? '' : l}>{l}</option>)}
              </select>
            </div>
          </div>

          {/* Topics */}
          <div>
            <label className="block text-sm font-medium text-fg-DEFAULT mb-1.5">Topics</label>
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
      </motion.div>
    </div>
  );
};

export default CreateRepoPage;
