import { Request, Response } from 'express';
import { RepositoryService } from '@services/repository.service';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';
import { repoOwnerUserIds, OrganizationService, orgRoleOf } from '@services/organization.service';
import { ApiError } from '@utils/ApiError';
import { Star } from '@models/Social.model';
import { Commit } from '@models/Commit.model';
import { User } from '@models/User.model';
import { Notification } from '@models/Notification.model';
import { emitRepoEvent, pushNotification, RepoEvents } from '@socket/events';
import { hasRole } from '@services/permission.service';
import { diffBranches } from '@services/merge.service';
import { recordEvent, ActivityService } from '@services/activity.service';
import { resolveRef } from '@services/release.service';
import { WatchService } from '@services/watch.service';

const author = (req: AuthRequest) => ({
  userId: req.user!._id.toString(),
  userName: req.user!.displayName || req.user!.username,
  userEmail: req.user!.email,
});

async function tagCommitDate(repoId: unknown, sha: string, fallback: Date): Promise<Date> {
  const c = await Commit.findOne({ repository: repoId, sha }).select('createdAt').lean();
  return c?.createdAt ?? fallback;
}

const pushPayload = (branch: string, commit: { sha: string; message: string }) => ({
  branch,
  sha: commit.sha,
  message: commit.message.split(/\r?\n/)[0].slice(0, 200),
});

export const RepositoryController = {
  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner: ownerName, ...body } = req.body as { owner?: string; name: string };
    let organization: string | undefined;
    if (ownerName && ownerName.toLowerCase() !== req.user!.username.toLowerCase()) {
      const org = await OrganizationService.find(ownerName);
      const role = orgRoleOf(org, req.user!._id);
      if (!role) throw ApiError.forbidden(`You are not a member of ${org.username}`);
      if (role !== 'owner' && !org.membersCanCreateRepos) throw ApiError.forbidden(`Only owners can create repositories in ${org.username}`);
      organization = org.username;
    }
    const repo = await RepositoryService.create({ ...body, organization, owner: req.user!._id.toString() });
    await recordEvent(req.user!._id, 'repo_created', repo._id);
    res.status(201).json(ApiResponse.created('Repository created', { repository: repo }).toJSON());
  }),

  transfer: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = await RepositoryService.transfer(req.repo!, req.user!._id.toString(), req.body.newOwner);
    res.json(ApiResponse.ok(`Repository transferred to ${repository.fullName}`, { repository }).toJSON());
  }),

  getByFullName: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    await RepositoryService.incrementViews(repository._id.toString());
    const isStarred = req.user ? !!(await Star.exists({ user: req.user._id, repository: repository._id })) : false;
    const isWatching = await WatchService.isWatching(repository._id, req.user?._id);
    const role = req.repoRole!;
    res.json(
      ApiResponse.ok('Repository retrieved', {
        repository,
        isStarred,
        isWatching,
        // Additive: lets the client show only the controls the viewer can use.
        permissions: {
          role,
          canWrite: hasRole(role, 'write') && !repository.isArchived,
          canTriage: hasRole(role, 'triage') && !repository.isArchived,
          canAdmin: hasRole(role, 'admin'),
          isOwner: role === 'owner',
        },
      }).toJSON()
    );
  }),

  getFiles: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const { branch = repository.defaultBranch, path = '' } = req.query as { branch?: string; path?: string };
    // `branch` may also name a tag (additive): its frozen files are served read-only.
    const ref = resolveRef(repository, branch);
    const files = await RepositoryService.getFiles(repository._id.toString(), ref.storage, path);
    res.json(ApiResponse.ok('Files retrieved', { files }).toJSON());
  }),

  getFile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const { branch = repository.defaultBranch, path } = req.query as { branch?: string; path?: string };
    if (!path) throw ApiError.badRequest('path query parameter is required');
    const ref = resolveRef(repository, branch);
    const file = await RepositoryService.getFile(repository._id.toString(), ref.storage, path);
    res.json(ApiResponse.ok('File retrieved', { file }).toJSON());
  }),

  createOrUpdateFile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const branch = req.body.branch || repository.defaultBranch;
    const result = await RepositoryService.createOrUpdateFile({
      repo: repository,
      branch,
      path: req.body.path,
      content: req.body.content,
      message: req.body.message,
      description: req.body.description,
      ...author(req),
    });
    emitRepoEvent(req, repository._id.toString(), RepoEvents.RepoPush, { branch, sha: result.commit.sha, path: req.body.path });
    await recordEvent(req.user!._id, 'push', repository._id, pushPayload(branch, result.commit));
    res.status(201).json(ApiResponse.created('File saved', result).toJSON());
  }),

  deleteFile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const branch = req.body.branch || repository.defaultBranch;
    const commit = await RepositoryService.deleteFile({
      repo: repository,
      branch,
      path: req.body.path,
      message: req.body.message,
      ...author(req),
    });
    emitRepoEvent(req, repository._id.toString(), RepoEvents.RepoPush, { branch, sha: commit.sha, path: req.body.path });
    await recordEvent(req.user!._id, 'push', repository._id, pushPayload(branch, commit));
    res.json(ApiResponse.ok('File deleted', { commit }).toJSON());
  }),

  getCommits: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const { branch = repository.defaultBranch, page = 1, limit = 30 } = req.query as unknown as {
      branch?: string;
      page?: number;
      limit?: number;
    };
    const ref = resolveRef(repository, branch);
    // A tag's history is its source branch up to the tagged commit.
    const result =
      ref.kind === 'branch'
        ? await RepositoryService.getCommits(repository._id.toString(), branch, Number(page), Number(limit))
        : await RepositoryService.getCommits(repository._id.toString(), ref.branch ?? '', Number(page), Number(limit), await tagCommitDate(repository._id, ref.commitSha, ref.createdAt));
    res.json(ApiResponse.ok('Commits retrieved', result, result.meta).toJSON());
  }),

  getCommit: asyncHandler(async (req: AuthRequest, res: Response) => {
    const commit = await RepositoryService.getCommit(req.repo!._id.toString(), req.params.sha.toLowerCase());
    res.json(ApiResponse.ok('Commit retrieved', { commit }).toJSON());
  }),

  compare: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const { base, head } = req.query as { base: string; head: string };
    await RepositoryService.assertBranch(repository, base);
    await RepositoryService.assertBranch(repository, head);
    if (base === head) throw ApiError.badRequest('Choose two different branches to compare');
    const comparison = await diffBranches(repository._id.toString(), base, head);
    res.json(ApiResponse.ok('Comparison ready', { comparison }).toJSON());
  }),

  star: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const result = await RepositoryService.star(repository._id.toString(), req.user!._id.toString());

    if (result.starred) await recordEvent(req.user!._id, 'starred', repository._id);
    for (const ownerId of result.starred ? await repoOwnerUserIds(repository) : []) {
      if (ownerId === req.user!._id.toString()) continue;
      const notification = await Notification.create({
        recipient: ownerId,
        sender: req.user!._id,
        type: 'star',
        title: 'New star',
        message: `${req.user!.username} starred ${repository.name}`,
        link: `/${repository.fullName}`,
        repository: repository._id,
      });
      pushNotification(req, ownerId, notification);
    }
    res.json(ApiResponse.ok(result.starred ? 'Repository starred' : 'Repository unstarred', result).toJSON());
  }),

  /** Watch or stop watching. Watchers are notified about new issues, pull requests, merges and releases. */
  watch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const result = await WatchService.toggle(req.repo!._id, req.user!._id);
    res.json(ApiResponse.ok(result.watching ? 'Watching repository' : 'Stopped watching repository', result).toJSON());
  }),

  fork: asyncHandler(async (req: AuthRequest, res: Response) => {
    const forked = await RepositoryService.fork(req.repo!, req.user!._id.toString());
    await recordEvent(req.user!._id, 'repo_forked', forked._id, { from: req.repo!.fullName });
    res.status(201).json(ApiResponse.created('Repository forked', { repository: forked }).toJSON());
  }),

  getUserRepositories: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const { page = '1', limit = '30' } = req.query as Record<string, string>;
    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');
    const result = await RepositoryService.getUserRepositories(
      user._id.toString(),
      req.user?._id.toString(),
      parseInt(page),
      parseInt(limit)
    );
    res.json(ApiResponse.ok('Repositories retrieved', result, result.meta).toJSON());
  }),

  getTrending: asyncHandler(async (req: Request, res: Response) => {
    const { period = 'weekly', language, limit = '25' } = req.query as Record<string, string>;
    const repos = await RepositoryService.getTrending(period, language, parseInt(limit));
    res.json(ApiResponse.ok('Trending repositories', { repositories: repos }).toJSON());
  }),

  search: asyncHandler(async (req: Request, res: Response) => {
    const { q = '', language, sort, page = '1', limit = '30' } = req.query as Record<string, string>;
    const result = await RepositoryService.searchRepositories(q, { language, sort }, parseInt(page), parseInt(limit));
    res.json(ApiResponse.ok('Search results', result, result.meta).toJSON());
  }),

  createBranch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const { branchName, fromBranch } = req.body;
    await RepositoryService.createBranch(repository, branchName, fromBranch || repository.defaultBranch);
    emitRepoEvent(req, repository._id.toString(), RepoEvents.RepoPush, { branch: branchName, action: 'branch_created' });
    await recordEvent(req.user!._id, 'branch_created', repository._id, { branch: branchName });
    res.status(201).json(ApiResponse.created('Branch created', { branchName }).toJSON());
  }),

  deleteBranch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    await RepositoryService.deleteBranch(repository, req.params.branch);
    emitRepoEvent(req, repository._id.toString(), RepoEvents.RepoPush, { branch: req.params.branch, action: 'branch_deleted' });
    await recordEvent(req.user!._id, 'branch_deleted', repository._id, { branch: req.params.branch });
    res.json(ApiResponse.ok('Branch deleted', null).toJSON());
  }),

  /** Every branch with its latest commit and any open pull request from it. */
  listBranches: asyncHandler(async (req: AuthRequest, res: Response) => {
    const branches = await RepositoryService.listBranches(req.repo!);
    res.json(ApiResponse.ok('Branches', { branches }).toJSON());
  }),

  activity: asyncHandler(async (req: AuthRequest, res: Response) => {
    const pageNo = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const result = await ActivityService.forRepository(req.repo!._id, pageNo);
    res.json(ApiResponse.ok('Activity', result).toJSON());
  }),

  updateSettings: asyncHandler(async (req: AuthRequest, res: Response) => {
    // Body is validated with a strict allowlist (updateSettingsSchema).
    const updated = await RepositoryService.updateSettings(req.repo!, req.body);
    res.json(ApiResponse.ok('Settings updated', { repository: updated }).toJSON());
  }),

  listCollaborators: asyncHandler(async (req: AuthRequest, res: Response) => {
    const collaborators = await RepositoryService.listCollaborators(req.repo!);
    res.json(ApiResponse.ok('Collaborators', { collaborators }).toJSON());
  }),

  addCollaborator: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const user = await RepositoryService.setCollaborator(repository, req.body.username, req.body.permission);
    const notification = await Notification.create({
      recipient: user._id,
      sender: req.user!._id,
      type: 'repository',
      title: 'Repository access',
      message: `${req.user!.username} gave you ${req.body.permission} access to ${repository.fullName}`,
      link: `/${repository.fullName}`,
      repository: repository._id,
    }).catch(() => null);
    if (notification) pushNotification(req, user._id.toString(), notification);
    res.json(ApiResponse.ok('Collaborator saved', { username: user.username, permission: req.body.permission }).toJSON());
  }),

  removeCollaborator: asyncHandler(async (req: AuthRequest, res: Response) => {
    await RepositoryService.removeCollaborator(req.repo!, req.params.username);
    res.json(ApiResponse.ok('Collaborator removed', null).toJSON());
  }),

  delete: asyncHandler(async (req: AuthRequest, res: Response) => {
    await RepositoryService.delete(req.repo!._id.toString());
    res.json(ApiResponse.ok('Repository deleted', null).toJSON());
  }),
};
