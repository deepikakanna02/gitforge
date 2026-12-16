import mongoose, { Document, Schema, Model } from 'mongoose';
import type { Hunk } from '@utils/diff';

export interface ICommit extends Document {
  _id: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  branch: string;
  sha: string; // simulated hash
  shortSha: string;
  message: string;
  description: string;
  author: {
    user: mongoose.Types.ObjectId;
    name: string;
    email: string;
    date: Date;
  };
  committer: {
    user?: mongoose.Types.ObjectId;
    name: string;
    email: string;
    date: Date;
  };
  parents: string[]; // parent SHAs
  files: {
    path: string;
    status: 'added' | 'modified' | 'deleted' | 'renamed';
    additions: number;
    deletions: number;
    oldPath?: string;
    /** Line changes, recorded on commits made since per-commit diffs were added. */
    hunks?: Hunk[];
    omitted?: 'too_large' | 'binary';
  }[];
  additions: number;
  deletions: number;
  filesChanged: number;
  verified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const commitSchema = new Schema<ICommit>(
  {
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    branch: { type: String, required: true },
    sha: { type: String, required: true, unique: true },
    shortSha: { type: String, required: true },
    message: { type: String, required: true, maxlength: 72 },
    description: { type: String, default: '', maxlength: 2000 },
    author: {
      user: { type: Schema.Types.ObjectId, ref: 'User' },
      name: { type: String, required: true },
      email: { type: String, required: true },
      date: { type: Date, required: true, default: Date.now },
    },
    committer: {
      user: { type: Schema.Types.ObjectId, ref: 'User' },
      name: { type: String, required: true },
      email: { type: String, required: true },
      date: { type: Date, required: true, default: Date.now },
    },
    parents: { type: [String], default: [] },
    files: [
      {
        path: String,
        status: { type: String, enum: ['added', 'modified', 'deleted', 'renamed'] },
        additions: { type: Number, default: 0 },
        deletions: { type: Number, default: 0 },
        oldPath: String,
        hunks: { type: Schema.Types.Mixed, default: undefined },
        omitted: { type: String, enum: ['too_large', 'binary'] },
      },
    ],
    additions: { type: Number, default: 0 },
    deletions: { type: Number, default: 0 },
    filesChanged: { type: Number, default: 0 },
    verified: { type: Boolean, default: false },
  },
  { timestamps: true }
);

commitSchema.index({ repository: 1, branch: 1 });
// Commit history: one branch, newest first. Serves the filter and the sort, so a page reads
// only its own 30 entries instead of sorting the whole branch in memory.
commitSchema.index({ repository: 1, branch: 1, createdAt: -1, _id: -1 });
commitSchema.index({ repository: 1, sha: 1 });
commitSchema.index({ 'author.user': 1 });
commitSchema.index({ createdAt: -1 });

export const Commit: Model<ICommit> = mongoose.model<ICommit>('Commit', commitSchema);
