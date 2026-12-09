import React, { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Star, GitFork, Eye, Lock, Globe, Code, GitBranch,
  AlertCircle, GitPullRequest, Settings, Plus, Copy,
  Check, ChevronDown, File, Folder, Download, BookOpen, ChevronRight
} from 'lucide-react';
import { reposApi, issuesApi, pullsApi } from '@services/api';
import { useAuthStore } from '@store/authStore';
import { Repository, FileEntry, RepoPermissions } from '@/types';
import { splitRef, refUrl } from '@utils/ref';
import { useRepoEvents } from '@/hooks/useRepoEvents';
import { cn, formatCount, timeAgo, getLanguageColor } from '@utils/index';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { SkeletonCard } from '@components/ui/Skeleton';
import EmptyState from '@components/ui/EmptyState';

// ─── File Tree Row ────────────────────────────────────────────────────────────

const FileRow: React.FC<{ file: FileEntry; owner: string; repo: string; branch: string }> = ({ file, owner, repo, branch }) => {
  const to = refUrl(owner, repo, file.type === 'directory' ? 'tree' : 'blob', branch, file.path);

  return (
    <tr className="hover:bg-canvas-subtle transition-colors">
      <td className="py-2 px-4 w-8">
        {file.type === 'directory'
          ? <Folder className="w-4 h-4 text-accent-fg" />
          : <File className="w-4 h-4 text-fg-subtle" />}
      </td>
      <td className="py-2 px-2">
        <Link to={to} className="text-accent-fg hover:underline text-sm font-medium">
          {file.name}
        </Link>
      </td>
      <td className="py-2 px-4 text-sm text-fg-muted hidden md:table-cell max-w-xs truncate">
        {file.lastCommit?.message || '—'}
      </td>
      <td className="py-2 px-4 text-xs text-fg-subtle text-right hidden sm:table-cell whitespace-nowrap">
        {file.updatedAt ? timeAgo(file.updatedAt) : '—'}
      </td>
    </tr>
  );
};

// ─── Clone Button ─────────────────────────────────────────────────────────────

const CloneButton: React.FC<{ repoFullName: string }> = ({ repoFullName }) => {
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/${repoFullName}`;

  const copy = () => {
    navigator.clipboard?.writeText(url).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex items-center gap-1">
      <input readOnly value={url} className="input text-xs flex-1 min-w-0" />
      <button onClick={copy} className="btn-secondary btn-sm shrink-0" aria-label={copied ? 'Copied' : 'Copy link'}>
        {copied ? <Check className="w-3.5 h-3.5 text-success-fg" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
};

// ─── Language Bar ─────────────────────────────────────────────────────────────

const LanguageBar: React.FC<{ languages: Record<string, number> }> = ({ languages }) => {
  const total = Object.values(languages).reduce((s, v) => s + v, 0);
  if (total === 0) return null;

  const sorted = Object.entries(languages).sort(([, a], [, b]) => b - a).slice(0, 8);

  return (
    <div>
      <div className="flex rounded-full overflow-hidden h-2 mb-2">
        {sorted.map(([lang, bytes]) => (
          <div
            key={lang}
            style={{ width: `${(bytes / total) * 100}%`, background: getLanguageColor(lang) }}
            title={`${lang}: ${((bytes / total) * 100).toFixed(1)}%`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {sorted.map(([lang, bytes]) => (
          <span key={lang} className="flex items-center gap-1.5 text-xs text-fg-muted">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: getLanguageColor(lang) }} />
            <span className="font-medium text-fg-DEFAULT">{lang}</span>
            <span>{((bytes / total) * 100).toFixed(1)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
};

// ─── Main RepoPage ────────────────────────────────────────────────────────────

const RepoPage: React.FC = () => {
  const params = useParams<{ owner: string; repo: string; '*': string }>();
  const { owner, repo } = params;
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [showBranches, setShowBranches] = useState(false);
  const queryClient = useQueryClient();
  const [starredOverride, setStarredOverride] = useState<boolean | null>(null);
  const [showClone, setShowClone] = useState(false);

  const { data: repoData, isLoading, isError } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });

  const repository: Repository | null = repoData?.repository || null;
  const permissions: RepoPermissions | undefined = repoData?.permissions;
  const { branch, path: dirPath } = splitRef(params['*'] || '', repository?.branches, repository?.defaultBranch || 'main');
  useRepoEvents(owner, repo, repository?._id);

  // Derive starred state: use manual override if set, otherwise use API response
  const starred = starredOverride !== null ? starredOverride : (repoData?.isStarred ?? false);

  const { data: filesData, isLoading: filesLoading } = useQuery({
    queryKey: ['repo-files', owner, repo, branch, dirPath],
    queryFn: () => reposApi.getFiles(owner!, repo!, branch, dirPath).then((r) => r.data.data),
    enabled: !!repository,
  });

  const { data: readmeData } = useQuery({
    queryKey: ['repo-readme', owner, repo, branch, dirPath],
    queryFn: () =>
      reposApi.getFile(owner!, repo!, branch, dirPath ? `${dirPath}/README.md` : 'README.md')
        .then((r) => r.data.data?.file?.content || '')
        .catch(() => ''),
    enabled: !!repository,
  });

  const { data: issueCount } = useQuery({
    queryKey: ['issue-count', owner, repo],
    queryFn: () => issuesApi.list(owner!, repo!, { state: 'open', limit: '1' }).then((r) => r.data.meta?.total || 0),
    enabled: !!repository,
  });

  const { data: prCount } = useQuery({
    queryKey: ['pr-count', owner, repo],
    queryFn: () => pullsApi.list(owner!, repo!, { state: 'open', limit: '1' }).then((r) => r.data.meta?.total || 0),
    enabled: !!repository,
  });

  const starMutation = useMutation({
    mutationFn: () => reposApi.star(owner!, repo!),
    onSuccess: () => {
      setStarredOverride(!starred);
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
    },
  });

  const forkMutation = useMutation({
    mutationFn: () => reposApi.fork(owner!, repo!),
    onSuccess: (res) => {
      const fork = res.data.data?.repository;
      if (fork?.fullName) navigate(`/${fork.fullName}`);
    },
  });

  if (isLoading) {
    return (
      <div className="page-container py-6">
        <div className="skeleton h-8 w-72 mb-4" />
        <div className="skeleton h-4 w-48 mb-8" />
        <SkeletonCard />
      </div>
    );
  }

  if (isError || !repository) {
    return (
      <div className="page-container py-16 text-center">
        <AlertCircle className="w-12 h-12 text-danger-fg mx-auto mb-3" />
        <h1 className="text-2xl font-bold text-fg-DEFAULT mb-2">Repository not found</h1>
        <p className="text-fg-muted mb-4">This repository doesn't exist or you don't have access.</p>
        <Link to="/" className="btn-primary btn">Go home</Link>
      </div>
    );
  }

  const isOwner = !!permissions?.isOwner;
  const canWrite = !!permissions?.canWrite;
  const canAdmin = !!permissions?.canAdmin;
  const files: FileEntry[] = filesData?.files || [];
  const crumbs = dirPath ? dirPath.split('/') : [];

  return (
    <div>
      {/* ─── Header ─── */}
      <div className="border-b border-border-DEFAULT bg-canvas-subtle">
        <div className="page-container py-4">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 mb-3 flex-wrap">
            <BookOpen className="w-4 h-4 text-fg-muted" />
            <Link to={`/${owner}`} className="text-accent-fg hover:underline font-medium">{owner}</Link>
            <span className="text-fg-muted">/</span>
            <Link to={`/${owner}/${repo}`} className="text-accent-fg hover:underline font-bold text-lg">{repo}</Link>
            {repository.isPrivate && (
              <span className="badge-default badge"><Lock className="w-3 h-3" /> Private</span>
            )}
          </div>

          {/* Tabs */}
          <div className="flex items-center gap-0 border-b -mb-4 overflow-x-auto no-scrollbar">
            <Link to={`/${owner}/${repo}`} className="tab-item active flex items-center gap-1.5">
              <Code className="w-4 h-4" /> Code
            </Link>
            <Link to={`/${owner}/${repo}/issues`} className="tab-item flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4" /> Issues
              {issueCount > 0 && <span className="tab-counter">{issueCount}</span>}
            </Link>
            <Link to={`/${owner}/${repo}/pull`} className="tab-item flex items-center gap-1.5">
              <GitPullRequest className="w-4 h-4" /> Pull requests
              {prCount > 0 && <span className="tab-counter">{prCount}</span>}
            </Link>
            {canAdmin && (
              <Link to={`/${owner}/${repo}/settings`} className="tab-item flex items-center gap-1.5">
                <Settings className="w-4 h-4" /> Settings
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* ─── Body ─── */}
      <div className="page-container py-6">
        <div className="flex gap-6">
          {/* Main */}
          <div className="flex-1 min-w-0">
            {/* Action bar */}
            <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
              <div className="flex items-center gap-2">
                {/* Branch selector */}
                <div className="relative">
                  <button
                    className="btn-secondary btn-sm flex items-center gap-1.5"
                    aria-haspopup="listbox"
                    aria-expanded={showBranches}
                    onClick={() => setShowBranches((v) => !v)}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    <span className="max-w-[12rem] truncate">{branch}</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {showBranches && (
                    <ul role="listbox" aria-label="Switch branch" className="absolute left-0 top-full mt-1 w-64 max-h-72 overflow-auto bg-canvas-overlay border border-border-DEFAULT rounded-lg py-1 shadow-overlay z-10">
                      {repository.branches.map((b) => (
                        <li key={b} role="option" aria-selected={b === branch}>
                          <Link
                            to={refUrl(owner!, repo!, 'tree', b, dirPath)}
                            onClick={() => setShowBranches(false)}
                            className={cn('flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-canvas-subtle', b === branch && 'font-semibold')}
                          >
                            {b === branch ? <Check className="w-3.5 h-3.5" /> : <span className="w-3.5" />}
                            <span className="truncate">{b}</span>
                            {b === repository.defaultBranch && <span className="badge-default badge ml-auto">default</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {crumbs.length > 0 && (
                  <nav aria-label="Folder" className="flex items-center gap-1 text-sm flex-wrap">
                    <Link to={refUrl(owner!, repo!, 'tree', branch)} className="text-accent-fg hover:underline font-medium">{repo}</Link>
                    {crumbs.map((c, i) => (
                      <React.Fragment key={i}>
                        <ChevronRight className="w-3.5 h-3.5 text-fg-subtle" />
                        {i === crumbs.length - 1
                          ? <span className="font-medium text-fg-DEFAULT">{c}</span>
                          : <Link to={refUrl(owner!, repo!, 'tree', branch, crumbs.slice(0, i + 1).join('/'))} className="text-accent-fg hover:underline">{c}</Link>}
                      </React.Fragment>
                    ))}
                  </nav>
                )}
              </div>

              <div className="flex items-center gap-2">
                {user && !isOwner && (
                  <button onClick={() => forkMutation.mutate()} disabled={forkMutation.isPending} className="btn-secondary btn-sm flex items-center gap-1.5">
                    <GitFork className="w-3.5 h-3.5" /> Fork
                    <span className="tab-counter">{formatCount(repository.forksCount)}</span>
                  </button>
                )}
                <button
                  onClick={() => (user ? starMutation.mutate() : navigate(`/login?next=${encodeURIComponent(`/${owner}/${repo}`)}`))}
                  disabled={starMutation.isPending}
                  aria-pressed={starred}
                  className={cn('btn-secondary btn-sm flex items-center gap-1.5', starred && 'text-warning-fg')}>
                  <Star className={cn('w-3.5 h-3.5', starred && 'fill-warning-fg')} />
                  {starred ? 'Unstar' : 'Star'}
                  <span className="tab-counter">{formatCount(repository.starsCount)}</span>
                </button>
                <div className="relative">
                  <button onClick={() => setShowClone(!showClone)} className="btn-primary btn-sm flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Clone
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {showClone && (
                    <div className="absolute right-0 top-full mt-1 w-80 bg-canvas-overlay border border-border-DEFAULT rounded-lg p-3 shadow-overlay z-10">
                      <p className="text-xs font-medium text-fg-DEFAULT mb-1">Repository address</p>
                      <p className="text-xs text-fg-muted mb-2">
                        GitForge stores files in its own database, so <code>git clone</code> over HTTPS is not available yet. Share this link to the repository instead.
                      </p>
                      <CloneButton repoFullName={repository.fullName} />
                    </div>
                  )}
                </div>
                {canWrite && !repository.isArchived && (
                  <Link to={`/${owner}/${repo}/new/${branch}${dirPath ? `?dir=${encodeURIComponent(dirPath)}` : ''}`} className="btn-primary btn-sm flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5" /> Add file
                  </Link>
                )}
              </div>
            </div>

            {/* File table */}
            <div className="card overflow-hidden mb-4">
              {filesLoading ? (
                <div className="p-4 space-y-2">
                  {[...Array(6)].map((_, i) => <div key={i} className="skeleton h-8 w-full" />)}
                </div>
              ) : files.length > 0 ? (
                <table className="w-full">
                  <tbody className="divide-y divide-border-muted">
                    {crumbs.length > 0 && (
                      <tr className="hover:bg-canvas-subtle">
                        <td className="py-2 px-4 w-8"><Folder className="w-4 h-4 text-fg-subtle" /></td>
                        <td className="py-2 px-2" colSpan={3}>
                          <Link to={refUrl(owner!, repo!, 'tree', branch, crumbs.slice(0, -1).join('/'))} className="text-accent-fg hover:underline text-sm" aria-label="Parent folder">..</Link>
                        </td>
                      </tr>
                    )}
                    {files.map((f) => (
                        <FileRow key={f._id} file={f} owner={owner!} repo={repo!} branch={branch} />
                      ))}
                  </tbody>
                </table>
              ) : (
                <EmptyState
                  preset="noRepos"
                  title="Empty repository"
                  description={canWrite ? 'This branch has no files yet. Add one to get started.' : 'This branch has no files yet.'}
                />
              )}
            </div>

            {/* README */}
            {readmeData && (
              <div className="card">
                <div className="flex items-center gap-2 p-4 border-b border-border-DEFAULT">
                  <File className="w-4 h-4 text-fg-muted" />
                  <span className="text-sm font-medium text-fg-DEFAULT">README.md</span>
                </div>
                <div className="p-6 prose-gitforge">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {readmeData}
                  </ReactMarkdown>
                </div>
              </div>
            )}
          </div>

          {/* Sidebar */}
          <aside className="hidden lg:block w-72 shrink-0">
            <div className="space-y-4">
              {/* About */}
              <div>
                <h3 className="text-sm font-semibold text-fg-DEFAULT mb-3">About</h3>
                {repository.description && <p className="text-sm text-fg-muted mb-3">{repository.description}</p>}
                {repository.homepage && (
                  <a href={repository.homepage} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm text-accent-fg hover:underline mb-2">
                    <Globe className="w-3.5 h-3.5" /> {repository.homepage}
                  </a>
                )}
                {repository.topics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {repository.topics.map((t) => <span key={t} className="badge-accent badge">{t}</span>)}
                  </div>
                )}
                <div className="space-y-1.5 text-sm text-fg-muted">
                  <div className="flex items-center gap-2"><Star className="w-4 h-4" /> <strong className="text-fg-DEFAULT">{formatCount(repository.starsCount)}</strong> stars</div>
                  <div className="flex items-center gap-2"><Eye className="w-4 h-4" /> <strong className="text-fg-DEFAULT">{formatCount(repository.watchersCount)}</strong> watching</div>
                  <div className="flex items-center gap-2"><GitFork className="w-4 h-4" /> <strong className="text-fg-DEFAULT">{formatCount(repository.forksCount)}</strong> forks</div>
                </div>
              </div>

              {/* Languages */}
              {repository.languages && Object.keys(repository.languages).length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-fg-DEFAULT mb-3">Languages</h3>
                  <LanguageBar languages={repository.languages} />
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default RepoPage;
