import mongoose from 'mongoose';
import { Repository, RepositoryRecord, withRepositoryDefaults } from '@models/Repository.model';
import { IUser } from '@models/User.model';
import { Organization, IOrganization } from '@models/Organization.model';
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

const ownerIdOf = (repo: RepositoryRecord): string => {
  const owner = repo.owner as unknown as { _id?: { toString(): string } } | { toString(): string };
  return '_id' in owner && owner._id ? owner._id.toString() : owner.toString();
};

const higher = (a: RepoRole, b: RepoRole): RepoRole => (RANK[a] >= RANK[b] ? a : b);

/** The parts of an organization that decide access to its repositories. */
export type OrgAccess = Pick<IOrganization, 'members' | 'defaultRepoPermission'>;

/**
 * A user's role in a repository. For an organization's repository pass the organization:
 * its owners are owners of every repository, and members get the organization's default
 * permission, raised by any per-repository collaborator role.
 */
export function getRepoRole(repo: RepositoryRecord, user?: Pick<IUser, '_id' | 'role'> | null, org?: OrgAccess | null): RepoRole {
  const publicFloor: RepoRole = repo.isPrivate ? 'none' : 'read';
  if (!user) return publicFloor;

  const userId = user._id.toString();
  if (repo.ownerType !== 'Organization' && ownerIdOf(repo) === userId) return 'owner';

  let role: RepoRole = publicFloor;
  if (repo.ownerType === 'Organization' && org) {
    const member = org.members.find((m) => m.user && m.user.toString() === userId);
    if (member?.role === 'owner') return 'owner';
    if (member && org.defaultRepoPermission !== 'none') role = higher(role, org.defaultRepoPermission as RepoRole);
  }
  // Site administrators can moderate every repository.
  if (user.role === 'admin') role = higher(role, 'admin');

  const collab = repo.collaborators?.find((c) => c.user && c.user.toString() === userId);
  if (collab) role = higher(role, collab.permission as RepoRole);
  return role;
}

/** getRepoRole, loading the owning organization when there is one. */
export async function resolveRepoRole(repo: RepositoryRecord, user?: Pick<IUser, '_id' | 'role'> | null): Promise<RepoRole> {
  if (repo.ownerType !== 'Organization' || !user) return getRepoRole(repo, user);
  const org = await Organization.findById(ownerIdOf(repo)).select('members defaultRepoPermission').lean();
  return getRepoRole(repo, user, org);
}

/**
 * Load a repository by "owner/name" and enforce a minimum role.
 * Repositories the caller cannot see answer 404, so private repository names do not leak.
 */
export async function loadRepoWithRole(
  fullName: string,
  user: Pick<IUser, '_id' | 'role'> | null | undefined,
  minimum: RepoRole = 'read'
): Promise<{ repo: RepositoryRecord; role: RepoRole }> {
  // Plain data (lean): building a full Mongoose document here took about a fifth of a
  // request's CPU, and every repository route passes through this load.
  const repo = await Repository.findOne({ fullName: fullName.toLowerCase() })
    .populate('owner', 'username displayName avatar')
    .lean<RepositoryRecord>()
    .exec();
  if (!repo) throw ApiError.notFound('Repository not found');
  withRepositoryDefaults(repo);
  // Repositories stored before organizations existed have no ownerType, so the populate above
  // couldn't tell which collection the owner is in. Now that the default ('User') is filled in, retry.
  if (repo.owner instanceof mongoose.Types.ObjectId) {
    await Repository.populate(repo, { path: 'owner', select: 'username displayName avatar' });
  }

  const role = await resolveRepoRole(repo, user);
  if (role === 'none') throw ApiError.notFound('Repository not found');
  if (!hasRole(role, minimum)) {
    if (!user) throw ApiError.unauthorized('Sign in to do that');
    throw ApiError.forbidden(`You need ${minimum} access to this repository`);
  }
  if (minimum === 'triage' || minimum === 'write') assertNotArchived(repo);
  return { repo, role };
}

/** Archived repositories are read-only: only admins may change settings (to unarchive). */
export function assertNotArchived(repo: RepositoryRecord): void {
  if (repo.isArchived) throw ApiError.forbidden('This repository is archived and read-only');
}
