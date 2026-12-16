# Performance

How fast the GitForge API is, how that was measured, and how to measure it again.

Every number here was measured on a laptop against a local copy of the API, not against
the live site. The scripts and their raw results are in
[`server/scripts/loadtest/`](../server/scripts/loadtest/).

## Headline numbers

16 December 2026, on `main` after the CI change. One Node process, local MongoDB 8.0, 10 s per
endpoint, after a 2 s warm-up:

| Endpoint | 50 connections | 200 connections | p50 at 200 | Errors |
|---|---:|---:|---:|---:|
| Health check (no database work at the time; it now pings MongoDB, see below) | 11,885 req/s | 9,761 req/s | 20 ms | 0 |
| Signed in: current user | 1,412 req/s | 1,610 req/s | 121 ms | 0 |
| Repository overview | 997 req/s | 830 req/s | 235 ms | 0 |
| Folder listing | 806 req/s | 780 req/s | 254 ms | 0 |
| File content | 527 req/s | 500 req/s | 391 ms | 0 |
| Commit history | 375 req/s | 386 req/s | 506 ms | 0 |
| Issue list | 352 req/s | 349 req/s | 557 ms | 0 |
| Pull request list | 265 req/s | 380 req/s | 516 ms | 0 |
| Pull request files (diff) | 265 req/s | 340 req/s | 582 ms | 0 |
| Pull request page (merge check) | 163 req/s | 220 req/s | 886 ms | 0 |
| Pull request page, 2,000-file repository (10 connections) | 52 req/s | 57 req/s | 173 ms | 0 |
| Pull request files, 2,000-file repository (10 connections) | 24 req/s | 63 req/s | 156 ms | 0 |

**Zero errors and zero non-2xx responses in every run**, including 200 concurrent connections.

Raw results: [`run-50c-2026-12-16.json`](../server/scripts/loadtest/results/run-50c-2026-12-16.json),
[`run-200c-2026-12-16.json`](../server/scripts/loadtest/results/run-200c-2026-12-16.json).

The p50 at 200 connections is mostly queueing: 200 requests wait for one Node process. With a
single user, the repository overview answers in about 2 ms and the pull request page in about
10 ms.

### An earlier run (15 December 2026)

The first load test, on the code before the repository-read optimization below, measured the
repository overview at **543 req/s with 50 connections and 542 req/s with 200 connections**,
and the pull request page at 170 and 160 req/s, all with zero errors. Those numbers were
written into the project notes; the raw output was not kept.

The 16 December run is faster on every endpoint, but **the two runs are not a fair
before/after**: laptop speed changes a lot with power mode, heat and background work (on
battery, even the unchanged health check swung by 2x). Only the side-by-side comparisons below
are fair, because both versions run at the same time on the same machine.

## Before and after: faster repository reads (PR #16)

What changed: every repository route now loads the repository as a plain object
(`lean()`) instead of a full Mongoose document, and the merge check compares file hashes first
and loads file contents only for the files that differ.

Method: the old build and the new build ran side by side on one database. The script
alternated 5-second runs between them (5 rounds per endpoint) and took the median of each.

| Endpoint | Connections | Before | After | Change | p50 before → after |
|---|---:|---:|---:|---:|---:|
| Pull request page, 2,000-file repository | 10 | 3.8 req/s | 15.4 req/s | **+305%** | 2,803 → 591 ms |
| Pull request files, 2,000-file repository | 10 | 4.0 req/s | 16.0 req/s | **+300%** | 2,061 → 561 ms |
| Repository overview | 50 | 198 req/s | 250 req/s | +27% | 249 → 218 ms |
| Pull request list | 50 | 90 req/s | 96 req/s | +7% | 517 → 476 ms |
| File content | 50 | 120 req/s | 127 req/s | +6% | 396 → 371 ms |
| Pull request page (small repository) | 50 | 50 req/s | 50 req/s | 0% | 905 → 924 ms |
| Health check (control, unchanged code) | 50 | 1,152 req/s | 1,218 req/s | +6% | 35 → 34 ms |

The laptop was on battery for this comparison, so the absolute numbers are lower than in the
table above. The health check did not change between the builds, so its +6% is measurement
noise; treat changes of that size as no change. Zero errors in both builds.

Raw results: [`compare-pr16-2026-12-15.json`](../server/scripts/loadtest/results/compare-pr16-2026-12-15.json).

## Before and after: compound indexes for the list pages

What changed: three compound indexes that match both the filter and the sort of the list pages:

| Collection | Index | Used by |
|---|---|---|
| `commits` | `{ repository: 1, branch: 1, createdAt: -1, _id: -1 }` | Commit history (one branch, newest first) |
| `issues` | `{ repository: 1, state: 1, createdAt: -1 }` | Issue list (open or closed, newest first) |
| `pullrequests` | `{ repository: 1, state: 1, createdAt: -1 }` | Pull request list (open, closed or merged, newest first) |

### What MongoDB does for one page of 30 (explain)

Measured with `npm run loadtest:explain` on the load-test database: `demo/big-repo` has a
branch with 2,000 commits, and `demo/busy-repo` has 1,000 issues (700 closed) and 200 pull
requests (150 closed). The document and key counts are exact and do not depend on the machine.

| Query | Before: plan | Docs read | After: plan | Docs read | Median time |
|---|---|---:|---|---:|---:|
| Commit history, page 1 | `repository_1_branch_1` + **in-memory sort** | 2,000 | new index, no sort | **30** | 110 → 34 ms |
| Commit history, page 10 | `repository_1_branch_1` + **in-memory sort** | 2,000 | new index, no sort | **30** | 116 → 34 ms |
| Issue list, open | global `createdAt_-1`, filtered | 93 | new index | 30 | 12 → 11 ms |
| Issue list, closed | global `createdAt_-1`, filtered | 45 | new index | 30 | 13 → 12 ms |
| Pull request list, open | `repository_1_state_1` + **in-memory sort** | 50 | new index, no sort | 30 | 17 → 12 ms |
| Pull request list, closed | global `createdAt_-1`, filtered | 39 | new index | 30 | 23 → 14 ms |

After the change, **every one of these queries reads exactly the 30 documents it returns and
none sorts in memory**. Before, a commit history page read and sorted the whole branch, so its
cost grew with the branch's length; now it stays the same at any length.

The issue and pull request lists were already fairly cheap here, but only by luck: the planner
walked the global `createdAt` index, which works while the repository's items are the newest in
the database (true in this test, where `busy-repo` was created last). For an older repository
on a busy database, that walk would pass over everyone else's issues first. The new index makes
the cost depend only on the page size.

### Through the API (load test)

`npm run loadtest:indexes` keeps one API running and alternates between dropping and
recreating the three indexes, 5 rounds of 10 s each, 10 connections, medians:

| Endpoint | Without | With | Change | p50 without → with |
|---|---:|---:|---:|---:|
| Commit history, 2,000-commit branch | 4.9 req/s | 8.8 req/s | **+80%** | 1,808 → 1,014 ms |
| Issue list (closed), 1,000-issue repository | 11.0 req/s | 10.7 req/s | −3% (noise) | 857 → 885 ms |
| Pull request list (closed), 200-pull-request repository | 8.1 req/s | 8.6 req/s | +6% (noise) | 1,195 → 1,115 ms |

Zero errors. The absolute numbers are low because the laptop's CPU was throttled to about 17%
of its rated speed during this session (Windows reported "% Processor Performance" at 16.7%
while plugged in). Both sides of each comparison ran under the same conditions, alternating,
so the ratios are fair, but do not compare these absolute numbers with the tables above.

As the explain results predicted, the commit history page gains the most. The issue and pull
request lists show no measurable change on this data set.

Raw results: [`explain-before-2026-12-16.json`](../server/scripts/loadtest/results/explain-before-2026-12-16.json),
[`explain-after-2026-12-16.json`](../server/scripts/loadtest/results/explain-after-2026-12-16.json),
[`compare-indexes-2026-12-16.json`](../server/scripts/loadtest/results/compare-indexes-2026-12-16.json).

Deploying: Mongoose builds missing indexes when the API starts (`autoIndex` is on), so the
new indexes are created on the first start after deploy. Building an index does not change any
document. The older two-field indexes are kept; `npm run db:sync-indexes` shows any difference
between the schemas and the database without changing anything unless `--apply` is given.

## Before and after: database health check and request logging

What changed: `/api/health` now pings MongoDB (200 when it answers, 503 when it does not), and
production logs one JSON line per request at info level, with a request id. Production used to
log only warnings and errors.

Method: the `main` build (port 5056) and this build (port 5055) side by side on one database,
5 alternating rounds of 5 s, medians (`npm run loadtest:compare`).

| Endpoint | Connections | Before | After | Change | p50 before → after |
|---|---:|---:|---:|---:|---:|
| Health check | 50 | 7,503 req/s | 3,131 req/s | **−58%** (now pings MongoDB) | 6 → 15 ms |
| Repository overview | 50 | 655 req/s | 714 req/s | +9% | 76 → 68 ms |
| File content | 50 | 429 req/s | 412 req/s | −4% | 114 → 118 ms |
| Commit history | 50 | 308 req/s | 294 req/s | −5% | 159 → 166 ms |
| Issue list | 50 | 281 req/s | 274 req/s | −3% | 174 → 176 ms |
| Pull request list | 50 | 310 req/s | 309 req/s | 0% | 156 → 158 ms |
| Pull request page (small repository) | 50 | 160 req/s | 160 req/s | 0% | 302 → 306 ms |
| Pull request page, 2,000-file repository | 10 | 48 req/s | 51 req/s | +6% | 200 → 191 ms |
| Pull request files, 2,000-file repository | 10 | 51 req/s | 53 req/s | +4% | 190 → 182 ms |

The health check is slower because it now does real work: one round trip to MongoDB. At over
3,000 requests per second it is still far beyond what an uptime monitor needs (one call every
few minutes). For every other endpoint the difference is between −5% and +9% in both
directions, which is within this laptop's noise: **logging every request has no measurable
cost here**. Zero errors.

Raw results: [`compare-logging-2026-12-16.json`](../server/scripts/loadtest/results/compare-logging-2026-12-16.json).

## Before and after: caching the pull request merge check

What changed: opening a pull request page compares the two branches file by file (a 3-way
merge plan) to show the diff stats and whether it can merge. That result is now kept in an
in-memory LRU cache (1,000 entries, 10-minute expiry) in
[`mergeCheck.service.ts`](../server/src/services/mergeCheck.service.ts).

**It never serves a stale answer.** The key holds both branches' latest commit SHA *and* the
version of each branch's merge-base record. Any commit, merge or recreated branch therefore
makes a new key. The SHAs alone are not enough: creating a branch copies files without a
commit, and deleting one leaves its commits behind, so a branch deleted and recreated from
elsewhere can keep its latest SHA while its files change (a test covers exactly this, and fails
if the key drops the merge-base part). A result is only stored if neither branch moved while it
was computed. Views that arrive together after a push share one comparison instead of each
running their own. The merge itself never uses the cache; it always plans from scratch.

The response carries `X-Merge-Cache: hit`, `shared` or `miss`, and the server logs the hit
rate every 15 minutes when there was traffic.

### Throughput (branches unchanged: the best case)

`main` build and this build side by side, 5 alternating rounds of 5 s, medians:

| Endpoint | Connections | Before | After | Change | p50 before → after |
|---|---:|---:|---:|---:|---:|
| Pull request page, 2,000-file repository | 10 | 48.8 req/s | 259.2 req/s | **+431%** | 197 → 37 ms |
| Pull request page (small repository) | 50 | 140.8 req/s | 190.2 req/s | +35% | 324 → 250 ms |
| Pull request list (control, unchanged) | 50 | 273.2 req/s | 279.8 req/s | +2% | 178 → 173 ms |

Zero errors. The "pull request files" endpoint, which this change does not touch, swung
between 4 and 53 req/s on *both* builds in that run as the CPU throttled; run again on its own
it showed 0% change. The CPU ran at roughly 17–50% of its rated speed during these runs, so
treat the ratios, not the absolute numbers, as the result.

Raw results: [`compare-merge-cache-2026-12-16.json`](../server/scripts/loadtest/results/compare-merge-cache-2026-12-16.json),
[`compare-merge-cache-files-2026-12-16.json`](../server/scripts/loadtest/results/compare-merge-cache-files-2026-12-16.json).

### Hit rate with pushes (npm run loadtest:cache)

4 viewers open the 2,000-file pull request 600 times; every 20 views a commit is pushed to the
head branch, which must force a recomputation.

| Version | Comparisons computed | Served without computing | Hit rate |
|---|---:|---:|---:|
| First version (no sharing) | 116 for 29 pushes (4 per push: every viewer missed at once) | 484 of 600 | 80.7% |
| **Final version (concurrent misses share one comparison)** | **29 for 29 pushes (exactly 1 per push)** | **571 of 600** (484 hits + 87 shared) | **95.2%** |

The hit rate here follows from the scenario (one push per 20 views); what the run proves is
that every push caused exactly one recomputation and no view was served a result from before
the push. The real hit rate depends on how often people view versus push; the server logs it.

Median page time in the final run (CPU throttled): 72 ms from the cache, 144 ms when computed.

Raw results: [`merge-cache-2026-12-16.json`](../server/scripts/loadtest/results/merge-cache-2026-12-16.json),
first version: [`merge-cache-unshared-2026-12-16.json`](../server/scripts/loadtest/results/merge-cache-unshared-2026-12-16.json).

## What limits throughput

A CPU profile under load showed the Node process at 100% of one core while MongoDB was mostly
idle. About half of that time was in Mongoose, the MongoDB driver and BSON decoding. A page
makes 3 to 13 database queries.

So the API is bound by one CPU core, not by the database. The ways to go further are doing
less work per request (lean reads, fewer queries, caching) or running more processes. More
processes is not a free win here: Socket.IO would need a cluster adapter and sticky sessions,
and the free hosting plan has less than one CPU core.

## How to run the load tests

You need MongoDB running locally on the default port. Nothing touches your normal database:
the scripts use a throwaway database called `gitforge_loadtest` and refuse any other name.

```bash
cd server
npm run build                # the test runs the compiled API, as production does
npm run loadtest:api         # terminal 1: starts the API on port 5055

# terminal 2
npm run loadtest:seed        # demo users, organization, repositories, issues, pull requests
npm run loadtest:large       # optional: demo/big-repo with 2,000 files and a pull request (about 15 s)
npm run loadtest:busy        # optional: demo/busy-repo with 1,000 issues and 200 pull requests (about 1 min)
npm run loadtest             # 50 connections, 10 s per endpoint
npm run loadtest -- 200 10   # 200 connections
npm run loadtest -- 50 10 pull   # only endpoints whose name contains "pull"
npm run loadtest:explain -- after  # query plans for the list pages (needs big-repo and busy-repo)
npm run loadtest:cache       # merge check cache hit rate with pushes (needs big-repo)
```

The API runs in production mode with email off, random throwaway secrets, and the global rate
limit raised so the test measures the code rather than the limiter. Results are saved to
`server/scripts/loadtest/results/` with the machine's CPU, memory and Node version.

### Comparing two versions

```bash
# build the old version into another folder (for example a git worktree), then:
node scripts/loadtest/start-api.mjs 5056 ../path/to/old/server   # "before" on port 5056
npm run loadtest:api                                              # "after" on port 5055
LOADTEST_NAME=compare-my-change npm run loadtest:compare -- 5 5   # 5 rounds of 5 s
```

### Remove the test data afterwards

```bash
mongosh gitforge_loadtest --eval "db.dropDatabase()"
```

### Why not test the live site?

The scripts refuse any host other than localhost unless `LOADTEST_ALLOW_REMOTE=1` is set.
The live API runs on a free plan with a fraction of one CPU core and a rate limit of 1,000
requests per 15 minutes per address, so a load test there would mostly measure the host and
the limiter (HTTP 429), and it would use a shared service in a way its fair-use terms do not
intend.

## Test machine

Intel Core i7-13620H (16 threads), 16 GB RAM, Windows 11, Node 24, MongoDB 8.0 on the same
machine, autocannon 8.
