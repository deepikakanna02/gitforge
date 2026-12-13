import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderScreen } from '@/test/render';
import { useAuthStore } from '@store/authStore';
import type { User } from '@/types';
import DemoBanner from '../DemoBanner';
import VerifyEmailBanner from '../VerifyEmailBanner';

const { apiGet, logout, getMe, resendVerification } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  logout: vi.fn(),
  getMe: vi.fn(),
  resendVerification: vi.fn(),
}));
vi.mock('@services/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('@services/api')>();
  return { ...real, api: { get: apiGet }, authApi: { ...real.authApi, logout, getMe, resendVerification } };
});

const signIn = (user: Partial<User>) =>
  useAuthStore.getState().setAuth({ _id: 'u1', username: 'mira', email: 'mira@example.test', isEmailVerified: true, ...user } as User, 'token');
const verificationRequired = (required: boolean) =>
  apiGet.mockResolvedValue({ data: { data: { emailVerificationRequired: required, demoAvailable: false } } });

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().logout();
  getMe.mockResolvedValue({ data: { data: { user: { isEmailVerified: false } } } });
});

describe('DemoBanner', () => {
  it('shows nothing for ordinary accounts', () => {
    signIn({});
    renderScreen(<DemoBanner />, { route: '/x' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('tells demo visitors the account is shared, and lets them make their own', async () => {
    signIn({ username: 'demo', isDemo: true });
    logout.mockResolvedValue({});
    renderScreen(<DemoBanner />, { route: '/x' });
    expect(screen.getByRole('status')).toHaveTextContent("You're in the shared demo");

    await userEvent.click(screen.getByRole('button', { name: 'Create your own account' }));
    expect(logout).toHaveBeenCalled();
    expect(await screen.findByTestId('location')).toHaveTextContent('/signup');
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('still signs out locally when the server call fails', async () => {
    signIn({ username: 'demo', isDemo: true });
    logout.mockRejectedValue(new Error('offline'));
    renderScreen(<DemoBanner />, { route: '/x' });
    await userEvent.click(screen.getByRole('button', { name: 'Create your own account' }));
    expect(await screen.findByTestId('location')).toHaveTextContent('/signup');
    expect(useAuthStore.getState().user).toBeNull();
  });
});

describe('VerifyEmailBanner', () => {
  it('stays hidden when the site does not require verification', async () => {
    signIn({ isEmailVerified: false });
    verificationRequired(false);
    renderScreen(<VerifyEmailBanner />, { route: '/x' });
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith('/config'));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('stays hidden for verified accounts', async () => {
    signIn({ isEmailVerified: true });
    verificationRequired(true);
    renderScreen(<VerifyEmailBanner />, { route: '/x' });
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('asks unverified accounts to confirm, and resends the link', async () => {
    signIn({ isEmailVerified: false });
    verificationRequired(true);
    resendVerification.mockResolvedValue({});
    renderScreen(<VerifyEmailBanner />, { route: '/x' });
    expect(await screen.findByRole('status')).toHaveTextContent('mira@example.test');

    await userEvent.click(screen.getByRole('button', { name: 'Resend email' }));
    expect(resendVerification).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/New link sent to/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send again' })).toBeInTheDocument();
  });

  it("shows why when the email couldn't be sent", async () => {
    signIn({ isEmailVerified: false });
    verificationRequired(true);
    resendVerification.mockRejectedValue(
      Object.assign(new Error('x'), { isAxiosError: true, response: { status: 502, data: { message: "We couldn't send the email right now." } } })
    );
    renderScreen(<VerifyEmailBanner />, { route: '/x' });
    await userEvent.click(await screen.findByRole('button', { name: 'Resend email' }));
    expect(await screen.findByText("We couldn't send the email right now.")).toBeInTheDocument();
  });

  it('disappears once the email is confirmed in another tab', async () => {
    signIn({ isEmailVerified: false });
    verificationRequired(true);
    getMe.mockResolvedValue({ data: { data: { user: { isEmailVerified: true } } } });
    renderScreen(<VerifyEmailBanner />, { route: '/x' });
    await waitFor(() => expect(useAuthStore.getState().user?.isEmailVerified).toBe(true));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
