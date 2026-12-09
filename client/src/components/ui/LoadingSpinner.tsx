import React, { useEffect, useState } from 'react';
import { cn } from '@utils/index';

interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  /** Page-level load: a rail that grows, shown in the content area after a short delay. */
  fullScreen?: boolean;
  label?: string;
}

const sizes = { sm: 'w-4 h-4', md: 'w-6 h-6', lg: 'w-10 h-10' };

/** Inline spinner for buttons and small regions. */
const Spinner: React.FC<{ size: keyof typeof sizes; className?: string }> = ({ size, className }) => (
  <svg className={cn('animate-spin text-accent-fg', sizes[size], className)} viewBox="0 0 24 24" fill="none" aria-hidden>
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
    <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

/** Page loader: a branch rail growing from a node. Waits 200ms so fast loads show nothing. */
const RailLoader: React.FC<{ label?: string }> = ({ label }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 200);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-3 min-h-[50vh]">
      {visible && (
        <>
          <svg width="120" height="20" viewBox="0 0 120 20" aria-hidden className="animate-fade-in">
            <line x1="10" y1="10" x2="110" y2="10" className="stroke-border" strokeWidth="2" strokeLinecap="round" />
            <line x1="10" y1="10" x2="110" y2="10" className="stroke-accent-fg rail-grow" strokeWidth="2" strokeLinecap="round" />
            <circle cx="10" cy="10" r="5" strokeWidth="2" className="fill-canvas stroke-accent-fg" />
          </svg>
          <span className="text-sm text-fg-muted">{label ?? 'Loading'}</span>
        </>
      )}
      {!visible && <span className="sr-only">{label ?? 'Loading'}</span>}
    </div>
  );
};

const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({ size = 'md', className, fullScreen = false, label }) =>
  fullScreen ? (
    <RailLoader label={label} />
  ) : (
    <div className={cn('flex flex-col items-center justify-center gap-3', className)} role="status">
      <Spinner size={size} />
      <span className={label ? 'text-sm text-fg-muted' : 'sr-only'}>{label ?? 'Loading'}</span>
    </div>
  );

export { Spinner };
export default LoadingSpinner;
