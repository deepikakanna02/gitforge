import { Router } from 'express';
import { z } from 'zod';
import { UserController } from '@controllers/user.controller';
import { OrganizationController } from '@controllers/organization.controller';
import { authenticate, optionalAuth, blockDemo } from '@middlewares/auth.middleware';
import { validate } from '@middlewares/validate.middleware';
import { avatarUpload } from '@services/upload.service';
import { pinSchema } from '@validators/repository.validator';

const updateProfileSchema = z.object({
  body: z
    .object({
      displayName: z.string().trim().max(100),
      bio: z.string().trim().max(256),
      website: z.union([z.literal(''), z.string().trim().url('Website must be a valid URL').max(255)]),
      company: z.string().trim().max(100),
      location: z.string().trim().max(100),
      twitterUsername: z.union([z.literal(''), z.string().trim().regex(/^@?[A-Za-z0-9_]{1,15}$/, 'Invalid X/Twitter handle')]),
      emailVisibility: z.enum(['public', 'private']),
    })
    .partial()
    .strict(),
});

const router = Router();

// Public
router.get('/trending', UserController.getTrendingDevelopers);
router.get('/search', UserController.searchUsers);
router.get('/:username', optionalAuth, UserController.getProfile);
router.get('/:username/followers', optionalAuth, UserController.getFollowers);
router.get('/:username/following', optionalAuth, UserController.getFollowing);
router.get('/:username/starred', optionalAuth, UserController.getStarredRepos);
router.get('/:username/contributions', optionalAuth, UserController.getContributions);
router.get('/:username/activity', optionalAuth, UserController.getActivity);
router.get('/:username/organizations', OrganizationController.forUser);

// Protected
router.use(authenticate);
router.put('/me/profile', blockDemo('edit its profile'), validate(updateProfileSchema), UserController.updateProfile);
router.post('/me/avatar', blockDemo('change its picture'), avatarUpload, UserController.uploadAvatar);
router.post('/me/pin', validate(pinSchema), UserController.pinRepository);
router.delete('/me/pin/:repoId', UserController.unpinRepository);
router.get('/me/dashboard', UserController.getDashboardActivity);
router.get('/me/feed', UserController.getFeed);
router.post('/:username/follow', UserController.follow);

export default router;
