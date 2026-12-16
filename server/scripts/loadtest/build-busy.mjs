// Builds demo/busy-repo through the running load-test API: a repository with a long history
// of issues and pull requests, most of them closed. Index checks (explain.mjs) need this
// volume; with a handful of documents every plan looks cheap.
//
//   npm run loadtest:busy -- [issues] [pullRequests]   (defaults: 1000 issues, 200 pull requests)
import { arg, baseUrl, demoToken } from './lib.mjs';

const BASE = baseUrl();
const ISSUES = Number(arg(2, 1000));
const PULLS = Number(arg(3, 200));
const token = await demoToken(BASE);
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function call(method, path, body) {
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

async function inParallel(count, task, workers = 8) {
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < count) await task(next++);
    })
  );
}

const R = '/repositories/demo/busy-repo';
if ((await fetch(`${BASE}/api${R}`, { headers })).ok) {
  console.log('demo/busy-repo already exists; reseed with --reset to rebuild it.');
  process.exit(0);
}

const started = Date.now();
await call('POST', '/repositories', { name: 'busy-repo', description: 'Load test: many issues and pull requests' });
await call('POST', `${R}/files`, { path: 'README.md', content: '# Busy repo\n', message: 'Add README' });

// Pull requests: one branch each with one new file; three in four are closed.
await inParallel(PULLS, async (i) => {
  await call('POST', `${R}/branches`, { branchName: `feature-${i}`, fromBranch: 'main' });
  await call('POST', `${R}/files`, { branch: `feature-${i}`, path: `notes/${i}.md`, content: `Note ${i}\n`, message: `Add note ${i}` });
  const pr = await call('POST', `${R}/pulls`, { title: `Add note ${i}`, head: `feature-${i}`, base: 'main' });
  const number = pr.data.pullRequest?.number ?? pr.data.number;
  if (i % 4 !== 0) await call('POST', `${R}/pulls/${number}/state`, { state: 'closed' });
});

// Issues: seven in ten are closed.
await inParallel(ISSUES, async (i) => {
  const issue = await call('POST', `${R}/issues`, { title: `Issue ${i}`, body: `Details for issue ${i}.` });
  if (i % 10 < 7) await call('POST', `${R}/issues/${issue.data.issue.number}/state`, { state: 'closed' });
});

console.log(`Built demo/busy-repo with ${ISSUES} issues and ${PULLS} pull requests in ${Math.round((Date.now() - started) / 1000)} s`);
