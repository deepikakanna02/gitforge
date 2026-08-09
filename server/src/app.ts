import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import morgan from 'morgan';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import path from 'path';
import { env } from '@config/env';
import { logger } from '@config/logger';
import { globalRateLimit } from '@middlewares/rateLimit.middleware';
import { errorHandler, notFoundHandler } from '@middlewares/error.middleware';

// Routes
import authRoutes from '@routes/auth.routes';
import userRoutes from '@routes/user.routes';
import repositoryRoutes from '@routes/repository.routes';
import issueRoutes from '@routes/issue.routes';
import pullRequestRoutes from '@routes/pullrequest.routes';
import notificationRoutes from '@routes/notification.routes';
import searchRoutes from '@routes/search.routes';
import adminRoutes from '@routes/admin.routes';

const app = express();

// ─── Security Middlewares ────────────────────────────────────────────────────

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: false,
  })
);

const corsOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || corsOrigins.includes(origin)) callback(null, true);
      else callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

// ─── Request Parsing ─────────────────────────────────────────────────────────

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());
app.use(compression());

// ─── Sanitization ────────────────────────────────────────────────────────────

app.use(mongoSanitize());
app.use(hpp());

// ─── Logging ─────────────────────────────────────────────────────────────────

if (env.NODE_ENV !== 'test') {
  app.use(
    morgan('combined', {
      stream: { write: (msg) => logger.http(msg.trim()) },
    })
  );
}

// ─── Rate Limiting ───────────────────────────────────────────────────────────

app.use('/api', globalRateLimit);

// ─── Static Files ────────────────────────────────────────────────────────────

app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

// ─── Health Check ────────────────────────────────────────────────────────────

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
});

// ─── API Routes ──────────────────────────────────────────────────────────────

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/repositories', repositoryRoutes);
app.use('/api/:owner/:repo/issues', issueRoutes);
app.use('/api/:owner/:repo/pulls', pullRequestRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);

// ─── Error Handling ──────────────────────────────────────────────────────────

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
