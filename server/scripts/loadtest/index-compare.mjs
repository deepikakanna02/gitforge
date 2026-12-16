// Before/after load numbers for the list-page indexes. Two API builds would share one database
// (and so the same indexes), so instead this keeps one API running and toggles the indexes:
// each round drops them and measures, then recreates them and measures, alternating the order.
// Only the three list indexes in the throwaway gitforge_loadtest database are touched.
//
//   npm run loadtest:api   (in another terminal, with loadtest:seed, loadtest:large, loadtest:busy done)
//   node scripts/loadtest/index-compare.mjs [rounds] [seconds] [connections]
import mongoose from 'mongoose';
import { arg, baseUrl, bench, median, save, warmUp } from './lib.mjs';

const BASE = baseUrl();
const rounds = Number(arg(2, 5));
const duration = Number(arg(3, 5));
const connections = Number(arg(4, 10));
const uri = process.env.LOADTEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gitforge_loadtest';
if (!/\/gitforge_loadtest(\?|$)/.test(uri)) {
  console.error('Refusing to run: the load-test database must be named gitforge_loadtest.');
  process.exit(1);
}

const INDEXES = [
  ['commits', { repository: 1, branch: 1, createdAt: -1, _id: -1 }],
  ['issues', { repository: 1, state: 1, createdAt: -1 }],
  ['pullrequests', { repository: 1, state: 1, createdAt: -1 }],
];
const tests = [
  ['Commit history, 2,000-commit branch', '/api/repositories/demo/big-repo/commits', connections],
  ['Issue list (closed), 1,000-issue repository', '/api/repositories/demo/busy-repo/issues?state=closed', connections],
  ['Pull request list (closed), 200-PR repository', '/api/repositories/demo/busy-repo/pulls?state=closed', connections],
];

await mongoose.connect(uri);
const db = mongoose.connection.db;
const setIndexes = async (on) => {
  for (const [collection, keys] of INDEXES) {
    const c = db.collection(collection);
    const name = Object.entries(keys).map(([k, v]) => `${k}_${v}`).join('_');
    const exists = (await c.indexes()).some((i) => i.name === name);
    if (on && !exists) await c.createIndex(keys, { name });
    if (!on && exists) await c.dropIndex(name);
  }
};

const rows = [];
for (const [title, path, connections] of tests) {
  const runs = { without: [], with: [] };
  for (let i = 0; i < rounds; i++) {
    for (const name of i % 2 ? ['with', 'without'] : ['without', 'with']) {
      await setIndexes(name === 'with');
      await warmUp(BASE + path);
      const r = await bench(BASE + path, { connections, duration });
      if (r.non2xx || r.errors) console.error(`errors ${name} ${title}: ${r.non2xx} non-2xx, ${r.errors} errors`);
      runs[name].push(r);
    }
  }
  const pick = (name, key) => median(runs[name].map((r) => r[key]));
  const row = {
    title,
    path,
    connections,
    beforeReqPerSec: pick('without', 'reqPerSec'),
    afterReqPerSec: pick('with', 'reqPerSec'),
    change: `${Math.round((pick('with', 'reqPerSec') / pick('without', 'reqPerSec') - 1) * 100)}%`,
    beforeP50: pick('without', 'p50'),
    afterP50: pick('with', 'p50'),
    errors: [...runs.without, ...runs.with].reduce((n, r) => n + r.non2xx + r.errors, 0),
    beforeRuns: runs.without.map((r) => Math.round(r.reqPerSec)),
    afterRuns: runs.with.map((r) => Math.round(r.reqPerSec)),
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
await setIndexes(true); // leave the database as the app expects it
await mongoose.disconnect();
console.table(rows.map(({ title, beforeReqPerSec, afterReqPerSec, change, beforeP50, afterP50, errors }) => ({ title, beforeReqPerSec, afterReqPerSec, change, beforeP50, afterP50, errors })));
console.log('Saved', save('compare-indexes', { base: BASE, rounds, duration, connections }, rows));
