import { Router } from 'express';
import { PullRequestController } from '@controllers/pullrequest.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';
import { repoAccess } from '@middlewares/repoAccess.middleware';
import { validate } from '@middlewares/validate.middleware';
import {
  createPullSchema,
  mergeSchema,
  pullStateSchema,
  reviewSchema,
  pullCommentSchema,
  pullListQuerySchema,
  numberParamSchema,
} from '@validators/issue.validator';

const router = Router({ mergeParams: true });

router.get('/', optionalAuth, repoAccess('read'), validate(pullListQuerySchema), PullRequestController.list);
router.get('/:number', optionalAuth, repoAccess('read'), validate(numberParamSchema), PullRequestController.getOne);
router.get('/:number/files', optionalAuth, repoAccess('read'), validate(numberParamSchema), PullRequestController.files);

router.post('/', authenticate, repoAccess('read'), validate(createPullSchema), PullRequestController.create);
router.post('/:number/merge', authenticate, repoAccess('write'), validate(mergeSchema), PullRequestController.merge);
// Author or triage+ (checked in the controller)
router.post('/:number/state', authenticate, repoAccess('read'), validate(pullStateSchema), PullRequestController.close);
router.post('/:number/reviews', authenticate, repoAccess('read'), validate(reviewSchema), PullRequestController.review);
router.post('/:number/comments', authenticate, repoAccess('read'), validate(pullCommentSchema), PullRequestController.addComment);

export default router;
