import { Router } from 'express';
import { RepositoryController } from '@controllers/repository.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';
import { repoAccess } from '@middlewares/repoAccess.middleware';
import { validate } from '@middlewares/validate.middleware';
import {
  createRepoSchema,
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
} from '@validators/repository.validator';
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

// Issues and pull requests enforce their own per-route access (mergeParams).
router.use('/:owner/:repo/issues', issueRoutes);
router.use('/:owner/:repo/pulls', pullRequestRoutes);

// ─── Signed-in actions ───────────────────────────────────────────────────────

router.post('/:owner/:repo/star', authenticate, repoAccess('read'), RepositoryController.star);
router.post('/:owner/:repo/fork', authenticate, repoAccess('read'), RepositoryController.fork);

// Write access: code and branches
router.post('/:owner/:repo/files', authenticate, repoAccess('write'), validate(writeFileSchema), RepositoryController.createOrUpdateFile);
router.delete('/:owner/:repo/files', authenticate, repoAccess('write'), validate(deleteFileSchema), RepositoryController.deleteFile);
router.post('/:owner/:repo/branches', authenticate, repoAccess('write'), validate(createBranchSchema), RepositoryController.createBranch);
router.delete('/:owner/:repo/branches/:branch', authenticate, repoAccess('write'), validate(branchParamSchema), RepositoryController.deleteBranch);

// Admin access: settings and collaborators
router.patch('/:owner/:repo/settings', authenticate, repoAccess('admin'), validate(updateSettingsSchema), RepositoryController.updateSettings);
router.put('/:owner/:repo/collaborators', authenticate, repoAccess('admin'), validate(collaboratorSchema), RepositoryController.addCollaborator);
router.delete('/:owner/:repo/collaborators/:username', authenticate, repoAccess('admin'), RepositoryController.removeCollaborator);

// Owner only
router.delete('/:owner/:repo', authenticate, repoAccess('owner'), RepositoryController.delete);

export default router;
