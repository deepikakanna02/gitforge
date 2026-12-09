import mongoose, { Document, Schema, Model } from 'mongoose';

/**
 * The file state a branch started from (its "merge base"), recorded when the branch is
 * created and refreshed after it is merged. Repositories are stored as per-branch file
 * snapshots rather than git objects, so this is what makes 3-way merges and conflict
 * detection possible.
 */
export interface IBranchBase extends Document {
  repository: mongoose.Types.ObjectId;
  branch: string;
  fromBranch: string;
  files: { path: string; sha: string }[];
  createdAt: Date;
  updatedAt: Date;
}

const branchBaseSchema = new Schema<IBranchBase>(
  {
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    branch: { type: String, required: true },
    fromBranch: { type: String, required: true },
    files: [{ _id: false, path: String, sha: String }],
  },
  { timestamps: true }
);

branchBaseSchema.index({ repository: 1, branch: 1 }, { unique: true });

export const BranchBase: Model<IBranchBase> = mongoose.model<IBranchBase>('BranchBase', branchBaseSchema);
