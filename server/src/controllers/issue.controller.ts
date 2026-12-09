import { Response } from 'express';
import { Issue } from '@models/Issue.model';
import { Comment } from '@models/Comment.model';
import { Label, Milestone } from '@models/Social.model';
import { Repository } from '@models/Repository.model';
import { Notification } from '@models/Notification.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { User } from '@models/User.model';
import { getNextIssueNumber } from '@models/RepositoryCounter.model';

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

// ─── Helper: escape regex input ──────────────────────────────────────────────

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const IssueController = {
  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user!._id.toString());

    // Validate required fields
    if (!req.body.title || typeof req.body.title !== 'string' || req.body.title.trim().length === 0) {
      throw ApiError.badRequest('Issue title is required');
    }
    if (req.body.title.length > 256) {
      throw ApiError.badRequest('Issue title must be 256 characters or less');
    }

    // Atomic number generation — race-safe
    const number = await getNextIssueNumber(repository._id.toString());

    const issue = await Issue.create({
      number,
      repository: repository._id,
      title: req.body.title.trim(),
      body: req.body.body || '',
      author: req.user!._id,
      assignees: req.body.assignees || [],
      labels: req.body.labels || [],
      milestone: req.body.milestone,
    });

    await Repository.findByIdAndUpdate(repository._id, { $inc: { openIssuesCount: 1 } });

    // Notify repo owner
    if (repository.owner.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: repository.owner,
        sender: req.user!._id,
        type: 'issue',
        title: `New issue: ${issue.title}`,
        message: `${req.user!.username} opened issue #${number} in ${repository.name}`,
        link: `/${fullName}/issues/${number}`,
        repository: repository._id,
        resourceId: issue._id,
        resourceType: 'Issue',
      });

      // Emit real-time notification
      const io = (req as any).app.get('io');
      if (io) {
        const { emitNotification } = await import('@socket/notification.socket');
        emitNotification(io, repository.owner.toString(), notification);
      }
    }

    const populated = await issue.populate([
      { path: 'author', select: 'username displayName avatar' },
      { path: 'assignees', select: 'username displayName avatar' },
      { path: 'labels' },
    ]);

    res.status(201).json(ApiResponse.created('Issue created', { issue: populated }).toJSON());
  }),

  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const {
      state = 'open',
      label,
      assignee,
      milestone,
      page = '1',
      limit = '30',
      sort = 'created',
      q,
    } = req.query as any;

    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    // Clamp pagination limits
    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit)));

    const filter: any = { repository: repository._id };
    if (state !== 'all') filter.state = state;
    if (label) filter.labels = label;
    if (assignee) {
      const assigneeUser = await User.findOne({ username: assignee });
      if (assigneeUser) filter.assignees = assigneeUser._id;
    }
    if (milestone) filter.milestone = milestone;
    if (q) {
      const escapedQ = escapeRegex(String(q));
      filter.$or = [
        { title: { $regex: escapedQ, $options: 'i' } },
        { body: { $regex: escapedQ, $options: 'i' } },
      ];
    }

    const sortMap: any = {
      created: { createdAt: -1 },
      updated: { updatedAt: -1 },
      comments: { comments: -1 },
    };
    const skip = (pageNum - 1) * limitNum;

    const [issues, total] = await Promise.all([
      Issue.find(filter)
        .populate('author', 'username displayName avatar')
        .populate('assignees', 'username displayName avatar')
        .populate('labels')
        .sort(sortMap[sort] || { createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .exec(),
      Issue.countDocuments(filter),
    ]);

    res.json(
      ApiResponse.ok('Issues retrieved', { issues }, buildPaginationMeta(total, pageNum, limitNum)).toJSON()
    );
  }),

  getOne: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const issue = await Issue.findOne({ repository: repository._id, number: parseInt(number) })
      .populate('author', 'username displayName avatar')
      .populate('assignees', 'username displayName avatar')
      .populate('labels')
      .populate('milestone')
      .populate('closedBy', 'username displayName avatar')
      .exec();

    if (!issue) throw ApiError.notFound('Issue not found');

    const comments = await Comment.find({ parentId: issue._id, parentType: 'Issue', isDeleted: false })
      .populate('author', 'username displayName avatar')
      .sort({ createdAt: 1 })
      .exec();

    res.json(ApiResponse.ok('Issue retrieved', { issue, comments }).toJSON());
  }),

  update: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const issue = await Issue.findOne({ repository: repository._id, number: parseInt(number) });
    if (!issue) throw ApiError.notFound('Issue not found');

    const allowed = ['title', 'body', 'assignees', 'labels', 'milestone'];
    const updateData: any = {};
    for (const field of allowed) {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    }

    const updated = await Issue.findByIdAndUpdate(issue._id, updateData, { new: true })
      .populate('author', 'username displayName avatar')
      .populate('labels');

    res.json(ApiResponse.ok('Issue updated', { issue: updated }).toJSON());
  }),

  closeOrReopen: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const issue = await Issue.findOne({ repository: repository._id, number: parseInt(number) });
    if (!issue) throw ApiError.notFound('Issue not found');

    const newState = issue.state === 'open' ? 'closed' : 'open';
    const updateData: any = {
      state: newState,
      stateReason: newState === 'closed' ? (req.body.reason || 'completed') : 'reopened',
    };

    if (newState === 'closed') {
      updateData.closedAt = new Date();
      updateData.closedBy = req.user!._id;
      await Repository.findByIdAndUpdate(repository._id, { $inc: { openIssuesCount: -1 } });
    } else {
      updateData.closedAt = undefined;
      updateData.closedBy = undefined;
      await Repository.findByIdAndUpdate(repository._id, { $inc: { openIssuesCount: 1 } });
    }

    const updated = await Issue.findByIdAndUpdate(issue._id, updateData, { new: true });
    res.json(ApiResponse.ok(`Issue ${newState}`, { issue: updated }).toJSON());
  }),

  addComment: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo, number } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const issue = await Issue.findOne({ repository: repository._id, number: parseInt(number) });
    if (!issue) throw ApiError.notFound('Issue not found');

    if (!req.body.body || typeof req.body.body !== 'string' || req.body.body.trim().length === 0) {
      throw ApiError.badRequest('Comment body is required');
    }

    const comment = await Comment.create({
      body: req.body.body,
      author: req.user!._id,
      parentType: 'Issue',
      parentId: issue._id,
      repository: repository._id,
    });

    await Issue.findByIdAndUpdate(issue._id, { $inc: { comments: 1 } });

    // Notify issue author
    if (issue.author.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: issue.author,
        sender: req.user!._id,
        type: 'issue_comment',
        title: `New comment on issue #${number}`,
        message: `${req.user!.username} commented on your issue`,
        link: `/${fullName}/issues/${number}`,
        repository: repository._id,
        resourceId: issue._id,
        resourceType: 'Issue',
      });

      // Emit real-time notification
      const io = (req as any).app.get('io');
      if (io) {
        const { emitNotification } = await import('@socket/notification.socket');
        emitNotification(io, issue.author.toString(), notification);
      }
    }

    const populated = await comment.populate('author', 'username displayName avatar');
    res.status(201).json(ApiResponse.created('Comment added', { comment: populated }).toJSON());
  }),

  // Labels
  createLabel: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const label = await Label.create({
      name: req.body.name,
      description: req.body.description,
      color: req.body.color.replace('#', ''),
      repository: repository._id,
    });

    res.status(201).json(ApiResponse.created('Label created', { label }).toJSON());
  }),

  listLabels: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const labels = await Label.find({ repository: repository._id }).sort({ name: 1 }).exec();
    res.json(ApiResponse.ok('Labels retrieved', { labels }).toJSON());
  }),

  // Milestones
  createMilestone: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const last = await Milestone.findOne({ repository: repository._id }).sort({ number: -1 });
    const number = (last?.number || 0) + 1;

    const milestone = await Milestone.create({
      number,
      title: req.body.title,
      description: req.body.description,
      dueDate: req.body.dueDate,
      repository: repository._id,
      creator: req.user!._id,
    });

    res.status(201).json(ApiResponse.created('Milestone created', { milestone }).toJSON());
  }),

  listMilestones: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { owner, repo } = req.params;
    const fullName = `${owner}/${repo}`.toLowerCase();
    const repository = await findRepoAndCheckAccess(fullName, req.user?._id.toString());

    const milestones = await Milestone.find({ repository: repository._id }).sort({ dueDate: 1 }).exec();
    res.json(ApiResponse.ok('Milestones retrieved', { milestones }).toJSON());
  }),
};
