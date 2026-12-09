import { create } from 'zustand';

export type ThemePreference = 'system' | 'light' | 'dark';
const KEY = 'gitforge-theme';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

const read = (): ThemePreference => {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
};

const apply = (pref: ThemePreference) => {
  const dark = pref === 'dark' || (pref === 'system' && media().matches);
  document.documentElement.classList.toggle('dark', dark);
};

interface ThemeState {
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

export const useThemeStore = create<ThemeState>((set) => ({
  preference: read(),
  setPreference: (preference) => {
    try {
      if (preference === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, preference);
    } catch {
      /* storage unavailable: still apply for this page */
    }
    apply(preference);
    set({ preference });
  },
}));

// Follow the OS setting live while the preference is "system".
media().addEventListener('change', () => {
  if (useThemeStore.getState().preference === 'system') apply('system');
});
