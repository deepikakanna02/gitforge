import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@utils/index';

// ─── Types ────────────────────────────────────────────────────────────────────

export type DropdownPosition = 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';

export interface DropdownItem {
  key: string;
  label: string;
  icon?: React.ReactNode;
  onClick?: () => void;
  divider?: boolean;
  danger?: boolean;
  disabled?: boolean;
  href?: string;
}

export interface DropdownProps {
  trigger: React.ReactNode;
  items: DropdownItem[];
  position?: DropdownPosition;
  className?: string;
  menuClassName?: string;
}

// ─── Position Classes ─────────────────────────────────────────────────────────

const positionClasses: Record<DropdownPosition, string> = {
  'bottom-left':  'top-full left-0 mt-1',
  'bottom-right': 'top-full right-0 mt-1',
  'top-left':     'bottom-full left-0 mb-1',
  'top-right':    'bottom-full right-0 mb-1',
};

// ─── Component ────────────────────────────────────────────────────────────────

const Dropdown: React.FC<DropdownProps> = ({
  trigger,
  items,
  position = 'bottom-left',
  className,
  menuClassName,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((prev) => !prev), []);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };

    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };

    document.addEventListener('mousedown', handler);
    document.addEventListener('keydown', keyHandler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('keydown', keyHandler);
    };
  }, [isOpen, close]);

  const handleItemClick = (item: DropdownItem) => {
    if (item.disabled) return;
    item.onClick?.();
    close();
  };

  return (
    <div ref={containerRef} className={cn('relative inline-block', className)}>
      {/* Trigger */}
      <div
        onClick={toggle}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && toggle()}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className="cursor-pointer"
      >
        {trigger}
      </div>

      {/* Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            role="menu"
            aria-orientation="vertical"
            className={cn(
              'absolute z-50 min-w-[180px] w-max',
              'bg-canvas-overlay border border-border-DEFAULT rounded-lg shadow-overlay',
              'py-1 overflow-hidden',
              positionClasses[position],
              menuClassName
            )}
            initial={{ opacity: 0, scale: 0.95, y: position.startsWith('top') ? 4 : -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: position.startsWith('top') ? 4 : -4 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            {items.map((item) => {
              if (item.divider) {
                return (
                  <div
                    key={item.key}
                    role="separator"
                    className="my-1 border-t border-border-muted"
                  />
                );
              }

              const commonClasses = cn(
                'flex items-center gap-2.5 w-full px-3 py-1.5 text-sm text-left',
                'transition-colors duration-100',
                item.danger
                  ? 'text-danger-fg hover:bg-danger-subtle'
                  : 'text-fg-DEFAULT hover:bg-canvas-subtle',
                item.disabled && 'opacity-50 cursor-not-allowed pointer-events-none'
              );

              if (item.href) {
                return (
                  <a
                    key={item.key}
                    href={item.href}
                    role="menuitem"
                    className={commonClasses}
                    onClick={close}
                  >
                    {item.icon && (
                      <span className="shrink-0 text-fg-muted" aria-hidden="true">
                        {item.icon}
                      </span>
                    )}
                    {item.label}
                  </a>
                );
              }

              return (
                <button
                  key={item.key}
                  role="menuitem"
                  type="button"
                  className={commonClasses}
                  onClick={() => handleItemClick(item)}
                  disabled={item.disabled}
                >
                  {item.icon && (
                    <span className="shrink-0 text-fg-muted" aria-hidden="true">
                      {item.icon}
                    </span>
                  )}
                  {item.label}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Dropdown;
export { Dropdown };
