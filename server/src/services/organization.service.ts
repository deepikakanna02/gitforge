import mongoose from 'mongoose';
import { Organization, IOrganization } from '@models/Organization.model';
import { User } from '@models/User.model';
import { Repository, IRepository } from '@models/Repository.model';
import { Notification } from '@models/Notification.model';
import { ApiError } from '@utils/ApiError';
import { buildPaginationMeta } from '@utils/ApiResponse';

type Id = mongoose.Types.ObjectId | string;
export type OrgRole = 'owner' | 'member';
export type OrgRepoPermission = IOrganization['defaultRepoPermission'];

/** Names that would collide with the app's own top-level pages. */
export const RESERVED_NAMES = new Set([
  'admin', 'api', 'dashboard', 'explore', 'search', 'notifications', 'settings', 'login', 'logout', 'signup',
  'new', 'organizations', 'orgs', 'forgot-password', 'reset-password', 'verify-email', 'uploads', 'socket.io',
  'about', 'help', 'security', 'me',
]);

const USER_FIELDS = 'username displayName avatar';

/** Users and organizations share one namespace: "/<name>" must mean one thing. */
export async function nameTaken(name: string): Promise<boolean> {
  const n = name.toLowerCase();
  if (RESERVED_NAMES.has(n)) return true;
  const [user, org] = await Promise.all([User.exists({ username: n }), Organization.exists({ username: n })]);
  return !!user || !!org;
}

export function orgRoleOf(org: Pick<IOrganization, 'members'>, userId?: Id | null): OrgRole | null {
  if (!userId) return null;
  const m = org.members.find((x) => x.user && x.user.toString() === userId.toString());
  if (!m) return null;
  return m.role === 'owner' ? 'owner' : 'member';
}

/** Organizations whose repositories (private ones included) this user can see. */
export async function orgIdsVisibleTo(userId?: Id | null): Promise<mongoose.Types.ObjectId[]> {
  if (!userId) return [];
  const orgs = await Organization.find({ 'members.user': userId }).select('members defaultRepoPermission').lean();
  return orgs.filter((o) => orgRoleOf(o, userId) === 'owner' || o.defaultRepoPermission !== 'none').map((o) => o._id);
}

/** Who hears about activity in a repository: its owner, or for an organization, the organization's owners. */
export async function repoOwnerUserIds(repo: Pick<IRepository, 'owner' | 'ownerType'>): Promise<string[]> {
  const raw = repo.owner as unknown as { _id?: mongoose.Types.ObjectId } | mongoose.Types.ObjectId;
  const ownerId = ('_id' in raw && raw._id ? raw._id : raw).toString();
  if (repo.ownerType !== 'Organization') return [ownerId];
  const org = await Organization.findById(ownerId).select('members').lean();
  return (org?.members ?? []).filter((m) => m.role === 'owner').map((m) => m.user.toString());
}

async function findOrg(name: string) {
  const org = await Organization.findOne({ username: name.toLowerCase() });
  if (!org) throw ApiError.notFound('Organization not found');
  return org;
}

function ownersCount(org: Pick<IOrganization, 'members'>) {
  return org.members.filter((m) => m.role === 'owner').length;
}

const publicOrg = (org: IOrganization, viewerRole: OrgRole | null, repositoriesCount: number) => ({
  _id: org._id,
  name: org.name,
  username: org.username,
  displayName: org.displayName,
  description: org.description,
  avatar: org.avatar,
  website: org.website,
  location: org.location,
  email: org.email,
  membersCount: org.members.length,
  repositoriesCount,
  createdAt: org.createdAt,
  // Only owners need the settings; members see their own role.
  ...(viewerRole === 'owner' && { defaultRepoPermission: org.defaultRepoPermission, membersCanCreateRepos: org.membersCanCreateRepos }),
  viewerRole,
});

export const OrganizationService = {
  find: findOrg,

  async create(userId: Id, input: { name: string; displayName?: string; description?: string }) {
    if (await nameTaken(input.name)) throw ApiError.conflict(`"${input.name}" is already taken. Pick another name.`);
    try {
      const org = await Organization.create({
        name: input.name.toLowerCase(),
        displayName: input.displayName?.trim() || input.name,
        description: input.description ?? '',
        owner: userId,
        members: [{ user: userId, role: 'owner' }],
        membersCount: 1,
      });
      return publicOrg(org, 'owner', 0);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) throw ApiError.conflict(`"${input.name}" is already taken. Pick another name.`);
      throw err;
    }
  },

  async get(name: string, viewerId?: Id | null) {
    const org = await findOrg(name);
    const role = orgRoleOf(org, viewerId);
    const filter = await this.repoFilter(org, viewerId);
    return publicOrg(org, role, await Repository.countDocuments(filter));
  },

  /** Organizations a user belongs to, with their role. Public memberships only differ by viewer in future. */
  async forUser(userId: Id) {
    const orgs = await Organization.find({ 'members.user': userId }).sort({ name: 1 }).lean();
    return orgs.map((o) => {
      const role = orgRoleOf(o, userId)!;
      return {
        _id: o._id, name: o.name, username: o.username, displayName: o.displayName, avatar: o.avatar, description: o.description,
        role,
        canCreateRepos: role === 'owner' || o.membersCanCreateRepos,
      };
    });
  },

  async update(org: IOrganization, data: Partial<Pick<IOrganization, 'displayName' | 'description' | 'website' | 'location' | 'email' | 'defaultRepoPermission' | 'membersCanCreateRepos'>>) {
    Object.assign(org, data);
    await org.save();
    return publicOrg(org, 'owner', await Repository.countDocuments({ owner: org._id, ownerType: 'Organization' }));
  },

  /** Only an empty organization can be deleted, so no repository is lost by accident. */
  async remove(org: IOrganization) {
    const repos = await Repository.countDocuments({ owner: org._id, ownerType: 'Organization' });
    if (repos > 0) {
      throw ApiError.conflict(`This organization still owns ${repos} ${repos === 1 ? 'repository' : 'repositories'}. Transfer or delete them first.`);
    }
    await Organization.deleteOne({ _id: org._id });
  },

  async members(org: IOrganization) {
    const users = await User.find({ _id: { $in: org.members.map((m) => m.user) } }).select(USER_FIELDS).lean();
    const byId = new Map(users.map((u) => [u._id.toString(), u]));
    return org.members
      .map((m) => ({ user: byId.get(m.user.toString()), role: (m.role === 'owner' ? 'owner' : 'member') as OrgRole, joinedAt: m.joinedAt }))
      .filter((m) => m.user)
      .sort((a, b) => (a.role === b.role ? a.user!.username.localeCompare(b.user!.username) : a.role === 'owner' ? -1 : 1));
  },

  /** Add someone (they're told), or change a member's role. The last owner can't be demoted. */
  async setMember(org: IOrganization, actorId: Id, username: string, role: OrgRole) {
    const user = await User.findOne({ username: username.toLowerCase() }).select('_id username');
    if (!user) throw ApiError.notFound(`No user called "${username}"`);
    const existing = org.members.find((m) => m.user.toString() === user._id.toString());
    if (existing) {
      if (existing.role === 'owner' && role !== 'owner' && ownersCount(org) === 1) {
        throw ApiError.conflict('An organization needs at least one owner. Make someone else an owner first.');
      }
      existing.role = role;
    } else {
      org.members.push({ user: user._id, role, joinedAt: new Date() });
    }
    org.membersCount = org.members.length;
    await org.save();
    if (!existing && user._id.toString() !== actorId.toString()) {
      await Notification.create({
        recipient: user._id,
        sender: actorId,
        type: 'organization',
        title: `Added to ${org.displayName}`,
        message: `You were added to ${org.name} as ${role === 'owner' ? 'an owner' : 'a member'}`,
        link: `/${org.username}`,
      }).catch(() => undefined);
    }
    return { added: !existing, user: user.username, role };
  },

  /** Owners can remove anyone; members can remove themselves (leave). The last owner can't go. */
  async removeMember(org: IOrganization, actorId: Id, username: string) {
    const user = await User.findOne({ username: username.toLowerCase() }).select('_id');
    const member = user && org.members.find((m) => m.user.toString() === user._id.toString());
    if (!member) throw ApiError.notFound(`${username} isn't a member`);
    const isSelf = user!._id.toString() === actorId.toString();
    if (!isSelf && orgRoleOf(org, actorId) !== 'owner') throw ApiError.forbidden('Only owners can remove members');
    if (member.role === 'owner' && ownersCount(org) === 1) {
      throw ApiError.conflict('An organization needs at least one owner. Make someone else an owner first.');
    }
    org.members = org.members.filter((m) => m !== member) as typeof org.members;
    org.membersCount = org.members.length;
    await org.save();
  },

  /** What a viewer may see of an organization's repositories. */
  async repoFilter(org: Pick<IOrganization, '_id' | 'members' | 'defaultRepoPermission'>, viewerId?: Id | null) {
    const base = { owner: org._id, ownerType: 'Organization' };
    const role = orgRoleOf(org, viewerId);
    if (role === 'owner' || (role === 'member' && org.defaultRepoPermission !== 'none')) return base;
    return { ...base, $or: viewerId ? [{ isPrivate: false }, { 'collaborators.user': new mongoose.Types.ObjectId(viewerId.toString()) }] : [{ isPrivate: false }] };
  },

  async repositories(org: IOrganization, viewerId: Id | null | undefined, page = 1, limit = 30) {
    page = Math.max(1, page);
    const filter = await this.repoFilter(org, viewerId);
    const [repositories, total] = await Promise.all([
      Repository.find(filter).populate('owner', USER_FIELDS).sort({ pushedAt: -1 }).skip((page - 1) * limit).limit(limit).exec(),
      Repository.countDocuments(filter),
    ]);
    return { repositories, meta: buildPaginationMeta(total, page, limit) };
  },

  /** Take a user out of every organization (account deletion). An organization left without an owner gets its longest-standing member as owner. */
  async removeUserEverywhere(userId: Id) {
    const orgs = await Organization.find({ 'members.user': userId });
    for (const org of orgs) {
      org.members = org.members.filter((m) => m.user.toString() !== userId.toString()) as typeof org.members;
      if (org.members.length === 0) {
        if (!(await Repository.exists({ owner: org._id, ownerType: 'Organization' }))) {
          await Organization.deleteOne({ _id: org._id });
          continue;
        }
      } else if (ownersCount(org) === 0) {
        [...org.members].sort((a, b) => +a.joinedAt - +b.joinedAt)[0].role = 'owner';
      }
      org.membersCount = org.members.length;
      await org.save();
    }
  },
};
