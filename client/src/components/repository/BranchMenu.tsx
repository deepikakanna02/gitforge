import React, { useCallback, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { GitBranch, ChevronDown, Check, Plus, Loader2, Tag } from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { cn } from '@utils/index';
import { useDismiss } from '@/hooks/useDismiss';
import { useToast } from '@components/ui/Toast';

/** The same rules the server applies, so the create row only appears for a name it will accept. */
export function branchNameProblem(name: string): string | null {
  if (!name) return 'Enter a branch name';
  if (name.length > 100) return 'Use 100 characters or fewer';
  if (!/^[A-Za-z0-9._/-]+$/.test(name)) return 'Use only letters, numbers, ".", "-", "_" and "/"';
  if (name.startsWith('/') || name.endsWith('/') || name.startsWith('-')) return 'Don’t start or end with "/", or start with "-"';
  if (name.includes('..') || name.includes('//')) return 'Don’t use ".." or "//"';
  if (name.endsWith('.lock') || name.endsWith('.')) return 'Don’t end with ".lock" or "."';
  return null;
}

/** Create a branch, refresh what lists branches, and report errors. */
export function useCreateBranch(owner: string, repo: string, onCreated?: (name: string) => void) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (v: { name: string; from: string }) => reposApi.createBranch(owner, repo, { branchName: v.name, fromBranch: v.from }),
    onSuccess: (_res, v) => {
      // Add the branch to the cached list before navigating, so a name with "/" in it is read as
      // one branch, not as a branch plus a folder, while the repository reloads.
      queryClient.setQueryData(['repo', owner, repo], (d: { repository?: { branches: string[] } } | undefined) =>
        d?.repository && !d.repository.branches.includes(v.name)
          ? { ...d, repository: { ...d.repository, branches: [...d.repository.branches, v.name] } }
          : d);
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['branches', owner, repo] });
      toast.success(`Created ${v.name} from ${v.from}`);
      onCreated?.(v.name);
    },
    onError: (err) => toast.error(getApiError(err)),
  });
}

interface BranchMenuProps {
  branches: string[];
  current: string;
  defaultBranch: string;
  hrefFor: (branch: string) => string;
  /** Tag names, listed under the branches. A tag can be browsed but not built on from this menu. */
  tags?: string[];
  /** With these, typing a new name offers to create it from the current branch. */
  owner?: string;
  repo?: string;
  canCreate?: boolean;
}

/** Branch switcher: a filterable list of branches, each linking wherever `hrefFor` says. */
const BranchMenu: React.FC<BranchMenuProps> = ({ branches, tags = [], current, defaultBranch, hrefFor, owner, repo, canCreate }) => {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const close = useCallback(() => { setOpen(false); setFilter(''); }, []);
  useDismiss(ref, open, close, btn);
  const create = useCreateBranch(owner ?? '', repo ?? '', (name) => { close(); navigate(hrefFor(name)); });

  const query = filter.trim();
  const shown = branches.filter((b) => b.toLowerCase().includes(query.toLowerCase()));
  const shownTags = tags.filter((t) => !branches.includes(t) && t.toLowerCase().includes(query.toLowerCase()));
  const onTag = !branches.includes(current) && tags.includes(current);
  // New branches start from a branch, so the offer only appears while one is selected.
  const offerCreate = !!(canCreate && !onTag && owner && repo && query && !branches.includes(query) && !tags.includes(query));
  const problem = offerCreate ? branchNameProblem(query) : null;

  return (
    <div ref={ref} className="relative">
      <button ref={btn} className="btn-secondary max-w-[16rem]" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {onTag ? <Tag className="w-4 h-4 text-fg-muted shrink-0" aria-label="Tag" /> : <GitBranch className="w-4 h-4 text-fg-muted shrink-0" />}
        <span className="truncate font-mono text-[13px]">{current}</span>
        <ChevronDown className="w-3 h-3 text-fg-muted shrink-0" />
      </button>
      {open && (
        <div className="menu menu-left left-0 top-full mt-2 w-72 py-0 overflow-hidden">
          <form
            className="p-2 border-b border-border-muted"
            onSubmit={(e) => {
              e.preventDefault();
              if (offerCreate && !problem && !create.isPending) create.mutate({ name: query, from: current });
              else if (shown.length + shownTags.length === 1) { navigate(hrefFor(shown[0] ?? shownTags[0])); close(); }
            }}
          >
            <label htmlFor="branch-filter" className="sr-only">{canCreate ? 'Find or create a branch' : 'Find a branch'}</label>
            <input id="branch-filter" autoFocus value={filter} onChange={(e) => setFilter(e.target.value)}
              placeholder={canCreate && !onTag ? 'Find or create a branch' : tags.length ? 'Find a branch or tag' : 'Find a branch'} className="input" autoComplete="off" spellCheck={false} />
          </form>
          <ul role="listbox" aria-label="Branches" className="max-h-72 overflow-auto py-1">
            {shown.map((b) => (
              <li key={b} role="option" aria-selected={b === current}>
                <Link to={hrefFor(b)} onClick={close} className="menu-item">
                  <Check className={cn('w-4 h-4 shrink-0', b === current ? 'text-accent-fg' : 'invisible')} />
                  <span className="truncate font-mono text-[13px]">{b}</span>
                  {b === defaultBranch && <span className="badge-default ml-auto">default</span>}
                </Link>
              </li>
            ))}
            {shownTags.length > 0 && (
              <li role="presentation" className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle border-t border-border-muted mt-1">Tags</li>
            )}
            {shownTags.map((t) => (
              <li key={`tag-${t}`} role="option" aria-selected={t === current}>
                <Link to={hrefFor(t)} onClick={close} className="menu-item">
                  <Check className={cn('w-4 h-4 shrink-0', t === current ? 'text-accent-fg' : 'invisible')} />
                  <Tag className="w-3.5 h-3.5 shrink-0 text-fg-muted" aria-hidden />
                  <span className="truncate font-mono text-[13px]">{t}</span>
                </Link>
              </li>
            ))}
            {shown.length === 0 && shownTags.length === 0 && !offerCreate && <li className="px-3 py-3 text-sm text-fg-muted">Nothing matches “{query}”.</li>}
          </ul>
          {offerCreate && (
            <div className="border-t border-border-muted py-1">
              {problem ? (
                <p className="px-3 py-2 text-xs text-fg-muted" role="status">{problem}</p>
              ) : (
                <button type="button" className="menu-item w-full" disabled={create.isPending} onClick={() => create.mutate({ name: query, from: current })}>
                  {create.isPending ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" /> : <Plus className="w-4 h-4 shrink-0" />}
                  <span className="min-w-0 text-left">
                    Create branch <span className="font-mono text-[13px] font-semibold break-all">{query}</span>
                    <span className="text-fg-muted"> from </span><span className="font-mono text-[13px]">{current}</span>
                  </span>
                </button>
              )}
            </div>
          )}
          {owner && repo && (
            <Link to={`/${owner}/${repo}/branches`} onClick={close} className="block border-t border-border-muted px-3 py-2 text-xs font-semibold text-accent-fg hover:bg-canvas-subtle">
              View all branches
            </Link>
          )}
        </div>
      )}
    </div>
  );
};

export default BranchMenu;
