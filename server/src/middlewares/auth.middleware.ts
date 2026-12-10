import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '@config/env';
import { ApiError } from '@utils/ApiError';
import { asyncHandler } from '@utils/asyncHandler';
import { UserRepository } from '@repositories/user.repository';
import { IUser } from '@models/User.model';
import type { IRepository } from '@models/Repository.model';
import type { RepoRole } from '@services/permission.service';

export interface AuthRequest extends Request {
  user?: IUser;
  /** Set by the repoAccess middleware. */
  repo?: IRepository;
  repoRole?: RepoRole;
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

export const requireEmailVerified = (req: AuthRequest, _res: Response, next: NextFunction): void => {
  if (!req.user?.isEmailVerified) {
    throw ApiError.forbidden('Please verify your email address first');
  }
  next();
};
