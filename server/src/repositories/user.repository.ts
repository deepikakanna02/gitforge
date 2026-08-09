import mongoose from 'mongoose';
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

  static async addRefreshToken(userId: string, token: string): Promise<void> {
    await User.findByIdAndUpdate(userId, {
      $addToSet: { refreshTokens: token },
      lastLoginAt: new Date(),
      $inc: { loginCount: 1 },
    })
      .select('+refreshTokens')
      .exec();
  }

  static async removeRefreshToken(userId: string, token: string): Promise<void> {
    await User.findByIdAndUpdate(userId, {
      $pull: { refreshTokens: token },
    })
      .select('+refreshTokens')
      .exec();
  }

  static async findWithRefreshToken(userId: string, token: string): Promise<IUser | null> {
    return User.findOne({ _id: userId, refreshTokens: token }).select('+refreshTokens').exec();
  }

  static async searchUsers(query: string, limit = 10, skip = 0): Promise<{ users: IUser[]; total: number }> {
    const filter = {
      $or: [
        { username: { $regex: query, $options: 'i' } },
        { displayName: { $regex: query, $options: 'i' } },
        { bio: { $regex: query, $options: 'i' } },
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
    return User.find({ isActive: true, isBanned: false })
      .sort({ 'followers.length': -1 })
      .limit(limit)
      .exec();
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
