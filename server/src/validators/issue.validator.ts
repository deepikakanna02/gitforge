import { z } from 'zod';
import { objectId, markdownBody, branchName } from './common.validator';

const title = z.string().trim().min(1, 'Title is required').max(256, 'Title must be 256 characters or fewer');
const numberParam = z.object({ number: z.coerce.number().int().min(1) }).passthrough();

export const createIssueSchema = z.object({
  body: z.object({
    title,
    body: markdownBody.optional(),
    labels: z.array(objectId).max(20).optional(),
    assignees: z.array(objectId).max(10).optional(),
    milestone: objectId.nullable().optional(),
  }),
});

export const updateIssueSchema = z.object({
  params: numberParam,
  body: z
    .object({
      title,
      body: markdownBody,
      labels: z.array(objectId).max(20),
      assignees: z.array(objectId).max(10),
      milestone: objectId.nullable(),
    })
    .partial(),
});

export const issueStateSchema = z.object({
  params: numberParam,
  body: z
    .object({
      state: z.enum(['open', 'closed']).optional(),
      reason: z.enum(['completed', 'not_planned']).optional(),
    })
    .default({}),
});

export const commentSchema = z.object({
  params: numberParam,
  body: z.object({
    body: z.string().trim().min(1, 'Comment cannot be empty').max(65536),
  }),
});

export const numberParamSchema = z.object({ params: numberParam });

export const createLabelSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, 'Label name is required').max(50),
    color: z
      .string()
      .trim()
      .regex(/^#?[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex value')
      .transform((c) => c.replace('#', '').toLowerCase()),
    description: z.string().trim().max(100).optional(),
  }),
});

export const createMilestoneSchema = z.object({
  body: z.object({
    title: z.string().trim().min(1, 'Milestone title is required').max(256),
    description: z.string().max(2000).optional(),
    dueDate: z.coerce.date().optional(),
  }),
});

const labelColor = z
  .string()
  .trim()
  .regex(/^#?[0-9a-fA-F]{6}$/, 'Color must be a 6-digit hex value')
  .transform((c) => c.replace('#', '').toLowerCase());

export const updateLabelSchema = z.object({
  params: z.object({ labelId: objectId }).passthrough(),
  body: z
    .object({
      name: z.string().trim().min(1, 'Label name is required').max(50),
      color: labelColor,
      description: z.string().trim().max(100),
    })
    .partial(),
});

export const labelParamSchema = z.object({ params: z.object({ labelId: objectId }).passthrough() });

const milestoneParam = z.object({ milestoneNumber: z.coerce.number().int().min(1) }).passthrough();

export const updateMilestoneSchema = z.object({
  params: milestoneParam,
  body: z
    .object({
      title: z.string().trim().min(1, 'Milestone title is required').max(256),
      description: z.string().max(2000),
      dueDate: z.coerce.date().nullable(),
      state: z.enum(['open', 'closed']),
    })
    .partial(),
});

export const milestoneParamSchema = z.object({ params: milestoneParam });

export const milestoneListQuerySchema = z.object({
  query: z.object({ state: z.enum(['open', 'closed', 'all']).optional() }).passthrough(),
});

export const issueListQuerySchema = z.object({
  query: z
    .object({
      state: z.enum(['open', 'closed', 'all']).optional(),
      label: z.string().max(50).optional(),
      assignee: z.string().max(39).optional(),
      milestone: objectId.optional(),
      sort: z.enum(['created', 'updated', 'comments']).optional(),
      q: z.string().max(100).optional(),
      page: z.coerce.number().int().min(1).max(10000).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    })
    .passthrough(),
});

// ─── Pull requests ───────────────────────────────────────────────────────────

export const createPullSchema = z.object({
  body: z.object({
    title,
    body: markdownBody.optional(),
    head: branchName,
    base: branchName.optional(),
    isDraft: z.boolean().optional(),
    assignees: z.array(objectId).max(10).optional(),
    labels: z.array(objectId).max(20).optional(),
  }),
});

export const mergeSchema = z.object({
  params: numberParam,
  body: z.object({ mergeMethod: z.enum(['merge', 'squash', 'rebase']).optional() }).default({}),
});

export const pullStateSchema = z.object({
  params: numberParam,
  body: z.object({ state: z.enum(['open', 'closed']).optional() }).default({}),
});

export const reviewSchema = z.object({
  params: numberParam,
  body: z.object({
    state: z.enum(['approved', 'changes_requested', 'commented']),
    body: markdownBody.optional(),
  }),
});

export const pullCommentSchema = z.object({
  params: numberParam,
  body: z
    .object({
      body: z.string().trim().min(1, 'Comment cannot be empty').max(65536),
      path: z.string().max(255).optional(),
      line: z.number().int().min(1).optional(),
      side: z.enum(['LEFT', 'RIGHT']).optional(),
      // Still accepted for older clients, but the server now works out the context itself.
      diffHunk: z.string().max(10000).optional(),
      replyTo: objectId.optional(),
    })
    .refine((b) => (b.path === undefined) === (b.line === undefined), {
      message: 'A line comment needs both a file path and a line number',
      path: ['line'],
    }),
});

export const pullListQuerySchema = z.object({
  query: z
    .object({
      state: z.enum(['open', 'closed', 'merged', 'all']).optional(),
      page: z.coerce.number().int().min(1).max(10000).optional(),
      limit: z.coerce.number().int().min(1).max(100).optional(),
    })
    .passthrough(),
});
