# GitForge improvement plan

Working branch: `redesign-and-fixes`. This file is the hand-off document: whoever resumes the work (human or agent) should start here, then read FEATURES.md.

## Progress

| Phase | Status | Notes |
|---|---|---|
| 0. Understand | **Done** (approved) | FEATURES.md + this plan. Branch created. |
| 1. Backend & correctness (P0) | **Done** | All P0 items and P1 16–25 and 29. See "Phase 1 log" below. |
| 2. Redesign | **Done** | "Rings and roots" direction. See "Phase 2 log" below. |
| 3. Missing features (P1) | **Done** | See "Phase 3 log", parts 1 and 2. |
| 4. P2 features + wrap-up | **Done** | Releases, tags, ZIP downloads, webhooks, README. See "Phase 4 log". |
| 5. Organizations | **Done** | Membership, roles, org-owned repositories, transfer. See "Phase 5 log". |

### Environment facts (verified 2026-12-09)

- Node 24.14, npm 11.11, Windows 11. MongoDB runs as a Windows service on `localhost:27017`. The `gitforge` DB is **empty**.
- Run it: `cd server; npm run dev` (port 5000) and `cd client; npx vite` (port 5173, proxies `/api`, `/uploads` and `/socket.io`).
- Config: `server/.env` holds all keys. The root `.env` is used only by docker-compose. Both are git-ignored. **Never print or commit them.**
- Checks (all pass after Phase 1):
  - server: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (Jest, 111 tests; needs local MongoDB, uses DB `gitforge_test`).
  - client: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (Vitest).
- Client lint has ~57 warnings (mostly unused imports in pages Phase 2 rewrites); `no-unused-vars` is a warning on the client until then.
- `.claude/launch.json` has an isolated stack for browser checks: server on 5001 against DB `gitforge_e2e_test`, client on 5174 (`API_PROXY_TARGET` points Vite's proxy at it). Something else was already listening on 5000 and 5173 during Phase 1 and was left alone.
- The working tree carried ~35 **uncommitted changes from `main`** onto this branch (App, Navbar, controllers, Dockerfiles, new pages, `RepositoryCounter`…). They are the baseline. They will be committed as a separate "baseline: pre-existing work-in-progress" commit before the Phase 1 changes, so the diffs stay readable.

## Bugs and security issues found

Severity: **P0** = security or data correctness, or a core flow is dead. **P1** = an important flow is wrong. **P2** = polish or hygiene.

### P0: security

1. **Missing write authorization.** File create/update/delete and branch create/delete only check *read* access, so any logged-in user can write to any public repo (`repository.controller.ts`). Issue edit, close/reopen, labels and milestones are open to anyone (`issue.controller.ts`). PR merge and close are open to anyone (`pullrequest.controller.ts`).
   → Add a single `resolveRepoAccess(fullName, user)` service returning `none | read | triage | write | admin | owner`, plus `requireRepoPermission(level)` middleware applied to **every** repo/issue/PR route. Rules: issue authors may edit their own issue, close it and comment. Write is needed for files, branches, labels, milestones, merge and close of others' items. Admin/owner is needed for settings and collaborators. Owner only can delete.
2. **Socket repo rooms are unauthenticated.** Anyone can `repository:join` a private repo. → Check access on join and ack with an error; anonymous sockets may join only public rooms.
3. **Regex injection / ReDoS in global search and autocomplete** (`search.controller.ts`). → Escape the input and cap its length.
4. **Avatar upload trusts the client** for extension and mimetype, and serves the file from `/uploads`. → Sniff magic bytes and re-encode through `sharp` to a fixed `.webp` (strips EXIF and kills polyglots). Serve `/uploads` with `X-Content-Type-Options: nosniff` and `Content-Disposition` for non-images.
5. **Access token in `localStorage`.** → Keep the access token in memory only and rehydrate via the httpOnly refresh cookie on load (`/auth/refresh` then `/auth/me`). The API contract is unchanged.
6. **Hard-coded fallback JWT email/reset secrets** (`config/env.ts`). → Require them in production; in dev, generate a random value per process and log a warning.
7. **Stack traces in error responses** whenever `NODE_ENV=development`. → Only for 5xx, and only when `EXPOSE_STACK=true`.
8. **Refresh tokens stored in plaintext, unbounded.** → Store SHA-256 hashes, cap at 10 sessions (oldest evicted). Existing users get logged out once; acceptable since the DB is empty.

### P0: broken core flows

9. Anonymous users get **401 on public repo issue lists, labels and milestones** (router order in `issue.routes.ts`).
10. **Nested files are never listed** and the tree route ignores the path → derive directories from file paths with an aggregation (no schema change).
11. **No `/blob/` route** → clicking any file leads to a 404.
12. **Fork throws** on duplicate commit SHAs, and fails if the name is taken → fresh SHAs, `name-1` suffixing, and respect the source's visibility.
13. **Repo rename breaks the repo** (`fullName` is not updated) → recompute `fullName`, check conflicts, and validate `defaultBranch` against `branches`.
14. **Re-creating a deleted branch fails** (soft-deleted files collide with the unique index) → hard-delete the branch's file docs on branch delete (branch deletion is already user-confirmed and destructive by design).
15. **Lint and tests don't run at all.**

### P1

16. No input validation on most write endpoints → add Zod schemas via the existing `validate()` middleware: repo create/settings, file path (no `..`, no leading `/`, no empty segments, ≤ 255 chars), content ≤ 1 MB, commit message, branch names (git ref rules), issue/PR/comment/label/milestone bodies, and ObjectId params.
17. Issue/PR state endpoints toggle → accept an explicit `{ state }`. If the body has no state, keep the current toggle behaviour, so the contract is unchanged.
18. Reviews: validate `state`, forbid self-approval, no self-notification.
19. Star is not atomic → use upsert/delete with a counter computed from the result.
20. `viewsCount` is incremented on every API call, writes included → increment only on the repo GET.
21. Repo delete leaves orphans (issues, PRs, comments, labels, milestones, counters, notifications) → cascade.
22. Starred-repos list leaks private repos; private issue counts leak through search → filter at query time.
23. Labels: a missing `color` returns 500; milestone numbering is racy → validate input and use the counter.
24. Binary uploads in AddFile are corrupted (`readAsText`) → detect binary files and reject them with a clear message for now (binary storage would be a storage-layer decision).
25. Real-time events are not sent for star and follow; there are no repo-room events → see the Socket.IO plan below.
26. README has merge-conflict markers and overstated claims → rewrite it truthfully at the end.

### P2

27. **11,213 `server/node_modules` files are tracked in git** → `git rm -r --cached server/node_modules` (files stay on disk; repo history unchanged). *This rewrites what the repo tracks, so I'll ask before doing it.*
28. Stale `client/tsconfig.app.json` / `tsconfig.node.json` from the Vite template → remove, or fix to match.
29. `user.contributions` is never written → compute contributions from commits, issues and PRs by day (aggregation), so no stored field is needed.

### Socket.IO plan (additive; existing events unchanged)

Keep `notification:new` and `notification:unread_count` exactly as they are. Add authorized repo rooms and these server-emitted events, all scoped to `repo:<id>`:

- `issue:created`, `issue:updated`, `issue:comment`
- `pr:created`, `pr:updated`, `pr:merged`, `pr:review`, `pr:comment`
- `repo:push` (file commit or branch change)

The client joins the room on repo pages and invalidates the matching TanStack Query caches. Together with the existing two, that gives ten event types, which makes the "8+" claim true and keeps it tested.

### Testing plan

- Server: Jest + supertest against the **local MongoDB, database `gitforge_test`** (decision in Phase 1: `mongodb-memory-server` would download a ~600 MB mongod binary; the helpers refuse to run unless the DB name ends in `_test`, so the real DB is never touched; override with `MONGODB_URI`). Cover auth (register, login, refresh rotation, logout), the permission matrix for every write route (anonymous / stranger / reader / writer / owner), each bug above as a regression test, file tree nesting, fork, rename, and socket room authorization (via `socket.io-client`).
- Client: Vitest + Testing Library for the API refresh interceptor, auth bootstrap, and key form validation. The Phase 2 visual check is done in the browser at 375 / 768 / 1280 widths in both themes.
- Lint: ESLint 9 flat config with `typescript-eslint` for the server and `typescript-eslint` + `react-hooks` for the client. Or wire up the existing oxlint config, which is faster; I'll pick ESLint unless you prefer oxlint.

## Phase 1 log (done 2026-12-09)

**Permissions.** `services/permission.service.ts` resolves `none < read < triage < write < admin < owner` (site admins get `admin`; archived repos are read-only) and `middlewares/repoAccess.middleware.ts` applies it to every repo, issue and PR route. Issue authors can edit their own issue, close it and comment; labels, assignees and milestones need triage; files, branches, labels/milestones and merge need write; settings and collaborators need admin; delete needs owner.

**Validation.** Zod schemas in `validators/` for every write endpoint (paths, branch names, 1 MB content, 72-char commit summary, bodies, colours, ObjectIds).

**Fixed (each has a regression test in `server/tests`):** items 1–14 and 16–25 above, plus:
- PR merge now actually merges (3-way per file, using a `BranchBase` snapshot recorded at branch creation; conflicts return 409 and change nothing).
- PR creation validates branches, rejects duplicates and empty diffs, and computes real stats (Myers line diff in `utils/diff.ts`).
- Refresh tokens: hashed, `jti`, capped at 10, reuse of a consumed token revokes every session. A **60-second grace window** lets a second tab present a just-rotated token without being treated as theft (it gets 401 "retry" and the client retries once).
- Admins can't ban, demote or delete themselves; deleting a user or repo cascades.
- Search: escaped, users never expose email, private issues are filtered before counting; search now honours the signed-in user (it ignored auth before).
- Contributions are computed from commits, issues and PRs.
- Disallowed CORS origins get 403 instead of a 500 with a logged stack.
- The `files` collection had a text index on `content` that nothing used and that rejected files whose `language` (e.g. "Markdown") isn't a MongoDB text-search language. Removed from the schema.

**Client.**
- Access token in memory only; the session is restored from the httpOnly refresh cookie on load. Protected routes wait for the restore, and login returns to `?next=`.
- New `/:owner/:repo/blob/<branch>/<path>` file viewer.
- The tree view follows folders, with a breadcrumb and a branch switcher; branch names may contain `/` (`utils/ref.ts`).
- Add-file page edits existing files (`?path=`), pre-fills folders (`?dir=`) and rejects binaries and files over 1 MB.
- Controls are driven by the server's `permissions` object.
- Repo pages join the repo's socket room and refresh on live events.
- The Clone box no longer offers a fake `.git` URL.

**Checked in the browser** (isolated stack): sign-up, then a full reload restores the session; nested tree; blob view on branch `feature/x`; edit mode loads the file.

**Not checked in the browser yet:** live updates between two browser windows (covered by `tests/socket.test.ts` on the server side), avatar upload UI, merge UI.

### Database indexes (applied 2026-12-09, approved by you)

Existing databases keep the old indexes. On the `gitforge` DB the `repositories` text index uses the default `language_override: "language"`, so **creating a repository fails** ("language override unsupported: Markdown") until the indexes are synced. `npm run db:sync-indexes` (in `server/`) prints what would change; `npm run db:sync-indexes -- --apply` applies it. Only indexes change; no documents are touched. **Applied to `gitforge` on 2026-12-09**; a follow-up dry run reports nothing to change. The `Organization` model declared its `name` index twice (unique on the field, plain via `schema.index`), which blocked the sync; the duplicate declaration was removed. What changed:
- `repositories`: drop and recreate the text index with `language_override` fixed.
- `files`: drop `content_text`.
- `organizations` and `teams`: create missing indexes.

Any other existing database (staging, a teammate's machine) needs the same `npm run db:sync-indexes -- --apply` once.

### API changes (for anyone calling the API directly)

Breaking (deliberate, for security or correctness):
- Private repos return **404** (not 403) to users without access, so their existence isn't revealed.
- Validation failures return **422** with `errors[]`.
- `PATCH /settings` rejects unknown fields.
- Opening a PR needs two existing, different branches with a non-empty diff (400) and no other open PR for the same pair (409).
- Commit summary ≤ 72 characters; file content ≤ 1 MB, text only.
- Writes that used to work for any signed-in user now need the right role (403).

Additive:
- `permissions` on the repo, issue and PR GETs.
- `counts {open, closed}` on issue lists.
- Collaborator endpoints (`GET`/`PUT /:owner/:repo/collaborators`, `DELETE .../collaborators/:username`).
- Explicit `{state}` on the state endpoints; no body still toggles.
- Socket events listed below; an optional ack on `repository:join`, which also accepts `owner/name`.
- `GET /search` now uses the token if one is sent.

## Phase 2 log (done 2026-12-09)

**Skills.** impeccable and emil-design-eng were used. **design-taste-frontend is not installed** in this project (not in `.claude/skills` and not offered by the harness), so it could not be loaded. impeccable's shipped reviewer and documenter agents aren't installed either; its documented fallback ran instead (a fresh agent following `reference/degraded/finish-reviewer.md`).

**System**
- Tokens: `client/src/styles/tokens.css` holds OKLCH triplets for light and dark; Tailwind reads them via `oklch(var(--x) / <alpha-value>)`, so every existing class name kept working and the whole app re-skinned at once. Contrast for every text/background pair was checked to WCAG AA.
- Fonts: Hanken Grotesk (UI) and JetBrains Mono (code), self-hosted with `@fontsource-variable`, so there are no Google Fonts requests. Instrument Sans and Fraunces were rejected as overused defaults.
- Theme: system, light or dark, chosen in the navbar and stored in `localStorage` (`gitforge-theme`); applied before first paint, so there is no flash.
- Motion: one signature, the history rail drawing in once. Buttons press to 0.97, and menus grow from their trigger. Page and list entrance fades were removed (seen too often to earn motion). `prefers-reduced-motion` turns animation off, and framer respects it (`MotionConfig reducedMotion="user"`).
- Tree motif: the history rail (home, sign-in aside), breadcrumbs as connected nodes (`PathRail`), the active tab marked with a node, conversations hanging off one rail (`Timeline`), empty states drawn as a rail whose next node is still open, and the 404 page as a branch that leads nowhere. Contribution cells use a moss "growth" scale.

**Structure**
- `RepoLayout` gives every repository page one header (path rail, Share/Fork/Star, tab rail with open counts). The repo routes are now nested under it; URLs are unchanged.
- New signed-out home page at `/`, with truthful copy (it says git clone/push aren't available). Signed-in people still get their dashboard at `/`.
- Accessible form fields (`TextField`: label, hint, error, `aria-invalid`/`aria-describedby`, password reveal), a skip link, a single `main` landmark per page, and keyboard-dismissable menus (`useDismiss`: Escape or outside click, focus returns to the trigger).

**Behaviour changes and bugs fixed along the way**
- **Sign-up now signs you straight in.** The server already started a session on register, but the page said "check your email", and no email is sent without SMTP. Email verification is still available where SMTP is set up.
- Queries made while the session was being restored were cached as anonymous: a starred repo showed as unstarred. All queries now refetch when the signed-in user changes.
- A rate-limited (429) or failed session refresh no longer signs you out; only a 401/403 does. Session restore retries twice on transient errors. A repository that fails to load for a reason other than 404/403 now says so (with "Try again") instead of "Repository not found".
- **Global rate limit default raised from 100 to 1000 requests per 15 minutes.** One repository page makes about 7 requests, so 100 locked people out after a couple of minutes of normal browsing. The stricter auth, email and search limits are unchanged. **Your `server/.env` sets `RATE_LIMIT_MAX` itself; raise it there too** (I didn't open or edit that file).
- Default avatars are now generated locally (initials monogram). They used to come from `ui-avatars.com`, which sent every displayed username to a third party. The unused server-side copy of that helper was removed.
- Issue and PR pages use the server's `permissions` (edit, triage, merge, review, close) instead of comparing usernames. Issues can be closed as "completed" or "not planned", and titles and labels edited by people allowed to.
- Issues list: label filter, sort, search, pagination and real open/closed counts, all kept in the URL. PR list: open/merged/closed counts and pagination.
- Profile: removed "pinned repositories" placeholders that showed loading skeletons forever; made "Find a repository" actually filter; the Following tab no longer says "No followers yet"; tabs follow the URL.
- Repo settings: removed the "Wiki" toggle (there is no wiki). The stored field is untouched.
- Contribution graph: labels lined up with the cells, empty days visible in dark mode, scrolled to the current week on narrow screens, with a screen-reader summary.
- "Mark all read" in the notification bell now calls the server (it only changed local state before).

**Checks:** client `eslint` 0 errors (9 warnings, older `any` types and one hook dependency), `tsc` clean, `vitest` 6/6, `vite build` OK. Server `eslint` 0 errors, `tsc` clean, `jest` 111/111. Browser: checked at 375, 768 and 1280 wide, light and dark, against a seeded throwaway database (`gitforge_e2e_test`), including a real merge, the issue state flow, empty and error states, and the 429 recovery. impeccable's detector: no findings.

**Finish review.** The fallback reviewer first returned "recapture": the first screenshots were signed out, dark only, and still showed the dev tools button. Its second pass returned "fix", with seven material issues. All seven were fixed:
1. The direction contract had claimed a seed was rolled. It now says honestly that the composition roll was skipped (the visual world was pinned by your brief and this plan, but the home page layout was my call).
2. The history rail was nearly invisible in dark mode. It now rests fully drawn, draws in only when motion is allowed, and its trunk uses a stronger stroke.
3. The unread badge covered the bell. It now sits off its corner.
4. On phones the dashboard opened on the contribution graph. It now opens on your repositories.
5. The language bar used loud third-party language colours. It now uses copper steps, with legend dots that match each segment.
6. The breadcrumb connector was invisible.
7. "Repository not found" was a dead end. It now has the rail, plus links to your dashboard, the owner's profile and Explore.

Review screenshots live in `.impeccable/review/` (not committed). DESIGN.md and `.impeccable/design.json` document the system.

**Palette change (your request, after the review).** The copper accent is now jade green (hue 160), and the neutrals moved from a warm orange-brown undertone to blue-green (hue 200 in light mode, 210 in dark). The open/success green moved slightly yellower (hue 138), so it doesn't blend into the accent. Default avatars, the favicon and the browser theme colour follow the new palette. Every text pair still passes WCAG AA in both themes: lowest 4.91:1 in light and 4.97:1 in dark. The design direction table below still describes the original copper world as it was planned; DESIGN.md is current.

**Home page rebuild and font change (your request, with a reference image).** The font is now Plus Jakarta Sans. The signed-out home page was rebuilt as a dark stage with a three.js commit tree that reacts to the pointer, numbered steps that light parts of the tree, a feature marquee, a scroll-driven rail and 3D tilt cards. App-wide, buttons became pills and cards lift on hover. three.js and @react-three/fiber are new dependencies, loaded only on the home page (about 250 kB gzipped). See DESIGN.md, "Home page".

**Home page, second pass (your request, with Render and Supabase as references).**
- Headings use Archivo uppercase (your reference image), with "Merge it." slanted, and section headings are smaller.
- The logo is now an arrow with a branch merging into it.
- The signed-out home page is black with green accents in both themes. Navbar and search blend into it.
- The hero's rounded corners square off as you scroll.
- There is a Render-style "how it works" with a pinned window that changes per step (code, branch, PR, review, merge), and Supabase-style feature cards with six small 3D models.

**3D and app pages (your request: "more real, more professional").**
- All 3D models now use studio reflections, chrome, lacquer, glass and gold materials, lit cores with halos, and contact shadows.
- The dark theme uses the home page's black-green and is the default for new visitors.
- The dashboard and repository pages use the Archivo display headings.

**Heading font (your call: "use the font you think best").** Headings now use Inter Tight, a clean Helvetica-style grotesk closest to your "LOYALTY. BETRAYAL. POWER." reference, at bold weight with tight spacing. Archivo was removed.

**Still open from the redesign:** the file view's syntax highlighter is a 230 kB gzipped chunk, loaded only on file pages. (The PR "Files changed" diff is done; see Phase 3.)

## Phase 3 scope (what I will and won't build)

### Phase 3 log, part 1: diffs, compare and history (2026-12-10)

**Built and tested:**
- **Line diffs.** `server/src/utils/diff.ts` gains `buildHunks` (3 lines of context; nearby changes join one hunk) and `filePatch` (counts plus hunks, within limits).
  - Patches are skipped above 1 MB of input, or above 5,000 hunk lines / 400 kB of hunk text. The counts are still given and the UI says "too large to show".
  - Files stored as base64 are reported as binary.
- **Per-commit diffs from now on.** This is an additive change: new commits store `files[].hunks` (or `files[].omitted`). It covers file edits, deletes, the initial README and merge commits.
  - Commits made before this have no hunks. The commit page says their line changes weren't recorded and shows the counts.
  - No data was migrated or rewritten.
- **Branch compare.** `diffBranches` reuses the 3-way merge planner.
  - For every file the merge would apply, the base branch's copy equals the fork point, so the diff is exactly the branch's change. Files changed on the base branch alone never show as reverts.
  - Files changed on both branches are flagged as conflicts and diffed against the base branch as it is now. The UI says so.
  - Commits listed are those on the head branch since it forked from (or last merged into) another branch.
- **New read-only endpoints.** All use the existing read-access rules, so private repos answer 404:
  - `GET /api/repositories/:owner/:repo/commits/:sha`: one commit with hunks. Accepts a full or unambiguous short sha.
  - `GET /api/repositories/:owner/:repo/compare?base=&head=`
  - `GET /api/repositories/:owner/:repo/pulls/:number/files`: live branch diff for open or closed PRs. Merged PRs show the merge commit's recorded diff.
- **API change.** `GET …/commits` (list) now leaves out `files[].hunks` to keep the list light. Nothing else in the existing API contracts changed.
- **Client.**
  - A shared unified `DiffView`: jump list, collapsible sticky file headers, two line-number gutters, and screen-reader labels for added and removed lines. Large and deleted files start collapsed.
  - The PR page gets "Commits" and "Files changed" tabs.
  - "Open a pull request" shows "Able to merge" or "Can't merge automatically", the commits and the full diff before you submit. It accepts `?base=&head=`.
  - New pages: `/:owner/:repo/commits/<branch>` (history, 30 per page, grouped by day) and `/:owner/:repo/commit/:sha`.
  - The code page links its latest commit and commit count there.
- **Tests.** 12 new tests (5 unit, 7 API): hunk numbering and joining, size limits, commit by full or short sha, legacy commits, compare excluding base-only changes, conflict flagging, PR files before and after merge. Server suite: 124/124.

**Found while testing:** the blank-page `insertBefore`/`removeChild` errors seen during earlier screenshot sessions came from my screenshot script removing the React Query devtools element from the DOM. Hiding it with CSS instead produces no errors. It was never an app bug.

### Phase 3 log, part 2: collaboration (2026-12-10)

**Built and tested** (server suite 136/136, 12 new API tests in `server/tests/collab.test.ts`):

- **Branches.**
  - The branch menu now offers "Create branch *name* from *current*" when you type a name that doesn't exist yet (write access). The name is checked with the same rules the server uses.
  - New `/:owner/:repo/branches` page: each branch with its latest commit, any open pull request from it, a Compare link, a create form (pick the starting branch) and delete with confirmation.
  - New `GET …/branches`.
  - **Behaviour change:** deleting a branch that an open pull request uses (as head or base) now returns 409 "Pull request #N is still open on this branch. Merge or close it first." Before, the delete went through and left the pull request unable to show or merge its changes.
- **Collaborators.**
  - Repository settings has a Collaborators section: add by username with a role, change a role, remove. It uses the existing endpoints, and each role is explained in plain words.
  - Settings also gains a default-branch picker (the API already supported it).
  - The Archive button, which did nothing, now archives and unarchives through the existing `isArchived` setting.
- **Labels.**
  - New `/labels` page: create, edit (name, colour, description, live preview) and delete with confirmation.
  - New `PATCH` / `DELETE …/issues/labels/:labelId`. Deleting a label removes it from every issue and pull request that had it.
  - The label list now includes `openIssues` (additive).
- **Milestones.**
  - New `/milestones` page: open and closed tabs, due date (past-due shown in red), progress bar, links to the milestone's open and closed issues, and edit, close, reopen and delete.
  - New `PATCH` / `DELETE …/issues/milestones/:number`, and `?state=` on the list.
  - Issue counts are now worked out on each request: the stored counters were never kept up to date. Deleting a milestone keeps its issues, just without a milestone.
  - The issue page sidebar has a milestone picker (triage access), and the issue list has a milestone filter.
  - The issue list now includes the milestone's title. Before, it sent only the id, so rows showed a stray "·".
- **Line comments on pull requests.**
  - Hover a line in "Files changed" and press +, or tab to the button, to comment on it. Comments thread, and anyone who can comment can reply.
  - The server checks that the line is part of the pull request's current diff (422 if not) and stores up to four lines of context.
  - Replies (`replyTo`) join the first comment's thread and copy its anchor.
  - When the branch changes so the line no longer matches, the thread moves to "on lines that have changed since" under that file, shown with its original context.
  - The conversation tab shows each thread with its context and a "View in files" button.
  - The existing `path` / `line` / `side` fields are used. Sending `path` without `line` is now rejected (422); before, it was stored as a broken anchor.
- **Activity.**
  - New `Event` collection, written as things happen:
    - repository created or forked;
    - push;
    - branch created or deleted;
    - issue opened, closed or reopened;
    - pull request opened, merged, closed or reopened;
    - starred.
  - Writing an event never fails the request.
  - Feeds:
    - `GET …/:repo/activity` (repository page sidebar, plus a full page);
    - `GET /users/:username/activity` (profile overview);
    - `GET /users/me/feed` (dashboard: people you follow, plus others' actions in your repositories).
  - Private repositories are filtered for the viewer, and deleting a repository deletes its events.
  - **Nothing is backfilled**, so feeds start empty for older repositories.

**Found while testing:**
- Creating a branch whose name contains "/" briefly read the address as branch plus folder, which caused two 404s before it settled. Fixed by adding the branch to the cache before navigating.
- The global dark-mode rule that makes the top navbar translucent also matched the diff's sticky file headers, so code showed through them. It is now limited to the top navbar.
- The browser console showed two 500 responses while I was restarting the test API server. I couldn't reproduce them afterwards: a full walk-through of every new page and action logged no 5xx.

**Not built** (still open, needs a decision or more infrastructure):
- Review summaries that batch several line comments into one "Request changes" review.
- Editing and deleting comments.
- Activity for comments, reviews and collaborator changes.
- Backfilling the feed from existing commits, issues and pull requests.

**P1 (planned):** branch switcher and branch management UI; commit history; **per-commit diffs from now on** (additive `changes[].before/after` or a unified patch stored on new commits); **branch compare + PR Files-changed** (diff of branch snapshots); **real PR merge** (apply head files to base, with conflict detection using a fork-point snapshot recorded at branch creation); PR review comments anchored to diff lines; labels and milestones UI and filters; repo collaborators (invite by username, set permission); repo settings; issue/PR search and filters; activity feed (new `Event` collection written alongside existing actions); profile contributions.

**P2 (if time allows):** releases/tags (tag = named snapshot of a branch's file set), Download ZIP, outgoing webhooks (HMAC-signed, with a delivery log), organizations (the model exists; needs routes, membership and ownership of repos).

**Out of scope, documented only:**
- *git clone/push over HTTP/SSH* would need bare repos on disk per repository, `git` on the server, smart-HTTP (`git-upload-pack` / `git-receive-pack`) behind auth, a one-way migration of the Mongo snapshots into real commits, and then making git the source of truth. That replaces the storage layer.
- *CI runners* would need a job queue, isolated executors (containers), log streaming, and secrets management.

I will not claim GitHub parity anywhere in the UI or README.

## Phase 4 log: releases, webhooks, README (2026-12-10)

Your brief has no Phase 4, so I took it to mean Phase 3's P2 list (organizations, webhooks, releases/tags) plus the README rewrite (item 26). Server suite: 155/155, including 19 new tests in `tests/releases.test.ts` and `tests/webhooks.test.ts`.

**Tags and releases**
- **Storage.** A tag records its commit, source branch, tagger and message in `Repository.tags`. That field already existed and was unused; the new subfields are additive. Creating a tag copies the branch's files into the `File` collection under the internal branch key `tag:<name>`. ":" can't appear in a branch name, so these keys never clash with a real branch, and every write route rejects them.
  - Cost: one copy of the files per tag.
  - Benefit: the code at a tag stays browsable after the branch changes.
- **Reading at a tag.** Wherever a branch name is accepted for reading (`files`, `file`, `commits`), a tag name now works too (additive). A tag's history is its source branch up to the tagged commit.
  - If a branch and a tag share a name, the branch wins. Creating either with the other's name is refused (409).
- **Endpoints.**
  - `GET/POST …/tags` and `DELETE …/tags/:tag`. A tag that has a release can't be deleted (409).
  - `GET/POST …/releases`, and `GET/PATCH/DELETE …/releases/:tag`.
- **Releases.**
  - A release can create its tag from a chosen branch in the same step.
  - Drafts are visible only to people with write access.
  - The newest published release that isn't a pre-release is marked Latest.
  - Deleting a release keeps its tag.
  - Publishing (directly, or by publishing a draft) records a `release_published` activity event, which is a new event type.
- **Downloads.** `GET …/archive?ref=` returns a ZIP of a branch or tag. It's built in memory by a small zip writer (`buildZip`, stored and deflate) with no new dependency. The limit is 50 MB.
  - Tested by unzipping the output and checking CRCs.
  - In the browser, the client fetches it with the session token so private repositories work.
- **Forks** copy branch files only, not tag copies.
- **Deleting a repository** also deletes its releases, webhooks and deliveries.
- **UI.**
  - New pages: Releases, a single release, Tags, and new/edit release (Write and Preview tabs; Enter never publishes).
  - The repository sidebar shows the latest release.
  - The branch menu lists tags.
  - Viewing files at a tag shows a "frozen snapshot" note and hides Add file, Edit and Delete.
  - The code view has a ZIP button.

**Webhooks** (admin only: `…/hooks`, with `/deliveries`, `/pings` and `/deliveries/:id/attempts`)
- **Events.** push, branch, issues, pull_request, release, star and fork, plus ping.
  - They are sent from `recordEvent`, so anything that appears in the activity feed can reach a webhook, and nothing else needs wiring.
  - A fork is reported to the repository that was forked.
- **Delivery.**
  - Runs in the background and never delays or fails the request that caused it. `flushWebhooks()` lets tests wait for it.
  - Headers: `X-GitForge-Event`, `-Delivery`, `-Hook-ID`, and `-Signature-256` (HMAC SHA-256) when a secret is set.
  - The newest 50 deliveries per webhook are kept, with request and response (response cut at 4 KB). Any of them can be redelivered.
  - Each delivery is attempted once, with a 10 s timeout and no redirects.
- **Secrets** are stored so deliveries can be signed. They are never returned by the API (`hasSecret` only) and can be replaced or cleared.
- **Network safety (SSRF).** The URL is checked when saved, then again after DNS on every delivery, through a custom `lookup`. Refused: loopback, private networks, link-local and metadata addresses, carrier NAT, multicast, reserved ranges, and IPv4-mapped IPv6 forms of these. `WEBHOOK_ALLOW_PRIVATE=true` lifts the check for local development. It's set in `.claude/launch.json` for the browser-test server and is off by default.
- **No new infrastructure:** no queue and no worker. This means a delivery is lost if the server restarts while it is in flight, and failed deliveries are not retried automatically. Production would want a persistent job queue for that, which is your call.
- **UI:** a Settings → Webhooks section to add, edit, pause and delete webhooks, see each one's last result, open its delivery log (request headers and body, response), send a test ping, and redeliver.

**README** rewritten.
- Removed the merge-conflict markers.
- Every feature claim was checked against the code. For example, "Watch" had a counter but no endpoint, so it wasn't claimed (it works now: see the follow-up below), and the Monaco editor isn't used.
- Says plainly that this is not git-backed, and what clone/push, CI runners and organizations would need.
- Corrects the API paths (`/api/repositories`, not `/api/repos`).
- Documents the webhook format, with a safe signature check.
- Says the Docker setup was not re-run in this round.

**Organizations: not built; waiting on you.** It's a real product decision, not polish:
- Repositories would need an owner that can be a user *or* an organization. Every `:owner/:repo` lookup, the permission service, the create-repository form, profile pages and search would change.
- Org roles (owner and member) would need to feed into repository permissions, alongside the existing per-repository collaborators.
- The `Organization` model exists. Its `teams`, `plan` and `billing_manager` fields would stay unused.
- Rough size: as big as Phase 3 part 2.

**Behaviour changes to note**
- Branch create now returns 409 when a tag has that name.
- Activity feeds can include `release_published` events. Clients that switch on the type should handle unknown types; the bundled client does.

## Follow-up: deploy setup for Vercel + Render (2026-12-11)

- **`client/vercel.json`:** Vite build, `/api` and `/uploads` forwarded to Render (the address is a placeholder to replace), every other path served `index.html`, and long caching for hashed assets.
- **`render.yaml`:** a Blueprint for the API.
  - Builds with dev dependencies (`npm ci --include=dev`), because TypeScript is one and `NODE_ENV` is production. Starts with `npm start`, with `/api/health` as the health check, on Node 24.
  - Signing keys are generated by Render. Secrets are asked for at setup.
  - `REQUIRE_EMAIL_VERIFICATION=true`, `TRUST_PROXY=2`.
- **Client:**
  - Avatar and upload URLs are relative. They fell back to `http://localhost:5000`, which would have broken images in production.
  - Live updates connect to `VITE_SOCKET_URL` when set, because Vercel can't forward WebSockets; otherwise they connect to the same address as before.
  - The Docker nginx config now also forwards `/uploads`.
- **Server:** `TRUST_PROXY` (default `1`, as before) sets how many proxies are trusted for the visitor's address. Behind Vercel and Render it's 2, otherwise rate limits would count Vercel's addresses instead of visitors'.
- **Node:** `engines` is `>=22` in both packages; Node 20 reached end of life in April 2026. The Dockerfiles moved from Node 20 to 24.
- **Checked locally, as production would run:**
  - The server built and started with `npm start` in production mode and passed its health check.
  - The site was built with `VITE_SOCKET_URL` set and served with the same forwarding as `vercel.json`. A deep link loaded, data and the sign-in cookie refresh went through the forwarding, and a live notification arrived over a direct connection to the server's own address. The test user and issue were removed afterwards.
  - A clean `npm ci` of the client works without `--legacy-peer-deps` (the README said otherwise).
- **Not checked:** an actual Vercel or Render deployment (needs your accounts), the exact proxy headers there (`TRUST_PROXY=2` follows how both document forwarding), or Gmail sending (the local credentials are rejected).

## Follow-up: ready for open sign-up (2026-12-11)

The app is meant to be open to anyone, so new accounts can be required to confirm their email address first.

- **`REQUIRE_EMAIL_VERIFICATION=true`** (default `false`, so nothing changes until it's set):
  - An unconfirmed account can read everything, but every create or change request gets `403` with `errors: [{ code: 'EMAIL_NOT_VERIFIED' }]`.
  - Exceptions: `/api/auth/*` (log out, resend the link, change password) and notifications.
  - Admins are exempt, so the people running a deployment can't lock themselves out.
  - The check lives in `authenticate`, so it covers every route that needs sign-in.
- **The server won't start in production with the requirement on and SMTP missing,** because no account could ever confirm. Production without SMTP also logs a warning.
- **`GET /api/config`** (new, public) returns `{ emailVerificationRequired }`.
- **Banner:** when verification is required and the account isn't confirmed, a banner under the navbar explains why and offers "Resend email". It disappears after the link is used, including in a tab that was already open (it re-checks when you come back to the tab). The verify page offers "Continue" instead of "Continue to Login" when you're already signed in.
- **Email failures are no longer hidden.** `sendMail` now reports whether the email went out, and resend returns `502` ("We couldn't send the email right now") instead of claiming success. Sign-up still succeeds when the email fails. In development the verification link is printed in the server log.
- **Found while testing:** the SMTP settings in the local `server/.env` are rejected by Gmail ("Username and Password not accepted"), so no emails have been going out. Gmail needs an app password.
- **Tests:** `server/tests/verification.test.ts` (7). Checked in the browser with the requirement on: the banner, a refused issue with the message shown in the form, resend reporting the Gmail failure, the link printed in the log, verifying, the banner going away, and writing working afterwards. The test account and settings were put back afterwards.

## Follow-up: smaller file page, lint warnings, Docker files (2026-12-11)

- **Syntax highlighter:** the file page loaded react-syntax-highlighter's full Prism build (~300 languages). It now loads the light build with just the 21 grammars the language map can return. The file page's script went from 231.9 kB to 39.0 kB gzipped. Files in other languages still show as plain text, as before. Checked: a TypeScript file in the browser (tokens and line numbers), and that all 21 grammars load and highlight.
- **Lint:** client 9 → 0 warnings, server 16 → 0, all by giving real types to things typed as `any`, with no change in behaviour. One fix is behavioural: the new pull request page picked its branches again on every refetch of the repository (after a push, for example), overwriting what you'd chosen. It now picks them once per repository.
- **Docker:**
  - Added `.dockerignore` files. Without them, `COPY . .` put host `node_modules` (native binaries for the wrong OS) and `server/.env` (secrets) into the images.
  - nginx now accepts 10 MB request bodies, matching the API. Its 1 MB default would have refused larger file edits and avatar uploads.
  - The images were **not** built or run: Docker Desktop wasn't running. Compose also publishes ports 27017 and 5000, which clash with a local MongoDB and dev server.
  - `scripts/mongo-init.js` is empty and harmless.

## Follow-up: removed the Monaco editor package (2026-12-11)

- `@monaco-editor/react` was installed but never imported: file editing uses a plain textarea. Removed it from `client/package.json` and the lockfile; that also removed the packages only it brought in: `@monaco-editor/loader`, `monaco-editor`, `state-local`, and `dompurify`, `marked` and `@types/trusted-types` (dependencies of `monaco-editor`; the app renders Markdown with a different library).
- `vite.config.ts` no longer reserves an `editor` chunk for it. That chunk held none of Monaco's code (only a re-import of the query chunk), so the app downloads the same amount as before. The gain is a smaller install and one less unused dependency to keep updated.
- Checked: type-check and build, lint (same warnings, no errors), and the client unit tests.

## Follow-up: watching repositories (2026-12-10)

- **Watch works.** The repository header has a Watch button next to Star. It shows "Watching" when on, and updates the count right away (rolled back if the request fails). Starting to watch shows one message saying what you'll be notified about.
- **API, additive:** `POST /repositories/:owner/:repo/watch` toggles and returns `{ watching, watchersCount }`. `GET /repositories/:owner/:repo` now also returns `isWatching`. It uses the existing `Watch` model and `watchersCount` field; there's no migration.
- **What watchers hear about:** new issues, new pull requests, merged pull requests, and releases when they're published (not drafts). Comments, pushes and reviews are left out on purpose, so watching stays quiet enough to keep on.
- **No doubles:** the person who acted is skipped. So is anyone already notified about the same thing: the repository's owners for new issues and pull requests, and the author for a merge. Watchers who've lost access to a private repository, and banned users, are skipped too. A failure while notifying watchers is logged and never fails the action itself.
- **Not built:** GitHub's finer watch levels ("Participating", "Custom", "Ignore"), a list of watchers, and a "Watching" list on your profile. The model's `subscription` field leaves room for levels later.
- **Tests:** `server/tests/watch.test.ts` (7 tests) covers toggling, the count under two simultaneous clicks, private repositories, each notification, skipping duplicates, drafts, and lost access. Checked in the browser on the test app: watch, unwatch, the count in the header and sidebar, the message, and that it persists after a reload.

## Follow-up: merge confirmation (2026-12-10)

- **Merging now takes two steps.** "Merge pull request" opens a confirmation inside the merge box. It says what will happen: one merge commit on the base branch, bringing in N commits (+additions −deletions across F files) from the head branch, with no undo in GitForge. It repeats a "changes requested" warning, or notes that no one has approved yet. "Confirm merge" gets keyboard focus; Escape or Cancel closes it and puts focus back on "Merge pull request".
- **The merge-method picker is gone.** "Squash and merge" and "Rebase and merge" did the same as "Create a merge commit": the server always makes one merge commit and only recorded the chosen name. Offering them implied behaviour that doesn't exist. The API still accepts `mergeMethod`, so callers don't break. Real squash or rebase would need new merge logic on the server.
- **Checked in the browser** on an open PR: the confirmation text, focus, Escape, Cancel, and Enter on the merge button. No merge request was sent until confirming. The merge itself is unchanged and covered by the server tests.

## Phase 5 log: organizations (2026-12-10)

You approved building organizations. Server suite: 171/171, including 16 new tests in `tests/orgs.test.ts`.

**What it does**
- **Creating an organization** (`/organizations/new`, also in the New menu): its name comes from the same pool as usernames, so `/<name>` always means one thing. Signing up checks organization names too, and app paths such as `explore` and `settings` are reserved.
- **Roles:**
  - **Owners** have owner rights on every repository the organization owns, and manage its profile, people and settings. An organization always keeps at least one owner: the last one can't be demoted, removed or leave.
  - **Members** get the organization's *base permission* in all its repositories (none, read, triage, write or admin; read by default). A repository's own collaborator role can raise that, never lower it.
  - Members can leave. Owners add people directly, and the person gets a notification. There is no invitation to accept.
- **Repositories:**
  - Create one in an organization from the owner picker on the create form (owners always can; members only if "Members can create repositories" is on).
  - Or transfer one in from its Settings → Danger zone. Transfer goes to your own account or to an organization you can create repositories in, and needs the repository's name typed to confirm. Issues, PRs, releases and webhooks move with it, because they hang off the repository's id. The old URL stops working: there are no redirects.
- **Deleting** an organization is refused while it still owns repositories, so nothing is lost by accident.
- **Visibility:** private repositories of organizations you belong to appear in your dashboard, feeds, starred lists, contribution graph and issue search, and live-update rooms admit you. If the base permission is "none", members see only public repositories plus those they collaborate on.
- **Notifications** about a repository's new issues, pull requests and stars go to the organization's owners.
- **Pages:**
  - `/<org>` shows the organization: a header, plus Repositories, People and (owners only) Settings tabs. The client tries the user first and falls back to the organization.
  - User profiles list their organizations.
- **Admin:** deleting a user removes them from their organizations. An organization left without owners promotes its longest-standing member. An empty organization with no repositories is deleted.

**API (all additive)**
- `GET/POST /api/orgs`, `GET/PATCH/DELETE /api/orgs/:org`, `GET /api/orgs/:org/members`, `PUT/DELETE /api/orgs/:org/members/:username`, `GET /api/orgs/:org/repositories`, `GET /api/users/:username/organizations`.
- `POST /api/repositories` takes an optional `owner`. `POST /api/repositories/:owner/:repo/transfer {newOwner}` is owner-only.
- `Organization` gains `username` (mirrors `name`, so a populated repository owner always has `owner.username`), `defaultRepoPermission` and `membersCanCreateRepos`. The new unique index on `username` is sparse, so organizations created before this change don't block it.
- New notification type: `organization`.

**Behaviour changes to note**
- `visibleRepoFilter()` in `activity.service.ts` is now `async`; every in-repo caller was updated.
- Sign-up now refuses a username an organization already has (409, "Username already taken").

**Bug fixed on the way:** choosing *Private* on the create-repository form silently blocked submitting. The form library ignores `setValueAs` on radio buttons, so the form got the string "true", failed validation and showed nothing. Private repositories couldn't be created from the UI at all. The radios now set a real true/false value.

**Checked in the browser:**
- creating an organization: an invalid name is caught inline, and a name a user already has is refused by the server;
- adding a member, and the refusal when the last owner tries to demote themselves;
- creating a private repository in the organization, then transferring it to a personal account;
- the Organizations section on a profile;
- the People tab at phone width (no sideways scroll).

The test DB `gitforge_e2e_test` now has an organization `birdwatch` (mira as owner, jon as member) and `mira/raptor-map`.

**Not built:** teams (the `Team` model and `Organization.teams` stay unused), organization avatars (the generated initials avatar is used), invitations, transfer redirects, and organization billing/plans.

## Design direction (Phase 2)

**Mode:** Operate. People come here to get work done, so precision beats spectacle. The brand lives in details, not decoration. The current UI is a near-copy of GitHub's dark theme (`#0d1117`, blue accent, green primary button). That look is treated as the thing to move away from, while GitHub's *conventions* (open = green, merged = purple, closed = red, URL structure) stay, because users rely on them.

**Concept: "rings and roots".** Version control *is* a tree: history grows outward from a root, branches split and rejoin. The motif shows up only where it carries meaning:

- **Commit / branch graph:** branches drawn as calm, slightly organic rails (rounded joins, not hard right angles), with commits as nodes. This is the hero of the motif.
- **Navigation:** the repo breadcrumb `owner / repo / src / file.ts` drawn as connected nodes on a thin rail; the active sidebar/tab item marked by a small node on a rail rather than a pill.
- **Empty states:** single-stroke line drawings of root systems and seedlings (custom SVG, monochrome, using `currentColor`); one per context (no repos, no issues, no PRs, empty folder).
- **Loading:** a rail that grows (a stroke-dashoffset draw) instead of generic spinners, for page-level loads only; skeletons for content.
- **Profile:** contribution history as concentric growth rings in the profile header (decorative), alongside the functional heatmap.

No leaves-and-trunks clip-art, no green-everything, no wood textures.

**Palette (OKLCH tokens, light + dark, both first-class):**

| Role | Light | Dark | Intent |
|---|---|---|---|
| Canvas | warm paper `oklch(98.5% 0.006 85)` | deep bark-ink `oklch(17% 0.012 70)` (warm, not navy) | |
| Surface / raised | `oklch(96% 0.008 85)` / white | `oklch(21% 0.012 70)` / `oklch(25% 0.012 70)` | |
| Border | `oklch(89% 0.01 80)` | `oklch(32% 0.012 70)` | |
| Text / muted | `oklch(24% 0.015 60)` / `oklch(48% 0.015 60)` | `oklch(93% 0.01 80)` / `oklch(70% 0.012 75)` | |
| **Brand accent: heartwood** | copper `oklch(55% 0.13 50)` | `oklch(72% 0.12 55)` | links, focus, primary actions (not GitHub blue) |
| Open / success: moss | `oklch(52% 0.12 145)` | `oklch(72% 0.13 145)` | |
| Merged: plum | `oklch(50% 0.14 310)` | `oklch(72% 0.12 310)` | |
| Closed / danger: rust | `oklch(52% 0.17 28)` | `oklch(70% 0.15 28)` | |
| Attention | ochre `oklch(65% 0.14 80)` | `oklch(80% 0.13 85)` | |

All text pairs are checked against WCAG AA (4.5:1 body, 3:1 large text and UI). The values are starting points and get tuned against the checker.

**Type (proposed, to be confirmed by rendering):** a characterful humanist sans for UI (candidates: *Instrument Sans* or *Hanken Grotesk*), a mono for code and SHAs (*JetBrains Mono* or *Commit Mono*), and an optional soft serif (*Fraunces*) only for page titles and empty-state headlines. Self-hosted with `font-display: swap` and size-adjusted fallbacks to avoid layout shift.

Scale (dense Operate UI, base 14px): 12 · 13 · **14** · 16 · 20 · 24 · 32 · 40, line-height 1.5 for body and 1.2 for headings, tabular numerals for counts.

**Spacing and shape:** 4px base grid (4, 8, 12, 16, 24, 32, 48, 64). Radius 6px on controls and 10px on cards and overlays. Hairline borders do the separating instead of heavy shadows; one soft shadow tier for overlays only.

**Motion principles (from emil-design-eng):**

- Animate only for feedback, spatial continuity or state change; never because it looks cool on a surface seen 100× a day.
- **No animation on keyboard-initiated actions** (command palette, shortcuts, tab switches by key).
- Curves: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for enter/exit, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` for on-screen movement. Never `ease-in`.
- Durations: press feedback 120ms (`scale(0.97)`), tooltips 125–150ms (instant on subsequent hovers), menus 160–200ms from their trigger origin, modals/drawers 240ms. Exits are faster than entries.
- Only `transform`, `opacity` and `clip-path` are animated. CSS transitions (interruptible) are preferred over keyframes; framer-motion is kept only where its presence/exit handling is needed.
- The branch-graph "grow" draw plays once on first view, never on refetch.
- `prefers-reduced-motion`: all movement is removed; short opacity fades stay. Hover effects are gated behind `(hover: hover) and (pointer: fine)`.

**Coverage checklist for Phase 2:** light/dark with a system default plus manual toggle, responsive at 375/768/1280+ (repo nav collapses to a scrollable tab rail on mobile), empty/loading/error states for every list and page, forms with inline validation, accessible menus/dialogs (focus trap, Escape, roving focus), visible `:focus-visible` rings in the accent, skip link, and a keyboard shortcut layer (`/` search, `g i` issues, `g p` PRs).

## Open questions for you

1. **Product name:** keep "GitForge", or rename to fit the tree concept? Branding is your call; I won't rename without a yes.
2. **Untracking `server/node_modules`** (item 27): OK to `git rm --cached` it?
3. **Linter:** ESLint (conventional) or the existing oxlint config (faster)? I default to ESLint.
4. **New dev dependencies** I plan to add: `mongodb-memory-server`, `vitest`, `@testing-library/react`, `eslint` + `typescript-eslint`. Runtime: none new for Phase 1 (`sharp` is already installed).
