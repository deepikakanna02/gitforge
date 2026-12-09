import React, { useCallback, useRef, useState } from 'react';
import { Monitor, Moon, Sun, Check } from 'lucide-react';
import { useThemeStore, ThemePreference } from '@store/themeStore';
import { useDismiss } from '@/hooks/useDismiss';

const OPTIONS: { value: ThemePreference; label: string; icon: React.FC<{ className?: string }> }[] = [
  { value: 'system', label: 'Match system', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

const ThemeToggle: React.FC = () => {
  const { preference, setPreference } = useThemeStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close, btn);
  const Current = OPTIONS.find((o) => o.value === preference)?.icon ?? Monitor;

  return (
    <div ref={ref} className="relative">
      <button
        ref={btn}
        className="btn-icon border-transparent bg-transparent"
        aria-label="Theme"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Current className="w-4 h-4" />
      </button>
      {open && (
        <div role="menu" aria-label="Theme" className="menu right-0 top-full mt-2 w-44">
          {OPTIONS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              role="menuitemradio"
              aria-checked={preference === value}
              className="menu-item"
              onClick={() => { setPreference(value); setOpen(false); btn.current?.focus(); }}
            >
              <Icon className="w-4 h-4 text-fg-muted" />
              <span className="flex-1">{label}</span>
              {preference === value && <Check className="w-4 h-4 text-accent-fg" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ThemeToggle;
