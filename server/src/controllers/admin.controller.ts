import { Response } from 'express';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { Issue } from '@models/Issue.model';
import { PullRequest } from '@models/PullRequest.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';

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

    res.json(
      ApiResponse.ok('Admin dashboard', {
        stats: { totalUsers, totalRepos, totalIssues, totalPRs },
        recentUsers,
        recentRepos,
      }).toJSON()
    );
  }),

  listUsers: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { page = '1', limit = '30', q, role, banned } = req.query as any;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const filter: any = {};
    if (q) filter.$or = [{ username: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }];
    if (role) filter.role = role;
    if (banned !== undefined) filter.isBanned = banned === 'true';

    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).exec(),
      User.countDocuments(filter),
    ]);

    res.json(ApiResponse.ok('Users', { users }, buildPaginationMeta(total, parseInt(page), parseInt(limit))).toJSON());
  }),

  banUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { reason } = req.body;
    const user = await User.findByIdAndUpdate(id, { isBanned: true, banReason: reason }, { new: true });
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('User banned', { user }).toJSON());
  }),

  unbanUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const user = await User.findByIdAndUpdate(id, { isBanned: false, banReason: '' }, { new: true });
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('User unbanned', { user }).toJSON());
  }),

  updateRole: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const { role } = req.body;
    if (!['user', 'admin', 'moderator'].includes(role)) throw ApiError.badRequest('Invalid role');
    const user = await User.findByIdAndUpdate(id, { role }, { new: true });
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('Role updated', { user }).toJSON());
  }),

  deleteUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const user = await User.findByIdAndDelete(id);
    if (!user) throw ApiError.notFound('User not found');
    res.json(ApiResponse.ok('User deleted', null).toJSON());
  }),

  listRepositories: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { page = '1', limit = '30', q } = req.query as any;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const filter: any = {};
    if (q) filter.$or = [{ name: { $regex: q, $options: 'i' } }, { fullName: { $regex: q, $options: 'i' } }];

    const [repos, total] = await Promise.all([
      Repository.find(filter).populate('owner', 'username displayName avatar').sort({ createdAt: -1 }).skip(skip).limit(parseInt(limit)).exec(),
      Repository.countDocuments(filter),
    ]);

    res.json(ApiResponse.ok('Repositories', { repositories: repos }, buildPaginationMeta(total, parseInt(page), parseInt(limit))).toJSON());
  }),

  deleteRepository: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    const repo = await Repository.findByIdAndDelete(id);
    if (!repo) throw ApiError.notFound('Repository not found');
    res.json(ApiResponse.ok('Repository deleted', null).toJSON());
  }),

  getAnalytics: asyncHandler(async (_req: AuthRequest, res: Response) => {
    const now = new Date();
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [newUsers, newRepos, activeRepos] = await Promise.all([
      User.countDocuments({ createdAt: { $gte: last30Days } }),
      Repository.countDocuments({ createdAt: { $gte: last30Days } }),
      Repository.countDocuments({ pushedAt: { $gte: last30Days } }),
    ]);

    // Users by day (last 7 days)
    const usersByDay = await User.aggregate([
      { $match: { createdAt: { $gte: new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]);

    const topLanguages = await Repository.aggregate([
      { $match: { isPrivate: false, language: { $ne: '' } } },
      { $group: { _id: '$language', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]);

    res.json(
      ApiResponse.ok('Analytics', {
        summary: { newUsers, newRepos, activeRepos },
        usersByDay,
        topLanguages,
      }).toJSON()
    );
  }),
};
