import crypto from 'crypto';
import mongoose from 'mongoose';
import { Repository, IRepository } from '@models/Repository.model';
import { File } from '@models/File.model';
import { Commit } from '@models/Commit.model';
import { Star, Watch, Fork, Label, Milestone } from '@models/Social.model';
import { User } from '@models/User.model';
import { Issue } from '@models/Issue.model';
import { PullRequest } from '@models/PullRequest.model';
import { Comment } from '@models/Comment.model';
import { Notification } from '@models/Notification.model';
import { RepositoryCounter } from '@models/RepositoryCounter.model';
import { ApiError } from '@utils/ApiError';
import { buildPaginationMeta } from '@utils/ApiResponse';
import { filePatch, FilePatch } from '@utils/diff';
import { escapeRegex } from '@validators/common.validator';
import { BranchBase } from '@models/BranchBase.model';
import { Event } from '@models/Event.model';
import { Release } from '@models/Release.model';
import { Webhook, WebhookDelivery } from '@models/Webhook.model';
import { recordBranchBase } from '@services/merge.service';
import { Organization } from '@models/Organization.model';
import { orgRoleOf } from '@services/organization.service';

/** Random 40-hex identifier. Commits here are not git objects, so SHAs are only unique ids. */
const newSha = (): string => crypto.randomBytes(20).toString('hex');
const contentSha = (content: string): string => crypto.createHash('sha1').update(content).digest('hex');

const clampLimit = (n: number, fallback = 30) => (Number.isFinite(n) ? Math.min(100, Math.max(1, n)) : fallback);
const clampPage = (n: number) => (Number.isFinite(n) ? Math.max(1, n) : 1);

interface Author {
  userId: string;
  userName: string;
  userEmail: string;
}

async function headSha(repoId: string, branch: string): Promise<string | undefined> {
  const head = await Commit.findOne({ repository: repoId, branch }).sort({ createdAt: -1, _id: -1 }).select('sha').lean();
  return head?.sha;
}

async function createCommit(data: Author & {
  repoId: string;
  branch: string;
  message: string;
  description?: string;
  files: ({ path: string; status: 'added' | 'modified' | 'deleted' } & FilePatch)[];
}) {
  const parent = await headSha(data.repoId, data.branch);
  const sha = newSha();
  const additions = data.files.reduce((s, f) => s + f.additions, 0);
  const deletions = data.files.reduce((s, f) => s + f.deletions, 0);
  const person = { user: data.userId, name: data.userName, email: data.userEmail, date: new Date() };
  return Commit.create({
    repository: data.repoId,
    branch: data.branch,
    sha,
    shortSha: sha.slice(0, 7),
    message: data.message,
    description: data.description || '',
    author: person,
    committer: person,
    parents: parent ? [parent] : [],
    files: data.files,
    additions,
    deletions,
    filesChanged: data.files.length,
  });
}

export const RepositoryService = {
  async create(data: {
    name: string;
    description?: string;
    isPrivate?: boolean;
    /** The signed-in user: the author of the first commit, and the owner unless an organization is given. */
    owner: string;
    /** Name of an organization to create the repository in (checked by the caller). */
    organization?: string;
    license?: string;
    initWithReadme?: boolean;
    topics?: string[];
    homepage?: string;
  }): Promise<IRepository> {
    const owner = await User.findById(data.owner);
    if (!owner) throw ApiError.notFound('Owner not found');
    const org = data.organization ? await Organization.findOne({ username: data.organization.toLowerCase() }).select('_id username') : null;
    if (data.organization && !org) throw ApiError.notFound('Organization not found');

    const fullName = `${org ? org.username : owner.username}/${data.name}`.toLowerCase();
    if (await Repository.exists({ fullName })) {
      throw ApiError.conflict(org ? `${org.username} already has a repository with that name` : 'You already have a repository with that name');
    }

    const repo = await Repository.create({
      name: data.name,
      fullName,
      description: data.description || '',
      owner: org ? org._id : data.owner,
      ownerType: org ? 'Organization' : 'User',
      isPrivate: data.isPrivate || false,
      visibility: data.isPrivate ? 'private' : 'public',
      license: data.license || '',
      topics: data.topics || [],
      homepage: data.homepage || '',
      branches: ['main'],
      defaultBranch: 'main',
    });

    if (data.initWithReadme) {
      const readme = `# ${data.name}\n\n${data.description || 'A new repository'}\n`;
      const commit = await createCommit({
        repoId: repo._id.toString(),
        branch: 'main',
        message: 'Initial commit',
        description: 'Add README.md',
        userId: data.owner,
        userName: owner.displayName || owner.username,
        userEmail: owner.email,
        files: [{ path: 'README.md', status: 'added', ...filePatch('', readme) }],
      });
      await File.create({
        repository: repo._id,
        branch: 'main',
        path: 'README.md',
        name: 'README.md',
        type: 'file',
        content: readme,
        size: Buffer.byteLength(readme),
        language: 'Markdown',
        mimeType: 'text/markdown',
        sha: contentSha(readme),
        createdBy: data.owner,
        lastModifiedBy: data.owner,
        lastCommit: commit._id,
      });
      await Repository.findByIdAndUpdate(repo._id, {
        $set: {
          totalCommits: 1,
          size: Math.ceil(Buffer.byteLength(readme) / 1024),
          language: 'Markdown',
          languages: new Map([['Markdown', 100]]),
        },
      });
    }

    return (await Repository.findById(repo._id).populate('owner', 'username displayName avatar'))!;
  },

  async incrementViews(repoId: string): Promise<void> {
    await Repository.updateOne({ _id: repoId }, { $inc: { viewsCount: 1 } });
  },

  async assertBranch(repo: IRepository, branch: string): Promise<void> {
    if (!repo.branches.includes(branch)) throw ApiError.notFound(`Branch "${branch}" not found`);
  },

  /**
   * List the direct children of `dirPath` on a branch. Directories are not stored;
   * they are derived from the paths of the files below them.
   */
  async getFiles(repoId: string, branch: string, dirPath = ''): Promise<unknown[]> {
    const prefix = dirPath.replace(/^\/+|\/+$/g, '');
    const filter: Record<string, unknown> = { repository: repoId, branch, isDeleted: false };
    if (prefix) filter.path = { $regex: `^${escapeRegex(prefix)}/` };

    const docs = await File.find(filter)
      .select('path name size updatedAt lastCommit lastModifiedBy type')
      .sort({ path: 1 })
      .lean();

    if (prefix && docs.length === 0) throw ApiError.notFound('Directory not found');

    const base = prefix ? prefix.length + 1 : 0;
    const files: typeof docs = [];
    const dirs = new Map<string, { updatedAt: Date; lastCommit?: unknown }>();

    for (const doc of docs) {
      const rest = doc.path.slice(base);
      const slash = rest.indexOf('/');
      if (slash === -1) {
        files.push(doc);
      } else {
        const name = rest.slice(0, slash);
        const current = dirs.get(name);
        if (!current || current.updatedAt < doc.updatedAt) dirs.set(name, { updatedAt: doc.updatedAt, lastCommit: doc.lastCommit });
      }
    }

    const commitIds = [...files.map((f) => f.lastCommit), ...[...dirs.values()].map((d) => d.lastCommit)].filter(Boolean);
    const commits = await Commit.find({ _id: { $in: commitIds } }).select('message sha shortSha createdAt').lean();
    const commitById = new Map(commits.map((c) => [c._id.toString(), c]));
    const lookup = (id: unknown) => (id ? commitById.get(String(id)) ?? null : null);

    const directoryEntries = [...dirs.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, info]) => ({
        _id: `dir:${prefix ? `${prefix}/` : ''}${name}`,
        name,
        path: prefix ? `${prefix}/${name}` : name,
        type: 'directory' as const,
        size: 0,
        updatedAt: info.updatedAt,
        lastCommit: lookup(info.lastCommit),
      }));

    const fileEntries = files
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((f) => ({ ...f, type: 'file' as const, lastCommit: lookup(f.lastCommit) }));

    return [...directoryEntries, ...fileEntries];
  },

  async getFile(repoId: string, branch: string, filePath: string) {
    const file = await File.findOne({ repository: repoId, branch, path: filePath, isDeleted: false })
      .populate('lastModifiedBy', 'username displayName avatar')
      .populate('lastCommit', 'message sha shortSha createdAt')
      .exec();
    if (!file) throw ApiError.notFound('File not found');
    return file;
  },

  async createOrUpdateFile(data: Author & {
    repo: IRepository;
    branch: string;
    path: string;
    content: string;
    message: string;
    description?: string;
  }) {
    const repoId = data.repo._id.toString();
    await this.assertBranch(data.repo, data.branch);

    // A path cannot be both a file and a directory.
    const segments = data.path.split('/');
    const ancestors = segments.slice(0, -1).map((_, i) => segments.slice(0, i + 1).join('/'));
    if (ancestors.length) {
      const clash = await File.exists({ repository: repoId, branch: data.branch, isDeleted: false, path: { $in: ancestors } });
      if (clash) throw ApiError.conflict('A file already exists where this path needs a folder');
    }
    const below = await File.exists({
      repository: repoId,
      branch: data.branch,
      isDeleted: false,
      path: { $regex: `^${escapeRegex(data.path)}/` },
    });
    if (below) throw ApiError.conflict('A folder already exists at this path');

    const existing = await File.findOne({ repository: repoId, branch: data.branch, path: data.path });
    const isLive = existing && !existing.isDeleted;
    if (isLive && existing!.content === data.content) throw ApiError.badRequest('No changes to commit');

    const name = segments[segments.length - 1];
    const stats = filePatch(isLive ? existing!.content : '', data.content, { binary: !!isLive && existing!.encoding === 'base64' });
    const commit = await createCommit({
      repoId,
      branch: data.branch,
      message: data.message,
      description: data.description,
      userId: data.userId,
      userName: data.userName,
      userEmail: data.userEmail,
      files: [{ path: data.path, status: isLive ? 'modified' : 'added', ...stats }],
    });

    const fileData = {
      repository: repoId,
      branch: data.branch,
      path: data.path,
      name,
      type: 'file' as const,
      content: data.content,
      sha: contentSha(data.content),
      size: Buffer.byteLength(data.content),
      language: detectLanguage(name),
      mimeType: getMimeType(name),
      lastModifiedBy: data.userId,
      lastCommit: commit._id,
      isDeleted: false,
    };

    const file = existing
      ? await File.findByIdAndUpdate(existing._id, fileData, { new: true })
      : await File.create({ ...fileData, createdBy: data.userId });

    await Repository.findByIdAndUpdate(repoId, { $inc: { totalCommits: 1 }, $set: { pushedAt: new Date() } });
    return { file, commit };
  },

  async deleteFile(data: Author & { repo: IRepository; branch: string; path: string; message: string }) {
    const repoId = data.repo._id.toString();
    await this.assertBranch(data.repo, data.branch);
    const file = await File.findOne({ repository: repoId, branch: data.branch, path: data.path, isDeleted: false });
    if (!file) throw ApiError.notFound('File not found');

    const commit = await createCommit({
      repoId,
      branch: data.branch,
      message: data.message,
      userId: data.userId,
      userName: data.userName,
      userEmail: data.userEmail,
      files: [{ path: data.path, status: 'deleted', ...filePatch(file.content, '', { binary: file.encoding === 'base64' }) }],
    });

    await File.findByIdAndUpdate(file._id, { isDeleted: true, lastCommit: commit._id });
    await Repository.findByIdAndUpdate(repoId, { $inc: { totalCommits: 1 }, $set: { pushedAt: new Date() } });
    return commit;
  },

  /** A branch's commits, newest first. `until` limits them to those made at or before a moment (used for tags). */
  async getCommits(repoId: string, branch: string, page = 1, limit = 30, until?: Date) {
    page = clampPage(page);
    limit = clampLimit(limit);
    const filter: Record<string, unknown> = { repository: repoId, branch };
    if (until) filter.createdAt = { $lte: until };
    const [commits, total] = await Promise.all([
      Commit.find(filter)
        .select('-files.hunks')
        .populate('author.user', 'username displayName avatar')
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      Commit.countDocuments(filter),
    ]);
    return { commits, meta: buildPaginationMeta(total, page, limit) };
  },

  /** One commit with its recorded line changes. A short sha is accepted when it is unambiguous. */
  async getCommit(repoId: string, sha: string) {
    const filter = sha.length === 40 ? { repository: repoId, sha } : { repository: repoId, shortSha: sha.slice(0, 7), sha: { $regex: `^${sha}` } };
    const matches = await Commit.find(filter).populate('author.user', 'username displayName avatar').limit(2).lean();
    if (matches.length !== 1) throw ApiError.notFound('Commit not found');
    return matches[0];
  },

  /** Toggle a star. Safe against double submits: the unique index decides. */
  async star(repoId: string, userId: string): Promise<{ starred: boolean; starsCount: number }> {
    const removed = await Star.findOneAndDelete({ user: userId, repository: repoId });
    let starred = false;
    if (removed) {
      await Repository.updateOne({ _id: repoId }, { $inc: { starsCount: -1 } });
    } else {
      try {
        await Star.create({ user: userId, repository: repoId });
        await Repository.updateOne({ _id: repoId }, { $inc: { starsCount: 1 } });
        starred = true;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
        starred = true; // a concurrent request already starred it
      }
    }
    const repo = await Repository.findById(repoId).select('starsCount').lean();
    return { starred, starsCount: Math.max(0, repo?.starsCount ?? 0) };
  },

  async fork(parent: IRepository, userId: string): Promise<IRepository> {
    const parentId = parent._id.toString();
    const ownerId = (parent.owner as unknown as { _id: mongoose.Types.ObjectId })._id?.toString() ?? parent.owner.toString();
    if (ownerId === userId) throw ApiError.badRequest('You cannot fork your own repository');

    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    const existing = await Fork.findOne({ user: userId, parentRepository: parentId });
    if (existing) throw ApiError.conflict('You have already forked this repository');

    // Pick a free name: name, name-1, name-2, ...
    let name = parent.name;
    for (let i = 1; await Repository.exists({ fullName: `${user.username}/${name}`.toLowerCase() }); i++) {
      if (i > 50) throw ApiError.conflict('Could not find a free name for the fork');
      name = `${parent.name}-${i}`;
    }

    const forked = await Repository.create({
      name,
      fullName: `${user.username}/${name}`.toLowerCase(),
      description: parent.description,
      owner: userId,
      ownerType: 'User',
      // A fork of a private repository stays private.
      isPrivate: parent.isPrivate,
      visibility: parent.isPrivate ? 'private' : 'public',
      isFork: true,
      forkedFrom: parentId,
      defaultBranch: parent.defaultBranch,
      branches: parent.branches,
      language: parent.language,
      languages: parent.languages,
      topics: parent.topics,
      license: parent.license,
      homepage: parent.homepage,
      totalCommits: parent.totalCommits,
      size: parent.size,
    });

    // Commits get fresh ids (SHAs are globally unique here); parent links are remapped.
    const parentCommits = await Commit.find({ repository: parentId }).lean();
    const shaMap = new Map(parentCommits.map((c) => [c.sha, newSha()]));
    const idMap = new Map<string, mongoose.Types.ObjectId>();
    if (parentCommits.length) {
      await Commit.insertMany(
        parentCommits.map((c) => {
          const _id = new mongoose.Types.ObjectId();
          idMap.set(c._id.toString(), _id);
          const sha = shaMap.get(c.sha)!;
          return { ...c, _id, repository: forked._id, sha, shortSha: sha.slice(0, 7), parents: c.parents.map((p) => shaMap.get(p) ?? p) };
        })
      );
    }

    // Branch files only: tag snapshots belong to the parent's tags, which a fork doesn't copy.
    const parentFiles = await File.find({ repository: parentId, branch: { $in: parent.branches }, isDeleted: false }).lean();
    if (parentFiles.length) {
      await File.insertMany(
        parentFiles.map((f) => ({
          ...f,
          _id: new mongoose.Types.ObjectId(),
          repository: forked._id,
          lastCommit: f.lastCommit ? idMap.get(f.lastCommit.toString()) : undefined,
        }))
      );
    }

    await Fork.create({ user: userId, parentRepository: parentId, forkedRepository: forked._id });
    await Repository.updateOne({ _id: parentId }, { $inc: { forksCount: 1 } });
    return (await Repository.findById(forked._id).populate('owner', 'username displayName avatar'))!;
  },

  /**
   * Move a repository to another account: to the caller's own account, or to an organization
   * the caller may create repositories in. Old URLs do not redirect.
   */
  async transfer(repo: IRepository, actorId: string, newOwner: string): Promise<IRepository> {
    const target = newOwner.trim().toLowerCase();
    const actor = await User.findById(actorId).select('username');
    if (!actor) throw ApiError.notFound('User not found');

    let ownerId: mongoose.Types.ObjectId;
    let ownerType: 'User' | 'Organization';
    if (target === actor.username) {
      ownerId = actor._id;
      ownerType = 'User';
    } else {
      const org = await Organization.findOne({ username: target });
      const role = org && orgRoleOf(org, actorId);
      if (!org || !role) throw ApiError.badRequest('You can transfer a repository to your own account or to an organization you belong to');
      if (role !== 'owner' && !org.membersCanCreateRepos) {
        throw ApiError.forbidden(`Only owners can add repositories to ${org.username}`);
      }
      ownerId = org._id;
      ownerType = 'Organization';
    }

    const currentOwner = (repo.owner as unknown as { _id?: mongoose.Types.ObjectId })._id ?? repo.owner;
    if (currentOwner.toString() === ownerId.toString()) throw ApiError.badRequest(`${target} already owns this repository`);

    const fullName = `${target}/${repo.name}`.toLowerCase();
    if (await Repository.exists({ fullName })) throw ApiError.conflict(`${target} already has a repository called ${repo.name}`);

    const updated = await Repository.findByIdAndUpdate(
      repo._id,
      { $set: { owner: ownerId, ownerType, fullName }, ...(ownerType === 'User' && { $pull: { collaborators: { user: ownerId } } }) },
      { new: true }
    ).populate('owner', 'username displayName avatar');
    if (!updated) throw ApiError.notFound('Repository not found');
    return updated;
  },

  async getUserRepositories(userId: string, viewerId?: string, page = 1, limit = 30) {
    page = clampPage(page);
    limit = clampLimit(limit);
    const filter: Record<string, unknown> = { owner: userId, ownerType: 'User' };
    if (userId !== viewerId) {
      // Others see public repositories plus private ones they collaborate on.
      filter.$or = viewerId ? [{ isPrivate: false }, { 'collaborators.user': viewerId }] : [{ isPrivate: false }];
    }
    const [repos, total] = await Promise.all([
      Repository.find(filter).populate('owner', 'username displayName avatar').sort({ pushedAt: -1 }).skip((page - 1) * limit).limit(limit).exec(),
      Repository.countDocuments(filter),
    ]);
    return { repositories: repos, meta: buildPaginationMeta(total, page, limit) };
  },

  async getTrending(period: string = 'weekly', language?: string, limit = 25): Promise<IRepository[]> {
    const days = ({ daily: 1, weekly: 7, monthly: 30 } as Record<string, number>)[period] ?? 7;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const filter: Record<string, unknown> = { isPrivate: false, pushedAt: { $gte: since } };
    if (language) filter.language = String(language).slice(0, 50);
    return Repository.find(filter)
      .populate('owner', 'username displayName avatar')
      .sort({ starsCount: -1, pushedAt: -1 })
      .limit(clampLimit(limit, 25))
      .exec();
  },

  async searchRepositories(query: string, filters: { language?: string; sort?: string }, page = 1, limit = 30) {
    page = clampPage(page);
    limit = clampLimit(limit);
    const filter: Record<string, unknown> = { isPrivate: false };
    const q = escapeRegex(String(query || '').trim().slice(0, 100));
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
        { topics: { $regex: q, $options: 'i' } },
      ];
    }
    if (filters.language) filter.language = String(filters.language).slice(0, 50);
    const sortMap: Record<string, Record<string, 1 | -1>> = {
      stars: { starsCount: -1 },
      forks: { forksCount: -1 },
      updated: { pushedAt: -1 },
      created: { createdAt: -1 },
    };
    const [repos, total] = await Promise.all([
      Repository.find(filter)
        .populate('owner', 'username displayName avatar')
        .sort(sortMap[filters.sort || 'stars'] || sortMap.stars)
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      Repository.countDocuments(filter),
    ]);
    return { repositories: repos, meta: buildPaginationMeta(total, page, limit) };
  },

  async createBranch(repo: IRepository, branchName: string, fromBranch: string): Promise<void> {
    const repoId = repo._id.toString();
    if (repo.branches.includes(branchName)) throw ApiError.conflict('Branch already exists');
    if (repo.tags?.some((t) => t.name === branchName)) throw ApiError.conflict(`A tag is already called "${branchName}". Pick another branch name.`);
    await this.assertBranch(repo, fromBranch);

    // Leftovers from an earlier branch with the same name would collide with the unique index.
    await File.deleteMany({ repository: repoId, branch: branchName });

    const files = await File.find({ repository: repoId, branch: fromBranch, isDeleted: false }).lean();
    if (files.length) {
      await File.insertMany(files.map((f) => ({ ...f, _id: new mongoose.Types.ObjectId(), branch: branchName })));
    }
    const res = await Repository.updateOne(
      { _id: repoId, branches: { $ne: branchName } },
      { $push: { branches: branchName }, $set: { pushedAt: new Date() } }
    );
    if (res.modifiedCount === 0) throw ApiError.conflict('Branch already exists');
    await recordBranchBase(repoId, branchName, fromBranch);
  },

  /** Every branch, newest activity first, with its latest commit and any open pull request from it. */
  async listBranches(repo: IRepository) {
    const [latest, openPrs] = await Promise.all([
      Commit.aggregate([
        { $match: { repository: repo._id, branch: { $in: repo.branches } } },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $group: {
            _id: '$branch',
            sha: { $first: '$sha' },
            shortSha: { $first: '$shortSha' },
            message: { $first: '$message' },
            authorName: { $first: '$author.name' },
            authorUser: { $first: '$author.user' },
            date: { $first: '$createdAt' },
          },
        },
      ]),
      PullRequest.find({ repository: repo._id, state: 'open', 'head.branch': { $in: repo.branches } })
        .select('number title head.branch base.branch')
        .lean(),
    ]);
    const users = await User.find({ _id: { $in: latest.map((c) => c.authorUser).filter(Boolean) } })
      .select('username displayName avatar')
      .lean();
    const userById = new Map(users.map((u) => [u._id.toString(), u]));
    const commitByBranch = new Map(latest.map((c) => [c._id as string, c]));

    return repo.branches
      .map((name) => {
        const c = commitByBranch.get(name);
        const pr = openPrs.find((p) => p.head.branch === name);
        return {
          name,
          isDefault: name === repo.defaultBranch,
          commit: c
            ? {
                sha: c.sha,
                shortSha: c.shortSha,
                message: c.message,
                date: c.date,
                author: { name: c.authorName, user: c.authorUser ? userById.get(c.authorUser.toString()) ?? null : null },
              }
            : null,
          pullRequest: pr ? { number: pr.number, title: pr.title, base: pr.base.branch } : null,
        };
      })
      .sort((a, b) => {
        if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
        return (b.commit?.date?.getTime?.() ?? 0) - (a.commit?.date?.getTime?.() ?? 0);
      });
  },

  async deleteBranch(repo: IRepository, branchName: string): Promise<void> {
    if (branchName === repo.defaultBranch) throw ApiError.badRequest('You cannot delete the default branch');
    await this.assertBranch(repo, branchName);
    // An open pull request would lose its diff and could never merge. Ask for it to be closed first.
    const openPr = await PullRequest.findOne({
      repository: repo._id,
      state: 'open',
      $or: [{ 'head.branch': branchName }, { 'base.branch': branchName }],
    }).select('number').lean();
    if (openPr) {
      throw ApiError.conflict(`Pull request #${openPr.number} is still open on this branch. Merge or close it first.`);
    }
    await File.deleteMany({ repository: repo._id, branch: branchName });
    await BranchBase.deleteMany({ repository: repo._id, branch: branchName });
    await Repository.updateOne({ _id: repo._id }, { $pull: { branches: branchName } });
  },

  async updateSettings(repo: IRepository, data: Record<string, unknown>): Promise<IRepository> {
    const update: Record<string, unknown> = { ...data };

    if (typeof data.name === 'string' && data.name !== repo.name) {
      const ownerUsername = (repo.owner as unknown as { username?: string }).username
        ?? (await User.findById(repo.owner).select('username').lean())?.username;
      const fullName = `${ownerUsername}/${data.name}`.toLowerCase();
      if (fullName !== repo.fullName && (await Repository.exists({ fullName, _id: { $ne: repo._id } }))) {
        throw ApiError.conflict('You already have a repository with that name');
      }
      update.fullName = fullName;
    }

    if (typeof data.defaultBranch === 'string' && !repo.branches.includes(data.defaultBranch)) {
      throw ApiError.badRequest(`Branch "${data.defaultBranch}" does not exist`);
    }

    if (data.isPrivate !== undefined) update.visibility = data.isPrivate ? 'private' : 'public';
    else if (data.visibility !== undefined) update.isPrivate = data.visibility === 'private';

    const updated = await Repository.findByIdAndUpdate(repo._id, update, { new: true, runValidators: true })
      .populate('owner', 'username displayName avatar');
    if (!updated) throw ApiError.notFound('Repository not found');
    return updated;
  },

  async listCollaborators(repo: IRepository) {
    const ids = repo.collaborators.map((c) => c.user);
    const users = await User.find({ _id: { $in: ids } }).select('username displayName avatar').lean();
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    return repo.collaborators
      .map((c) => ({ user: byId.get(c.user.toString()), permission: c.permission }))
      .filter((c) => c.user);
  },

  async setCollaborator(repo: IRepository, username: string, permission: 'read' | 'triage' | 'write' | 'admin') {
    const user = await User.findOne({ username: username.toLowerCase() }).select('_id username');
    if (!user) throw ApiError.notFound('User not found');
    const ownerId = (repo.owner as unknown as { _id?: mongoose.Types.ObjectId })._id ?? repo.owner;
    if (user._id.toString() === ownerId.toString()) throw ApiError.badRequest('The owner already has full access');

    const updated = await Repository.updateOne(
      { _id: repo._id, 'collaborators.user': user._id },
      { $set: { 'collaborators.$.permission': permission } }
    );
    if (updated.matchedCount === 0) {
      await Repository.updateOne({ _id: repo._id }, { $push: { collaborators: { user: user._id, permission } } });
    }
    return user;
  },

  async removeCollaborator(repo: IRepository, username: string): Promise<void> {
    const user = await User.findOne({ username: username.toLowerCase() }).select('_id');
    if (!user) throw ApiError.notFound('User not found');
    await Repository.updateOne({ _id: repo._id }, { $pull: { collaborators: { user: user._id } } });
  },

  /** Delete a repository and everything that belongs to it. */
  async delete(repoId: string): Promise<void> {
    await Promise.all([
      File.deleteMany({ repository: repoId }),
      Commit.deleteMany({ repository: repoId }),
      Issue.deleteMany({ repository: repoId }),
      PullRequest.deleteMany({ repository: repoId }),
      Comment.deleteMany({ repository: repoId }),
      Label.deleteMany({ repository: repoId }),
      Milestone.deleteMany({ repository: repoId }),
      RepositoryCounter.deleteMany({ repository: repoId }),
      BranchBase.deleteMany({ repository: repoId }),
      Event.deleteMany({ repository: repoId }),
      Release.deleteMany({ repository: repoId }),
      Webhook.deleteMany({ repository: repoId }),
      WebhookDelivery.deleteMany({ repository: repoId }),
      Notification.deleteMany({ repository: repoId }),
      Star.deleteMany({ repository: repoId }),
      Watch.deleteMany({ repository: repoId }),
      Fork.deleteMany({ $or: [{ parentRepository: repoId }, { forkedRepository: repoId }] }),
      User.updateMany({ pinnedRepositories: repoId }, { $pull: { pinnedRepositories: repoId } }),
    ]);
    await Repository.findByIdAndDelete(repoId);
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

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

function getMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'text/typescript', tsx: 'text/typescript', js: 'text/javascript',
    json: 'application/json', html: 'text/html', css: 'text/css',
    md: 'text/markdown', py: 'text/x-python', svg: 'image/svg+xml',
  };
  return map[ext || ''] || 'text/plain';
}
