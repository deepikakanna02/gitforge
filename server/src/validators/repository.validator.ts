import { z } from 'zod';
import {
  repoName,
  branchName,
  filePath,
  fileContent,
  commitMessage,
  markdownBody,
  objectId,
} from './common.validator';

const topic = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{0,34}$/, 'Topics use lowercase letters, numbers and "-"');
const homepage = z.union([z.literal(''), z.string().trim().url('Homepage must be a valid URL').max(255)]);

export const createRepoSchema = z.object({
  body: z.object({
    name: repoName,
    /** An organization to create it in; leave out (or give your own username) for your account. */
    owner: z.string().trim().min(1).max(39).optional(),
    description: z.string().trim().max(500).optional(),
    isPrivate: z.boolean().optional(),
    initWithReadme: z.boolean().optional(),
    license: z.string().trim().max(50).optional(),
    topics: z.array(topic).max(20).optional(),
    homepage: homepage.optional(),
  }),
});

export const transferSchema = z.object({
  body: z.object({ newOwner: z.string().trim().min(1, 'Choose who to transfer to').max(39) }).strict(),
});

export const updateSettingsSchema = z.object({
  body: z
    .object({
      name: repoName,
      description: z.string().trim().max(500),
      isPrivate: z.boolean(),
      visibility: z.enum(['public', 'private']),
      homepage,
      topics: z.array(topic).max(20),
      license: z.string().trim().max(50),
      hasIssues: z.boolean(),
      hasProjects: z.boolean(),
      hasWiki: z.boolean(),
      hasDiscussions: z.boolean(),
      defaultBranch: branchName,
      isArchived: z.boolean(),
    })
    .partial()
    .strict(),
});

export const fileQuerySchema = z.object({
  query: z.object({
    branch: branchName.optional(),
    path: z.string().max(255).optional(),
  }),
});

export const writeFileSchema = z.object({
  body: z.object({
    branch: branchName.optional(),
    path: filePath,
    content: fileContent,
    message: commitMessage,
    description: z.string().max(2000).optional(),
  }),
});

export const deleteFileSchema = z.object({
  body: z.object({
    branch: branchName.optional(),
    path: filePath,
    message: commitMessage,
  }),
});

export const createBranchSchema = z.object({
  body: z.object({
    branchName,
    fromBranch: branchName.optional(),
  }),
});

export const branchParamSchema = z.object({
  params: z.object({ branch: branchName }).passthrough(),
});

export const commitsQuerySchema = z.object({
  query: z.object({
    branch: branchName.optional(),
    page: z.coerce.number().int().min(1).max(10000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

export const commitParamSchema = z.object({
  params: z.object({ sha: z.string().regex(/^[0-9a-f]{7,40}$/i, 'Not a commit id') }).passthrough(),
});

export const compareQuerySchema = z.object({
  query: z.object({ base: branchName, head: branchName }),
});

export const collaboratorSchema = z.object({
  body: z.object({
    username: z.string().trim().min(1).max(39),
    permission: z.enum(['read', 'triage', 'write', 'admin']),
  }),
});

export const pinSchema = z.object({ body: z.object({ repoId: objectId }) });

export { markdownBody };

/* Tags and releases. Tag names follow the same rules as branch names. */
const tagName = branchName;

export const createTagSchema = z.object({
  body: z.object({
    name: tagName,
    branch: branchName.optional(),
    message: z.string().trim().max(500).optional(),
  }),
});

export const tagParamSchema = z.object({
  params: z.object({ tag: tagName }).passthrough(),
});

export const releaseListQuerySchema = z.object({
  query: z.object({ page: z.coerce.number().int().min(1).max(10000).optional() }),
});

export const createReleaseSchema = z.object({
  body: z.object({
    tagName,
    target: branchName.optional(),
    tagMessage: z.string().trim().max(500).optional(),
    name: z.string().trim().max(120).optional(),
    body: markdownBody.optional(),
    draft: z.boolean().optional(),
    prerelease: z.boolean().optional(),
  }),
});

export const updateReleaseSchema = z.object({
  params: z.object({ tag: tagName }).passthrough(),
  body: z
    .object({
      name: z.string().trim().max(120),
      body: markdownBody,
      draft: z.boolean(),
      prerelease: z.boolean(),
    })
    .partial()
    .strict(),
});

export const archiveQuerySchema = z.object({
  query: z.object({ ref: branchName.optional() }),
});

/* Webhooks */
const webhookEvents = z
  .array(z.enum(['push', 'branch', 'issues', 'pull_request', 'release', 'star', 'fork']))
  .min(1, 'Choose at least one event')
  .max(7)
  .transform((e) => [...new Set(e)]);
const webhookSecret = z.string().max(256, 'Use a secret of 256 characters or fewer');

export const createWebhookSchema = z.object({
  body: z.object({
    url: z.string().trim().min(1, 'Enter a URL').max(2048),
    secret: webhookSecret.optional(),
    events: webhookEvents,
    active: z.boolean().optional(),
  }).strict(),
});

export const updateWebhookSchema = z.object({
  params: z.object({ hookId: objectId }).passthrough(),
  body: z
    .object({ url: z.string().trim().min(1).max(2048), secret: webhookSecret, events: webhookEvents, active: z.boolean() })
    .partial()
    .strict(),
});

export const webhookParamSchema = z.object({
  params: z.object({ hookId: objectId }).passthrough(),
});

export const redeliverSchema = z.object({
  params: z.object({ hookId: objectId, deliveryId: objectId }).passthrough(),
});
