import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '@config/env';
import { Notification } from '@models/Notification.model';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { resolveRepoRole } from '@services/permission.service';
import { logger } from '@config/logger';

interface AuthSocket extends Socket {
  userId?: string;
  userRole?: 'user' | 'admin' | 'moderator';
}

type Ack = (res: { ok: boolean; error?: string }) => void;

// Map userId -> Set of socket IDs for multi-device support
const userSockets = new Map<string, Set<string>>();

const MAX_ROOMS_PER_SOCKET = 20;

export const initializeSocket = (io: Server): void => {
  // Authenticate connections. Anonymous sockets are allowed (public repository rooms only);
  // a token that is present but invalid is rejected so the client can refresh it.
  io.use(async (socket: AuthSocket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];
    if (!token) return next();

    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { userId: string };
      const user = await User.findById(decoded.userId).select('isActive isBanned role').lean();
      if (!user) return next(new Error('User not found'));
      if (!user.isActive) return next(new Error('Account is deactivated'));
      if (user.isBanned) return next(new Error('Account is banned'));
      socket.userId = decoded.userId;
      socket.userRole = user.role;
      next();
    } catch (err) {
      const name = (err as Error).name;
      if (name === 'JsonWebTokenError' || name === 'TokenExpiredError') return next(new Error('Invalid token'));
      next(err as Error);
    }
  });

  io.on('connection', (socket: AuthSocket) => {
    const userId = socket.userId;

    if (userId) {
      if (!userSockets.has(userId)) userSockets.set(userId, new Set());
      userSockets.get(userId)!.add(socket.id);
      socket.join(`user:${userId}`);

      Notification.countDocuments({ recipient: userId, isRead: false })
        .then((count) => socket.emit('notification:unread_count', { count }))
        .catch((err) => logger.warn('Unread count failed', err));
    }

    /**
     * Join a repository room to receive its live events. Accepts a repository id or
     * "owner/name". Access is checked exactly like the REST API: private repositories need
     * an owner/collaborator token. The optional ack reports the outcome.
     */
    socket.on('repository:join', async (ref: unknown, ack?: Ack) => {
      const reply = typeof ack === 'function' ? ack : () => undefined;
      try {
        if (typeof ref !== 'string' || ref.length > 200) return reply({ ok: false, error: 'Invalid repository' });
        const repo = mongoose.isValidObjectId(ref)
          ? await Repository.findById(ref).select('owner ownerType isPrivate collaborators').lean()
          : await Repository.findOne({ fullName: ref.toLowerCase() }).select('owner ownerType isPrivate collaborators').lean();

        const viewer = userId ? { _id: new mongoose.Types.ObjectId(userId), role: socket.userRole ?? 'user' } : null;
        if (!repo || (await resolveRepoRole(repo as never, viewer as never)) === 'none') {
          return reply({ ok: false, error: 'Repository not found' });
        }
        const repoRooms = [...socket.rooms].filter((r) => r.startsWith('repo:'));
        if (repoRooms.length >= MAX_ROOMS_PER_SOCKET) return reply({ ok: false, error: 'Too many rooms' });

        socket.join(`repo:${repo._id.toString()}`);
        reply({ ok: true });
      } catch (err) {
        logger.warn('repository:join failed', err);
        reply({ ok: false, error: 'Could not join' });
      }
    });

    socket.on('repository:leave', async (ref: unknown) => {
      if (typeof ref !== 'string') return;
      if (mongoose.isValidObjectId(ref)) {
        socket.leave(`repo:${ref}`);
        return;
      }
      const repo = await Repository.findOne({ fullName: ref.toLowerCase() }).select('_id').lean().catch(() => null);
      if (repo) socket.leave(`repo:${repo._id.toString()}`);
    });

    socket.on('disconnect', () => {
      if (!userId) return;
      const sockets = userSockets.get(userId);
      if (!sockets) return;
      sockets.delete(socket.id);
      if (sockets.size === 0) userSockets.delete(userId);
    });
  });
};

/**
 * Emit a notification to a specific user across all their connected devices.
 */
export const emitNotification = (io: Server, userId: string, notification: unknown): void => {
  io.to(`user:${userId}`).emit('notification:new', notification);
  Notification.countDocuments({ recipient: userId, isRead: false })
    .then((count) => io.to(`user:${userId}`).emit('notification:unread_count', { count }))
    .catch((err) => logger.warn('Unread count failed', err));
};

/**
 * Emit a repository event to everyone in the repository room.
 */
export const emitRepositoryEvent = (io: Server, repoId: string, event: string, data: unknown): void => {
  io.to(`repo:${repoId}`).emit(event, data);
};

export { userSockets };
