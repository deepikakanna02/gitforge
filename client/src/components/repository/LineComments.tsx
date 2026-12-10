import React, { createContext, useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Loader2 } from 'lucide-react';
import { Comment, Hunk, User } from '@/types';
import { cn, getAvatarUrl, timeAgo } from '@utils/index';

/**
 * Comments anchored to one line of a pull request's diff. A thread is its first comment plus
 * the replies to it; the server copies the anchor onto every reply, so a thread never splits.
 */

export type Side = 'LEFT' | 'RIGHT';
export const lineKey = (path: string, side: Side, line: number) => `${path}\u0000${side}\u0000${line}`;

export interface LineThread {
  root: Comment;
  replies: Comment[];
  /** The diff line the comment was made on, as "+text", "-text" or " text". */
  anchorText: string;
}

/** Group line comments into threads, oldest first. Plain conversation comments are left out. */
export function groupThreads(comments: Comment[]): LineThread[] {
  const roots = comments.filter((c) => c.path && c.line && !c.replyTo);
  const byRoot = new Map<string, Comment[]>();
  for (const c of comments) {
    if (c.replyTo) byRoot.set(c.replyTo, [...(byRoot.get(c.replyTo) ?? []), c]);
  }
  return roots.map((root) => ({
    root,
    replies: byRoot.get(root._id) ?? [],
    anchorText: (root.diffHunk ?? '').split('\n').at(-1) ?? '',
  }));
}

/** Every commentable line in a file's hunks, keyed by side and number, with its current text. */
export function currentLines(path: string, hunks: Hunk[] | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const h of hunks ?? []) {
    let oldNo = h.oldStart;
    let newNo = h.newStart;
    for (const [kind, text] of h.lines) {
      if (kind !== '+') out.set(lineKey(path, 'LEFT', oldNo), kind + text);
      if (kind !== '-') out.set(lineKey(path, 'RIGHT', newNo), kind + text);
      if (kind !== '+') oldNo++;
      if (kind !== '-') newNo++;
    }
  }
  return out;
}

// ─── Context passed from the pull request page down into the diff ─────────────

export interface LineCommentsApi {
  threads: LineThread[];
  user?: Pick<User, 'username' | 'avatar'> | null;
  canComment: boolean;
  add: (v: { path: string; side: Side; line: number; body: string }) => Promise<unknown>;
  reply: (rootId: string, body: string) => Promise<unknown>;
}

const Ctx = createContext<LineCommentsApi | null>(null);
export const LineCommentsProvider = Ctx.Provider;
export const useLineComments = () => useContext(Ctx);

// ─── Pieces ───────────────────────────────────────────────────────────────────

const Body: React.FC<{ text: string }> = ({ text }) => (
  <div className="prose-gitforge text-sm"><ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown></div>
);

const OneComment: React.FC<{ c: Comment }> = ({ c }) => (
  <div className="flex gap-2.5">
    <Link to={`/${c.author.username}`} className="shrink-0" aria-label={c.author.username}>
      <img src={getAvatarUrl(c.author.avatar, c.author.username)} alt="" className="w-6 h-6 avatar" />
    </Link>
    <div className="min-w-0 flex-1">
      <p className="text-xs text-fg-muted mb-0.5">
        <Link to={`/${c.author.username}`} className="font-semibold text-fg">{c.author.username}</Link>{' '}
        <time dateTime={c.createdAt} title={new Date(c.createdAt).toLocaleString()}>{timeAgo(c.createdAt)}</time>
      </p>
      <Body text={c.body} />
    </div>
  </div>
);

/** A small form that grows from a one-line prompt. Ctrl/Cmd+Enter submits, Escape cancels. */
export const InlineComposer: React.FC<{
  label: string;
  placeholder?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: () => void;
}> = ({ label, placeholder = 'Leave a comment', submitLabel = 'Comment', autoFocus, onSubmit, onCancel }) => {
  const [body, setBody] = useState('');
  const [pending, setPending] = useState(false);
  const submit = async () => {
    if (!body.trim() || pending) return;
    setPending(true);
    try {
      await onSubmit(body.trim());
      setBody('');
      onCancel?.();
    } catch {
      // The caller already showed the error; keep the text so nothing is lost.
    } finally {
      setPending(false);
    }
  };
  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <textarea
        aria-label={label}
        autoFocus={autoFocus}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
          if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); }
        }}
        rows={3}
        placeholder={placeholder}
        className="input h-auto py-2 text-sm font-sans block w-full resize-y"
      />
      <div className="flex justify-end gap-2">
        {onCancel && <button type="button" className="btn-ghost btn-sm" onClick={onCancel} disabled={pending}>Cancel</button>}
        <button type="submit" className="btn-primary btn-sm" disabled={!body.trim() || pending}>
          {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {submitLabel}
        </button>
      </div>
    </form>
  );
};

/** One thread: its comments, then a reply box that opens on demand. */
export const ThreadCard: React.FC<{ thread: LineThread; className?: string; header?: React.ReactNode }> = ({ thread, className, header }) => {
  const api = useLineComments();
  const [replying, setReplying] = useState(false);
  return (
    <div className={cn('card overflow-hidden font-sans whitespace-normal', className)}>
      {header}
      <div className="px-3 py-3 space-y-4">
        <OneComment c={thread.root} />
        {thread.replies.map((c) => <OneComment key={c._id} c={c} />)}
      </div>
      {api?.canComment && api.user && (
        <div className="px-3 py-2.5 border-t border-border-muted bg-canvas-subtle/60">
          {replying ? (
            <InlineComposer label="Reply" placeholder="Reply" submitLabel="Reply" autoFocus
              onSubmit={(body) => api.reply(thread.root._id, body)} onCancel={() => setReplying(false)} />
          ) : (
            <button type="button" onClick={() => setReplying(true)}
              className="w-full text-left input h-8 text-sm text-fg-subtle cursor-text">
              Reply…
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/** A line thread in the conversation: where it was left, the lines it was about, and the replies. */
export const ConversationThread: React.FC<{ thread: LineThread; onShowFiles: () => void }> = ({ thread, onShowFiles }) => {
  const { root } = thread;
  return (
    <li className="relative flex gap-3">
      <Link to={`/${root.author.username}`} className="shrink-0 relative z-[1]" aria-label={root.author.username}>
        <img src={getAvatarUrl(root.author.avatar, root.author.username)} alt="" className="w-10 h-10 avatar ring-4 ring-canvas" />
      </Link>
      <ThreadCard
        thread={thread}
        className="flex-1 min-w-0"
        header={
          <>
            <div className="card-header rounded-none justify-between gap-2 py-2">
              <p className="text-sm min-w-0 truncate">
                <span className="font-semibold text-fg">{root.author.username}</span>{' '}
                <span className="text-fg-muted">commented on</span>{' '}
                <span className="font-mono text-[13px] text-fg">{root.path}</span>
              </p>
              <button type="button" className="btn-ghost btn-sm shrink-0" onClick={onShowFiles}>View in files</button>
            </div>
            <AnchorSnippet diffHunk={root.diffHunk} side={root.side} line={root.line} />
          </>
        }
      />
    </li>
  );
};

/** The lines a comment was made on, as they looked then. */
export const AnchorSnippet: React.FC<{ diffHunk?: string; side?: Side; line?: number }> = ({ diffHunk, side, line }) => {
  const rows = (diffHunk ?? '').split('\n').filter(Boolean);
  if (!rows.length) return null;
  return (
    <div className="overflow-x-auto border-b border-border-muted">
      <table className="w-full font-mono text-[12px] leading-[1.6]">
        <tbody>
          {rows.map((r, i) => {
            const kind = r[0];
            const last = i === rows.length - 1;
            return (
              <tr key={i} className={cn(kind === '+' && 'bg-success-subtle', kind === '-' && 'bg-danger-subtle', last && 'outline outline-1 -outline-offset-1 outline-accent-fg/50')}>
                <td className="w-12 px-2 text-right text-fg-subtle select-none tabular" aria-hidden>{last ? line : ''}</td>
                <td className={cn('w-5 text-center select-none', kind === '+' ? 'text-success-fg' : kind === '-' ? 'text-danger-fg' : 'text-fg-subtle')} aria-hidden>
                  {kind === '+' ? '+' : kind === '-' ? '−' : ''}
                </td>
                <td className="pr-3 whitespace-pre text-fg">{r.slice(1) || ' '}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <span className="sr-only">{side === 'LEFT' ? 'Old' : 'New'} line {line}</span>
    </div>
  );
};
