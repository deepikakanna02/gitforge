import React, { useEffect, Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { SocketProvider } from '@contexts/SocketContext';
import { useAuthStore } from '@store/authStore';
import { authApi, refreshSession } from '@services/api';
import MainLayout from '@layouts/MainLayout';
import AuthLayout from '@layouts/AuthLayout';
import LoadingSpinner from '@components/ui/LoadingSpinner';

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
const RepoSettingsPage = lazy(() => import('@pages/repository/RepoSettingsPage'));
const IssuesPage = lazy(() => import('@pages/repository/IssuesPage'));
const IssuePage = lazy(() => import('@pages/repository/IssuePage'));
const NewIssuePage = lazy(() => import('@pages/repository/NewIssuePage'));
const PullRequestsPage = lazy(() => import('@pages/repository/PullRequestsPage'));
const PullRequestPage = lazy(() => import('@pages/repository/PullRequestPage'));
const NewPullRequestPage = lazy(() => import('@pages/repository/NewPullRequestPage'));

const ExplorePage = lazy(() => import('@pages/explore/ExplorePage'));
const SearchPage = lazy(() => import('@pages/search/SearchPage'));
const NotificationsPage = lazy(() => import('@pages/notifications/NotificationsPage'));

const AdminDashboard = lazy(() => import('@pages/admin/AdminDashboard'));

const NotFoundPage = lazy(() => import('@pages/NotFoundPage'));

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

/**
 * Restore the session from the httpOnly refresh cookie. Runs once per page load; the
 * module-level promise keeps React StrictMode's double effect from refreshing twice.
 */
let bootstrap: Promise<void> | null = null;
const bootstrapSession = () => {
  if (!bootstrap) {
    const { setAuth, setAnonymous } = useAuthStore.getState();
    bootstrap = refreshSession()
      .then(async (token) => {
        const res = await authApi.getMe();
        setAuth(res.data.data.user, token);
      })
      .catch(() => setAnonymous());
  }
  return bootstrap;
};

// ─── App ──────────────────────────────────────────────────────────────────────

const App: React.FC = () => {
  useEffect(() => {
    bootstrapSession();
  }, []);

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
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />

              {/* Repository creation */}
              <Route
                path="/new"
                element={
                  <ProtectedRoute>
                    <CreateRepoPage />
                  </ProtectedRoute>
                }
              />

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
              <Route path="/:owner/:repo" element={<RepoPage />} />
              {/* tree/<branch>/<path> and blob/<branch>/<path>: branch names may contain "/",
                  so pages split the splat against the repository's branch list. */}
              <Route path="/:owner/:repo/tree/*" element={<RepoPage />} />
              <Route path="/:owner/:repo/blob/*" element={<FileViewPage />} />
              {/* Add or edit a file: /:owner/:repo/new/<branch>[?path=<file to edit>|?dir=<folder>] */}
              <Route path="/:owner/:repo/new/*" element={<ProtectedRoute><AddFilePage /></ProtectedRoute>} />
              <Route path="/:owner/:repo/settings" element={<ProtectedRoute><RepoSettingsPage /></ProtectedRoute>} />
              <Route path="/:owner/:repo/issues" element={<IssuesPage />} />
              <Route path="/:owner/:repo/issues/new" element={<ProtectedRoute><NewIssuePage /></ProtectedRoute>} />
              <Route path="/:owner/:repo/issues/:number" element={<IssuePage />} />
              <Route path="/:owner/:repo/pull" element={<PullRequestsPage />} />
              <Route path="/:owner/:repo/compare" element={<ProtectedRoute><NewPullRequestPage /></ProtectedRoute>} />
              <Route path="/:owner/:repo/pull/:number" element={<PullRequestPage />} />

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
