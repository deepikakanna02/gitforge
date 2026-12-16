import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import compression from 'compression';
import mongoSanitize from 'express-mongo-sanitize';
import hpp from 'hpp';
import path from 'path';
import { env } from '@config/env';
import { ApiError } from '@utils/ApiError';
import { logger } from '@config/logger';
import { globalRateLimit } from '@middlewares/rateLimit.middleware';
import { errorHandler, notFoundHandler } from '@middlewares/error.middleware';
import { requestId, requestLogger } from '@middlewares/requestLog.middleware';
import { checkDatabase } from '@config/database';

// Routes
import authRoutes from '@routes/auth.routes';
import userRoutes from '@routes/user.routes';
import repositoryRoutes from '@routes/repository.routes';
import notificationRoutes from '@routes/notification.routes';
import searchRoutes from '@routes/search.routes';
import adminRoutes from '@routes/admin.routes';
import organizationRoutes from '@routes/organization.routes';
import { User } from '@models/User.model';
import { DEMO_USERNAME } from '@services/auth.service';
import { findAvatar } from '@services/upload.service';

const app = express();

// ─── Security Middlewares ────────────────────────────────────────────────────

app.set('trust proxy', parseInt(env.TRUST_PROXY));

// Every request gets an id (X-Request-Id) first, so every log line about it can carry the id.
app.use(requestId);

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
      // A 403, not a 500: an unknown origin is a client problem, not a server fault.
      else callback(ApiError.forbidden('Origin not allowed'));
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

// One structured line per request at info level, with its id, status and duration.
if (env.NODE_ENV !== 'test') app.use(requestLogger);

// ─── Rate Limiting ───────────────────────────────────────────────────────────

app.use('/api', globalRateLimit);

// ─── Static Files ────────────────────────────────────────────────────────────

// Uploaded files are user content: never let the browser sniff them into HTML or script.
app.use('/uploads', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
});
// Avatars live in the database (a new upload gets a new URL, so they can be cached for good).
app.get('/uploads/avatars/:file', async (req, res, next) => {
  try {
    const avatar = await findAvatar(req.params.file);
    if (!avatar) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', avatar.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(avatar.data);
  } catch (err) {
    next(err);
  }
});
app.use('/uploads', express.static(path.join(process.cwd(), env.UPLOAD_DIR), { dotfiles: 'deny', index: false }));

// ─── Health Check ────────────────────────────────────────────────────────────

// Answers 200 only when MongoDB answers a ping, so uptime monitors and Render's health check
// see a broken database as an outage. The 200 body is unchanged; a 503 says what is wrong.
app.get('/api/health', async (req, res) => {
  const timestamp = new Date().toISOString();
  if (await checkDatabase()) {
    res.json({ status: 'ok', timestamp, version: '1.0.0' });
    return;
  }
  logger.warn('Health check failed: database unavailable', { requestId: req.id });
  res.status(503).json({ status: 'error', timestamp, version: '1.0.0', message: 'Database unavailable' });
});

/** Public settings the app needs before anyone signs in. Additive; nothing secret. */
app.get('/api/config', async (_req, res, next) => {
  try {
    const demoAvailable = !!(await User.exists({ username: DEMO_USERNAME, isDemo: true }));
    res.json({ success: true, data: { emailVerificationRequired: env.requireEmailVerification, demoAvailable } });
  } catch (err) {
    next(err);
  }
});

// ─── API Routes ──────────────────────────────────────────────────────────────

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/repositories', repositoryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/orgs', organizationRoutes);

// ─── Error Handling ──────────────────────────────────────────────────────────

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
