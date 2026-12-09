import React from 'react';
import { CircleDot, CheckCircle2, CircleSlash, GitPullRequest, GitMerge, GitPullRequestClosed, GitPullRequestDraft, ChevronLeft, ChevronRight } from 'lucide-react';
import { Label } from '@/types';
import { cn, getContrastColor } from '@utils/index';

/** Open = moss, closed as done = plum, closed as not planned = muted (GitHub's conventions). */
export const IssueStateIcon: React.FC<{ state: 'open' | 'closed'; reason?: string | null; className?: string }> = ({ state, reason, className }) =>
  state === 'open' ? (
    <CircleDot className={cn('w-4 h-4 text-success-fg', className)} aria-label="Open issue" />
  ) : reason === 'not_planned' ? (
    <CircleSlash className={cn('w-4 h-4 text-fg-muted', className)} aria-label="Closed as not planned" />
  ) : (
    <CheckCircle2 className={cn('w-4 h-4 text-done-fg', className)} aria-label="Closed issue" />
  );

export const PullStateIcon: React.FC<{ state: string; draft?: boolean; className?: string }> = ({ state, draft, className }) => {
  if (state === 'merged') return <GitMerge className={cn('w-4 h-4 text-done-fg', className)} aria-label="Merged" />;
  if (state === 'closed') return <GitPullRequestClosed className={cn('w-4 h-4 text-danger-fg', className)} aria-label="Closed" />;
  if (draft) return <GitPullRequestDraft className={cn('w-4 h-4 text-fg-muted', className)} aria-label="Draft" />;
  return <GitPullRequest className={cn('w-4 h-4 text-success-fg', className)} aria-label="Open" />;
};

/** Label in its own colour; text switches between black and white for contrast. */
export const LabelChip: React.FC<{ label: Pick<Label, 'name' | 'color'>; className?: string }> = ({ label, className }) => {
  const hex = `#${(label.color || '8b8b8b').replace('#', '')}`;
  return (
    <span className={cn('label-chip', className)} style={{ background: hex, color: getContrastColor(hex) }}>
      {label.name}
    </span>
  );
};

/** Segmented state filter ("Open 12 · Closed 3"). */
export function StateTabs<T extends string>({ value, onChange, options }: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number; icon?: React.ReactNode }[];
}) {
  return (
    <div role="tablist" aria-label="State" className="flex items-center gap-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn('btn-ghost h-8 px-2.5', value === o.value && 'text-fg font-semibold bg-canvas-subtle')}
        >
          {o.icon}
          {o.label}
          {o.count !== undefined && <span className="tabular text-fg-muted font-normal">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export const Pagination: React.FC<{ page: number; totalPages: number; onChange: (p: number) => void }> = ({ page, totalPages, onChange }) =>
  totalPages > 1 ? (
    <nav aria-label="Pages" className="flex items-center justify-center gap-2 mt-4 text-sm">
      <button className="btn-ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft className="w-4 h-4" /> Previous</button>
      <span className="text-fg-muted tabular">Page {page} of {totalPages}</span>
      <button className="btn-ghost" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Next <ChevronRight className="w-4 h-4" /></button>
    </nav>
  ) : null;
