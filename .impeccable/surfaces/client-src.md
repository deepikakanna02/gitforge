---
version: 1
slug: "client-src"
primary_target: "client/src"
related_targets: []
---

# Surface: GitForge web app (all routes under client/src)

Mode: Operate (repository, issue, PR, profile, settings screens); the signed-out home page is Persuade inside the same world. Code-led: no image generation available.

Audience and job: small teams, learners and portfolio viewers browse repositories, read and edit files, run issues and pull requests. Constraints: PRODUCT.md (no git protocol, text files only, honest copy), GitHub state conventions kept.

## Direction contract

THESIS: Version history is a tree, so the interface draws its structure as rails and nodes: breadcrumbs, the active tab and the commit/branch history sit on thin connected rails. It refuses the category default of a GitHub dark-theme clone (navy canvas, blue links, green primary button).

OWN-WORLD: Cool paper (light) and deep teal-ink (dark) grounds with a blue-green undertone, hairline cool borders, one jade-green "sapwood" accent (owner request, 2026-12-09) for links, focus and primary actions; moss/plum/rust/ochre only for states. Plus Jakarta Sans for UI, Inter Tight uppercase for home page display, JetBrains Mono only for code and SHAs. 6px controls, 10-12px cards, border-or-shadow never both.

STORY: A visitor lands on a repository or profile, understands what it holds from the path rail and README, moves through files, issues and PRs, and (signed in, with access) edits, reviews and merges.

FIRST VIEWPORT: Repository page: path rail (owner / repo) with visibility and star/fork at right, tab rail beneath with a node on the active tab, then branch switcher + folder rail above the file table, README below; About/languages in a right column at >=1024px. Signed-out home: headline and one-line truthful description at left, primary "Create an account" and secondary "Explore projects", and at right a live-looking but labelled example of a repository's history rail.

FORM: seed: none (roll skipped). The visual world is pinned by the owner's brief, "subtle tree motif", and by the "rings and roots" direction in PLAN.md that the owner approved with the Phase 0 plan. The first-surface composition was not pinned by the owner; it was chosen in the build and the owner has been told the roll was skipped.

Signature interaction and motion grammar: rails draw in once (stroke-dashoffset, 600ms ease-out) on first view; menus scale from their trigger (160ms); buttons press to 0.97; nothing animates on keyboard actions; reduced motion keeps only opacity fades.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
