# GitForge feature inventory

Snapshot taken in Phase 0 (2026-12-09) on branch `redesign-and-fixes`, against the working tree as it was handed over (including the uncommitted changes that were on `main`).

**Legend**

- **Working**: the flow works end to end and I found no defect in it.
- **Buggy**: the flow exists but is broken or unsafe in a way I verified in code or at runtime.
- **Incomplete**: the backend or UI exists only in part, so the flow cannot be finished.
- **Missing**: nothing exists yet.

Paths are relative to the repo root. `S:` = `server/src/`, `C:` = `client/src/`.

## How repositories are stored (this decides what is realistic)

Repositories are **not git repositories**. Nothing is written to disk and no `git` binary is used. Everything lives in MongoDB:

| Concept | Storage | Notes |
|---|---|---|
| Repository | `repositories` collection (`S:models/Repository.model.ts`) | `branches: string[]` is a plain list of names. |
| Files | `files` collection (`S:models/File.model.ts`), one document per **(repo, branch, path)** holding the full text content | Each branch is a full copy of every file (`createBranch` copies all documents). Unique index on `{repository, branch, path}`. Deletes are soft (`isDeleted`). No directory documents are ever created. |
| Commits | `commits` collection (`S:models/Commit.model.ts`) | **Metadata only**: message, author, and per-file `status/additions/deletions`. No tree, no content snapshot, `parents` is always `[]`, and the SHA is `sha1(content + Date.now())`, so it is random rather than content-addressed. Line counts are `newLines - oldLines`, not a real diff. |
| Numbers | `repositorycounters` (`S:models/RepositoryCounter.model.ts`) | Atomic `$inc` for issue and PR numbers (good). |

**What this means**

- **Realistic:** commit history lists, branch create and delete, and **branch compare / PR "Files changed"** diffs, computed by diffing the current file snapshots of two branches.
- **Realistic, with an additive change:** **per-commit diffs**. Commits would need to store the before/after content (or a patch) per file from now on. Existing commits (there are none yet) would show "diff not recorded".
- **Realistic, with limits:** **PR merge that actually moves files**. This works by applying head-branch files onto base and flagging conflicts when both sides changed a file. It is not a true 3-way git merge, because there is no merge base, unless we record a fork-point snapshot when a branch is created.
- **Not realistic without new infrastructure:** `git clone` / `git push` over HTTP or SSH. This would need real bare repos on disk (or generated git objects), `git http-backend` or a smart-HTTP implementation, credential handling, and a migration of all data. It is out of scope (see PLAN.md). A **"Download ZIP"** of a branch is a cheap, honest alternative.

The MongoDB database `gitforge` on localhost is currently **empty** (0 documents in all 14 collections, checked read-only), so there is no existing data at risk.

## Inventory

### Accounts and authentication

| Feature | Status | Where | Notes |
|---|---|---|---|
| Register / login (username or email) | Working | `S:services/auth.service.ts`, `C:pages/auth/LoginPage.tsx`, `SignupPage.tsx` | Zod-validated; rate-limited. |
| Access + refresh JWT, rotation | Buggy | `S:services/auth.service.ts`, `C:store/authStore.ts`, `C:services/api.ts` | The access token is persisted to `localStorage`, so any XSS can steal it. Refresh tokens are stored in plaintext in the DB and the array grows without bound. |
| Email verification / resend | Incomplete | `S:services/auth.service.ts`, `C:pages/auth/VerifyEmailPage.tsx` | Backend works if SMTP is configured. There is no UI to resend, and `requireEmailVerified` is never used. |
| Forgot / reset password | Working | `S:services/auth.service.ts`, `C:pages/auth/*Password*` | Needs SMTP. |
| Change password | Incomplete | `S:routes/auth.routes.ts` | API exists; no UI calls it. |
| Default JWT email/reset secrets | Buggy (security) | `S:config/env.ts:16-18` | Hard-coded fallback secrets are used if the env vars are missing. |

### Repositories

| Feature | Status | Where | Notes |
|---|---|---|---|
| Create repo (+README init) | Working | `S:services/repository.service.ts`, `C:pages/repository/CreateRepoPage.tsx` | Request body is not validated (any field passes through to the service). |
| View repo / README | Working | `C:pages/repository/RepoPage.tsx` | Every request (reads **and writes**) increments `viewsCount`. |
| Browse file tree | **Buggy** | `S:services/repository.service.ts` `getFiles`, `C:pages/repository/RepoPage.tsx` | Nested files (`src/a.ts`) are **never listed**, because no directory entries exist. The `/tree/:branch/*` route ignores the path and always shows the root. |
| View a single file | **Buggy** | `C:App.tsx` | File rows link to `/:owner/:repo/blob/...`, but **there is no `blob` route**, so the user lands on a 404. |
| Add / edit file in browser | Buggy | `C:pages/repository/AddFilePage.tsx`, `S:controllers/repository.controller.ts` | Path, content and message are not validated (`..`, empty, huge). Binary files are read with `readAsText` and get corrupted. There is no edit-existing-file UI. |
| Delete file | Incomplete | API only | No UI. |
| **Write permission on files/branches** | **Buggy (security, P0)** | `S:controllers/repository.controller.ts` `createOrUpdateFile`, `deleteFile`, `createBranch`, `deleteBranch` | Only *read* access is checked. **Any logged-in user can write or delete files and branches in any public repo.** |
| Branches: list | Incomplete | `RepoPage.tsx:233` | The branch "selector" is a static label. |
| Branches: create / delete | Buggy | API only | No UI. A deleted branch's soft-deleted files block re-creating a branch with the same name (duplicate-key error). Branch names are not validated. |
| Commit history | Incomplete | `S:` `getCommits` | API works; no UI calls it. |
| Commit detail / diffs | Missing | | Not stored (see storage section). |
| Star / unstar | Working | `S:services/repository.service.ts` `star` | Not atomic (a double-click can double-count). The notification is not sent in real time. |
| Watch | Missing | `Social.model.ts` has `Watch` | The count is shown but there is no endpoint or UI. |
| Fork | Buggy | `S:services/repository.service.ts` `fork` | Fails with a 409 if the user already owns a repo with that name. Fork is always public, even from a private source the user can read. Copied commits keep their SHAs and hit the unique `sha` index, so forking any repo with commits **throws a duplicate-key error**. |
| Settings: general | Buggy | `S:controllers/repository.controller.ts` `updateSettings`, `C:pages/repository/RepoSettingsPage.tsx` | Renaming updates `name` but not `fullName`, which breaks the repo URL. `defaultBranch` can be set to a branch that does not exist. |
| Settings: delete repo | Working | | Owner-only (correct). Does not delete issues, PRs, comments, labels, counters or notifications, which leaves orphans. |
| Collaborators | Incomplete | `Repository.collaborators` field | Read permission is honoured for private repos. There is no API or UI to manage collaborators, and the `write`/`admin` levels are not enforced on writes. |
| Topics / languages / license | Working (display) | | `languages` is only set at README init. |
| Clone (HTTPS/SSH) | Missing | | README claims "clone (HTTPS)"; no such thing exists. |
| Download ZIP | Missing | | |
| Releases / tags | Missing | `Repository.tags` field unused | |

### Issues

| Feature | Status | Where | Notes |
|---|---|---|---|
| List issues | **Buggy** | `S:routes/issue.routes.ts:11` | `router.use(authenticate)` sits above the list route, so **anonymous users get 401 on public repos** (verified at runtime). |
| Create issue | Working | `C:pages/repository/NewIssuePage.tsx` | Labels, assignees and milestone ids are not validated against the repo. |
| View issue + comments | Working | `C:pages/repository/IssuePage.tsx` | Markdown is rendered without raw HTML (safe). |
| Edit issue (title/body/labels/assignees) | Buggy / Incomplete | `S:controllers/issue.controller.ts` `update` | **Any logged-in user can edit any issue.** There is no UI. |
| Close / reopen | Buggy | `closeOrReopen` | **Anyone can toggle state.** It is a toggle, not an explicit state, so double-submits flip it back. |
| Comment | Working | | Notifications go to the issue author only (not participants). Edit/delete comment does not exist. |
| Labels | Buggy / Incomplete | `createLabel`, `listLabels` | **Anyone can create labels.** A missing `color` crashes with a 500. Listing requires auth (same router-order bug). No management UI, and issues cannot be labelled from the UI. |
| Milestones | Buggy / Incomplete | `createMilestone` | Anyone can create; not race-safe numbering; no UI. |
| Assignees | Incomplete | | Display only. |
| Real-time issue updates | Missing | | No repo-room events are emitted. |

### Pull requests

| Feature | Status | Where | Notes |
|---|---|---|---|
| List / view PRs | Working | `C:pages/repository/PullRequestsPage.tsx`, `PullRequestPage.tsx` | |
| Open PR (compare branches) | Buggy | `C:pages/repository/NewPullRequestPage.tsx`, `S:controllers/pullrequest.controller.ts` `create` | Head and base are not checked to exist or to differ server-side. Branches cannot be created from the UI, so in practice a PR cannot be opened. SHAs are random. |
| Files changed / diff | Missing | `PullRequestPage.tsx:226` | Placeholder text only. `additions/deletions/changedFiles` are always 0. |
| Review (approve / request changes) | Buggy | `review` | `state` is not validated (a 500 on bad input). Authors can approve their own PR. Notification is sent even to yourself. |
| Line / review comments | Incomplete | `addComment` accepts `path/line/side` | No UI and no diff to anchor to. |
| Merge | **Buggy (security, P0)** | `merge` | **Any logged-in user can merge any public repo's PR.** Merging only flips `state`; **no files move**. Closed and draft PRs are not handled. The merge method is not validated. |
| Close / reopen | Buggy | `close` | Anyone can toggle; a merged PR can be "reopened"; no UI wiring beyond the API. |

### Notifications and real time

| Feature | Status | Where | Notes |
|---|---|---|---|
| Notification list / read / read-all / delete | Working | `S:controllers/notification.controller.ts`, `C:pages/notifications/NotificationsPage.tsx` | Scoped to the recipient (correct). |
| Live notifications (`notification:new`, `notification:unread_count`) | Working | `S:socket/notification.socket.ts`, `C:contexts/SocketContext.tsx` | Sent for issues, issue comments, PRs, merges and reviews. **Not** sent for star and follow. |
| Repo rooms (`repository:join/leave`) | Buggy (security) | `S:socket/notification.socket.ts:71` | Any socket, even an unauthenticated one, can join any repo room, private ones included. No server code emits to repo rooms (`emitRepositoryEvent` is unused), and the client never joins. |
| "8+ real-time event types" | Not accurate | | The server emits **2** event types today. |

### Social, profiles, discovery

| Feature | Status | Where | Notes |
|---|---|---|---|
| Profile page, followers/following tabs | Working | `C:pages/profile/ProfilePage.tsx` | |
| Edit profile / avatar upload | Buggy (security) | `S:routes/user.routes.ts` | The extension comes from the client filename and the mimetype check trusts the client header, so `evil.html` labelled `image/png` is stored and served from `/uploads`. No size/dimension processing (`sharp` is installed but unused). |
| Follow / unfollow | Working | | Notification not real-time. |
| Contribution graph | Incomplete | `C:components/profile/ContributionGraph.tsx` | `user.contributions` is never written, so the graph is always empty. |
| Pinned repos | Incomplete | API only | Pin does not check repo ownership or existence. |
| Starred repos list | Buggy (privacy) | `S:controllers/user.controller.ts` `getStarredRepos` | Can list private repos the viewer cannot access. |
| Dashboard | Working (thin) | `C:pages/dashboard/DashboardPage.tsx` | The "activity" is just followed users' repos, not an event feed. |
| Explore / trending | Working | `C:pages/explore/ExplorePage.tsx` | "Trending" means repos created in the period, sorted by stars. |
| Global search (repos/users/issues) | Buggy (security) | `S:controllers/search.controller.ts:27,65,85,126,135` | User input goes **unescaped into `$regex`**, a ReDoS/regex-injection risk. Private issues are filtered after pagination, so counts leak. |
| Activity feed | Missing | | No event model. |
| Organizations | Missing | `S:models/Organization.model.ts` exists | No routes or UI. |
| Admin panel | Working (partial) | `S:controllers/admin.controller.ts`, `C:pages/admin/AdminDashboard.tsx` | Role change, analytics and repo admin APIs are not used by the UI. |
| Webhooks | Missing | | |
| CI/CD | Missing | `PullRequest.statusChecks` unused | Out of scope. |

### Platform and tooling

| Item | Status | Notes |
|---|---|---|
| Server type-check / build | Working | `tsc --noEmit` and `npm run build` pass. |
| Client type-check / build | Working | `tsc` and `vite build` pass. `tsconfig.app.json` is a stale Vite template that fails if used; it is unused by the scripts. |
| Lint | **Broken** | `npm run lint` in both packages: `eslint` is not installed and there is no config. `client/.oxlintrc.json` exists but nothing runs it. |
| Tests | **Missing** | Jest and supertest are installed on the server, with 0 test files (`npm test` exits 1). The client `test` script points to an uninstalled jest. |
| Error responses | Buggy (info leak) | Stack traces are returned whenever `NODE_ENV=development`, even for 401s. |
| README | Buggy | Contains unresolved merge-conflict markers and claims features that do not exist (clone, orgs, Monaco editor, search of code). |
| `server/node_modules` committed | Buggy | **11,213 `node_modules` files are tracked in git** even though `.gitignore` lists `node_modules`. |
| Docker | Incomplete (unverified) | `docker-compose.yml`, `client/Dockerfile`, `server/Dockerfile` and `client/nginx.conf` exist (the last three uncommitted). Not run in Phase 0. |
