import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { GitPullRequest, ArrowLeft, GitMerge, Send, AlertCircle } from 'lucide-react';
import { pullsApi, reposApi, getApiError } from '@services/api';

const NewPullRequestPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [head, setHead] = useState('');
  const [base, setBase] = useState('main');
  const [isDraft, setIsDraft] = useState(false);
  const [error, setError] = useState('');

  // Fetch repository info to get available branches
  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });

  const repository = repoData?.repository;
  const branches: string[] = repository?.branches || ['main'];

  // Set defaults when repo loads
  React.useEffect(() => {
    if (repository) {
      setBase(repository.defaultBranch || 'main');
      // Suggest a non-default branch as head if available
      const nonDefault = branches.find((b) => b !== repository.defaultBranch);
      if (nonDefault) setHead(nonDefault);
    }
  }, [repository]);

  const createMutation = useMutation({
    mutationFn: () =>
      pullsApi.create(owner!, repo!, {
        title: title.trim(),
        body: body.trim(),
        head,
        base,
        isDraft,
      }),
    onSuccess: (res) => {
      const number = res.data?.data?.pullRequest?.number;
      if (number) {
        navigate(`/${owner}/${repo}/pull/${number}`);
      } else {
        navigate(`/${owner}/${repo}/pull`);
      }
    },
    onError: (err) => {
      setError(getApiError(err));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Pull request title is required');
      return;
    }
    if (title.trim().length > 256) {
      setError('Title must be 256 characters or less');
      return;
    }
    if (!head) {
      setError('Please select the branch you want to merge from');
      return;
    }
    if (head === base) {
      setError('The head and base branches must be different');
      return;
    }

    createMutation.mutate();
  };

  return (
    <div className="page-container py-8 max-w-3xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-sm">
        <Link to={`/${owner}/${repo}/pull`} className="flex items-center gap-1.5 text-fg-muted hover:text-accent-fg transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back to Pull Requests
        </Link>
        <span className="text-fg-muted">/</span>
        <span className="text-fg-DEFAULT font-medium">New Pull Request</span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="card p-6"
      >
        <div className="flex items-center gap-3 mb-6">
          <GitPullRequest className="w-5 h-5 text-success-fg" />
          <h1 className="text-xl font-bold text-fg-DEFAULT">Open a new pull request</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Branch comparison */}
          <div className="card p-4 bg-canvas-subtle">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex-1 min-w-32">
                <label htmlFor="pr-base" className="block text-xs font-medium text-fg-muted mb-1">
                  Base branch (merge into)
                </label>
                <select
                  id="pr-base"
                  value={base}
                  onChange={(e) => setBase(e.target.value)}
                  className="input w-full text-sm"
                >
                  {branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <GitMerge className="w-5 h-5 text-fg-muted shrink-0 mt-4" />

              <div className="flex-1 min-w-32">
                <label htmlFor="pr-head" className="block text-xs font-medium text-fg-muted mb-1">
                  Compare branch (from)
                </label>
                <select
                  id="pr-head"
                  value={head}
                  onChange={(e) => setHead(e.target.value)}
                  className="input w-full text-sm"
                >
                  <option value="">Select branch…</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Title */}
          <div>
            <label htmlFor="pr-title" className="block text-sm font-medium text-fg-DEFAULT mb-1.5">
              Title <span className="text-danger-fg">*</span>
            </label>
            <input
              id="pr-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Pull request title"
              maxLength={256}
              required
              className="input w-full"
              autoFocus
            />
            <p className="mt-1 text-xs text-fg-subtle text-right">{title.length}/256</p>
          </div>

          {/* Body */}
          <div>
            <label htmlFor="pr-body" className="block text-sm font-medium text-fg-DEFAULT mb-1.5">
              Description
            </label>
            <textarea
              id="pr-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Describe the changes in this pull request. Markdown is supported."
              rows={10}
              className="input w-full resize-y font-mono text-sm"
            />
          </div>

          {/* Draft toggle */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDraft}
              onChange={(e) => setIsDraft(e.target.checked)}
              className="w-4 h-4 rounded border-border-DEFAULT accent-accent-fg"
            />
            <div>
              <span className="text-sm font-medium text-fg-DEFAULT">Draft pull request</span>
              <p className="text-xs text-fg-muted">Draft PRs cannot be merged until marked as ready.</p>
            </div>
          </label>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-danger-subtle border border-danger-muted text-danger-fg text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              to={`/${owner}/${repo}/pull`}
              className="btn-secondary btn"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={createMutation.isPending || !title.trim() || !head || head === base}
              className="btn-primary btn flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              {isDraft
                ? createMutation.isPending ? 'Creating draft…' : 'Create draft PR'
                : createMutation.isPending ? 'Creating…' : 'Create pull request'
              }
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

export default NewPullRequestPage;
