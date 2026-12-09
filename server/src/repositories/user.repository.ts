import crypto from 'crypto';
import mongoose from 'mongoose';
import { escapeRegex } from '@validators/common.validator';

/** Refresh tokens are stored as SHA-256 hashes, never in plaintext. */
const hashToken = (token: string): string => crypto.createHash('sha256').update(token).digest('hex');
/** Oldest sessions are dropped beyond this many. */
const MAX_SESSIONS = 10;
/** Window in which a just-rotated token may be presented again without counting as reuse. */
const ROTATION_GRACE_MS = 60 * 1000;
import { User, IUser } from '@models/User.model';

export class UserRepository {
  static async findById(id: string | mongoose.Types.ObjectId): Promise<IUser | null> {
    return User.findById(id).exec();
  }

  static async findByEmail(email: string): Promise<IUser | null> {
    return User.findOne({ email: email.toLowerCase() }).select('+password +refreshTokens').exec();
  }

  static async findByUsername(username: string): Promise<IUser | null> {
    return User.findOne({ username: username.toLowerCase() }).exec();
  }

  static async findByEmailOrUsername(identifier: string): Promise<IUser | null> {
    return User.findOne({
      $or: [
        { email: identifier.toLowerCase() },
        { username: identifier.toLowerCase() },
      ],
    })
      .select('+password +refreshTokens')
      .exec();
  }

  static async findByVerificationToken(token: string): Promise<IUser | null> {
    return User.findOne({
      emailVerificationToken: token,
      emailVerificationExpires: { $gt: new Date() },
    })
      .select('+emailVerificationToken +emailVerificationExpires')
      .exec();
  }

  static async findByResetToken(token: string): Promise<IUser | null> {
    return User.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
    })
      .select('+password +passwordResetToken +passwordResetExpires')
      .exec();
  }

  static async create(data: Partial<IUser>): Promise<IUser> {
    const user = new User(data);
    return user.save();
  }

  static async updateById(id: string | mongoose.Types.ObjectId, data: Partial<IUser>): Promise<IUser | null> {
    return User.findByIdAndUpdate(id, data, { new: true, runValidators: true }).exec();
  }

  static async addRefreshToken(userId: string, token: string, isLogin = true): Promise<void> {
    await User.findByIdAndUpdate(userId, {
      $push: { refreshTokens: { $each: [hashToken(token)], $slice: -MAX_SESSIONS } },
      ...(isLogin ? { lastLoginAt: new Date(), $inc: { loginCount: 1 } } : {}),
    }).exec();
  }

  /** Remove a refresh token (logout). */
  static async removeRefreshToken(userId: string, token: string): Promise<boolean> {
    const res = await User.updateOne({ _id: userId, refreshTokens: hashToken(token) }, { $pull: { refreshTokens: hashToken(token) } }).exec();
    return res.modifiedCount > 0;
  }

  /**
   * Consume a refresh token for rotation. Returns:
   * - 'ok' when it was stored and is now removed,
   * - 'recent' when it was rotated moments ago (another tab refreshed first; not an attack),
   * - 'unknown' otherwise (revoked, or replayed later: treat as theft).
   */
  static async consumeRefreshToken(userId: string, token: string): Promise<'ok' | 'recent' | 'unknown'> {
    const hash = hashToken(token);
    const res = await User.updateOne(
      { _id: userId, refreshTokens: hash },
      { $pull: { refreshTokens: hash }, $push: { recentlyRotated: { $each: [{ hash, at: new Date() }], $slice: -MAX_SESSIONS } } }
    ).exec();
    if (res.modifiedCount > 0) return 'ok';
    const recent = await User.exists({
      _id: userId,
      recentlyRotated: { $elemMatch: { hash, at: { $gte: new Date(Date.now() - ROTATION_GRACE_MS) } } },
    });
    return recent ? 'recent' : 'unknown';
  }

  static async revokeAllRefreshTokens(userId: string): Promise<void> {
    await User.updateOne({ _id: userId }, { $set: { refreshTokens: [], recentlyRotated: [] } }).exec();
  }

  static async searchUsers(query: string, limit = 10, skip = 0): Promise<{ users: IUser[]; total: number }> {
    const q = escapeRegex(String(query ?? '').trim().slice(0, 100));
    const filter = {
      $or: [
        { username: { $regex: q, $options: 'i' } },
        { displayName: { $regex: q, $options: 'i' } },
        { bio: { $regex: q, $options: 'i' } },
      ],
      isActive: true,
      isBanned: false,
    };
    const [users, total] = await Promise.all([
      User.find(filter).limit(limit).skip(skip).select('-password -refreshTokens').exec(),
      User.countDocuments(filter).exec(),
    ]);
    return { users, total };
  }

  static async getTrendingDevelopers(limit = 10): Promise<IUser[]> {
    // Sorting on an array length needs an aggregation; 'followers.length' is not a real field.
    const ids = await User.aggregate<{ _id: mongoose.Types.ObjectId }>([
      { $match: { isActive: true, isBanned: false } },
      { $project: { followerCount: { $size: { $ifNull: ['$followers', []] } } } },
      { $sort: { followerCount: -1, _id: 1 } },
      { $limit: limit },
    ]);
    const users = await User.find({ _id: { $in: ids.map((u) => u._id) } }).exec();
    const order = new Map(ids.map((u, i) => [u._id.toString(), i]));
    return users.sort((a, b) => order.get(a._id.toString())! - order.get(b._id.toString())!);
  }

  static async existsByUsername(username: string): Promise<boolean> {
    const count = await User.countDocuments({ username: username.toLowerCase() }).exec();
    return count > 0;
  }

  static async existsByEmail(email: string): Promise<boolean> {
    const count = await User.countDocuments({ email: email.toLowerCase() }).exec();
    return count > 0;
  }
}
