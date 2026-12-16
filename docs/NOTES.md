# Backend improvements: what changed and why

December 2026. Five changes to make the GitForge API easier to trust, measure and run, each in
its own pull request with tests, merged only after CI passed. Every number here was measured;
the method and raw results are in [PERFORMANCE.md](PERFORMANCE.md) and
[`server/scripts/loadtest/results/`](../server/scripts/loadtest/results/).

No route, response body or page changed. The only additions visible from outside are two
response headers (`X-Request-Id` on every response, `X-Merge-Cache` on the pull request page)
and a 503 from `/api/health` when the database is down.

## 1. Continuous integration (PR #17)

**What:** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every pull request
and every push to `main`. The server job starts a MongoDB 7 service container, then runs lint,
type check, all Jest tests, the load-test script tests and the build. The client job runs lint,
type check, all Vitest tests and the build.

**Why:** tests only protect the code if they run on every change. Before this, they ran only
when someone remembered to run them locally.

## 2. Load-test scripts and saved results (PR #18)

**What:** autocannon scripts in [`server/scripts/loadtest/`](../server/scripts/loadtest/) that
start the compiled API in production mode on a throwaway database (`gitforge_loadtest`), seed
it, build a 2,000-file repository and an issue-heavy one, and then:
- load-test the main pages at any concurrency;
- compare two builds side by side;
- run `explain` on the list queries;
- measure the cache hit rate.

Results are saved as JSON with the machine's details. The scripts refuse any host but
localhost and any database but `gitforge_loadtest`, and tests check both guards.

**Why:** performance claims need a repeatable method. Laptop speed drifts a lot (power mode,
heat), so before/after numbers come from alternating side-by-side runs, never from runs on
different days.

## 3. Compound indexes for the list pages (PR #19)

**What:** three indexes that match both the filter and the sort of a list page:
- `commits {repository, branch, createdAt, _id}`;
- `issues {repository, state, createdAt}`;
- `pullrequests {repository, state, createdAt}`.

**Why:** `explain` showed the commit history page reading and sorting a whole branch in memory
to return 30 commits. Its cost grew with the branch's length. The issue and pull request lists
were cheap only by luck: they walked a global date index.

## 4. Health check and request logging (PR #20)

**What:**
- `/api/health` pings MongoDB with a 2-second timeout. It answers 200 with the same body as
  before, or 503 if the database is down.
- Every request gets an `X-Request-Id` (a valid incoming one is kept) and one structured JSON
  log line: id, method, URL, status, duration, size and user.
- Production logs at `info` (it was `warn`, so requests were never logged). Log files rotate.
- Secrets in query strings, such as the email verification token, are redacted, and the one
  log line that held an email address now masks it.

**Why:** the old health check said "ok" even with the database down, so Render and the uptime
monitor could not see that outage. Without request logs and ids, a production error could not
be tied to the request that caused it.

## 5. Merge check cache (PR #21)

**What:** the pull request page's branch comparison (diff stats and conflicts) is cached in
memory, keyed on both branches' latest commit SHA and merge-base version. Concurrent misses
share one computation, the merge itself never uses the cache, and the hit rate is logged.

**Why:** it was the slowest page, recomputed on every view even when nothing had changed.

**A bug found on the way:** keying on the two commit SHAs alone, as first planned, would have
served stale results. Creating a branch copies files without making a commit, and deleting
one leaves its commits behind, so a recreated branch can keep its old SHA with different
files. A test reproduces this, and it fails if the merge-base part is removed from the key.

**Measured on the way:** the first version computed 4 times per push when 4 people viewed at
once. Sharing in-flight computations brought it to exactly 1.

## Numbers (all measured)

| What | Before | After |
|---|---|---|
| Automated tests | 231 (202 server + 29 client) | 264 (235 server + 29 client), plus 7 script tests, on every PR |
| Server line coverage (Jest) | 88.7% | 89.4% |
| Commit history query, 2,000-commit branch | 2,000 documents read + in-memory sort, 110 ms | 30 documents, no sort, 34 ms |
| Commit history page through the API | 4.9 req/s | 8.8 req/s (+80%) |
| Pull request page, 2,000-file repository | 48.8 req/s, p50 197 ms | 259.2 req/s, p50 37 ms (+431%) |
| Pull request page, small repository | 140.8 req/s | 190.2 req/s (+35%) |
| Merge check computations, 600 views and 29 pushes | 116 (first cache version) | 29 (exactly one per push), 95.2% of views served without computing |
| Cost of logging every request | | within noise (−5% to +9%) on every endpoint |
| Health check when MongoDB is down | 200 "ok" | 503 |

Laptop throughput on `main` before these changes (16 Dec, 200 concurrent connections, zero
errors): repository overview 830 req/s, pull request page 220 req/s.

## CV bullet points

Every number below is in the table above or in PERFORMANCE.md.

- Built GitForge, a GitHub-style code collaboration platform (React 19, TypeScript, Node.js,
  Express, MongoDB, Socket.IO), with **264 automated tests (89% server line coverage) running in
  GitHub Actions CI** on every pull request.
- Added an **in-memory LRU cache for pull request merge checks**, keyed on branch commit SHAs
  and merge-base versions so it never serves stale results. It took the slowest page from
  **49 to 259 req/s (+431%, p50 197 → 37 ms)** and served **95% of views without recomputing**
  in a load test with concurrent pushes.
- Found and fixed a cache-correctness flaw before release: recreated branches keep their old
  commit SHA, so a SHA-only key would have served stale merge results. Proved it with a
  regression test.
- Used MongoDB `explain` to find list queries sorting whole collections in memory, and added
  compound indexes so each page reads only the 30 documents it returns (**2,000 → 30 documents
  read, 110 → 34 ms; +80% throughput** on commit history).
- Built a reproducible load-testing suite (autocannon) with side-by-side A/B runs and saved
  results: **830 req/s with zero errors at 200 concurrent connections** on the repository page.
- Added production observability: a **database-aware health check (503 on outage)**, request
  IDs and structured JSON request logs with secret redaction, measured at no detectable
  throughput cost.

Shorter version, for a one-line project entry:

> GitForge: GitHub-style platform (React, Node/Express, MongoDB, Socket.IO). 264 tests in CI;
> merge-check cache +431% throughput on the slowest page; compound indexes cut reads per page
> from 2,000 to 30 documents; load-tested at 830 req/s with zero errors.

## What these numbers are not

- They are from a laptop (Intel i7-13620H, 16 GB) against local MongoDB, not the free hosting
  plan, which has a fraction of one CPU core. During part of the measuring the laptop's CPU was
  throttled to about 17% of its rated speed. Ratios from side-by-side runs are fair, but the
  absolute numbers from different sessions should not be compared.
- The 95% hit rate comes from a scenario with one push per 20 views. Real traffic will differ,
  and the server logs the real rate every 15 minutes.
- The cache lives in one process. With several API instances, each keeps its own copy, which
  stays correct but warms up separately. Sharing it across instances would need Redis, which
  was deliberately not added.
