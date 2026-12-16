import { Commit } from '@models/Commit.model';
import { BranchBase } from '@models/BranchBase.model';
import { compareBranches } from '@services/merge.service';
import { LruCache } from '@utils/lruCache';
import { logger } from '@config/logger';
import { env } from '@config/env';

/** What the pull request page shows about merging head into base. */
export interface MergeCheck {
  additions: number;
  deletions: number;
  changedFiles: number;
  conflicts: number;
}

/** Enough to tell whether a branch's files may have changed. */
interface BranchVersion {
  /** The branch's latest commit; '' before its first commit. */
  sha: string;
  /**
   * When its merge-base record last changed ('' if it has none, as for the default branch).
   * Needed because creating a branch copies files without making a commit, and deleting a branch
   * leaves its commits behind: a branch deleted and recreated from elsewhere can keep its old
   * latest commit while its files change. Its merge base is rewritten in that case, and after
   * every merge into it.
   */
  baseAt: string;
}

/** 1,000 entries of four numbers each is well under 1 MB. Expiry only bounds memory; keys keep results correct. */
export const mergeCheckCache = new LruCache<MergeCheck>(1000, 10 * 60 * 1000);

/**
 * Comparisons being computed right now, by key. When several people open a pull request just
 * after a push, they all miss the cache at once; they share one comparison instead of each
 * running their own.
 */
const inFlight = new Map<string, Promise<MergeCheck>>();
let shared = 0;

/** Cache hits, views that shared a comparison already running, and comparisons actually computed. */
export function mergeCheckStats() {
  const { hits, misses, size, evictions } = mergeCheckCache.stats();
  const computed = misses - shared;
  const views = hits + misses;
  return { views, hits, shared, computed, hitRate: views ? Math.round(((hits + shared) / views) * 1000) / 1000 : 0, size, evictions };
}

export function resetMergeCheckStats(): void {
  mergeCheckCache.resetStats();
  shared = 0;
}

async function branchVersion(repoId: string, branch: string): Promise<BranchVersion> {
  const [commit, base] = await Promise.all([
    Commit.findOne({ repository: repoId, branch }).sort({ createdAt: -1, _id: -1 }).select('sha').lean(),
    BranchBase.findOne({ repository: repoId, branch }).select('updatedAt').lean(),
  ]);
  return { sha: commit?.sha ?? '', baseAt: base?.updatedAt ? new Date(base.updatedAt).toISOString() : '' };
}

const sameVersion = (a: BranchVersion, b: BranchVersion) => a.sha === b.sha && a.baseAt === b.baseAt;

/**
 * Diff stats and conflicts for merging `head` into `base`, from the cache when neither branch has
 * changed since they were computed. The key holds both branches' latest commit and merge-base
 * version, so any commit, merge or recreated branch makes a new key: a stale answer is never served.
 */
export async function checkMerge(repoId: string, base: string, head: string) {
  const [baseVersion, headVersion] = await Promise.all([branchVersion(repoId, base), branchVersion(repoId, head)]);
  const key = [repoId, base, baseVersion.sha, baseVersion.baseAt, head, headVersion.sha, headVersion.baseAt].join('\u0000');
  const shas = { baseSha: baseVersion.sha, headSha: headVersion.sha };

  const cached = mergeCheckCache.get(key);
  if (cached) return { ...cached, ...shas, cache: 'hit' as const };

  const running = inFlight.get(key);
  if (running) {
    shared++;
    return { ...(await running), ...shas, cache: 'shared' as const };
  }

  const compute = (async () => {
    const cmp = await compareBranches(repoId, base, head);
    const result: MergeCheck = { additions: cmp.additions, deletions: cmp.deletions, changedFiles: cmp.changedFiles, conflicts: cmp.conflicts.length };
    // Store it only if neither branch moved while we were comparing, so a result is never filed
    // under versions it was not computed from.
    const [baseAfter, headAfter] = await Promise.all([branchVersion(repoId, base), branchVersion(repoId, head)]);
    if (sameVersion(baseVersion, baseAfter) && sameVersion(headVersion, headAfter)) mergeCheckCache.set(key, result);
    return result;
  })();
  inFlight.set(key, compute);
  try {
    return { ...(await compute), ...shas, cache: 'miss' as const };
  } finally {
    inFlight.delete(key);
  }
}

/** Report the hit rate every 15 minutes when there was traffic, then start counting afresh. */
if (env.NODE_ENV !== 'test') {
  setInterval(() => {
    const stats = mergeCheckStats();
    if (stats.views === 0) return;
    logger.info('merge check cache', stats);
    resetMergeCheckStats();
  }, 15 * 60 * 1000).unref();
}
