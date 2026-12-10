import React from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@utils/index';

export interface PathRailItem {
  label: React.ReactNode;
  to?: string;
}

/**
 * Breadcrumb drawn as connected nodes on a thin rail: owner ─ repo ─ src ─ file.ts.
 * The last item is the current location (filled node, no link).
 */
const PathRail: React.FC<{ items: PathRailItem[]; className?: string; size?: 'md' | 'lg'; label?: string }> = ({ items, className, size = 'md', label = 'Path' }) => (
  <nav aria-label={label} className={cn('min-w-0', className)}>
    <ol className="flex items-center flex-wrap gap-y-1">
      {items.map((item, i) => {
        const last = i === items.length - 1;
        return (
          <li key={i} className="flex items-center min-w-0">
            {i > 0 && <span aria-hidden className="w-3 sm:w-4 h-px bg-fg-subtle mx-1.5" />}
            <span
              aria-hidden
              className={cn(
                'shrink-0 rounded-full border-2 mr-1.5',
                size === 'lg' ? 'w-2.5 h-2.5' : 'w-2 h-2',
                last ? 'border-accent-fg bg-accent-fg' : 'border-fg-subtle bg-canvas'
              )}
            />
            {last || !item.to ? (
              <span aria-current={last ? 'page' : undefined} className={cn('truncate', last ? 'font-semibold text-fg' : 'text-fg-muted', size === 'lg' && 'text-lg', last && size === 'lg' && 'font-display uppercase font-extrabold text-xl tracking-[-0.005em]')}>
                {item.label}
              </span>
            ) : (
              <Link to={item.to} className={cn('truncate text-fg-muted hover:text-accent-fg', size === 'lg' && 'text-lg')}>
                {item.label}
              </Link>
            )}
          </li>
        );
      })}
    </ol>
  </nav>
);

export default PathRail;
