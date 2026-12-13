import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { backfillLanguages } from '@services/languages.service';
import app from './app';
import { connectDB } from '@config/database';
import { env } from '@config/env';
import { logger } from '@config/logger';
import { initializeSocket } from '@socket/notification.socket';
import fs from 'fs';
import path from 'path';

// Ensure upload directories exist
const uploadDirs = [path.join(env.UPLOAD_DIR, 'avatars'), 'logs'];
uploadDirs.forEach((dir) => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

const httpServer = http.createServer(app);

const io = new SocketIOServer(httpServer, {
  cors: {
    origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout: 60000,
  pingInterval: 25000,
});

initializeSocket(io);

// Make io available to controllers
app.set('io', io);

const startServer = async (): Promise<void> => {
  try {
    await connectDB();

    const PORT = parseInt(env.PORT);
    httpServer.listen(PORT, () => {
      logger.info(`🚀 GitForge server running on port ${PORT} (${env.NODE_ENV})`);
      logger.info(`📡 Socket.IO listening on port ${PORT}`);
      logger.info(`🌐 CORS origins: ${env.CORS_ORIGINS}`);
    });
    // Older repositories only counted their starter README; fix them once, without delaying start-up.
    backfillLanguages().catch((err) => logger.warn('Language backfill failed', err));
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

// Graceful shutdown
const gracefulShutdown = (signal: string) => {
  logger.info(`${signal} received. Starting graceful shutdown...`);
  httpServer.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Promise Rejection:', reason);
});

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error);
  process.exit(1);
});

startServer();

export { io };
