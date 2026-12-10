import React, { useEffect, useRef, Suspense, lazy } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SocketProvider } from '@contexts/SocketContext';
import { useAuthStore } from '@store/authStore';
import { authApi, refreshSession } from '@services/api';
import MainLayout from '@layouts/MainLayout';
import AuthLayout from '@layouts/AuthLayout';
import LoadingSpinner from '@components/ui/LoadingSpinner';
import RepoLayout from './layouts/RepoLayout';

// Lazy-loaded pages for code splitting
const LoginPage = lazy(() => import('@pages/auth/LoginPage'));
const SignupPage = lazy(() => import('@pages/auth/SignupPage'));
const ForgotPasswordPage = lazy(() => import('@pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@pages/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('@pages/auth/VerifyEmailPage'));

const DashboardPage = lazy(() => import('@pages/dashboard/DashboardPage'));
const ProfilePage = lazy(() => import('@pages/profile/ProfilePage'));
const EditProfilePage = lazy(() => import('@pages/profile/EditProfilePage'));

const CreateRepoPage = lazy(() => import('@pages/repository/CreateRepoPage'));
const RepoPage = lazy(() => import('@pages/repository/RepoPage'));
const AddFilePage = lazy(() => import('@pages/repository/AddFilePage'));
const FileViewPage = lazy(() => import('@pages/repository/FileViewPage'));
const HomePage = lazy(() => import('@pages/home/HomePage'));
const RepoSettingsPage = lazy(() => import('@pages/repository/RepoSettingsPage'));
const IssuesPage = lazy(() => import('@pages/repository/IssuesPage'));
const IssuePage = lazy(() => import('@pages/repository/IssuePage'));
const NewIssuePage = lazy(() => import('@pages/repository/NewIssuePage'));
const PullRequestsPage = lazy(() => import('@pages/repository/PullRequestsPage'));
const PullRequestPage = lazy(() => import('@pages/repository/PullRequestPage'));
const NewPullRequestPage = lazy(() => import('@pages/repository/NewPullRequestPage'));
const CommitsPage = lazy(() => import('@pages/repository/CommitsPage'));
const CommitPage = lazy(() => import('@pages/repository/CommitPage'));
const BranchesPage = lazy(() => import('@pages/repository/BranchesPage'));
const LabelsPage = lazy(() => import('@pages/repository/LabelsPage'));
const MilestonesPage = lazy(() => import('@pages/repository/MilestonesPage'));
const ReleasesPage = lazy(() => import('@pages/repository/ReleasesPage'));
const ReleasePage = lazy(() => import('@pages/repository/ReleasesPage').then((m) => ({ default: m.ReleasePage })));
const ReleaseFormPage = lazy(() => import('@pages/repository/ReleasesPage').then((m) => ({ default: m.ReleaseFormPage })));
const TagsPage = lazy(() => import('@pages/repository/ReleasesPage').then((m) => ({ default: m.TagsPage })));
const RepoActivityPage = lazy(() => import('@pages/repository/RepoActivityPage'));

const ExplorePage = lazy(() => import('@pages/explore/ExplorePage'));
const SearchPage = lazy(() => import('@pages/search/SearchPage'));
const NotificationsPage = lazy(() => import('@pages/notifications/NotificationsPage'));

const AdminDashboard = lazy(() => import('@pages/admin/AdminDashboard'));

const NotFoundPage = lazy(() => import('@pages/NotFoundPage'));
const NewOrgPage = lazy(() => import('@pages/org/OrgPage').then((m) => ({ default: m.NewOrgPage })));

// ─── Protected Route ──────────────────────────────────────────────────────────

const loginRedirect = () => {
  const here = window.location.pathname + window.location.search;
  return here === '/' ? '/login' : `/login?next=${encodeURIComponent(here)}`;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { status } = useAuthStore();
  // Wait for the session restore instead of bouncing signed-in users to /login on reload.
  if (status === 'restoring') return <LoadingSpinner fullScreen />;
  if (status !== 'authenticated') return <Navigate to={loginRedirect()} replace />;
  return <>{children}</>;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { status, user } = useAuthStore();
  if (status === 'restoring') return <LoadingSpinner fullScreen />;
  if (status !== 'authenticated') return <Navigate to={loginRedirect()} replace />;
  if (user?.role !== 'admin') return <Navigate to="/" replace />;
  return <>{children}</>;
};

const HomeRoute: React.FC = () => {
  const { status } = useAuthStore();
  if (status === 'restoring') return <LoadingSpinner fullScreen />;
  return status === 'authenticated' ? <DashboardPage /> : <HomePage />;
};

/**
 * Restore the session from the httpOnly refresh cookie. Runs once per page load; the
 * module-level promise keeps React StrictMode's double effect from refreshing twice.
 */
let bootstrap: Promise<void> | null = null;
const bootstrapSession = () => {
  if (!bootstrap) {
    const { setAuth, setAnonymous } = useAuthStore.getState();
    // A 401/403 means there is no session. Anything else (rate limit, network, 5xx)
    // is transient: try twice more before giving up for this page load.
    const restore = async (attemptsLeft: number): Promise<void> => {
      try {
        const token = await refreshSession();
        const res = await authApi.getMe();
        setAuth(res.data.data.user, token);
      } catch (err) {
        const status = (err as { response?: { status?: number } }).response?.status;
        if (attemptsLeft > 0 && status !== 401 && status !== 403) {
          await new Promise((r) => setTimeout(r, 1500));
          return restore(attemptsLeft - 1);
        }
        setAnonymous();
      }
    };
    bootstrap = restore(2);
  }
  return bootstrap;
};

// ─── App ──────────────────────────────────────────────────────────────────────

const App: React.FC = () => {
  useEffect(() => {
    bootstrapSession();
  }, []);

  // Data fetched while the session was being restored (or by another account) was
  // fetched anonymously: stars, permissions and private repos would be wrong. Refetch.
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.user?._id ?? null);
  const lastUser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (lastUser.current !== undefined && lastUser.current !== userId) queryClient.invalidateQueries();
    lastUser.current = userId;
  }, [userId, queryClient]);

  return (
    <BrowserRouter>
      <SocketProvider>
        <Suspense fallback={<LoadingSpinner fullScreen />}>
          <Routes>
            {/* Auth routes */}
            <Route element={<AuthLayout />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/verify-email" element={<VerifyEmailPage />} />
            </Route>

            {/* App routes */}
            <Route element={<MainLayout />}>
              {/* Dashboard */}
              {/* Signed in: dashboard. Signed out: the public home page. */}
              <Route path="/" element={<HomeRoute />} />

              {/* Repository creation */}
              <Route
                path="/new"
                element={
                  <ProtectedRoute>
                    <CreateRepoPage />
                  </ProtectedRoute>
                }
              />

              <Route path="/organizations/new" element={<ProtectedRoute><NewOrgPage /></ProtectedRoute>} />

              {/* Explore & Search */}
              <Route path="/explore" element={<ExplorePage />} />
              <Route path="/search" element={<SearchPage />} />

              {/* Notifications */}
              <Route
                path="/notifications"
                element={
                  <ProtectedRoute>
                    <NotificationsPage />
                  </ProtectedRoute>
                }
              />

              {/* Profile */}
              <Route path="/settings/profile" element={<ProtectedRoute><EditProfilePage /></ProtectedRoute>} />

              {/* Admin */}
              <Route path="/admin/*" element={<AdminRoute><AdminDashboard /></AdminRoute>} />

              {/* User Profile */}
              <Route path="/:username" element={<ProfilePage />} />

              {/* Repository pages */}
              {/* Every repository page shares one header and tab rail (RepoLayout). */}
              <Route path="/:owner/:repo" element={<RepoLayout />}>
                <Route index element={<RepoPage />} />
                {/* tree/<branch>/<path> and blob/<branch>/<path>: branch names may contain "/",
                    so pages split the splat against the repository's branch list. */}
                <Route path="tree/*" element={<RepoPage />} />
                <Route path="blob/*" element={<FileViewPage />} />
                {/* Add or edit a file: new/<branch>[?path=<file to edit>|?dir=<folder>] */}
                <Route path="new/*" element={<ProtectedRoute><AddFilePage /></ProtectedRoute>} />
                <Route path="commits/*" element={<CommitsPage />} />
                <Route path="commit/:sha" element={<CommitPage />} />
                <Route path="branches" element={<BranchesPage />} />
                <Route path="activity" element={<RepoActivityPage />} />
                <Route path="labels" element={<LabelsPage />} />
                <Route path="milestones" element={<MilestonesPage />} />
                {/* Tag names may contain "/", so the release routes take a splat. */}
                <Route path="releases" element={<ReleasesPage />} />
                <Route path="releases/new" element={<ProtectedRoute><ReleaseFormPage /></ProtectedRoute>} />
                <Route path="releases/edit/*" element={<ProtectedRoute><ReleaseFormPage /></ProtectedRoute>} />
                <Route path="releases/tag/*" element={<ReleasePage />} />
                <Route path="tags" element={<TagsPage />} />
                <Route path="settings" element={<ProtectedRoute><RepoSettingsPage /></ProtectedRoute>} />
                <Route path="issues" element={<IssuesPage />} />
                <Route path="issues/new" element={<ProtectedRoute><NewIssuePage /></ProtectedRoute>} />
                <Route path="issues/:number" element={<IssuePage />} />
                <Route path="pull" element={<PullRequestsPage />} />
                <Route path="compare" element={<ProtectedRoute><NewPullRequestPage /></ProtectedRoute>} />
                <Route path="pull/:number" element={<PullRequestPage />} />
              </Route>

              {/* 404 */}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </Suspense>
      </SocketProvider>
    </BrowserRouter>
  );
};

export default App;
