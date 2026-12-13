import mongoose, { Document, Schema, Model } from 'mongoose';

/**
 * Profile pictures, stored in the database rather than on disk: hosts like Render's free plan
 * wipe the disk on every deploy. Each is a re-encoded 460x460 WebP of a few tens of kB, and is
 * never changed: a new upload makes a new document, so its URL can be cached forever.
 */
export interface IAvatar extends Document {
  data: Buffer;
  contentType: string;
  createdAt: Date;
}

const avatarSchema = new Schema<IAvatar>(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Avatar: Model<IAvatar> = mongoose.model<IAvatar>('Avatar', avatarSchema);
