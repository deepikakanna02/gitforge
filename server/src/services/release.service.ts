import mongoose from 'mongoose';
import zlib from 'zlib';
import { Repository, RepositoryRecord } from '@models/Repository.model';
import { File } from '@models/File.model';
import { Commit } from '@models/Commit.model';
import { Release } from '@models/Release.model';
import { ApiError } from '@utils/ApiError';
import { buildPaginationMeta } from '@utils/ApiResponse';

/** Tag snapshots are stored as files on this internal branch key. ":" is not allowed in branch names. */
export const tagKey = (name: string) => `tag:${name}`;

export type ResolvedRef =
  | { kind: 'branch'; name: string; storage: string }
  | { kind: 'tag'; name: string; storage: string; branch?: string; commitSha: string; createdAt: Date };

/** Turn a branch or tag name into where its files live. A branch wins if both share a name. */
export function resolveRef(repo: RepositoryRecord, ref: string): ResolvedRef {
  if (repo.branches.includes(ref)) return { kind: 'branch', name: ref, storage: ref };
  const tag = repo.tags?.find((t) => t.name === ref);
  if (tag) return { kind: 'tag', name: tag.name, storage: tagKey(tag.name), branch: tag.branch, commitSha: tag.commitSha, createdAt: tag.createdAt };
  throw ApiError.notFound(`Branch or tag "${ref}" not found`);
}

const USER_FIELDS = 'username displayName avatar';

async function commitsBySha(repoId: mongoose.Types.ObjectId, shas: string[]) {
  const commits = await Commit.find({ repository: repoId, sha: { $in: shas } })
    .select('sha shortSha message createdAt author.name author.user')
    .lean();
  return new Map(commits.map((c) => [c.sha, c]));
}

export const TagService = {
  async list(repo: RepositoryRecord) {
    const tags = [...(repo.tags ?? [])].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    const [commits, releases] = await Promise.all([
      commitsBySha(repo._id, tags.map((t) => t.commitSha)),
      Release.find({ repository: repo._id }).select('tagName name isDraft').lean(),
    ]);
    const byTag = new Map(releases.map((r) => [r.tagName, r]));
    return tags.map((t) => {
      const c = commits.get(t.commitSha);
      const r = byTag.get(t.name);
      return {
        name: t.name,
        branch: t.branch ?? null,
        message: t.message ?? '',
        createdAt: t.createdAt,
        commit: c ? { sha: c.sha, shortSha: c.shortSha, message: c.message, date: c.createdAt } : { sha: t.commitSha, shortSha: t.commitSha.slice(0, 7) },
        release: r ? { name: r.name, isDraft: r.isDraft } : null,
      };
    });
  },

  /** Tag the latest commit of `branch`, freezing a copy of its files. */
  async create(repo: RepositoryRecord, input: { name: string; branch: string; message?: string; userId: string }) {
    const { name, branch } = input;
    if (repo.branches.includes(name)) throw ApiError.conflict(`A branch is already called "${name}". Pick another tag name.`);
    if (repo.tags?.some((t) => t.name === name)) throw ApiError.conflict(`Tag "${name}" already exists`);
    if (!repo.branches.includes(branch)) throw ApiError.notFound(`Branch "${branch}" not found`);

    const head = await Commit.findOne({ repository: repo._id, branch }).sort({ createdAt: -1, _id: -1 }).select('sha').lean();
    if (!head) throw ApiError.unprocessable(`"${branch}" has no commits yet, so there's nothing to tag`);

    // Claim the name first, atomically, so two requests can't both create it.
    const tag = { name, commitSha: head.sha, branch, message: input.message ?? '', tagger: new mongoose.Types.ObjectId(input.userId), createdAt: new Date() };
    const res = await Repository.updateOne({ _id: repo._id, 'tags.name': { $ne: name } }, { $push: { tags: tag } });
    if (res.modifiedCount === 0) throw ApiError.conflict(`Tag "${name}" already exists`);

    try {
      await File.deleteMany({ repository: repo._id, branch: tagKey(name) });
      const files = await File.find({ repository: repo._id, branch, isDeleted: false }).lean();
      if (files.length) {
        await File.insertMany(files.map((f) => ({ ...f, _id: new mongoose.Types.ObjectId(), branch: tagKey(name) })));
      }
    } catch (err) {
      await Repository.updateOne({ _id: repo._id }, { $pull: { tags: { name } } });
      await File.deleteMany({ repository: repo._id, branch: tagKey(name) });
      throw err;
    }
    return tag;
  },

  async remove(repo: RepositoryRecord, name: string) {
    if (!repo.tags?.some((t) => t.name === name)) throw ApiError.notFound(`Tag "${name}" not found`);
    if (await Release.exists({ repository: repo._id, tagName: name })) {
      throw ApiError.conflict(`Tag "${name}" has a release. Delete the release first.`);
    }
    await Repository.updateOne({ _id: repo._id }, { $pull: { tags: { name } } });
    await File.deleteMany({ repository: repo._id, branch: tagKey(name) });
  },
};

/** A release as sent to clients (lean document plus populated author). */
type ReleaseRow = { _id: unknown; tagName: string; [key: string]: unknown };

type ReleaseInput = { name?: string; body?: string; draft?: boolean; prerelease?: boolean };

async function decorate<T extends { tagName: string }>(repo: RepositoryRecord, releases: T[]) {
  const tags = new Map((repo.tags ?? []).map((t) => [t.name, t]));
  const commits = await commitsBySha(repo._id, releases.map((r) => tags.get(r.tagName)?.commitSha).filter(Boolean) as string[]);
  return releases.map((r) => {
    const t = tags.get(r.tagName);
    const c = t ? commits.get(t.commitSha) : undefined;
    return {
      ...r,
      tag: t ? { name: t.name, branch: t.branch ?? null, commitSha: t.commitSha, shortSha: t.commitSha.slice(0, 7), commitMessage: c?.message ?? null } : null,
    };
  });
}

export const ReleaseService = {
  /** Published releases newest first; drafts too for people who can write. The newest full release is marked latest. */
  async list(repo: RepositoryRecord, includeDrafts: boolean, page = 1, limit = 10) {
    const filter: Record<string, unknown> = { repository: repo._id };
    if (!includeDrafts) filter.isDraft = false;
    const [docs, total, latest] = await Promise.all([
      Release.find(filter)
        .sort({ isDraft: -1, publishedAt: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('author', USER_FIELDS)
        .lean() as Promise<ReleaseRow[]>,
      Release.countDocuments(filter),
      Release.findOne({ repository: repo._id, isDraft: false, isPrerelease: false }).sort({ publishedAt: -1 }).select('_id').lean(),
    ]);
    const releases = (await decorate(repo, docs)).map((r) => ({ ...r, isLatest: !!latest && String(r._id) === String(latest._id) }));
    return { releases, latestTag: latest ? (docs.find((d) => String(d._id) === String(latest._id))?.tagName ?? null) : null, meta: buildPaginationMeta(total, page, limit) };
  },

  async get(repo: RepositoryRecord, tagName: string, includeDrafts: boolean) {
    const doc = (await Release.findOne({ repository: repo._id, tagName }).populate('author', USER_FIELDS).lean()) as ReleaseRow | null;
    if (!doc || (doc.isDraft && !includeDrafts)) throw ApiError.notFound('Release not found');
    const latest = await Release.findOne({ repository: repo._id, isDraft: false, isPrerelease: false }).sort({ publishedAt: -1 }).select('_id').lean();
    const [release] = await decorate(repo, [doc]);
    return { ...release, isLatest: !!latest && String(latest._id) === String(doc._id) };
  },

  /** Publish (or draft) a release for a tag, creating the tag from `target` if it doesn't exist yet. */
  async create(repo: RepositoryRecord, userId: string, input: ReleaseInput & { tagName: string; target?: string; tagMessage?: string }) {
    if (await Release.exists({ repository: repo._id, tagName: input.tagName })) {
      throw ApiError.conflict(`Tag "${input.tagName}" already has a release`);
    }
    let createdTag = false;
    if (!repo.tags?.some((t) => t.name === input.tagName)) {
      const target = input.target ?? repo.defaultBranch;
      await TagService.create(repo, { name: input.tagName, branch: target, message: input.tagMessage, userId });
      createdTag = true;
    }
    try {
      const doc = await Release.create({
        repository: repo._id,
        tagName: input.tagName,
        name: input.name?.trim() || input.tagName,
        body: input.body ?? '',
        isDraft: !!input.draft,
        isPrerelease: !!input.prerelease,
        author: userId,
        publishedAt: input.draft ? undefined : new Date(),
      });
      return { release: doc, createdTag };
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw ApiError.conflict(`Tag "${input.tagName}" already has a release`);
      }
      throw err;
    }
  },

  /** Returns the release and whether this edit published a draft. */
  async update(repo: RepositoryRecord, tagName: string, input: ReleaseInput) {
    const doc = await Release.findOne({ repository: repo._id, tagName });
    if (!doc) throw ApiError.notFound('Release not found');
    const wasDraft = doc.isDraft;
    if (input.name !== undefined) doc.name = input.name.trim() || tagName;
    if (input.body !== undefined) doc.body = input.body;
    if (input.prerelease !== undefined) doc.isPrerelease = input.prerelease;
    if (input.draft !== undefined) doc.isDraft = input.draft;
    if (wasDraft && !doc.isDraft && !doc.publishedAt) doc.publishedAt = new Date();
    await doc.save();
    return { release: doc, published: wasDraft && !doc.isDraft };
  },

  /** Deletes the release notes only; the tag and its files stay. */
  async remove(repo: RepositoryRecord, tagName: string) {
    const res = await Release.deleteOne({ repository: repo._id, tagName });
    if (res.deletedCount === 0) throw ApiError.notFound('Release not found');
  },
};

/* ------------------------------------------------------------------ */
/* Source archive: a plain zip (stored + deflate), no extra dependency. */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosTime(d: Date) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = (Math.max(d.getFullYear() - 1980, 0) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

/** Build a zip archive in memory. Fine for this app's size limits (1 MB per file). */
export function buildZip(entries: { path: string; data: Buffer; date: Date }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.path, 'utf8');
    const deflated = zlib.deflateRawSync(e.data);
    const useDeflate = deflated.length < e.data.length;
    const body = useDeflate ? deflated : e.data;
    const crc = crc32(e.data);
    const { time, date } = dosTime(e.date);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 names
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(e.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(useDeflate ? 8 : 0, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(e.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += 30 + name.length + body.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

const ARCHIVE_LIMIT = 50 * 1024 * 1024;

/** Every file of a branch or tag as a zip, inside a top folder named `<repo>-<ref>`. */
export async function archive(repo: RepositoryRecord, ref: string) {
  const resolved = resolveRef(repo, ref);
  const files = await File.find({ repository: repo._id, branch: resolved.storage, isDeleted: false, type: { $ne: 'directory' } })
    .select('path content encoding updatedAt size')
    .sort({ path: 1 })
    .lean();
  const total = files.reduce((n, f) => n + (f.size || 0), 0);
  if (total > ARCHIVE_LIMIT) throw ApiError.unprocessable('This snapshot is too large to download as one archive');
  const folder = `${repo.name}-${resolved.name.replace(/\//g, '-')}`;
  const zip = buildZip(
    files.map((f) => ({
      path: `${folder}/${f.path}`,
      data: Buffer.from(f.content ?? '', f.encoding === 'base64' ? 'base64' : 'utf8'),
      date: new Date(f.updatedAt ?? Date.now()),
    }))
  );
  return { zip, filename: `${folder}.zip` };
}
