import React from 'react';
import { cn } from '@utils/index';

// ─── Base Skeleton ────────────────────────────────────────────────────────────

interface SkeletonProps {
  className?: string;
  style?: React.CSSProperties;
}

const Skeleton: React.FC<SkeletonProps> = ({ className, style }) => (
  <div className={cn('skeleton', className)} style={style} aria-hidden="true" />
);

// ─── SkeletonText ─────────────────────────────────────────────────────────────

interface SkeletonTextProps {
  lines?: number;
  lastLineWidth?: string;
  className?: string;
}

const SkeletonText: React.FC<SkeletonTextProps> = ({
  lines = 3,
  lastLineWidth = '60%',
  className,
}) => (
  <div className={cn('flex flex-col gap-2', className)} aria-hidden="true">
    {Array.from({ length: lines }).map((_, i) => (
      <Skeleton
        key={i}
        className="h-3 rounded"
        style={{ width: i === lines - 1 && lines > 1 ? lastLineWidth : '100%' }}
      />
    ))}
  </div>
);

// ─── SkeletonAvatar ───────────────────────────────────────────────────────────

interface SkeletonAvatarProps {
  size?: number | string;
  className?: string;
}

const SkeletonAvatar: React.FC<SkeletonAvatarProps> = ({ size = 36, className }) => (
  <Skeleton
    className={cn('rounded-full shrink-0', className)}
    style={{ width: size, height: size }}
  />
);

// ─── SkeletonButton ───────────────────────────────────────────────────────────

interface SkeletonButtonProps {
  width?: string;
  className?: string;
}

const SkeletonButton: React.FC<SkeletonButtonProps> = ({ width = '96px', className }) => (
  <Skeleton className={cn('h-8 rounded', className)} style={{ width }} />
);

// ─── SkeletonCard ─────────────────────────────────────────────────────────────

interface SkeletonCardProps {
  className?: string;
}

const SkeletonCard: React.FC<SkeletonCardProps> = ({ className }) => (
  <div
    className={cn(
      'card p-4 flex flex-col gap-3 animate-pulse',
      className
    )}
    aria-hidden="true"
  >
    {/* Header row */}
    <div className="flex items-center gap-3">
      <SkeletonAvatar size={36} />
      <div className="flex flex-col gap-1.5 flex-1">
        <Skeleton className="h-3 w-32 rounded" />
        <Skeleton className="h-2.5 w-24 rounded" />
      </div>
    </div>
    {/* Body */}
    <SkeletonText lines={3} lastLineWidth="55%" />
    {/* Footer */}
    <div className="flex items-center gap-2 mt-1">
      <Skeleton className="h-5 w-16 rounded-full" />
      <Skeleton className="h-5 w-12 rounded-full" />
    </div>
  </div>
);

// ─── SkeletonRepoCard ─────────────────────────────────────────────────────────

interface SkeletonRepoCardProps {
  className?: string;
}

const SkeletonRepoCard: React.FC<SkeletonRepoCardProps> = ({ className }) => (
  <div
    className={cn('card p-4 flex flex-col gap-3 animate-pulse', className)}
    aria-hidden="true"
  >
    {/* Repo name row */}
    <div className="flex items-center gap-2">
      <Skeleton className="h-4 w-5 rounded" />
      <Skeleton className="h-4 w-40 rounded" />
      <Skeleton className="h-5 w-14 rounded-full ml-1" />
    </div>
    {/* Description */}
    <SkeletonText lines={2} lastLineWidth="70%" />
    {/* Meta row: language + stars + forks + updated */}
    <div className="flex items-center gap-4 mt-1">
      <div className="flex items-center gap-1.5">
        <Skeleton className="w-3 h-3 rounded-full" />
        <Skeleton className="h-3 w-16 rounded" />
      </div>
      <Skeleton className="h-3 w-10 rounded" />
      <Skeleton className="h-3 w-10 rounded" />
      <Skeleton className="h-3 w-20 rounded ml-auto" />
    </div>
  </div>
);

// ─── SkeletonProfileHeader ────────────────────────────────────────────────────

interface SkeletonProfileHeaderProps {
  className?: string;
}

const SkeletonProfileHeader: React.FC<SkeletonProfileHeaderProps> = ({ className }) => (
  <div
    className={cn('flex flex-col gap-4 animate-pulse', className)}
    aria-hidden="true"
  >
    {/* Cover */}
    <Skeleton className="w-full h-32 rounded-lg" />

    {/* Avatar + name */}
    <div className="flex items-end gap-4 -mt-10 px-4">
      <Skeleton className="w-20 h-20 rounded-full border-4 border-canvas shrink-0" />
      <div className="flex flex-col gap-2 flex-1 pb-1">
        <Skeleton className="h-5 w-40 rounded" />
        <Skeleton className="h-3.5 w-28 rounded" />
      </div>
      <SkeletonButton width="110px" />
    </div>

    {/* Bio */}
    <div className="px-4">
      <SkeletonText lines={2} lastLineWidth="65%" />
    </div>

    {/* Meta pills */}
    <div className="flex flex-wrap gap-2 px-4">
      {[80, 100, 90, 70].map((w, i) => (
        <Skeleton key={i} className="h-4 rounded" style={{ width: w }} />
      ))}
    </div>
  </div>
);

// ─── Exports ──────────────────────────────────────────────────────────────────

export default Skeleton;
export {
  Skeleton,
  SkeletonText,
  SkeletonAvatar,
  SkeletonButton,
  SkeletonCard,
  SkeletonRepoCard,
  SkeletonProfileHeader,
};
