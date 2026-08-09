import React from 'react';
import { X } from 'lucide-react';
import { cn } from '@utils/index';

// ─── Types ────────────────────────────────────────────────────────────────────

export type BadgeVariant =
  | 'default'
  | 'success'
  | 'danger'
  | 'warning'
  | 'done'
  | 'accent'
  | 'merged'
  | 'draft';

export interface BadgeProps {
  variant?: BadgeVariant;
  icon?: React.ReactNode;
  removable?: boolean;
  onRemove?: () => void;
  children: React.ReactNode;
  className?: string;
}

// ─── Variant Classes ──────────────────────────────────────────────────────────

const variantClasses: Record<BadgeVariant, string> = {
  default:  'badge-default',
  success:  'badge-success',
  danger:   'badge-danger',
  warning:  'badge-warning',
  done:     'badge-done',
  accent:   'badge-accent',
  // Merged: purple similar to "done" but with distinct tone
  merged:   'badge bg-done-subtle text-done-fg border border-done-muted',
  // Draft: muted grey
  draft:    'badge bg-canvas-subtle text-fg-muted border border-border-DEFAULT',
};

// ─── Component ────────────────────────────────────────────────────────────────

const Badge: React.FC<BadgeProps> = ({
  variant = 'default',
  icon,
  removable = false,
  onRemove,
  children,
  className,
}) => {
  return (
    <span className={cn(variantClasses[variant], className)}>
      {icon && (
        <span className="shrink-0 inline-flex items-center" aria-hidden="true">
          {icon}
        </span>
      )}

      <span className="leading-none">{children}</span>

      {removable && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove?.();
          }}
          aria-label="Remove"
          className={cn(
            'shrink-0 ml-0.5 -mr-0.5 inline-flex items-center justify-center rounded-full p-0.5',
            'hover:bg-black/20 transition-colors duration-100 cursor-pointer'
          )}
        >
          <X size={10} aria-hidden="true" />
        </button>
      )}
    </span>
  );
};

export default Badge;
export { Badge };
