import mongoose, { Document, Schema, Model } from 'mongoose';

/** Release notes attached to one tag. The tag itself lives in `Repository.tags`. */
export interface IRelease extends Document {
  _id: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  tagName: string;
  name: string;
  body: string;
  isDraft: boolean;
  isPrerelease: boolean;
  author: mongoose.Types.ObjectId;
  /** Set when the release is first published; drafts have none. */
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const releaseSchema = new Schema<IRelease>(
  {
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    tagName: { type: String, required: true },
    name: { type: String, default: '', maxlength: 120 },
    body: { type: String, default: '', maxlength: 65536 },
    isDraft: { type: Boolean, default: false },
    isPrerelease: { type: Boolean, default: false },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    publishedAt: { type: Date },
  },
  { timestamps: true }
);

releaseSchema.index({ repository: 1, tagName: 1 }, { unique: true });
releaseSchema.index({ repository: 1, publishedAt: -1 });

export const Release: Model<IRelease> = mongoose.model<IRelease>('Release', releaseSchema);
