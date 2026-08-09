import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertCircle, CheckCircle2, XCircle, Plus, Search,
  Tag, Milestone, Filter, ChevronDown, MessageSquare
} from 'lucide-react';
import { issuesApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Issue, Label } from '@/types';
import { cn, timeAgo, getContrastColor } from '@utils/index';
import EmptyState from '@components/ui/EmptyState';
import { SkeletonCard } from '@components/ui/Skeleton';

const IssuesPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const [state, setState] = useState<'open' | 'closed'>('open');
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['issues', owner, repo, state, search],
    queryFn: () =>
      issuesApi.list(owner!, repo!, { state, q: search, limit: '50' }).then((r) => r.data),
    enabled: !!owner && !!repo,
  });

  const issues: Issue[] = data?.data?.issues || [];
  const total = data?.meta?.total || 0;
  const openCount = state === 'open' ? total : 0;
  const closedCount = state === 'closed' ? total : 0;

  return (
    <div className="page-container py-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
        <div className="flex items-center gap-2 flex-1 max-w-lg">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search issues..."
              className="input pl-9 w-full"
            />
          </div>
          <button className="btn-secondary btn-sm flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5" /> Labels
          </button>
          <button className="btn-secondary btn-sm flex items-center gap-1.5">
            <Milestone className="w-3.5 h-3.5" /> Milestones
          </button>
        </div>

        {user && (
          <Link to={`/${owner}/${repo}/issues/new`} className="btn-primary btn flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> New issue
          </Link>
        )}
      </div>

      {/* State tabs */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-1 px-4 py-2 border-b border-border-DEFAULT bg-canvas-subtle">
          <button
            onClick={() => setState('open')}
            className={cn('flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-all', state === 'open' ? 'bg-canvas text-fg-DEFAULT font-semibold shadow-sm' : 'text-fg-muted hover:text-fg-DEFAULT')}
          >
            <AlertCircle className="w-4 h-4 text-success-fg" /> Open
          </button>
          <button
            onClick={() => setState('closed')}
            className={cn('flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-all', state === 'closed' ? 'bg-canvas text-fg-DEFAULT font-semibold shadow-sm' : 'text-fg-muted hover:text-fg-DEFAULT')}
          >
            <CheckCircle2 className="w-4 h-4 text-done-fg" /> Closed
          </button>
        </div>

        {isLoading ? (
          <div className="divide-y divide-border-DEFAULT">
            {[...Array(5)].map((_, i) => <div key={i} className="p-4"><SkeletonCard /></div>)}
          </div>
        ) : issues.length === 0 ? (
          <EmptyState
            preset="noIssues"
            action={user ? { label: 'New issue', href: `/${owner}/${repo}/issues/new` } : undefined}
          />
        ) : (
          <div className="divide-y divide-border-DEFAULT">
            {issues.map((issue, i) => (
              <motion.div
                key={issue._id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.03 }}
                className="p-4 hover:bg-canvas-subtle transition-colors flex items-start gap-3"
              >
                {issue.state === 'open' ? (
                  <AlertCircle className="w-4 h-4 text-success-fg shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-done-fg shrink-0 mt-0.5" />
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-start gap-2 flex-wrap">
                    <Link
                      to={`/${owner}/${repo}/issues/${issue.number}`}
                      className="font-semibold text-fg-DEFAULT hover:text-accent-fg transition-colors"
                    >
                      {issue.title}
                    </Link>
                    {issue.labels.map((label: Label) => (
                      <span
                        key={label._id}
                        className="label-chip text-xs font-medium"
                        style={{
                          background: `#${label.color}26`,
                          color: `#${label.color}`,
                          border: `1px solid #${label.color}40`,
                        }}
                      >
                        {label.name}
                      </span>
                    ))}
                  </div>
                  <p className="text-xs text-fg-muted mt-1">
                    #{issue.number} opened {timeAgo(issue.createdAt)} by{' '}
                    <Link to={`/${issue.author.username}`} className="hover:text-accent-fg">
                      {issue.author.username}
                    </Link>
                  </p>
                </div>

                {issue.comments > 0 && (
                  <div className="flex items-center gap-1 text-xs text-fg-muted shrink-0">
                    <MessageSquare className="w-3.5 h-3.5" />
                    {issue.comments}
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default IssuesPage;
