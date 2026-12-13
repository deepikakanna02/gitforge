// ─── User Types ──────────────────────────────────────────────────────────────

export interface User {
  _id: string;
  username: string;
  displayName: string;
  email: string;
  bio: string;
  avatar: string;
  coverPhoto: string;
  website: string;
  company: string;
  location: string;
  twitterUsername: string;
  role: 'user' | 'admin' | 'moderator';
  isEmailVerified: boolean;
  /** The shared demo account, or one of the sample people around it. */
  isDemo?: boolean;
  isActive: boolean;
  isBanned: boolean;
  emailVisibility: 'public' | 'private';
  followers: string[];
  following: string[];
  pinnedRepositories: string[];
  organizations: string[];
  contributions: ContributionDay[];
  loginCount: number;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContributionDay {
  date: string;
  count: number;
}

// ─── Repository Types ─────────────────────────────────────────────────────────

export interface Repository {
  _id: string;
  name: string;
  fullName: string;
  description: string;
  owner: User | string;
  ownerType: 'User' | 'Organization';
  isPrivate: boolean;
  isArchived: boolean;
  isFork: boolean;
  forkedFrom?: string;
  defaultBranch: string;
  language: string;
  languages: Record<string, number>;
  topics: string[];
  license: string;
  homepage: string;
  hasIssues: boolean;
  hasWiki: boolean;
  hasDiscussions: boolean;
  starsCount: number;
  watchersCount: number;
  forksCount: number;
  openIssuesCount: number;
  size: number;
  visibility: 'public' | 'private' | 'internal';
  branches: string[];
  tags: RepoTag[];
  totalCommits: number;
  totalContributors: number;
  viewsCount: number;
  collaborators: Collaborator[];
  createdAt: string;
  updatedAt: string;
  pushedAt: string;
}

export interface Collaborator {
  user: string | User;
  permission: 'read' | 'write' | 'admin';
}

export interface RepoTag {
  name: string;
  commitSha: string;
  branch?: string;
  message?: string;
  createdAt: string;
}

// ─── File Types ───────────────────────────────────────────────────────────────

export interface FileEntry {
  _id: string;
  repository: string;
  branch: string;
  path: string;
  name: string;
  type: 'file' | 'directory';
  content: string;
  encoding: 'utf8' | 'base64';
  size: number;
  language: string;
  mimeType: string;
  sha: string;
  createdBy: string | User;
  lastModifiedBy: string | User;
  lastCommit?: Commit;
  createdAt: string;
  updatedAt: string;
}

// ─── Commit Types ─────────────────────────────────────────────────────────────

export interface Commit {
  _id: string;
  repository: string;
  branch: string;
  sha: string;
  shortSha: string;
  message: string;
  description: string;
  author: {
    user: string | User;
    name: string;
    email: string;
    date: string;
  };
  committer: {
    user?: string | User;
    name: string;
    email: string;
    date: string;
  };
  parents: string[];
  files: CommitFile[];
  additions: number;
  deletions: number;
  filesChanged: number;
  createdAt: string;
}

export interface CommitFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  oldPath?: string;
  /** Line changes. Absent on commits made before per-commit diffs were recorded. */
  hunks?: Hunk[];
  omitted?: 'too_large' | 'binary';
  /** Branch compare only: both branches changed this file. */
  conflict?: boolean;
}

/** One line of a hunk: ' ' context, '+' added, '-' removed. */
export type HunkLine = [' ' | '+' | '-', string];

export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: HunkLine[];
}

export type CommitSummary = Pick<Commit, '_id' | 'sha' | 'shortSha' | 'message' | 'author' | 'createdAt' | 'additions' | 'deletions' | 'filesChanged'>;

export interface Comparison {
  base: string;
  head: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  conflicts: string[];
  hasMergeBase: boolean;
  files: CommitFile[];
  commits: CommitSummary[];
}

export interface PullFiles extends Partial<Comparison> {
  source: 'branches' | 'merge_commit' | 'missing_branch';
  recorded: boolean;
  files: CommitFile[];
  commits: CommitSummary[];
  mergeCommit?: { sha: string; shortSha: string } | null;
}

// ─── Issue Types ──────────────────────────────────────────────────────────────

export interface Issue {
  _id: string;
  number: number;
  repository: string | Repository;
  title: string;
  body: string;
  state: 'open' | 'closed';
  stateReason: 'completed' | 'not_planned' | 'reopened' | null;
  author: User;
  assignees: User[];
  labels: Label[];
  milestone?: Milestone;
  comments: number;
  reactions: Reaction[];
  isPinned: boolean;
  isLocked: boolean;
  closedAt?: string;
  closedBy?: User;
  createdAt: string;
  updatedAt: string;
}

export interface Label {
  _id: string;
  name: string;
  description: string;
  color: string;
  repository: string;
  isDefault: boolean;
  /** Open issues carrying this label (from the label list). */
  openIssues?: number;
}

export interface BranchInfo {
  name: string;
  isDefault: boolean;
  commit: {
    sha: string;
    shortSha: string;
    message: string;
    date: string;
    author: { name: string; user: Pick<User, '_id' | 'username' | 'displayName' | 'avatar'> | null };
  } | null;
  pullRequest: { number: number; title: string; base: string } | null;
}

export type ActivityType =
  | 'repo_created' | 'repo_forked' | 'push' | 'branch_created' | 'branch_deleted'
  | 'issue_opened' | 'issue_closed' | 'issue_reopened'
  | 'pr_opened' | 'pr_merged' | 'pr_closed' | 'pr_reopened' | 'starred' | 'release_published';

/** A tag as listed by GET /tags. */
export interface TagInfo {
  name: string;
  branch: string | null;
  message: string;
  createdAt: string;
  commit: { sha: string; shortSha: string; message?: string; date?: string };
  release: { name: string; isDraft: boolean } | null;
}

export interface ReleaseInfo {
  _id: string;
  tagName: string;
  name: string;
  body: string;
  isDraft: boolean;
  isPrerelease: boolean;
  isLatest: boolean;
  author: Pick<User, '_id' | 'username' | 'displayName' | 'avatar'>;
  publishedAt?: string;
  createdAt: string;
  tag: { name: string; branch: string | null; commitSha: string; shortSha: string; commitMessage: string | null } | null;
}

export interface ActivityEvent {
  _id: string;
  type: ActivityType;
  actor: Pick<User, '_id' | 'username' | 'displayName' | 'avatar'>;
  repository: { _id: string; name: string; fullName: string; isPrivate: boolean };
  payload: { number?: number; title?: string; branch?: string; sha?: string; message?: string; from?: string };
  createdAt: string;
}

export interface ActivityPage {
  events: ActivityEvent[];
  hasMore: boolean;
}

export interface Milestone {
  _id: string;
  number: number;
  title: string;
  description: string;
  state: 'open' | 'closed';
  repository: string;
  creator: User;
  dueDate?: string;
  closedAt?: string;
  openIssues: number;
  closedIssues: number;
  createdAt: string;
}

export interface Reaction {
  emoji: string;
  users: string[];
}

// ─── Pull Request Types ───────────────────────────────────────────────────────

export interface PullRequest {
  _id: string;
  number: number;
  repository: string | Repository;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  isDraft: boolean;
  author: User;
  assignees: User[];
  reviewers: { user: User; state: 'pending' | 'approved' | 'changes_requested' | 'dismissed' }[];
  labels: Label[];
  milestone?: Milestone;
  head: { branch: string; sha: string; repo: string };
  base: { branch: string; sha: string; repo: string };
  mergeCommitSha?: string;
  mergedAt?: string;
  mergedBy?: User;
  closedAt?: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  comments: number;
  commits: number;
  isMergeable: boolean;
  statusChecks: StatusCheck[];
  createdAt: string;
  updatedAt: string;
}

export interface StatusCheck {
  name: string;
  state: 'pending' | 'success' | 'failure' | 'error';
  url: string;
}

// ─── Comment Types ────────────────────────────────────────────────────────────

export interface Comment {
  _id: string;
  body: string;
  author: User;
  parentType: 'Issue' | 'PullRequest' | 'Commit' | 'Review';
  parentId: string;
  repository: string;
  diffHunk?: string;
  path?: string;
  line?: number;
  side?: 'LEFT' | 'RIGHT';
  replyTo?: string;
  reactions: Reaction[];
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

// ─── Notification Types ───────────────────────────────────────────────────────

export interface Notification {
  _id: string;
  recipient: string;
  sender?: User;
  type: 'follow' | 'star' | 'fork' | 'issue' | 'issue_comment' | 'pull_request' | 'pr_comment' | 'pr_review' | 'mention' | 'repository' | 'release' | 'organization';
  title: string;
  message: string;
  link: string;
  isRead: boolean;
  repository?: { _id: string; name: string; fullName: string };
  createdAt: string;
}

// ─── Organization Types ───────────────────────────────────────────────────────

export interface Organization {
  _id: string;
  name: string;
  displayName: string;
  description: string;
  avatar: string;
  website: string;
  location: string;
  email: string;
  owner: string | User;
  members: { user: User; role: 'owner' | 'member' | 'billing_manager'; joinedAt: string }[];
  isVerified: boolean;
  plan: 'free' | 'team' | 'enterprise';
  membersCount: number;
  repositoriesCount: number;
  createdAt: string;
}

// ─── API Types ────────────────────────────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T | null;
  errors?: { field: string; message: string }[];
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

// ─── Auth Types ───────────────────────────────────────────────────────────────

export interface AuthState {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface LoginCredentials {
  identifier: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterCredentials {
  username: string;
  email: string;
  password: string;
  displayName?: string;
}

// ─── Search Types ─────────────────────────────────────────────────────────────

export type SearchType = 'repositories' | 'users' | 'issues' | 'all';

export interface SearchFilters {
  language?: string;
  sort?: string;
  order?: string;
  state?: string;
}

// ─── UI Types ─────────────────────────────────────────────────────────────────

export type Theme = 'dark' | 'light';

export interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

// ─── Permissions (returned by GET /repositories/:owner/:repo) ─────────────────

export interface RepoPermissions {
  role: 'none' | 'read' | 'triage' | 'write' | 'admin' | 'owner';
  canWrite: boolean;
  canTriage: boolean;
  canAdmin: boolean;
  isOwner: boolean;
}

export type OrgRole = 'owner' | 'member';
export type OrgRepoPermission = 'none' | 'read' | 'triage' | 'write' | 'admin';

export interface Organization {
  _id: string;
  name: string;
  username: string;
  displayName: string;
  description: string;
  avatar: string;
  website: string;
  location: string;
  email: string;
  membersCount: number;
  repositoriesCount: number;
  createdAt: string;
  /** Only returned to owners. */
  defaultRepoPermission?: OrgRepoPermission;
  membersCanCreateRepos?: boolean;
  viewerRole: OrgRole | null;
}

export interface OrgMembership {
  _id: string;
  name: string;
  username: string;
  displayName: string;
  avatar: string;
  description: string;
  role: OrgRole;
  canCreateRepos?: boolean;
}

export interface OrgMember {
  user: Pick<User, '_id' | 'username' | 'displayName' | 'avatar'>;
  role: OrgRole;
  joinedAt: string;
}
