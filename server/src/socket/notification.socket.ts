import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '@config/env';
import { Notification } from '@models/Notification.model';
import { User } from '@models/User.model';
import { logger } from '@config/logger';

interface AuthSocket extends Socket {
  userId?: string;
}

// Map userId -> Set of socket IDs for multi-device support
const userSockets = new Map<string, Set<string>>();

export const initializeSocket = (io: Server): void => {
  // Authenticate socket connections — also checks account status
  io.use(async (socket: AuthSocket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(' ')[1];

    if (!token) {
      // Allow unauthenticated connections (for public features)
      return next();
    }

    try {
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as { userId: string };

      // Load user and verify account is active and not banned
      const user = await User.findById(decoded.userId).select('isActive isBanned').lean();
      if (!user) {
        return next(new Error('User not found'));
      }
      if (!user.isActive) {
        return next(new Error('Account is deactivated'));
      }
      if (user.isBanned) {
        return next(new Error('Account is banned'));
      }

      socket.userId = decoded.userId;
      next();
    } catch (err) {
      if ((err as any).name === 'JsonWebTokenError' || (err as any).name === 'TokenExpiredError') {
        return next(new Error('Invalid token'));
      }
      next(err as Error);
    }
  });

  io.on('connection', (socket: AuthSocket) => {
    const userId = socket.userId;

    if (userId) {
      // Track user's connected sockets
      if (!userSockets.has(userId)) {
        userSockets.set(userId, new Set());
      }
      userSockets.get(userId)!.add(socket.id);

      socket.join(`user:${userId}`);
      logger.debug(`User ${userId} connected via socket ${socket.id}`);

      // Send unread notification count on connect
      Notification.countDocuments({ recipient: userId, isRead: false }).then((count) => {
        socket.emit('notification:unread_count', { count });
      });
    }

    // ─── Event Handlers ────────────────────────────────────────────────────

    socket.on('repository:join', (repoId: string) => {
      socket.join(`repo:${repoId}`);
    });

    socket.on('repository:leave', (repoId: string) => {
      socket.leave(`repo:${repoId}`);
    });

    socket.on('disconnect', () => {
      if (userId) {
        const sockets = userSockets.get(userId);
        if (sockets) {
          sockets.delete(socket.id);
          if (sockets.size === 0) {
            userSockets.delete(userId);
            logger.debug(`User ${userId} disconnected`);
          }
        }
      }
    });
  });
};

/**
 * Emit a notification to a specific user across all their connected devices.
 */
export const emitNotification = (io: Server, userId: string, notification: any): void => {
  io.to(`user:${userId}`).emit('notification:new', notification);
  Notification.countDocuments({ recipient: userId, isRead: false }).then((count) => {
    io.to(`user:${userId}`).emit('notification:unread_count', { count });
  });
};

/**
 * Emit a repository event to all watchers.
 */
export const emitRepositoryEvent = (io: Server, repoId: string, event: string, data: any): void => {
  io.to(`repo:${repoId}`).emit(event, data);
};

export { userSockets };
