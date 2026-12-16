// Starts the compiled API (dist/server.js) for load testing.
//
//   npm run build && npm run loadtest:api            # port 5055
//   node scripts/loadtest/start-api.mjs 5056 ../old  # another port, another build folder
//
// It runs in production mode against the throwaway database gitforge_loadtest with email
// off and the global rate limit raised, so the test measures the code, not the limiter.
// Secrets are random throwaway values made for each run; nothing is read from .env files
// for them because these variables are set first and dotenv never overrides them.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { HERE, arg } from './lib.mjs';

const port = arg(2, '5055');
const serverDir = path.resolve(arg(3, path.join(HERE, '..', '..')));
const secret = () => crypto.randomBytes(32).toString('hex');

const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: port,
  MONGODB_URI: process.env.LOADTEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gitforge_loadtest',
  SMTP_USER: '',
  SMTP_PASS: '',
  REQUIRE_EMAIL_VERIFICATION: 'false',
  RATE_LIMIT_MAX: '100000000',
  TRUST_PROXY: '0',
  CLIENT_URL: 'http://localhost:5173',
  CORS_ORIGINS: 'http://localhost:5173',
  JWT_ACCESS_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
  JWT_EMAIL_SECRET: secret(),
  JWT_RESET_SECRET: secret(),
};

if (!/\/gitforge_loadtest(\?|$)/.test(env.MONGODB_URI)) {
  console.error('Refusing to start: the load-test database must be named gitforge_loadtest.');
  process.exit(1);
}

console.log(`Starting ${path.join(serverDir, 'dist', 'server.js')} on port ${port} (database gitforge_loadtest)`);
const child = spawn(process.execPath, ['dist/server.js'], { cwd: serverDir, env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
