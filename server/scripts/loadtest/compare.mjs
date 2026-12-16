// Side-by-side comparison of two builds of the API on the same database, for before/after
// numbers that are fair on a laptop whose speed drifts (heat, battery, background work).
// It alternates short runs between the two servers and reports the median of each.
//
//   node scripts/loadtest/start-api.mjs 5056 <folder with the old build>   # "before"
//   npm run loadtest:api                                                    # "after", port 5055
//   npm run loadtest:compare -- 5 5 [filter]   # 5 rounds of 5 s per endpoint
//
// Results go to scripts/loadtest/results/<LOADTEST_NAME or compare>-<date>.json.
import { arg, baseUrl, bench, median, save, warmUp } from './lib.mjs';

const BEFORE = baseUrl(process.env.LOADTEST_BEFORE_URL || 'http://localhost:5056');
const AFTER = baseUrl(process.env.LOADTEST_URL || 'http://localhost:5055');
const rounds = Number(arg(2, 5));
const duration = Number(arg(3, 5));
const filter = arg(4, '').toLowerCase();

const R = '/api/repositories/trailworks/trailmap';
const B = '/api/repositories/demo/big-repo/pulls/1';
const hasLarge = (await fetch(AFTER + B)).ok && (await fetch(BEFORE + B)).ok;
const tests = [
  ['Health check (no database work)', '/api/health', 50],
  ['Repository overview', R, 50],
  ['File content', `${R}/file?path=src/elevation.ts`, 50],
  ['Commit history', `${R}/commits`, 50],
  ['Issue list', `${R}/issues`, 50],
  ['Pull request list', `${R}/pulls`, 50],
  ['Pull request page (small repo)', `${R}/pulls/2`, 50],
  ...(hasLarge
    ? [
        ['Pull request page, 2,000-file repository', B, 10],
        ['Pull request files, 2,000-file repository', `${B}/files`, 10],
      ]
    : []),
].filter(([title]) => !filter || title.toLowerCase().includes(filter));

const rows = [];
for (const [title, path, connections] of tests) {
  const runs = { before: [], after: [] };
  await warmUp(BEFORE + path);
  await warmUp(AFTER + path);
  for (let i = 0; i < rounds; i++) {
    const order = i % 2 ? ['after', 'before'] : ['before', 'after'];
    for (const name of order) {
      const r = await bench((name === 'before' ? BEFORE : AFTER) + path, { connections, duration });
      if (r.non2xx || r.errors) console.error(`errors on ${name} ${title}: ${r.non2xx} non-2xx, ${r.errors} errors`);
      runs[name].push(r);
    }
  }
  const pick = (name, key) => median(runs[name].map((r) => r[key]));
  const row = {
    title,
    path,
    connections,
    beforeReqPerSec: pick('before', 'reqPerSec'),
    afterReqPerSec: pick('after', 'reqPerSec'),
    change: `${Math.round((pick('after', 'reqPerSec') / pick('before', 'reqPerSec') - 1) * 100)}%`,
    beforeP50: pick('before', 'p50'),
    afterP50: pick('after', 'p50'),
    errors: [...runs.before, ...runs.after].reduce((n, r) => n + r.non2xx + r.errors, 0),
    beforeRuns: runs.before.map((r) => Math.round(r.reqPerSec)),
    afterRuns: runs.after.map((r) => Math.round(r.reqPerSec)),
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
console.table(rows.map(({ title, beforeReqPerSec, afterReqPerSec, change, beforeP50, afterP50, errors }) => ({ title, beforeReqPerSec, afterReqPerSec, change, beforeP50, afterP50, errors })));
console.log('Saved', save(process.env.LOADTEST_NAME || 'compare', { before: BEFORE, after: AFTER, rounds, duration }, rows));
