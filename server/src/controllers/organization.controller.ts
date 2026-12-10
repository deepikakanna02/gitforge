import { Response } from 'express';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse } from '@utils/ApiResponse';
import { ApiError } from '@utils/ApiError';
import { AuthRequest } from '@middlewares/auth.middleware';
import { User } from '@models/User.model';
import { OrganizationService, orgRoleOf } from '@services/organization.service';

const page = (v: unknown) => {
  const n = parseInt(String(v ?? '1'), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : 1;
};

/** Load :org and require the caller to be one of its owners. */
async function ownedOrg(req: AuthRequest) {
  const org = await OrganizationService.find(req.params.org);
  const role = orgRoleOf(org, req.user?._id);
  if (role !== 'owner') {
    throw role ? ApiError.forbidden('Only organization owners can do that') : ApiError.forbidden('You are not a member of this organization');
  }
  return org;
}

export const OrganizationController = {
  mine: asyncHandler(async (req: AuthRequest, res: Response) => {
    const organizations = await OrganizationService.forUser(req.user!._id);
    res.json(ApiResponse.ok('Organizations', { organizations }).toJSON());
  }),

  forUser: asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await User.findOne({ username: req.params.username.toLowerCase() }).select('_id').lean();
    if (!user) throw ApiError.notFound('User not found');
    const organizations = (await OrganizationService.forUser(user._id)).map(({ canCreateRepos: _c, ...o }) => o);
    res.json(ApiResponse.ok('Organizations', { organizations }).toJSON());
  }),

  create: asyncHandler(async (req: AuthRequest, res: Response) => {
    const organization = await OrganizationService.create(req.user!._id, req.body);
    res.status(201).json(ApiResponse.created('Organization created', { organization }).toJSON());
  }),

  get: asyncHandler(async (req: AuthRequest, res: Response) => {
    const organization = await OrganizationService.get(req.params.org, req.user?._id);
    res.json(ApiResponse.ok('Organization', { organization }).toJSON());
  }),

  update: asyncHandler(async (req: AuthRequest, res: Response) => {
    const organization = await OrganizationService.update(await ownedOrg(req), req.body);
    res.json(ApiResponse.ok('Organization updated', { organization }).toJSON());
  }),

  remove: asyncHandler(async (req: AuthRequest, res: Response) => {
    await OrganizationService.remove(await ownedOrg(req));
    res.json(ApiResponse.ok('Organization deleted', null).toJSON());
  }),

  members: asyncHandler(async (req: AuthRequest, res: Response) => {
    const org = await OrganizationService.find(req.params.org);
    const members = await OrganizationService.members(org);
    res.json(ApiResponse.ok('Members', { members }).toJSON());
  }),

  setMember: asyncHandler(async (req: AuthRequest, res: Response) => {
    const org = await ownedOrg(req);
    const result = await OrganizationService.setMember(org, req.user!._id, req.params.username, req.body.role);
    res.status(result.added ? 201 : 200).json(ApiResponse.ok(result.added ? 'Member added' : 'Role updated', result).toJSON());
  }),

  removeMember: asyncHandler(async (req: AuthRequest, res: Response) => {
    const org = await OrganizationService.find(req.params.org);
    if (!orgRoleOf(org, req.user!._id)) throw ApiError.forbidden('You are not a member of this organization');
    await OrganizationService.removeMember(org, req.user!._id, req.params.username);
    res.json(ApiResponse.ok('Member removed', null).toJSON());
  }),

  repositories: asyncHandler(async (req: AuthRequest, res: Response) => {
    const org = await OrganizationService.find(req.params.org);
    const result = await OrganizationService.repositories(org, req.user?._id, page(req.query.page));
    res.json(ApiResponse.ok('Repositories', result).toJSON());
  }),
};
