// Builds demo/big-repo through the running load-test API: 2,000 files of 60 lines on main,
// a "feature" branch that changes 3 of them, and a pull request from feature into main.
// This is the worst case for the pull request page, which compares both branches.
//
//   npm run loadtest:large   (needs "npm run loadtest:api" running and the demo seeded)
import { arg, baseUrl, demoToken } from './lib.mjs';

const BASE = baseUrl();
const FILES = Number(arg(2, 2000));
const token = await demoToken(BASE);
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

async function call(method, path, body) {
  const res = await fetch(`${BASE}/api${path}`, { method, headers, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

const R = '/repositories/demo/big-repo';
const exists = await fetch(`${BASE}/api${R}`, { headers });
if (exists.ok) {
  console.log('demo/big-repo already exists; delete it first or reseed with --reset to rebuild it.');
  process.exit(0);
}

await call('POST', '/repositories', { name: 'big-repo', description: `Load test: ${FILES} files` });
const pathOf = (i) => `src/module${Math.floor(i / 100)}/file${i}.ts`;
const body = (i, v) =>
  Array.from({ length: 60 }, (_, l) => `export const value${i}_${l} = ${l * v}; // line ${l} of module ${i}`).join('\n') + '\n';

let next = 0;
const worker = async () => {
  while (next < FILES) {
    const i = next++;
    await call('POST', `${R}/files`, { path: pathOf(i), content: body(i, 1), message: `Add file ${i}` });
  }
};
const started = Date.now();
await Promise.all(Array.from({ length: 8 }, worker));
console.log(`Wrote ${FILES} files in ${Math.round((Date.now() - started) / 1000)} s`);

await call('POST', `${R}/branches`, { branchName: 'feature', fromBranch: 'main' });
for (const i of [5, Math.floor(FILES * 0.375), Math.floor(FILES * 0.75)]) {
  await call('POST', `${R}/files`, { branch: 'feature', path: pathOf(i), content: body(i, 2), message: `Change file ${i}` });
}
const pr = await call('POST', `${R}/pulls`, { title: 'Change three modules', head: 'feature', base: 'main' });
console.log(`Opened pull request #${pr.data.pullRequest?.number ?? pr.data.number} on demo/big-repo`);
