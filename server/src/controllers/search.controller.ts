import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { Issue } from '@models/Issue.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';
import { searchTerm } from '@validators/common.validator';
import { workingRepoFilter } from '@services/activity.service';

/** Public fields only: search results must never expose emails or account internals. */
const PUBLIC_USER_FIELDS = 'username displayName avatar bio location company';

const num = (v: unknown, fallback: number, max: number) => {
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(1, n)) : fallback;
};

/** Private repositories the viewer can see (owner, collaborator, or through an organization). */
async function accessiblePrivateRepoIds(userId?: string): Promise<mongoose.Types.ObjectId[]> {
  if (!userId) return [];
  const repos = await Repository.find({ isPrivate: true, ...(await workingRepoFilter(userId)) })
    .select('_id')
    .lean();
  return repos.map((r) => r._id);
}

export const SearchController = {
  globalSearch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const raw = String(req.query.q ?? '').trim();
    const type = String(req.query.type ?? 'repositories');
    const page = num(req.query.page, 1, 10000);
    const limit = num(req.query.limit, 20, 50);
    const language = req.query.language ? String(req.query.language).slice(0, 50) : undefined;
    const sort = String(req.query.sort ?? '');

    if (raw.length < 2) {
      res.json(ApiResponse.ok('Search results', { results: [], type }).toJSON());
      return;
    }

    const q = searchTerm(raw);
    const skip = (page - 1) * limit;
    let results: unknown[] = [];
    let total = 0;

    if (type === 'repositories' || type === 'all') {
      const repoFilter: Record<string, unknown> = {
        isPrivate: false,
        $or: [
          { name: { $regex: q, $options: 'i' } },
          { description: { $regex: q, $options: 'i' } },
          { topics: { $regex: q, $options: 'i' } },
        ],
      };
      if (language) repoFilter.language = language;
      const sortMap: Record<string, Record<string, 1 | -1>> = {
        stars: { starsCount: -1 },
        forks: { forksCount: -1 },
        updated: { pushedAt: -1 },
        best: { starsCount: -1 },
      };
      const [repos, repoTotal] = await Promise.all([
        Repository.find(repoFilter)
          .populate('owner', 'username displayName avatar')
          .sort(sortMap[sort] || sortMap.stars)
          .skip(skip)
          .limit(limit)
          .exec(),
        Repository.countDocuments(repoFilter),
      ]);
      if (type === 'repositories') {
        results = repos;
        total = repoTotal;
      } else {
        results.push(...repos.map((r) => ({ ...r.toObject(), _type: 'repository' })));
        total += repoTotal;
      }
    }

    if (type === 'users' || type === 'all') {
      const userFilter = {
        isActive: true,
        isBanned: false,
        $or: [{ username: { $regex: q, $options: 'i' } }, { displayName: { $regex: q, $options: 'i' } }],
      };
      const [users, userTotal] = await Promise.all([
        User.find(userFilter).select(PUBLIC_USER_FIELDS).skip(skip).limit(limit).lean(),
        User.countDocuments(userFilter),
      ]);
      if (type === 'users') {
        results = users;
        total = userTotal;
      } else {
        results.push(...users.map((u) => ({ ...u, _type: 'user' })));
        total += userTotal;
      }
    }

    if (type === 'issues' || type === 'all') {
      // Visibility is applied inside the query, so counts and pages never include private issues.
      const privateIds = await accessiblePrivateRepoIds(req.user?._id.toString());
      const [facet] = await Issue.aggregate([
        { $match: { $or: [{ title: { $regex: q, $options: 'i' } }, { body: { $regex: q, $options: 'i' } }] } },
        { $lookup: { from: 'repositories', localField: 'repository', foreignField: '_id', as: 'repo' } },
        { $unwind: '$repo' },
        { $match: { $or: [{ 'repo.isPrivate': false }, { 'repo._id': { $in: privateIds } }] } },
        { $sort: { createdAt: -1 } },
        {
          $facet: {
            items: [{ $skip: skip }, { $limit: limit }, { $project: { _id: 1 } }],
            count: [{ $count: 'n' }],
          },
        },
      ]);
      const ids = (facet?.items ?? []).map((i: { _id: mongoose.Types.ObjectId }) => i._id);
      const issueTotal = facet?.count?.[0]?.n ?? 0;
      const issues = await Issue.find({ _id: { $in: ids } })
        .populate('author', 'username displayName avatar')
        .populate('repository', 'name fullName isPrivate')
        .sort({ createdAt: -1 })
        .exec();
      if (type === 'issues') {
        results = issues;
        total = issueTotal;
      } else {
        results.push(...issues.map((i) => ({ ...i.toObject(), _type: 'issue' })));
        total += issueTotal;
      }
    }

    res.json(ApiResponse.ok('Search results', { results, type }, buildPaginationMeta(total, page, limit)).toJSON());
  }),

  autocomplete: asyncHandler(async (req: Request, res: Response) => {
    const q = searchTerm(req.query.q, 50);
    if (!q) {
      res.json(ApiResponse.ok('Suggestions', { suggestions: [] }).toJSON());
      return;
    }

    const [repos, users] = await Promise.all([
      Repository.find({ isPrivate: false, name: { $regex: `^${q}`, $options: 'i' } })
        .select('name fullName description starsCount language owner')
        .populate('owner', 'username avatar')
        .limit(5)
        .exec(),
      User.find({
        isActive: true,
        isBanned: false,
        $or: [{ username: { $regex: `^${q}`, $options: 'i' } }, { displayName: { $regex: `^${q}`, $options: 'i' } }],
      })
        .select('username displayName avatar bio')
        .limit(5)
        .lean(),
    ]);

    res.json(
      ApiResponse.ok('Suggestions', {
        suggestions: [
          ...repos.map((r) => ({ type: 'repository', ...r.toObject() })),
          ...users.map((u) => ({ type: 'user', ...u })),
        ],
      }).toJSON()
    );
  }),
};
