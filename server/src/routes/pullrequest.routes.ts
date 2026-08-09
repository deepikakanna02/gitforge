import { Router } from 'express';
import { PullRequestController } from '@controllers/pullrequest.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';

const router = Router({ mergeParams: true });

router.get('/', optionalAuth, PullRequestController.list);
router.get('/:number', optionalAuth, PullRequestController.getOne);

router.use(authenticate);
router.post('/', PullRequestController.create);
router.post('/:number/merge', PullRequestController.merge);
router.post('/:number/state', PullRequestController.close);
router.post('/:number/reviews', PullRequestController.review);
router.post('/:number/comments', PullRequestController.addComment);

export default router;
