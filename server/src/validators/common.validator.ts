import { z } from 'zod';

export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid id');

/** Repository names follow GitHub's rules: letters, digits, ".", "-", "_". */
export const repoName = z
  .string()
  .trim()
  .min(1, 'Repository name is required')
  .max(100, 'Repository name must be 100 characters or fewer')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Use only letters, numbers, ".", "-" and "_"')
  .refine((n) => n !== '.' && n !== '..', 'That name is reserved')
  .refine((n) => !n.toLowerCase().endsWith('.git'), 'Repository names cannot end in ".git"');

/** A subset of `git check-ref-format` rules, strict enough to be safe in URLs and queries. */
export const branchName = z
  .string()
  .trim()
  .min(1, 'Branch name is required')
  .max(100, 'Branch name must be 100 characters or fewer')
  .regex(/^[A-Za-z0-9._/-]+$/, 'Use only letters, numbers, ".", "-", "_" and "/"')
  .refine((b) => !b.startsWith('/') && !b.endsWith('/') && !b.startsWith('-'), 'Branch names cannot start or end with "/" or start with "-"')
  .refine((b) => !b.includes('..') && !b.includes('//'), 'Branch names cannot contain ".." or "//"')
  .refine((b) => !b.endsWith('.lock') && !b.endsWith('.'), 'Branch names cannot end with ".lock" or "."')
  .refine((b) => b.split('/').every((seg) => !seg.startsWith('.')), 'Branch name segments cannot start with "."');

/** A repository-relative file path: no leading slash, no "." or ".." segments, no backslashes. */
export const filePath = z
  .string()
  .trim()
  .min(1, 'File path is required')
  .max(255, 'File path must be 255 characters or fewer')
  // eslint-disable-next-line no-control-regex
  .refine((p) => !/[\u0000-\u001f\\]/.test(p), 'File path contains invalid characters')
  .refine((p) => !p.startsWith('/') && !p.endsWith('/'), 'File path cannot start or end with "/"')
  .refine((p) => p.split('/').every((seg) => seg.length > 0 && seg !== '.' && seg !== '..'), 'File path has an empty, "." or ".." segment');

export const MAX_FILE_BYTES = 1024 * 1024;

export const fileContent = z
  .string()
  .refine((c) => Buffer.byteLength(c, 'utf8') <= MAX_FILE_BYTES, 'Files must be 1 MB or smaller')
  // eslint-disable-next-line no-control-regex
  .refine((c) => !/\u0000/.test(c), 'Binary files are not supported yet');

export const commitMessage = z
  .string()
  .trim()
  .min(1, 'Commit message is required')
  .max(72, 'Keep the commit summary to 72 characters or fewer');

export const markdownBody = z.string().max(65536, 'Text is too long (64 KB max)');

export const pagination = {
  page: z.coerce.number().int().min(1).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
};

/** Escape a user string for safe use inside a MongoDB $regex. */
export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Bounded, escaped search term (prevents regex injection and pathological patterns). */
export const searchTerm = (s: unknown, max = 100): string => escapeRegex(String(s ?? '').trim().slice(0, max));
