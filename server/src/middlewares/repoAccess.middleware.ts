import { Response, NextFunction } from 'express';
import { asyncHandler } from '@utils/asyncHandler';
import { AuthRequest } from '@middlewares/auth.middleware';
import { loadRepoWithRole, RepoRole } from '@services/permission.service';

/**
 * Resolve :owner/:repo, check that the caller has at least `minimum` access,
 * and attach `req.repo` and `req.repoRole` for the handler.
 */
export const repoAccess = (minimum: RepoRole = 'read') =>
  asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
    const { owner, repo } = req.params;
    const result = await loadRepoWithRole(`${owner}/${repo}`, req.user, minimum);
    req.repo = result.repo;
    req.repoRole = result.role;
    next();
  });
