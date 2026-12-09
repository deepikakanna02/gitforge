import crypto from 'crypto';
import mongoose from 'mongoose';
import { Repository, IRepository } from '@models/Repository.model';
import { File } from '@models/File.model';
import { Commit } from '@models/Commit.model';
import { Star, Watch, Fork } from '@models/Social.model';
import { User } from '@models/User.model';
import { Notification } from '@models/Notification.model';
import { ApiError } from '@utils/ApiError';
import { buildPaginationMeta } from '@utils/ApiResponse';

const generateSha = (content: string): string =>
  crypto.createHash('sha1').update(content + Date.now()).digest('hex');

export const RepositoryService = {
  async create(data: {
    name: string;
    description?: string;
    isPrivate?: boolean;
    owner: string;
    ownerType?: 'User' | 'Organization';
    license?: string;
    initWithReadme?: boolean;
    topics?: string[];
    homepage?: string;
  }): Promise<IRepository> {
    const owner = await User.findById(data.owner);
    if (!owner) throw ApiError.notFound('Owner not found');

    const fullName = `${owner.username}/${data.name}`.toLowerCase();
    const existing = await Repository.findOne({ fullName });
    if (existing) throw ApiError.conflict('Repository name already taken');

    const repo = await Repository.create({
      name: data.name,
      fullName,
      description: data.description || '',
      owner: data.owner,
      ownerType: data.ownerType || 'User',
      isPrivate: data.isPrivate || false,
      visibility: data.isPrivate ? 'private' : 'public',
      license: data.license || '',
      topics: data.topics || [],
      homepage: data.homepage || '',
      branches: ['main'],
      defaultBranch: 'main',
    });

    // Initialize README if requested
    if (data.initWithReadme) {
      const readmeContent = `# ${data.name}\n\n${data.description || 'A new repository'}\n`;
      const sha = generateSha(readmeContent);

      await File.create({
        repository: repo._id,
        branch: 'main',
        path: 'README.md',
        name: 'README.md',
        type: 'file',
        content: readmeContent,
        size: Buffer.byteLength(readmeContent),
        language: 'markdown',
        mimeType: 'text/markdown',
        sha,
        createdBy: data.owner,
        lastModifiedBy: data.owner,
      });

      const commit = await Commit.create({
        repository: repo._id,
        branch: 'main',
        sha: generateSha('initial'),
        shortSha: generateSha('initial').slice(0, 7),
        message: 'Initial commit',
        description: 'Add README.md',
        author: {
          user: data.owner,
          name: owner.displayName,
          email: owner.email,
          date: new Date(),
        },
        committer: {
          user: data.owner,
          name: owner.displayName,
          email: owner.email,
          date: new Date(),
        },
        files: [{ path: 'README.md', status: 'added', additions: readmeContent.split('\n').length, deletions: 0 }],
        additions: readmeContent.split('\n').length,
        deletions: 0,
        filesChanged: 1,
      });

      await File.findOneAndUpdate(
        { repository: repo._id, branch: 'main', path: 'README.md' },
        { lastCommit: commit._id }
      );

      await Repository.findByIdAndUpdate(repo._id, {
        $set: {
          totalCommits: 1,
          size: Math.ceil(Buffer.byteLength(readmeContent) / 1024),
          language: 'Markdown',
          languages: new Map([['Markdown', 100]]),
        },
      });

      // Return the fully updated repository instead of the stale original
      const updatedRepo = await Repository.findById(repo._id).populate('owner', 'username displayName avatar');
      return updatedRepo!;
    }

    return repo;
  },

  async findByFullName(fullName: string, userId?: string): Promise<IRepository> {
    const repo = await Repository.findOne({ fullName: fullName.toLowerCase() })
      .populate('owner', 'username displayName avatar')
      .exec();

    if (!repo) throw ApiError.notFound('Repository not found');

    if (repo.isPrivate) {
      if (!userId) throw ApiError.forbidden('This repository is private');
      const isOwner = repo.owner._id.toString() === userId;
      const isCollab = repo.collaborators.some((c) => c.user.toString() === userId);
      if (!isOwner && !isCollab) throw ApiError.forbidden('This repository is private');
    }

    // Increment view count
    await Repository.findByIdAndUpdate(repo._id, { $inc: { viewsCount: 1 } });

    return repo;
  },

  async getFiles(repoId: string, branch: string, path = ''): Promise<any[]> {
    const filter: any = { repository: repoId, branch, isDeleted: false };
    if (path) {
      // Get direct children of this path
      const escapedPath = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.path = { $regex: `^${escapedPath}/[^/]+$` };
    } else {
      // Root level — no slash in path
      filter.path = { $regex: '^[^/]+$' };
    }

    return File.find(filter)
      .populate('lastModifiedBy', 'username displayName avatar')
      .populate('lastCommit', 'message sha createdAt')
      .sort({ type: -1, name: 1 }) // directories first
      .exec();
  },

  async getFile(repoId: string, branch: string, filePath: string): Promise<any> {
    const file = await File.findOne({
      repository: repoId,
      branch,
      path: filePath,
      isDeleted: false,
    })
      .populate('lastModifiedBy', 'username displayName avatar')
      .populate('lastCommit', 'message sha shortSha createdAt')
      .exec();

    if (!file) throw ApiError.notFound('File not found');
    return file;
  },

  async createOrUpdateFile(data: {
    repoId: string;
    branch: string;
    path: string;
    content: string;
    message: string;
    userId: string;
    userName: string;
    userEmail: string;
  }): Promise<{ file: any; commit: any }> {
    const name = data.path.split('/').pop()!;
    const content = data.content;
    const sha = generateSha(content);
    const size = Buffer.byteLength(content);
    const language = detectLanguage(name);

    const existing = await File.findOne({
      repository: data.repoId,
      branch: data.branch,
      path: data.path,
    });

    // Build diff info
    const oldLines = existing?.content.split('\n').length || 0;
    const newLines = content.split('\n').length;
    const additions = Math.max(0, newLines - oldLines);
    const deletions = Math.max(0, oldLines - newLines);

    const commitSha = generateSha(data.message + data.userId);
    const commit = await Commit.create({
      repository: data.repoId,
      branch: data.branch,
      sha: commitSha,
      shortSha: commitSha.slice(0, 7),
      message: data.message,
      author: {
        user: data.userId,
        name: data.userName,
        email: data.userEmail,
        date: new Date(),
      },
      committer: {
        user: data.userId,
        name: data.userName,
        email: data.userEmail,
        date: new Date(),
      },
      parents: [],
      files: [{ path: data.path, status: existing ? 'modified' : 'added', additions, deletions }],
      additions,
      deletions,
      filesChanged: 1,
    });

    const fileData = {
      repository: data.repoId,
      branch: data.branch,
      path: data.path,
      name,
      type: 'file' as const,
      content,
      sha,
      size,
      language,
      mimeType: getMimeType(name),
      lastModifiedBy: data.userId,
      lastCommit: commit._id,
      createdBy: data.userId,
      isDeleted: false,
    };

    const file = existing
      ? await File.findByIdAndUpdate(existing._id, fileData, { new: true })
      : await File.create(fileData);

    await Repository.findByIdAndUpdate(data.repoId, {
      $inc: { totalCommits: 1 },
      $set: { pushedAt: new Date() },
    });

    return { file, commit };
  },

  async deleteFile(data: {
    repoId: string;
    branch: string;
    path: string;
    message: string;
    userId: string;
    userName: string;
    userEmail: string;
  }): Promise<any> {
    const file = await File.findOne({ repository: data.repoId, branch: data.branch, path: data.path });
    if (!file) throw ApiError.notFound('File not found');

    const commitSha = generateSha(data.message + data.userId);
    const commit = await Commit.create({
      repository: data.repoId,
      branch: data.branch,
      sha: commitSha,
      shortSha: commitSha.slice(0, 7),
      message: data.message,
      author: { user: data.userId, name: data.userName, email: data.userEmail, date: new Date() },
      committer: { user: data.userId, name: data.userName, email: data.userEmail, date: new Date() },
      files: [{ path: data.path, status: 'deleted', additions: 0, deletions: file.content.split('\n').length }],
      additions: 0,
      deletions: file.content.split('\n').length,
      filesChanged: 1,
    });

    await File.findByIdAndUpdate(file._id, { isDeleted: true });
    await Repository.findByIdAndUpdate(data.repoId, { $inc: { totalCommits: 1 } });

    return commit;
  },

  async getCommits(repoId: string, branch: string, page = 1, limit = 30): Promise<any> {
    const skip = (page - 1) * limit;
    const [commits, total] = await Promise.all([
      Commit.find({ repository: repoId, branch })
        .populate('author.user', 'username displayName avatar')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      Commit.countDocuments({ repository: repoId, branch }),
    ]);
    return { commits, meta: buildPaginationMeta(total, page, limit) };
  },

  async star(repoId: string, userId: string): Promise<{ starred: boolean }> {
    const existing = await Star.findOne({ user: userId, repository: repoId });
    if (existing) {
      await Star.findByIdAndDelete(existing._id);
      await Repository.findByIdAndUpdate(repoId, { $inc: { starsCount: -1 } });
      return { starred: false };
    }
    await Star.create({ user: userId, repository: repoId });
    await Repository.findByIdAndUpdate(repoId, { $inc: { starsCount: 1 } });

    // Notify owner
    const repo = await Repository.findById(repoId).populate('owner');
    if (repo && (repo.owner as any)._id.toString() !== userId) {
      await Notification.create({
        recipient: (repo.owner as any)._id,
        sender: userId,
        type: 'star',
        title: 'New star',
        message: `Someone starred ${repo.name}`,
        link: `/${repo.fullName}`,
        repository: repoId,
      });
    }

    return { starred: true };
  },

  async fork(repoId: string, userId: string): Promise<IRepository> {
    const parent = await Repository.findById(repoId).populate('owner', 'username');
    if (!parent) throw ApiError.notFound('Repository not found');

    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    const existing = await Fork.findOne({ user: userId, parentRepository: repoId });
    if (existing) throw ApiError.conflict('You have already forked this repository');

    // Create the forked repository (without README since we'll copy parent files)
    const forkedRepo = await this.create({
      name: parent.name,
      description: parent.description,
      isPrivate: false,
      owner: userId,
      ownerType: 'User',
    });

    await Repository.findByIdAndUpdate(forkedRepo._id, {
      isFork: true,
      forkedFrom: repoId,
      defaultBranch: parent.defaultBranch,
      branches: parent.branches,
      language: parent.language,
      languages: parent.languages,
      topics: parent.topics,
      license: parent.license,
      homepage: parent.homepage,
    });

    // Copy all files from all branches of the parent
    const parentFiles = await File.find({ repository: repoId, isDeleted: false }).lean();
    if (parentFiles.length > 0) {
      await File.insertMany(
        parentFiles.map((f) => ({
          ...f,
          _id: new mongoose.Types.ObjectId(),
          repository: forkedRepo._id,
          createdBy: userId,
          lastModifiedBy: userId,
          createdAt: new Date(),
          updatedAt: new Date(),
        }))
      );
    }

    // Copy all commits from parent (reference history)
    const parentCommits = await Commit.find({ repository: repoId }).lean();
    if (parentCommits.length > 0) {
      await Commit.insertMany(
        parentCommits.map((c) => ({
          ...c,
          _id: new mongoose.Types.ObjectId(),
          repository: forkedRepo._id,
          createdAt: new Date(),
          updatedAt: new Date(),
        }))
      );
    }

    // Update forked repo with accurate commit/size metadata from parent
    await Repository.findByIdAndUpdate(forkedRepo._id, {
      totalCommits: parent.totalCommits,
      size: parent.size,
    });

    await Fork.create({ user: userId, parentRepository: repoId, forkedRepository: forkedRepo._id });
    await Repository.findByIdAndUpdate(repoId, { $inc: { forksCount: 1 } });

    // Return fully updated fork
    const updatedFork = await Repository.findById(forkedRepo._id);
    return updatedFork!;
  },

  async getUserRepositories(userId: string, viewerId?: string, page = 1, limit = 30): Promise<any> {
    const skip = (page - 1) * limit;
    const filter: any = { owner: userId, ownerType: 'User' };

    // Only show private repos to owner
    if (userId !== viewerId) {
      filter.isPrivate = false;
    }

    const [repos, total] = await Promise.all([
      Repository.find(filter)
        .sort({ pushedAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      Repository.countDocuments(filter),
    ]);

    return { repositories: repos, meta: buildPaginationMeta(total, page, limit) };
  },

  async getTrending(period: 'daily' | 'weekly' | 'monthly' = 'weekly', language?: string, limit = 25): Promise<IRepository[]> {
    const dateMap = { daily: 1, weekly: 7, monthly: 30 };
    const days = dateMap[period];
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const filter: any = { isPrivate: false, createdAt: { $gte: since } };
    if (language) filter.language = language;

    return Repository.find(filter)
      .populate('owner', 'username displayName avatar')
      .sort({ starsCount: -1 })
      .limit(limit)
      .exec();
  },

  async searchRepositories(query: string, filters: { language?: string; sort?: string; order?: string }, page = 1, limit = 30): Promise<any> {
    const skip = (page - 1) * limit;
    const filter: any = { isPrivate: false };

    if (query) {
      // Escape special regex characters to prevent ReDoS
      const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { name: { $regex: escapedQuery, $options: 'i' } },
        { description: { $regex: escapedQuery, $options: 'i' } },
        { topics: { $in: [new RegExp(escapedQuery, 'i')] } },
      ];
    }

    if (filters.language) filter.language = filters.language;

    const sortMap: Record<string, any> = {
      stars: { starsCount: -1 },
      forks: { forksCount: -1 },
      updated: { pushedAt: -1 },
      created: { createdAt: -1 },
    };

    const sort = sortMap[filters.sort || 'stars'] || { starsCount: -1 };

    const [repos, total] = await Promise.all([
      Repository.find(filter)
        .populate('owner', 'username displayName avatar')
        .sort(sort)
        .skip(skip)
        .limit(limit)
        .exec(),
      Repository.countDocuments(filter),
    ]);

    return { repositories: repos, meta: buildPaginationMeta(total, page, limit) };
  },

  async createBranch(repoId: string, branchName: string, fromBranch: string): Promise<void> {
    const repo = await Repository.findById(repoId);
    if (!repo) throw ApiError.notFound('Repository not found');
    if (repo.branches.includes(branchName)) throw ApiError.conflict('Branch already exists');

    // Copy all files from source branch
    const files = await File.find({ repository: repoId, branch: fromBranch, isDeleted: false });
    if (files.length > 0) {
      await File.insertMany(
        files.map((f) => ({
          ...f.toObject(),
          _id: new mongoose.Types.ObjectId(),
          branch: branchName,
          createdAt: new Date(),
          updatedAt: new Date(),
        }))
      );
    }

    await Repository.findByIdAndUpdate(repoId, { $push: { branches: branchName } });
  },

  async deleteBranch(repoId: string, branchName: string, defaultBranch: string): Promise<void> {
    if (branchName === defaultBranch) throw ApiError.badRequest('Cannot delete the default branch');
    await File.updateMany({ repository: repoId, branch: branchName }, { isDeleted: true });
    await Repository.findByIdAndUpdate(repoId, { $pull: { branches: branchName } });
  },

  async updateSettings(repoId: string, data: Record<string, unknown>): Promise<IRepository> {
    const repo = await Repository.findByIdAndUpdate(repoId, data, { new: true, runValidators: true });
    if (!repo) throw ApiError.notFound('Repository not found');
    return repo;
  },

  async delete(repoId: string, userId: string): Promise<void> {
    const repo = await Repository.findById(repoId);
    if (!repo) throw ApiError.notFound('Repository not found');
    if (repo.owner.toString() !== userId) throw ApiError.forbidden('Only the owner can delete a repository');

    await Promise.all([
      File.deleteMany({ repository: repoId }),
      Commit.deleteMany({ repository: repoId }),
      Star.deleteMany({ repository: repoId }),
      Watch.deleteMany({ repository: repoId }),
      Fork.deleteMany({ parentRepository: repoId }),
      Repository.findByIdAndDelete(repoId),
    ]);
  },
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

function detectLanguage(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript',
    py: 'Python', rb: 'Ruby', java: 'Java', go: 'Go', rs: 'Rust',
    cpp: 'C++', c: 'C', cs: 'C#', php: 'PHP', swift: 'Swift', kt: 'Kotlin',
    html: 'HTML', css: 'CSS', scss: 'SCSS', json: 'JSON', md: 'Markdown',
    yml: 'YAML', yaml: 'YAML', sh: 'Shell', bash: 'Shell', dockerfile: 'Dockerfile',
    sql: 'SQL', graphql: 'GraphQL',
  };
  return map[ext || ''] || 'Text';
}

function getMimeType(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'text/typescript', tsx: 'text/typescript', js: 'text/javascript',
    json: 'application/json', html: 'text/html', css: 'text/css',
    md: 'text/markdown', py: 'text/x-python', jpg: 'image/jpeg',
    jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', svg: 'image/svg+xml',
  };
  return map[ext || ''] || 'text/plain';
}
