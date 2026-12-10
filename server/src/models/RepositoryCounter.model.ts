import mongoose, { Document, Schema, Model } from 'mongoose';

/**
 * Atomic counter for issue and PR numbers within a repository.
 * Uses findOneAndUpdate with $inc for race-safe sequential number generation.
 */
export interface IRepositoryCounter extends Document {
  repository: mongoose.Types.ObjectId;
  issueCount: number;
  pullRequestCount: number;
}

const repositoryCounterSchema = new Schema<IRepositoryCounter>({
  repository: { type: Schema.Types.ObjectId, ref: 'Repository', required: true, unique: true },
  issueCount: { type: Number, default: 0 },
  pullRequestCount: { type: Number, default: 0 },
});

export const RepositoryCounter: Model<IRepositoryCounter> = mongoose.model<IRepositoryCounter>(
  'RepositoryCounter',
  repositoryCounterSchema
);

/**
 * Atomically get the next issue number for a repository.
 * Uses findOneAndUpdate + $inc + upsert so concurrent calls always get unique numbers.
 */
export async function getNextIssueNumber(repositoryId: string): Promise<number> {
  const counter = await RepositoryCounter.findOneAndUpdate(
    { repository: repositoryId },
    { $inc: { issueCount: 1 } },
    { new: true, upsert: true }
  );
  return counter.issueCount;
}

/**
 * Atomically get the next PR number for a repository.
 */
export async function getNextPullRequestNumber(repositoryId: string): Promise<number> {
  const counter = await RepositoryCounter.findOneAndUpdate(
    { repository: repositoryId },
    { $inc: { pullRequestCount: 1 } },
    { new: true, upsert: true }
  );
  return counter.pullRequestCount;
}
