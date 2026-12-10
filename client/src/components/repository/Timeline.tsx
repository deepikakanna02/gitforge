import React from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { User } from '@/types';
import { cn, timeAgo, getAvatarUrl } from '@utils/index';

/** A conversation hangs off one vertical rail, like commits on a branch. */
export const Timeline: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <ol className={cn('relative space-y-6 before:absolute before:left-5 before:top-2 before:bottom-2 before:w-px before:bg-border-muted', className)}>
    {children}
  </ol>
);

export const TimelineComment: React.FC<{
  author: Pick<User, 'username' | 'avatar'>;
  createdAt: string;
  verb?: string;
  body?: string;
  badge?: React.ReactNode;
  edited?: boolean;
  highlight?: boolean;
}> = ({ author, createdAt, verb = 'commented', body, badge, edited, highlight }) => (
  <li className="relative flex gap-3">
    <Link to={`/${author.username}`} className="shrink-0 relative z-[1]" aria-label={author.username}>
      <img src={getAvatarUrl(author.avatar, author.username)} alt="" className="w-10 h-10 avatar ring-4 ring-canvas" />
    </Link>
    <article className={cn('flex-1 min-w-0 card overflow-hidden', highlight && 'border-accent-muted')}>
      <header className={cn('card-header rounded-none justify-between py-2', highlight && 'bg-accent-subtle/60')}>
        <p className="text-sm min-w-0 truncate">
          <Link to={`/${author.username}`} className="font-semibold text-fg">{author.username}</Link>{' '}
          <span className="text-fg-muted">{verb} <time dateTime={createdAt} title={new Date(createdAt).toLocaleString()}>{timeAgo(createdAt)}</time></span>
          {edited && <span className="text-fg-subtle text-xs"> · edited</span>}
        </p>
        {badge}
      </header>
      <div className="px-4 py-3 prose-gitforge">
        {body ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown> : <p className="text-fg-muted italic">No description provided.</p>}
      </div>
    </article>
  </li>
);

/** A small event on the rail: "mira closed this 2 hours ago". */
export const TimelineEvent: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <li className="relative flex items-center gap-3 pl-2.5 text-sm text-fg-muted">
    <span className="relative z-[1] w-6 h-6 rounded-full bg-canvas-subtle border border-border flex items-center justify-center">{icon}</span>
    <span>{children}</span>
  </li>
);

/** Comment form; the footer holds secondary actions (close, review) beside Comment. */
export const CommentComposer: React.FC<{
  user: Pick<User, 'username' | 'avatar'>;
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  pending?: boolean;
  actions?: React.ReactNode;
  placeholder?: string;
}> = ({ user, value, onChange, onSubmit, pending, actions, placeholder = 'Leave a comment' }) => (
  <li className="relative flex gap-3">
    <img src={getAvatarUrl(user.avatar, user.username)} alt="" className="w-10 h-10 avatar ring-4 ring-canvas shrink-0 relative z-[1]" />
    <form
      className="flex-1 min-w-0 card overflow-hidden focus-within:border-accent-emphasis"
      onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(); }}
    >
      <label htmlFor="comment-body" className="sr-only">Comment</label>
      <textarea
        id="comment-body"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && value.trim()) onSubmit(); }}
        rows={4}
        className="block w-full px-4 py-3 bg-transparent text-fg text-sm resize-y outline-none placeholder:text-fg-subtle"
        placeholder={placeholder}
      />
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-t border-border-muted bg-canvas-subtle">
        <span className="text-xs text-fg-subtle hidden sm:inline">Markdown supported · Ctrl+Enter to send</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {actions}
          <button type="submit" disabled={!value.trim() || pending} className="btn-primary btn-sm">{pending ? 'Sending' : 'Comment'}</button>
        </div>
      </div>
    </form>
  </li>
);

/** Sidebar section in issue/PR pages. */
export const SideSection: React.FC<{ title: string; children: React.ReactNode; action?: React.ReactNode }> = ({ title, children, action }) => (
  <section className="pb-4 mb-4 border-b border-border-muted last:border-0">
    <div className="flex items-center justify-between mb-2">
      <h2 className="text-xs font-semibold text-fg-muted">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);
