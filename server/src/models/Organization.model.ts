import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IOrganization extends Document {
  _id: mongoose.Types.ObjectId;
  name: string; // unique slug
  /** Same as `name`. Lets an organization stand in wherever a repository owner is shown (owner.username). */
  username: string;
  /** What every member can do in the organization's repositories. Owners always have full access. */
  defaultRepoPermission: 'none' | 'read' | 'triage' | 'write' | 'admin';
  membersCanCreateRepos: boolean;
  displayName: string;
  description: string;
  avatar: string;
  coverPhoto: string;
  website: string;
  location: string;
  email: string;
  twitterUsername: string;
  owner: mongoose.Types.ObjectId;
  members: {
    user: mongoose.Types.ObjectId;
    role: 'owner' | 'member' | 'billing_manager';
    joinedAt: Date;
  }[];
  teams: mongoose.Types.ObjectId[];
  repositories: mongoose.Types.ObjectId[];
  isVerified: boolean;
  plan: 'free' | 'team' | 'enterprise';
  membersCount: number;
  repositoriesCount: number;
  teamsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true, unique: true, trim: true, lowercase: true, match: /^[a-zA-Z0-9-]+$/ },
    username: { type: String, unique: true, sparse: true, lowercase: true },
    defaultRepoPermission: { type: String, enum: ['none', 'read', 'triage', 'write', 'admin'], default: 'read' },
    membersCanCreateRepos: { type: Boolean, default: true },
    displayName: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, maxlength: 500, default: '' },
    avatar: { type: String, default: '' },
    coverPhoto: { type: String, default: '' },
    website: { type: String, default: '' },
    location: { type: String, default: '' },
    email: { type: String, default: '' },
    twitterUsername: { type: String, default: '' },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    members: [
      {
        user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ['owner', 'member', 'billing_manager'], default: 'member' },
        joinedAt: { type: Date, default: Date.now },
      },
    ],
    teams: [{ type: Schema.Types.ObjectId, ref: 'Team' }],
    repositories: [{ type: Schema.Types.ObjectId, ref: 'Repository' }],
    isVerified: { type: Boolean, default: false },
    plan: { type: String, enum: ['free', 'team', 'enterprise'], default: 'free' },
    membersCount: { type: Number, default: 1 },
    repositoriesCount: { type: Number, default: 0 },
    teamsCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

organizationSchema.pre('validate', function (next) {
  this.username = this.name;
  next();
});

organizationSchema.index({ 'members.user': 1 });
organizationSchema.index({ name: 'text', displayName: 'text', description: 'text' });

export const Organization: Model<IOrganization> = mongoose.model<IOrganization>('Organization', organizationSchema);

// ─── Team ────────────────────────────────────────────────────────────────────

export interface ITeam extends Document {
  name: string;
  slug: string;
  description: string;
  organization: mongoose.Types.ObjectId;
  members: { user: mongoose.Types.ObjectId; role: 'maintainer' | 'member' }[];
  repositories: { repository: mongoose.Types.ObjectId; permission: 'read' | 'write' | 'admin' }[];
  privacy: 'closed' | 'secret';
  permission: 'read' | 'write' | 'admin';
  createdAt: Date;
  updatedAt: Date;
}

const teamSchema = new Schema<ITeam>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, lowercase: true },
    description: { type: String, default: '', maxlength: 200 },
    organization: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    members: [
      {
        user: { type: Schema.Types.ObjectId, ref: 'User' },
        role: { type: String, enum: ['maintainer', 'member'], default: 'member' },
      },
    ],
    repositories: [
      {
        repository: { type: Schema.Types.ObjectId, ref: 'Repository' },
        permission: { type: String, enum: ['read', 'write', 'admin'], default: 'read' },
      },
    ],
    privacy: { type: String, enum: ['closed', 'secret'], default: 'closed' },
    permission: { type: String, enum: ['read', 'write', 'admin'], default: 'read' },
  },
  { timestamps: true }
);

teamSchema.index({ organization: 1, slug: 1 }, { unique: true });

export const Team: Model<ITeam> = mongoose.model<ITeam>('Team', teamSchema);
