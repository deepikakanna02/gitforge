import { OrganizationService } from '@services/organization.service';
import { Response } from 'express';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { Issue } from '@models/Issue.model';
import { PullRequest } from '@models/PullRequest.model';
import { Star } from '@models/Social.model';
import { Notification } from '@models/Notification.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { RepositoryService } from '@services/repository.service';
import { searchTerm } from '@validators/common.validator';

const pageParams = (q: Record<string, unknown>) => {
  const page = Math.max(1, parseInt(String(q.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(q.limit ?? '30'), 10) || 30));
  return { page, limit, skip: (page - 1) * limit };
};

/** Admins cannot ban, demote or delete themselves (prevents locking everyone out). */
const assertNotSelf = (req: AuthRequest) => {
  if (req.params.id === req.user!._id.toString()) throw ApiError.badRequest('You cannot do that to your own account');
};

export const AdminController = {
  getDashboard: asyncHandler(async (_req: AuthRequest, res: Response) => {
    const [totalUsers, totalRepos, totalIssues, totalPRs, recentUsers, recentRepos] = await Promise.all([
      User.countDocuments(),
      Repository.countDocuments(),
      Issue.countDocuments(),
      PullRequest.countDocuments(),
      User.find().sort({ createdAt: -1 }).limit(5).exec(),
      Repository.find().populate('owner', 'username').sort({ createdAt: -1 }).limit(5).exec(),
    ]);
    res.json(ApiResponse.ok('Admin dashboard', { stats: { totalUsers, totalRepos, totalIssues, totalPRs }, recentUsers, recentRepos }).toJSON());
  }),

  listUsers: asyncHandler(async (req: AuthRequest, res: Response) => {
    const p = pageParams(req.query);
    const { q, role, banned } = req.query as Record<string, string | undefined>;
    const filter: Record<string, unknown> = {};
    const term = searchTerm(q);
    if (term) filter.$or = [{ username: { $regex: term, $options: 'i' } }, { email: { $regex: term, $options: 'i' } }];
    if (role && ['user', 'admin', 'moderator'].includes(role)) filter.role = role;
    if (banned !== undefined) filter.isBanned = banned === 'true';

    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).exec(),
      User.countDocuments(filter),
    ]);
    res.json(ApiResponse.ok('Users', { users }, buildPaginationMeta(total, p.page, p.limit)).toJSON());
  }),

  banUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    assertNotSelf(req);
    const reason = String(req.body?.reason ?? '').slice(0, 500);
    // Banning also ends every session.
    const user = await User.findByIdAndUpdate(req.params.id, { isBanned: true, banReason: reason, refreshTokens: [] }, { new: true });
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('User banned', { user }).toJSON());
  }),

  unbanUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findByIdAndUpdate(req.params.id, { isBanned: false, banReason: '' }, { new: true });
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('User unbanned', { user }).toJSON());
  }),

  updateRole: asyncHandler(async (req: AuthRequest, res: Response) => {
    assertNotSelf(req);
    const { role } = req.body ?? {};
    if (!['user', 'admin', 'moderator'].includes(role)) throw ApiError.badRequest('Invalid role');
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('Role updated', { user }).toJSON());
  }),

  /** Deletes the account and everything it owns (repositories with their issues, PRs, files). */
  deleteUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    assertNotSelf(req);
    const user = await User.findById(req.params.id);
    if (!user) throw ApiError.notFound('User not found');

    const repos = await Repository.find({ owner: user._id, ownerType: { $ne: 'Organization' } }).select('_id').lean();
    for (const repo of repos) await RepositoryService.delete(repo._id.toString());

    const starred = await Star.find({ user: user._id }).select('repository').lean();
    for (const s of starred) await Repository.updateOne({ _id: s.repository }, { $inc: { starsCount: -1 } });
    await Promise.all([
      Star.deleteMany({ user: user._id }),
      Notification.deleteMany({ $or: [{ recipient: user._id }, { sender: user._id }] }),
      User.updateMany({}, { $pull: { followers: user._id, following: user._id } }),
      Repository.updateMany({ 'collaborators.user': user._id }, { $pull: { collaborators: { user: user._id } } }),
      OrganizationService.removeUserEverywhere(user._id),
    ]);
    await User.deleteOne({ _id: user._id });
    res.json(ApiResponse.ok('User deleted', null).toJSON());
  }),

  listRepositories: asyncHandler(async (req: AuthRequest, res: Response) => {
    const p = pageParams(req.query);
    const term = searchTerm(req.query.q);
    const filter: Record<string, unknown> = term
      ? { $or: [{ name: { $regex: term, $options: 'i' } }, { fullName: { $regex: term, $options: 'i' } }] }
      : {};
    const [repos, total] = await Promise.all([
      Repository.find(filter).populate('owner', 'username displayName avatar').sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).exec(),
      Repository.countDocuments(filter),
    ]);
    res.json(ApiResponse.ok('Repositories', { repositories: repos }, buildPaginationMeta(total, p.page, p.limit)).toJSON());
  }),

  deleteRepository: asyncHandler(async (req: AuthRequest, res: Response) => {
    const repo = await Repository.findById(req.params.id).select('_id').lean();
    if (!repo) throw ApiError.notFound('Repository not found');
    await RepositoryService.delete(repo._id.toString());
    res.json(ApiResponse.ok('Repository deleted', null).toJSON());
  }),

  getAnalytics: asyncHandler(async (_req: AuthRequest, res: Response) => {
    const now = new Date();
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [newUsers, newRepos, activeRepos, usersByDay, topLanguages] = await Promise.all([
      User.countDocuments({ createdAt: { $gte: last30Days } }),
      Repository.countDocuments({ createdAt: { $gte: last30Days } }),
      Repository.countDocuments({ pushedAt: { $gte: last30Days } }),
      User.aggregate([
        { $match: { createdAt: { $gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Repository.aggregate([
        { $match: { isPrivate: false, language: { $ne: '' } } },
        { $group: { _id: '$language', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 },
      ]),
    ]);
    res.json(ApiResponse.ok('Analytics', { summary: { newUsers, newRepos, activeRepos }, usersByDay, topLanguages }).toJSON());
  }),
};
