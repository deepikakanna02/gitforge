import { Request, Response } from 'express';
import { User } from '@models/User.model';
import { Repository } from '@models/Repository.model';
import { Issue } from '@models/Issue.model';
import { PullRequest } from '@models/PullRequest.model';
import { asyncHandler } from '@utils/asyncHandler';
import { ApiResponse, buildPaginationMeta } from '@utils/ApiResponse';
import { AuthRequest } from '@middlewares/auth.middleware';

export const SearchController = {
  globalSearch: asyncHandler(async (req: AuthRequest, res: Response) => {
    const { q = '', type = 'repositories', page = '1', limit = '20', language, sort, order } = req.query as any;

    if (!q || q.length < 2) {
      res.json(ApiResponse.ok('Search results', { results: [] }).toJSON());
      return;
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    let results: any[] = [];
    let total = 0;

    if (type === 'repositories' || type === 'all') {
      const repoFilter: any = {
        isPrivate: false,
        $or: [
          { name: { $regex: q, $options: 'i' } },
          { description: { $regex: q, $options: 'i' } },
          { topics: { $in: [new RegExp(q, 'i')] } },
        ],
      };
      if (language) repoFilter.language = language;

      const sortMap: any = {
        stars: { starsCount: -1 },
        forks: { forksCount: -1 },
        updated: { pushedAt: -1 },
        best: { starsCount: -1 },
      };

      const [repos, repoTotal] = await Promise.all([
        Repository.find(repoFilter)
          .populate('owner', 'username displayName avatar')
          .sort(sortMap[sort] || { starsCount: -1 })
          .skip(skip)
          .limit(parseInt(limit))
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
        $or: [
          { username: { $regex: q, $options: 'i' } },
          { displayName: { $regex: q, $options: 'i' } },
        ],
      };
      const [users, userTotal] = await Promise.all([
        User.find(userFilter).skip(skip).limit(parseInt(limit)).exec(),
        User.countDocuments(userFilter),
      ]);
      if (type === 'users') {
        results = users;
        total = userTotal;
      } else {
        results.push(...users.map((u) => ({ ...u.toObject(), _type: 'user' })));
        total += userTotal;
      }
    }

    if (type === 'issues' || type === 'all') {
      const issueFilter = {
        $or: [
          { title: { $regex: q, $options: 'i' } },
          { body: { $regex: q, $options: 'i' } },
        ],
      };

      const [issues, issueTotal] = await Promise.all([
        Issue.find(issueFilter)
          .populate('author', 'username displayName avatar')
          .populate('repository', 'name fullName isPrivate')
          .skip(skip)
          .limit(parseInt(limit))
          .exec(),
        Issue.countDocuments(issueFilter),
      ]);

      const visibleIssues = issues.filter((i) => !(i.repository as any)?.isPrivate);

      if (type === 'issues') {
        results = visibleIssues;
        total = issueTotal;
      } else {
        results.push(...visibleIssues.map((i) => ({ ...i.toObject(), _type: 'issue' })));
        total += visibleIssues.length;
      }
    }

    res.json(
      ApiResponse.ok('Search results', { results, type }, buildPaginationMeta(total, parseInt(page), parseInt(limit))).toJSON()
    );
  }),

  autocomplete: asyncHandler(async (req: Request, res: Response) => {
    const { q = '' } = req.query as any;
    if (!q || q.length < 1) {
      res.json(ApiResponse.ok('Suggestions', { suggestions: [] }).toJSON());
      return;
    }

    const [repos, users] = await Promise.all([
      Repository.find({
        isPrivate: false,
        name: { $regex: `^${q}`, $options: 'i' },
      })
        .select('name fullName description starsCount language')
        .populate('owner', 'username avatar')
        .limit(5)
        .exec(),
      User.find({
        isActive: true,
        $or: [
          { username: { $regex: `^${q}`, $options: 'i' } },
          { displayName: { $regex: `^${q}`, $options: 'i' } },
        ],
      })
        .select('username displayName avatar bio followers')
        .limit(5)
        .exec(),
    ]);

    res.json(
      ApiResponse.ok('Suggestions', {
        suggestions: [
          ...repos.map((r) => ({ type: 'repository', ...r.toObject() })),
          ...users.map((u) => ({ type: 'user', ...u.toObject() })),
        ],
      }).toJSON()
    );
  }),
};
