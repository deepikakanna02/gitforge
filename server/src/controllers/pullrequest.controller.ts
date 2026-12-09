import { Response } from 'express';
import { PullRequest } from '@models/PullRequest.model';
import { Comment } from '@models/Comment.model';
import { Repository } from '@models/Repository.model';
import { Notification } from '@models/Notification.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { getNextPullRequestNumber } from '@models/RepositoryCounter.model';
import crypto from 'crypto';

const generateSha = () => crypto.randomBytes(20).toString('hex');

// ─── Helper: find repo and enforce private access ────────────────────────────

async function findRepoAndCheckAccess(fullName: string, userId?: string) {
  const repository = await Repository.findOne({ fullName: fullName.toLowerCase() });
  if (!repository) throw ApiError.notFound('Repository not found');

  if (repository.isPrivate) {
    if (!userId) throw ApiError.forbidden('This repository is private');
    const isOwner = repository.owner.toString() === userId;
    const isCollab = repository.collaborators.some((c) => c.user.toString() === userId);
    if (!isOwner && !isCollab) throw ApiError.forbidden('This repository is private');
  }

  return repository;
}

export const PullRequestController = {
  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user!._id.toString());

    // Validate input
    if (!req.body.title || typeof req.body.title !== 'string' || req.body.title.trim().length === 0) {
      throw ApiError.badRequest('Pull request title is required');
    }
    if (!req.body.head || typeof req.body.head !== 'string') {
      throw ApiError.badRequest('head branch is required');
    }

    // Atomic PR number generation — race-safe
    const number = await getNextPullRequestNumber(repository._id.toString());

    const pr = await PullRequest.create({
      number,
      repository: repository._id,
      title: req.body.title.trim(),
      body: req.body.body || '',
      isDraft: req.body.isDraft || false,
      author: req.user!._id,
      head: {
        branch: req.body.head,
        sha: generateSha(),
        repo: repository._id,
      },
      base: {
        branch: req.body.base || repository.defaultBranch,
        sha: generateSha(),
        repo: repository._id,
      },
      assignees: req.body.assignees || [],
      labels: req.body.labels || [],
    });

    if (repository.owner.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: repository.owner,
        sender: req.user!._id,
        type: 'pull_request',
        title: `New PR: ${pr.title}`,
        message: `${req.user!.username} opened PR #${number} in ${repository.name}`,
        link: `/${fullName}/pull/${number}`,
        repository: repository._id,
        resourceId: pr._id,
        resourceType: 'PullRequest',
      });

      // Emit real-time notification
      const io = (req as any).app.get('io');
      if (io) {
        const { emitNotification } = await import('@socket/notification.socket');
        emitNotification(io, repository.owner.toString(), notification);
      }
    }

    const populated = await pr.populate('author', 'username displayName avatar');
    res.status(201).json(ApiResponse.created('Pull request created', { pullRequest: populated }).toJSON());
  }),

  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const { state = 'open', page = '1', limit = '30' } = req.query as any;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit)));

    const filter: any = { repository: repository._id };
    if (state !== 'all') filter.state = state;

    const skip = (pageNum - 1) * limitNum;
    const [prs, total] = await Promise.all([
      PullRequest.find(filter)
        .populate('author', 'username displayName avatar')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .exec(),
      PullRequest.countDocuments(filter),
    ]);

    res.json(
      ApiResponse.ok('Pull requests retrieved', { pullRequests: prs }, buildPaginationMeta(total, pageNum, limitNum)).toJSON()
    );
  }),

  getOne: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const pr = await PullRequest.findOne({ repository: repository._id, number: parseInt(number) })
      .populate('author', 'username displayName avatar')
      .populate('assignees', 'username displayName avatar')
      .populate('reviewers.user', 'username displayName avatar')
      .populate('labels')
      .populate('mergedBy', 'username displayName avatar')
      .exec();

    if (!pr) throw ApiError.notFound('Pull request not found');

    const comments = await Comment.find({ parentId: pr._id, parentType: 'PullRequest', isDeleted: false })
      .populate('author', 'username displayName avatar')
      .sort({ createdAt: 1 })
      .exec();

    res.json(ApiResponse.ok('Pull request retrieved', { pullRequest: pr, comments }).toJSON());
  }),

  merge: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user!._id.toString());

    const pr = await PullRequest.findOne({ repository: repository._id, number: parseInt(number) });
    if (!pr) throw ApiError.notFound('Pull request not found');
    if (pr.state !== 'open') throw ApiError.badRequest('Pull request is not open');

    const mergeCommitSha = generateSha();
    const updated = await PullRequest.findByIdAndUpdate(
      pr._id,
      {
        state: 'merged',
        mergeCommitSha,
        mergedAt: new Date(),
        mergedBy: req.user!._id,
        mergeMethod: req.body.mergeMethod || 'merge',
      },
      { new: true }
    ).populate('author', 'username displayName avatar');

    // Notify PR author
    if (pr.author.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: pr.author,
        sender: req.user!._id,
        type: 'pull_request',
        title: `PR merged: ${pr.title}`,
        message: `Your PR #${number} was merged`,
        link: `/${fullName}/pull/${number}`,
        repository: repository._id,
        resourceId: pr._id,
      });

      // Emit real-time notification
      const io = (req as any).app.get('io');
      if (io) {
        const { emitNotification } = await import('@socket/notification.socket');
        emitNotification(io, pr.author.toString(), notification);
      }
    }

    res.json(ApiResponse.ok('Pull request merged', { pullRequest: updated }).toJSON());
  }),

  close: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user!._id.toString());

    const pr = await PullRequest.findOne({ repository: repository._id, number: parseInt(number) });
    if (!pr) throw ApiError.notFound('Pull request not found');

    const newState = pr.state === 'open' ? 'closed' : 'open';
    const updated = await PullRequest.findByIdAndUpdate(
      pr._id,
      {
        state: newState,
        ...(newState === 'closed' ? { closedAt: new Date(), closedBy: req.user!._id } : {}),
      },
      { new: true }
    );

    res.json(ApiResponse.ok(`Pull request ${newState}`, { pullRequest: updated }).toJSON());
  }),

  review: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user!._id.toString());

    const pr = await PullRequest.findOne({ repository: repository._id, number: parseInt(number) });
    if (!pr) throw ApiError.notFound('Pull request not found');

    const { state, body } = req.body; // 'approved' | 'changes_requested'

    // Update reviewer state
    const reviewerIdx = pr.reviewers.findIndex(
      (r) => r.user.toString() === req.user!._id.toString()
    );

    if (reviewerIdx >= 0) {
      pr.reviewers[reviewerIdx].state = state;
    } else {
      pr.reviewers.push({ user: req.user!._id, state });
    }

    await pr.save();

    // Add review comment if body provided
    if (body) {
      await Comment.create({
        body,
        author: req.user!._id,
        parentType: 'PullRequest',
        parentId: pr._id,
        repository: repository._id,
      });
    }

    const notification = await Notification.create({
      recipient: pr.author,
      sender: req.user!._id,
      type: 'pr_review',
      title: `PR review: ${state === 'approved' ? 'Approved' : 'Changes requested'}`,
      message: `${req.user!.username} reviewed your PR #${number}`,
      link: `/${fullName}/pull/${number}`,
      repository: repository._id,
      resourceId: pr._id,
    });

    // Emit real-time notification
    const io = (req as any).app.get('io');
    if (io) {
      const { emitNotification } = await import('@socket/notification.socket');
      emitNotification(io, pr.author.toString(), notification);
    }

    res.json(ApiResponse.ok('Review submitted', { state }).toJSON());
  }),

  addComment: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user!._id.toString());

    const pr = await PullRequest.findOne({ repository: repository._id, number: parseInt(number) });
    if (!pr) throw ApiError.notFound('Pull request not found');

    if (!req.body.body || typeof req.body.body !== 'string' || req.body.body.trim().length === 0) {
      throw ApiError.badRequest('Comment body is required');
    }

    const comment = await Comment.create({
      body: req.body.body,
      author: req.user!._id,
      parentType: 'PullRequest',
      parentId: pr._id,
      repository: repository._id,
      diffHunk: req.body.diffHunk,
      path: req.body.path,
      line: req.body.line,
      side: req.body.side,
    });

    await PullRequest.findByIdAndUpdate(pr._id, { $inc: { comments: 1 } });

    const populated = await comment.populate('author', 'username displayName avatar');
    res.status(201).json(ApiResponse.created('Comment added', { comment: populated }).toJSON());
  }),
};
