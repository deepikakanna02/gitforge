import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Globe, GitBranch, History, File, Folder, Plus, BookOpen, Scale, Star, GitFork, Eye, Tag, Package } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { reposApi } from '@services/api';
import { Repository, FileEntry, RepoPermissions, Commit, ActivityPage, ReleaseInfo } from '@/types';
import { formatCount, timeAgo } from '@utils/index';
import { splitRef, refUrl, refNames, isTagRef } from '@utils/ref';
import BranchMenu from '@components/repository/BranchMenu';
import ActivityFeed from '@components/activity/ActivityFeed';
import EmptyState from '@components/ui/EmptyState';
import PathRail from '@components/brand/PathRail';
import DownloadZip from '@components/repository/DownloadZip';

// ─── Language bar ─────────────────────────────────────────────────────────────

/** Copper steps toward neutral, so segments stay in the palette; the dot and label identify each one. */
const segmentColor = (i: number) => `color-mix(in oklch, oklch(var(--accent-fg)) ${100 - i * 16}%, oklch(var(--fg-subtle)))`;

const LanguageBar: React.FC<{ languages: Record<string, number> }> = ({ languages }) => {
  const total = Object.values(languages).reduce((s, v) => s + v, 0);
  if (!total) return null;
  const sorted = Object.entries(languages).sort(([, a], [, b]) => b - a).slice(0, 6);
  return (
    <div>
      <div className="flex h-2 rounded-full overflow-hidden gap-px mb-3" role="img" aria-label={sorted.map(([l, b]) => `${l} ${((b / total) * 100).toFixed(1)}%`).join(', ')}>
        {sorted.map(([lang, bytes], i) => <span key={lang} style={{ width: `${(bytes / total) * 100}%`, background: segmentColor(i) }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        {sorted.map(([lang, bytes], i) => (
          <li key={lang} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: segmentColor(i) }} />
            <span className="font-semibold text-fg">{lang}</span>
            <span className="text-fg-muted tabular">{((bytes / total) * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

// ─── Releases summary ─────────────────────────────────────────────────────────

/** Sidebar: the latest release, or a quiet pointer to tags when there is none. */
const ReleasesSummary: React.FC<{ owner: string; repo: string; tagCount: number }> = ({ owner, repo, tagCount }) => {
  const { data } = useQuery({
    queryKey: ['repo-releases-latest', owner, repo],
    queryFn: () => reposApi.listReleases(owner, repo, 1).then((r) => ({ releases: r.data.data.releases as ReleaseInfo[], total: (r.data.meta?.total ?? 0) as number })),
  });
  const published = data?.releases.filter((r) => !r.isDraft) ?? [];
  const latest = published.find((r) => r.isLatest) ?? published[0];
  if (!data || (!latest && tagCount === 0)) return null;
  return (
    <section aria-labelledby="repo-releases-title" className="pt-6 border-t border-border-muted">
      <h2 id="repo-releases-title" className="section-title mb-2.5">
        <Link to={`/${owner}/${repo}/releases`} className="text-inherit hover:text-accent-fg">Releases</Link>
        {published.length > 0 && <span className="ml-2 tabular text-fg-muted font-normal normal-case tracking-normal">{data.total}</span>}
      </h2>
      {latest ? (
        <Link to={`/${owner}/${repo}/releases/tag/${latest.tagName.split('/').map(encodeURIComponent).join('/')}`} className="flex items-start gap-2 group">
          <Package className="w-4 h-4 mt-0.5 text-success-fg shrink-0" aria-hidden />
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-fg group-hover:text-accent-fg break-all">{latest.name || latest.tagName}</span>
              {latest.isLatest && <span className="badge-success">Latest</span>}
            </span>
            {latest.publishedAt && <time dateTime={latest.publishedAt} className="block text-xs text-fg-muted">{timeAgo(latest.publishedAt)}</time>}
          </span>
        </Link>
      ) : (
        <Link to={`/${owner}/${repo}/tags`} className="flex items-center gap-2 text-fg-muted hover:text-accent-fg">
          <Tag className="w-4 h-4" aria-hidden /> <strong className="text-fg tabular">{tagCount}</strong> {tagCount === 1 ? 'tag' : 'tags'}, no releases yet
        </Link>
      )}
    </section>
  );
};

// ─── Page ─────────────────────────────────────────────────────────────────────

const RepoPage: React.FC = () => {
  const params = useParams<{ owner: string; repo: string; '*': string }>();
  const { owner, repo } = params;

  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });
  const repository: Repository | undefined = repoData?.repository;
  const permissions: RepoPermissions | undefined = repoData?.permissions;
  const { branch, path: dirPath } = splitRef(params['*'] || '', refNames(repository), repository?.defaultBranch || 'main');

  const { data: filesData, isLoading: filesLoading, isError: filesError } = useQuery({
    queryKey: ['repo-files', owner, repo, branch, dirPath],
    queryFn: () => reposApi.getFiles(owner!, repo!, branch, dirPath).then((r) => r.data.data),
    enabled: !!repository,
    retry: false,
  });

  const { data: latest } = useQuery({
    queryKey: ['commits', owner, repo, branch, 'latest'],
    queryFn: () => reposApi.getCommits(owner!, repo!, branch, 1).then((r) => ({
      commit: (r.data.data?.commits?.[0] ?? null) as Commit | null,
      total: (r.data.meta?.total ?? 0) as number,
    })),
    enabled: !!repository,
  });

  const files: FileEntry[] = filesData?.files || [];
  const readme = files.find((f) => f.type === 'file' && /^readme(\.md|\.markdown|\.txt)?$/i.test(f.name));
  const { data: readmeText } = useQuery({
    queryKey: ['repo-readme', owner, repo, branch, readme?.path],
    queryFn: () => reposApi.getFile(owner!, repo!, branch, readme!.path).then((r) => (r.data.data?.file?.content as string) || ''),
    enabled: !!readme,
  });

  if (!repository) return null;
  const onTag = isTagRef(repository, branch);
  // A tag is a frozen snapshot: no adding files to it.
  const canWrite = !!permissions?.canWrite && !repository.isArchived && !onTag;
  const canCreateBranch = !!permissions?.canWrite && !repository.isArchived;
  const crumbs = dirPath ? dirPath.split('/') : [];
  const author = latest?.commit?.author;

  return (
    <div className="page-container py-6">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_18rem] gap-8">
        <div className="min-w-0">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-3 mb-3">
            <BranchMenu branches={repository.branches} tags={repository.tags?.map((t) => t.name)} current={branch} defaultBranch={repository.defaultBranch} hrefFor={(b) => refUrl(owner!, repo!, 'tree', b, dirPath)} owner={owner} repo={repo} canCreate={canCreateBranch} />
            {crumbs.length > 0 && (
              <PathRail
                label="Folder"
                items={[
                  { label: repo, to: refUrl(owner!, repo!, 'tree', branch) },
                  ...crumbs.map((c, i) => ({ label: c, to: refUrl(owner!, repo!, 'tree', branch, crumbs.slice(0, i + 1).join('/')) })),
                ]}
              />
            )}
            <div className="ml-auto flex items-center gap-2">
              <DownloadZip owner={owner!} repo={repo!} refName={branch} label="ZIP" />
              {canWrite && (
                <Link to={`/${owner}/${repo}/new/${branch}${dirPath ? `?dir=${encodeURIComponent(dirPath)}` : ''}`} className="btn-secondary">
                  <Plus className="w-4 h-4" /> Add file
                </Link>
              )}
            </div>
          </div>

          {onTag && (
            <p className="mb-3 flex items-start gap-2 rounded-md border border-border-muted bg-canvas-subtle px-3 py-2 text-sm text-fg-muted" role="note">
              <Tag className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
              <span>
                You're looking at the tag <span className="font-mono text-[13px] text-fg">{branch}</span>: a copy of the files as they were when it was made. It can't be edited.{' '}
                <Link to={`/${owner}/${repo}/tags`} className="font-semibold">All tags</Link>
              </span>
            </p>
          )}

          {/* Files */}
          <div className="card overflow-hidden mb-6">
            <div className="card-header justify-between rounded-none">
              {latest?.commit ? (
                <span className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold shrink-0">{author?.name}</span>
                  <Link to={`/${owner}/${repo}/commit/${latest.commit.sha}`} className="text-fg-muted hover:text-accent-fg truncate">{latest.commit.message}</Link>
                </span>
              ) : (
                <span className="text-fg-muted">No commits on this branch yet</span>
              )}
              {latest?.commit && (
                <span className="flex items-center gap-3 shrink-0 text-xs text-fg-muted">
                  <Link to={`/${owner}/${repo}/commit/${latest.commit.sha}`} className="hidden sm:inline font-mono text-fg-muted hover:text-accent-fg">{latest.commit.shortSha || latest.commit.sha.slice(0, 7)}</Link>
                  <time dateTime={latest.commit.createdAt}>{timeAgo(latest.commit.createdAt)}</time>
                  <Link to={`/${owner}/${repo}/commits/${branch.split('/').map(encodeURIComponent).join('/')}`} className="tabular inline-flex items-center gap-1 text-fg hover:text-accent-fg font-semibold">
                    <History className="w-3.5 h-3.5" aria-hidden /> {latest.total} {latest.total === 1 ? 'commit' : 'commits'}
                  </Link>
                </span>
              )}
            </div>

            {filesLoading ? (
              <div className="divide-y divide-border-muted" aria-busy="true">
                {[...Array(5)].map((_, i) => <div key={i} className="h-10 px-4 flex items-center"><div className="skeleton h-3.5" style={{ width: `${30 + ((i * 17) % 40)}%` }} /></div>)}
              </div>
            ) : filesError ? (
              <EmptyState compact title="This folder doesn't exist on this branch" description={<>Try the <Link to={refUrl(owner!, repo!, 'tree', branch)}>top of {branch}</Link> or switch branch.</>} />
            ) : files.length === 0 ? (
              <EmptyState
                compact
                preset="noRepos"
                title={crumbs.length ? 'This folder is empty' : 'No files yet'}
                description={canWrite ? 'Add a file to start this branch.' : 'Nothing has been added to this branch yet.'}
                action={canWrite ? { label: 'Add a file', href: `/${owner}/${repo}/new/${branch}${dirPath ? `?dir=${encodeURIComponent(dirPath)}` : ''}` } : undefined}
              />
            ) : (
              <table className="w-full text-sm">
                <caption className="sr-only">Files in {dirPath || repo} on {branch}</caption>
                <tbody className="divide-y divide-border-muted">
                  {crumbs.length > 0 && (
                    <tr className="hover:bg-canvas-subtle">
                      <td className="pl-4 pr-2 h-10 w-8"><Folder className="w-4 h-4 text-fg-subtle" aria-hidden /></td>
                      <td colSpan={3}><Link to={refUrl(owner!, repo!, 'tree', branch, crumbs.slice(0, -1).join('/'))} className="text-fg-muted" aria-label="Up one folder">..</Link></td>
                    </tr>
                  )}
                  {files.map((f) => (
                    <tr key={f._id} className="hover:bg-canvas-subtle">
                      <td className="pl-4 pr-2 h-10 w-8">
                        {f.type === 'directory' ? <Folder className="w-4 h-4 text-accent-fg fill-accent-fg/15" aria-hidden /> : <File className="w-4 h-4 text-fg-subtle" aria-hidden />}
                      </td>
                      <td className="pr-4 min-w-0">
                        <Link to={refUrl(owner!, repo!, f.type === 'directory' ? 'tree' : 'blob', branch, f.path)} className="text-fg hover:text-accent-fg">
                          {f.name}
                        </Link>
                      </td>
                      <td className="pr-4 text-fg-muted hidden md:table-cell max-w-xs truncate">{f.lastCommit?.message}</td>
                      <td className="pr-4 text-xs text-fg-muted text-right whitespace-nowrap hidden sm:table-cell">{f.updatedAt ? timeAgo(f.updatedAt) : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* README */}
          {readme && (
            <section className="card" aria-labelledby="readme-title">
              <div className="card-header">
                <BookOpen className="w-4 h-4 text-fg-muted" aria-hidden />
                <h2 id="readme-title" className="font-semibold">{readme.name}</h2>
              </div>
              <div className="px-6 py-5 prose-gitforge">
                {readmeText === undefined ? <div className="space-y-2"><div className="skeleton h-4 w-2/3" /><div className="skeleton h-4 w-1/2" /></div> : <ReactMarkdown remarkPlugins={[remarkGfm]}>{readmeText}</ReactMarkdown>}
              </div>
            </section>
          )}
        </div>

        {/* About */}
        <aside className="space-y-6 text-sm" aria-label="About this repository">
          <section>
            <h2 className="section-title mb-2.5">About</h2>
            {repository.description ? <p className="text-fg mb-3">{repository.description}</p> : <p className="text-fg-muted italic mb-3">No description.</p>}
            {repository.homepage && (
              <a href={repository.homepage} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 mb-3 break-all">
                <Globe className="w-4 h-4 shrink-0" /> {repository.homepage.replace(/^https?:\/\//, '')}
              </a>
            )}
            {repository.topics.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 mb-3">
                {repository.topics.map((t) => <li key={t}><Link to={`/search?q=${encodeURIComponent(t)}&type=repositories`} className="badge-accent hover:no-underline">{t}</Link></li>)}
              </ul>
            )}
            <ul className="space-y-1.5 text-fg-muted">
              {repository.license && <li className="flex items-center gap-2"><Scale className="w-4 h-4" /> {repository.license}</li>}
              <li className="flex items-center gap-2"><Star className="w-4 h-4" /> <strong className="text-fg tabular">{formatCount(repository.starsCount)}</strong> {repository.starsCount === 1 ? "star" : "stars"}</li>
              <li className="flex items-center gap-2"><Eye className="w-4 h-4" /> <strong className="text-fg tabular">{formatCount(repository.watchersCount)}</strong> watching</li>
              <li className="flex items-center gap-2"><GitFork className="w-4 h-4" /> <strong className="text-fg tabular">{formatCount(repository.forksCount)}</strong> {repository.forksCount === 1 ? "fork" : "forks"}</li>
              <li><Link to={`/${owner}/${repo}/branches`} className="flex items-center gap-2 text-fg-muted hover:text-accent-fg"><GitBranch className="w-4 h-4" /> <strong className="text-fg tabular">{repository.branches.length}</strong> {repository.branches.length === 1 ? 'branch' : 'branches'}</Link></li>
            </ul>
          </section>
          {repository.languages && Object.keys(repository.languages).length > 0 && (
            <section className="pt-6 border-t border-border-muted">
              <h2 className="section-title mb-3">Languages</h2>
              <LanguageBar languages={repository.languages} />
            </section>
          )}
          <ReleasesSummary owner={owner!} repo={repo!} tagCount={repository.tags?.length ?? 0} />
          <section aria-labelledby="repo-activity-title" className="pt-6 border-t border-border-muted">
            <div className="flex items-baseline justify-between mb-3">
              <h2 id="repo-activity-title" className="section-title">Recent activity</h2>
              <Link to={`/${owner}/${repo}/activity`} className="text-xs font-semibold text-accent-fg hover:underline">View all</Link>
            </div>
            <ActivityFeed
              queryKey={['activity', 'repo', owner, repo]}
              fetchPage={(page) => reposApi.getActivity(owner!, repo!, page).then((r) => r.data.data as ActivityPage)}
              showRepo={false}
              limit={4}
              emptyDescription="Pushes, issues and pull requests will be listed here."
            />
          </section>
        </aside>
      </div>
    </div>
  );
};

export default RepoPage;
