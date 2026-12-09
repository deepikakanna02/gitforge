import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Send } from 'lucide-react';
import { issuesApi, getApiError } from '@services/api';

const NewIssuePage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');

  const createMutation = useMutation({
    mutationFn: () =>
      issuesApi.create(owner!, repo!, { title: title.trim(), body: body.trim() }),
    onSuccess: (res) => {
      const number = res.data?.data?.issue?.number;
      if (number) {
        navigate(`/${owner}/${repo}/issues/${number}`);
      } else {
        navigate(`/${owner}/${repo}/issues`);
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
      setError('Issue title is required');
      return;
    }
    if (title.trim().length > 256) {
      setError('Title must be 256 characters or less');
      return;
    }

    createMutation.mutate();
  };

  return (
    <div className="page-container py-8 max-w-3xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-sm">
        <Link to={`/${owner}/${repo}/issues`} className="flex items-center gap-1.5 text-fg-muted hover:text-accent-fg transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back to Issues
        </Link>
        <span className="text-fg-muted">/</span>
        <span className="text-fg-DEFAULT font-medium">New Issue</span>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="card p-6"
      >
        <div className="flex items-center gap-3 mb-6">
          <AlertCircle className="w-5 h-5 text-success-fg" />
          <h1 className="text-xl font-bold text-fg-DEFAULT">Open a new issue</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Title */}
          <div>
            <label htmlFor="issue-title" className="block text-sm font-medium text-fg-DEFAULT mb-1.5">
              Title <span className="text-danger-fg">*</span>
            </label>
            <input
              id="issue-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Issue title"
              maxLength={256}
              required
              className="input w-full"
              autoFocus
            />
            <p className="mt-1 text-xs text-fg-subtle text-right">{title.length}/256</p>
          </div>

          {/* Body */}
          <div>
            <label htmlFor="issue-body" className="block text-sm font-medium text-fg-DEFAULT mb-1.5">
              Description
            </label>
            <textarea
              id="issue-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Describe the issue in detail. Markdown is supported."
              rows={12}
              className="input w-full resize-y font-mono text-sm"
            />
          </div>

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
              to={`/${owner}/${repo}/issues`}
              className="btn-secondary btn"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={createMutation.isPending || !title.trim()}
              className="btn-primary btn flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              {createMutation.isPending ? 'Submitting…' : 'Submit new issue'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

export default NewIssuePage;
