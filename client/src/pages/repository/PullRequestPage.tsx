import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  GitMerge, GitPullRequest, XCircle, Check, X,
  AlertCircle, MessageSquare, Loader2, ChevronDown
} from 'lucide-react';
import { pullsApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { PullRequest, Comment } from '@/types';
import { cn, timeAgo, formatDate, getAvatarUrl } from '@utils/index';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useToast } from '@components/ui/Toast';
import { Tabs, Tab, TabList, TabPanels, TabPanel } from '@components/ui/Tabs';

const StateBadge: React.FC<{ state: string }> = ({ state }) => {
  const configs = {
    open: { icon: <GitPullRequest className="w-3.5 h-3.5" />, label: 'Open', cls: 'badge-success' },
    merged: { icon: <GitMerge className="w-3.5 h-3.5" />, label: 'Merged', cls: 'badge-done' },
    closed: { icon: <XCircle className="w-3.5 h-3.5" />, label: 'Closed', cls: 'badge-danger' },
  };
  const c = configs[state as keyof typeof configs] || configs.open;
  return <span className={cn('badge px-3 py-1', c.cls)}>{c.icon} {c.label}</span>;
};

const PullRequestPage: React.FC = () => {
  const { owner, repo, number } = useParams<{ owner: string; repo: string; number: string }>();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const [comment, setComment] = useState('');
  const [mergeMethod, setMergeMethod] = useState('merge');

  const { data, isLoading } = useQuery({
    queryKey: ['pr', owner, repo, number],
    queryFn: () => pullsApi.get(owner!, repo!, parseInt(number!)).then((r) => r.data.data),
    enabled: !!owner && !!repo && !!number,
  });

  const pr: PullRequest | null = data?.pullRequest || null;
  const comments: Comment[] = data?.comments || [];

  const commentMutation = useMutation({
    mutationFn: () => pullsApi.addComment(owner!, repo!, parseInt(number!), { body: comment }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pr', owner, repo, number] });
      setComment('');
      success('Comment added!');
    },
    onError: (err) => error(getApiError(err)),
  });

  const mergeMutation = useMutation({
    mutationFn: () => pullsApi.merge(owner!, repo!, parseInt(number!), mergeMethod),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pr', owner, repo, number] });
      success('Pull request merged!');
    },
    onError: (err) => error(getApiError(err)),
  });

  const reviewMutation = useMutation({
    mutationFn: (reviewState: string) =>
      pullsApi.review(owner!, repo!, parseInt(number!), { state: reviewState }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pr', owner, repo, number] });
      success('Review submitted!');
    },
  });

  if (isLoading) {
    return <div className="page-container py-6"><div className="skeleton h-10 w-3/4 mb-4" /><div className="skeleton h-40 w-full" /></div>;
  }

  if (!pr) {
    return (
      <div className="page-container py-16 text-center">
        <h1 className="text-xl font-bold text-fg-DEFAULT mb-2">Pull request not found</h1>
        <Link to={`/${owner}/${repo}/pull`} className="btn-primary btn">Back to pull requests</Link>
      </div>
    );
  }

  const isOwner = user?.username === owner;
  const isAuthor = user?.username === pr.author.username;
  const canMerge = isOwner && pr.state === 'open';
  const canReview = !isAuthor && user && pr.state === 'open';

  return (
    <div className="page-container py-6">
      {/* Title */}
      <div className="mb-5">
        <h1 className="text-2xl font-bold text-fg-DEFAULT mb-2">{pr.title}</h1>
        <div className="flex items-center gap-3 flex-wrap">
          <StateBadge state={pr.state} />
          <span className="text-sm text-fg-muted">
            <Link to={`/${pr.author.username}`} className="font-medium text-fg-DEFAULT hover:text-accent-fg">
              {pr.author.username}
            </Link>{' '}
            wants to merge into{' '}
            <code className="badge-default badge font-mono">{pr.base.branch}</code>
            {' '}from{' '}
            <code className="badge-accent badge font-mono">{pr.head.branch}</code>
            {' '}· {timeAgo(pr.createdAt)}
          </span>
        </div>
      </div>

      <Tabs defaultTab="conversation">
        <TabList className="mb-6">
          <Tab id="conversation" icon={<MessageSquare className="w-4 h-4" />} count={comments.length}>Conversation</Tab>
          <Tab id="files">Files changed</Tab>
        </TabList>

        <TabPanels>
          {/* Conversation */}
          <TabPanel id="conversation">
            <div className="flex gap-8">
              <div className="flex-1 min-w-0 space-y-5">
                {/* Body */}
                <div className="flex gap-3">
                  <img src={getAvatarUrl(pr.author.avatar, pr.author.username)} alt="" className="w-10 h-10 rounded-full avatar shrink-0" />
                  <div className="flex-1 card overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-2 bg-canvas-subtle border-b border-border-DEFAULT">
                      <span className="text-sm font-semibold text-fg-DEFAULT">{pr.author.username}</span>
                      <span className="badge-default badge text-xs">Author</span>
                    </div>
                    <div className="p-5 prose-gitforge">
                      {pr.body ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{pr.body}</ReactMarkdown>
                        : <p className="text-fg-subtle italic">No description provided.</p>}
                    </div>
                  </div>
                </div>

                {/* Comments */}
                {comments.map((c) => (
                  <div key={c._id} className="flex gap-3">
                    <img src={getAvatarUrl(c.author.avatar, c.author.username)} alt="" className="w-10 h-10 rounded-full avatar shrink-0" />
                    <div className="flex-1 card overflow-hidden">
                      <div className="px-4 py-2 bg-canvas-subtle border-b border-border-DEFAULT text-sm">
                        <span className="font-semibold text-fg-DEFAULT">{c.author.username}</span>
                        <span className="text-fg-subtle ml-2">{timeAgo(c.createdAt)}</span>
                      </div>
                      <div className="p-4 prose-gitforge">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{c.body}</ReactMarkdown>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Merge area */}
                {canMerge && (
                  <div className="card p-4 border-success-emphasis">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-8 h-8 rounded-full bg-success-emphasis flex items-center justify-center">
                        <Check className="w-4 h-4 text-white" />
                      </div>
                      <span className="font-medium text-fg-DEFAULT">This branch has no conflicts</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <select value={mergeMethod} onChange={(e) => setMergeMethod(e.target.value)} className="input max-w-xs text-sm">
                        <option value="merge">Merge commit</option>
                        <option value="squash">Squash and merge</option>
                        <option value="rebase">Rebase and merge</option>
                      </select>
                      <button onClick={() => mergeMutation.mutate()} disabled={mergeMutation.isPending} className="btn-primary btn">
                        {mergeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <><GitMerge className="w-4 h-4" /> Merge pull request</>}
                      </button>
                    </div>
                  </div>
                )}

                {/* Add comment */}
                {user && (
                  <div className="flex gap-3">
                    <img src={getAvatarUrl(user.avatar, user.username)} alt="" className="w-10 h-10 rounded-full avatar shrink-0" />
                    <div className="flex-1 card overflow-hidden">
                      <textarea
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        rows={5}
                        className="w-full p-4 bg-transparent text-fg-DEFAULT text-sm resize-none outline-none placeholder:text-fg-subtle border-b border-border-DEFAULT"
                        placeholder="Leave a comment..."
                      />
                      <div className="flex items-center justify-end gap-2 px-4 py-3 bg-canvas-subtle">
                        {canReview && (
                          <>
                            <button onClick={() => reviewMutation.mutate('changes_requested')} className="btn-secondary btn-sm">Request changes</button>
                            <button onClick={() => reviewMutation.mutate('approved')} className="btn-secondary btn-sm text-success-fg">Approve</button>
                          </>
                        )}
                        <button onClick={() => commentMutation.mutate()} disabled={!comment.trim() || commentMutation.isPending} className="btn-primary btn-sm">
                          {commentMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Comment'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Sidebar */}
              <aside className="hidden lg:block w-64 shrink-0">
                <div className="space-y-4">
                  <div>
                    <h3 className="text-xs font-semibold text-fg-subtle uppercase tracking-wider mb-3">Reviewers</h3>
                    {pr.reviewers.length > 0 ? (
                      pr.reviewers.map((r) => (
                        <div key={r.user._id} className="flex items-center gap-2 mb-2">
                          <img src={getAvatarUrl(r.user.avatar, r.user.username)} alt="" className="w-5 h-5 rounded-full avatar" />
                          <span className="text-sm text-fg-DEFAULT flex-1">{r.user.username}</span>
                          {r.state === 'approved' && <Check className="w-3.5 h-3.5 text-success-fg" />}
                          {r.state === 'changes_requested' && <X className="w-3.5 h-3.5 text-danger-fg" />}
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-fg-subtle">No reviewers</p>
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </TabPanel>

          {/* Files Changed (simplified) */}
          <TabPanel id="files">
            <div className="card p-6 text-center text-fg-muted">
              <GitMerge className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p>Diff view shows changes between <code className="font-mono text-accent-fg">{pr.head.branch}</code> and <code className="font-mono text-accent-fg">{pr.base.branch}</code></p>
              <p className="text-sm mt-2">{pr.additions} additions, {pr.deletions} deletions across {pr.changedFiles} files</p>
            </div>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  );
};

export default PullRequestPage;
