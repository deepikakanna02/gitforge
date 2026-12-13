import crypto from 'crypto';
import mongoose from 'mongoose';
import { File } from '@models/File.model';
import { Commit } from '@models/Commit.model';
import { Repository, IRepository } from '@models/Repository.model';
import { BranchBase } from '@models/BranchBase.model';
import { ApiError } from '@utils/ApiError';
import { detectLanguage, refreshLanguages } from '@services/languages.service';
import { filePatch, FilePatch } from '@utils/diff';

type Snapshot = Map<string, { sha: string; content: string; binary: boolean }>;

async function snapshot(repoId: string, branch: string): Promise<Snapshot> {
  const files = await File.find({ repository: repoId, branch, isDeleted: false }).select('path sha content encoding').lean();
  return new Map(files.map((f) => [f.path, { sha: f.sha, content: f.content, binary: f.encoding === 'base64' }]));
}

export async function recordBranchBase(repoId: string, branch: string, fromBranch: string): Promise<void> {
  const files = await File.find({ repository: repoId, branch: fromBranch, isDeleted: false }).select('path sha').lean();
  await BranchBase.findOneAndUpdate(
    { repository: repoId, branch },
    { $set: { fromBranch, files: files.map((f) => ({ path: f.path, sha: f.sha })) } },
    { upsert: true }
  );
}

export type FileChange = { path: string; status: 'added' | 'modified' | 'deleted' } & FilePatch;

export interface MergePlan {
  changes: (FileChange & { content?: string })[];
  conflicts: string[];
  /** Patches for conflicting files, against the base branch as it is now. */
  conflictPatches: FileChange[];
}

/**
 * Plan merging `head` into `base` with a per-file 3-way comparison against the recorded
 * merge base. Without a recorded base (branches created before this existed) any file that
 * differs on both sides is reported as a conflict instead of being overwritten.
 */
export async function planMerge(repoId: string, base: string, head: string): Promise<MergePlan> {
  const [ours, theirs, baseDoc] = await Promise.all([
    snapshot(repoId, base),
    snapshot(repoId, head),
    BranchBase.findOne({ repository: repoId, branch: head }).lean(),
  ]);
  const ancestor = baseDoc ? new Map(baseDoc.files.map((f) => [f.path, f.sha])) : null;

  const changes: MergePlan['changes'] = [];
  const conflicts: string[] = [];
  const conflictPatches: FileChange[] = [];
  const conflict = (path: string, o?: { content: string; binary: boolean }, t?: { content: string; binary: boolean }) => {
    conflicts.push(path);
    conflictPatches.push({
      path,
      status: !o ? 'added' : !t ? 'deleted' : 'modified',
      ...filePatch(o?.content ?? '', t?.content ?? '', { binary: o?.binary || t?.binary }),
    });
  };
  const paths = new Set<string>([...ours.keys(), ...theirs.keys(), ...(ancestor ? ancestor.keys() : [])]);

  for (const path of [...paths].sort()) {
    const o = ours.get(path);
    const t = theirs.get(path);
    if (o?.sha === t?.sha) continue; // identical on both sides (or absent on both)

    if (ancestor) {
      const a = ancestor.get(path);
      if (t?.sha === a) continue; // head did not touch it
      if (o?.sha !== a) {
        conflict(path, o, t); // both sides changed it differently
        continue;
      }
    } else if (o && t) {
      conflict(path, o, t);
      continue;
    } else if (o && !t) {
      continue; // cannot tell whether head deleted it or base added it: keep base
    }

    if (t) {
      // Here the base side equals the merge base, so this patch is exactly the branch's change.
      changes.push({ path, status: o ? 'modified' : 'added', content: t.content, ...filePatch(o?.content ?? '', t.content, { binary: o?.binary || t.binary }) });
    } else if (o) {
      changes.push({ path, status: 'deleted', ...filePatch(o.content, '', { binary: o.binary }) });
    }
  }
  return { changes, conflicts, conflictPatches };
}

/** Files that differ between two branches, for PR stats and the "Files changed" view. */
export async function compareBranches(repoId: string, base: string, head: string) {
  const plan = await planMerge(repoId, base, head);
  const additions = plan.changes.reduce((s, c) => s + c.additions, 0);
  const deletions = plan.changes.reduce((s, c) => s + c.deletions, 0);
  return { ...plan, additions, deletions, changedFiles: plan.changes.length + plan.conflicts.length };
}

/**
 * What merging `head` into `base` would change, file by file with line hunks, plus the
 * commits made on `head` since it last forked from (or merged into) another branch.
 */
export async function diffBranches(repoId: string, base: string, head: string) {
  const [cmp, baseDoc] = await Promise.all([
    compareBranches(repoId, base, head),
    BranchBase.findOne({ repository: repoId, branch: head }).select('updatedAt').lean(),
  ]);
  const files = [
    ...cmp.changes.map(({ content: _content, ...f }) => ({ ...f, conflict: false })),
    ...cmp.conflictPatches.map((f) => ({ ...f, conflict: true })),
  ].sort((a, b) => a.path.localeCompare(b.path));
  const commits = await Commit.find({
    repository: repoId,
    branch: head,
    ...(baseDoc ? { createdAt: { $gte: baseDoc.updatedAt } } : {}),
  })
    .select('sha shortSha message author createdAt additions deletions filesChanged')
    .populate('author.user', 'username displayName avatar')
    .sort({ createdAt: -1, _id: -1 })
    .limit(100)
    .lean();
  return {
    base,
    head,
    additions: cmp.additions,
    deletions: cmp.deletions,
    changedFiles: cmp.changedFiles,
    conflicts: cmp.conflicts,
    hasMergeBase: !!baseDoc,
    files,
    commits,
  };
}

export async function applyMerge(args: {
  repo: IRepository;
  base: string;
  head: string;
  message: string;
  user: { id: string; name: string; email: string };
}) {
  const repoId = args.repo._id.toString();
  const plan = await planMerge(repoId, args.base, args.head);
  if (plan.conflicts.length) {
    throw new ApiError(409, 'This branch has conflicts that must be resolved', plan.conflicts.map((path) => ({ path })));
  }

  const head = await Commit.findOne({ repository: repoId, branch: args.base }).sort({ createdAt: -1, _id: -1 }).select('sha').lean();
  const headOfHead = await Commit.findOne({ repository: repoId, branch: args.head }).sort({ createdAt: -1, _id: -1 }).select('sha').lean();
  const sha = crypto.randomBytes(20).toString('hex');
  const person = { user: args.user.id, name: args.user.name, email: args.user.email, date: new Date() };
  const commit = await Commit.create({
    repository: repoId,
    branch: args.base,
    sha,
    shortSha: sha.slice(0, 7),
    message: args.message.slice(0, 72),
    author: person,
    committer: person,
    parents: [head?.sha, headOfHead?.sha].filter(Boolean),
    files: plan.changes.map(({ content: _content, ...f }) => f),
    additions: plan.changes.reduce((s, c) => s + c.additions, 0),
    deletions: plan.changes.reduce((s, c) => s + c.deletions, 0),
    filesChanged: plan.changes.length,
  });

  for (const change of plan.changes) {
    const name = change.path.split('/').pop()!;
    if (change.status === 'deleted') {
      await File.updateOne({ repository: repoId, branch: args.base, path: change.path }, { isDeleted: true, lastCommit: commit._id });
      continue;
    }
    const content = change.content ?? '';
    await File.findOneAndUpdate(
      { repository: repoId, branch: args.base, path: change.path },
      {
        $set: {
          name,
          type: 'file',
          language: detectLanguage(name),
          content,
          sha: crypto.createHash('sha1').update(content).digest('hex'),
          size: Buffer.byteLength(content),
          lastModifiedBy: new mongoose.Types.ObjectId(args.user.id),
          lastCommit: commit._id,
          isDeleted: false,
        },
        $setOnInsert: { createdBy: new mongoose.Types.ObjectId(args.user.id) },
      },
      { upsert: true }
    );
  }

  // After a merge, the head branch's merge base is its current content.
  await recordBranchBase(repoId, args.head, args.head);
  await Repository.updateOne({ _id: repoId }, { $inc: { totalCommits: 1 }, $set: { pushedAt: new Date() } });
  await refreshLanguages(repoId, args.base);
  return { commit, changes: plan.changes.length };
}
