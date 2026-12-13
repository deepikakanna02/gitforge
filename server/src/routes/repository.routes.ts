import { Router } from 'express';
import { RepositoryController } from '@controllers/repository.controller';
import { authenticate, optionalAuth, blockDemo } from '@middlewares/auth.middleware';
import { repoAccess } from '@middlewares/repoAccess.middleware';
import { validate } from '@middlewares/validate.middleware';
import {
  createRepoSchema,
  transferSchema,
  updateSettingsSchema,
  fileQuerySchema,
  writeFileSchema,
  deleteFileSchema,
  createBranchSchema,
  branchParamSchema,
  commitsQuerySchema,
  commitParamSchema,
  compareQuerySchema,
  collaboratorSchema,
  createTagSchema,
  tagParamSchema,
  releaseListQuerySchema,
  createReleaseSchema,
  updateReleaseSchema,
  archiveQuerySchema,
  createWebhookSchema,
  updateWebhookSchema,
  webhookParamSchema,
  redeliverSchema,
} from '@validators/repository.validator';
import { WebhookController } from '@controllers/webhook.controller';
import { ReleaseController } from '@controllers/release.controller';
import issueRoutes from '@routes/issue.routes';
import pullRequestRoutes from '@routes/pullrequest.routes';

const router = Router();

// ─── Discovery (no repository context) ───────────────────────────────────────

router.get('/trending', RepositoryController.getTrending);
router.get('/search', RepositoryController.search);
// /user/:username must come before /:owner/:repo to avoid shadowing
router.get('/user/:username', optionalAuth, RepositoryController.getUserRepositories);
router.post('/', authenticate, validate(createRepoSchema), RepositoryController.create);

// ─── Read access ─────────────────────────────────────────────────────────────
// Private repositories answer 404 to anyone without access.

const read = [optionalAuth, repoAccess('read')];

router.get('/:owner/:repo', ...read, RepositoryController.getByFullName);
router.get('/:owner/:repo/files', ...read, validate(fileQuerySchema), RepositoryController.getFiles);
router.get('/:owner/:repo/file', ...read, validate(fileQuerySchema), RepositoryController.getFile);
router.get('/:owner/:repo/commits', ...read, validate(commitsQuerySchema), RepositoryController.getCommits);
router.get('/:owner/:repo/commits/:sha', ...read, validate(commitParamSchema), RepositoryController.getCommit);
router.get('/:owner/:repo/compare', ...read, validate(compareQuerySchema), RepositoryController.compare);
router.get('/:owner/:repo/collaborators', ...read, RepositoryController.listCollaborators);
router.get('/:owner/:repo/branches', ...read, RepositoryController.listBranches);
router.get('/:owner/:repo/activity', ...read, RepositoryController.activity);
router.get('/:owner/:repo/tags', ...read, ReleaseController.listTags);
router.get('/:owner/:repo/releases', ...read, validate(releaseListQuerySchema), ReleaseController.list);
router.get('/:owner/:repo/releases/:tag', ...read, validate(tagParamSchema), ReleaseController.get);
router.get('/:owner/:repo/archive', ...read, validate(archiveQuerySchema), ReleaseController.archive);

// Issues and pull requests enforce their own per-route access (mergeParams).
router.use('/:owner/:repo/issues', issueRoutes);
router.use('/:owner/:repo/pulls', pullRequestRoutes);

// ─── Signed-in actions ───────────────────────────────────────────────────────

router.post('/:owner/:repo/star', authenticate, repoAccess('read'), RepositoryController.star);
router.post('/:owner/:repo/watch', authenticate, repoAccess('read'), RepositoryController.watch);
router.post('/:owner/:repo/fork', authenticate, repoAccess('read'), RepositoryController.fork);

// Write access: code and branches
router.post('/:owner/:repo/files', authenticate, repoAccess('write'), validate(writeFileSchema), RepositoryController.createOrUpdateFile);
router.delete('/:owner/:repo/files', authenticate, repoAccess('write'), validate(deleteFileSchema), RepositoryController.deleteFile);
router.post('/:owner/:repo/branches', authenticate, repoAccess('write'), validate(createBranchSchema), RepositoryController.createBranch);
router.delete('/:owner/:repo/branches/:branch', authenticate, repoAccess('write'), validate(branchParamSchema), RepositoryController.deleteBranch);

// Write access: tags and releases
router.post('/:owner/:repo/tags', authenticate, repoAccess('write'), validate(createTagSchema), ReleaseController.createTag);
router.delete('/:owner/:repo/tags/:tag', authenticate, repoAccess('write'), validate(tagParamSchema), ReleaseController.deleteTag);
router.post('/:owner/:repo/releases', authenticate, repoAccess('write'), validate(createReleaseSchema), ReleaseController.create);
router.patch('/:owner/:repo/releases/:tag', authenticate, repoAccess('write'), validate(updateReleaseSchema), ReleaseController.update);
router.delete('/:owner/:repo/releases/:tag', authenticate, repoAccess('write'), validate(tagParamSchema), ReleaseController.remove);

// Admin access: settings and collaborators
router.patch('/:owner/:repo/settings', authenticate, blockDemo('change repository settings'), repoAccess('admin'), validate(updateSettingsSchema), RepositoryController.updateSettings);
router.put('/:owner/:repo/collaborators', authenticate, blockDemo('add collaborators'), repoAccess('admin'), validate(collaboratorSchema), RepositoryController.addCollaborator);
router.delete('/:owner/:repo/collaborators/:username', authenticate, blockDemo('remove collaborators'), repoAccess('admin'), RepositoryController.removeCollaborator);
const admin = [authenticate, repoAccess('admin')];
router.get('/:owner/:repo/hooks', ...admin, WebhookController.list);
router.post('/:owner/:repo/hooks', ...admin, validate(createWebhookSchema), WebhookController.create);
router.patch('/:owner/:repo/hooks/:hookId', ...admin, validate(updateWebhookSchema), WebhookController.update);
router.delete('/:owner/:repo/hooks/:hookId', ...admin, validate(webhookParamSchema), WebhookController.remove);
router.get('/:owner/:repo/hooks/:hookId/deliveries', ...admin, validate(webhookParamSchema), WebhookController.deliveries);
router.post('/:owner/:repo/hooks/:hookId/pings', ...admin, validate(webhookParamSchema), WebhookController.ping);
router.post('/:owner/:repo/hooks/:hookId/deliveries/:deliveryId/attempts', ...admin, validate(redeliverSchema), WebhookController.redeliver);

// Owner only
router.post('/:owner/:repo/transfer', authenticate, blockDemo('transfer repositories'), repoAccess('owner'), validate(transferSchema), RepositoryController.transfer);
router.delete('/:owner/:repo', authenticate, blockDemo('delete repositories'), repoAccess('owner'), RepositoryController.delete);

export default router;
