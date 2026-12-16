// Hit rate and timing of the merge check cache on the pull request page.
//
// Views demo/big-repo pull request #1 (2,000 files) from several viewers at once, and every
// `viewsPerPush` views pushes a commit to the pull request's head branch, which must make the
// next view recompute. Counts the X-Merge-Cache header on every response: hit (from the cache),
// shared (waited for a comparison another view had started) or miss (computed it).
//
//   npm run loadtest:cache -- [views] [viewsPerPush] [viewers]   (defaults: 600 20 4)
import { arg, baseUrl, demoToken, median, save } from './lib.mjs';

const BASE = baseUrl();
const views = Number(arg(2, 600));
const viewsPerPush = Number(arg(3, 20));
const viewers = Number(arg(4, 4));
const PR = '/api/repositories/demo/big-repo/pulls/1';

// Access tokens last 15 minutes; a slow run (or a laptop that sleeps) can outlive one.
let token = await demoToken(BASE);
const pr = await (await fetch(BASE + PR)).json();
if (!pr.data) throw new Error('demo/big-repo pull request #1 not found: run loadtest:large first');
const head = pr.data.pullRequest.head.branch;

const seen = { hit: [], shared: [], miss: [], none: [] };
let done = 0;
let pushes = 0;
let pushing = Promise.resolve();

async function push() {
  pushes++;
  const body = JSON.stringify({ branch: head, path: 'loadtest/cache-probe.md', content: `push ${pushes} at ${Date.now()}\n`, message: `Cache probe ${pushes}` });
  const send = () =>
    fetch(`${BASE}/api/repositories/demo/big-repo/files`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body,
    });
  let res = await send();
  if (res.status === 401) {
    token = await demoToken(BASE);
    res = await send();
  }
  if (!res.ok) throw new Error(`push failed: ${res.status} ${await res.text()}`);
}

async function viewer() {
  while (done < views) {
    await pushing; // a push and the views around it do not overlap, so each push costs exactly one miss
    const i = done++;
    const started = performance.now();
    const res = await fetch(BASE + PR);
    await res.arrayBuffer();
    if (!res.ok) throw new Error(`view failed: ${res.status}`);
    const ms = performance.now() - started;
    (seen[res.headers.get('x-merge-cache')] ?? seen.none).push(ms);
    if ((i + 1) % viewsPerPush === 0 && i + 1 < views) pushing = pushing.then(push);
  }
}

await Promise.all(Array.from({ length: viewers }, viewer));
await pushing;

const round = (x) => Math.round(x * 10) / 10;
const result = {
  title: 'Pull request page, 2,000-file repository, with pushes to the head branch',
  views: seen.hit.length + seen.shared.length + seen.miss.length + seen.none.length,
  pushes,
  hits: seen.hit.length,
  shared: seen.shared.length,
  computed: seen.miss.length,
  hitRate: round(((seen.hit.length + seen.shared.length) / (seen.hit.length + seen.shared.length + seen.miss.length)) * 100),
  medianMsHit: round(median(seen.hit) ?? 0),
  medianMsShared: round(median(seen.shared) ?? 0),
  medianMsMiss: round(median(seen.miss) ?? 0),
  uncached: seen.none.length,
};
console.log(result);
console.log('Saved', save('merge-cache', { base: BASE, views, viewsPerPush, viewers }, [result]));
