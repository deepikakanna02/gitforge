import { Response } from 'express';
import { Notification } from '@models/Notification.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';

export const NotificationController = {
  list: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { page = '1', limit = '20', unread } = req.query as { page?: string; limit?: string; unread?: string };
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const filter: { recipient: unknown; isRead?: boolean } = { recipient: req.user!._id };
    if (unread === 'true') filter.isRead = false;

    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter)
        .populate('sender', 'username displayName avatar')
        .populate('repository', 'name fullName')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(parseInt(limit))
        .exec(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ recipient: req.user!._id, isRead: false }),
    ]);

    res.json(
      ApiResponse.ok(
        'Notifications retrieved',
        { notifications, unreadCount },
        buildPaginationMeta(total, parseInt(page), parseInt(limit))
      ).toJSON()
    );
  }),

  markRead: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    await Notification.findOneAndUpdate(
      { _id: id, recipient: req.user!._id },
      { isRead: true }
    );
    res.json(ApiResponse.ok('Notification marked as read', null).toJSON());
  }),

  markAllRead: asyncHandler(async (req: AuthRequest, res: Response) => {
    await Notification.updateMany({ recipient: req.user!._id, isRead: false }, { isRead: true });
    res.json(ApiResponse.ok('All notifications marked as read', null).toJSON());
  }),

  delete: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = req.params;
    await Notification.findOneAndDelete({ _id: id, recipient: req.user!._id });
    res.json(ApiResponse.ok('Notification deleted', null).toJSON());
  }),

  getUnreadCount: asyncHandler(async (req: AuthRequest, res: Response) => {
    const count = await Notification.countDocuments({ recipient: req.user!._id, isRead: false });
    res.json(ApiResponse.ok('Unread count', { count }).toJSON());
  }),
};
