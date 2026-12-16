// Load-tests the main pages of a local GitForge API and saves the results.
//
//   npm run loadtest                       50 connections, 10 s per endpoint
//   npm run loadtest -- 200 10             200 connections
//   npm run loadtest -- 50 10 "pull"       only endpoints whose title contains "pull"
//
// Endpoints on demo/big-repo are included when that repository exists (npm run loadtest:large);
// they use 10 connections, because each request does far more work.
// Results go to scripts/loadtest/results/run-<connections>c-<date>.json.
import { arg, baseUrl, bench, demoToken, save, warmUp } from './lib.mjs';

const BASE = baseUrl();
const connections = Number(arg(2, 50));
const duration = Number(arg(3, 10));
const filter = arg(4, '').toLowerCase();

const token = await demoToken(BASE);
const auth = { authorization: `Bearer ${token}` };
const R = '/api/repositories/trailworks/trailmap';
const B = '/api/repositories/demo/big-repo/pulls/1';
const hasLarge = (await fetch(BASE + B)).ok;

const tests = [
  ['Health check (no database work)', '/api/health'],
  ['Repository overview', R],
  ['Folder listing', `${R}/files?path=src`],
  ['File content', `${R}/file?path=src/elevation.ts`],
  ['Commit history', `${R}/commits`],
  ['Issue list', `${R}/issues`],
  ['Pull request list', `${R}/pulls`],
  ['Pull request page (merge check)', `${R}/pulls/2`],
  ['Pull request files (diff)', `${R}/pulls/2/files`],
  ['Signed in: current user', '/api/auth/me', auth],
  ...(hasLarge
    ? [
        ['Pull request page, 2,000-file repository', B, {}, 10],
        ['Pull request files, 2,000-file repository', `${B}/files`, {}, 10],
      ]
    : []),
].filter(([title]) => !filter || title.toLowerCase().includes(filter));

const rows = [];
for (const [title, path, headers = {}, fixedConnections] of tests) {
  const c = fixedConnections ?? connections;
  await warmUp(BASE + path, headers);
  const r = await bench(BASE + path, { connections: c, duration, headers });
  const row = { title, path, connections: c, ...r };
  rows.push(row);
  console.log(JSON.stringify(row));
}
console.table(rows.map(({ title, connections: c, reqPerSec, p50, p99, non2xx, errors }) => ({ title, c, reqPerSec, p50, p99, non2xx, errors })));
console.log('Saved', save(`run-${connections}c`, { base: BASE, connections, duration }, rows));
