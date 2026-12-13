import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, Check, X, MessageSquare, FileDiff, ArrowLeft, AlertTriangle, GitCommitHorizontal } from 'lucide-react';
import { pullsApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { PullRequest, Comment } from '@/types';
import { cn, timeAgo, getAvatarUrl } from '@utils/index';
import { useToast } from '@components/ui/Toast';
import { LabelChip } from '@components/repository/Items';
import { Timeline, TimelineComment, TimelineEvent, CommentComposer, SideSection } from '@components/repository/Timeline';
import { StatePill } from './IssuePage';
import { PullFilesTab, PullCommitsTab } from '@components/repository/PullFiles';
import { groupThreads, LineCommentsApi, LineCommentsProvider, ConversationThread } from '@components/repository/LineComments';

interface PullPermissions { canMerge: boolean; canClose: boolean; canReview: boolean; canComment: boolean }


type ConversationItem = { kind: 'comment'; comment: Comment; at: string } | { kind: 'thread'; thread: ReturnType<typeof groupThreads>[number]; at: string };

/** Plain comments and line threads in time order; replies live inside their thread. */
function conversationItems(comments: Comment[], threads: ReturnType<typeof groupThreads>): ConversationItem[] {
  const inThreads = new Set(threads.flatMap((t) => [t.root._id, ...t.replies.map((r) => r._id)]));
  const items: ConversationItem[] = [
    ...comments.filter((c) => !inThreads.has(c._id)).map((c) => ({ kind: 'comment' as const, comment: c, at: c.createdAt })),
    ...threads.map((t) => ({ kind: 'thread' as const, thread: t, at: t.root.createdAt })),
  ];
  return items.sort((a, b) => a.at.localeCompare(b.at));
}

const PullRequestPage: React.FC = () => {
  const { owner, repo, number } = useParams<{ owner: string; repo: string; number: string }>();
  const num = Number(number);
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [comment, setComment] = useState('');
  const [confirmingMerge, setConfirmingMerge] = useState(false);
  const mergeButton = useRef<HTMLButtonElement>(null);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [tab, setTab] = useState<'conversation' | 'commits' | 'files'>('conversation');
  const [mergeError, setMergeError] = useState('');
  const key = ['pr', owner, repo, number];

  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => pullsApi.get(owner!, repo!, num).then((r) => r.data.data),
    enabled: !!owner && !!repo && !!number,
    retry: false,
  });
  const pr: PullRequest | undefined = data?.pullRequest;
  const comments: Comment[] = useMemo(() => data?.comments || [], [data?.comments]);
  const perms: PullPermissions | undefined = data?.permissions;
  const threads = useMemo(() => groupThreads(comments), [comments]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['pulls', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['pr-count', owner, repo] });
  };
  const addComment = useMutation({
    mutationFn: () => pullsApi.addComment(owner!, repo!, num, { body: comment }),
    onSuccess: () => { setComment(''); refresh(); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const postLineComment = (payload: Record<string, unknown>) =>
    pullsApi.addComment(owner!, repo!, num, payload)
      .then(() => queryClient.invalidateQueries({ queryKey: key }))
      .catch((err) => { toast.error(getApiError(err)); throw err; });
  const lineComments: LineCommentsApi = {
    threads,
    user,
    canComment: !!user && !!perms?.canComment,
    add: (v) => postLineComment(v),
    reply: (rootId, body) => postLineComment({ body, replyTo: rootId }),
  };

  const merge = useMutation({
    mutationFn: () => pullsApi.merge(owner!, repo!, num),
    onMutate: () => setMergeError(''),
    onSuccess: () => {
      setConfirmingMerge(false);
      refresh();
      queryClient.invalidateQueries({ queryKey: ['repo-files', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['commits', owner, repo] });
      toast.success('Pull request merged');
    },
    onError: (err) => setMergeError(getApiError(err)),
  });
  useEffect(() => {
    if (confirmingMerge) confirmButton.current?.focus();
  }, [confirmingMerge]);
  const cancelMerge = () => {
    setConfirmingMerge(false);
    setMergeError('');
    requestAnimationFrame(() => mergeButton.current?.focus());
  };

  const review = useMutation({
    mutationFn: (state: 'approved' | 'changes_requested') => pullsApi.review(owner!, repo!, num, { state, body: comment.trim() || undefined }),
    onSuccess: (_r, state) => { setComment(''); refresh(); toast.success(state === 'approved' ? 'Approved' : 'Changes requested'); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const setState = useMutation({
    mutationFn: (state: 'open' | 'closed') => pullsApi.setState(owner!, repo!, num, state),
    onSuccess: refresh,
    onError: (err) => toast.error(getApiError(err)),
  });

  if (isLoading) {
    return <div className="page-container py-6" aria-busy="true"><div className="skeleton h-8 w-2/3 mb-3" /><div className="skeleton h-5 w-80 mb-8" /><div className="skeleton h-40 w-full max-w-3xl" /></div>;
  }
  if (isError || !pr) {
    return (
      <div className="page-container py-20 text-center">
        <h1 className="display-title text-2xl mb-3">Pull request #{number} doesn't exist</h1>
        <p className="text-fg-muted mb-6">It may have been deleted, or the number is wrong.</p>
        <Link to={`/${owner}/${repo}/pull`} className="btn-secondary">All pull requests</Link>
      </div>
    );
  }

  const open = pr.state === 'open';
  const approvals = pr.reviewers.filter((r) => r.state === 'approved').length;
  const changesRequested = pr.reviewers.some((r) => r.state === 'changes_requested');

  return (
    <div className="page-container py-6">
      <header className="mb-4">
        <h1 className="content-title text-[1.75rem] mb-3 break-words">{pr.title} <span className="text-fg-muted font-normal">#{pr.number}</span></h1>
        <div className="flex flex-wrap items-center gap-3">
          {pr.state === 'merged' ? <StatePill tone="done" icon={<GitMerge className="w-4 h-4" />}>Merged</StatePill>
            : pr.state === 'closed' ? <StatePill tone="closed" icon={<GitPullRequestClosed className="w-4 h-4" />}>Closed</StatePill>
            : pr.isDraft ? <StatePill tone="muted" icon={<GitPullRequestDraft className="w-4 h-4" />}>Draft</StatePill>
            : <StatePill tone="open" icon={<GitPullRequest className="w-4 h-4" />}>Open</StatePill>}
          <p className="text-sm text-fg-muted flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <Link to={`/${pr.author.username}`} className="font-semibold text-fg">{pr.author.username}</Link>
            {pr.state === 'merged' ? 'merged' : 'wants to merge'} {pr.commits > 0 && <>{pr.commits} {pr.commits === 1 ? 'commit' : 'commits'}</>} into
            <code className="badge-accent">{pr.base.branch}</code> from <code className="badge-accent">{pr.head.branch}</code>
          </p>
        </div>
      </header>

      <div role="tablist" aria-label="Pull request" className="tab-rail mb-6">
        <button role="tab" aria-selected={tab === 'conversation'} className={cn('tab-item', tab === 'conversation' && 'active')} onClick={() => setTab('conversation')}>
          <MessageSquare className="w-4 h-4" /> Conversation <span className="tab-counter">{comments.length}</span>
        </button>
        <button role="tab" aria-selected={tab === 'commits'} className={cn('tab-item', tab === 'commits' && 'active')} onClick={() => setTab('commits')}>
          <GitCommitHorizontal className="w-4 h-4" /> Commits
        </button>
        <button role="tab" aria-selected={tab === 'files'} className={cn('tab-item', tab === 'files' && 'active')} onClick={() => setTab('files')}>
          <FileDiff className="w-4 h-4" /> Files changed <span className="tab-counter">{pr.changedFiles}</span>
        </button>
        <span className="ml-auto self-center text-xs tabular hidden sm:flex gap-2 pb-2">
          <span className="text-success-fg">+{pr.additions}</span><span className="text-danger-fg">−{pr.deletions}</span>
        </span>
      </div>

      {tab === 'files' ? (
        <PullFilesTab owner={owner!} repo={repo!} pr={pr} lineComments={lineComments} />
      ) : tab === 'commits' ? (
        <PullCommitsTab owner={owner!} repo={repo!} pr={pr} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_16rem] gap-8">
          <Timeline>
            <TimelineComment author={pr.author} createdAt={pr.createdAt} verb="opened this" body={pr.body} badge={<span className="badge-default">Author</span>} />
            <LineCommentsProvider value={lineComments}>
              {conversationItems(comments, threads).map((item) => item.kind === 'thread' ? (
                <ConversationThread key={item.thread.root._id} thread={item.thread} onShowFiles={() => setTab('files')} />
              ) : (
                <TimelineComment key={item.comment._id} author={item.comment.author} createdAt={item.comment.createdAt} body={item.comment.body} edited={item.comment.isEdited} />
              ))}
            </LineCommentsProvider>
            {pr.reviewers.filter((r) => r.state === 'approved' || r.state === 'changes_requested').map((r) => (
              <TimelineEvent key={r.user._id} icon={r.state === 'approved' ? <Check className="w-3.5 h-3.5 text-success-fg" /> : <X className="w-3.5 h-3.5 text-danger-fg" />}>
                <Link to={`/${r.user.username}`} className="font-semibold text-fg">{r.user.username}</Link> {r.state === 'approved' ? 'approved these changes' : 'requested changes'}
              </TimelineEvent>
            ))}
            {pr.state === 'merged' && (
              <TimelineEvent icon={<GitMerge className="w-3.5 h-3.5 text-done-fg" />}>
                {pr.mergedBy && <Link to={`/${pr.mergedBy.username}`} className="font-semibold text-fg">{pr.mergedBy.username}</Link>} merged <code>{pr.head.branch}</code> into <code>{pr.base.branch}</code> {pr.mergedAt && timeAgo(pr.mergedAt)}
              </TimelineEvent>
            )}
            {pr.state === 'closed' && (
              <TimelineEvent icon={<GitPullRequestClosed className="w-3.5 h-3.5 text-danger-fg" />}>Closed without merging {pr.closedAt && timeAgo(pr.closedAt)}</TimelineEvent>
            )}

            {/* Merge box: the head branch joins the base rail. */}
            {open && (
              <li className="relative flex gap-3">
                <span className={cn('relative z-[1] w-10 h-10 rounded-full flex items-center justify-center shrink-0 text-fg-onEmphasis', changesRequested ? 'bg-warning-emphasis' : 'bg-success-emphasis')} aria-hidden>
                  <GitMerge className="w-5 h-5" />
                </span>
                <section aria-label="Merge" className="flex-1 min-w-0 card">
                  <div className="px-4 py-3 border-b border-border-muted">
                    <p className="font-semibold">{changesRequested ? 'Changes were requested' : approvals ? `Approved by ${approvals} ${approvals === 1 ? 'reviewer' : 'reviewers'}` : 'No reviews yet'}</p>
                    <p className="text-sm text-fg-muted">
                      {pr.isMergeable === false ? 'Both branches changed the same lines; the merge will be refused until the conflict is resolved.' : 'GitForge checks for conflicting edits when you merge.'}
                    </p>
                  </div>
                  <div className="px-4 py-3">
                    {perms?.canMerge && confirmingMerge ? (
                      // Second step: say exactly what will happen before anything changes.
                      <div
                        role="group"
                        aria-labelledby="merge-confirm-title"
                        onKeyDown={(e) => { if (e.key === 'Escape' && !merge.isPending) { e.stopPropagation(); cancelMerge(); } }}
                      >
                        <p id="merge-confirm-title" className="font-semibold text-fg">Merge into <code>{pr.base.branch}</code>?</p>
                        <p className="text-sm text-fg-muted mt-1 max-w-prose">
                          This adds one merge commit to <code>{pr.base.branch}</code> that brings in{' '}
                          {pr.commits > 0 ? <>{pr.commits} {pr.commits === 1 ? 'commit' : 'commits'}</> : 'the changes'} from <code>{pr.head.branch}</code>
                          {' '}(<span className="text-success-fg tabular">+{pr.additions}</span> <span className="text-danger-fg tabular">−{pr.deletions}</span> across {pr.changedFiles} {pr.changedFiles === 1 ? 'file' : 'files'}).
                          {' '}GitForge can’t undo a merge.
                        </p>
                        {changesRequested && (
                          <p className="mt-2 flex items-start gap-2 text-sm text-warning-fg"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> A reviewer asked for changes and hasn’t approved since.</p>
                        )}
                        {!changesRequested && !approvals && <p className="mt-2 text-sm text-fg-muted">No one has approved it yet.</p>}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button ref={confirmButton} onClick={() => merge.mutate()} disabled={merge.isPending} className="btn-primary">
                            <GitMerge className="w-4 h-4" /> {merge.isPending ? 'Merging…' : 'Confirm merge'}
                          </button>
                          <button onClick={cancelMerge} disabled={merge.isPending} className="btn-secondary">Cancel</button>
                        </div>
                      </div>
                    ) : perms?.canMerge ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button ref={mergeButton} onClick={() => setConfirmingMerge(true)} disabled={pr.isDraft} className="btn-primary">
                          <GitMerge className="w-4 h-4" /> Merge pull request
                        </button>
                        {pr.isDraft && <span className="text-xs text-fg-muted">Drafts can't be merged.</span>}
                      </div>
                    ) : (
                      <p className="text-sm text-fg-muted">Only people with write access can merge.</p>
                    )}
                    {mergeError && (
                      <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-danger-fg"><AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> {mergeError}</p>
                    )}
                  </div>
                </section>
              </li>
            )}

            {user && perms?.canComment ? (
              <CommentComposer
                user={user}
                value={comment}
                onChange={setComment}
                onSubmit={() => addComment.mutate()}
                pending={addComment.isPending}
                placeholder={perms.canReview && open ? 'Leave a comment, or add a note to your review' : 'Leave a comment'}
                actions={<>
                  {perms.canClose && pr.state !== 'merged' && (
                    <button type="button" className="btn-secondary btn-sm" disabled={setState.isPending} onClick={() => setState.mutate(open ? 'closed' : 'open')}>
                      {open ? 'Close pull request' : 'Reopen'}
                    </button>
                  )}
                  {perms.canReview && open && (
                    <>
                      <button type="button" className="btn-secondary btn-sm" disabled={review.isPending} onClick={() => review.mutate('changes_requested')}>
                        <X className="w-3.5 h-3.5 text-danger-fg" /> Request changes
                      </button>
                      <button type="button" className="btn-secondary btn-sm" disabled={review.isPending} onClick={() => review.mutate('approved')}>
                        <Check className="w-3.5 h-3.5 text-success-fg" /> Approve
                      </button>
                    </>
                  )}
                </>}
              />
            ) : (
              <li className="pl-[3.25rem] text-sm text-fg-muted">
                {user ? 'This repository is archived; comments are closed.' : <><Link to={`/login?next=${encodeURIComponent(location.pathname)}`}>Sign in</Link> to join the conversation.</>}
              </li>
            )}
          </Timeline>

          <aside aria-label="Pull request details" className="text-sm">
            <SideSection title="Reviewers">
              {pr.reviewers.length ? pr.reviewers.map((r) => (
                <div key={r.user._id} className="flex items-center gap-2 mb-1.5">
                  <img src={getAvatarUrl(r.user.avatar, r.user.username)} alt="" className="w-5 h-5 avatar" />
                  <Link to={`/${r.user.username}`} className="text-fg flex-1 truncate">{r.user.username}</Link>
                  {r.state === 'approved' && <Check className="w-4 h-4 text-success-fg" aria-label="Approved" />}
                  {r.state === 'changes_requested' && <X className="w-4 h-4 text-danger-fg" aria-label="Changes requested" />}
                </div>
              )) : <p className="text-fg-muted">No reviews yet</p>}
            </SideSection>
            <SideSection title="Labels">
              {pr.labels?.length ? <div className="flex flex-wrap gap-1.5">{pr.labels.map((l) => <LabelChip key={l._id} label={l} />)}</div> : <p className="text-fg-muted">None yet</p>}
            </SideSection>
            <SideSection title="Branches">
              <p className="flex items-center gap-1.5 font-mono text-xs">{pr.base.branch} <ArrowLeft className="w-3 h-3 text-fg-muted" aria-label="from" /> {pr.head.branch}</p>
            </SideSection>
          </aside>
        </div>
      )}
    </div>
  );
};

export default PullRequestPage;
