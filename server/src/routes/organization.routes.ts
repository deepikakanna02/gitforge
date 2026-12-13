import { Router } from 'express';
import { z } from 'zod';
import { OrganizationController } from '@controllers/organization.controller';
import { authenticate, optionalAuth, blockDemo } from '@middlewares/auth.middleware';
import { validate } from '@middlewares/validate.middleware';

/** Same rules as usernames: organizations and users share one namespace. */
export const accountName = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(39, 'Name must be at most 39 characters')
  .regex(/^[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?$/, 'Use letters, numbers and single hyphens; no hyphen at the start or end');

const optionalUrl = z.union([z.literal(''), z.string().trim().url('Website must be a valid URL').max(255)]);
const orgParam = z.object({ org: z.string().trim().min(1).max(39) });
const memberParam = orgParam.extend({ username: z.string().trim().min(1).max(39) });

const createOrgSchema = z.object({
  body: z
    .object({
      name: accountName,
      displayName: z.string().trim().max(100).optional(),
      description: z.string().trim().max(500).optional(),
    })
    .strict(),
});

const updateOrgSchema = z.object({
  params: orgParam,
  body: z
    .object({
      displayName: z.string().trim().min(1, 'Display name is required').max(100),
      description: z.string().trim().max(500),
      website: optionalUrl,
      location: z.string().trim().max(100),
      email: z.union([z.literal(''), z.string().trim().email('Enter a valid email').max(254)]),
      defaultRepoPermission: z.enum(['none', 'read', 'triage', 'write', 'admin']),
      membersCanCreateRepos: z.boolean(),
    })
    .partial()
    .strict(),
});

const setMemberSchema = z.object({
  params: memberParam,
  body: z.object({ role: z.enum(['owner', 'member']) }).strict(),
});

const router = Router();

router.get('/', authenticate, OrganizationController.mine);
router.post('/', authenticate, blockDemo('create organizations'), validate(createOrgSchema), OrganizationController.create);
router.get('/:org', optionalAuth, validate(z.object({ params: orgParam })), OrganizationController.get);
router.patch('/:org', authenticate, blockDemo('change organization settings'), validate(updateOrgSchema), OrganizationController.update);
router.delete('/:org', authenticate, blockDemo('delete organizations'), validate(z.object({ params: orgParam })), OrganizationController.remove);
router.get('/:org/members', optionalAuth, validate(z.object({ params: orgParam })), OrganizationController.members);
router.put('/:org/members/:username', authenticate, blockDemo('add organization members'), validate(setMemberSchema), OrganizationController.setMember);
router.delete('/:org/members/:username', authenticate, blockDemo('remove organization members'), validate(z.object({ params: memberParam })), OrganizationController.removeMember);
router.get('/:org/repositories', optionalAuth, validate(z.object({ params: orgParam })), OrganizationController.repositories);

export default router;
