import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IFile extends Document {
  _id: mongoose.Types.ObjectId;
  repository: mongoose.Types.ObjectId;
  branch: string;
  path: string; // full path from root, e.g. "src/components/Button.tsx"
  name: string;
  type: 'file' | 'directory';
  content: string;
  encoding: 'utf8' | 'base64';
  size: number;
  language: string;
  mimeType: string;
  sha: string; // simulated content hash
  createdBy: mongoose.Types.ObjectId;
  lastModifiedBy: mongoose.Types.ObjectId;
  lastCommit?: mongoose.Types.ObjectId;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const fileSchema = new Schema<IFile>(
  {
    repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true },
    branch: { type: String, required: true, default: 'main' },
    path: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, enum: ['file', 'directory'], default: 'file' },
    content: { type: String, default: '' },
    encoding: { type: String, enum: ['utf8', 'base64'], default: 'utf8' },
    size: { type: Number, default: 0 },
    language: { type: String, default: '' },
    mimeType: { type: String, default: 'text/plain' },
    sha: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastModifiedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    lastCommit: { type: Schema.Types.ObjectId, ref: 'Commit' },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

fileSchema.index({ repository: 1, branch: 1, path: 1 }, { unique: true });
fileSchema.index({ repository: 1, branch: 1 });
// No full-text index on file contents: nothing queries it, it is expensive on large files, and
// with the default language_override it rejected every file whose "language" field (e.g.
// "TypeScript") is not a MongoDB text-search language.

export const File: Model<IFile> = mongoose.model<IFile>('File', fileSchema);
