import { Request } from 'express';
import mongoose from 'mongoose';
import { Watch } from '@models/Social.model';
import { Repository, RepositoryRecord } from '@models/Repository.model';
import { User } from '@models/User.model';
import { Notification, INotification } from '@models/Notification.model';
import { resolveRepoRole } from '@services/permission.service';
import { pushNotification } from '@socket/events';
import { logger } from '@config/logger';

type Id = mongoose.Types.ObjectId | string;

/** What a watcher is told about. Kept to things that start or finish work, so watching stays useful, not noisy. */
export type WatchedNotice = Pick<INotification, 'type' | 'title' | 'message' | 'link'> & {
  resourceId?: Id;
  resourceType?: INotification['resourceType'];
};

export const WatchService = {
  async isWatching(repoId: Id, userId?: Id | null): Promise<boolean> {
    if (!userId) return false;
    return !!(await Watch.exists({ user: userId, repository: repoId }));
  },

  /** Watch or stop watching. Safe against double clicks: the unique index decides. */
  async toggle(repoId: Id, userId: Id): Promise<{ watching: boolean; watchersCount: number }> {
    const removed = await Watch.findOneAndDelete({ user: userId, repository: repoId });
    let watching = false;
    if (removed) {
      await Repository.updateOne({ _id: repoId }, { $inc: { watchersCount: -1 } });
    } else {
      try {
        await Watch.create({ user: userId, repository: repoId, subscription: 'watching' });
        await Repository.updateOne({ _id: repoId }, { $inc: { watchersCount: 1 } });
        watching = true;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
        watching = true; // a concurrent request already started watching
      }
    }
    const repo = await Repository.findById(repoId).select('watchersCount').lean();
    return { watching, watchersCount: Math.max(0, repo?.watchersCount ?? 0) };
  },

  /**
   * Tell everyone watching `repo` about something. Skips the person who did it, anyone already
   * notified about the same thing (e.g. the owner), and watchers who can no longer see the
   * repository. Never throws: a notification problem must not fail the action that caused it.
   */
  async notify(req: Request, repo: RepositoryRecord, actorId: Id, notice: WatchedNotice, alreadyNotified: Id[] = []): Promise<void> {
    try {
      const skip = new Set([actorId.toString(), ...alreadyNotified.map(String)]);
      const watcherIds = (await Watch.find({ repository: repo._id, subscription: 'watching' }).select('user').lean())
        .map((w) => w.user.toString())
        .filter((id) => !skip.has(id));
      if (!watcherIds.length) return;

      const users = await User.find({ _id: { $in: watcherIds }, isBanned: { $ne: true } }).select('_id role').lean();
      for (const user of users) {
        if ((await resolveRepoRole(repo, user as never)) === 'none') continue;
        const notification = await Notification.create({
          recipient: user._id,
          sender: actorId,
          repository: repo._id,
          ...notice,
        });
        pushNotification(req, user._id.toString(), notification);
      }
    } catch (err) {
      logger.warn('Could not notify watchers', err);
    }
  },
};
