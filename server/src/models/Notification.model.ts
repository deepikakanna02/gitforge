import mongoose, { Document, Schema, Model } from 'mongoose';

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId;
  recipient: mongoose.Types.ObjectId;
  sender?: mongoose.Types.ObjectId;
  type: 'follow' | 'star' | 'fork' | 'issue' | 'issue_comment' | 'pull_request' | 'pr_comment' | 'pr_review' | 'mention' | 'repository' | 'release' | 'organization';
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  isEmail: boolean;
  repository?: mongoose.Types.ObjectId;
  resourceId?: mongoose.Types.ObjectId;
  resourceType?: string;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User' },
    type: {
      type: String,
      enum: ['follow', 'star', 'fork', 'issue', 'issue_comment', 'pull_request', 'pr_comment', 'pr_review', 'mention', 'repository', 'release', 'organization'],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    link: { type: String, required: true },
    isRead: { type: Boolean, default: false },
    isEmail: { type: Boolean, default: false },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository' },
    resourceId: { type: Schema.Types.ObjectId },
    resourceType: String,
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });

export const Notification: Model<INotification> = mongoose.model<INotification>('Notification', notificationSchema);
