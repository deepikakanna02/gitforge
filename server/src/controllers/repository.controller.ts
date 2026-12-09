import { Request, Response } from 'express';
import { RepositoryService } from '@services/repository.service';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';
import { ApiError } from '@utils/ApiError';
import { Repository } from '@models/Repository.model';
import { Star } from '@models/Social.model';

export const RepositoryController = {
  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repo = await RepositoryService.create({
      ...req.body,
      owner: req.user!._id.toString(),
    });
    res.status(201).json(ApiResponse.created('Repository created', { repository: repo }).toJSON());
  }),

  getByFullName: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const isStarred = req.user
      ? !!(await Star.findOne({ user: req.user._id, repository: repository._id }))
      : false;

    res.json(ApiResponse.ok('Repository retrieved', { repository, isStarred }).toJSON());
  }),

  getFiles: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const { branch = 'main', path = '' } = req.query as { branch?: string; path?: string };
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const files = await RepositoryService.getFiles(repository._id.toString(), branch, path);
    res.json(ApiResponse.ok('Files retrieved', { files }).toJSON());
  }),

  getFile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const { branch = 'main', path } = req.query as { branch?: string; path: string };
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    if (!path) throw ApiError.badRequest('path query parameter is required');

    // Validate branch name (alphanumeric, hyphens, underscores, dots, slashes)
    if (branch && !/^[a-zA-Z0-9._\-/]+$/.test(branch)) {
      throw ApiError.badRequest('Invalid branch name');
    }

    const file = await RepositoryService.getFile(repository._id.toString(), branch, path);
    res.json(ApiResponse.ok('File retrieved', { file }).toJSON());
  }),

  createOrUpdateFile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const result = await RepositoryService.createOrUpdateFile({
      repoId: repository._id.toString(),
      branch: req.body.branch || repository.defaultBranch,
      path: req.body.path,
      content: req.body.content,
      message: req.body.message,
      userId: req.user!._id.toString(),
      userName: req.user!.displayName,
      userEmail: req.user!.email,
    });

    res.status(201).json(ApiResponse.created('File saved', result).toJSON());
  }),

  deleteFile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const commit = await RepositoryService.deleteFile({
      repoId: repository._id.toString(),
      branch: req.body.branch || repository.defaultBranch,
      path: req.body.path,
      message: req.body.message,
      userId: req.user!._id.toString(),
      userName: req.user!.displayName,
      userEmail: req.user!.email,
    });

    res.json(ApiResponse.ok('File deleted', { commit }).toJSON());
  }),

  getCommits: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const { branch = 'main', page = '1', limit = '30' } = req.query as any;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const result = await RepositoryService.getCommits(
      repository._id.toString(),
      branch,
      parseInt(page),
      parseInt(limit)
    );

    res.json(ApiResponse.ok('Commits retrieved', result, result.meta).toJSON());
  }),

  star: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const result = await RepositoryService.star(repository._id.toString(), req.user!._id.toString());
    res.json(ApiResponse.ok(result.starred ? 'Repository starred' : 'Repository unstarred', result).toJSON());
  }),

  fork: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    const forked = await RepositoryService.fork(repository._id.toString(), req.user!._id.toString());
    res.status(201).json(ApiResponse.created('Repository forked', { repository: forked }).toJSON());
  }),

  getUserRepositories: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const { page = '1', limit = '30' } = req.query as any;
    const { User } = await import('@models/User.model');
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
    const { period = 'weekly', language, limit = '25' } = req.query as any;
    const repos = await RepositoryService.getTrending(period, language, parseInt(limit));
    res.json(ApiResponse.ok('Trending repositories', { repositories: repos }).toJSON());
  }),

  search: asyncHandler(async (req: Request, res: Response) => {
    const { q = '', language, sort, order, page = '1', limit = '30' } = req.query as any;
    const result = await RepositoryService.searchRepositories(q, { language, sort, order }, parseInt(page), parseInt(limit));
    res.json(ApiResponse.ok('Search results', result, result.meta).toJSON());
  }),

  createBranch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const { branchName, fromBranch } = req.body;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    await RepositoryService.createBranch(repository._id.toString(), branchName, fromBranch || repository.defaultBranch);
    res.status(201).json(ApiResponse.created('Branch created', { branchName }).toJSON());
  }),

  deleteBranch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, branch } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    await RepositoryService.deleteBranch(repository._id.toString(), branch, repository.defaultBranch);
    res.json(ApiResponse.ok('Branch deleted', null).toJSON());
  }),

  updateSettings: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    // Only the owner or admin collaborator can update settings
    const isOwner = repository.owner._id.toString() === req.user!._id.toString();
    const isAdmin = repository.collaborators.some(
      (c) => c.user.toString() === req.user!._id.toString() && c.permission === 'admin'
    );
    if (!isOwner && !isAdmin) throw ApiError.forbidden('Only the owner or admin collaborators can update settings');

    // Explicit allowlist — never allow protected fields to be set from request body
    const ALLOWED_SETTINGS = [
      'name', 'description', 'isPrivate', 'visibility', 'homepage',
      'topics', 'license', 'hasIssues', 'hasProjects', 'hasWiki',
      'hasDiscussions', 'defaultBranch', 'isArchived',
    ];

    const safeData: Record<string, unknown> = {};
    for (const field of ALLOWED_SETTINGS) {
      if (req.body[field] !== undefined) safeData[field] = req.body[field];
    }

    // Keep isPrivate and visibility in sync
    if (safeData.isPrivate !== undefined) {
      safeData.visibility = safeData.isPrivate ? 'private' : 'public';
    } else if (safeData.visibility !== undefined) {
      safeData.isPrivate = safeData.visibility === 'private';
    }

    const updated = await RepositoryService.updateSettings(repository._id.toString(), safeData);
    res.json(ApiResponse.ok('Settings updated', { repository: updated }).toJSON());
  }),

  delete: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`;
    const repository = await RepositoryService.findByFullName(fullName, req.user?._id.toString());

    await RepositoryService.delete(repository._id.toString(), req.user!._id.toString());
    res.json(ApiResponse.ok('Repository deleted', null).toJSON());
  }),
};
