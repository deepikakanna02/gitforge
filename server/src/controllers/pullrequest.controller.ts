import { Response } from 'express';
import mongoose from 'mongoose';
import { PullRequest, IPullRequest } from '@models/PullRequest.model';
import { Comment } from '@models/Comment.model';
import { Commit } from '@models/Commit.model';
import { Notification } from '@models/Notification.model';
import { Label } from '@models/Social.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { getNextPullRequestNumber } from '@models/RepositoryCounter.model';
import { hasRole, assertNotArchived } from '@services/permission.service';
import { compareBranches, applyMerge, diffBranches } from '@services/merge.service';
import { emitRepoEvent, pushNotification, RepoEvents } from '@socket/events';

const POPULATE = [
  { path: 'author', select: 'username displayName avatar' },
  { path: 'assignees', select: 'username displayName avatar' },
  { path: 'reviewers.user', select: 'username displayName avatar' },
  { path: 'labels' },
  { path: 'mergedBy', select: 'username displayName avatar' },
];

async function findPull(req: AuthRequest) {
  const pr = await PullRequest.findOne({ repository: req.repo!._id, number: Number(req.params.number) });
  if (!pr) throw ApiError.notFound('Pull request not found');
  return pr;
}

const ownerIdOf = (req: AuthRequest) =>
  (req.repo!.owner as unknown as { _id: mongoose.Types.ObjectId })._id.toString();

async function headSha(repoId: unknown, branch: string): Promise<string> {
  const c = await Commit.findOne({ repository: repoId, branch }).sort({ createdAt: -1, _id: -1 }).select('sha').lean();
  return c?.sha ?? '';
}

/** Refresh diff stats and mergeability for an open pull request. */
async function refreshStats(req: AuthRequest, pr: IPullRequest) {
  const repo = req.repo!;
  if (pr.state !== 'open') return pr;
  if (!repo.branches.includes(pr.head.branch) || !repo.branches.includes(pr.base.branch)) {
    pr.isMergeable = false;
    return pr;
  }
  const cmp = await compareBranches(repo._id.toString(), pr.base.branch, pr.head.branch);
  pr.additions = cmp.additions;
  pr.deletions = cmp.deletions;
  pr.changedFiles = cmp.changedFiles;
  pr.isMergeable = cmp.conflicts.length === 0;
  pr.head.sha = await headSha(repo._id, pr.head.branch);
  pr.base.sha = await headSha(repo._id, pr.base.branch);
  await PullRequest.updateOne(
    { _id: pr._id },
    {
      $set: {
        additions: pr.additions,
        deletions: pr.deletions,
        changedFiles: pr.changedFiles,
        isMergeable: pr.isMergeable,
        'head.sha': pr.head.sha,
        'base.sha': pr.base.sha,
      },
    }
  );
  return pr;
}

export const PullRequestController = {
  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    assertNotArchived(repository);
    const head: string = req.body.head;
    const base: string = req.body.base || repository.defaultBranch;
    if (!repository.branches.includes(head)) throw ApiError.badRequest(`Branch "${head}" does not exist`);
    if (!repository.branches.includes(base)) throw ApiError.badRequest(`Branch "${base}" does not exist`);
    if (head === base) throw ApiError.badRequest('Choose two different branches to compare');

    const duplicate = await PullRequest.findOne({ repository: repository._id, state: 'open', 'head.branch': head, 'base.branch': base }).select('number').lean();
    if (duplicate) throw ApiError.conflict(`A pull request already exists for ${head} → ${base} (#${duplicate.number})`);

    const cmp = await compareBranches(repository._id.toString(), base, head);
    if (cmp.changedFiles === 0) throw ApiError.badRequest(`There is nothing to merge: ${head} has no changes compared to ${base}`);

    const canTriage = hasRole(req.repoRole!, 'triage');
    if (canTriage && req.body.labels?.length) {
      const n = await Label.countDocuments({ _id: { $in: req.body.labels }, repository: repository._id });
      if (n !== new Set(req.body.labels).size) throw ApiError.badRequest('One or more labels do not belong to this repository');
    }

    const number = await getNextPullRequestNumber(repository._id.toString());
    const pr = await PullRequest.create({
      number,
      repository: repository._id,
      title: req.body.title,
      body: req.body.body || '',
      isDraft: req.body.isDraft || false,
      author: req.user!._id,
      head: { branch: head, sha: await headSha(repository._id, head), repo: repository._id },
      base: { branch: base, sha: await headSha(repository._id, base), repo: repository._id },
      assignees: canTriage ? req.body.assignees || [] : [],
      labels: canTriage ? req.body.labels || [] : [],
      additions: cmp.additions,
      deletions: cmp.deletions,
      changedFiles: cmp.changedFiles,
      isMergeable: cmp.conflicts.length === 0,
    });

    const ownerId = ownerIdOf(req);
    if (ownerId !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: ownerId,
        sender: req.user!._id,
        type: 'pull_request',
        title: `New PR: ${pr.title}`,
        message: `${req.user!.username} opened PR #${number} in ${repository.name}`,
        link: `/${repository.fullName}/pull/${number}`,
        repository: repository._id,
        resourceId: pr._id,
        resourceType: 'PullRequest',
      });
      pushNotification(req, ownerId, notification);
    }

    const populated = await pr.populate(POPULATE);
    emitRepoEvent(req, repository._id.toString(), RepoEvents.PullCreated, { number, pullRequest: populated });
    res.status(201).json(ApiResponse.created('Pull request created', { pullRequest: populated }).toJSON());
  }),

  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { state = 'open', page = 1, limit = 30 } = req.query as Record<string, string | number | undefined>;
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 30));
    const filter: Record<string, unknown> = { repository: req.repo!._id };
    if (state !== 'all') filter.state = state;

    const [prs, total, open, closed, merged] = await Promise.all([
      PullRequest.find(filter)
        .populate('author', 'username displayName avatar')
        .populate('labels')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .exec(),
      PullRequest.countDocuments(filter),
      PullRequest.countDocuments({ repository: req.repo!._id, state: 'open' }),
      PullRequest.countDocuments({ repository: req.repo!._id, state: 'closed' }),
      PullRequest.countDocuments({ repository: req.repo!._id, state: 'merged' }),
    ]);

    res.json(
      ApiResponse.ok('Pull requests retrieved', { pullRequests: prs, counts: { open, closed, merged } }, buildPaginationMeta(total, pageNum, limitNum)).toJSON()
    );
  }),

  /**
   * The "Files changed" view. Open (or closed, unmerged) pull requests diff the two branches
   * live. Merged ones show the line changes recorded on their merge commit, when it has them.
   */
  files: asyncHandler(async (req: AuthRequest, res: Response) => {
    const pr = await findPull(req);
    const repo = req.repo!;
    if (pr.state === 'merged') {
      const commit = pr.mergeCommitSha
        ? await Commit.findOne({ repository: repo._id, sha: pr.mergeCommitSha }).lean()
        : null;
      const files = (commit?.files ?? []).map((f) => ({ ...f, conflict: false }));
      res.json(ApiResponse.ok('Files retrieved', {
        source: 'merge_commit',
        mergeCommit: commit ? { sha: commit.sha, shortSha: commit.shortSha } : null,
        recorded: files.length > 0 && files.some((f) => f.hunks || f.omitted),
        files,
        commits: [],
      }).toJSON());
      return;
    }
    if (!repo.branches.includes(pr.head.branch) || !repo.branches.includes(pr.base.branch)) {
      res.json(ApiResponse.ok('Files retrieved', { source: 'missing_branch', recorded: false, files: [], commits: [] }).toJSON());
      return;
    }
    const cmp = await diffBranches(repo._id.toString(), pr.base.branch, pr.head.branch);
    res.json(ApiResponse.ok('Files retrieved', { source: 'branches', recorded: true, ...cmp }).toJSON());
  }),

  getOne: asyncHandler(async (req: AuthRequest, res: Response) => {
    const pr = await findPull(req);
    await refreshStats(req, pr);
    await pr.populate(POPULATE);

    const comments = await Comment.find({ parentId: pr._id, parentType: 'PullRequest', isDeleted: false })
      .populate('author', 'username displayName avatar')
      .sort({ createdAt: 1 })
      .exec();

    const isAuthor = !!req.user && (pr.author as unknown as { _id: mongoose.Types.ObjectId })._id.toString() === req.user._id.toString();
    const archived = req.repo!.isArchived;
    res.json(
      ApiResponse.ok('Pull request retrieved', {
        pullRequest: pr,
        comments,
        permissions: {
          canMerge: hasRole(req.repoRole!, 'write') && !archived,
          canClose: (isAuthor || hasRole(req.repoRole!, 'triage')) && !archived,
          canReview: !!req.user && !isAuthor && !archived,
          canComment: !!req.user && !archived,
        },
      }).toJSON()
    );
  }),

  merge: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    const pr = await findPull(req);
    if (pr.state !== 'open') throw ApiError.badRequest('Only open pull requests can be merged');
    if (pr.isDraft) throw ApiError.badRequest('Draft pull requests cannot be merged');
    if (!repository.branches.includes(pr.head.branch)) throw ApiError.badRequest(`Branch "${pr.head.branch}" no longer exists`);
    if (!repository.branches.includes(pr.base.branch)) throw ApiError.badRequest(`Branch "${pr.base.branch}" no longer exists`);

    // Claim the PR first so two concurrent merges cannot both run.
    const claimed = await PullRequest.findOneAndUpdate({ _id: pr._id, state: 'open', mergeInProgress: { $ne: true } }, { $set: { mergeInProgress: true } });
    if (!claimed) throw ApiError.conflict('This pull request is already being merged');

    const mergeMethod = req.body.mergeMethod || 'merge';
    let result;
    try {
      result = await applyMerge({
        repo: repository,
        base: pr.base.branch,
        head: pr.head.branch,
        message: `Merge pull request #${pr.number} from ${pr.head.branch}`,
        user: { id: req.user!._id.toString(), name: req.user!.displayName || req.user!.username, email: req.user!.email },
      });
    } catch (err) {
      await PullRequest.updateOne({ _id: pr._id }, { $set: { mergeInProgress: false, isMergeable: false } });
      throw err;
    }

    const updated = await PullRequest.findByIdAndUpdate(
      pr._id,
      {
        state: 'merged',
        mergeInProgress: false,
        mergeCommitSha: result.commit.sha,
        mergedAt: new Date(),
        mergedBy: req.user!._id,
        mergeMethod,
      },
      { new: true }
    ).populate(POPULATE);

    if (pr.author.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: pr.author,
        sender: req.user!._id,
        type: 'pull_request',
        title: `PR merged: ${pr.title}`,
        message: `Your PR #${pr.number} was merged`,
        link: `/${repository.fullName}/pull/${pr.number}`,
        repository: repository._id,
        resourceId: pr._id,
        resourceType: 'PullRequest',
      });
      pushNotification(req, pr.author.toString(), notification);
    }

    emitRepoEvent(req, repository._id.toString(), RepoEvents.PullMerged, { number: pr.number, pullRequest: updated });
    emitRepoEvent(req, repository._id.toString(), RepoEvents.RepoPush, { branch: pr.base.branch, sha: result.commit.sha });
    res.json(ApiResponse.ok('Pull request merged', { pullRequest: updated }).toJSON());
  }),

  /** Close or reopen. `{ state }` is explicit; with no state the call toggles, as before. */
  close: asyncHandler(async (req: AuthRequest, res: Response) => {
    assertNotArchived(req.repo!);
    const pr = await findPull(req);
    if (pr.state === 'merged') throw ApiError.badRequest('Merged pull requests cannot be closed or reopened');
    const isAuthor = pr.author.toString() === req.user!._id.toString();
    if (!isAuthor && !hasRole(req.repoRole!, 'triage')) {
      throw ApiError.forbidden('Only the author or maintainers can close or reopen this pull request');
    }

    const newState: 'open' | 'closed' = req.body.state ?? (pr.state === 'open' ? 'closed' : 'open');
    if (newState === 'open') {
      const { head, base } = pr;
      if (!req.repo!.branches.includes(head.branch) || !req.repo!.branches.includes(base.branch)) {
        throw ApiError.badRequest('A branch of this pull request was deleted, so it cannot be reopened');
      }
    }
    const update =
      newState === 'closed'
        ? { $set: { state: 'closed', closedAt: new Date(), closedBy: req.user!._id } }
        : { $set: { state: 'open' }, $unset: { closedAt: 1, closedBy: 1 } };
    const updated = await PullRequest.findOneAndUpdate({ _id: pr._id, state: pr.state }, update, { new: true }).populate(POPULATE);
    if (!updated) throw ApiError.conflict('The pull request changed while you were editing it. Reload and try again.');

    emitRepoEvent(req, req.repo!._id.toString(), RepoEvents.PullUpdated, { number: pr.number, pullRequest: updated });
    res.json(ApiResponse.ok(`Pull request ${newState}`, { pullRequest: updated }).toJSON());
  }),

  review: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    assertNotArchived(repository);
    const pr = await findPull(req);
    if (pr.state !== 'open') throw ApiError.badRequest('Only open pull requests can be reviewed');
    if (pr.author.toString() === req.user!._id.toString()) {
      throw ApiError.forbidden('You cannot review your own pull request');
    }

    const state: 'approved' | 'changes_requested' | 'commented' = req.body.state;
    if (state === 'commented' && !req.body.body?.trim()) throw ApiError.badRequest('A comment review needs a message');

    if (state !== 'commented') {
      const updated = await PullRequest.updateOne(
        { _id: pr._id, 'reviewers.user': req.user!._id },
        { $set: { 'reviewers.$.state': state } }
      );
      if (updated.matchedCount === 0) {
        await PullRequest.updateOne({ _id: pr._id }, { $push: { reviewers: { user: req.user!._id, state } } });
      }
    }

    if (req.body.body?.trim()) {
      await Comment.create({
        body: req.body.body,
        author: req.user!._id,
        parentType: 'PullRequest',
        parentId: pr._id,
        repository: repository._id,
      });
      await PullRequest.updateOne({ _id: pr._id }, { $inc: { comments: 1 } });
    }

    const label = state === 'approved' ? 'Approved' : state === 'changes_requested' ? 'Changes requested' : 'Commented';
    const notification = await Notification.create({
      recipient: pr.author,
      sender: req.user!._id,
      type: 'pr_review',
      title: `PR review: ${label}`,
      message: `${req.user!.username} reviewed your PR #${pr.number}`,
      link: `/${repository.fullName}/pull/${pr.number}`,
      repository: repository._id,
      resourceId: pr._id,
      resourceType: 'PullRequest',
    });
    pushNotification(req, pr.author.toString(), notification);
    emitRepoEvent(req, repository._id.toString(), RepoEvents.PullReview, { number: pr.number, state, reviewer: req.user!.username });

    res.json(ApiResponse.ok('Review submitted', { state }).toJSON());
  }),

  addComment: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repository = req.repo!;
    assertNotArchived(repository);
    const pr = await findPull(req);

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
    await PullRequest.updateOne({ _id: pr._id }, { $inc: req.body.path ? { comments: 1, reviewComments: 1 } : { comments: 1 } });

    if (pr.author.toString() !== req.user!._id.toString()) {
      const notification = await Notification.create({
        recipient: pr.author,
        sender: req.user!._id,
        type: 'pr_comment',
        title: `New comment on PR #${pr.number}`,
        message: `${req.user!.username} commented on your pull request`,
        link: `/${repository.fullName}/pull/${pr.number}`,
        repository: repository._id,
        resourceId: pr._id,
        resourceType: 'PullRequest',
      });
      pushNotification(req, pr.author.toString(), notification);
    }

    const populated = await comment.populate('author', 'username displayName avatar');
    emitRepoEvent(req, repository._id.toString(), RepoEvents.PullComment, { number: pr.number, comment: populated });
    res.status(201).json(ApiResponse.created('Comment added', { comment: populated }).toJSON());
  }),
};
