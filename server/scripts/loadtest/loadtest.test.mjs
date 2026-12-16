// Checks the load-test scripts' safety guards: they only talk to localhost and only touch the
// throwaway database. Run with: npm run test:loadtest
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { HERE, median, machine } from './lib.mjs';

const runNode = (args, env = {}) =>
  spawnSync(process.execPath, args, { cwd: HERE, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 20000 });

const baseUrlOf = (url, extra = {}) =>
  runNode(['--input-type=module', '-e', "import { baseUrl } from './lib.mjs'; console.log(baseUrl())"], { LOADTEST_URL: url, LOADTEST_ALLOW_REMOTE: '', ...extra });

test('accepts local addresses', () => {
  for (const url of ['http://localhost:5055', 'http://127.0.0.1:5056/', 'http://[::1]:5055']) {
    const r = baseUrlOf(url);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout.trim(), new URL(url).origin);
  }
});

test('refuses a remote host such as the live API', () => {
  const r = baseUrlOf('https://gitforge-api.onrender.com');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /only localhost is allowed/);
});

test('a remote host needs an explicit opt-in', () => {
  const r = baseUrlOf('https://example.test', { LOADTEST_ALLOW_REMOTE: '1' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'https://example.test');
});

test('start-api refuses any database but gitforge_loadtest', () => {
  for (const uri of ['mongodb://127.0.0.1:27017/gitforge', 'mongodb://127.0.0.1:27017/gitforge_loadtest_x']) {
    const r = runNode([path.join(HERE, 'start-api.mjs'), '5999'], { LOADTEST_MONGODB_URI: uri });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /must be named gitforge_loadtest/);
  }
});

test('seed refuses any database but gitforge_loadtest', () => {
  const r = runNode([path.join(HERE, 'seed.mjs')], { LOADTEST_MONGODB_URI: 'mongodb://127.0.0.1:27017/gitforge' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /must be named gitforge_loadtest/);
});

test('explain and index-compare refuse any database but gitforge_loadtest', () => {
  for (const script of ['explain.mjs', 'index-compare.mjs']) {
    const r = runNode([path.join(HERE, script)], { LOADTEST_MONGODB_URI: 'mongodb://127.0.0.1:27017/gitforge' });
    assert.equal(r.status, 1, `${script}: ${r.stderr}`);
    assert.match(r.stderr, /must be named gitforge_loadtest/);
  }
});

test('median and machine info', () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([4, 1, 3, 2]), 3);
  const m = machine();
  assert.ok(m.threads > 0 && m.node.startsWith('v'));
});
