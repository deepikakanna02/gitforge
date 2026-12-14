import { Response } from 'express';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';
import { hasRole } from '@services/permission.service';
import { TagService, ReleaseService, archive } from '@services/release.service';
import { recordEvent } from '@services/activity.service';
import { emitRepoEvent, RepoEvents } from '@socket/events';
import { WatchService } from '@services/watch.service';
import { RepositoryRecord } from '@models/Repository.model';
import { IRelease } from '@models/Release.model';

/** Watchers hear about a release once, when it is published. */
const notifyRelease = (req: AuthRequest, repo: RepositoryRecord, release: IRelease) =>
  WatchService.notify(req, repo, req.user!._id, {
    type: 'release',
    title: `New release: ${release.name || release.tagName}`,
    message: `${req.user!.username} published ${release.tagName} in ${repo.fullName}`,
    link: `/${repo.fullName}/releases`,
    resourceId: release._id,
    resourceType: 'Release',
  });

const canWrite = (req: AuthRequest) => hasRole(req.repoRole!, 'write');

export const ReleaseController = {
  listTags: asyncHandler(async (req: AuthRequest, res: Response) => {
    const tags = await TagService.list(req.repo!);
    res.json(ApiResponse.ok('Tags retrieved', { tags }).toJSON());
  }),

  createTag: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repo = req.repo!;
    const tag = await TagService.create(repo, {
      name: req.body.name,
      branch: req.body.branch || repo.defaultBranch,
      message: req.body.message,
      userId: req.user!._id.toString(),
    });
    emitRepoEvent(req, repo._id.toString(), RepoEvents.RepoPush, { tag: tag.name, sha: tag.commitSha });
    res.status(201).json(ApiResponse.created('Tag created', { tag }).toJSON());
  }),

  deleteTag: asyncHandler(async (req: AuthRequest, res: Response) => {
    await TagService.remove(req.repo!, req.params.tag);
    res.json(ApiResponse.ok('Tag deleted', null).toJSON());
  }),

  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const page = Number(req.query.page ?? 1);
    const result = await ReleaseService.list(req.repo!, canWrite(req), page);
    res.json(ApiResponse.ok('Releases retrieved', { releases: result.releases, latestTag: result.latestTag }, result.meta).toJSON());
  }),

  get: asyncHandler(async (req: AuthRequest, res: Response) => {
    const release = await ReleaseService.get(req.repo!, req.params.tag, canWrite(req));
    res.json(ApiResponse.ok('Release retrieved', { release }).toJSON());
  }),

  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repo = req.repo!;
    const { release, createdTag } = await ReleaseService.create(repo, req.user!._id.toString(), req.body);
    if (createdTag) emitRepoEvent(req, repo._id.toString(), RepoEvents.RepoPush, { tag: release.tagName });
    if (!release.isDraft) {
      await recordEvent(req.user!._id, 'release_published', repo._id, { title: release.name, branch: release.tagName });
      await notifyRelease(req, repo, release);
    }
    res.status(201).json(ApiResponse.created('Release created', { release }).toJSON());
  }),

  update: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repo = req.repo!;
    const { release, published } = await ReleaseService.update(repo, req.params.tag, req.body);
    if (published) {
      await recordEvent(req.user!._id, 'release_published', repo._id, { title: release.name, branch: release.tagName });
      await notifyRelease(req, repo, release);
    }
    res.json(ApiResponse.ok('Release updated', { release }).toJSON());
  }),

  remove: asyncHandler(async (req: AuthRequest, res: Response) => {
    await ReleaseService.remove(req.repo!, req.params.tag);
    res.json(ApiResponse.ok('Release deleted', null).toJSON());
  }),

  archive: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repo = req.repo!;
    const { zip, filename } = await archive(repo, String(req.query.ref ?? repo.defaultBranch));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
    res.setHeader('Content-Length', String(zip.length));
    res.send(zip);
  }),
};
