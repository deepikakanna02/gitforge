import mongoose, { Document, Schema, Model } from 'mongoose';

export interface IRepository extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  fullName: string; // owner/repo
  description: string;
  owner: mongoose.Types.ObjectId;
  ownerType: 'User' | 'Organization';
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
  forkedFrom?: mongoose.Types.ObjectId;
  defaultBranch: string;
  language: string;
  languages: Map<string, number>;
  /** When `languages` was last worked out from the default branch's files. */
  languagesComputedAt?: Date;
  topics: string[];
  license: string;
  homepage: string;
  hasIssues: boolean;
  hasProjects: boolean;
  hasWiki: boolean;
  hasDiscussions: boolean;
  starsCount: number;
  watchersCount: number;
  forksCount: number;
  openIssuesCount: number;
  size: number; // KB
  visibility: 'public' | 'private' | 'internal';
  collaborators: { user: mongoose.Types.ObjectId; permission: 'read' | 'triage' | 'write' | 'admin' }[];
  branches: string[];
  /** Tags: a name, the commit it points at, and the branch it was cut from. Its files are a frozen copy
   * stored under the internal branch key `tag:<name>` (":" can't appear in a branch name). */
  tags: { name: string; commitSha: string; branch?: string; message?: string; tagger?: mongoose.Types.ObjectId; createdAt: Date }[];
  totalCommits: number;
  totalContributors: number;
  viewsCount: number;
  cloneCount: number;
  createdAt: Date;
  updatedAt: Date;
  pushedAt: Date;
}

/** A repository read with `.lean()`: its stored fields as plain data, without document methods such as save(). */
export type RepositoryRecord = Omit<IRepository, keyof Document> & { _id: mongoose.Types.ObjectId };

const repositorySchema = new Schema<IRepository>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
      match: [/^[a-zA-Z0-9._-]+$/, 'Repository name can only contain letters, numbers, dots, hyphens and underscores'],
    },
    fullName: { type: String, required: true, unique: true, lowercase: true },
    description: { type: String, maxlength: 500, default: '' },
    owner: { type: Schema.Types.ObjectId, required: true, refPath: 'ownerType' },
    ownerType: { type: String, enum: ['User', 'Organization'], default: 'User' },
    isPrivate: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
    isFork: { type: Boolean, default: false },
    forkedFrom: { type: Schema.Types.ObjectId, ref: 'Repository' },
    defaultBranch: { type: String, default: 'main' },
    language: { type: String, default: '' },
    languages: { type: Map, of: Number, default: {} },
    languagesComputedAt: { type: Date },
    topics: { type: [String], default: [] },
    license: { type: String, default: '' },
    homepage: { type: String, default: '' },
    hasIssues: { type: Boolean, default: true },
    hasProjects: { type: Boolean, default: true },
    hasWiki: { type: Boolean, default: true },
    hasDiscussions: { type: Boolean, default: false },
    starsCount: { type: Number, default: 0 },
    watchersCount: { type: Number, default: 0 },
    forksCount: { type: Number, default: 0 },
    openIssuesCount: { type: Number, default: 0 },
    size: { type: Number, default: 0 },
    visibility: { type: String, enum: ['public', 'private', 'internal'], default: 'public' },
    collaborators: [
      {
        user: { type: Schema.Types.ObjectId, ref: 'User' },
        permission: { type: String, enum: ['read', 'triage', 'write', 'admin'], default: 'read' },
      },
    ],
    branches: { type: [String], default: ['main'] },
    tags: [
      {
        name: String,
        commitSha: String,
        branch: String,
        message: { type: String, default: '' },
        tagger: { type: Schema.Types.ObjectId, ref: 'User' },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    totalCommits: { type: Number, default: 0 },
    totalContributors: { type: Number, default: 0 },
    viewsCount: { type: Number, default: 0 },
    cloneCount: { type: Number, default: 0 },
    pushedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

repositorySchema.index({ owner: 1 });
repositorySchema.index({ isPrivate: 1 });
repositorySchema.index({ starsCount: -1 });
repositorySchema.index(
  { name: 'text', description: 'text', topics: 'text' },
  {
    default_language: 'none',
    language_override: 'textLanguage',
  }
);
repositorySchema.index({ topics: 1 });
repositorySchema.index({ language: 1 });
repositorySchema.index({ createdAt: -1 });
repositorySchema.index({ pushedAt: -1 });

export const Repository: Model<IRepository> = mongoose.model<IRepository>('Repository', repositorySchema);

/** Mongoose keeps a field's default on its schema type; its typings don't declare `defaultValue`. */
type DefaultedType = { defaultValue?: unknown; instance: string };

/** Top-level fields with a schema default, found once. */
const DEFAULTED_PATHS: [string, DefaultedType][] = [];
repositorySchema.eachPath((path, schemaType) => {
  const type = schemaType as unknown as DefaultedType;
  if (path !== '_id' && !path.includes('.') && type.defaultValue !== undefined) DEFAULTED_PATHS.push([path, type]);
});

/**
 * Fill in schema defaults that a lean read leaves out, as a full document would. Repositories
 * created before a field existed (say `tags` or `topics`) then still answer with that field.
 */
export function withRepositoryDefaults(repo: RepositoryRecord): RepositoryRecord {
  const record = repo as unknown as Record<string, unknown>;
  for (const [path, type] of DEFAULTED_PATHS) {
    if (record[path] !== undefined) continue;
    const raw = typeof type.defaultValue === 'function' ? (type.defaultValue as () => unknown).call(record) : type.defaultValue;
    // A copy each time, so no request can change another's default; Date.now() becomes a Date.
    record[path] = type.instance === 'Date' && raw != null && !(raw instanceof Date) ? new Date(raw as number) : structuredClone(raw);
  }
  return repo;
}
