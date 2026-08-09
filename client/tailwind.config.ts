/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // GitHub-like dark palette
        canvas: {
          DEFAULT: '#0d1117',
          subtle: '#161b22',
          inset: '#010409',
          overlay: '#161b22',
        },
        border: {
          DEFAULT: '#30363d',
          muted: '#21262d',
          subtle: '#21262d',
        },
        fg: {
          DEFAULT: '#e6edf3',
          muted: '#8b949e',
          subtle: '#6e7681',
          onEmphasis: '#ffffff',
        },
        accent: {
          fg: '#58a6ff',
          emphasis: '#1f6feb',
          muted: '#388bfd26',
          subtle: '#388bfd1a',
        },
        success: {
          fg: '#3fb950',
          emphasis: '#238636',
          muted: '#238636',
          subtle: '#1f6323',
        },
        danger: {
          fg: '#f85149',
          emphasis: '#da3633',
          muted: '#f8514933',
          subtle: '#490202',
        },
        warning: {
          fg: '#d29922',
          emphasis: '#9e6a03',
          muted: '#bb800926',
          subtle: '#3d2600',
        },
        done: {
          fg: '#a371f7',
          emphasis: '#8957e5',
          muted: '#a371f726',
          subtle: '#1e1148',
        },
        sponsors: {
          fg: '#db61a2',
          emphasis: '#bf4b8a',
          muted: '#db61a226',
          subtle: '#42062a',
        },
        btn: {
          bg: '#21262d',
          border: '#30363d',
          hover: '#30363d',
          selected: '#282e33',
          primary: {
            bg: '#238636',
            border: '#2ea043',
            hover: '#2ea043',
          },
          danger: {
            bg: '#da3633',
            border: '#f85149',
            hover: '#b91c1c',
          },
        },
      },
      fontFamily: {
        sans: ['"Inter"', '"SF Pro Display"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Fira Code"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      fontSize: {
        xs: ['11px', '16px'],
        sm: ['12px', '18px'],
        base: ['14px', '20px'],
        md: ['16px', '24px'],
        lg: ['18px', '28px'],
        xl: ['20px', '30px'],
        '2xl': ['24px', '32px'],
        '3xl': ['30px', '38px'],
      },
      borderRadius: {
        DEFAULT: '6px',
        sm: '4px',
        md: '6px',
        lg: '8px',
        xl: '12px',
        full: '9999px',
      },
      boxShadow: {
        sm: '0 0 0 1px rgba(31,35,40,0.15)',
        DEFAULT: '0 1px 3px rgba(31,35,40,0.12), 0 8px 24px rgba(66,74,83,0.12)',
        md: '0 3px 6px rgba(140,149,159,0.15)',
        lg: '0 8px 24px rgba(140,149,159,0.2)',
        overlay: '0 16px 32px rgba(1,4,9,0.85)',
        glow: '0 0 20px rgba(88,166,255,0.3)',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-down': 'slideDown 0.2s ease-out',
        'slide-up': 'slideUp 0.2s ease-out',
        'scale-in': 'scaleIn 0.15s ease-out',
        'pulse-slow': 'pulse 3s ease-in-out infinite',
        'spin-slow': 'spin 3s linear infinite',
      },
      keyframes: {
        fadeIn: { from: { opacity: '0' }, to: { opacity: '1' } },
        slideDown: { from: { opacity: '0', transform: 'translateY(-8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        slideUp: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        scaleIn: { from: { opacity: '0', transform: 'scale(0.95)' }, to: { opacity: '1', transform: 'scale(1)' } },
      },
    },
  },
  plugins: [],
};
