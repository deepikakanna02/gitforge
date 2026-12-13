import React, { useCallback, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleSlash, CircleDot, Settings2, Check, Pencil } from 'lucide-react';
import { issuesApi, getApiError } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Issue, Comment, Label, Milestone } from '@/types';
import { cn, timeAgo, getAvatarUrl } from '@utils/index';
import { useDismiss } from '@/hooks/useDismiss';
import { useToast } from '@components/ui/Toast';
import { LabelChip } from '@components/repository/Items';
import { Timeline, TimelineComment, TimelineEvent, CommentComposer, SideSection } from '@components/repository/Timeline';

interface IssuePermissions { canEdit: boolean; canTriage: boolean; canComment: boolean }

export const StatePill: React.FC<{ tone: 'open' | 'done' | 'closed' | 'muted'; icon: React.ReactNode; children: React.ReactNode }> = ({ tone, icon, children }) => (
  <span className={cn('inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-sm font-semibold text-fg-onEmphasis',
    tone === 'open' && 'bg-success-emphasis', tone === 'done' && 'bg-done-emphasis', tone === 'closed' && 'bg-danger-emphasis', tone === 'muted' && 'bg-fg-muted')}>
    {icon}{children}
  </span>
);

const LabelPicker: React.FC<{ all: Label[]; selected: string[]; onChange: (ids: string[]) => void }> = ({ all, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(selected);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setDraft((d) => {
      if (d.slice().sort().join() !== selected.slice().sort().join()) onChange(d);
      return d;
    });
  }, [onChange, selected]);
  useDismiss(ref, open, close, btn);
  return (
    <div ref={ref} className="relative">
      <button ref={btn} className="btn-ghost btn-icon w-7 h-7" aria-label="Edit labels" aria-expanded={open} onClick={() => (open ? close() : (setDraft(selected), setOpen(true)))}>
        <Settings2 className="w-4 h-4" />
      </button>
      {open && (
        <div role="menu" aria-label="Labels" className="menu right-0 top-full mt-1 w-60 max-h-72 overflow-auto">
          {all.length === 0 && <p className="px-3 py-2 text-xs text-fg-muted">No labels in this repository yet.</p>}
          {all.map((l) => {
            const on = draft.includes(l._id);
            return (
              <button key={l._id} role="menuitemcheckbox" aria-checked={on} className="menu-item"
                onClick={() => setDraft((d) => (on ? d.filter((x) => x !== l._id) : [...d, l._id]))}>
                <Check className={cn('w-4 h-4', on ? 'text-accent-fg' : 'invisible')} />
                <LabelChip label={l} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

/** Pick one open milestone, or none. Closed milestones stay out of the list but keep their issues. */
const MilestonePicker: React.FC<{ all: Milestone[]; selected?: string; onChange: (id: string | null) => void }> = ({ all, selected, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close, btn);
  const choose = (id: string | null) => { if (id !== (selected ?? null)) onChange(id); setOpen(false); };
  const openOnes = all.filter((m) => m.state === 'open' || m._id === selected);
  return (
    <div ref={ref} className="relative">
      <button ref={btn} className="btn-ghost btn-icon w-7 h-7" aria-label="Edit milestone" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Settings2 className="w-4 h-4" />
      </button>
      {open && (
        <div role="menu" aria-label="Milestone" className="menu right-0 top-full mt-1 w-60 max-h-72 overflow-auto">
          <button role="menuitemradio" aria-checked={!selected} className="menu-item" onClick={() => choose(null)}>
            <Check className={cn('w-4 h-4', selected ? 'invisible' : 'text-accent-fg')} /> No milestone
          </button>
          {openOnes.map((m) => (
            <button key={m._id} role="menuitemradio" aria-checked={m._id === selected} className="menu-item" onClick={() => choose(m._id)}>
              <Check className={cn('w-4 h-4 shrink-0', m._id === selected ? 'text-accent-fg' : 'invisible')} />
              <span className="truncate">{m.title}</span>
            </button>
          ))}
          {openOnes.length === 0 && <p className="px-3 py-2 text-xs text-fg-muted">No open milestones.</p>}
        </div>
      )}
    </div>
  );
};

const IssuePage: React.FC = () => {
  const { owner, repo, number } = useParams<{ owner: string; repo: string; number: string }>();
  const num = Number(number);
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [comment, setComment] = useState('');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const key = ['issue', owner, repo, number];

  const { data, isLoading, isError } = useQuery({
    queryKey: key,
    queryFn: () => issuesApi.get(owner!, repo!, num).then((r) => r.data.data),
    enabled: !!owner && !!repo && !!number,
    retry: false,
  });
  const issue: Issue | undefined = data?.issue;
  const comments: Comment[] = data?.comments || [];
  const perms: IssuePermissions | undefined = data?.permissions;

  const { data: allLabels } = useQuery({
    queryKey: ['labels', owner, repo],
    queryFn: () => issuesApi.listLabels(owner!, repo!).then((r) => (r.data.data?.labels || []) as Label[]),
    enabled: !!perms?.canTriage,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: key });
    queryClient.invalidateQueries({ queryKey: ['issues', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['issue-count', owner, repo] });
  };

  const { data: allMilestones } = useQuery({
    queryKey: ['milestones', owner, repo, 'all'],
    queryFn: () => issuesApi.listMilestones(owner!, repo!).then((r) => (r.data.data?.milestones || []) as Milestone[]),
    enabled: !!owner && !!repo && !!perms?.canTriage,
  });

  const addComment = useMutation({
    mutationFn: () => issuesApi.addComment(owner!, repo!, num, comment),
    onSuccess: () => { setComment(''); refresh(); },
    onError: (err) => toast.error(getApiError(err)),
  });
  const setState = useMutation({
    mutationFn: (v: { state: 'open' | 'closed'; reason?: string }) => issuesApi.setState(owner!, repo!, num, v.state, v.reason),
    onSuccess: refresh,
    onError: (err) => toast.error(getApiError(err)),
  });
  const update = useMutation({
    mutationFn: (body: Record<string, unknown>) => issuesApi.update(owner!, repo!, num, body),
    onSuccess: () => { setEditingTitle(false); refresh(); },
    onError: (err) => toast.error(getApiError(err)),
  });

  if (isLoading) {
    return (
      <div className="page-container py-6" aria-busy="true">
        <div className="skeleton h-8 w-2/3 mb-3" /><div className="skeleton h-5 w-64 mb-8" /><div className="skeleton h-40 w-full max-w-3xl" />
      </div>
    );
  }
  if (isError || !issue) {
    return (
      <div className="page-container py-20 text-center">
        <h1 className="display-title text-2xl mb-3">Issue #{number} doesn't exist</h1>
        <p className="text-fg-muted mb-6">It may have been deleted, or the number is wrong.</p>
        <Link to={`/${owner}/${repo}/issues`} className="btn-secondary">All issues</Link>
      </div>
    );
  }

  const isOpen = issue.state === 'open';
  const closedNotPlanned = !isOpen && issue.stateReason === 'not_planned';

  return (
    <div className="page-container py-6">
      <header className="pb-4 mb-6 border-b border-border-muted">
        {editingTitle ? (
          <form className="flex flex-wrap gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); if (titleDraft.trim()) update.mutate({ title: titleDraft.trim() }); }}>
            <label htmlFor="issue-title" className="sr-only">Title</label>
            <input id="issue-title" autoFocus value={titleDraft} onChange={(e) => setTitleDraft(e.target.value)} maxLength={256} className="input text-lg flex-1 min-w-[14rem]" />
            <button type="submit" className="btn-primary" disabled={update.isPending || !titleDraft.trim()}>Save</button>
            <button type="button" className="btn-ghost" onClick={() => setEditingTitle(false)}>Cancel</button>
          </form>
        ) : (
          <div className="flex items-start gap-3 mb-3">
            <h1 className="content-title text-[1.75rem] flex-1 min-w-0 break-words">
              {issue.title} <span className="text-fg-muted font-normal">#{issue.number}</span>
            </h1>
            {perms?.canEdit && (
              <button className="btn-secondary btn-sm shrink-0" onClick={() => { setTitleDraft(issue.title); setEditingTitle(true); }}>
                <Pencil className="w-3.5 h-3.5" /> Edit
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {isOpen ? <StatePill tone="open" icon={<CircleDot className="w-4 h-4" />}>Open</StatePill>
            : closedNotPlanned ? <StatePill tone="muted" icon={<CircleSlash className="w-4 h-4" />}>Not planned</StatePill>
            : <StatePill tone="done" icon={<CheckCircle2 className="w-4 h-4" />}>Closed</StatePill>}
          <p className="text-sm text-fg-muted">
            <Link to={`/${issue.author.username}`} className="font-semibold text-fg">{issue.author.username}</Link> opened this {timeAgo(issue.createdAt)} · {comments.length} {comments.length === 1 ? 'comment' : 'comments'}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_16rem] gap-8">
        <Timeline>
          <TimelineComment author={issue.author} createdAt={issue.createdAt} verb="opened this" body={issue.body} badge={<span className="badge-default">Author</span>} />
          {comments.map((c) => (
            <TimelineComment key={c._id} author={c.author} createdAt={c.createdAt} body={c.body} edited={c.isEdited}
              badge={c.author.username === issue.author.username ? <span className="badge-default">Author</span> : undefined} />
          ))}
          {!isOpen && issue.closedAt && (
            <TimelineEvent icon={closedNotPlanned ? <CircleSlash className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5 text-done-fg" />}>
              {issue.closedBy && <Link to={`/${issue.closedBy.username}`} className="font-semibold text-fg">{issue.closedBy.username}</Link>} closed this{closedNotPlanned ? ' as not planned' : ' as completed'} {timeAgo(issue.closedAt)}
            </TimelineEvent>
          )}
          {user && perms?.canComment ? (
            <CommentComposer
              user={user}
              value={comment}
              onChange={setComment}
              onSubmit={() => addComment.mutate()}
              pending={addComment.isPending}
              actions={perms.canEdit && (isOpen ? (
                <>
                  <button type="button" className="btn-secondary btn-sm" disabled={setState.isPending} onClick={() => setState.mutate({ state: 'closed', reason: 'not_planned' })}>
                    <CircleSlash className="w-3.5 h-3.5" /> Not planned
                  </button>
                  <button type="button" className="btn-secondary btn-sm" disabled={setState.isPending} onClick={() => setState.mutate({ state: 'closed', reason: 'completed' })}>
                    <CheckCircle2 className="w-3.5 h-3.5 text-done-fg" /> Close issue
                  </button>
                </>
              ) : (
                <button type="button" className="btn-secondary btn-sm" disabled={setState.isPending} onClick={() => setState.mutate({ state: 'open' })}>
                  <CircleDot className="w-3.5 h-3.5 text-success-fg" /> Reopen
                </button>
              ))}
            />
          ) : (
            <li className="pl-[3.25rem] text-sm text-fg-muted">
              {user ? 'This repository is archived; comments are closed.' : <><Link to={`/login?next=${encodeURIComponent(location.pathname)}`}>Sign in</Link> to join the conversation.</>}
            </li>
          )}
        </Timeline>

        <aside aria-label="Issue details" className="text-sm">
          <SideSection title="Assignees">
            {issue.assignees.length ? issue.assignees.map((a) => (
              <Link key={a._id} to={`/${a.username}`} className="flex items-center gap-2 mb-1.5 text-fg">
                <img src={getAvatarUrl(a.avatar, a.username)} alt="" className="w-5 h-5 avatar" /> {a.username}
              </Link>
            )) : <p className="text-fg-muted">No one</p>}
          </SideSection>
          <SideSection title="Labels" action={perms?.canTriage && allLabels ? (
            <LabelPicker all={allLabels} selected={issue.labels.map((l) => l._id)} onChange={(ids) => update.mutate({ labels: ids })} />
          ) : undefined}>
            {issue.labels.length ? <div className="flex flex-wrap gap-1.5">{issue.labels.map((l) => <LabelChip key={l._id} label={l} />)}</div> : <p className="text-fg-muted">None yet</p>}
          </SideSection>
          <SideSection title="Milestone" action={perms?.canTriage && allMilestones ? (
            <MilestonePicker all={allMilestones} selected={issue.milestone?._id} onChange={(id) => update.mutate({ milestone: id })} />
          ) : undefined}>
            {issue.milestone ? (
              <Link to={`/${owner}/${repo}/issues?milestone=${issue.milestone._id}`} className="text-fg hover:text-accent-fg">{issue.milestone.title}</Link>
            ) : <p className="text-fg-muted">No milestone</p>}
          </SideSection>
        </aside>
      </div>
    </div>
  );
};

export default IssuePage;
