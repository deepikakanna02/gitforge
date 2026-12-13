import axios from 'axios';
import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@store/authStore';

const API_BASE_URL = '/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Request Interceptor ──────────────────────────────────────────────────────

api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = useAuthStore.getState().accessToken;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Session refresh ──────────────────────────────────────────────────────────

let refreshInFlight: Promise<string> | null = null;

/**
 * Exchange the httpOnly refresh cookie for a new access token. Concurrent callers share one
 * request: refresh tokens rotate, so two parallel refreshes would race. If another tab rotated
 * the cookie a moment earlier the server answers 401 "retry"; the browser already holds the
 * new cookie, so one retry succeeds.
 */
export const refreshSession = (): Promise<string> => {
  if (!refreshInFlight) {
    const attempt = () => api.post<{ data: { accessToken: string } }>('/auth/refresh');
    refreshInFlight = attempt()
      .catch(async (err: AxiosError<{ message?: string }>) => {
        if (err.response?.status === 401 && /retry/i.test(err.response.data?.message ?? '')) {
          await new Promise((r) => setTimeout(r, 250));
          return attempt();
        }
        throw err;
      })
      .then((res) => {
        const token = res.data.data.accessToken;
        useAuthStore.getState().setAccessToken(token);
        return token;
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
};

// ─── Response Interceptor ─────────────────────────────────────────────────────

api.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    // Never retry the refresh endpoint itself — prevents infinite loop
    const isRefreshRequest = originalRequest?.url?.includes('/auth/refresh');

    // Only signed-in sessions are refreshed; anonymous 401s ("sign in to do that") pass through.
    const hadSession = !!useAuthStore.getState().accessToken;
    if (error.response?.status === 401 && hadSession && originalRequest && !originalRequest._retry && !isRefreshRequest) {
      originalRequest._retry = true;
      try {
        const accessToken = await refreshSession();
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        // Only a rejected refresh token ends the session. A rate limit, a network
        // blip or a server error leaves the person signed in; this request just fails.
        const status = (refreshError as AxiosError).response?.status;
        if (status !== 401 && status !== 403) return Promise.reject(error);
        useAuthStore.getState().logout();
        const here = window.location.pathname + window.location.search;
        if (!here.startsWith('/login')) window.location.href = `/login?next=${encodeURIComponent(here)}`;
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

// ─── API Error Helper ─────────────────────────────────────────────────────────

export const getApiError = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (data?.message) return data.message;
    if (data?.errors?.[0]?.message) return data.errors[0].message;
    return error.message;
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred';
};

/**
 * Resolve avatar/upload URLs. Uploads are served by the API at /uploads/..., which the dev
 * server, nginx (Docker) and Vercel all forward, so a relative path works everywhere.
 * VITE_API_URL can point them at another origin if a deployment doesn't forward /uploads.
 */
export const getUploadUrl = (path: string | null | undefined): string => {
  if (!path) return '';
  // Already a full URL (http/https) or external avatar — return as-is
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  // Local upload path — prefix with backend origin
  if (path.startsWith('/uploads/')) {
    const backendUrl = import.meta.env.VITE_API_URL || '';
    return `${backendUrl}${path}`;
  }
  return path;
};

// ─── Auth API ─────────────────────────────────────────────────────────────────

export const authApi = {
  register: (data: { username: string; email: string; password: string; displayName?: string }) =>
    api.post('/auth/register', data),
  login: (data: { identifier: string; password: string; rememberMe?: boolean }) =>
    api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  demoLogin: () => api.post('/auth/demo'),
  getMe: () => api.get('/auth/me'),
  refresh: () => api.post('/auth/refresh'),
  verifyEmail: (token: string) => api.get('/auth/verify-email', { params: { token } }),
  resendVerification: () => api.post('/auth/resend-verification'),
  forgotPassword: (email: string) => api.post('/auth/forgot-password', { email }),
  resetPassword: (data: { token: string; password: string; confirmPassword: string }) =>
    api.post('/auth/reset-password', data),
  changePassword: (data: { currentPassword: string; newPassword: string; confirmPassword: string }) =>
    api.post('/auth/change-password', data),
};

// ─── Users API ────────────────────────────────────────────────────────────────

export const usersApi = {
  getProfile: (username: string) => api.get(`/users/${username}`),
  updateProfile: (data: Record<string, unknown>) => api.put('/users/me/profile', data),
  uploadAvatar: (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    return api.post('/users/me/avatar', form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  follow: (username: string) => api.post(`/users/${username}/follow`),
  getFollowers: (username: string, page = 1) => api.get(`/users/${username}/followers?page=${page}`),
  getFollowing: (username: string, page = 1) => api.get(`/users/${username}/following?page=${page}`),
  getStarredRepos: (username: string, page = 1) => api.get(`/users/${username}/starred?page=${page}`),
  getContributions: (username: string) => api.get(`/users/${username}/contributions`),
  getDashboard: () => api.get('/users/me/dashboard'),
  getActivity: (username: string, page = 1) => api.get(`/users/${username}/activity`, { params: { page } }),
  getFeed: (page = 1) => api.get('/users/me/feed', { params: { page } }),
  pinRepository: (repoId: string) => api.post('/users/me/pin', { repoId }),
  unpinRepository: (repoId: string) => api.delete(`/users/me/pin/${repoId}`),
  searchUsers: (q: string, page = 1) => api.get('/users/search', { params: { q, page } }),
  getTrendingDevelopers: () => api.get('/users/trending'),
  getOrganizations: (username: string) => api.get(`/users/${username}/organizations`),
};

// ─── Organizations API ────────────────────────────────────────────────────────

export const orgsApi = {
  mine: () => api.get('/orgs'),
  create: (data: { name: string; displayName?: string; description?: string }) => api.post('/orgs', data),
  get: (org: string) => api.get(`/orgs/${encodeURIComponent(org)}`),
  update: (org: string, data: Record<string, unknown>) => api.patch(`/orgs/${encodeURIComponent(org)}`, data),
  remove: (org: string) => api.delete(`/orgs/${encodeURIComponent(org)}`),
  members: (org: string) => api.get(`/orgs/${encodeURIComponent(org)}/members`),
  setMember: (org: string, username: string, role: 'owner' | 'member') =>
    api.put(`/orgs/${encodeURIComponent(org)}/members/${encodeURIComponent(username)}`, { role }),
  removeMember: (org: string, username: string) =>
    api.delete(`/orgs/${encodeURIComponent(org)}/members/${encodeURIComponent(username)}`),
  repositories: (org: string, page = 1) => api.get(`/orgs/${encodeURIComponent(org)}/repositories`, { params: { page } }),
};

// ─── Repositories API ─────────────────────────────────────────────────────────

export const reposApi = {
  create: (data: Record<string, unknown>) => api.post('/repositories', data),
  getByFullName: (owner: string, repo: string) => api.get(`/repositories/${owner}/${repo}`),
  getFiles: (owner: string, repo: string, branch = 'main', path = '') =>
    api.get(`/repositories/${owner}/${repo}/files`, { params: { branch, path } }),
  getFile: (owner: string, repo: string, branch: string, path: string) =>
    api.get(`/repositories/${owner}/${repo}/file`, { params: { branch, path } }),
  createOrUpdateFile: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.post(`/repositories/${owner}/${repo}/files`, data),
  deleteFile: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.delete(`/repositories/${owner}/${repo}/files`, { data }),
  getCommits: (owner: string, repo: string, branch = 'main', page = 1) =>
    api.get(`/repositories/${owner}/${repo}/commits`, { params: { branch, page } }),
  getCommit: (owner: string, repo: string, sha: string) =>
    api.get(`/repositories/${owner}/${repo}/commits/${encodeURIComponent(sha)}`),
  compare: (owner: string, repo: string, base: string, head: string) =>
    api.get(`/repositories/${owner}/${repo}/compare`, { params: { base, head } }),
  star: (owner: string, repo: string) => api.post(`/repositories/${owner}/${repo}/star`),
  watch: (owner: string, repo: string) => api.post(`/repositories/${owner}/${repo}/watch`),
  fork: (owner: string, repo: string) => api.post(`/repositories/${owner}/${repo}/fork`),
  getUserRepos: (username: string, page = 1) =>
    api.get(`/repositories/user/${username}?page=${page}`),
  getTrending: (period = 'weekly', language?: string) =>
    api.get('/repositories/trending', { params: { period, language } }),
  search: (q: string, filters: Record<string, string>, page = 1) => {
    const params = new URLSearchParams({ q, page: String(page), ...filters });
    return api.get(`/repositories/search?${params.toString()}`);
  },
  listBranches: (owner: string, repo: string) => api.get(`/repositories/${owner}/${repo}/branches`),
  getActivity: (owner: string, repo: string, page = 1) =>
    api.get(`/repositories/${owner}/${repo}/activity`, { params: { page } }),
  createBranch: (owner: string, repo: string, data: { branchName: string; fromBranch?: string }) =>
    api.post(`/repositories/${owner}/${repo}/branches`, data),
  deleteBranch: (owner: string, repo: string, branch: string) =>
    api.delete(`/repositories/${owner}/${repo}/branches/${encodeURIComponent(branch)}`),
  updateSettings: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.patch(`/repositories/${owner}/${repo}/settings`, data),
  delete: (owner: string, repo: string) => api.delete(`/repositories/${owner}/${repo}`),
  transfer: (owner: string, repo: string, newOwner: string) =>
    api.post(`/repositories/${owner}/${repo}/transfer`, { newOwner }),
  listCollaborators: (owner: string, repo: string) => api.get(`/repositories/${owner}/${repo}/collaborators`),
  setCollaborator: (owner: string, repo: string, data: { username: string; permission: string }) =>
    api.put(`/repositories/${owner}/${repo}/collaborators`, data),
  removeCollaborator: (owner: string, repo: string, username: string) =>
    api.delete(`/repositories/${owner}/${repo}/collaborators/${encodeURIComponent(username)}`),

  // Tags and releases. Tag names may contain "/", so they are encoded as one path segment.
  listTags: (owner: string, repo: string) => api.get(`/repositories/${owner}/${repo}/tags`),
  createTag: (owner: string, repo: string, data: { name: string; branch?: string; message?: string }) =>
    api.post(`/repositories/${owner}/${repo}/tags`, data),
  deleteTag: (owner: string, repo: string, tag: string) =>
    api.delete(`/repositories/${owner}/${repo}/tags/${encodeURIComponent(tag)}`),
  listReleases: (owner: string, repo: string, page = 1) =>
    api.get(`/repositories/${owner}/${repo}/releases`, { params: { page } }),
  getRelease: (owner: string, repo: string, tag: string) =>
    api.get(`/repositories/${owner}/${repo}/releases/${encodeURIComponent(tag)}`),
  createRelease: (owner: string, repo: string, data: ReleaseDraft & { tagName: string; target?: string }) =>
    api.post(`/repositories/${owner}/${repo}/releases`, data),
  updateRelease: (owner: string, repo: string, tag: string, data: Partial<ReleaseDraft>) =>
    api.patch(`/repositories/${owner}/${repo}/releases/${encodeURIComponent(tag)}`, data),
  deleteRelease: (owner: string, repo: string, tag: string) =>
    api.delete(`/repositories/${owner}/${repo}/releases/${encodeURIComponent(tag)}`),
  /** The files of a branch or tag as a zip. Fetched with the session's token, so private repositories work. */
  downloadArchive: (owner: string, repo: string, ref: string) =>
    api.get<Blob>(`/repositories/${owner}/${repo}/archive`, { params: { ref }, responseType: 'blob' }),

  // Webhooks (admin only)
  listHooks: (owner: string, repo: string) => api.get(`/repositories/${owner}/${repo}/hooks`),
  createHook: (owner: string, repo: string, data: { url: string; events: string[]; active?: boolean; secret?: string }) =>
    api.post(`/repositories/${owner}/${repo}/hooks`, data),
  updateHook: (owner: string, repo: string, id: string, data: { url?: string; events?: string[]; active?: boolean; secret?: string }) =>
    api.patch(`/repositories/${owner}/${repo}/hooks/${id}`, data),
  deleteHook: (owner: string, repo: string, id: string) => api.delete(`/repositories/${owner}/${repo}/hooks/${id}`),
  listHookDeliveries: (owner: string, repo: string, id: string) => api.get(`/repositories/${owner}/${repo}/hooks/${id}/deliveries`),
  pingHook: (owner: string, repo: string, id: string) => api.post(`/repositories/${owner}/${repo}/hooks/${id}/pings`),
  redeliverHook: (owner: string, repo: string, id: string, deliveryId: string) =>
    api.post(`/repositories/${owner}/${repo}/hooks/${id}/deliveries/${deliveryId}/attempts`),
};

export interface ReleaseDraft {
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
}

// ─── Issues API ───────────────────────────────────────────────────────────────

export const issuesApi = {
  list: (owner: string, repo: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return api.get(`/repositories/${owner}/${repo}/issues?${qs}`);
  },
  get: (owner: string, repo: string, number: number) =>
    api.get(`/repositories/${owner}/${repo}/issues/${number}`),
  create: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.post(`/repositories/${owner}/${repo}/issues`, data),
  update: (owner: string, repo: string, number: number, data: Record<string, unknown>) =>
    api.patch(`/repositories/${owner}/${repo}/issues/${number}`, data),
  toggleState: (owner: string, repo: string, number: number, reason?: string) =>
    api.post(`/repositories/${owner}/${repo}/issues/${number}/state`, { reason }),
  setState: (owner: string, repo: string, number: number, state: 'open' | 'closed', reason?: string) =>
    api.post(`/repositories/${owner}/${repo}/issues/${number}/state`, { state, reason }),
  addComment: (owner: string, repo: string, number: number, body: string) =>
    api.post(`/repositories/${owner}/${repo}/issues/${number}/comments`, { body }),
  listLabels: (owner: string, repo: string) => api.get(`/repositories/${owner}/${repo}/issues/labels`),
  createLabel: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.post(`/repositories/${owner}/${repo}/issues/labels`, data),
  updateLabel: (owner: string, repo: string, id: string, data: Record<string, unknown>) =>
    api.patch(`/repositories/${owner}/${repo}/issues/labels/${id}`, data),
  deleteLabel: (owner: string, repo: string, id: string) =>
    api.delete(`/repositories/${owner}/${repo}/issues/labels/${id}`),
  listMilestones: (owner: string, repo: string, state: 'open' | 'closed' | 'all' = 'all') =>
    api.get(`/repositories/${owner}/${repo}/issues/milestones`, { params: { state } }),
  createMilestone: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.post(`/repositories/${owner}/${repo}/issues/milestones`, data),
  updateMilestone: (owner: string, repo: string, number: number, data: Record<string, unknown>) =>
    api.patch(`/repositories/${owner}/${repo}/issues/milestones/${number}`, data),
  deleteMilestone: (owner: string, repo: string, number: number) =>
    api.delete(`/repositories/${owner}/${repo}/issues/milestones/${number}`),
};

// ─── Pull Requests API ────────────────────────────────────────────────────────

export const pullsApi = {
  list: (owner: string, repo: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return api.get(`/repositories/${owner}/${repo}/pulls?${qs}`);
  },
  get: (owner: string, repo: string, number: number) =>
    api.get(`/repositories/${owner}/${repo}/pulls/${number}`),
  files: (owner: string, repo: string, number: number) =>
    api.get(`/repositories/${owner}/${repo}/pulls/${number}/files`),
  create: (owner: string, repo: string, data: Record<string, unknown>) =>
    api.post(`/repositories/${owner}/${repo}/pulls`, data),
  merge: (owner: string, repo: string, number: number, mergeMethod = 'merge') =>
    api.post(`/repositories/${owner}/${repo}/pulls/${number}/merge`, { mergeMethod }),
  toggleState: (owner: string, repo: string, number: number) =>
    api.post(`/repositories/${owner}/${repo}/pulls/${number}/state`),
  setState: (owner: string, repo: string, number: number, state: 'open' | 'closed') =>
    api.post(`/repositories/${owner}/${repo}/pulls/${number}/state`, { state }),
  review: (owner: string, repo: string, number: number, data: { state: string; body?: string }) =>
    api.post(`/repositories/${owner}/${repo}/pulls/${number}/reviews`, data),
  addComment: (owner: string, repo: string, number: number, data: Record<string, unknown>) =>
    api.post(`/repositories/${owner}/${repo}/pulls/${number}/comments`, data),
};

// ─── Notifications API ────────────────────────────────────────────────────────

export const notificationsApi = {
  list: (params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(params).toString();
    return api.get(`/notifications?${qs}`);
  },
  getUnreadCount: () => api.get('/notifications/unread-count'),
  markRead: (id: string) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
  delete: (id: string) => api.delete(`/notifications/${id}`),
};

// ─── Search API ───────────────────────────────────────────────────────────────

export const searchApi = {
  search: (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString();
    return api.get(`/search?${qs}`);
  },
  autocomplete: (q: string) => api.get(`/search/autocomplete?q=${encodeURIComponent(q)}`),
};

// ─── Admin API ────────────────────────────────────────────────────────────────

export const adminApi = {
  getDashboard: () => api.get('/admin/dashboard'),
  getAnalytics: () => api.get('/admin/analytics'),
  listUsers: (params: Record<string, string> = {}) => api.get(`/admin/users?${new URLSearchParams(params)}`),
  banUser: (id: string, reason: string) => api.patch(`/admin/users/${id}/ban`, { reason }),
  unbanUser: (id: string) => api.patch(`/admin/users/${id}/unban`),
  updateRole: (id: string, role: string) => api.patch(`/admin/users/${id}/role`, { role }),
  deleteUser: (id: string) => api.delete(`/admin/users/${id}`),
  listRepositories: (params: Record<string, string> = {}) => api.get(`/admin/repositories?${new URLSearchParams(params)}`),
  deleteRepository: (id: string) => api.delete(`/admin/repositories/${id}`),
};
