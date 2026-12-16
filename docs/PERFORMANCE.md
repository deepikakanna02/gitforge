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
| Health check (no database work) | 11,885 req/s | 9,761 req/s | 20 ms | 0 |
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
npm run loadtest             # 50 connections, 10 s per endpoint
npm run loadtest -- 200 10   # 200 connections
npm run loadtest -- 50 10 pull   # only endpoints whose name contains "pull"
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
