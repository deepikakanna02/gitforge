// Runs MongoDB's explain on the app's main list queries against the load-test database and
// saves what each plan does: which index it uses, whether it sorts in memory, and how many
// index keys and documents it reads to return one page.
//
//   npm run loadtest:explain -- <label>    e.g. "before" or "after"
//
// Needs the demo seeded plus demo/big-repo (loadtest:large) and demo/busy-repo (loadtest:busy).
// The query shapes match the app's: services/repository.service.ts getCommits,
// controllers/issue.controller.ts list and controllers/pullrequest.controller.ts list.
import mongoose from 'mongoose';
import { arg, median, save } from './lib.mjs';

const label = arg(2, 'run');
const uri = process.env.LOADTEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/gitforge_loadtest';
if (!/\/gitforge_loadtest(\?|$)/.test(uri)) {
  console.error('Refusing to run: the load-test database must be named gitforge_loadtest.');
  process.exit(1);
}

await mongoose.connect(uri);
const db = mongoose.connection.db;
const repoId = async (fullName) => {
  const repo = await db.collection('repositories').findOne({ fullName });
  if (!repo) throw new Error(`${fullName} not found: run loadtest:seed, loadtest:large and loadtest:busy first`);
  return repo._id;
};
const big = await repoId('demo/big-repo');
const busy = await repoId('demo/busy-repo');

const PAGE = 30;
const queries = [
  ['Commit history, 2,000-commit branch, page 1', 'commits', { repository: big, branch: 'main' }, { createdAt: -1, _id: -1 }, 0],
  ['Commit history, 2,000-commit branch, page 10', 'commits', { repository: big, branch: 'main' }, { createdAt: -1, _id: -1 }, 9 * PAGE],
  ['Issue list, open', 'issues', { repository: busy, state: 'open' }, { createdAt: -1 }, 0],
  ['Issue list, closed', 'issues', { repository: busy, state: 'closed' }, { createdAt: -1 }, 0],
  ['Pull request list, open', 'pullrequests', { repository: busy, state: 'open' }, { createdAt: -1 }, 0],
  ['Pull request list, closed', 'pullrequests', { repository: busy, state: 'closed' }, { createdAt: -1 }, 0],
];

function stagesOf(plan) {
  const out = [];
  const walk = (s) => {
    if (!s) return;
    out.push(s.stage + (s.indexName ? `(${s.indexName})` : ''));
    walk(s.inputStage);
    (s.inputStages || []).forEach(walk);
  };
  walk(plan.queryPlan || plan);
  return out;
}

const rows = [];
for (const [title, collection, filter, sort, skip] of queries) {
  const cursor = () => db.collection(collection).find(filter).sort(sort).skip(skip).limit(PAGE);
  const e = await cursor().explain('executionStats');
  const stages = stagesOf(e.queryPlanner.winningPlan);
  const s = e.executionStats;
  const times = [];
  for (let i = 0; i < 50; i++) {
    const t = process.hrtime.bigint();
    await cursor().toArray();
    times.push(Number(process.hrtime.bigint() - t) / 1e6);
  }
  const row = {
    title,
    collection,
    plan: stages.join(' <- '),
    index: stages.map((x) => x.match(/\((.+)\)/)?.[1]).find(Boolean) ?? null,
    sortsInMemory: stages.some((x) => x.startsWith('SORT')),
    returned: s.nReturned,
    keysExamined: s.totalKeysExamined,
    docsExamined: s.totalDocsExamined,
    medianMs: Math.round(median(times) * 100) / 100,
  };
  rows.push(row);
  console.log(JSON.stringify(row));
}
console.table(rows.map(({ title, index, sortsInMemory, returned, keysExamined, docsExamined, medianMs }) => ({ title, index, sortsInMemory, returned, keysExamined, docsExamined, medianMs })));
console.log('Saved', save(`explain-${label}`, { uri: uri.replace(/\/\/.*@/, '//'), page: PAGE, timedRuns: 50 }, rows));
await mongoose.disconnect();
