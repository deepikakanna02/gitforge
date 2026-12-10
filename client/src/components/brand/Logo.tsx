import React from 'react';
import { cn } from '@utils/index';

/**
 * GitForge mark: an arrow moving forward, with a branch merging into its shaft.
 * Work leaves, comes back, and the project moves on.
 */
export const LogoMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 32 32" aria-hidden className={cn('w-7 h-7', className)}>
    <rect width="32" height="32" rx="8" className="fill-accent-emphasis" />
    <g fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-fg-onEmphasis">
      <path d="M8.5 23.5 22 10" />
      <path d="M13 10h9v9" />
      <path d="M9.5 9.5v4.2c0 2.4 1.9 4.3 4.3 4.3h.2" />
    </g>
    <circle cx="9.5" cy="9" r="2.1" className="fill-fg-onEmphasis" />
  </svg>
);

export const Logo: React.FC<{ className?: string; showName?: boolean }> = ({ className, showName = true }) => (
  <span className={cn('inline-flex items-center gap-2 text-fg', className)}>
    <LogoMark />
    {showName && <span className="font-display text-[17px] font-extrabold tracking-[-0.01em] uppercase">GitForge</span>}
  </span>
);
