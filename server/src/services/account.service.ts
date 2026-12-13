import mongoose from 'mongoose';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { Notification } from '@models/Notification.model';
import { Star } from '@models/Social.model';
import { RepositoryService } from '@services/repository.service';
import { OrganizationService } from '@services/organization.service';
import { removeAvatar } from '@services/upload.service';

/**
 * Delete an account and what hangs off it: its own repositories (with their issues, pull
 * requests and files), its stars, notifications, follows, collaborator entries and
 * organization memberships. Used by admins and by scripts/seed-demo.ts --reset.
 * Returns false if there was no such account.
 */
export async function deleteAccount(userId: string | mongoose.Types.ObjectId): Promise<boolean> {
  const user = await User.findById(userId);
  if (!user) return false;

  const repos = await Repository.find({ owner: user._id, ownerType: { $ne: 'Organization' } }).select('_id').lean();
  for (const repo of repos) await RepositoryService.delete(repo._id.toString());

  const starred = await Star.find({ user: user._id }).select('repository').lean();
  for (const s of starred) await Repository.updateOne({ _id: s.repository }, { $inc: { starsCount: -1 } });
  await Promise.all([
    Star.deleteMany({ user: user._id }),
    Notification.deleteMany({ $or: [{ recipient: user._id }, { sender: user._id }] }),
    User.updateMany({}, { $pull: { followers: user._id, following: user._id } }),
    Repository.updateMany({ 'collaborators.user': user._id }, { $pull: { collaborators: { user: user._id } } }),
    OrganizationService.removeUserEverywhere(user._id),
  ]);
  await removeAvatar(user.avatar);
  await User.deleteOne({ _id: user._id });
  return true;
}
