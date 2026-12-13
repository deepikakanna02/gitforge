import mongoose from 'mongoose';
import { File } from '@models/File.model';
import { Repository } from '@models/Repository.model';
import { logger } from '@config/logger';

/** The language a file is counted as, from its name. */
export function detectLanguage(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower === 'dockerfile') return 'Dockerfile';
  const ext = lower.includes('.') ? lower.split('.').pop() : '';
  const map: Record<string, string> = {
    ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
    py: 'Python', rb: 'Ruby', java: 'Java', go: 'Go', rs: 'Rust',
    cpp: 'C++', cc: 'C++', h: 'C', c: 'C', cs: 'C#', php: 'PHP', swift: 'Swift', kt: 'Kotlin',
    html: 'HTML', css: 'CSS', scss: 'SCSS', json: 'JSON', md: 'Markdown',
    yml: 'YAML', yaml: 'YAML', sh: 'Shell', bash: 'Shell', sql: 'SQL', graphql: 'GraphQL',
  };
  return map[ext || ''] || 'Text';
}

/** Docs and data, like GitHub's language bar: counted only when a repository has no code. */
const NOT_CODE = new Set(['Markdown', 'JSON', 'YAML']);

/**
 * Recompute a repository's language breakdown (percent of bytes per language) and main
 * language from the files on its default branch. Call after anything changes that branch.
 * Pass `branch` to skip the work when a different branch changed. Never throws.
 */
export async function refreshLanguages(repoId: string | mongoose.Types.ObjectId, branch?: string): Promise<void> {
  try {
    const repo = await Repository.findById(repoId).select('defaultBranch').lean();
    if (!repo || (branch !== undefined && branch !== repo.defaultBranch)) return;

    const files = await File.find({ repository: repoId, branch: repo.defaultBranch, isDeleted: false, type: 'file' })
      .select('name size')
      .lean();
    const bytes = new Map<string, number>();
    for (const f of files) {
      const language = detectLanguage(f.name);
      if (language !== 'Text') bytes.set(language, (bytes.get(language) ?? 0) + (f.size || 0));
    }
    const code = [...bytes].filter(([language]) => !NOT_CODE.has(language));
    const counted = (code.length ? code : [...bytes]).filter(([, size]) => size > 0).sort((a, b) => b[1] - a[1]);
    const total = counted.reduce((sum, [, size]) => sum + size, 0);
    const languages = new Map(counted.map(([language, size]) => [language, Math.round((size / total) * 1000) / 10]));

    await Repository.updateOne(
      { _id: repoId },
      { $set: { language: counted[0]?.[0] ?? '', languages, languagesComputedAt: new Date() } }
    );
  } catch (err) {
    logger.warn('Could not update repository languages', err);
  }
}

/**
 * Repositories from before languages were kept up to date only ever counted their starter
 * README. Recompute those once, in the background, at startup.
 */
export async function backfillLanguages(): Promise<void> {
  const stale = await Repository.find({ languagesComputedAt: { $exists: false } }).select('_id').lean();
  for (const repo of stale) await refreshLanguages(repo._id);
  if (stale.length) logger.info(`Updated languages for ${stale.length} repositories`);
}
