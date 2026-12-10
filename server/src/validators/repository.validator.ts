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
    description: z.string().trim().max(500).optional(),
    isPrivate: z.boolean().optional(),
    initWithReadme: z.boolean().optional(),
    license: z.string().trim().max(50).optional(),
    topics: z.array(topic).max(20).optional(),
    homepage: homepage.optional(),
  }),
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
