import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IComment extends Document {
  _id: mongoose.Types.ObjectId;
  body: string;
  author: mongoose.Types.ObjectId;
  parentType: 'Issue' | 'PullRequest' | 'Commit' | 'Review';
  parentId: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  // For PR review comments (inline)
  diffHunk?: string;
  path?: string;
  line?: number;
  side?: 'LEFT' | 'RIGHT';
  replyTo?: mongoose.Types.ObjectId;
  reactions: { emoji: string; users: mongoose.Types.ObjectId[] }[];
  isEdited: boolean;
  isDeleted: boolean;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<IComment>(
  {
    body: { type: String, required: true, maxlength: 65536 },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    parentType: { type: String, enum: ['Issue', 'PullRequest', 'Commit', 'Review'], required: true },
    parentId: { type: Schema.Types.ObjectId, required: true },
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    diffHunk: String,
    path: String,
    line: Number,
    side: { type: String, enum: ['LEFT', 'RIGHT'] },
    replyTo: { type: Schema.Types.ObjectId, ref: 'Comment' },
    reactions: [{ emoji: String, users: [{ type: Schema.Types.ObjectId, ref: 'User' }] }],
    isEdited: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
    deletedAt: Date,
  },
  { timestamps: true }
);

commentSchema.index({ parentId: 1, parentType: 1 });
commentSchema.index({ author: 1 });
commentSchema.index({ repository: 1 });

export const Comment: Model<IComment> = mongoose.model<IComment>('Comment', commentSchema);
