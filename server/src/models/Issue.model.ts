import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IIssue extends Document {
  _id: mongoose.Types.ObjectId;
  number: number;
  repository: mongoose.Types.ObjectId;
  title: string;
  body: string;
  state: 'open' | 'closed';
  stateReason: 'completed' | 'not_planned' | 'reopened' | null;
  author: mongoose.Types.ObjectId;
  assignees: mongoose.Types.ObjectId[];
  labels: mongoose.Types.ObjectId[];
  milestone?: mongoose.Types.ObjectId;
  comments: number;
  reactions: { emoji: string; users: mongoose.Types.ObjectId[] }[];
  isPinned: boolean;
  isLocked: boolean;
  lockReason: string;
  closedAt?: Date;
  closedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const issueSchema = new Schema<IIssue>(
  {
    number: { type: Number, required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    title: { type: String, required: true, trim: true, maxlength: 256 },
    body: { type: String, default: '', maxlength: 65536 },
    state: { type: String, enum: ['open', 'closed'], default: 'open' },
    stateReason: { type: String, enum: ['completed', 'not_planned', 'reopened', null], default: null },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assignees: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    labels: [{ type: Schema.Types.ObjectId, ref: 'Label' }],
    milestone: { type: Schema.Types.ObjectId, ref: 'Milestone' },
    comments: { type: Number, default: 0 },
    reactions: [
      {
        emoji: String,
        users: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      },
    ],
    isPinned: { type: Boolean, default: false },
    isLocked: { type: Boolean, default: false },
    lockReason: { type: String, default: '' },
    closedAt: { type: Date },
    closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

issueSchema.index({ repository: 1, number: 1 }, { unique: true });
issueSchema.index({ repository: 1, state: 1 });
// Issue list: open or closed issues of one repository, newest first.
issueSchema.index({ repository: 1, state: 1, createdAt: -1 });
issueSchema.index({ author: 1 });
issueSchema.index({ title: 'text', body: 'text' });
issueSchema.index({ createdAt: -1 });

export const Issue: Model<IIssue> = mongoose.model<IIssue>('Issue', issueSchema);
