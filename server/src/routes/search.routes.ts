import { Router } from 'express';
import { SearchController } from '@controllers/search.controller';
import { searchRateLimit } from '@middlewares/rateLimit.middleware';

const router = Router();
router.get('/', searchRateLimit, SearchController.globalSearch);
router.get('/autocomplete', searchRateLimit, SearchController.autocomplete);

export default router;
