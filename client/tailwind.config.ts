/**
 * Colours are CSS variables (see src/styles/tokens.css) holding OKLCH "L C H" triplets, so one
 * class works in both themes and Tailwind's opacity modifiers (bg-accent-fg/20) still apply.
 * Values were checked for WCAG AA contrast in both themes; change them in tokens.css, not here.
 */
const v = (name: string) => `oklch(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  future: {
    // Hover styles only on devices that really hover: no sticky hover after a tap.
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      colors: {
        canvas: { DEFAULT: v('canvas'), subtle: v('canvas-subtle'), inset: v('canvas-inset'), overlay: v('canvas-overlay') },
        border: { DEFAULT: v('border'), muted: v('border-muted'), subtle: v('border-muted') },
        fg: { DEFAULT: v('fg'), muted: v('fg-muted'), subtle: v('fg-subtle'), onEmphasis: v('fg-on-emphasis') },
        accent: { fg: v('accent-fg'), emphasis: v('accent-emphasis'), muted: v('accent-muted'), subtle: v('accent-subtle') },
        success: { fg: v('success-fg'), emphasis: v('success-emphasis'), muted: v('success-muted'), subtle: v('success-subtle') },
        danger: { fg: v('danger-fg'), emphasis: v('danger-emphasis'), muted: v('danger-muted'), subtle: v('danger-subtle') },
        warning: { fg: v('warning-fg'), emphasis: v('warning-emphasis'), muted: v('warning-muted'), subtle: v('warning-subtle') },
        done: { fg: v('done-fg'), emphasis: v('done-emphasis'), muted: v('done-muted'), subtle: v('done-subtle') },
        sponsors: { fg: v('done-fg'), emphasis: v('done-emphasis'), muted: v('done-muted'), subtle: v('done-subtle') },
        btn: {
          bg: v('canvas-subtle'),
          border: v('border'),
          hover: v('canvas-inset'),
          selected: v('canvas-inset'),
          primary: { bg: v('accent-emphasis'), border: v('accent-emphasis'), hover: v('accent-hover') },
          danger: { bg: v('danger-emphasis'), border: v('danger-emphasis'), hover: v('danger-fg') },
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['"Inter Tight Variable"', '"Inter Tight"', '"Plus Jakarta Sans Variable"', 'ui-sans-serif', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'Cascadia Code', 'Consolas', 'monospace'],
      },
      fontSize: {
        xs: ['12px', '16px'],
        sm: ['13px', '20px'],
        base: ['14px', '21px'],
        md: ['16px', '24px'],
        lg: ['18px', '26px'],
        xl: ['20px', '28px'],
        '2xl': ['24px', '30px'],
        '3xl': ['32px', '38px'],
        '4xl': ['40px', '46px'],
        '5xl': ['56px', '60px'],
      },
      borderRadius: {
        DEFAULT: '6px',
        sm: '4px',
        md: '6px',
        lg: '10px',
        xl: '12px',
        '2xl': '16px',
        '3xl': '28px',
        full: '9999px',
      },
      boxShadow: {
        sm: '0 1px 2px oklch(var(--shadow) / 0.08)',
        DEFAULT: '0 2px 8px oklch(var(--shadow) / 0.10)',
        md: '0 4px 12px oklch(var(--shadow) / 0.12)',
        lg: '0 8px 24px oklch(var(--shadow) / 0.16)',
        overlay: '0 12px 32px -4px oklch(var(--shadow) / 0.28), 0 2px 6px oklch(var(--shadow) / 0.12)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.23, 1, 0.32, 1)',
        'in-out': 'cubic-bezier(0.77, 0, 0.175, 1)',
      },
      animation: {
        'fade-in': 'fadeIn 160ms cubic-bezier(0.23, 1, 0.32, 1)',
        'pop-in': 'popIn 180ms cubic-bezier(0.23, 1, 0.32, 1)',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        popIn: { from: { opacity: '0', transform: 'scale(0.96) translateY(-4px)' }, to: { opacity: '1', transform: 'none' } },
      },
    },
  },
  plugins: [],
};
