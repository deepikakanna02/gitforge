import { Router } from 'express';
import { IssueController } from '@controllers/issue.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';

const router = Router({ mergeParams: true });

// Labels
router.get('/labels', IssueController.listLabels);
router.use(authenticate);
router.post('/labels', IssueController.createLabel);

// Milestones
router.get('/milestones', IssueController.listMilestones);
router.post('/milestones', IssueController.createMilestone);

// Issues
router.get('/', optionalAuth, IssueController.list);
router.get('/:number', optionalAuth, IssueController.getOne);
router.post('/', authenticate, IssueController.create);
router.patch('/:number', authenticate, IssueController.update);
router.post('/:number/state', authenticate, IssueController.closeOrReopen);
router.post('/:number/comments', authenticate, IssueController.addComment);

export default router;
