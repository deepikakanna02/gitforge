import { Router } from 'express';
import { AdminController } from '@controllers/admin.controller';
import { authenticate, authorize } from '@middlewares/auth.middleware';

const router = Router();
router.use(authenticate, authorize('admin'));

router.get('/dashboard', AdminController.getDashboard);
router.get('/analytics', AdminController.getAnalytics);
router.get('/users', AdminController.listUsers);
router.patch('/users/:id/ban', AdminController.banUser);
router.patch('/users/:id/unban', AdminController.unbanUser);
router.patch('/users/:id/role', AdminController.updateRole);
router.delete('/users/:id', AdminController.deleteUser);
router.get('/repositories', AdminController.listRepositories);
router.delete('/repositories/:id', AdminController.deleteRepository);

export default router;
