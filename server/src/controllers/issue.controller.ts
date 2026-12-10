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
import { repoOwnerUserIds } from '@services/organization.service';
import { WatchService } from '@services/watch.service';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { getNextIssueNumber } from '@models/RepositoryCounter.model';
import { hasRole, assertNotArchived } from '@services/permission.service';
import { searchTerm } from '@validators/common.validator';
import { emitRepoEvent, pushNotification, RepoEvents } from '@socket/events';
import { recordEvent } from '@services/activity.service';
import { PullRequest } from '@models/PullRequest.model';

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

    // The repository's owner, or an organization's owners, hear about new issues; so do watchers.
    const owners = await repoOwnerUserIds(repository);
    for (const ownerId of owners) {
      if (ownerId === req.user!._id.toString()) continue;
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
    await WatchService.notify(req, repository, req.user!._id, {
      type: 'issue',
      title: `New issue: ${issue.title}`,
      message: `${req.user!.username} opened issue #${number} in ${repository.fullName}`,
      link: `/${repository.fullName}/issues/${number}`,
      resourceId: issue._id,
      resourceType: 'Issue',
    }, owners);

    await recordEvent(req.user!._id, 'issue_opened', repository._id, { number, title: issue.title });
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
        .populate([...POPULATE.slice(0, 3), { path: 'milestone', select: 'title number state' }])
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
    await recordEvent(req.user!._id, newState === 'closed' ? 'issue_closed' : 'issue_reopened', req.repo!._id, {
      number: issue.number,
      title: issue.title,
    });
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

  /** Labels, each with the number of open issues that carry it (additive field). */
  listLabels: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repoId = req.repo!._id;
    const [labels, counts] = await Promise.all([
      Label.find({ repository: repoId }).sort({ name: 1 }).lean(),
      Issue.aggregate<{ _id: mongoose.Types.ObjectId; n: number }>([
        { $match: { repository: repoId, state: 'open' } },
        { $unwind: '$labels' },
        { $group: { _id: '$labels', n: { $sum: 1 } } },
      ]),
    ]);
    const byId = new Map(counts.map((c) => [c._id.toString(), c.n]));
    res.json(
      ApiResponse.ok('Labels retrieved', {
        labels: labels.map((l) => ({ ...l, openIssues: byId.get(l._id.toString()) ?? 0 })),
      }).toJSON()
    );
  }),

  updateLabel: asyncHandler(async (req: AuthRequest, res: Response) => {
    const label = await Label.findOneAndUpdate(
      { _id: req.params.labelId, repository: req.repo!._id },
      { $set: req.body },
      { new: true, runValidators: true }
    ).catch((err) => {
      if (err?.code === 11000) throw ApiError.conflict('A label with that name already exists');
      throw err;
    });
    if (!label) throw ApiError.notFound('Label not found');
    res.json(ApiResponse.ok('Label updated', { label }).toJSON());
  }),

  /** Deleting a label also takes it off every issue and pull request that had it. */
  deleteLabel: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repoId = req.repo!._id;
    const label = await Label.findOneAndDelete({ _id: req.params.labelId, repository: repoId });
    if (!label) throw ApiError.notFound('Label not found');
    await Promise.all([
      Issue.updateMany({ repository: repoId, labels: label._id }, { $pull: { labels: label._id } }),
      PullRequest.updateMany({ repository: repoId, labels: label._id }, { $pull: { labels: label._id } }),
    ]);
    res.json(ApiResponse.ok('Label deleted', null).toJSON());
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

  /**
   * Milestones with issue counts worked out now, not read from the stored counters (which
   * nothing kept up to date). Filter with ?state=open|closed|all; the default stays "all".
   */
  listMilestones: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repoId = req.repo!._id;
    const state = (req.query.state as string | undefined) ?? 'all';
    const filter: Record<string, unknown> = { repository: repoId };
    if (state !== 'all') filter.state = state;
    const [milestones, counts] = await Promise.all([
      Milestone.find(filter).sort({ dueDate: 1, number: 1 }).lean(),
      Issue.aggregate<{ _id: { m: mongoose.Types.ObjectId; s: string }; n: number }>([
        { $match: { repository: repoId, milestone: { $ne: null } } },
        { $group: { _id: { m: '$milestone', s: '$state' }, n: { $sum: 1 } } },
      ]),
    ]);
    const count = (id: mongoose.Types.ObjectId, s: string) =>
      counts.find((c) => c._id.m.toString() === id.toString() && c._id.s === s)?.n ?? 0;
    res.json(
      ApiResponse.ok('Milestones retrieved', {
        milestones: milestones.map((m) => ({ ...m, openIssues: count(m._id, 'open'), closedIssues: count(m._id, 'closed') })),
      }).toJSON()
    );
  }),

  updateMilestone: asyncHandler(async (req: AuthRequest, res: Response) => {
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    for (const key of ['title', 'description'] as const) if (req.body[key] !== undefined) set[key] = req.body[key];
    if (req.body.dueDate === null) unset.dueDate = 1;
    else if (req.body.dueDate !== undefined) set.dueDate = req.body.dueDate;
    if (req.body.state === 'closed') Object.assign(set, { state: 'closed', closedAt: new Date() });
    if (req.body.state === 'open') {
      set.state = 'open';
      unset.closedAt = 1;
    }
    const milestone = await Milestone.findOneAndUpdate(
      { repository: req.repo!._id, number: Number(req.params.milestoneNumber) },
      { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { new: true, runValidators: true }
    );
    if (!milestone) throw ApiError.notFound('Milestone not found');
    res.json(ApiResponse.ok('Milestone updated', { milestone }).toJSON());
  }),

  /** Deleting a milestone leaves its issues in place, just without a milestone. */
  deleteMilestone: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repoId = req.repo!._id;
    const milestone = await Milestone.findOneAndDelete({ repository: repoId, number: Number(req.params.milestoneNumber) });
    if (!milestone) throw ApiError.notFound('Milestone not found');
    await Promise.all([
      Issue.updateMany({ repository: repoId, milestone: milestone._id }, { $unset: { milestone: 1 } }),
      PullRequest.updateMany({ repository: repoId, milestone: milestone._id }, { $unset: { milestone: 1 } }),
    ]);
    res.json(ApiResponse.ok('Milestone deleted', null).toJSON());
  }),
};
