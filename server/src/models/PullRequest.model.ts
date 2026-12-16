import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IPullRequest extends Document {
  _id: mongoose.Types.ObjectId;
  number: number;
  repository: mongoose.Types.ObjectId;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  isDraft: boolean;
  author: mongoose.Types.ObjectId;
  assignees: mongoose.Types.ObjectId[];
  reviewers: { user: mongoose.Types.ObjectId; state: 'pending' | 'approved' | 'changes_requested' | 'dismissed' }[];
  labels: mongoose.Types.ObjectId[];
  milestone?: mongoose.Types.ObjectId;
  head: { branch: string; sha: string; repo: mongoose.Types.ObjectId };
  base: { branch: string; sha: string; repo: mongoose.Types.ObjectId };
  mergeCommitSha?: string;
  mergedAt?: Date;
  mergedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  closedBy?: mongoose.Types.ObjectId;
  additions: number;
  deletions: number;
  changedFiles: number;
  comments: number;
  reviewComments: number;
  commits: number;
  isLocked: boolean;
  isMergeable: boolean;
  mergeInProgress: boolean;
  mergeMethod: 'merge' | 'squash' | 'rebase';
  reactions: { emoji: string; users: mongoose.Types.ObjectId[] }[];
  statusChecks: { name: string; state: 'pending' | 'success' | 'failure' | 'error'; url: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const pullRequestSchema = new Schema<IPullRequest>(
  {
    number: { type: Number, required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    title: { type: String, required: true, trim: true, maxlength: 256 },
    body: { type: String, default: '', maxlength: 65536 },
    state: { type: String, enum: ['open', 'closed', 'merged'], default: 'open' },
    isDraft: { type: Boolean, default: false },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assignees: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    reviewers: [
      {
        user: { type: Schema.Types.ObjectId, ref: 'User' },
        state: { type: String, enum: ['pending', 'approved', 'changes_requested', 'dismissed'], default: 'pending' },
      },
    ],
    labels: [{ type: Schema.Types.ObjectId, ref: 'Label' }],
    milestone: { type: Schema.Types.ObjectId, ref: 'Milestone' },
    head: {
      branch: { type: String, required: true },
      sha: { type: String, default: '' },
      repo: { type: Schema.Types.ObjectId, ref: 'Repository' },
    },
    base: {
      branch: { type: String, required: true },
      sha: { type: String, default: '' },
      repo: { type: Schema.Types.ObjectId, ref: 'Repository' },
    },
    mergeCommitSha: String,
    mergedAt: Date,
    mergedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    closedAt: Date,
    closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    additions: { type: Number, default: 0 },
    deletions: { type: Number, default: 0 },
    changedFiles: { type: Number, default: 0 },
    comments: { type: Number, default: 0 },
    reviewComments: { type: Number, default: 0 },
    commits: { type: Number, default: 0 },
    isLocked: { type: Boolean, default: false },
    isMergeable: { type: Boolean, default: true },
    mergeInProgress: { type: Boolean, default: false, select: false },
    mergeMethod: { type: String, enum: ['merge', 'squash', 'rebase'], default: 'merge' },
    reactions: [{ emoji: String, users: [{ type: Schema.Types.ObjectId, ref: 'User' }] }],
    statusChecks: [
      {
        name: String,
        state: { type: String, enum: ['pending', 'success', 'failure', 'error'] },
        url: String,
      },
    ],
  },
  { timestamps: true }
);

pullRequestSchema.index({ repository: 1, number: 1 }, { unique: true });
pullRequestSchema.index({ repository: 1, state: 1 });
// Pull request list: open, closed or merged pull requests of one repository, newest first.
pullRequestSchema.index({ repository: 1, state: 1, createdAt: -1 });
pullRequestSchema.index({ author: 1 });
pullRequestSchema.index({ createdAt: -1 });

export const PullRequest: Model<IPullRequest> = mongoose.model<IPullRequest>('PullRequest', pullRequestSchema);
