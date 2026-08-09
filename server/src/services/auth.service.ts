import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '@config/env';
import { UserRepository } from '@repositories/user.repository';
import { EmailService } from './email.service';
import { ApiError } from '@utils/ApiError';
import { IUser } from '@models/User.model';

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
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as any,
    });
  },

  generateRefreshToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_REFRESH_SECRET, {
      expiresIn: env.JWT_REFRESH_EXPIRES_IN as any,
    });
  },

  generateEmailToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_EMAIL_SECRET, {
      expiresIn: env.JWT_EMAIL_EXPIRES_IN as any,
    });
  },

  generateResetToken(userId: string): string {
    return jwt.sign({ userId }, env.JWT_RESET_SECRET, {
      expiresIn: env.JWT_RESET_EXPIRES_IN as any,
    });
  },

  async generateTokenPair(user: IUser): Promise<TokenPair> {
    const accessToken = this.generateAccessToken(user._id.toString(), user.role);
    const refreshToken = this.generateRefreshToken(user._id.toString());
    await UserRepository.addRefreshToken(user._id.toString(), refreshToken);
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
      UserRepository.existsByUsername(data.username),
    ]);

    if (emailExists) throw ApiError.conflict('Email already in use');
    if (usernameExists) throw ApiError.conflict('Username already taken');

    const user = await UserRepository.create({
      ...data,
      displayName: data.displayName || data.username,
    });

    // Send verification email
    const emailToken = this.generateEmailToken(user._id.toString());
    await UserRepository.updateById(user._id, {
      emailVerificationToken: emailToken,
      emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
    } as any);

    await EmailService.sendVerificationEmail(user.email, user.username, emailToken);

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

    const user = await UserRepository.findWithRefreshToken(payload.userId, token);
    if (!user) throw ApiError.unauthorized('Refresh token not recognized');

    // Rotate: remove old, generate new pair
    await UserRepository.removeRefreshToken(payload.userId, token);
    return this.generateTokenPair(user);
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
    } as any);

    if (!updated) throw ApiError.notFound('User not found');

    await EmailService.sendWelcomeEmail(updated.email, updated.username);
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
    } as any);

    await EmailService.sendVerificationEmail(user.email, user.username, emailToken);
  },

  async forgotPassword(email: string): Promise<void> {
    const user = await UserRepository.findByEmail(email);
    // Always respond success to prevent email enumeration
    if (!user) return;

    const resetToken = this.generateResetToken(user._id.toString());
    await UserRepository.updateById(user._id, {
      passwordResetToken: resetToken,
      passwordResetExpires: new Date(Date.now() + 60 * 60 * 1000),
    } as any);

    await EmailService.sendPasswordResetEmail(user.email, user.username, resetToken);
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    let payload: { userId: string };
    try {
      payload = jwt.verify(token, env.JWT_RESET_SECRET) as { userId: string };
    } catch {
      throw ApiError.badRequest('Invalid or expired reset token');
    }

    const user = await UserRepository.findByResetToken(token);
    if (!user) throw ApiError.badRequest('Reset token is invalid or has expired');

    user.password = newPassword;
    user.passwordResetToken = undefined;
    user.passwordResetExpires = undefined;
    // Invalidate all refresh tokens for security
    (user as any).refreshTokens = [];
    await user.save();
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await UserRepository.findByEmail(
      (await UserRepository.findById(userId))!.email
    );
    if (!user) throw ApiError.notFound('User not found');

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) throw ApiError.badRequest('Current password is incorrect');

    user.password = newPassword;
    (user as any).refreshTokens = []; // Invalidate all sessions
    await user.save();
  },
};
