import { Router } from 'express';
import { RepositoryController } from '@controllers/repository.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';

const router = Router();

// Public routes (with optional auth for private repo check)
router.get('/trending', RepositoryController.getTrending);
router.get('/search', RepositoryController.search);
router.get('/:owner/:repo', optionalAuth, RepositoryController.getByFullName);
router.get('/:owner/:repo/files', optionalAuth, RepositoryController.getFiles);
router.get('/:owner/:repo/file', optionalAuth, RepositoryController.getFile);
router.get('/:owner/:repo/commits', optionalAuth, RepositoryController.getCommits);
router.get('/user/:username', optionalAuth, RepositoryController.getUserRepositories);

// Protected routes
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
