import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderScreen } from '@/test/render';
import { useAuthStore } from '@store/authStore';
import LoginPage from '../LoginPage';

const { apiGet, login, demoLogin } = vi.hoisted(() => ({ apiGet: vi.fn(), login: vi.fn(), demoLogin: vi.fn() }));
vi.mock('@services/api', async (importOriginal) => {
  const real = await importOriginal<typeof import('@services/api')>();
  return { ...real, api: { get: apiGet }, authApi: { ...real.authApi, login, demoLogin } };
});

const config = (demoAvailable: boolean) => apiGet.mockResolvedValue({ data: { data: { emailVerificationRequired: false, demoAvailable } } });
const signedIn = (username: string) => ({ data: { data: { user: { _id: '1', username }, accessToken: 'token' } } });
const axiosError = (status: number, message: string) => Object.assign(new Error(message), { isAxiosError: true, response: { status, data: { message } } });

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().logout();
  window.history.replaceState({}, '', '/login');
});

describe('LoginPage', () => {
  it('asks for both fields before calling the server', async () => {
    config(false);
    renderScreen(<LoginPage />, { route: '/login' });
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your username or email')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('signs in and goes to the dashboard', async () => {
    config(false);
    login.mockResolvedValue(signedIn('mira'));
    renderScreen(<LoginPage />, { route: '/login' });
    await userEvent.type(screen.getByLabelText('Username or email'), 'mira');
    await userEvent.type(screen.getByLabelText('Password'), 'secret-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(login).toHaveBeenCalledWith({ identifier: 'mira', password: 'secret-pass', rememberMe: false });
    expect(await screen.findByTestId('location')).toHaveTextContent('/');
    expect(useAuthStore.getState()).toMatchObject({ isAuthenticated: true, accessToken: 'token', user: { username: 'mira' } });
  });

  it("shows the server's message when sign-in fails, and stays put", async () => {
    config(false);
    login.mockRejectedValue(axiosError(401, 'Invalid credentials'));
    renderScreen(<LoginPage />, { route: '/login' });
    await userEvent.type(screen.getByLabelText('Username or email'), 'mira');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument();
    expect(screen.queryByTestId('location')).not.toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('only offers the demo when the site has one', async () => {
    config(false);
    renderScreen(<LoginPage />, { route: '/login' });
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith('/config'));
    expect(screen.queryByRole('button', { name: 'Try the demo' })).not.toBeInTheDocument();
  });

  it('signs in to the demo with one click', async () => {
    config(true);
    demoLogin.mockResolvedValue(signedIn('demo'));
    renderScreen(<LoginPage />, { route: '/login' });
    await userEvent.click(await screen.findByRole('button', { name: 'Try the demo' }));

    expect(demoLogin).toHaveBeenCalledTimes(1);
    expect(await screen.findByTestId('location')).toHaveTextContent('/');
    expect(useAuthStore.getState().user?.username).toBe('demo');
  });

  it('goes straight into the demo from the home page link (?demo=1), once', async () => {
    config(true);
    demoLogin.mockResolvedValue(signedIn('demo'));
    window.history.replaceState({}, '', '/login?demo=1');
    renderScreen(<LoginPage />, { route: '/login?demo=1' });

    expect(await screen.findByTestId('location')).toHaveTextContent('/');
    expect(demoLogin).toHaveBeenCalledTimes(1);
  });

  it('returns to a same-site page after signing in, but never to another site', async () => {
    config(false);
    login.mockResolvedValue(signedIn('mira'));
    window.history.replaceState({}, '', '/login?next=//evil.example/steal');
    renderScreen(<LoginPage />, { route: '/login' });
    await userEvent.type(screen.getByLabelText('Username or email'), 'mira');
    await userEvent.type(screen.getByLabelText('Password'), 'secret-pass');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByTestId('location')).toHaveTextContent(/^\/$/);
  });
});
