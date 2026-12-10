import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, FilePlus2, FileMinus2, FilePen, AlertTriangle, FileCode2 } from 'lucide-react';
import { CommitFile, Hunk } from '@/types';
import { cn } from '@utils/index';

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

const HunkTable: React.FC<{ hunks: Hunk[] }> = ({ hunks }) => (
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
                const o = kind === '+' ? '' : oldNo++;
                const n = kind === '-' ? '' : newNo++;
                return (
                  <tr key={li} className={cn(kind === '+' && 'bg-success-subtle', kind === '-' && 'bg-danger-subtle')}>
                    <td className="w-12 min-w-12 px-2 text-right text-fg-subtle select-none tabular border-r border-border-muted" aria-hidden>{o}</td>
                    <td className="w-12 min-w-12 px-2 text-right text-fg-subtle select-none tabular border-r border-border-muted" aria-hidden>{n}</td>
                    <td className={cn('w-6 text-center select-none', kind === '+' ? 'text-success-fg' : kind === '-' ? 'text-danger-fg' : 'text-fg-subtle')}>
                      {kind === '+' ? <><span aria-hidden>+</span><span className="sr-only">added</span></> : kind === '-' ? <><span aria-hidden>−</span><span className="sr-only">removed</span></> : ''}
                    </td>
                    <td className="pr-4 whitespace-pre text-fg">{text || ' '}</td>
                  </tr>
                );
              })}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  </div>
);

const FileCard: React.FC<{
  file: CommitFile;
  viewHref?: string;
  missingNote: string;
}> = ({ file, viewHref, missingNote }) => {
  const lines = hunkLineCount(file.hunks);
  const [open, setOpen] = useState(file.status !== 'deleted' && lines <= 400);
  const s = STATUS[file.status];
  const Icon = s.icon;

  let body: React.ReactNode;
  if (file.hunks?.length) body = <HunkTable hunks={file.hunks} />;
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
