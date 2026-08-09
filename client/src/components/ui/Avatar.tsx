import React, { useMemo } from 'react';
import { cn } from '@utils/index';
import { getAvatarUrl } from '@utils/index';

// ─── Types ────────────────────────────────────────────────────────────────────

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export interface AvatarProps {
  src?: string;
  username?: string;
  displayName?: string;
  size?: AvatarSize;
  isOnline?: boolean;
  className?: string;
  onClick?: () => void;
}

// ─── Size Config ──────────────────────────────────────────────────────────────

const sizeConfig: Record<AvatarSize, { px: number; class: string; indicator: string; fontSize: string }> = {
  xs:  { px: 20,  class: 'w-5 h-5',     indicator: 'w-1.5 h-1.5 border',   fontSize: 'text-[8px]' },
  sm:  { px: 28,  class: 'w-7 h-7',     indicator: 'w-2 h-2 border',       fontSize: 'text-[10px]' },
  md:  { px: 36,  class: 'w-9 h-9',     indicator: 'w-2.5 h-2.5 border',   fontSize: 'text-xs' },
  lg:  { px: 48,  class: 'w-12 h-12',   indicator: 'w-3 h-3 border-2',     fontSize: 'text-sm' },
  xl:  { px: 80,  class: 'w-20 h-20',   indicator: 'w-4 h-4 border-2',     fontSize: 'text-lg' },
  '2xl': { px: 128, class: 'w-32 h-32', indicator: 'w-5 h-5 border-2',     fontSize: 'text-2xl' },
};

// ─── Palette for initials fallback ────────────────────────────────────────────

const PALETTE = [
  'bg-accent-emphasis',
  'bg-success-emphasis',
  'bg-done-emphasis',
  'bg-warning-emphasis',
  'bg-danger-emphasis',
  'bg-sponsors-emphasis',
];

const getColorIndex = (str: string): number => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % PALETTE.length;
};

const getInitials = (username?: string, displayName?: string): string => {
  const name = displayName || username || '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

// ─── Component ────────────────────────────────────────────────────────────────

const Avatar: React.FC<AvatarProps> = ({
  src,
  username,
  displayName,
  size = 'md',
  isOnline,
  className,
  onClick,
}) => {
  const config = sizeConfig[size];
  const initials = useMemo(() => getInitials(username, displayName), [username, displayName]);
  const colorClass = useMemo(() => PALETTE[getColorIndex(username || displayName || '?')], [username, displayName]);

  const resolvedSrc = useMemo(() => {
    if (src) return src;
    return getAvatarUrl(undefined, username);
  }, [src, username]);

  const [imgError, setImgError] = React.useState(false);
  const showFallback = imgError || !resolvedSrc;

  return (
    <div
      className={cn('relative inline-flex shrink-0', onClick && 'cursor-pointer', className)}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined}
    >
      {showFallback ? (
        <span
          className={cn(
            'avatar flex items-center justify-center font-semibold text-white select-none',
            config.class,
            config.fontSize,
            colorClass
          )}
          aria-label={displayName || username || 'Avatar'}
        >
          {initials}
        </span>
      ) : (
        <img
          src={resolvedSrc}
          alt={displayName || username || 'Avatar'}
          width={config.px}
          height={config.px}
          className={cn('avatar', config.class)}
          onError={() => setImgError(true)}
          loading="lazy"
        />
      )}

      {isOnline !== undefined && (
        <span
          className={cn(
            'absolute bottom-0 right-0 rounded-full border-canvas',
            config.indicator,
            isOnline ? 'bg-success-fg' : 'bg-fg-subtle'
          )}
          aria-label={isOnline ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
};

export default Avatar;
export { Avatar };
