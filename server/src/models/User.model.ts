import mongoose, { Document, Schema, Model } from 'mongoose';
import bcrypt from 'bcryptjs';
import { env } from '@config/env';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  username: string;
  displayName: string;
  email: string;
  password: string;
  bio: string;
  avatar: string;
  coverPhoto: string;
  website: string;
  company: string;
  location: string;
  twitterUsername: string;
  role: 'user' | 'admin' | 'moderator';
  isEmailVerified: boolean;
  isActive: boolean;
  isBanned: boolean;
  banReason: string;
  emailVisibility: 'public' | 'private';
  followers: mongoose.Types.ObjectId[];
  following: mongoose.Types.ObjectId[];
  pinnedRepositories: mongoose.Types.ObjectId[];
  organizations: mongoose.Types.ObjectId[];
  refreshTokens: string[];
  /** Hashes of refresh tokens rotated in the last minute (multi-tab grace window). */
  recentlyRotated: { hash: string; at: Date }[];
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  passwordResetToken?: string;
  passwordResetExpires?: Date;
  lastPasswordChange: Date;
  lastLoginAt?: Date;
  loginCount: number;
  contributions: { date: string; count: number }[];
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidatePassword: string): Promise<boolean>;
  generateAvatarUrl(): string;
}

const userSchema = new Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      minlength: 3,
      maxlength: 39,
      match: [/^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/, 'Username can only contain letters, numbers and hyphens'],
    },
    displayName: { type: String, trim: true, maxlength: 100, default: '' },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: true, minlength: 8, select: false },
    bio: { type: String, maxlength: 500, default: '' },
    avatar: { type: String, default: '' },
    coverPhoto: { type: String, default: '' },
    website: { type: String, maxlength: 255, default: '' },
    company: { type: String, maxlength: 100, default: '' },
    location: { type: String, maxlength: 100, default: '' },
    twitterUsername: { type: String, maxlength: 50, default: '' },
    role: { type: String, enum: ['user', 'admin', 'moderator'], default: 'user' },
    isEmailVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isBanned: { type: Boolean, default: false },
    banReason: { type: String, default: '' },
    emailVisibility: { type: String, enum: ['public', 'private'], default: 'private' },
    followers: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    following: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    pinnedRepositories: [{ type: Schema.Types.ObjectId, ref: 'Repository' }],
    organizations: [{ type: Schema.Types.ObjectId, ref: 'Organization' }],
    refreshTokens: { type: [String], select: false, default: [] },
    recentlyRotated: { type: [{ _id: false, hash: String, at: Date }], select: false, default: [] },
    emailVerificationToken: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },
    passwordResetToken: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    lastPasswordChange: { type: Date, default: Date.now },
    lastLoginAt: { type: Date },
    loginCount: { type: Number, default: 0 },
    contributions: [
      {
        date: { type: String, required: true },
        count: { type: Number, default: 0 },
      },
    ],
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc: any, ret: any) => {
        delete ret.password;
        delete ret.refreshTokens;
        delete ret.recentlyRotated;
        delete ret.emailVerificationToken;
        delete ret.emailVerificationExpires;
        delete ret.passwordResetToken;
        delete ret.passwordResetExpires;
        return ret;
      },
    },
  }
);

// Indexes (createdAt and full-text only — username/email uniqueness set in schema)
userSchema.index({ createdAt: -1 });
userSchema.index({ username: 'text', displayName: 'text', bio: 'text' });

// Hash password before saving
userSchema.pre<IUser>('save', async function (next) {
  if (!this.isModified('password')) return next();
  const salt = parseInt(env.BCRYPT_SALT_ROUNDS);
  this.password = await bcrypt.hash(this.password, salt);
  this.lastPasswordChange = new Date();
  next();
});

// Set displayName to username if not provided
userSchema.pre<IUser>('save', function (next) {
  if (!this.displayName) {
    this.displayName = this.username;
  }
  next();
});

userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.methods.generateAvatarUrl = function (): string {
  if (this.avatar) return this.avatar;
  // Generate initials-based avatar URL
  const initials = (this.displayName || this.username).slice(0, 2).toUpperCase();
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(initials)}&background=0d1117&color=58a6ff&size=200`;
};

export const User: Model<IUser> = mongoose.model<IUser>('User', userSchema);
