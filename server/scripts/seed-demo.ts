/**
 * Creates the shared demo account ("Try the demo" on the sign-in page) with a small, realistic
 * project around it: an organization, three repositories, issues, reviewed and merged pull
 * requests, releases, stars and follows.
 *
 *   npm run seed:demo             create it (refuses if it already exists)
 *   npm run seed:demo -- --reset  delete the demo accounts and everything they own, then recreate
 *
 * It writes to the database in MONGODB_URI. To seed a deployment, point it at that database:
 *   MONGODB_URI="mongodb+srv://..." npm run seed:demo
 *
 * Everything goes through the app's own HTTP API (in this process), so the result is exactly
 * what real use would produce. Only accounts marked isDemo are ever deleted.
 */
import http from 'http';
import { AddressInfo } from 'net';
import crypto from 'crypto';
import dns from 'dns';
import mongoose from 'mongoose';
import app from '../src/app';
import { connectDB, disconnectDB } from '../src/config/database';
import { logger } from '../src/config/logger';
import { User } from '../src/models/User.model';
import { Organization } from '../src/models/Organization.model';
import { AuthService, DEMO_USERNAME } from '../src/services/auth.service';
import { deleteAccount } from '../src/services/account.service';
import { Repository } from '../src/models/Repository.model';
import { RepositoryService } from '../src/services/repository.service';

const PEOPLE = [
  { username: DEMO_USERNAME, displayName: 'Demo User', bio: 'The shared demo account. Look around and try things; the demo is reset regularly.', location: 'Everywhere' },
  { username: 'lena-park', displayName: 'Lena Park', bio: 'Maps, trails and too many GPX files.', location: 'Seoul' },
  { username: 'omar-haddad', displayName: 'Omar Haddad', bio: 'Frontend and data viz. Weekend hiker.', location: 'Amman' },
] as const;
type Person = (typeof PEOPLE)[number]['username'];
const ORG = 'trailworks';

let base = '';
const tokens = {} as Record<Person, string>;

async function call(who: Person, method: string, path: string, body?: unknown) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokens[who]}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- API responses of many shapes
  const json = (await res.json().catch(() => ({}))) as { data?: Record<string, any>; message?: string };
  if (!res.ok) throw new Error(`${who} ${method} ${path} → ${res.status} ${json.message ?? ''}`);
  return json.data ?? {};
}

const repoPath = (full: string) => `/api/repositories/${full}`;
const write = (who: Person, full: string, path: string, content: string, message: string, branch = 'main') =>
  call(who, 'POST', `${repoPath(full)}/files`, { path, content, message, branch });

async function labels(full: string) {
  const defs = [
    ['bug', 'd73a4a', "Something isn't working"],
    ['enhancement', '1d76db', 'New feature or request'],
    ['good first issue', '0e8a16', 'Small and well described'],
    ['documentation', 'fbca04', 'Docs only'],
  ];
  const ids: Record<string, string> = {};
  for (const [name, color, description] of defs) {
    const d = await call(DEMO_USERNAME, 'POST', `${repoPath(full)}/issues/labels`, { name, color, description });
    ids[name] = d.label._id;
  }
  return ids;
}

async function issue(who: Person, full: string, title: string, body: string, labelIds: string[] = []) {
  const d = await call(who, 'POST', `${repoPath(full)}/issues`, { title, body, labels: labelIds });
  return d.issue.number as number;
}
const comment = (who: Person, full: string, n: number, body: string) => call(who, 'POST', `${repoPath(full)}/issues/${n}/comments`, { body });
const close = (who: Person, full: string, n: number, reason: 'completed' | 'not_planned' = 'completed') =>
  call(who, 'POST', `${repoPath(full)}/issues/${n}/state`, { state: 'closed', reason });

async function pull(who: Person, full: string, head: string, title: string, body: string) {
  const d = await call(who, 'POST', `${repoPath(full)}/pulls`, { title, head, base: 'main', body });
  return d.pullRequest.number as number;
}

// ─── Content ────────────────────────────────────────────────────────────────

async function trailmap() {
  const full = `${ORG}/trailmap`;
  await call(DEMO_USERNAME, 'POST', '/api/repositories', {
    owner: ORG, name: 'trailmap', initWithReadme: true,
    description: 'Plan hikes offline: trails, elevation and water sources on one map.',
    topics: ['maps', 'hiking', 'typescript', 'offline-first'],
  });
  await write(DEMO_USERNAME, full, 'README.md', `# trailmap

Plan hikes offline. trailmap reads GPX files, shows the route on a map with its elevation
profile, and keeps working without a signal once the area is downloaded.

## Features

- Import GPX tracks and routes
- Elevation profile with total ascent and descent
- Offline map tiles for a chosen area

## Getting started

\`\`\`bash
npm install
npm run dev
\`\`\`

See [CONTRIBUTING](docs/CONTRIBUTING.md) to help out.
`, 'Write the README');
  await write(DEMO_USERNAME, full, 'package.json', `{
  "name": "trailmap",
  "version": "0.1.0",
  "private": true,
  "scripts": { "dev": "vite", "build": "tsc && vite build", "test": "vitest" },
  "dependencies": { "maplibre-gl": "^4.7.0" },
  "devDependencies": { "typescript": "^5.6.0", "vite": "^5.4.0", "vitest": "^2.1.0" }
}
`, 'Add package.json');
  await write(DEMO_USERNAME, full, 'src/gpx.ts', `export interface TrackPoint {
  lat: number;
  lon: number;
  /** Metres above sea level, when the file has it. */
  ele?: number;
  time?: Date;
}

/** Read the track points from a GPX document. */
export function parseGpx(xml: string): TrackPoint[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return Array.from(doc.querySelectorAll('trkpt, rtept')).map((pt) => {
    const ele = pt.querySelector('ele')?.textContent;
    const time = pt.querySelector('time')?.textContent;
    return {
      lat: Number(pt.getAttribute('lat')),
      lon: Number(pt.getAttribute('lon')),
      ele: ele ? Number(ele) : undefined,
      time: time ? new Date(time) : undefined,
    };
  });
}
`, 'Parse GPX tracks and routes');
  await write(DEMO_USERNAME, full, 'src/elevation.ts', `import type { TrackPoint } from './gpx';

export interface ElevationSummary {
  ascent: number;
  descent: number;
  highest: number;
  lowest: number;
}

/** Total climb and drop along a track, ignoring points without elevation. */
export function summarize(points: TrackPoint[]): ElevationSummary {
  const heights = points.map((p) => p.ele).filter((e): e is number => e !== undefined);
  let ascent = 0;
  let descent = 0;
  for (let i = 1; i < heights.length; i++) {
    const step = heights[i] - heights[i - 1];
    if (step > 0) ascent += step;
    else descent -= step;
  }
  return { ascent, descent, highest: Math.max(...heights), lowest: Math.min(...heights) };
}
`, 'Summarize ascent and descent');
  await write(DEMO_USERNAME, full, 'docs/CONTRIBUTING.md', `# Contributing

1. Open an issue first for anything bigger than a typo.
2. Branch from \`main\`, keep pull requests small, and add a test.
3. Run \`npm test\` before you push.
`, 'Add contributing guide');
  const L = await labels(full);
  await call(DEMO_USERNAME, 'POST', `${repoPath(full)}/releases`, {
    tagName: 'v0.1.0', name: 'First trail', body: 'GPX import and the elevation summary.', target: 'main',
  });

  // Issues
  const flat = await issue('lena-park', full, 'Elevation summary is NaN for tracks without altitude',
    'Tracks exported from some watches have no `<ele>` tags. `summarize()` then returns `NaN` for highest and lowest.\n\n**Steps**\n1. Import a GPX file with no elevation\n2. Open the summary panel', [L.bug]);
  await comment(DEMO_USERNAME, full, flat, 'Good catch: `Math.max()` of an empty list is `-Infinity`, and that turns into NaN later. We should show "No elevation data" instead.');
  await comment('omar-haddad', full, flat, "I can take this one along with the elevation chart, since I'm in that file anyway.");
  const water = await issue('omar-haddad', full, 'Show water sources along the route',
    'Springs and taps from OpenStreetMap (`amenity=drinking_water`, `natural=spring`) within 200 m of the route, with distance from the start.', [L.enhancement]);
  await comment('lena-park', full, water, "+1. For multi-day trips it's the first thing I check.");
  const safari = await issue('lena-park', full, 'Offline tiles fail to load on Safari', 'Downloaded areas show grey tiles on iOS Safari 17. Chrome is fine.', [L.bug]);
  await comment(DEMO_USERNAME, full, safari, 'Safari was evicting the cache after a week. Moved tiles to IndexedDB and asked for persistent storage, so this is fixed now.');
  await close(DEMO_USERNAME, full, safari);
  await issue(DEMO_USERNAME, full, 'Add a dark map style', 'Easier on the eyes at camp. Should follow the system setting.', [L.enhancement, L['good first issue']]);
  const readme = await issue('omar-haddad', full, 'Document the GPX formats we support', 'Tracks, routes and waypoints? Which versions?', [L.documentation]);
  await close(DEMO_USERNAME, full, readme, 'not_planned');

  // Merged pull request
  await call('lena-park', 'POST', `${repoPath(full)}/branches`, { branchName: 'fix/empty-elevation', fromBranch: 'main' });
  await write('lena-park', full, 'src/elevation.ts', `import type { TrackPoint } from './gpx';

export interface ElevationSummary {
  ascent: number;
  descent: number;
  highest: number;
  lowest: number;
}

/**
 * Total climb and drop along a track, ignoring points without elevation.
 * Returns null when the track has no elevation at all.
 */
export function summarize(points: TrackPoint[]): ElevationSummary | null {
  const heights = points.map((p) => p.ele).filter((e): e is number => e !== undefined);
  if (heights.length === 0) return null;
  let ascent = 0;
  let descent = 0;
  for (let i = 1; i < heights.length; i++) {
    const step = heights[i] - heights[i - 1];
    if (step > 0) ascent += step;
    else descent -= step;
  }
  return { ascent, descent, highest: Math.max(...heights), lowest: Math.min(...heights) };
}
`, 'Return null when a track has no elevation', 'fix/empty-elevation');
  const fix = await pull('lena-park', full, 'fix/empty-elevation', 'Handle tracks without elevation',
    `Fixes #${flat}. \`summarize()\` now returns \`null\` when no point has an elevation, and the panel can say so.`);
  await call(DEMO_USERNAME, 'POST', `${repoPath(full)}/pulls/${fix}/reviews`, { state: 'approved', body: 'Small and clear. Thanks!' });
  await call(DEMO_USERNAME, 'POST', `${repoPath(full)}/pulls/${fix}/merge`, {});
  await close(DEMO_USERNAME, full, flat);

  // Open pull request under review
  await call('omar-haddad', 'POST', `${repoPath(full)}/branches`, { branchName: 'feature/elevation-chart', fromBranch: 'main' });
  await write('omar-haddad', full, 'src/chart.ts', `import type { TrackPoint } from './gpx';

/** Distance in metres between two points (haversine). */
export function distance(a: TrackPoint, b: TrackPoint): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** [distance from start in km, elevation in m] pairs for the profile chart. */
export function profile(points: TrackPoint[]): [number, number][] {
  let travelled = 0;
  return points.flatMap((p, i) => {
    if (i > 0) travelled += distance(points[i - 1], p);
    return p.ele === undefined ? [] : [[travelled / 1000, p.ele] as [number, number]];
  });
}
`, 'Compute the elevation profile', 'feature/elevation-chart');
  const chart = await pull('omar-haddad', full, 'feature/elevation-chart', 'Elevation profile chart',
    'Adds `profile()`, which turns a track into distance/elevation pairs for the chart. The chart component comes in a follow-up.');
  await call('lena-park', 'POST', `${repoPath(full)}/pulls/${chart}/comments`, {
    body: 'Could we skip points closer than ~5 m? GPS jitter makes the line look hairy on long tracks.',
    path: 'src/chart.ts', line: 15, side: 'RIGHT',
  });
  await call(DEMO_USERNAME, 'POST', `${repoPath(full)}/pulls/${chart}/reviews`, {
    state: 'changes_requested', body: "Looks good overall. Let's add a test for an empty track before merging.",
  });

  await call(DEMO_USERNAME, 'POST', `${repoPath(full)}/releases`, {
    tagName: 'v0.2.0', name: 'Graceful without elevation', body: `- Tracks without elevation no longer break the summary (#${fix})`, target: 'main',
  });
  return full;
}

async function pocketLedger() {
  const full = `${DEMO_USERNAME}/pocket-ledger`;
  await call(DEMO_USERNAME, 'POST', '/api/repositories', {
    name: 'pocket-ledger', initWithReadme: true,
    description: 'A tiny command-line budget: add expenses, see where the month went.',
    topics: ['python', 'cli', 'personal-finance'],
  });
  await write(DEMO_USERNAME, full, 'README.md', `# pocket-ledger

\`\`\`bash
ledger add 12.50 food "Lunch"
ledger report --month 2026-11
\`\`\`

Entries live in a plain CSV file, so they're easy to back up or open in a spreadsheet.
`, 'Write the README');
  await write(DEMO_USERNAME, full, 'pyproject.toml', `[project]
name = "pocket-ledger"
version = "0.3.0"
requires-python = ">=3.11"

[project.scripts]
ledger = "ledger.cli:main"
`, 'Package with pyproject.toml');
  await write(DEMO_USERNAME, full, 'ledger/report.py', `from collections import defaultdict
from decimal import Decimal


def by_category(entries):
    """Total spent per category, largest first."""
    totals = defaultdict(Decimal)
    for entry in entries:
        totals[entry["category"]] += Decimal(entry["amount"])
    return sorted(totals.items(), key=lambda item: item[1], reverse=True)
`, 'Report totals by category');
  await write(DEMO_USERNAME, full, 'tests/test_report.py', `from ledger.report import by_category


def test_largest_category_first():
    entries = [
        {"category": "food", "amount": "12.50"},
        {"category": "rent", "amount": "800"},
        {"category": "food", "amount": "7.25"},
    ]
    assert by_category(entries)[0][0] == "rent"
`, 'Test the category report');
  const csv = await issue('lena-park', full, 'Export a report as CSV', 'So I can paste the monthly totals into my spreadsheet.');
  await comment(DEMO_USERNAME, full, csv, 'Makes sense. `ledger report --csv` printing to stdout should cover it.');
  return full;
}

async function notes() {
  const full = `${DEMO_USERNAME}/system-design-notes`;
  await call(DEMO_USERNAME, 'POST', '/api/repositories', {
    name: 'system-design-notes', initWithReadme: true,
    description: 'Short notes on caching, rate limiting and queues, with the trade-offs.',
    topics: ['notes', 'system-design'],
  });
  await write(DEMO_USERNAME, full, 'README.md', '# System design notes\n\n- [Caching](caching.md)\n- [Rate limiting](rate-limiting.md)\n', 'Index the notes');
  await write(DEMO_USERNAME, full, 'caching.md', `# Caching

| Strategy | Reads | Writes | Risk |
| --- | --- | --- | --- |
| Cache-aside | Fast after the first miss | Go to the database; invalidate the key | Stale data until invalidated |
| Write-through | Always warm | Slower: cache and database | Caches data nobody reads |

Set a TTL even when you invalidate. It bounds how wrong the cache can be when an invalidation is lost.
`, 'Notes on caching');
  await write(DEMO_USERNAME, full, 'rate-limiting.md', `# Rate limiting

- **Fixed window:** simple, but allows a burst of 2x at the window edge.
- **Sliding window:** smoother, costs more memory per client.
- **Token bucket:** allows short bursts up to the bucket size, then a steady rate.

Behind a proxy, limit by the client address the proxy reports, not the proxy's own address.
`, 'Notes on rate limiting');
  return full;
}

/**
 * Atlas addresses (mongodb+srv://) need a DNS SRV lookup. On some machines Node's resolver
 * points at a local DNS server that refuses these (querySrv ECONNREFUSED) even though the
 * browser and Windows resolve them fine. Then fall back to public DNS for this run only.
 */
async function makeSrvLookupWork() {
  const host = /^mongodb\+srv:\/\/(?:[^@/]*@)?([^/?]+)/.exec(process.env.MONGODB_URI ?? '')?.[1];
  if (!host) return;
  try {
    await dns.promises.resolveSrv(`_mongodb._tcp.${host}`);
  } catch {
    dns.setServers(['1.1.1.1', '8.8.8.8']);
    console.log("This computer's DNS server didn't answer the Atlas lookup, so this run uses public DNS (1.1.1.1, 8.8.8.8).");
  }
}

// ─── Setup and teardown ─────────────────────────────────────────────────────

async function reset() {
  const existing = await User.find({ username: { $in: PEOPLE.map((p) => p.username) } }).select('username isDemo').lean();
  const notOurs = existing.filter((u) => !u.isDemo);
  if (notOurs.length) throw new Error(`Refusing to delete real accounts: ${notOurs.map((u) => u.username).join(', ')}`);
  const org = await Organization.findOne({ name: ORG }).select('_id members').lean();
  if (org) {
    // Only remove the organization if the demo made it: every owner must be a demo account.
    const ownerIds = org.members.filter((m) => m.role === 'owner').map((m) => m.user.toString());
    const demoIds = new Set(existing.map((u) => u._id.toString()));
    if (!ownerIds.length || !ownerIds.every((id) => demoIds.has(id))) throw new Error(`Refusing to delete "${ORG}": it has owners outside the demo.`);
    const repos = await Repository.find({ owner: org._id, ownerType: 'Organization' }).select('_id').lean();
    for (const repo of repos) await RepositoryService.delete(repo._id.toString());
    await Organization.deleteOne({ _id: org._id });
  }
  for (const u of existing) await deleteAccount(u._id);
  console.log(`Removed ${existing.length} demo account(s)${org ? ` and the ${ORG} organization` : ''}.`);
}

async function main() {
  logger.level = 'warn'; // skip the request log for the hundred-odd calls below
  const doReset = process.argv.includes('--reset');
  await makeSrvLookupWork();
  await connectDB();
  const where = `${mongoose.connection.host}/${mongoose.connection.name}`;
  console.log(`Database: ${where}`);

  if (doReset) await reset();
  const taken = await User.find({ username: { $in: PEOPLE.map((p) => p.username) } }).select('username').lean();
  if (taken.length) throw new Error(`Already exists: ${taken.map((u) => u.username).join(', ')}. Use --reset to recreate the demo.`);
  if (await Organization.exists({ name: ORG })) throw new Error(`The organization "${ORG}" already exists. Use --reset, or remove it first.`);

  for (const p of PEOPLE) {
    const user = await User.create({
      ...p,
      email: `${p.username}@demo.invalid`,
      // Nobody signs in with a password: the demo uses POST /api/auth/demo, the others never sign in.
      password: crypto.randomBytes(24).toString('base64url') + 'Aa1',
      isEmailVerified: true,
      isDemo: true,
      emailVisibility: 'private',
    });
    tokens[p.username] = AuthService.generateAccessToken(user._id.toString(), user.role);
  }

  const server = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    // Visitors can't create organizations or add members as the demo, so lift that for setup.
    await User.updateOne({ username: DEMO_USERNAME }, { $set: { isDemo: false } });
    try {
      await call(DEMO_USERNAME, 'POST', '/api/orgs', { name: ORG, displayName: 'Trailworks', description: 'Open tools for planning hikes.' });
      await call(DEMO_USERNAME, 'PUT', `/api/orgs/${ORG}/members/lena-park`, { role: 'member' });
      await call(DEMO_USERNAME, 'PUT', `/api/orgs/${ORG}/members/omar-haddad`, { role: 'member' });
    } finally {
      await User.updateOne({ username: DEMO_USERNAME }, { $set: { isDemo: true } });
    }
    // Members can push to the organization's repositories. Set directly: the demo account itself
    // isn't allowed to change organization settings.
    await Organization.updateOne({ name: ORG }, { $set: { defaultRepoPermission: 'write' } });

    const repos = [await trailmap(), await pocketLedger(), await notes()];

    for (const [who, full] of [['lena-park', repos[0]], ['omar-haddad', repos[0]], ['lena-park', repos[1]], ['omar-haddad', repos[2]]] as const) {
      await call(who, 'POST', `${repoPath(full)}/star`);
    }
    await call(DEMO_USERNAME, 'POST', `${repoPath(repos[0])}/watch`);
    await call('lena-park', 'POST', `${repoPath(repos[0])}/watch`);
    await call('lena-park', 'POST', `/api/users/${DEMO_USERNAME}/follow`);
    await call('omar-haddad', 'POST', `/api/users/${DEMO_USERNAME}/follow`);
    await call(DEMO_USERNAME, 'POST', '/api/users/lena-park/follow');
    console.log(`Created the demo: ${PEOPLE.map((p) => p.username).join(', ')}, the ${ORG} organization, and ${repos.join(', ')}.`);
  } finally {
    server.close();
  }
}

main()
  .then(() => disconnectDB())
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error(`Seeding failed: ${(err as Error).message}`);
    await disconnectDB().catch(() => undefined);
    process.exit(1);
  });
