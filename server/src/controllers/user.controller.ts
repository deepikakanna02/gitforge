import { Response } from 'express';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { UserRepository } from '@repositories/user.repository';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { Notification } from '@models/Notification.model';
import { EmailService } from '@services/email.service';
import { Star } from '@models/Social.model';

export const UserController = {
  getProfile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const user = await User.findOne({ username: username.toLowerCase() }).exec();
    if (!user) throw ApiError.notFound('User not found');

    const [repoCount, starredCount] = await Promise.all([
      Repository.countDocuments({ owner: user._id, isPrivate: false }),
      Star.countDocuments({ user: user._id }),
    ]);

    const isFollowing = req.user
      ? req.user.following.some((id) => id.toString() === user._id.toString())
      : false;

    // Respect email visibility setting
    const isSelf = req.user && req.user._id.toString() === user._id.toString();
    const userObj = user.toJSON() as any;
    if (!isSelf && user.emailVisibility === 'private') {
      delete userObj.email;
    }

    res.json(
      ApiResponse.ok('Profile retrieved', {
        user: userObj,
        stats: { repositories: repoCount, starred: starredCount },
        isFollowing,
      }).toJSON()
    );
  }),

  updateProfile: asyncHandler(async (req: AuthRequest, res: Response) => {
    const allowedFields = ['displayName', 'bio', 'website', 'company', 'location', 'twitterUsername', 'emailVisibility'];
    const updateData: Record<string, unknown> = {};
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    }

    const user = await UserRepository.updateById(req.user!._id, updateData as any);
    res.json(ApiResponse.ok('Profile updated', { user }).toJSON());
  }),

  uploadAvatar: asyncHandler(async (req: AuthRequest, res: Response) => {
    if (!req.file) throw ApiError.badRequest('No file uploaded');
    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    const user = await UserRepository.updateById(req.user!._id, { avatar: avatarUrl } as any);
    res.json(ApiResponse.ok('Avatar updated', { user, avatarUrl }).toJSON());
  }),

  follow: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const targetUser = await User.findOne({ username: username.toLowerCase() });
    if (!targetUser) throw ApiError.notFound('User not found');

    const currentUser = req.user!;
    if (targetUser._id.toString() === currentUser._id.toString()) {
      throw ApiError.badRequest('You cannot follow yourself');
    }

    const isFollowing = currentUser.following.some(
      (id) => id.toString() === targetUser._id.toString()
    );

    if (isFollowing) {
      // Unfollow
      await User.findByIdAndUpdate(currentUser._id, { $pull: { following: targetUser._id } });
      await User.findByIdAndUpdate(targetUser._id, { $pull: { followers: currentUser._id } });
      res.json(ApiResponse.ok('Unfollowed', { following: false }).toJSON());
    } else {
      // Follow
      await User.findByIdAndUpdate(currentUser._id, { $addToSet: { following: targetUser._id } });
      await User.findByIdAndUpdate(targetUser._id, { $addToSet: { followers: currentUser._id } });

      await Notification.create({
        recipient: targetUser._id,
        sender: currentUser._id,
        type: 'follow',
        title: 'New follower',
        message: `${currentUser.username} started following you`,
        link: `/${currentUser.username}`,
      });

      res.json(ApiResponse.ok('Followed', { following: true }).toJSON());
    }
  }),

  getFollowers: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const { page = '1', limit = '30' } = req.query as any;

    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [followers, total] = await Promise.all([
      User.find({ _id: { $in: user.followers } })
        .skip(skip)
        .limit(parseInt(limit))
        .exec(),
      user.followers.length,
    ]);

    res.json(ApiResponse.ok('Followers retrieved', { followers }, buildPaginationMeta(total, parseInt(page), parseInt(limit))).toJSON());
  }),

  getFollowing: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const { page = '1', limit = '30' } = req.query as any;

    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const following = await User.find({ _id: { $in: user.following } })
      .skip(skip)
      .limit(parseInt(limit))
      .exec();

    res.json(ApiResponse.ok('Following retrieved', { following }, buildPaginationMeta(user.following.length, parseInt(page), parseInt(limit))).toJSON());
  }),

  getStarredRepos: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const { page = '1', limit = '30' } = req.query as any;

    const user = await User.findOne({ username: username.toLowerCase() });
    if (!user) throw ApiError.notFound('User not found');

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const [stars, total] = await Promise.all([
      Star.find({ user: user._id })
        .populate({ path: 'repository', populate: { path: 'owner', select: 'username displayName avatar' } })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .exec(),
      Star.countDocuments({ user: user._id }),
    ]);

    res.json(ApiResponse.ok('Starred repos', { repositories: stars.map((s) => s.repository) }, buildPaginationMeta(total, parseInt(page), parseInt(limit))).toJSON());
  }),

  searchUsers: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { q = '', page = '1', limit = '30' } = req.query as any;
    const result = await UserRepository.searchUsers(q, parseInt(limit), (parseInt(page) - 1) * parseInt(limit));
    res.json(ApiResponse.ok('Users found', result, buildPaginationMeta(result.total, parseInt(page), parseInt(limit))).toJSON());
  }),

  getTrendingDevelopers: asyncHandler(async (_req: AuthRequest, res: Response) => {
    const users = await UserRepository.getTrendingDevelopers(10);
    res.json(ApiResponse.ok('Trending developers', { users }).toJSON());
  }),

  getDashboardActivity: asyncHandler(async (req: AuthRequest, res: Response) => {
    const currentUser = req.user!;
    const followingIds = currentUser.following;

    // Get recent activity from followed users' repos
    const recentRepos = await Repository.find({
      owner: { $in: followingIds },
      isPrivate: false,
    })
      .populate('owner', 'username displayName avatar')
      .sort({ pushedAt: -1 })
      .limit(20)
      .exec();

    // Get user's own repos
    const myRepos = await Repository.find({ owner: currentUser._id })
      .sort({ pushedAt: -1 })
      .limit(10)
      .exec();

    // Trending repos
    const trending = await Repository.find({ isPrivate: false })
      .sort({ starsCount: -1 })
      .limit(5)
      .exec();

    res.json(
      ApiResponse.ok('Dashboard data', {
        followingActivity: recentRepos,
        myRepositories: myRepos,
        trending,
      }).toJSON()
    );
  }),

  getContributions: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username } = req.params;
    const user = await User.findOne({ username: username.toLowerCase() }).exec();
    if (!user) throw ApiError.notFound('User not found');

    res.json(ApiResponse.ok('Contributions', { contributions: user.contributions }).toJSON());
  }),

  pinRepository: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { repoId } = req.body;
    const user = req.user!;

    if (user.pinnedRepositories.length >= 6) {
      throw ApiError.badRequest('You can pin at most 6 repositories');
    }

    await User.findByIdAndUpdate(user._id, { $addToSet: { pinnedRepositories: repoId } });
    res.json(ApiResponse.ok('Repository pinned', null).toJSON());
  }),

  unpinRepository: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { repoId } = req.params;
    await User.findByIdAndUpdate(req.user!._id, { $pull: { pinnedRepositories: repoId } });
    res.json(ApiResponse.ok('Repository unpinned', null).toJSON());
  }),
};
