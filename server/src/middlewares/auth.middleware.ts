import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '@config/env';
import { ApiError } from '@utils/ApiError';
import { asyncHandler } from '@utils/asyncHandler';
import { UserRepository } from '@repositories/user.repository';
import { IUser } from '@models/User.model';
import type { RepositoryRecord } from '@models/Repository.model';
import type { RepoRole } from '@services/permission.service';

export interface AuthRequest extends Request {
  user?: IUser;
  /** Set by the repoAccess middleware. */
  repo?: RepositoryRecord;
  repoRole?: RepoRole;
}

/**
 * With REQUIRE_EMAIL_VERIFICATION on, an unverified account can read everything it could
 * before but can't create or change anything, apart from what it needs to finish signing up:
 * auth (logout, resend the link, change password) and marking notifications read. Admins are
 * exempt so a deployment can't lock out the people who run it.
 */
const VERIFICATION_EXEMPT = ['/api/auth/', '/api/notifications'];
function blockedUntilVerified(req: Request, user: { isEmailVerified: boolean; role: string }): boolean {
  if (!env.requireEmailVerification || user.isEmailVerified || user.role === 'admin') return false;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  const url = req.originalUrl.split('?')[0];
  return !VERIFICATION_EXEMPT.some((p) => url.startsWith(p));
}

export const authenticate = asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
  let token: string | undefined;

  if (req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies?.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    throw ApiError.unauthorized('No authentication token provided');
  }

  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { userId: string; role: string };
    const user = await UserRepository.findById(decoded.userId);

    if (!user) {
      throw ApiError.unauthorized('User not found');
    }

    if (!user.isActive) {
      throw ApiError.forbidden('Account is deactivated');
    }

    if (user.isBanned) {
      throw ApiError.forbidden('Account is banned');
    }

    if (blockedUntilVerified(req, user)) {
      throw new ApiError(403, 'Confirm your email address first. Use the link we emailed you, or send a new one from the banner.', [{ code: 'EMAIL_NOT_VERIFIED' }]);
    }

    req.user = user;
    next();
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw ApiError.unauthorized('Invalid or expired token');
  }
});

export const optionalAuth = asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
  let token: string | undefined;

  if (req.headers.authorization?.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies?.accessToken) {
    token = req.cookies.accessToken;
  }

  if (token) {
    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { userId: string };
      const user = await UserRepository.findById(decoded.userId);
      if (user?.isActive && !user.isBanned) {
        req.user = user;
      }
    } catch {
      // Optional auth — just continue without user
    }
  }

  next();
});

export const authorize = (...roles: string[]) =>
  (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      throw ApiError.unauthorized();
    }
    if (!roles.includes(req.user.role)) {
      throw ApiError.forbidden('Insufficient permissions');
    }
    next();
  };

/**
 * Everyone shares the demo account, so nobody may change its identity, delete what the next
 * visitor expects to see, or pull real people in (collaborators, organization members), since
 * that notifies them. Everything else (issues, branches, pull requests, new repositories) stays
 * open so the demo shows the real app; scripts/seed-demo.ts --reset restores it.
 */
export const blockDemo = (what: string) => (req: AuthRequest, _res: Response, next: NextFunction): void => {
  if (req.user?.isDemo) throw ApiError.forbidden(`The demo account can't ${what}. Sign up to try it with your own account.`);
  next();
};

export const requireEmailVerified = (req: AuthRequest, _res: Response, next: NextFunction): void => {
  if (!req.user?.isEmailVerified) {
    throw ApiError.forbidden('Please verify your email address first');
  }
  next();
};
