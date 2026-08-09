import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { GitMerge, GitPullRequest, XCircle, Plus, MessageSquare } from 'lucide-react';
import { pullsApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { PullRequest } from '@/types';
import { cn, timeAgo } from '@utils/index';
import EmptyState from '@components/ui/EmptyState';
import { SkeletonCard } from '@components/ui/Skeleton';

const StateIcon: React.FC<{ state: string }> = ({ state }) => {
  if (state === 'merged') return <GitMerge className="w-4 h-4 text-done-fg" />;
  if (state === 'closed') return <XCircle className="w-4 h-4 text-danger-fg" />;
  return <GitPullRequest className="w-4 h-4 text-success-fg" />;
};

const PullRequestsPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { user } = useAuthStore();
  const [state, setState] = useState<'open' | 'closed' | 'merged'>('open');

  const { data, isLoading } = useQuery({
    queryKey: ['pulls', owner, repo, state],
    queryFn: () => pullsApi.list(owner!, repo!, { state, limit: '50' }).then((r) => r.data),
    enabled: !!owner && !!repo,
  });

  const prs: PullRequest[] = data?.data?.pullRequests || [];

  return (
    <div className="page-container py-6">
      <div className="flex items-center justify-between mb-5">
        <h2 className="font-semibold text-fg-DEFAULT text-lg">Pull Requests</h2>
        {user && (
          <Link to={`/${owner}/${repo}/compare`} className="btn-primary btn flex items-center gap-1.5">
            <Plus className="w-4 h-4" /> New pull request
          </Link>
        )}
      </div>

      <div className="card overflow-hidden">
        {/* State filter */}
        <div className="flex gap-1 px-4 py-2 border-b border-border-DEFAULT bg-canvas-subtle">
          {(['open', 'closed', 'merged'] as const).map((s) => (
            <button
              key={s}
              onClick={() => setState(s)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-md transition-all capitalize',
                state === s ? 'bg-canvas text-fg-DEFAULT font-semibold shadow-sm' : 'text-fg-muted hover:text-fg-DEFAULT'
              )}
            >
              <StateIcon state={s} /> {s}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="divide-y divide-border-DEFAULT">
            {[...Array(4)].map((_, i) => <div key={i} className="p-4"><SkeletonCard /></div>)}
          </div>
        ) : prs.length === 0 ? (
          <EmptyState preset="noPRs" />
        ) : (
          <div className="divide-y divide-border-DEFAULT">
            {prs.map((pr, i) => (
              <motion.div
                key={pr._id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.03 }}
                className="p-4 hover:bg-canvas-subtle transition-colors flex items-start gap-3"
              >
                <StateIcon state={pr.state} />
                <div className="flex-1 min-w-0">
                  <Link
                    to={`/${owner}/${repo}/pull/${pr.number}`}
                    className="font-semibold text-fg-DEFAULT hover:text-accent-fg"
                  >
                    {pr.title}
                    {pr.isDraft && <span className="ml-2 badge-default badge text-xs">Draft</span>}
                  </Link>
                  <p className="text-xs text-fg-muted mt-1">
                    #{pr.number} {pr.state === 'merged' ? 'merged' : 'opened'} {timeAgo(pr.createdAt)} by{' '}
                    <Link to={`/${pr.author.username}`} className="hover:text-accent-fg">{pr.author.username}</Link>
                    {' '} · <span className="font-mono text-xs">{pr.head.branch} → {pr.base.branch}</span>
                  </p>
                </div>
                {pr.comments > 0 && (
                  <div className="flex items-center gap-1 text-xs text-fg-muted shrink-0">
                    <MessageSquare className="w-3.5 h-3.5" /> {pr.comments}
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

export default PullRequestsPage;
