// Fills the throwaway database gitforge_loadtest with the demo data (three repositories,
// issues, pull requests, releases) by running the normal demo seed against it.
//
//   npm run loadtest:seed            create the demo data
//   npm run loadtest:seed -- --reset recreate it
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { HERE } from './lib.mjs';

const secret = () => crypto.randomBytes(32).toString('hex');
const serverDir = path.join(HERE, '..', '..');
const env = {
  ...process.env,
  MONGODB_URI: process.env.LOADTEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gitforge_loadtest',
  SMTP_USER: '',
  SMTP_PASS: '',
  JWT_ACCESS_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
};
if (!/\/gitforge_loadtest(\?|$)/.test(env.MONGODB_URI)) {
  console.error('Refusing to seed: the load-test database must be named gitforge_loadtest.');
  process.exit(1);
}

const tsNode = path.join(serverDir, 'node_modules', 'ts-node', 'dist', 'bin.js');
const result = spawnSync(
  process.execPath,
  [tsNode, '-r', 'tsconfig-paths/register', 'scripts/seed-demo.ts', ...process.argv.slice(2)],
  { cwd: serverDir, env, stdio: 'inherit' }
);
process.exit(result.status ?? 1);
