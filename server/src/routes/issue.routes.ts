import { Router } from 'express';
import { IssueController } from '@controllers/issue.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';
import { repoAccess } from '@middlewares/repoAccess.middleware';
import { validate } from '@middlewares/validate.middleware';
import {
  createIssueSchema,
  updateIssueSchema,
  issueStateSchema,
  commentSchema,
  createLabelSchema,
  createMilestoneSchema,
  issueListQuerySchema,
  numberParamSchema,
  updateLabelSchema,
  labelParamSchema,
  updateMilestoneSchema,
  milestoneParamSchema,
  milestoneListQuerySchema,
} from '@validators/issue.validator';

const router = Router({ mergeParams: true });

// Reads: public repositories are visible to anonymous users.
router.get('/labels', optionalAuth, repoAccess('read'), IssueController.listLabels);
router.get('/milestones', optionalAuth, repoAccess('read'), validate(milestoneListQuerySchema), IssueController.listMilestones);
router.get('/', optionalAuth, repoAccess('read'), validate(issueListQuerySchema), IssueController.list);
router.get('/:number', optionalAuth, repoAccess('read'), validate(numberParamSchema), IssueController.getOne);

// Repository maintainers manage labels and milestones.
router.post('/labels', authenticate, repoAccess('write'), validate(createLabelSchema), IssueController.createLabel);
router.post('/milestones', authenticate, repoAccess('write'), validate(createMilestoneSchema), IssueController.createMilestone);
router.patch('/labels/:labelId', authenticate, repoAccess('write'), validate(updateLabelSchema), IssueController.updateLabel);
router.delete('/labels/:labelId', authenticate, repoAccess('write'), validate(labelParamSchema), IssueController.deleteLabel);
router.patch('/milestones/:milestoneNumber', authenticate, repoAccess('write'), validate(updateMilestoneSchema), IssueController.updateMilestone);
router.delete('/milestones/:milestoneNumber', authenticate, repoAccess('write'), validate(milestoneParamSchema), IssueController.deleteMilestone);

// Anyone who can read the repository may open issues and comment.
// Editing and closing is allowed for the issue author or triage+ (checked in the controller).
router.post('/', authenticate, repoAccess('read'), validate(createIssueSchema), IssueController.create);
router.patch('/:number', authenticate, repoAccess('read'), validate(updateIssueSchema), IssueController.update);
router.post('/:number/state', authenticate, repoAccess('read'), validate(issueStateSchema), IssueController.closeOrReopen);
router.post('/:number/comments', authenticate, repoAccess('read'), validate(commentSchema), IssueController.addComment);

export default router;
