import { Request, Response } from 'express';
import { AuthService } from '@services/auth.service';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';
import { env } from '@config/env';

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const AuthController = {
  register: asyncHandler(async (req: Request, res: Response) => {
    const { username, email, password, displayName } = req.body;
    const { user, tokens } = await AuthService.register({ username, email, password, displayName });

    res.cookie('refreshToken', tokens.refreshToken, REFRESH_COOKIE_OPTIONS);

    res.status(201).json(
      ApiResponse.created('Account created successfully. Please verify your email.', {
        user,
        accessToken: tokens.accessToken,
      }).toJSON()
    );
  }),

  /** One-click sign-in as the demo account. A session cookie: it ends with the browser. */
  demoLogin: asyncHandler(async (_req: Request, res: Response) => {
    const { user, tokens } = await AuthService.demoLogin();
    res.cookie('refreshToken', tokens.refreshToken, { ...REFRESH_COOKIE_OPTIONS, maxAge: undefined });
    res.json(ApiResponse.ok('Signed in to the demo', { user, accessToken: tokens.accessToken }).toJSON());
  }),

  login: asyncHandler(async (req: Request, res: Response) => {
    const { identifier, password, rememberMe } = req.body;
    const { user, tokens } = await AuthService.login(identifier, password);

    const cookieOptions = rememberMe
      ? REFRESH_COOKIE_OPTIONS
      : { ...REFRESH_COOKIE_OPTIONS, maxAge: undefined };

    res.cookie('refreshToken', tokens.refreshToken, cookieOptions);

    res.json(
      ApiResponse.ok('Login successful', {
        user,
        accessToken: tokens.accessToken,
      }).toJSON()
    );
  }),

  logout: asyncHandler(async (req: AuthRequest, res: Response) => {
    const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
    if (refreshToken && req.user) {
      await AuthService.logout(req.user._id.toString(), refreshToken);
    }
    res.clearCookie('refreshToken');
    res.json(ApiResponse.ok('Logged out successfully', null).toJSON());
  }),

  refreshToken: asyncHandler(async (req: Request, res: Response) => {
    const token = req.cookies?.refreshToken || req.body?.refreshToken;
    if (!token) {
      res.status(401).json({ success: false, message: 'No refresh token' });
      return;
    }
    const tokens = await AuthService.refreshTokens(token);
    res.cookie('refreshToken', tokens.refreshToken, REFRESH_COOKIE_OPTIONS);
    res.json(ApiResponse.ok('Tokens refreshed', { accessToken: tokens.accessToken }).toJSON());
  }),

  verifyEmail: asyncHandler(async (req: Request, res: Response) => {
    const { token } = req.query as { token: string };
    const user = await AuthService.verifyEmail(token);
    res.json(ApiResponse.ok('Email verified successfully', { user }).toJSON());
  }),

  resendVerification: asyncHandler(async (req: AuthRequest, res: Response) => {
    await AuthService.resendVerificationEmail(req.user!._id.toString());
    res.json(ApiResponse.ok('Verification email sent', null).toJSON());
  }),

  forgotPassword: asyncHandler(async (req: Request, res: Response) => {
    await AuthService.forgotPassword(req.body.email);
    res.json(ApiResponse.ok('If an account exists with that email, a reset link has been sent.', null).toJSON());
  }),

  resetPassword: asyncHandler(async (req: Request, res: Response) => {
    const { token, password } = req.body;
    await AuthService.resetPassword(token, password);
    res.json(ApiResponse.ok('Password reset successfully. Please log in.', null).toJSON());
  }),

  changePassword: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body;
    await AuthService.changePassword(req.user!._id.toString(), currentPassword, newPassword);
    res.clearCookie('refreshToken');
    res.json(ApiResponse.ok('Password changed successfully. Please log in again.', null).toJSON());
  }),

  getMe: asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(ApiResponse.ok('Profile retrieved', { user: req.user }).toJSON());
  }),
};
