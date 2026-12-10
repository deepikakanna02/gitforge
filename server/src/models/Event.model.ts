import mongoose, { Document, Schema, Model } from 'mongoose';

/**
 * One line of activity: who did what, in which repository. Written as things happen
 * (nothing is backfilled), read by the repository, profile and dashboard feeds.
 */
export const EVENT_TYPES = [
  'repo_created',
  'repo_forked',
  'push',
  'branch_created',
  'branch_deleted',
  'issue_opened',
  'issue_closed',
  'issue_reopened',
  'pr_opened',
  'pr_merged',
  'pr_closed',
  'pr_reopened',
  'starred',
  'release_published',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Small, display-only details. Titles are copied so the feed reads well even after edits. */
export interface EventPayload {
  number?: number;
  title?: string;
  branch?: string;
  sha?: string;
  message?: string;
  from?: string;
}

export interface IEvent extends Document {
  actor: mongoose.Types.ObjectId;
  type: EventType;
  repository: mongoose.Types.ObjectId;
  payload: EventPayload;
  createdAt: Date;
}

const eventSchema = new Schema<IEvent>(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: EVENT_TYPES, required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

eventSchema.index({ repository: 1, createdAt: -1 });
eventSchema.index({ actor: 1, createdAt: -1 });

export const Event: Model<IEvent> = mongoose.model<IEvent>('Event', eventSchema);
