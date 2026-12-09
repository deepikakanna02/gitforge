import { create } from 'zustand';
import { User } from '@/types';

/**
 * Session state lives in memory only. The access token is never written to localStorage,
 * where any injected script could read it; after a reload the session is restored from the
 * httpOnly refresh cookie (see `bootstrapSession` in App.tsx).
 *
 * `status` lets routes wait for that restore instead of bouncing signed-in users to /login.
 */
type SessionStatus = 'restoring' | 'authenticated' | 'anonymous';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  status: SessionStatus;
  /** @deprecated kept for existing callers; prefer `status`. */
  isLoading: boolean;
}

interface AuthActions {
  setUser: (user: User) => void;
  setAccessToken: (token: string) => void;
  setAuth: (user: User, token: string) => void;
  logout: () => void;
  setLoading: (loading: boolean) => void;
  setAnonymous: () => void;
  updateUser: (updates: Partial<User>) => void;
}

// Older builds persisted the token here; remove it so it does not linger on disk.
try {
  localStorage.removeItem('gitforge-auth');
} catch {
  /* storage unavailable (private mode): nothing to clean */
}

export const useAuthStore = create<AuthState & AuthActions>()((set) => ({
  user: null,
  accessToken: null,
  isAuthenticated: false,
  status: 'restoring',
  isLoading: true,

  setUser: (user) => set({ user, isAuthenticated: true, status: 'authenticated', isLoading: false }),

  setAccessToken: (accessToken) => set({ accessToken }),

  setAuth: (user, accessToken) =>
    set({ user, accessToken, isAuthenticated: true, status: 'authenticated', isLoading: false }),

  logout: () => set({ user: null, accessToken: null, isAuthenticated: false, status: 'anonymous', isLoading: false }),

  setAnonymous: () => set({ user: null, accessToken: null, isAuthenticated: false, status: 'anonymous', isLoading: false }),

  setLoading: (isLoading) => set({ isLoading }),

  updateUser: (updates) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...updates } : null,
    })),
}));
