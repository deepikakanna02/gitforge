import React, { useState, useRef, useCallback, useEffect, useId, cloneElement } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@utils/index';

// ─── Types ────────────────────────────────────────────────────────────────────

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

/** The handlers and ARIA prop the tooltip adds to its trigger, keeping any the trigger already has. */
type TriggerProps = {
  'aria-describedby'?: string;
  onMouseEnter?: (e: React.MouseEvent<Element>) => void;
  onMouseLeave?: (e: React.MouseEvent<Element>) => void;
  onFocus?: (e: React.FocusEvent<Element>) => void;
  onBlur?: (e: React.FocusEvent<Element>) => void;
};

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement<TriggerProps>;
  placement?: TooltipPlacement;
  delayMs?: number;
  className?: string;
  disabled?: boolean;
}

// ─── Placement Config ─────────────────────────────────────────────────────────

interface PlacementStyle {
  tooltip: string;
  initial: { opacity: number; x?: number; y?: number };
}

const placementConfig: Record<TooltipPlacement, PlacementStyle> = {
  top: {
    tooltip: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    initial:  { opacity: 0, y: 4 },
  },
  bottom: {
    tooltip: 'top-full left-1/2 -translate-x-1/2 mt-2',
    initial:  { opacity: 0, y: -4 },
  },
  left: {
    tooltip: 'right-full top-1/2 -translate-y-1/2 mr-2',
    initial:  { opacity: 0, x: 4 },
  },
  right: {
    tooltip: 'left-full top-1/2 -translate-y-1/2 ml-2',
    initial:  { opacity: 0, x: -4 },
  },
};

// ─── Component ────────────────────────────────────────────────────────────────

const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  placement = 'top',
  delayMs = 400,
  className,
  disabled = false,
}) => {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tooltipId = useId();

  const show = useCallback(() => {
    if (disabled) return;
    timerRef.current = setTimeout(() => setVisible(true), delayMs);
  }, [disabled, delayMs]);

  const hide = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setVisible(false);
  }, []);

  // Clean up on unmount
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const config = placementConfig[placement];

  // Clone the child to inject ARIA and events
  const child = cloneElement(children, {
    "aria-describedby": visible ? tooltipId : undefined,
    onMouseEnter: (e: React.MouseEvent<Element>) => {
      children.props.onMouseEnter?.(e);
      show();
    },
    onMouseLeave: (e: React.MouseEvent<Element>) => {
      children.props.onMouseLeave?.(e);
      hide();
    },
    onFocus: (e: React.FocusEvent<Element>) => {
      children.props.onFocus?.(e);
      show();
    },
    onBlur: (e: React.FocusEvent<Element>) => {
      children.props.onBlur?.(e);
      hide();
    },
  });

  return (
    <div className="relative inline-flex">
      {child}

      <AnimatePresence>
        {visible && (
          <motion.div
            id={tooltipId}
            role="tooltip"
            className={cn(
              'absolute z-50 pointer-events-none whitespace-nowrap',
              'px-2 py-1 rounded text-xs font-medium',
              'bg-canvas-inset border border-border text-fg shadow-lg',
              config.tooltip,
              className
            )}
            initial={config.initial}
            animate={{ opacity: 1, x: 0, y: 0 }}
            exit={config.initial}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            {content}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Tooltip;
export { Tooltip };
