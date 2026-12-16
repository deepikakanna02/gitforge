import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.join(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().default('5000'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 chars'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 chars'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  JWT_EMAIL_SECRET: z.string().min(32).optional(),
  JWT_EMAIL_EXPIRES_IN: z.string().default('24h'),
  JWT_RESET_SECRET: z.string().min(32).optional(),
  JWT_RESET_EXPIRES_IN: z.string().default('1h'),
  SMTP_HOST: z.string().default('smtp.gmail.com'),
  SMTP_PORT: z.string().default('587'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  FROM_EMAIL: z.string().default('noreply@gitforge.dev'),
  FROM_NAME: z.string().default('GitForge'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_FILE_SIZE: z.string().default('10485760'),
  RATE_LIMIT_WINDOW_MS: z.string().default('900000'),
  RATE_LIMIT_MAX: z.string().default('1000'),
  BCRYPT_SALT_ROUNDS: z.string().default('12'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  /** Include stack traces in 5xx responses. Never enable in production. */
  EXPOSE_STACK: z.enum(['true', 'false']).default('false'),
  /**
   * Turn on for a public deployment: accounts must confirm their email address before they
   * can create or change anything (reading stays open). Needs working SMTP settings.
   */
  REQUIRE_EMAIL_VERIFICATION: z.enum(['true', 'false']).default('false'),
  /**
   * How many proxies sit in front of the server, so req.ip (used by rate limits) is the
   * visitor's address and not a proxy's. 1 for a single proxy (Render, nginx); 2 when
   * Vercel forwards /api to Render. Too high lets visitors fake their address.
   */
  TRUST_PROXY: z.string().regex(/^\d+$/, 'TRUST_PROXY must be a whole number').default('1'),
  /** Optional: error, warn, info, http or debug. Default: info in production, debug elsewhere. */
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('❌ Invalid environment variables:', parsedEnv.error.flatten().fieldErrors);
  process.exit(1);
}

// Email-verification and password-reset tokens must be signed with real secrets in
// production. In development a random per-process secret is used instead of a
// hard-coded one (links stop working after a restart, which is acceptable locally).
const missingTokenSecrets = (['JWT_EMAIL_SECRET', 'JWT_RESET_SECRET'] as const).filter((k) => !parsedEnv.data[k]);
if (missingTokenSecrets.length && parsedEnv.data.NODE_ENV === 'production') {
  console.error(`❌ Missing required secrets: ${missingTokenSecrets.join(', ')}`);
  process.exit(1);
}
if (missingTokenSecrets.length && parsedEnv.data.NODE_ENV !== 'test') {
  console.warn(`⚠️  ${missingTokenSecrets.join(', ')} not set; using a random secret for this process.`);
}

// Requiring verification without a way to send the email would lock every new account out.
const smtpConfigured = !!(parsedEnv.data.SMTP_HOST && parsedEnv.data.SMTP_USER && parsedEnv.data.SMTP_PASS);
if (parsedEnv.data.NODE_ENV === 'production' && parsedEnv.data.REQUIRE_EMAIL_VERIFICATION === 'true' && !smtpConfigured) {
  console.error('❌ REQUIRE_EMAIL_VERIFICATION=true needs SMTP_HOST, SMTP_USER and SMTP_PASS, or nobody could verify.');
  process.exit(1);
}
if (parsedEnv.data.NODE_ENV === 'production' && !smtpConfigured) {
  console.warn('⚠️  SMTP is not configured: verification and password-reset emails will not be sent.');
}

export const env = {
  ...parsedEnv.data,
  JWT_EMAIL_SECRET: parsedEnv.data.JWT_EMAIL_SECRET ?? crypto.randomBytes(32).toString('hex'),
  JWT_RESET_SECRET: parsedEnv.data.JWT_RESET_SECRET ?? crypto.randomBytes(32).toString('hex'),
  smtpConfigured,
  requireEmailVerification: parsedEnv.data.REQUIRE_EMAIL_VERIFICATION === 'true',
};
export type Env = typeof env;
