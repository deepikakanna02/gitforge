import mongoose, { Document, Schema, Model } from 'mongoose';

export interface ILabel extends Document {
  name: string;
  description: string;
  color: string;
  repository: mongoose.Types.ObjectId;
  isDefault: boolean;
  createdAt: Date;
}

const labelSchema = new Schema<ILabel>(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    description: { type: String, maxlength: 200, default: '' },
    color: { type: String, required: true, match: /^[0-9A-Fa-f]{6}$/ },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

labelSchema.index({ repository: 1, name: 1 }, { unique: true });

export const Label: Model<ILabel> = mongoose.model<ILabel>('Label', labelSchema);

// ─── Milestone ──────────────────────────────────────────────────────────────

export interface IMilestone extends Document {
  number: number;
  title: string;
  description: string;
  state: 'open' | 'closed';
  repository: mongoose.Types.ObjectId;
  creator: mongoose.Types.ObjectId;
  dueDate?: Date;
  closedAt?: Date;
  openIssues: number;
  closedIssues: number;
  createdAt: Date;
  updatedAt: Date;
}

const milestoneSchema = new Schema<IMilestone>(
  {
    number: { type: Number, required: true },
    title: { type: String, required: true, trim: true, maxlength: 256 },
    description: { type: String, default: '', maxlength: 2000 },
    state: { type: String, enum: ['open', 'closed'], default: 'open' },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    creator: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dueDate: Date,
    closedAt: Date,
    openIssues: { type: Number, default: 0 },
    closedIssues: { type: Number, default: 0 },
  },
  { timestamps: true }
);

milestoneSchema.index({ repository: 1, number: 1 }, { unique: true });

export const Milestone: Model<IMilestone> = mongoose.model<IMilestone>('Milestone', milestoneSchema);

// ─── Star ────────────────────────────────────────────────────────────────────

export interface IStar extends Document {
  user: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  createdAt: Date;
}

const starSchema = new Schema<IStar>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
  },
  { timestamps: true }
);

starSchema.index({ user: 1, repository: 1 }, { unique: true });
starSchema.index({ repository: 1 });
starSchema.index({ user: 1 });

export const Star: Model<IStar> = mongoose.model<IStar>('Star', starSchema);

// ─── Watch ───────────────────────────────────────────────────────────────────

export interface IWatch extends Document {
  user: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  subscription: 'watching' | 'not_watching' | 'ignoring';
  createdAt: Date;
}

const watchSchema = new Schema<IWatch>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    subscription: { type: String, enum: ['watching', 'not_watching', 'ignoring'], default: 'watching' },
  },
  { timestamps: true }
);

watchSchema.index({ user: 1, repository: 1 }, { unique: true });

export const Watch: Model<IWatch> = mongoose.model<IWatch>('Watch', watchSchema);

// ─── Fork ────────────────────────────────────────────────────────────────────

export interface IFork extends Document {
  user: mongoose.Types.ObjectId;
  parentRepository: mongoose.Types.ObjectId;
  forkedRepository: mongoose.Types.ObjectId;
  createdAt: Date;
}

const forkSchema = new Schema<IFork>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parentRepository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    forkedRepository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
  },
  { timestamps: true }
);

forkSchema.index({ user: 1, parentRepository: 1 }, { unique: true });

export const Fork: Model<IFork> = mongoose.model<IFork>('Fork', forkSchema);
