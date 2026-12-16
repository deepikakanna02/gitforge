# GitForge: developer guide

How to run, test, deploy and extend GitForge. The [README](../README.md) is the guide for people using the site.

**GitForge is not built on git.** Files, commits and branches are stored as MongoDB documents. You edit files in the browser, and every save becomes a commit. There is no `git clone`, `git push` or SSH access; [Not built](#not-built) explains what those would take.

## Features in detail

Everything below is covered by automated tests (server: Jest + supertest against a real MongoDB) and was checked by hand in a browser at desktop and phone widths.

- **Accounts:** sign up, email verification, password reset, profiles with avatars, follow, contribution graph. Sessions use a short-lived access token kept in memory, plus a rotating refresh token in an httpOnly cookie.
- **Repositories:** public and private, browse files and folders, README rendering, add, edit and delete files in the browser, star, fork, watch. Watchers get a notification for new issues, new pull requests, merges and published releases (not for comments, pushes or reviews).
- **Branches:** create (from the branch menu or the Branches page), switch, compare, delete. A branch that an open pull request uses can't be deleted.
- **History and diffs:** commit history per branch, line-by-line diffs for commits made since per-commit diffs were added, and branch comparison.
- **Pull requests:** open, review (approve or request changes), comment on individual diff lines in threads, merge or close. Threads whose line has changed since are kept and shown as outdated.
- **Issues:** labels, milestones (with progress), assignees, comments, filters.
- **Tags and releases:** a tag freezes a copy of a branch's files, so the code at v1.0.0 stays browsable after the branch moves on. Releases add notes, drafts and pre-releases, and mark the newest full release Latest.
- **Downloads:** any branch or tag as a ZIP.
- **Webhooks:** see [Webhooks](#webhooks).
- **Activity:** repository, profile and dashboard feeds.
- **Notifications:** live updates over Socket.IO.
- **Search:** repositories, people and issues. File contents are not searched.
- **Collaborators:** Read, Triage, Write and Admin roles, checked on every API route.
- **Organizations:** create one, add people as owners or members, and create repositories in it or transfer them in and out. Owners control every repository the organization owns. Members get a base permission the owners choose (none, read, triage, write or admin), and a repository's collaborator list can give someone more. People and organizations share one set of names. There are no teams, no invitations to accept (people are added directly and notified), and no redirects from a transferred repository's old address.
- **Admin:** a dashboard for site admins (user list, ban).
- **Demo:** "Try the demo" on the home and sign-in pages signs visitors in to a shared account with sample projects, no sign-up needed. See [Demo account](#demo-account).

## Not built

| Feature | Why, and what it would need |
|---|---|
| `git clone` / `git push` (HTTP or SSH) | Needs real git repositories on disk (or generated git objects), the smart-HTTP protocol or `git http-backend`, credentials for git clients, and a migration of all stored data. This replaces the storage layer. Download ZIP is the stand-in. |
| CI/CD runners | Needs a job queue, isolated runners (containers or VMs), log streaming and secrets handling. Webhooks can trigger an outside CI service meanwhile. |
| Teams, org invitations, transfer redirects | Organizations are built (see above) without teams (the `Team` model is unused), invitations people accept first, or redirects from old repository addresses after a transfer. |
| Code search | Not built. File contents aren't indexed. |
| Binary files | Uploads of binary files are refused with a clear message. Storing them is a storage-layer decision. |

## Run it locally

You need Node 22+ (developed on Node 24) and MongoDB 7 running on `localhost:27017`.

```bash
cd server
npm install
cp .env.example .env     # then fill in the secrets; see below
npm run dev              # API on http://localhost:5000

cd ../client
npm ci
npm run dev              # app on http://localhost:5173 (proxies /api and /socket.io to :5000)
```

There is also a `docker-compose.yml` (MongoDB, API, and the built app on port 3000). Its files were reviewed and fixed (`.dockerignore` files keep `node_modules` and `.env` out of the images; nginx accepts the API's 10 MB request size), but the images have not been built and run since, so check it before relying on it. It publishes ports 27017 and 5000, so stop a local MongoDB or dev server using those first.

### Environment (`server/.env`)

| Variable | Needed | What it does |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | Token signing keys, 32+ characters each |
| `JWT_EMAIL_SECRET`, `JWT_RESET_SECRET` | in production | Email-verification and password-reset keys. In development a random value per process is used, with a warning. |
| `CLIENT_URL`, `CORS_ORIGINS` | yes | The app's address, for CORS, email links and webhook payload links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `FROM_EMAIL` | for email | Without them, verification and reset emails can't be sent. With Gmail, `SMTP_PASS` must be an [app password](https://support.google.com/accounts/answer/185833), not your normal password. In development the verification link is also printed in the server log. |
| `REQUIRE_EMAIL_VERIFICATION` | for a public site | `true`: accounts must confirm their email before they can create or change anything (reading stays open; admins are exempt). The server refuses to start in production with this on and SMTP missing. Default `false`. |
| `WEBHOOK_ALLOW_PRIVATE` | no | `true` lets webhooks reach localhost and private networks. Leave it off in production. |
| `TRUST_PROXY` | no | How many proxies are in front of the server, so rate limits see the visitor's address. Default `1`; `2` behind Vercel → Render. |
| `EXPOSE_STACK` | no | `true` adds stack traces to 5xx error responses. Development only. |
| `LOG_LEVEL` | no | `error`, `warn`, `info`, `http` or `debug`. Default `info` in production (one line per request), `debug` elsewhere. |

`server/.env.example` lists the rest (rate limits, upload size, bcrypt rounds).

### Checks

```bash
cd server && npm run lint && npm run typecheck && npm test && npm run build
cd client && npm run lint && npm run typecheck && npm test && npm run build
```

Server tests need the local MongoDB. They use the `gitforge_test` database and refuse to run against any database whose name doesn't end in `_test`.

`npm run test:loadtest` (in `server/`) checks the load-test scripts' safety guards.

**CI.** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs all of the above on every pull request and every push to `main`, with a MongoDB service container for the server tests. Merge only when it is green.

### Load tests

The scripts in `server/scripts/loadtest/` start the compiled API against a throwaway database (`gitforge_loadtest`), seed it and measure it with autocannon. They refuse any host but localhost. How to run them, and every result so far, is in [PERFORMANCE.md](PERFORMANCE.md).

```bash
cd server && npm run build && npm run loadtest:api   # terminal 1
npm run loadtest:seed && npm run loadtest            # terminal 2
```

### Logs, health and caching

- **Health:** `GET /api/health` answers 200 `{"status":"ok", ...}` only when MongoDB answers a ping within 2 seconds, and 503 otherwise. Render's health check and the uptime monitor use it.
- **Request logs:** in production each request writes one JSON line (request id, method, URL, status, duration, size, user). Query values named like tokens or passwords are replaced with `[redacted]`. Successful health checks are not logged.
- **Request ids:** every response has an `X-Request-Id`. Search the logs for it to find what happened to a request. A valid incoming `X-Request-Id` is kept.
- **Merge check cache:** the pull request page's branch comparison is cached in memory, keyed on both branches' latest commit and merge-base version, so it never goes stale. The `X-Merge-Cache` header says `hit`, `shared` or `miss`, and the hit rate is logged every 15 minutes. Each server process has its own cache.

## Deploy (Vercel + Render + MongoDB Atlas)

The site goes on Vercel and the API on Render, with the database on MongoDB Atlas. The API can't run on Vercel: it keeps live connections open (Socket.IO) and sends webhooks after replying, and Vercel's short-lived functions do neither reliably.

How the pieces talk:
- Vercel forwards `/api` and `/uploads` to Render (`client/vercel.json`), so the site and API share one address and the sign-in cookie stays first-party.
- Live updates go straight to Render, because Vercel can't forward WebSockets. That address comes from `VITE_SOCKET_URL`.

**1. Database (MongoDB Atlas)**
1. Create a free cluster and a database user.
2. Under Network Access, allow `0.0.0.0/0`. Render's free plan has no fixed outgoing address.
3. Copy the connection string, ending it with `/gitforge`, for example `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/gitforge`.

The server creates its indexes when it starts.

**2. API (Render)**
1. In Render, choose **New → Blueprint** and pick this repository. It reads `render.yaml`.
2. When asked, fill in:
   - `MONGODB_URI`: the Atlas string from step 1.
   - `SMTP_USER`, `SMTP_PASS` and `FROM_EMAIL`: the SMTP login from your email service. The blueprint uses Brevo (`smtp-relay.brevo.com`, port 2525), because Render's free plan blocks the usual mail ports; see the note below.
   - `CLIENT_URL` and `CORS_ORIGINS`: put a placeholder for now, such as `https://example.com`. You'll set both after step 3.

   The signing keys are generated for you.
3. Once it's live, open `https://<your-service>.onrender.com/api/health`. It should show `{"status":"ok", ...}`. A 503 with `Database unavailable` means the server is up but can't reach MongoDB: check `MONGODB_URI` and Atlas network access.

`REQUIRE_EMAIL_VERIFICATION` is `true` in the blueprint, so the server won't start without the SMTP settings.

**3. Site (Vercel)**
1. In `client/vercel.json`, replace both `YOUR-RENDER-SERVICE.onrender.com` with your Render address. Commit and push.
2. In Vercel, choose **Add New → Project**, import this repository, and set **Root Directory** to `client`. The build settings come from `vercel.json`.
3. Add the environment variable `VITE_SOCKET_URL` = `https://<your-service>.onrender.com`, then deploy.

**4. Connect them**
1. In Render, set `CLIENT_URL` and `CORS_ORIGINS` to your Vercel address, for example `https://gitforge.vercel.app`, with no trailing slash.
2. Save. Render redeploys.

Email links use `CLIENT_URL`, and live updates are only accepted from `CORS_ORIGINS`.

**5. Make yourself an admin.** Sign up on the site, then set `role: "admin"` on your user document in Atlas (Browse Collections → `users`). Admins are never blocked by email verification and can ban accounts.

**6. Add the demo account (optional).** From `server/`, run the seed script against your Atlas database. The connection string goes in for this one command only:
```bash
MONGODB_URI="mongodb+srv://..." npm run seed:demo
```
The "Try the demo" buttons appear once it exists. See [Demo account](#demo-account).

**Email on Render's free plan:** Render's free plan blocks outgoing mail on ports 25, 465 and 587, so Gmail SMTP can't connect from there. Either use an email service that accepts port 2525 (for example Brevo, SendGrid, Mailgun or Postmark) and set `SMTP_HOST`, `SMTP_PORT=2525`, `SMTP_USER` and `SMTP_PASS` to its values, or move the service to a paid plan. Until email works, sign-up still succeeds, but nobody receives the verification link.

**What the free plans mean:**
- Render's free service sleeps after 15 minutes without traffic, so the first visit after that takes about a minute.
- Its disk is wiped on every deploy and restart. Nothing depends on it: profile pictures are stored in MongoDB.
- Webhook deliveries in flight during a restart are lost.
- Rate limits count per visitor because `TRUST_PROXY=2`: Vercel and Render are two proxies. If you put another proxy in front, change it to match.

## Demo account

`npm run seed:demo` (in `server/`) creates a shared `demo` login and two sample people, `lena-park` and `omar-haddad`, with:
- a `trailworks` organization owning `trailmap`: issues with labels and comments, one reviewed and merged pull request, one open pull request with an inline comment and changes requested, and two releases;
- two repositories of the demo's own, plus stars, watches and follows.

Everything is created through the app's own API, so it's exactly what real use produces. The script writes to whatever database `MONGODB_URI` names, and it refuses to run if any of those names already exists.

**Signing in:** `POST /api/auth/demo` needs no password. Its session cookie ends when the browser closes. The two sample people can't sign in: their passwords are random and never stored anywhere.

**What visitors can't do as the demo:** change its password, profile or picture; change repository settings, transfer or delete repositories; add or remove collaborators; or create, change or delete organizations and their members. Those either break the demo for the next visitor or notify real people. Everything else is allowed: issues, comments, branches, file edits, pull requests, new repositories. Visitors see a banner saying the account is shared, with a button to create their own.

**Resetting:** `npm run seed:demo -- --reset` deletes the three demo accounts, everything they own and the `trailworks` organization, then recreates them. It only deletes accounts marked as demo accounts, and it stops if `trailworks` has an owner outside the demo. Run it whenever visitors have made a mess.

## API

Everything is under `/api`. Responses look like `{ success, message, data, meta? }`, and validation errors return 422.

| Area | Paths |
|---|---|
| Auth | `/auth/register`, `/auth/login`, `/auth/demo`, `/auth/refresh`, `/auth/logout`, `/auth/me`, email verification and password reset |
| Users | `/users/:username`, `/users/:username/activity`, `/users/:username/organizations`, `/users/me/feed`, follow, profile and avatar |
| Organizations | `/orgs` (yours; create), `/orgs/:org` (view, update, delete), `/orgs/:org/members[/:username]` (add, change role, remove, leave), `/orgs/:org/repositories` |
| Repositories | `/repositories`, `/repositories/:owner/:repo` and below: `files`, `file`, `commits`, `compare`, `branches`, `tags`, `releases`, `archive`, `activity`, `collaborators`, `settings`, `hooks`, `star`, `watch`, `fork`, `transfer`. `POST /repositories` takes an optional `owner` (an organization name). |
| Issues | `/repositories/:owner/:repo/issues`, plus `labels` and `milestones` |
| Pull requests | `/repositories/:owner/:repo/pulls`, reviews, comments (with `path`, `line` and `side` for line comments), merge |
| Other | `/notifications`, `/search`, `/admin` |

Wherever a branch name is accepted for reading (`files`, `file`, `commits`, `archive`), a tag name also works.

Socket.IO events: `notification:new` and `notification:unread_count` per user. In a repository room (joining checks access): `issue:created`, `issue:updated`, `issue:comment`, `pr:created`, `pr:updated`, `pr:merged`, `pr:review`, `pr:comment` and `repo:push`.

## Webhooks

Repository admins add webhooks in **Settings → Webhooks**. A webhook can subscribe to any of: `push`, `branch`, `issues`, `pull_request`, `release`, `star`, `fork`.

How deliveries work:
- Each delivery is a JSON `POST` with these headers: `X-GitForge-Event`, `X-GitForge-Delivery` (a unique id) and `X-GitForge-Hook-ID`.
- When the webhook has a secret, deliveries also carry `X-GitForge-Signature-256: sha256=<HMAC-SHA256 of the raw body>`.
- A test `ping` is sent when a webhook is added, and on request.
- The newest 50 deliveries per webhook are kept, with request and response, and any of them can be redelivered.
- A delivery is sent once. Failures are not retried automatically. Redirects are not followed, and it times out after 10 seconds.
- Deliveries to localhost, private networks, link-local and metadata addresses are refused. The address is checked when the webhook is saved and again after DNS lookup on every delivery.

To check a signature in Node:

```js
const expected = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex'));
const received = Buffer.from(req.get('X-GitForge-Signature-256') ?? '');
const valid = received.length === expected.length && crypto.timingSafeEqual(received, expected);
```

## Project layout

```
client/   React 19 + Vite + Tailwind. Pages in src/pages, API client in src/services/api.ts.
server/   Express + Mongoose. Routes, controllers, services, models, validators (Zod), tests/.
docs/       This guide, PERFORMANCE.md (load tests and results), NOTES.md (recent backend changes) and the README screenshots
.github/    CI workflow
DESIGN.md   Design system and interface patterns
PLAN.md     Work log, decisions and API changes, phase by phase
FEATURES.md Feature inventory as found at the start, with file references
```
