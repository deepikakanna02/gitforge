import { Router } from 'express';
import { AuthController } from '@controllers/auth.controller';
import { authenticate, blockDemo } from '@middlewares/auth.middleware';
import { validate } from '@middlewares/validate.middleware';
import { authRateLimit, emailRateLimit } from '@middlewares/rateLimit.middleware';
import {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  verifyEmailSchema,
} from '@validators/auth.validator';

const router = Router();

// Public routes
router.post('/register', authRateLimit, validate(registerSchema), AuthController.register);
router.post('/login', authRateLimit, validate(loginSchema), AuthController.login);
router.post('/demo', authRateLimit, AuthController.demoLogin);
router.post('/refresh', AuthController.refreshToken);
router.get('/verify-email', validate(verifyEmailSchema), AuthController.verifyEmail);
router.post('/forgot-password', emailRateLimit, validate(forgotPasswordSchema), AuthController.forgotPassword);
router.post('/reset-password', authRateLimit, validate(resetPasswordSchema), AuthController.resetPassword);

// Protected routes
router.use(authenticate);
router.post('/logout', AuthController.logout);
router.post('/resend-verification', emailRateLimit, AuthController.resendVerification);
router.post('/change-password', blockDemo('change its password'), validate(changePasswordSchema), AuthController.changePassword);
router.get('/me', AuthController.getMe);

export default router;
