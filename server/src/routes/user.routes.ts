import { Router } from 'express';
import { UserController } from '@controllers/user.controller';
import { authenticate, optionalAuth } from '@middlewares/auth.middleware';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

const storage = multer.diskStorage({
  destination: 'uploads/avatars',
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only images allowed'));
  },
});

const router = Router();

// Public
router.get('/trending', UserController.getTrendingDevelopers);
router.get('/search', UserController.searchUsers);
router.get('/:username', optionalAuth, UserController.getProfile);
router.get('/:username/followers', optionalAuth, UserController.getFollowers);
router.get('/:username/following', optionalAuth, UserController.getFollowing);
router.get('/:username/starred', optionalAuth, UserController.getStarredRepos);
router.get('/:username/contributions', UserController.getContributions);

// Protected
router.use(authenticate);
router.put('/me/profile', UserController.updateProfile);
router.post('/me/avatar', upload.single('avatar'), UserController.uploadAvatar);
router.post('/me/pin', UserController.pinRepository);
router.delete('/me/pin/:repoId', UserController.unpinRepository);
router.get('/me/dashboard', UserController.getDashboardActivity);
router.post('/:username/follow', UserController.follow);

export default router;
