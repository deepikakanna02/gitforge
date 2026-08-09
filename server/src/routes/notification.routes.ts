import { Router } from 'express';
import { NotificationController } from '@controllers/notification.controller';
import { authenticate } from '@middlewares/auth.middleware';

const router = Router();
router.use(authenticate);

router.get('/', NotificationController.list);
router.get('/unread-count', NotificationController.getUnreadCount);
router.patch('/read-all', NotificationController.markAllRead);
router.patch('/:id/read', NotificationController.markRead);
router.delete('/:id', NotificationController.delete);

export default router;
