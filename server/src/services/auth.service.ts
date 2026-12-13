import { nameTaken } from '@services/organization.service';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '@config/env';
import { UserRepository } from '@repositories/user.repository';
import { EmailService } from './email.service';
import { ApiError } from '@utils/ApiError';
import { IUser, User } from '@models/User.model';

/** The demo login's username; scripts/seed-demo.ts creates it. */
export const DEMO_USERNAME = 'demo';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResult {
  user: IUser;
  tokens: TokenPair;
}

export const AuthService = {
  generateAccessToken(userId: string, role: string): string {
    return jwt.sign({ userId, role }, env.JWT_ACCESS_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  },

  generateRefreshToken(userId: string): string {
    // jti makes every token unique, even two issued in the same second.
    return jwt.sign({ userId, jti: crypto.randomUUID() }, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  },

  generateEmailToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_EMAIL_SECRET, {
      expiresIn: env.JWT_EMAIL_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  },

  generateResetToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_RESET_SECRET, {
      expiresIn: env.JWT_RESET_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });
  },

  async generateTokenPair(user: IUser, isLogin = true): Promise<TokenPair> {
    const accessToken = this.generateAccessToken(user._id.toString(), user.role);
    const refreshToken = this.generateRefreshToken(user._id.toString());
    await UserRepository.addRefreshToken(user._id.toString(), refreshToken, isLogin);
    return { accessToken, refreshToken };
  },

  async register(data: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
  }): Promise<AuthResult> {
    const [emailExists, usernameExists] = await Promise.all([
      UserRepository.existsByEmail(data.email),
      nameTaken(data.username),
    ]);

    if (emailExists) throw ApiError.conflict('Email already in use');
    if (usernameExists) throw ApiError.conflict('Username already taken');

    const user = await UserRepository.create({
      ...data,
      displayName: data.displayName || data.username,
    });

    // Send the verification email without waiting for it: a slow or unreachable mail server
    // must not hold up (or time out) sign-up. sendMail never throws; failures are logged, and
    // the person can ask for a new link from the banner.
    const emailToken = this.generateEmailToken(user._id.toString());
    await UserRepository.updateById(user._id, {
      emailVerificationToken: emailToken,
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    void EmailService.sendVerificationEmail(user.email, user.username, emailToken);

    const tokens = await this.generateTokenPair(user);
    return { user, tokens };
  },

  /** Sign in as the shared demo account, if this deployment has one (scripts/seed-demo.ts). */
  async demoLogin(): Promise<AuthResult> {
    const user = await User.findOne({ username: DEMO_USERNAME, isDemo: true });
    if (!user) throw ApiError.notFound('This site has no demo account');
    if (user.isBanned || !user.isActive) throw ApiError.forbidden('The demo account is unavailable');
    const tokens = await this.generateTokenPair(user);
    return { user, tokens };
  },

  async login(identifier: string, password: string): Promise<AuthResult> {
    const user = await UserRepository.findByEmailOrUsername(identifier);
    if (!user) throw ApiError.unauthorized('Invalid credentials');

    const isMatch = await user.comparePassword(password);
    if (!isMatch) throw ApiError.unauthorized('Invalid credentials');

    if (!user.isActive) throw ApiError.forbidden('Account is deactivated');
    if (user.isBanned) throw ApiError.forbidden(`Account is banned: ${user.banReason}`);

    const tokens = await this.generateTokenPair(user);
    return { user, tokens };
  },

  async logout(userId: string, refreshToken: string): Promise<void> {
    await UserRepository.removeRefreshToken(userId, refreshToken);
  },

  async refreshTokens(token: string): Promise<TokenPair> {
    let payload: { userId: string };
    try {
      payload = jwt.verify(token, env.JWT_REFRESH_SECRET) as { userId: string };
    } catch {
      throw ApiError.unauthorized('Invalid or expired refresh token');
    }

    // Rotate: the old token is consumed atomically. A valid token that is no longer stored
    // has already been used, which suggests it was stolen, so every session is revoked.
    const outcome = await UserRepository.consumeRefreshToken(payload.userId, token);
    if (outcome === 'recent') {
      // Another tab rotated this token a moment ago; its new cookie is already in the browser.
      throw ApiError.unauthorized('Session was just refreshed; retry');
    }
    if (outcome === 'unknown') {
      await UserRepository.revokeAllRefreshTokens(payload.userId);
      throw ApiError.unauthorized('Refresh token not recognized');
    }

    const user = await UserRepository.findById(payload.userId);
    if (!user || !user.isActive || user.isBanned) throw ApiError.unauthorized('Account is not available');
    return this.generateTokenPair(user, false);
  },

  async verifyEmail(token: string): Promise<IUser> {
    let payload: { userId: string };
    try {
      payload = jwt.verify(token, env.JWT_EMAIL_SECRET) as { userId: string };
    } catch {
      throw ApiError.badRequest('Invalid or expired verification token');
    }

    const user = await UserRepository.findByVerificationToken(token);
    if (!user) throw ApiError.badRequest('Verification token is invalid or has expired');

    const updated = await UserRepository.updateById(payload.userId, {
      isEmailVerified: true,
      emailVerificationToken: undefined,
      emailVerificationExpires: undefined,
    });

    if (!updated) throw ApiError.notFound('User not found');

    void EmailService.sendWelcomeEmail(updated.email, updated.username);
    return updated;
  },

  async resendVerificationEmail(userId: string): Promise<void> {
    const user = await UserRepository.findById(userId);
    if (!user) throw ApiError.notFound('User not found');
    if (user.isEmailVerified) throw ApiError.badRequest('Email is already verified');

    const emailToken = this.generateEmailToken(user._id.toString());
    await UserRepository.updateById(user._id, {
      emailVerificationToken: emailToken,
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const sent = await EmailService.sendVerificationEmail(user.email, user.username, emailToken);
    // Say so when it didn't go out, instead of claiming it did.
    if (!sent) throw new ApiError(502, "We couldn't send the email right now. Try again in a few minutes.");
  },

  async forgotPassword(email: string): Promise<void> {
    const user = await UserRepository.findByEmail(email);
    // Always respond success to prevent email enumeration
    if (!user) return;

    const resetToken = this.generateResetToken(user._id.toString());
    await UserRepository.updateById(user._id, {
      passwordResetToken: resetToken,
      passwordResetExpires: new Date(Date.now() + 60 * 60 * 1000),
    });

    // In the background, like sign-up; it also keeps the reply time the same whether or not
    // the address has an account.
    void EmailService.sendPasswordResetEmail(user.email, user.username, resetToken);
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    let payload: { userId: string };
    try {
      payload = jwt.verify(token, env.JWT_RESET_SECRET) as { userId: string };
    } catch {
      throw ApiError.badRequest('Invalid or expired reset token');
    }

    const user = await UserRepository.findByResetToken(token);
    if (!user || user._id.toString() !== payload.userId) throw ApiError.badRequest('Reset token is invalid or has expired');

    user.password = newPassword;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    // Invalidate all refresh tokens for security
    user.refreshTokens = [];
    await user.save();
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const current = await UserRepository.findById(userId);
    if (!current) throw ApiError.notFound('User not found');
    const user = await UserRepository.findByEmail(current.email);
    if (!user) throw ApiError.notFound('User not found');

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) throw ApiError.badRequest('Current password is incorrect');

    user.password = newPassword;
    user.refreshTokens = []; // Invalidate all sessions
    await user.save();
  },
};
