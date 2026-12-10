import mongoose from 'mongoose';
import { Event, EventPayload, EventType } from '@models/Event.model';
import { Repository } from '@models/Repository.model';
import { logger } from '@config/logger';
import { dispatchEvent } from '@services/webhook.service';
import { orgIdsVisibleTo } from '@services/organization.service';

type Id = mongoose.Types.ObjectId | string;

const PAGE_SIZE = 30;

/** Repositories the viewer may see, as a Mongo filter: public ones, their own, ones they collaborate on, and their organizations'. */
export async function visibleRepoFilter(viewerId?: string) {
  if (!viewerId) return { isPrivate: false };
  const orgs = await orgIdsVisibleTo(viewerId);
  return {
    $or: [
      { isPrivate: false },
      { owner: new mongoose.Types.ObjectId(viewerId) },
      { 'collaborators.user': new mongoose.Types.ObjectId(viewerId) },
      ...(orgs.length ? [{ owner: { $in: orgs }, ownerType: 'Organization' }] : []),
    ],
  };
}

/** Repositories someone works in: their own, ones they collaborate on, and their organizations'. */
export async function workingRepoFilter(userId: Id) {
  const me = new mongoose.Types.ObjectId(userId.toString());
  const orgs = await orgIdsVisibleTo(me);
  return { $or: [{ owner: me }, { 'collaborators.user': me }, ...(orgs.length ? [{ owner: { $in: orgs }, ownerType: 'Organization' }] : [])] };
}

/**
 * Record an activity event and send it to the repository's webhooks. Never throws: the action it describes has already happened,
 * and a missing feed line must not turn a successful request into an error.
 */
export function recordEvent(actor: Id, type: EventType, repository: Id, payload: EventPayload = {}): Promise<void> {
  // Webhooks run in the background and never fail the request (see dispatchEvent).
  dispatchEvent(actor, type, repository, payload);
  return Event.create({ actor, type, repository, payload })
    .then(() => undefined)
    .catch((err) => {
      logger.warn(`Could not record ${type} event: ${(err as Error).message}`);
    });
}

const POPULATE = [
  { path: 'actor', select: 'username displayName avatar' },
  { path: 'repository', select: 'name fullName isPrivate' },
];

async function page(filter: Record<string, unknown>, pageNo: number) {
  const skip = (Math.max(1, pageNo) - 1) * PAGE_SIZE;
  // One extra row tells us whether an older page exists without a count query.
  const rows = await Event.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip(skip)
    .limit(PAGE_SIZE + 1)
    .populate(POPULATE)
    .lean();
  const events = rows.slice(0, PAGE_SIZE).filter((e) => e.actor && e.repository);
  return { events, hasMore: rows.length > PAGE_SIZE };
}

async function visibleRepoIds(viewerId?: string) {
  return (await Repository.find(await visibleRepoFilter(viewerId)).select('_id').lean()).map((r) => r._id);
}

export const ActivityService = {
  /** A repository's own feed. The caller has already checked read access. */
  forRepository(repoId: Id, pageNo = 1) {
    return page({ repository: repoId }, pageNo);
  },

  /** What one person did, limited to repositories the viewer may see. */
  async forUser(userId: Id, viewerId: string | undefined, pageNo = 1) {
    return page({ actor: userId, repository: { $in: await visibleRepoIds(viewerId) } }, pageNo);
  },

  /**
   * The signed-in person's dashboard: what people they follow did, plus what others did in
   * repositories they own, collaborate on, or that belong to their organizations. Their own actions are left out.
   */
  async feed(viewerId: string, following: Id[], pageNo = 1) {
    const me = new mongoose.Types.ObjectId(viewerId);
    const [visible, mine] = await Promise.all([
      visibleRepoIds(viewerId),
      Repository.find(await workingRepoFilter(me)).select('_id').lean(),
    ]);
    return page(
      {
        actor: { $ne: me },
        repository: { $in: visible },
        $or: [{ actor: { $in: following } }, { repository: { $in: mine.map((r) => r._id) } }],
      },
      pageNo
    );
  },
};
