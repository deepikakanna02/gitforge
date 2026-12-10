import React, { useCallback, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitBranch, ChevronDown, Check } from 'lucide-react';
import { cn } from '@utils/index';
import { useDismiss } from '@/hooks/useDismiss';

/** Branch switcher: a filterable list of branches, each linking wherever `hrefFor` says. */
const BranchMenu: React.FC<{ branches: string[]; current: string; defaultBranch: string; hrefFor: (branch: string) => string }> = ({ branches, current, defaultBranch, hrefFor }) => {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => { setOpen(false); setFilter(''); }, []);
  useDismiss(ref, open, close, btn);
  const shown = branches.filter((b) => b.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div ref={ref} className="relative">
      <button ref={btn} className="btn-secondary max-w-[16rem]" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <GitBranch className="w-4 h-4 text-fg-muted shrink-0" />
        <span className="truncate font-mono text-[13px]">{current}</span>
        <ChevronDown className="w-3 h-3 text-fg-muted shrink-0" />
      </button>
      {open && (
        <div className="menu menu-left left-0 top-full mt-2 w-72 py-0 overflow-hidden">
          <div className="p-2 border-b border-border-muted">
            <label htmlFor="branch-filter" className="sr-only">Find a branch</label>
            <input id="branch-filter" autoFocus value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a branch" className="input" />
          </div>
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
            {shown.length === 0 && <li className="px-3 py-3 text-sm text-fg-muted">No branch matches “{filter}”.</li>}
          </ul>
        </div>
      )}
    </div>
  );
};

export default BranchMenu;
