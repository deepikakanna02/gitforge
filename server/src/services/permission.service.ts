import { Repository, IRepository } from '@models/Repository.model';
import { IUser } from '@models/User.model';
import { ApiError } from '@utils/ApiError';

/**
 * Repository access levels, lowest to highest.
 *
 * - none:   cannot see the repository at all (private, not a collaborator)
 * - read:   view code, issues and PRs; open issues/PRs and comment when signed in
 * - triage: manage issues and PRs (labels, assignees, close/reopen) without write access to code
 * - write:  push files, manage branches, labels and milestones, merge PRs
 * - admin:  change settings and manage collaborators
 * - owner:  everything, including deleting the repository
 */
export type RepoRole = 'none' | 'read' | 'triage' | 'write' | 'admin' | 'owner';

const RANK: Record<RepoRole, number> = { none: 0, read: 1, triage: 2, write: 3, admin: 4, owner: 5 };

export const hasRole = (role: RepoRole, minimum: RepoRole): boolean => RANK[role] >= RANK[minimum];

const ownerIdOf = (repo: IRepository): string => {
  const owner = repo.owner as unknown as { _id?: { toString(): string } } | { toString(): string };
  return '_id' in owner && owner._id ? owner._id.toString() : owner.toString();
};

export function getRepoRole(repo: IRepository, user?: Pick<IUser, '_id' | 'role'> | null): RepoRole {
  const publicFloor: RepoRole = repo.isPrivate ? 'none' : 'read';
  if (!user) return publicFloor;

  const userId = user._id.toString();
  if (ownerIdOf(repo) === userId) return 'owner';
  // Site administrators can moderate every repository.
  if (user.role === 'admin') return 'admin';

  const collab = repo.collaborators?.find((c) => c.user && c.user.toString() === userId);
  if (collab) {
    const role = collab.permission as RepoRole;
    return hasRole(role, publicFloor) ? role : publicFloor;
  }
  return publicFloor;
}

/**
 * Load a repository by "owner/name" and enforce a minimum role.
 * Repositories the caller cannot see answer 404, so private repository names do not leak.
 */
export async function loadRepoWithRole(
  fullName: string,
  user: Pick<IUser, '_id' | 'role'> | null | undefined,
  minimum: RepoRole = 'read'
): Promise<{ repo: IRepository; role: RepoRole }> {
  const repo = await Repository.findOne({ fullName: fullName.toLowerCase() })
    .populate('owner', 'username displayName avatar')
    .exec();
  if (!repo) throw ApiError.notFound('Repository not found');

  const role = getRepoRole(repo, user);
  if (role === 'none') throw ApiError.notFound('Repository not found');
  if (!hasRole(role, minimum)) {
    if (!user) throw ApiError.unauthorized('Sign in to do that');
    throw ApiError.forbidden(`You need ${minimum} access to this repository`);
  }
  if (minimum === 'triage' || minimum === 'write') assertNotArchived(repo);
  return { repo, role };
}

/** Archived repositories are read-only: only admins may change settings (to unarchive). */
export function assertNotArchived(repo: IRepository): void {
  if (repo.isArchived) throw ApiError.forbidden('This repository is archived and read-only');
}
