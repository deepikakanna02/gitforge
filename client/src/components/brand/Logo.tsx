import React from 'react';
import { cn } from '@utils/index';

/** GitForge mark: two growth rings opening onto a heartwood node. */
export const LogoMark: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 32 32" aria-hidden className={cn('w-7 h-7', className)}>
    <rect width="32" height="32" rx="8" className="fill-accent-emphasis" />
    <g fill="none" strokeWidth="2.2" strokeLinecap="round" className="stroke-fg-onEmphasis">
      <path d="M16 5.5a10.5 10.5 0 1 1-9.1 5.25" />
      <path d="M16 10.5a5.5 5.5 0 1 1-4.76 2.75" />
    </g>
    <circle cx="16" cy="16" r="2" className="fill-fg-onEmphasis" />
  </svg>
);

export const Logo: React.FC<{ className?: string; showName?: boolean }> = ({ className, showName = true }) => (
  <span className={cn('inline-flex items-center gap-2 text-fg', className)}>
    <LogoMark />
    {showName && <span className="text-md font-bold tracking-[-0.02em]">GitForge</span>}
  </span>
);
