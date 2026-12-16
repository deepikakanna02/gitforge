# GitForge

**A place to keep code and work on it together, right in your browser.**

Create a repository, work on a branch, open a pull request, get it reviewed line by line, and merge it, without installing anything. GitForge is inspired by GitHub and built from scratch as a full-stack project: React and TypeScript in the browser, Node.js, Express, MongoDB and Socket.IO on the server.

You can try it with one click, no sign-up needed. The link is [at the end](#try-it).

![GitForge home page](docs/screenshots/home.webp)

## What you can do

**Keep your code**
- Create public or private repositories, with a README that's shown on the front page.
- Add, edit and delete files in the browser. Every save is recorded in the history, with a message saying what changed.
- Browse folders, view files with syntax highlighting, and download any version as a ZIP.

**Work on branches**
- Make a branch to try something without touching `main`, switch between branches, and compare them.
- See the history of every branch, and exactly which lines each change added or removed.

**Review and merge with pull requests**
- Open a pull request to propose merging a branch.
- Comment on specific lines, reply in threads, and approve or ask for changes.
- Merge when it's ready. GitForge stops you if both branches changed the same lines, instead of overwriting anyone's work.

**Track work with issues**
- Report bugs and plan features with issues, labels, milestones and assignees.
- Filter and search them, and close them as done or not planned.

**Publish releases**
- Tag a version such as `v1.0.0`. The code at that tag stays browsable after the branch moves on.
- Write release notes, save drafts, and mark pre-releases.

**Work with others**
- Add collaborators with Read, Triage, Write or Admin access.
- Create an organization for a team or class, and keep shared repositories there.
- Star projects you like, fork them to make your own copy, and follow people.

**Stay up to date**
- Notifications arrive live, without refreshing the page.
- Watch a repository to hear about new issues, pull requests, merges and releases.
- Your dashboard shows what the people you follow are doing.

**Connect other tools**
- Webhooks tell other services when something happens, for example to start a build elsewhere.

## A closer look

Your dashboard: your repositories, your contributions over the year, and recent activity.

![Dashboard](docs/screenshots/dashboard.webp)

A repository: files, the latest change, the README, releases and activity.

![Repository page](docs/screenshots/repository.webp)

A pull request under review, with a comment on one line of code and changes requested.

![Pull request review](docs/screenshots/pull-request.webp)

An issue with its discussion, label and history.

![Issue](docs/screenshots/issue.webp)

It works on phones too.

<img src="docs/screenshots/mobile.webp" alt="Pull request on a phone" width="300">

## Getting started

1. **Look around first (optional).** Click **Try the demo** on the home page. You'll be signed in to a shared account with sample projects, so you can open the pull requests, comment and try things.
2. **Create your account.** Click **Create an account** and confirm your email address with the link we send you. Until you confirm, you can look around but not create anything.
3. **Create a repository.** Click **New → New repository**. Tick **Add a README file** to start with one file.
4. **Make a change on a branch.** Open the branch menu, create a branch, then add or edit a file.
5. **Open a pull request.** Go to **Pull requests → New pull request**, pick your branch, and describe the change.
6. **Invite people.** In the repository's **Settings**, add collaborators by username. They're notified straight away.

## Good to know

- **No `git clone` or `git push`.** GitForge doesn't use git underneath: you work on files in the browser, and can download any branch or version as a ZIP.
- **Text files only.** Code, notes and config files work; images and other binary files can't be uploaded to repositories.
- **The demo account is shared.** Anyone using it can see what you add, and it's reset now and then. Create your own account to keep your work.
- **Search** finds repositories, people and issues, but not text inside files.

## For developers

How to run it on your computer, the settings, deployment, the API and webhooks are all in the [developer guide](docs/DEVELOPMENT.md).

Built with React 19, TypeScript, Vite and Tailwind on the front end, and Node.js, Express, MongoDB (Mongoose), Socket.IO and JWT sessions on the back end.

- **Tests:** 235 server tests (Jest and Supertest against a real MongoDB) and 29 client tests (Vitest). Run `npm test` in `server/` or `client/`.
- **CI:** GitHub Actions runs lint, type checks, all tests and both builds on every pull request and every push to `main`.
- **Health check:** `GET /api/health` answers 200 only when the database responds, and 503 when it doesn't.
- **Logging:** one structured JSON line per request, with a request id (`X-Request-Id`) and secrets redacted.
- **Caching:** pull request merge checks are cached in memory, keyed on the branches' latest commits, so they are never stale.
- **Performance:** load-test scripts and every measured result are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md). To run them: `npm run build`, then `npm run loadtest:api`, `npm run loadtest:seed` and `npm run loadtest` in `server/`.
- **Recent backend changes,** with what changed and why: [docs/NOTES.md](docs/NOTES.md).

## Try it

**Open GitForge: [gitforge-rust.vercel.app](https://gitforge-rust.vercel.app)**

Click **Try the demo** to look around without signing up, or **Create an account** to start your own projects.

## Licence

MIT
