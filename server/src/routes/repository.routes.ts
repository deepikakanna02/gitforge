import { Router } from 'express';
import { RepositoryController } from '@controllers/repository.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';
import issueRoutes from '@routes/issue.routes';
import pullRequestRoutes from '@routes/pullrequest.routes';

const router = Router();

// ─── Public routes (no auth or optional auth) ────────────────────────────────

router.get('/trending', RepositoryController.getTrending);
router.get('/search', RepositoryController.search);

// IMPORTANT: /user/:username must come BEFORE /:owner/:repo to avoid shadowing
router.get('/user/:username', optionalAuth, RepositoryController.getUserRepositories);

router.get('/:owner/:repo', optionalAuth, RepositoryController.getByFullName);
router.get('/:owner/:repo/files', optionalAuth, RepositoryController.getFiles);
router.get('/:owner/:repo/file', optionalAuth, RepositoryController.getFile);
router.get('/:owner/:repo/commits', optionalAuth, RepositoryController.getCommits);

// ─── Issue and PR sub-routes (mounted under /:owner/:repo) ───────────────────
// These are mounted with mergeParams so they can access :owner and :repo
router.use('/:owner/:repo/issues', issueRoutes);
router.use('/:owner/:repo/pulls', pullRequestRoutes);

// ─── Protected routes ────────────────────────────────────────────────────────

router.use(authenticate);
router.post('/', RepositoryController.create);
router.post('/:owner/:repo/star', RepositoryController.star);
router.post('/:owner/:repo/fork', RepositoryController.fork);
router.post('/:owner/:repo/files', RepositoryController.createOrUpdateFile);
router.delete('/:owner/:repo/files', RepositoryController.deleteFile);
router.post('/:owner/:repo/branches', RepositoryController.createBranch);
router.delete('/:owner/:repo/branches/:branch', RepositoryController.deleteBranch);
router.patch('/:owner/:repo/settings', RepositoryController.updateSettings);
router.delete('/:owner/:repo', RepositoryController.delete);

export default router;
