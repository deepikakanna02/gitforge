import type { Request } from 'express';
import type { Server } from 'socket.io';
import { logger } from '@config/logger';
import { emitNotification } from '@socket/notification.socket';

/**
 * Real-time event names. Existing events (`notification:new`, `notification:unread_count`)
 * are unchanged; repository events are delivered to the `repo:<id>` room, which only
 * sockets with read access may join.
 */
export const RepoEvents = {
  IssueCreated: 'issue:created',
  IssueUpdated: 'issue:updated',
  IssueComment: 'issue:comment',
  PullCreated: 'pr:created',
  PullUpdated: 'pr:updated',
  PullMerged: 'pr:merged',
  PullReview: 'pr:review',
  PullComment: 'pr:comment',
  RepoPush: 'repo:push',
} as const;

export type RepoEventName = (typeof RepoEvents)[keyof typeof RepoEvents];

const getIo = (req: Request): Server | undefined => req.app.get('io') as Server | undefined;

export function emitRepoEvent(req: Request, repoId: string, event: RepoEventName, payload: Record<string, unknown>): void {
  const io = getIo(req);
  if (!io) return;
  try {
    io.to(`repo:${repoId}`).emit(event, { repositoryId: repoId, ...payload });
  } catch (err) {
    logger.warn(`Failed to emit ${event}`, err);
  }
}

export function pushNotification(req: Request, userId: string, notification: unknown): void {
  const io = getIo(req);
  if (io) emitNotification(io, userId, notification);
}
