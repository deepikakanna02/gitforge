import { Router } from 'express';
import { SearchController } from '@controllers/search.controller';
import { searchRateLimit } from '@middlewares/rateLimit.middleware';
import { optionalAuth } from '@middlewares/auth.middleware';

const router = Router();
router.get('/', searchRateLimit, optionalAuth, SearchController.globalSearch);
router.get('/autocomplete', searchRateLimit, SearchController.autocomplete);

export default router;
