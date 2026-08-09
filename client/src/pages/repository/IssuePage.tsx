import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertCircle, CheckCircle2, Lock, MessageSquare,
  Edit3, Loader2, Tag, Users, Milestone as MilestoneIcon
} from 'lucide-react';
import { issuesApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Issue, Comment, Label } from '@/types';
import { cn, timeAgo, formatDate, getAvatarUrl } from '@utils/index';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useToast } from '@components/ui/Toast';

const CommentBox: React.FC<{ comment: Comment }> = ({ comment }) => (
  <div className="flex gap-3">
    <Link to={`/${comment.author.username}`}>
      <img src={getAvatarUrl(comment.author.avatar, comment.author.username)} alt="" className="w-10 h-10 rounded-full avatar shrink-0" />
    </Link>
    <div className="flex-1 min-w-0 card overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 bg-canvas-subtle border-b border-border-DEFAULT">
        <div className="flex items-center gap-2 text-sm">
          <Link to={`/${comment.author.username}`} className="font-semibold text-fg-DEFAULT hover:text-accent-fg">
            {comment.author.username}
          </Link>
          <span className="text-fg-subtle">commented {timeAgo(comment.createdAt)}</span>
          {comment.isEdited && <span className="text-fg-subtle text-xs">(edited)</span>}
        </div>
      </div>
      <div className="p-4 prose-gitforge">
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{comment.body}</ReactMarkdown>
      </div>
    </div>
  </div>
);

const IssuePage: React.FC = () => {
  const { owner, repo, number } = useParams<{ owner: string; repo: string; number: string }>();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const [comment, setComment] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['issue', owner, repo, number],
    queryFn: () => issuesApi.get(owner!, repo!, parseInt(number!)).then((r) => r.data.data),
    enabled: !!owner && !!repo && !!number,
  });

  const issue: Issue | null = data?.issue || null;
  const comments: Comment[] = data?.comments || [];

  const commentMutation = useMutation({
    mutationFn: () => issuesApi.addComment(owner!, repo!, parseInt(number!), comment),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issue', owner, repo, number] });
      setComment('');
      success('Comment added!');
    },
    onError: (err) => error(getApiError(err)),
  });

  const stateMutation = useMutation({
    mutationFn: () => issuesApi.toggleState(owner!, repo!, parseInt(number!)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['issue', owner, repo, number] });
    },
  });

  if (isLoading) {
    return (
      <div className="page-container py-6">
        <div className="skeleton h-8 w-3/4 mb-3" />
        <div className="skeleton h-4 w-48 mb-8" />
        <div className="skeleton h-40 w-full" />
      </div>
    );
  }

  if (!issue) {
    return (
      <div className="page-container py-16 text-center">
        <AlertCircle className="w-12 h-12 text-danger-fg mx-auto mb-3" />
        <h1 className="text-xl font-bold text-fg-DEFAULT mb-2">Issue not found</h1>
        <Link to={`/${owner}/${repo}/issues`} className="btn-primary btn">Back to issues</Link>
      </div>
    );
  }

  const isOpen = issue.state === 'open';
  const canModify = user?.username === owner || user?.username === issue.author.username;

  return (
    <div className="page-container py-6">
      {/* Title */}
      <div className="mb-5">
        <div className="flex items-start gap-3 flex-wrap">
          <h1 className="text-2xl font-bold text-fg-DEFAULT flex-1">{issue.title}</h1>
        </div>
        <div className="flex items-center gap-3 mt-2 flex-wrap">
          <span className={cn('badge px-3 py-1', isOpen ? 'badge-success' : 'badge-done')}>
            {isOpen ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            {isOpen ? 'Open' : 'Closed'}
          </span>
          <span className="text-sm text-fg-muted">
            <Link to={`/${issue.author.username}`} className="font-medium text-fg-DEFAULT hover:text-accent-fg">
              {issue.author.username}
            </Link>{' '}
            opened this issue {timeAgo(issue.createdAt)} · {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          </span>
        </div>
      </div>

      <div className="flex gap-8">
        {/* Main */}
        <div className="flex-1 min-w-0 space-y-5">
          {/* Issue body */}
          <div className="flex gap-3">
            <Link to={`/${issue.author.username}`}>
              <img src={getAvatarUrl(issue.author.avatar, issue.author.username)} alt="" className="w-10 h-10 rounded-full avatar shrink-0" />
            </Link>
            <div className="flex-1 card overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2 bg-canvas-subtle border-b border-border-DEFAULT">
                <span className="text-sm">
                  <span className="font-semibold text-fg-DEFAULT">{issue.author.username}</span>
                  <span className="text-fg-subtle ml-2">opened this on {formatDate(issue.createdAt)}</span>
                </span>
                <span className="badge-default badge text-xs">Author</span>
              </div>
              <div className="p-5 prose-gitforge">
                {issue.body ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{issue.body}</ReactMarkdown>
                ) : (
                  <p className="text-fg-subtle italic">No description provided.</p>
                )}
              </div>
            </div>
          </div>

          {/* Comments */}
          {comments.map((c) => <CommentBox key={c._id} comment={c} />)}

          {/* Add comment */}
          {user ? (
            <div className="flex gap-3">
              <img src={getAvatarUrl(user.avatar, user.username)} alt="" className="w-10 h-10 rounded-full avatar shrink-0" />
              <div className="flex-1 card overflow-hidden">
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={5}
                  className="w-full p-4 bg-transparent text-fg-DEFAULT text-sm resize-none outline-none placeholder:text-fg-subtle border-b border-border-DEFAULT"
                  placeholder="Leave a comment (Markdown supported)"
                />
                <div className="flex items-center justify-between px-4 py-3 bg-canvas-subtle">
                  {canModify && (
                    <button
                      onClick={() => stateMutation.mutate()}
                      disabled={stateMutation.isPending}
                      className="btn-secondary btn-sm"
                    >
                      {isOpen ? 'Close issue' : 'Reopen issue'}
                    </button>
                  )}
                  <button
                    onClick={() => commentMutation.mutate()}
                    disabled={!comment.trim() || commentMutation.isPending}
                    className="btn-primary btn-sm ml-auto"
                  >
                    {commentMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Comment'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="card p-4 text-center text-sm text-fg-muted">
              <Link to="/login" className="text-accent-fg hover:underline">Sign in</Link> to leave a comment.
            </div>
          )}
        </div>

        {/* Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 space-y-5">
          {/* Assignees */}
          <div className="border-b border-border-DEFAULT pb-4">
            <h3 className="text-xs font-semibold text-fg-muted uppercase tracking-wider mb-3 flex items-center gap-2">
              <Users className="w-3.5 h-3.5" /> Assignees
            </h3>
            {issue.assignees.length > 0 ? (
              issue.assignees.map((a) => (
                <Link key={a._id} to={`/${a.username}`} className="flex items-center gap-2 mb-2 no-underline">
                  <img src={getAvatarUrl(a.avatar, a.username)} alt={a.username} className="w-5 h-5 rounded-full avatar" />
                  <span className="text-sm text-fg-DEFAULT">{a.username}</span>
                </Link>
              ))
            ) : (
              <p className="text-sm text-fg-subtle">No one assigned</p>
            )}
          </div>

          {/* Labels */}
          <div className="border-b border-border-DEFAULT pb-4">
            <h3 className="text-xs font-semibold text-fg-muted uppercase tracking-wider mb-3 flex items-center gap-2">
              <Tag className="w-3.5 h-3.5" /> Labels
            </h3>
            {issue.labels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {issue.labels.map((label: Label) => (
                  <span
                    key={label._id}
                    className="label-chip"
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
            ) : (
              <p className="text-sm text-fg-subtle">None yet</p>
            )}
          </div>

          {/* Milestone */}
          <div>
            <h3 className="text-xs font-semibold text-fg-muted uppercase tracking-wider mb-3 flex items-center gap-2">
              <MilestoneIcon className="w-3.5 h-3.5" /> Milestone
            </h3>
            {issue.milestone ? (
              <p className="text-sm text-fg-DEFAULT">{issue.milestone.title}</p>
            ) : (
              <p className="text-sm text-fg-subtle">No milestone</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};

export default IssuePage;
