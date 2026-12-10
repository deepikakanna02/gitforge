import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, FilePlus2, FileMinus2, FilePen, AlertTriangle, FileCode2, Plus, MessageSquare } from 'lucide-react';
import { CommitFile, Hunk } from '@/types';
import { cn } from '@utils/index';
import { useLineComments, lineKey, currentLines, LineThread, ThreadCard, InlineComposer, AnchorSnippet, Side } from './LineComments';

/**
 * Unified line diff for a set of files: a jump list, then one card per file with its hunks.
 * Shared by the pull request "Files changed" tab, branch compare and the commit page.
 */

const STATUS = {
  added: { icon: FilePlus2, label: 'Added', cls: 'text-success-fg' },
  modified: { icon: FilePen, label: 'Modified', cls: 'text-warning-fg' },
  renamed: { icon: FilePen, label: 'Renamed', cls: 'text-warning-fg' },
  deleted: { icon: FileMinus2, label: 'Deleted', cls: 'text-danger-fg' },
} as const;

/** Five blocks showing the share of additions vs deletions, like a tiny bar chart. */
const ChangeBlocks: React.FC<{ additions: number; deletions: number }> = ({ additions, deletions }) => {
  const total = additions + deletions;
  const adds = total === 0 ? 0 : Math.round((additions / total) * 5);
  return (
    <span className="inline-flex gap-px" aria-hidden>
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={cn('w-2 h-2 rounded-[2px]', total === 0 ? 'bg-border' : i < adds ? 'bg-success-fg' : 'bg-danger-fg')} />
      ))}
    </span>
  );
};

const fileId = (path: string) => `diff-${path.replace(/[^a-zA-Z0-9_-]/g, '-')}`;

const hunkLineCount = (hunks?: Hunk[]) => (hunks ?? []).reduce((n, h) => n + h.lines.length, 0);

/** Threads and the comment form sit in a full-width row under their line, pinned to the visible width. */
const ThreadRow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <tr>
    <td colSpan={4} className="p-0 border-y border-border-muted bg-canvas-subtle/40">
      <div className="sticky left-0 w-[min(100%,calc(100vw-2.5rem))] max-w-3xl px-3 py-3 space-y-3 font-sans">{children}</div>
    </td>
  </tr>
);

const HunkTable: React.FC<{ hunks: Hunk[]; path: string; threads?: Map<string, LineThread[]> }> = ({ hunks, path, threads }) => {
  const api = useLineComments();
  const [composer, setComposer] = useState<string | null>(null);
  const canComment = !!(api?.canComment && api.user);
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.6]">
        <tbody>
          {hunks.map((h, hi) => {
            let oldNo = h.oldStart;
            let newNo = h.newStart;
            return (
              <React.Fragment key={hi}>
                <tr className="bg-accent-subtle/60 text-fg-muted">
                  <td colSpan={4} className="px-3 py-1 select-none">
                    @@ −{h.oldStart},{h.oldLines} +{h.newStart},{h.newLines} @@
                  </td>
                </tr>
                {h.lines.map(([kind, text], li) => {
                  const o = kind === '+' ? undefined : oldNo++;
                  const n = kind === '-' ? undefined : newNo++;
                  // New comments go on the new file, except for removed lines, which only the old file has.
                  const side: Side = kind === '-' ? 'LEFT' : 'RIGHT';
                  const line = (side === 'LEFT' ? o : n)!;
                  const target = lineKey(path, side, line);
                  const here = [
                    ...(n !== undefined ? threads?.get(lineKey(path, 'RIGHT', n)) ?? [] : []),
                    ...(o !== undefined ? threads?.get(lineKey(path, 'LEFT', o)) ?? [] : []),
                  ];
                  return (
                    <React.Fragment key={li}>
                      <tr className={cn('group', kind === '+' && 'bg-success-subtle', kind === '-' && 'bg-danger-subtle')}>
                        <td className="w-12 min-w-12 px-2 text-right text-fg-subtle select-none tabular border-r border-border-muted" aria-hidden>{o ?? ''}</td>
                        <td className="w-12 min-w-12 px-2 text-right text-fg-subtle select-none tabular border-r border-border-muted" aria-hidden>{n ?? ''}</td>
                        <td className={cn('relative w-6 text-center select-none', kind === '+' ? 'text-success-fg' : kind === '-' ? 'text-danger-fg' : 'text-fg-subtle')}>
                          {kind === '+' ? <><span aria-hidden>+</span><span className="sr-only">added</span></> : kind === '-' ? <><span aria-hidden>−</span><span className="sr-only">removed</span></> : ''}
                          {canComment && (
                            <button
                              type="button"
                              onClick={() => setComposer(target)}
                              aria-label={`Comment on ${side === 'LEFT' ? 'old' : 'new'} line ${line}`}
                              className="absolute -left-2.5 top-1/2 -translate-y-1/2 grid place-items-center w-5 h-5 rounded bg-accent-emphasis text-fg-onEmphasis shadow-sm opacity-0 scale-90 transition-[opacity,transform] duration-150 group-hover:opacity-100 group-hover:scale-100 focus-visible:opacity-100 focus-visible:scale-100"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                        <td className="pr-4 whitespace-pre text-fg">{text || ' '}</td>
                      </tr>
                      {(here.length > 0 || composer === target) && (
                        <ThreadRow>
                          {here.map((t) => <ThreadCard key={t.root._id} thread={t} />)}
                          {composer === target && api && (
                            <div className="card p-3">
                              <InlineComposer
                                autoFocus
                                label={`Comment on ${side === 'LEFT' ? 'old' : 'new'} line ${line}`}
                                onSubmit={(body) => api.add({ path, side, line, body })}
                                onCancel={() => setComposer(null)}
                              />
                            </div>
                          )}
                        </ThreadRow>
                      )}
                    </React.Fragment>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

const FileCard: React.FC<{
  file: CommitFile;
  viewHref?: string;
  missingNote: string;
}> = ({ file, viewHref, missingNote }) => {
  const lines = hunkLineCount(file.hunks);
  const api = useLineComments();

  // Threads still on a line the diff shows sit under it; the rest were on lines that changed since.
  const { inline, outdated, total } = useMemo(() => {
    const mine = (api?.threads ?? []).filter((t) => t.root.path === file.path);
    const now = currentLines(file.path, file.hunks);
    const map = new Map<string, LineThread[]>();
    const stale: LineThread[] = [];
    for (const t of mine) {
      const k = lineKey(file.path, t.root.side ?? 'RIGHT', t.root.line!);
      if (now.get(k) === t.anchorText) map.set(k, [...(map.get(k) ?? []), t]);
      else stale.push(t);
    }
    return { inline: map, outdated: stale, total: mine.reduce((n, t) => n + 1 + t.replies.length, 0) };
  }, [api?.threads, file.path, file.hunks]);

  const [open, setOpen] = useState((file.status !== 'deleted' && lines <= 400) || total > 0);
  const s = STATUS[file.status];
  const Icon = s.icon;

  let body: React.ReactNode;
  if (file.hunks?.length) body = <HunkTable hunks={file.hunks} path={file.path} threads={inline} />;
  else if (file.omitted === 'binary') body = <p className="px-4 py-6 text-sm text-fg-muted text-center">Binary file not shown.</p>;
  else if (file.omitted === 'too_large') body = <p className="px-4 py-6 text-sm text-fg-muted text-center">This change is too large to show here.{viewHref && <> <Link to={viewHref}>View the file</Link> instead.</>}</p>;
  else if (file.additions + file.deletions === 0) body = <p className="px-4 py-6 text-sm text-fg-muted text-center">No line changes (empty file).</p>;
  else body = <p className="px-4 py-6 text-sm text-fg-muted text-center">{missingNote}</p>;

  return (
    <section id={fileId(file.path)} className="card overflow-clip scroll-mt-20" aria-label={file.path}>
      <header className="flex items-center gap-2 px-3 py-2 bg-canvas-subtle border-b border-border-muted sticky top-14 z-10">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={open ? `Collapse ${file.path}` : `Expand ${file.path}`}
          className="p-1 -m-1 rounded text-fg-muted hover:text-fg"
        >
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
        <Icon className={cn('w-4 h-4 shrink-0', s.cls)} aria-label={s.label} />
        <span className="font-mono text-[13px] truncate min-w-0" title={file.path}>{file.path}</span>
        {file.conflict && (
          <span className="badge-warning shrink-0"><AlertTriangle className="w-3 h-3" /> Changed on both branches</span>
        )}
        <span className="ml-auto flex items-center gap-2 text-xs tabular shrink-0">
          {total > 0 && (
            <span className="inline-flex items-center gap-1 text-fg-muted mr-1" title={`${total} ${total === 1 ? 'comment' : 'comments'}`}>
              <MessageSquare className="w-3.5 h-3.5" aria-hidden />{total}<span className="sr-only"> {total === 1 ? 'comment' : 'comments'}</span>
            </span>
          )}
          <span className="text-success-fg">+{file.additions}</span>
          <span className="text-danger-fg">−{file.deletions}</span>
          <ChangeBlocks additions={file.additions} deletions={file.deletions} />
          {viewHref && file.status !== 'deleted' && (
            <Link to={viewHref} className="hidden sm:inline-flex items-center gap-1 text-fg-muted hover:text-fg ml-1" title="View file">
              <FileCode2 className="w-3.5 h-3.5" /><span className="sr-only">View {file.path}</span>
            </Link>
          )}
        </span>
      </header>
      {open && body}
      {open && outdated.length > 0 && (
        <div className="border-t border-border-muted px-3 py-3 space-y-3 bg-canvas-subtle/40">
          <p className="text-xs font-semibold text-fg-muted">
            {outdated.length === 1 ? 'A comment is' : `${outdated.length} comments are`} on lines that have changed since
          </p>
          {outdated.map((t) => (
            <ThreadCard key={t.root._id} thread={t} className="max-w-3xl"
              header={<AnchorSnippet diffHunk={t.root.diffHunk} side={t.root.side} line={t.root.line} />} />
          ))}
        </div>
      )}
      {!open && (
        <button type="button" onClick={() => setOpen(true)} className="w-full px-4 py-3 text-sm text-fg-muted hover:text-fg text-left">
          {file.status === 'deleted' ? 'Deleted file hidden.' : `Large change (${lines} lines) hidden.`} Show it
        </button>
      )}
    </section>
  );
};

export interface DiffViewProps {
  files: CommitFile[];
  /** Link to the file on the side that has it, e.g. the head branch. */
  fileHref?: (path: string) => string;
  /** Shown for files whose line changes were never recorded. */
  missingNote?: string;
  /** Shown above the files, e.g. an explanation of conflicts. */
  notice?: React.ReactNode;
}

const DiffView: React.FC<DiffViewProps> = ({ files, fileHref, missingNote = "Line changes weren't recorded for this file.", notice }) => {
  const totals = useMemo(
    () => files.reduce((t, f) => ({ additions: t.additions + f.additions, deletions: t.deletions + f.deletions }), { additions: 0, deletions: 0 }),
    [files],
  );

  if (files.length === 0) {
    return <p className="card px-4 py-8 text-sm text-fg-muted text-center">No files changed.</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold">{files.length} {files.length === 1 ? 'file' : 'files'} changed</span>
        <span className="tabular"><span className="text-success-fg">+{totals.additions}</span> <span className="text-danger-fg">−{totals.deletions}</span></span>
      </div>
      {notice}
      {files.length > 1 && (
        <nav aria-label="Changed files" className="card px-3 py-2">
          <ul className="text-[13px] font-mono divide-y divide-border-muted">
            {files.map((f) => {
              const s = STATUS[f.status];
              const Icon = s.icon;
              return (
                <li key={f.path}>
                  <a href={`#${fileId(f.path)}`} className="flex items-center gap-2 py-1.5 text-fg hover:text-accent-fg no-underline">
                    <Icon className={cn('w-3.5 h-3.5 shrink-0', s.cls)} aria-label={s.label} />
                    <span className="truncate min-w-0">{f.path}</span>
                    {f.conflict && <AlertTriangle className="w-3.5 h-3.5 text-warning-fg shrink-0" aria-label="Changed on both branches" />}
                    <span className="ml-auto text-xs tabular shrink-0 font-sans">
                      <span className="text-success-fg">+{f.additions}</span> <span className="text-danger-fg">−{f.deletions}</span>
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      {files.map((f) => (
        <FileCard key={f.path} file={f} viewHref={fileHref?.(f.path)} missingNote={missingNote} />
      ))}
    </div>
  );
};

export default DiffView;
