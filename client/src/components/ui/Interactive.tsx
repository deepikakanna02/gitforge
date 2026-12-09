import React, { useRef } from 'react';
import { Link, LinkProps } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@utils/index';
import { useFinePointer, usePrefersReducedMotion } from '@/hooks/useMotionPrefs';

/**
 * A card that leans toward the pointer in 3D, with a soft light following the cursor.
 * Pointer values are written straight to CSS variables, so React never re-renders on move.
 */
export const TiltCard: React.FC<React.HTMLAttributes<HTMLDivElement> & { max?: number }> = ({ className, children, max = 8, ...rest }) => {
  const ref = useRef<HTMLDivElement>(null);
  const fine = useFinePointer();
  const reduced = usePrefersReducedMotion();
  const live = fine && !reduced;

  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    el.style.setProperty('--rx', `${(0.5 - py) * max}deg`);
    el.style.setProperty('--ry', `${(px - 0.5) * max}deg`);
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
  };
  const onLeave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  };

  return (
    <div
      ref={ref}
      className={cn('tilt-card', live && 'tilt-live', className)}
      onPointerMove={live ? onMove : undefined}
      onPointerLeave={live ? onLeave : undefined}
      {...rest}
    >
      {children}
    </div>
  );
};

const TONES = { solid: 'pill-solid', light: 'pill-light', ghost: 'pill-ghost' } as const;

/** A pill link with a round arrow badge; on fine pointers it drifts toward the cursor a little. */
export const PillLink: React.FC<LinkProps & { tone?: 'solid' | 'light' | 'ghost' }> = ({ className, children, tone = 'solid', ...rest }) => {
  const ref = useRef<HTMLAnchorElement>(null);
  const fine = useFinePointer();
  const reduced = usePrefersReducedMotion();
  const live = fine && !reduced;

  const onMove = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${(e.clientX - (r.left + r.width / 2)) * 0.18}px`);
    el.style.setProperty('--my', `${(e.clientY - (r.top + r.height / 2)) * 0.25}px`);
  };
  const onLeave = () => {
    ref.current?.style.setProperty('--mx', '0px');
    ref.current?.style.setProperty('--my', '0px');
  };

  return (
    <Link
      ref={ref}
      className={cn('pill', TONES[tone], className)}
      onPointerMove={live ? onMove : undefined}
      onPointerLeave={live ? onLeave : undefined}
      {...rest}
    >
      <span>{children}</span>
      <span className="pill-arrow" aria-hidden><ArrowUpRight className="w-4 h-4" /></span>
    </Link>
  );
};
