# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Confirmed by the owner (2026-12-09), three audiences at once:

- **Small private teams** keeping code, issues and reviews in one place they control.
- **Learners** practising collaboration workflows: issues, branches, pull requests, reviews.
- **Portfolio viewers**: people evaluating the project and its maker, who judge it on craft and reliability.

## Product Purpose

GitForge is a place to share and work on projects together in the browser: browse and edit files, open issues, propose changes on branches, review and merge them, follow people and star projects. The owner's motivation: there are many search engines and social networks, but few places built for sharing projects.

Success: every flow it shows works, and a visitor can tell within seconds what it is and what they can do.

## Positioning

Inspired by GitHub's conventions (URL structure, open/merged/closed states, pull-request review) so people know where things are. **Undecided by the owner:** whether to present itself as a git host. Until decided, copy describes it truthfully as a browser-based home for code, issues and reviews, and never implies `git clone`/`git push` support (see Capabilities).

## Operating Context

Used at a desk during work or study sessions; repo, issue and PR pages are read and revisited many times a day. Learners and portfolio viewers often arrive signed out on a public repository or profile link.

## Capabilities and Constraints

- Repositories are stored in MongoDB as per-branch file snapshots, not git repositories. **No git clone/push/fetch over HTTP or SSH.** Text files only, up to 1 MB each.
- Branches, a line diff, 3-way merge with conflict detection, issues, labels, milestones, PR reviews and comments, stars, forks, follows, notifications (real-time over Socket.IO), search, admin dashboard.
- Roles per repository: read, triage, write, admin, owner.
- Not available: CI runners, git protocol access, binary files, organizations UI.

## Brand Commitments

- Name: **GitForge**.
- Keep GitHub's state conventions: open = green family, merged = purple family, closed = red family.
- Owner's brief: a **subtle tree motif**, light and dark themes, responsive, accessible, respects reduced motion.
- Never claim GitHub parity or features that are not built.

## Evidence on Hand

No real users, testimonials, usage numbers or customer logos. Do not invent any. Demonstration content must be labelled as an example.

## Product Principles

1. Everything shown works; anything missing is said plainly rather than faked.
2. Familiar conventions for navigation and states; the brand lives in details.
3. Fast to scan for people who return many times a day; explanatory enough for learners.
4. Public pages are the front door: a signed-out visitor should understand a repository or profile immediately.

## Accessibility & Inclusion

WCAG 2.2 AA: contrast, keyboard access to every control, visible focus, reduced-motion support, both colour schemes first-class.
