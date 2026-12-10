import React, { forwardRef, useId, useState } from 'react';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { cn } from '@utils/index';

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: React.ReactNode;
  error?: string;
  hint?: React.ReactNode;
  /** Extra content on the label row (e.g. a "Forgot password?" link). */
  aside?: React.ReactNode;
}

/** Labelled input with its hint and error wired up for assistive tech. */
export const TextField = forwardRef<HTMLInputElement, FieldProps>(({ label, error, hint, aside, id, className, type, ...rest }, ref) => {
  const auto = useId();
  const inputId = id ?? auto;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errId = error ? `${inputId}-error` : undefined;
  const [reveal, setReveal] = useState(false);
  const isPassword = type === 'password';

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="field-label">{label}</label>
        {aside}
      </div>
      <div className="relative">
        <input
          ref={ref}
          id={inputId}
          type={isPassword && reveal ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errId, hintId].filter(Boolean).join(' ') || undefined}
          className={cn('input', isPassword && 'pr-10', className)}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((v) => !v)}
            className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center rounded text-fg-muted hover:text-fg"
            aria-label={reveal ? 'Hide password' : 'Show password'}
            aria-pressed={reveal}
          >
            {reveal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        )}
      </div>
      {error && <p id={errId} className="field-error">{error}</p>}
      {hint && <div id={hintId} className="field-hint">{hint}</div>}
    </div>
  );
});
TextField.displayName = 'TextField';

/** Form-level error, announced when it appears. */
export const FormError: React.FC<{ children?: React.ReactNode }> = ({ children }) =>
  children ? (
    <div role="alert" className="flex items-start gap-2 p-3 rounded bg-danger-subtle text-danger-fg text-sm">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <span>{children}</span>
    </div>
  ) : null;
