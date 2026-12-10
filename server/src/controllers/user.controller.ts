import { Response } from 'express';
import mongoose from 'mongoose';
import { User, IUser } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { UserRepository } from '@repositories/user.repository';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { Notification } from '@models/Notification.model';
import { Star } from '@models/Social.model';
import { Commit } from '@models/Commit.model';
import { Issue } from '@models/Issue.model';
import { PullRequest } from '@models/PullRequest.model';
import { pushNotification } from '@socket/events';
import { saveAvatar, removeAvatar } from '@services/upload.service';
import { visibleRepoFilter, ActivityService } from '@services/activity.service';

/** Fields that are safe to show to anyone. */
const PUBLIC_USER_FIELDS = 'username displayName avatar bio location company website';

const pageParams = (q: Record<string, unknown>) => {
  const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(q.limit ?? '30'), 10) || 30));
  return { page, limit, skip: (page - 1) * limit };
};

/** Serialize a user for other people: hides the email unless the user made it public. */
const publicUser = (u: IUser) => {
  const o = u.toJSON() as Record<string, unknown>;
  if (u.emailVisibility !== 'public') delete o.email;
  return o;
};

export const UserController = {
  getProfile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() }).exec();
    if (!user) throw ApiError.notFound('User not found');

    const isSelf = !!req.user && req.user._id.toString() === user._id.toString();
    const [repoCount, starredCount] = await Promise.all([
      Repository.countDocuments({ owner: user._id, ...(isSelf ? {} : { isPrivate: false }) }),
      Star.countDocuments({ user: user._id }),
    ]);
    const isFollowing = req.user ? req.user.following.some((id) => id.toString() === user._id.toString()) : false;

    res.json(
      ApiResponse.ok('Profile retrieved', {
        user: isSelf ? user.toJSON() : publicUser(user),
        stats: { repositories: repoCount, starred: starredCount },
        isFollowing,
      }).toJSON()
    );
  }),

  updateProfile: asyncHandler(async (req: AuthRequest, res: Response) => {
    // Body is validated by updateProfileSchema (allowlisted fields only).
    const user = await UserRepository.updateById(req.user!._id, req.body);
    res.json(ApiResponse.ok('Profile updated', { user }).toJSON());
  }),

  uploadAvatar: asyncHandler(async (req: AuthRequest, res: Response) => {
    if (!req.file) throw ApiError.badRequest('No file uploaded');
    // Decoded and re-encoded server-side: the client's filename and mimetype are never trusted.
    const avatarUrl = await saveAvatar(req.file.buffer);
    const previous = req.user!.avatar;
    const user = await UserRepository.updateById(req.user!._id, { avatar: avatarUrl } as Partial<IUser>);
    await removeAvatar(previous);
    res.json(ApiResponse.ok('Avatar updated', { user, avatarUrl }).toJSON());
  }),

  follow: asyncHandler(async (req: AuthRequest, res: Response) => {
    const targetUser = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!targetUser) throw ApiError.notFound('User not found');

    const currentUser = req.user!;
    if (targetUser._id.toString() === currentUser._id.toString()) throw ApiError.badRequest('You cannot follow yourself');

    const isFollowing = currentUser.following.some((id) => id.toString() === targetUser._id.toString());
    if (isFollowing) {
      await User.updateOne({ _id: currentUser._id }, { $pull: { following: targetUser._id } });
      await User.updateOne({ _id: targetUser._id }, { $pull: { followers: currentUser._id } });
      res.json(ApiResponse.ok('Unfollowed', { following: false }).toJSON());
      return;
    }

    await User.updateOne({ _id: currentUser._id }, { $addToSet: { following: targetUser._id } });
    await User.updateOne({ _id: targetUser._id }, { $addToSet: { followers: currentUser._id } });
    const notification = await Notification.create({
      recipient: targetUser._id,
      sender: currentUser._id,
      type: 'follow',
      title: 'New follower',
      message: `${currentUser.username} started following you`,
      link: `/${currentUser.username}`,
    });
    pushNotification(req, targetUser._id.toString(), notification);
    res.json(ApiResponse.ok('Followed', { following: true }).toJSON());
  }),

  getFollowers: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');
    const p = pageParams(req.query);
    const followers = await User.find({ _id: { $in: user.followers } }).select(PUBLIC_USER_FIELDS).skip(p.skip).limit(p.limit).lean();
    res.json(ApiResponse.ok('Followers retrieved', { followers }, buildPaginationMeta(user.followers.length, p.page, p.limit)).toJSON());
  }),

  getFollowing: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');
    const p = pageParams(req.query);
    const following = await User.find({ _id: { $in: user.following } }).select(PUBLIC_USER_FIELDS).skip(p.skip).limit(p.limit).lean();
    res.json(ApiResponse.ok('Following retrieved', { following }, buildPaginationMeta(user.following.length, p.page, p.limit)).toJSON());
  }),

  getStarredRepos: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');
    const p = pageParams(req.query);

    // Only repositories the viewer can see, filtered in the query so counts are honest.
    const starredIds = (await Star.find({ user: user._id }).select('repository').lean()).map((s) => s.repository);
    const visibleIds = (
      await Repository.find({ _id: { $in: starredIds }, ...visibleRepoFilter(req.user?._id.toString()) }).select('_id').lean()
    ).map((r) => r._id);

    const filter = { user: user._id, repository: { $in: visibleIds } };
    const [stars, total] = await Promise.all([
      Star.find(filter)
        .populate({ path: 'repository', populate: { path: 'owner', select: 'username displayName avatar' } })
        .sort({ createdAt: -1 })
        .skip(p.skip)
        .limit(p.limit)
        .exec(),
      Star.countDocuments(filter),
    ]);
    res.json(
      ApiResponse.ok('Starred repos', { repositories: stars.map((s) => s.repository).filter(Boolean) }, buildPaginationMeta(total, p.page, p.limit)).toJSON()
    );
  }),

  searchUsers: asyncHandler(async (req: AuthRequest, res: Response) => {
    const p = pageParams(req.query);
    const result = await UserRepository.searchUsers(String(req.query.q ?? ''), p.limit, p.skip);
    res.json(
      ApiResponse.ok('Users found', { users: result.users.map(publicUser), total: result.total }, buildPaginationMeta(result.total, p.page, p.limit)).toJSON()
    );
  }),

  getTrendingDevelopers: asyncHandler(async (_req: AuthRequest, res: Response) => {
    const users = (await UserRepository.getTrendingDevelopers(10)).map(publicUser);
    res.json(ApiResponse.ok('Trending developers', { users }).toJSON());
  }),

  getDashboardActivity: asyncHandler(async (req: AuthRequest, res: Response) => {
    const currentUser = req.user!;
    const [recentRepos, myRepos, trending] = await Promise.all([
      Repository.find({ owner: { $in: currentUser.following }, isPrivate: false })
        .populate('owner', 'username displayName avatar')
        .sort({ pushedAt: -1 })
        .limit(20)
        .exec(),
      Repository.find({ $or: [{ owner: currentUser._id }, { 'collaborators.user': currentUser._id }] })
        .populate('owner', 'username displayName avatar')
        .sort({ pushedAt: -1 })
        .limit(10)
        .exec(),
      Repository.find({ isPrivate: false }).populate('owner', 'username displayName avatar').sort({ starsCount: -1 }).limit(5).exec(),
    ]);
    res.json(ApiResponse.ok('Dashboard data', { followingActivity: recentRepos, myRepositories: myRepos, trending }).toJSON());
  }),

  /** Public activity of one person, limited to repositories the viewer may see. */
  getActivity: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() }).select('_id').lean();
    if (!user) throw ApiError.notFound('User not found');
    const result = await ActivityService.forUser(user._id, req.user?._id.toString(), pageParams(req.query).page);
    res.json(ApiResponse.ok('Activity', result).toJSON());
  }),

  /** The signed-in person's dashboard feed. */
  getFeed: asyncHandler(async (req: AuthRequest, res: Response) => {
    const me = req.user!;
    const result = await ActivityService.feed(me._id.toString(), me.following ?? [], pageParams(req.query).page);
    res.json(ApiResponse.ok('Feed', result).toJSON());
  }),

  /**
   * Contributions per day over the last year, computed from commits, issues and pull requests
   * in repositories the viewer can see.
   */
  getContributions: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() }).select('_id').lean();
    if (!user) throw ApiError.notFound('User not found');

    const since = new Date(Date.now() - 366 * 24 * 60 * 60 * 1000);
    const repoIds = (await Repository.find(visibleRepoFilter(req.user?._id.toString())).select('_id').lean()).map((r) => r._id);
    const byDay = [{ $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } }];
    const [commits, issues, prs] = await Promise.all([
      Commit.aggregate([{ $match: { 'author.user': user._id, createdAt: { $gte: since }, repository: { $in: repoIds } } }, ...byDay]),
      Issue.aggregate([{ $match: { author: user._id, createdAt: { $gte: since }, repository: { $in: repoIds } } }, ...byDay]),
      PullRequest.aggregate([{ $match: { author: user._id, createdAt: { $gte: since }, repository: { $in: repoIds } } }, ...byDay]),
    ]);

    const totals = new Map<string, number>();
    for (const row of [...commits, ...issues, ...prs] as { _id: string; count: number }[]) {
      totals.set(row._id, (totals.get(row._id) ?? 0) + row.count);
    }
    const contributions = [...totals.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count }));
    res.json(ApiResponse.ok('Contributions', { contributions }).toJSON());
  }),

  pinRepository: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { repoId } = req.body;
    const user = req.user!;
    const repo = await Repository.findOne({ _id: repoId, owner: user._id }).select('_id').lean();
    if (!repo) throw ApiError.notFound('Repository not found');

    // Atomic cap: only add while fewer than 6 are pinned.
    const result = await User.updateOne(
      { _id: user._id, 'pinnedRepositories.5': { $exists: false } },
      { $addToSet: { pinnedRepositories: repo._id } }
    );
    if (result.matchedCount === 0) throw ApiError.badRequest('You can pin at most 6 repositories');
    res.json(ApiResponse.ok('Repository pinned', null).toJSON());
  }),

  unpinRepository: asyncHandler(async (req: AuthRequest, res: Response) => {
    if (!mongoose.isValidObjectId(req.params.repoId)) throw ApiError.badRequest('Invalid id');
    await User.updateOne({ _id: req.user!._id }, { $pull: { pinnedRepositories: req.params.repoId } });
    res.json(ApiResponse.ok('Repository unpinned', null).toJSON());
  }),
};
