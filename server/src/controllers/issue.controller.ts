import { Response } from 'express';
import mongoose from 'mongoose';
import { Issue } from '@models/Issue.model';
import { Comment } from '@models/Comment.model';
import { Label, Milestone } from '@models/Social.model';
import { Repository } from '@models/Repository.model';
import { Notification } from '@models/Notification.model';
import { User } from '@models/User.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { getNextIssueNumber } from '@models/RepositoryCounter.model';
import { hasRole, assertNotArchived } from '@services/permission.service';
import { searchTerm } from '@validators/common.validator';
import { emitRepoEvent, pushNotification, RepoEvents } from '@socket/events';

const POPULATE = [
  { path: 'author', select: 'username displayName avatar' },
  { path: 'assignees', select: 'username displayName avatar' },
  { path: 'labels' },
  { path: 'milestone' },
  { path: 'closedBy', select: 'username displayName avatar' },
];

async function findIssue(req: AuthRequest) {
  const issue = await Issue.findOne({ repository: req.repo!._id, number: Number(req.params.number) });
  if (!issue) throw ApiError.notFound('Issue not found');
  return issue;
}

function assertIssuesEnabled(req: AuthRequest) {
  if (req.repo!.hasIssues === false) throw ApiError.notFound('Issues are disabled for this repository');
}

/** Labels, assignees and milestone must belong to (or have access to) this repository. */
async function checkIssueRefs(req: AuthRequest, body: { labels?: string[]; assignees?: string[]; milestone?: string | null }) {
  const repoId = req.repo!._id;
  if (body.labels?.length) {
    const count = await Label.countDocuments({ _id: { $in: body.labels }, repository: repoId });
    if (count !== new Set(body.labels).size) throw ApiError.badRequest('One or more labels do not belong to this repository');
  }
  if (body.milestone) {
    if (!(await Milestone.exists({ _id: body.milestone, repository: repoId }))) {
      throw ApiError.badRequest('Milestone does not belong to this repository');
    }
  }
  if (body.assignees?.length) {
    const users = await User.countDocuments({ _id: { $in: body.assignees } });
    if (users !== new Set(body.assignees).size) throw ApiError.badRequest('One or more assignees do not exist');
  }
}

export const IssueController = {
  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    assertIssuesEnabled(req);
    assertNotArchived(repository);

    // Only triage+ may set labels, assignees and milestones when opening an issue.
    const canTriage = hasRole(req.repoRole!, 'triage');
    const refs = canTriage ? { labels: req.body.labels, assignees: req.body.assignees, milestone: req.body.milestone } : {};
    await checkIssueRefs(req, refs);

    const number = await getNextIssueNumber(repository._id.toString());
    const issue = await Issue.create({
      number,
      repository: repository._id,
      title: req.body.title,
      body: req.body.body || '',
      author: req.user!._id,
      assignees: refs.assignees || [],
      labels: refs.labels || [],
      milestone: refs.milestone || undefined,
    });
    await Repository.updateOne({ _id: repository._id }, { $inc: { openIssuesCount: 1 } });

    const ownerId = (repository.owner as unknown as { _id: mongoose.Types.ObjectId })._id.toString();
    if (ownerId !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: ownerId,
        sender: req.user!._id,
        type: 'issue',
        title: `New issue: ${issue.title}`,
        message: `${req.user!.username} opened issue #${number} in ${repository.name}`,
        link: `/${repository.fullName}/issues/${number}`,
        repository: repository._id,
        resourceId: issue._id,
        resourceType: 'Issue',
      });
      pushNotification(req, ownerId, notification);
    }

    const populated = await issue.populate(POPULATE);
    emitRepoEvent(req, repository._id.toString(), RepoEvents.IssueCreated, { number, issue: populated });
    res.status(201).json(ApiResponse.created('Issue created', { issue: populated }).toJSON());
  }),

  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const { state = 'open', label, assignee, milestone, page = 1, limit = 30, sort = 'created', q } = req.query as Record<string, string | number | undefined>;
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 30));

    const filter: Record<string, unknown> = { repository: repository._id };
    if (state !== 'all') filter.state = state;
    if (label) {
      // Accept a label id or a label name.
      const labelDoc = mongoose.isValidObjectId(label)
        ? { _id: label }
        : await Label.findOne({ repository: repository._id, name: String(label) }).select('_id').lean();
      filter.labels = labelDoc?._id ?? new mongoose.Types.ObjectId();
    }
    if (assignee) {
      const user = await User.findOne({ username: String(assignee).toLowerCase() }).select('_id').lean();
      filter.assignees = user?._id ?? new mongoose.Types.ObjectId();
    }
    if (milestone) filter.milestone = milestone;
    if (q) {
      const term = searchTerm(q);
      if (term) filter.$or = [{ title: { $regex: term, $options: 'i' } }, { body: { $regex: term, $options: 'i' } }];
    }

    const sortMap: Record<string, Record<string, 1 | -1>> = {
      created: { createdAt: -1 },
      updated: { updatedAt: -1 },
      comments: { comments: -1 },
    };

    const [issues, total, openCount, closedCount] = await Promise.all([
      Issue.find(filter)
        .populate(POPULATE.slice(0, 3))
        .sort(sortMap[String(sort)] || sortMap.created)
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .exec(),
      Issue.countDocuments(filter),
      Issue.countDocuments({ repository: repository._id, state: 'open' }),
      Issue.countDocuments({ repository: repository._id, state: 'closed' }),
    ]);

    res.json(
      ApiResponse.ok('Issues retrieved', { issues, counts: { open: openCount, closed: closedCount } }, buildPaginationMeta(total, pageNum, limitNum)).toJSON()
    );
  }),

  getOne: asyncHandler(async (req: AuthRequest, res: Response) => {
    const issue = await Issue.findOne({ repository: req.repo!._id, number: Number(req.params.number) }).populate(POPULATE).exec();
    if (!issue) throw ApiError.notFound('Issue not found');

    const comments = await Comment.find({ parentId: issue._id, parentType: 'Issue', isDeleted: false })
      .populate('author', 'username displayName avatar')
      .sort({ createdAt: 1 })
      .exec();

    const isAuthor = !!req.user && issue.author._id.toString() === req.user._id.toString();
    const canTriage = hasRole(req.repoRole!, 'triage') && !req.repo!.isArchived;
    res.json(
      ApiResponse.ok('Issue retrieved', {
        issue,
        comments,
        permissions: { canEdit: (isAuthor || canTriage) && !req.repo!.isArchived, canTriage, canComment: !!req.user && !req.repo!.isArchived },
      }).toJSON()
    );
  }),

  update: asyncHandler(async (req: AuthRequest, res: Response) => {
    assertNotArchived(req.repo!);
    const issue = await findIssue(req);
    const isAuthor = issue.author.toString() === req.user!._id.toString();
    const canTriage = hasRole(req.repoRole!, 'triage');

    const update: Record<string, unknown> = {};
    if (req.body.title !== undefined || req.body.body !== undefined) {
      if (!isAuthor && !canTriage) throw ApiError.forbidden('Only the author or maintainers can edit this issue');
      if (req.body.title !== undefined) update.title = req.body.title;
      if (req.body.body !== undefined) update.body = req.body.body;
    }
    const triageFields = ['labels', 'assignees', 'milestone'] as const;
    if (triageFields.some((f) => req.body[f] !== undefined)) {
      if (!canTriage) throw ApiError.forbidden('Only maintainers can change labels, assignees or milestones');
      await checkIssueRefs(req, req.body);
      for (const f of triageFields) if (req.body[f] !== undefined) update[f] = req.body[f];
    }

    const updated = await Issue.findByIdAndUpdate(issue._id, update, { new: true, runValidators: true }).populate(POPULATE);
    emitRepoEvent(req, req.repo!._id.toString(), RepoEvents.IssueUpdated, { number: issue.number, issue: updated });
    res.json(ApiResponse.ok('Issue updated', { issue: updated }).toJSON());
  }),

  /**
   * Close or reopen. Send `{ state: 'open' | 'closed' }` for an explicit transition;
   * with no state the call toggles, as it always has.
   */
  closeOrReopen: asyncHandler(async (req: AuthRequest, res: Response) => {
    assertNotArchived(req.repo!);
    const issue = await findIssue(req);
    const isAuthor = issue.author.toString() === req.user!._id.toString();
    if (!isAuthor && !hasRole(req.repoRole!, 'triage')) {
      throw ApiError.forbidden('Only the author or maintainers can close or reopen this issue');
    }

    const newState: 'open' | 'closed' = req.body.state ?? (issue.state === 'open' ? 'closed' : 'open');
    if (newState === issue.state) {
      const current = await issue.populate(POPULATE);
      res.json(ApiResponse.ok(`Issue already ${newState}`, { issue: current }).toJSON());
      return;
    }

    // Only flip if the state is still what we read, so double submits cannot double-count.
    const update =
      newState === 'closed'
        ? { $set: { state: 'closed', stateReason: req.body.reason || 'completed', closedAt: new Date(), closedBy: req.user!._id } }
        : { $set: { state: 'open', stateReason: 'reopened' }, $unset: { closedAt: 1, closedBy: 1 } };
    const updated = await Issue.findOneAndUpdate({ _id: issue._id, state: issue.state }, update, { new: true }).populate(POPULATE);
    if (!updated) throw ApiError.conflict('The issue changed while you were editing it. Reload and try again.');

    await Repository.updateOne({ _id: req.repo!._id }, { $inc: { openIssuesCount: newState === 'closed' ? -1 : 1 } });
    emitRepoEvent(req, req.repo!._id.toString(), RepoEvents.IssueUpdated, { number: issue.number, issue: updated });
    res.json(ApiResponse.ok(`Issue ${newState}`, { issue: updated }).toJSON());
  }),

  addComment: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    assertNotArchived(repository);
    const issue = await findIssue(req);
    if (issue.isLocked && !hasRole(req.repoRole!, 'triage')) throw ApiError.forbidden('This conversation is locked');

    const comment = await Comment.create({
      body: req.body.body,
      author: req.user!._id,
      parentType: 'Issue',
      parentId: issue._id,
      repository: repository._id,
    });
    await Issue.updateOne({ _id: issue._id }, { $inc: { comments: 1 } });

    if (issue.author.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: issue.author,
        sender: req.user!._id,
        type: 'issue_comment',
        title: `New comment on issue #${issue.number}`,
        message: `${req.user!.username} commented on your issue`,
        link: `/${repository.fullName}/issues/${issue.number}`,
        repository: repository._id,
        resourceId: issue._id,
        resourceType: 'Issue',
      });
      pushNotification(req, issue.author.toString(), notification);
    }

    const populated = await comment.populate('author', 'username displayName avatar');
    emitRepoEvent(req, repository._id.toString(), RepoEvents.IssueComment, { number: issue.number, comment: populated });
    res.status(201).json(ApiResponse.created('Comment added', { comment: populated }).toJSON());
  }),

  createLabel: asyncHandler(async (req: AuthRequest, res: Response) => {
    const label = await Label.create({
      name: req.body.name,
      description: req.body.description,
      color: req.body.color,
      repository: req.repo!._id,
    }).catch((err) => {
      if (err?.code === 11000) throw ApiError.conflict('A label with that name already exists');
      throw err;
    });
    res.status(201).json(ApiResponse.created('Label created', { label }).toJSON());
  }),

  listLabels: asyncHandler(async (req: AuthRequest, res: Response) => {
    const labels = await Label.find({ repository: req.repo!._id }).sort({ name: 1 }).exec();
    res.json(ApiResponse.ok('Labels retrieved', { labels }).toJSON());
  }),

  createMilestone: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repoId = req.repo!._id;
    // Retry on the unique (repository, number) index instead of racing.
    for (let attempt = 0; attempt < 5; attempt++) {
      const last = await Milestone.findOne({ repository: repoId }).sort({ number: -1 }).select('number').lean();
      try {
        const milestone = await Milestone.create({
          number: (last?.number || 0) + 1,
          title: req.body.title,
          description: req.body.description,
          dueDate: req.body.dueDate,
          repository: repoId,
          creator: req.user!._id,
        });
        res.status(201).json(ApiResponse.created('Milestone created', { milestone }).toJSON());
        return;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    throw ApiError.conflict('Could not create the milestone, please retry');
  }),

  listMilestones: asyncHandler(async (req: AuthRequest, res: Response) => {
    const milestones = await Milestone.find({ repository: req.repo!._id }).sort({ dueDate: 1, number: 1 }).exec();
    res.json(ApiResponse.ok('Milestones retrieved', { milestones }).toJSON());
  }),
};
