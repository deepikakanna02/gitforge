import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Plus, Pencil, Trash2, Loader2, Tag, GitCommitHorizontal, Package, ArrowLeft } from 'lucide-react';
import { reposApi, getApiError, ReleaseDraft } from '@services/api';
import { ReleaseInfo, TagInfo, RepoPermissions, Repository } from '@/types';
import { cn, getAvatarUrl, timeAgo } from '@utils/index';
import { refUrl } from '@utils/ref';
import { useToast } from '@components/ui/Toast';
import Modal from '@components/ui/Modal';
import EmptyState from '@components/ui/EmptyState';
import { Pagination } from '@components/repository/Items';
import DownloadZip from '@components/repository/DownloadZip';
import { branchNameProblem } from '@components/repository/BranchMenu';

/* ------------------------------------------------------------------ shared */

const encRef = (s: string) => s.split('/').map(encodeURIComponent).join('/');
const dayLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function useRepo(owner?: string, repo?: string) {
  const { data } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });
  const repository = data?.repository as Repository | undefined;
  const canWrite = !!(data?.permissions as RepoPermissions | undefined)?.canWrite;
  return { repository, canWrite };
}

/** Releases | Tags switch shared by both pages. */
const ReleaseNav: React.FC<{ owner: string; repo: string; current: 'releases' | 'tags'; tagCount?: number }> = ({ owner, repo, current, tagCount }) => (
  <nav aria-label="Releases and tags" className="flex items-center gap-1">
    {(['releases', 'tags'] as const).map((k) => (
      <Link
        key={k}
        to={`/${owner}/${repo}/${k}`}
        aria-current={current === k ? 'page' : undefined}
        className={cn('btn-ghost h-8 px-2.5', current === k && 'text-fg font-semibold bg-canvas-subtle')}
      >
        {k === 'releases' ? <Package className="w-4 h-4" /> : <Tag className="w-4 h-4" />}
        {k === 'releases' ? 'Releases' : 'Tags'}
        {k === 'tags' && tagCount !== undefined && <span className="tabular text-fg-muted font-normal">{tagCount}</span>}
      </Link>
    ))}
  </nav>
);

const ReleaseBadges: React.FC<{ r: ReleaseInfo }> = ({ r }) => (
  <>
    {r.isDraft && <span className="badge-warning">Draft</span>}
    {r.isPrerelease && <span className="badge-default">Pre-release</span>}
    {r.isLatest && <span className="badge-success">Latest</span>}
  </>
);

function useDeleteRelease(owner: string, repo: string, onDone?: () => void) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (tag: string) => reposApi.deleteRelease(owner, repo, tag),
    onSuccess: (_r, tag) => {
      queryClient.invalidateQueries({ queryKey: ['releases', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['tags', owner, repo] });
      queryClient.removeQueries({ queryKey: ['release', owner, repo, tag] });
      toast.success(`Deleted the release for ${tag}. The tag is still there.`);
      onDone?.();
    },
    onError: (err) => toast.error(getApiError(err)),
  });
}

const DeleteReleaseModal: React.FC<{ tag: string | null; pending: boolean; onCancel: () => void; onConfirm: (tag: string) => void }> = ({ tag, pending, onCancel, onConfirm }) => (
  <Modal isOpen={!!tag} onClose={() => !pending && onCancel()} title="Delete release?" size="sm">
    <div className="px-5 py-4">
      {tag && (
        <>
          <p className="text-sm text-fg-muted mb-5">
            The release notes for <span className="font-mono text-[13px] text-fg">{tag}</span> will be deleted. The tag and its files stay, so you can publish a new release for it later. This can't be undone.
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={onCancel} disabled={pending}>Cancel</button>
            <button className="btn-danger" onClick={() => onConfirm(tag)} disabled={pending}>
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete release
            </button>
          </div>
        </>
      )}
    </div>
  </Modal>
);

/** One release: a meta rail on the left (wide screens), the notes on the right. */
const ReleaseCard: React.FC<{ r: ReleaseInfo; owner: string; repo: string; canWrite: boolean; onDelete: (tag: string) => void; headingLink?: boolean }> = ({
  r, owner, repo, canWrite, onDelete, headingLink = true,
}) => {
  const when = r.publishedAt ?? r.createdAt;
  const releaseHref = `/${owner}/${repo}/releases/tag/${encRef(r.tagName)}`;
  return (
    <article className="grid gap-3 md:grid-cols-[10rem_minmax(0,1fr)] md:gap-6" aria-labelledby={`release-${r._id}`}>
      <aside className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-fg-muted md:flex-col md:items-start md:pt-4">
        <time dateTime={when} className="text-fg font-semibold" title={new Date(when).toLocaleString()}>
          {r.publishedAt ? dayLabel(r.publishedAt) : 'Not published'}
        </time>
        <Link to={refUrl(owner, repo, 'tree', r.tagName)} className="inline-flex items-center gap-1.5 min-w-0 text-fg-muted hover:text-accent-fg">
          <Tag className="w-3.5 h-3.5 shrink-0" aria-hidden /><span className="font-mono text-[13px] truncate">{r.tagName}</span>
        </Link>
        {r.tag && (
          <Link to={`/${owner}/${repo}/commit/${r.tag.commitSha}`} className="inline-flex items-center gap-1.5 text-fg-muted hover:text-accent-fg">
            <GitCommitHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden /><span className="font-mono text-[13px]">{r.tag.shortSha}</span>
          </Link>
        )}
      </aside>

      <div className="card min-w-0">
        <header className="flex flex-wrap items-start gap-x-3 gap-y-2 px-5 pt-4">
          <h2 id={`release-${r._id}`} className="content-title text-xl mr-1 min-w-0 break-words">
            {headingLink ? <Link to={releaseHref} className="text-fg hover:text-accent-fg">{r.name || r.tagName}</Link> : r.name || r.tagName}
          </h2>
          <div className="flex flex-wrap items-center gap-1.5 pt-1"><ReleaseBadges r={r} /></div>
          {canWrite && (
            <div className="ml-auto flex gap-1">
              <Link to={`/${owner}/${repo}/releases/edit/${encRef(r.tagName)}`} className="btn-ghost btn-sm" aria-label={`Edit release ${r.tagName}`}><Pencil className="w-3.5 h-3.5" /></Link>
              <button className="btn-ghost btn-sm hover:text-danger-fg" aria-label={`Delete release ${r.tagName}`} onClick={() => onDelete(r.tagName)}><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </header>
        <p className="px-5 mt-1.5 text-sm text-fg-muted">
          <Link to={`/${r.author.username}`} className="inline-flex items-center gap-1.5 font-semibold text-fg hover:text-accent-fg align-bottom">
            <img src={getAvatarUrl(r.author.avatar, r.author.username)} alt="" className="w-4 h-4 avatar" />{r.author.username}
          </Link>{' '}
          {r.isDraft ? 'drafted this' : 'released this'} {timeAgo(when)}
          {r.tag?.branch && <> from <span className="font-mono text-[13px]">{r.tag.branch}</span></>}
        </p>
        <div className="px-5 py-4 prose-gitforge">
          {r.body.trim() ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{r.body}</ReactMarkdown> : <p className="text-fg-muted italic">No release notes.</p>}
        </div>
        <footer className="border-t border-border-muted px-5 py-3 flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-fg-subtle mr-auto">Source code</span>
          <DownloadZip owner={owner} repo={repo} refName={r.tagName} className="btn-sm" label="Download ZIP" />
          <Link to={refUrl(owner, repo, 'tree', r.tagName)} className="btn-ghost btn-sm">Browse files</Link>
        </footer>
      </div>
    </article>
  );
};

/* ------------------------------------------------------------------ list */

export const ReleasesPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const { repository, canWrite } = useRepo(owner, repo);
  const [deleting, setDeleting] = useState<string | null>(null);
  const remove = useDeleteRelease(owner!, repo!, () => setDeleting(null));

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['releases', owner, repo, page, canWrite],
    queryFn: () => reposApi.listReleases(owner!, repo!, page).then((r) => ({ releases: r.data.data.releases as ReleaseInfo[], meta: r.data.meta })),
    enabled: !!owner && !!repo,
  });

  return (
    <div className="page-container py-6 max-w-5xl">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="page-title mr-auto">Releases</h1>
        <ReleaseNav owner={owner!} repo={repo!} current="releases" tagCount={repository?.tags?.length} />
        {canWrite && <Link to={`/${owner}/${repo}/releases/new`} className="btn-primary"><Plus className="w-4 h-4" /> New release</Link>}
      </div>

      {isLoading ? (
        <div className="space-y-6" aria-busy="true">
          {[0, 1].map((i) => <div key={i} className="card p-5"><div className="skeleton h-6 w-48 mb-4" /><div className="skeleton h-3 w-full mb-2" /><div className="skeleton h-3 w-2/3" /></div>)}
        </div>
      ) : isError ? (
        <div className="card p-6 text-center" role="alert">
          <p className="text-fg-muted mb-3">Couldn't load the releases.</p>
          <button className="btn-secondary" onClick={() => refetch()}>Try again</button>
        </div>
      ) : data!.releases.length === 0 ? (
        <EmptyState
          icon={<Package className="w-5 h-5" />}
          title="No releases yet"
          description={canWrite
            ? 'A release marks a version people can use: it freezes the files on a tag, with notes on what changed and a download.'
            : 'Nobody has published a release of this repository yet.'}
          action={canWrite ? { label: 'Draft a release', href: `/${owner}/${repo}/releases/new` } : undefined}
        />
      ) : (
        <>
          <div className="space-y-8">
            {data!.releases.map((r) => <ReleaseCard key={r._id} r={r} owner={owner!} repo={repo!} canWrite={canWrite} onDelete={setDeleting} />)}
          </div>
          <Pagination page={page} totalPages={data!.meta?.totalPages ?? 1} onChange={(p) => setParams(p === 1 ? {} : { page: String(p) })} />
        </>
      )}

      <DeleteReleaseModal tag={deleting} pending={remove.isPending} onCancel={() => setDeleting(null)} onConfirm={(t) => remove.mutate(t)} />
    </div>
  );
};

/* ------------------------------------------------------------------ one release */

export const ReleasePage: React.FC = () => {
  const { owner, repo, '*': splat } = useParams<{ owner: string; repo: string; '*': string }>();
  const tag = decodeURIComponent(splat ?? '');
  const navigate = useNavigate();
  const { canWrite } = useRepo(owner, repo);
  const [deleting, setDeleting] = useState<string | null>(null);
  const remove = useDeleteRelease(owner!, repo!, () => navigate(`/${owner}/${repo}/releases`));

  const { data: release, isLoading, isError } = useQuery({
    queryKey: ['release', owner, repo, tag],
    queryFn: () => reposApi.getRelease(owner!, repo!, tag).then((r) => r.data.data.release as ReleaseInfo),
    enabled: !!owner && !!repo && !!tag,
    retry: false,
  });

  return (
    <div className="page-container py-6 max-w-5xl">
      <Link to={`/${owner}/${repo}/releases`} className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-accent-fg mb-4">
        <ArrowLeft className="w-4 h-4" /> All releases
      </Link>
      {isLoading ? (
        <div className="card p-5" aria-busy="true"><div className="skeleton h-6 w-48 mb-4" /><div className="skeleton h-3 w-full" /></div>
      ) : isError || !release ? (
        <EmptyState title="Release not found" description={<>There's no published release for <span className="font-mono">{tag}</span>. It may have been deleted.</>} action={{ label: 'All releases', href: `/${owner}/${repo}/releases` }} />
      ) : (
        <ReleaseCard r={release} owner={owner!} repo={repo!} canWrite={canWrite} onDelete={setDeleting} headingLink={false} />
      )}
      <DeleteReleaseModal tag={deleting} pending={remove.isPending} onCancel={() => setDeleting(null)} onConfirm={(t) => remove.mutate(t)} />
    </div>
  );
};

/* ------------------------------------------------------------------ tags */

const NewTagForm: React.FC<{ owner: string; repo: string; repository: Repository; onDone: () => void }> = ({ owner, repo, repository, onDone }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');
  const [branch, setBranch] = useState(repository.defaultBranch);
  const [message, setMessage] = useState('');
  const trimmed = name.trim();
  const taken = repository.tags?.some((t) => t.name === trimmed) ? 'A tag with this name already exists'
    : repository.branches.includes(trimmed) ? 'A branch already has this name' : null;
  const problem = trimmed ? taken ?? branchNameProblem(trimmed)?.replace('branch', 'tag') ?? null : null;

  const create = useMutation({
    mutationFn: () => reposApi.createTag(owner, repo, { name: trimmed, branch, message: message.trim() || undefined }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['tags', owner, repo] });
      toast.success(`Tagged ${branch} as ${trimmed}`);
      onDone();
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <form className="card p-4 mb-6 space-y-3" onSubmit={(e) => { e.preventDefault(); if (trimmed && !problem) create.mutate(); }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="tag-name" className="block text-sm font-semibold mb-1.5">Tag name</label>
          <input id="tag-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} className="input font-mono" placeholder="v1.0.0"
            autoComplete="off" spellCheck={false} aria-invalid={!!problem} aria-describedby="tag-name-hint" />
          <p id="tag-name-hint" className={cn('mt-1.5 text-xs', problem ? 'text-danger-fg' : 'text-fg-muted')} aria-live="polite">
            {problem ?? 'Versions usually look like v1.2.0.'}
          </p>
        </div>
        <div>
          <label htmlFor="tag-branch" className="block text-sm font-semibold mb-1.5">Tag the latest commit on</label>
          <select id="tag-branch" value={branch} onChange={(e) => setBranch(e.target.value)} className="input font-mono">
            {repository.branches.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="tag-message" className="block text-sm font-semibold mb-1.5">Message <span className="font-normal text-fg-muted">(optional)</span></label>
        <input id="tag-message" value={message} maxLength={500} onChange={(e) => setMessage(e.target.value)} className="input" placeholder="What this tag marks" />
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn-primary" disabled={!trimmed || !!problem || create.isPending}>
          {create.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Create tag
        </button>
      </div>
    </form>
  );
};

export const TagsPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const { repository, canWrite } = useRepo(owner, repo);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<TagInfo | null>(null);

  const { data: tags, isLoading, isError, refetch } = useQuery({
    queryKey: ['tags', owner, repo],
    queryFn: () => reposApi.listTags(owner!, repo!).then((r) => r.data.data.tags as TagInfo[]),
    enabled: !!owner && !!repo,
  });

  const remove = useMutation({
    mutationFn: (t: TagInfo) => reposApi.deleteTag(owner!, repo!, t.name),
    onSuccess: (_r, t) => {
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
      queryClient.invalidateQueries({ queryKey: ['tags', owner, repo] });
      toast.success(`Deleted tag ${t.name}`);
    },
    onError: (err) => toast.error(getApiError(err)),
  });

  return (
    <div className="page-container py-6 max-w-5xl">
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="page-title mr-auto">Tags</h1>
        <ReleaseNav owner={owner!} repo={repo!} current="tags" tagCount={tags?.length} />
        {canWrite && !creating && repository && <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="w-4 h-4" /> New tag</button>}
      </div>

      {creating && repository && <NewTagForm owner={owner!} repo={repo!} repository={repository} onDone={() => setCreating(false)} />}

      {isLoading ? (
        <div className="card divide-y divide-border-muted" aria-busy="true">
          {[0, 1, 2].map((i) => <div key={i} className="px-4 py-4"><div className="skeleton h-4 w-32 mb-2" /><div className="skeleton h-3 w-64" /></div>)}
        </div>
      ) : isError ? (
        <div className="card p-6 text-center" role="alert">
          <p className="text-fg-muted mb-3">Couldn't load the tags.</p>
          <button className="btn-secondary" onClick={() => refetch()}>Try again</button>
        </div>
      ) : tags!.length === 0 ? (
        <EmptyState
          icon={<Tag className="w-5 h-5" />}
          title="No tags yet"
          description={canWrite ? 'A tag names one moment in a branch, like v1.0.0, and keeps a copy of its files you can browse and download.' : 'Nobody has tagged this repository yet.'}
          action={canWrite && !creating ? { label: 'New tag', onClick: () => setCreating(true) } : undefined}
        />
      ) : (
        <ul className="card divide-y divide-border-muted" aria-label="Tags">
          {tags!.map((t) => (
            <li key={t.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
              <div className="min-w-0 mr-auto">
                <Link to={refUrl(owner!, repo!, 'tree', t.name)} className="inline-flex items-center gap-2 font-semibold text-fg hover:text-accent-fg">
                  <Tag className="w-4 h-4 text-fg-muted shrink-0" aria-hidden /><span className="font-mono text-[14px] break-all">{t.name}</span>
                </Link>
                {t.message && <p className="mt-1 text-sm text-fg-muted">{t.message}</p>}
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
                  <time dateTime={t.createdAt} title={new Date(t.createdAt).toLocaleString()}>{timeAgo(t.createdAt)}</time>
                  {t.branch && <><span aria-hidden>·</span><span>from <span className="font-mono">{t.branch}</span></span></>}
                  <span aria-hidden>·</span>
                  <Link to={`/${owner}/${repo}/commit/${t.commit.sha}`} className="font-mono text-fg-muted hover:text-accent-fg">{t.commit.shortSha}</Link>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {t.release ? (
                  <Link to={t.release.isDraft ? `/${owner}/${repo}/releases/edit/${encRef(t.name)}` : `/${owner}/${repo}/releases/tag/${encRef(t.name)}`} className="btn-ghost btn-sm">
                    <Package className="w-3.5 h-3.5" /> {t.release.isDraft ? 'Draft release' : 'Release'}
                  </Link>
                ) : canWrite ? (
                  <Link to={`/${owner}/${repo}/releases/new?tag=${encodeURIComponent(t.name)}`} className="btn-ghost btn-sm"><Plus className="w-3.5 h-3.5" /> Create release</Link>
                ) : null}
                <DownloadZip owner={owner!} repo={repo!} refName={t.name} className="btn-sm" label="ZIP" />
                {canWrite && (
                  <button
                    className="btn-ghost btn-sm hover:text-danger-fg disabled:hover:text-fg-subtle"
                    aria-label={`Delete tag ${t.name}`}
                    title={t.release ? 'Delete its release first' : undefined}
                    disabled={!!t.release}
                    onClick={() => setDeleting(t)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={!!deleting} onClose={() => !remove.isPending && setDeleting(null)} title="Delete tag?" size="sm">
        <div className="px-5 py-4">
          {deleting && (
            <>
              <p className="text-sm text-fg-muted mb-5">
                <span className="font-mono text-[13px] text-fg">{deleting.name}</span> and its copy of the files will be removed. The commits stay on their branch. This can't be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button className="btn-ghost" onClick={() => setDeleting(null)} disabled={remove.isPending}>Cancel</button>
                <button className="btn-danger" onClick={() => remove.mutate(deleting)} disabled={remove.isPending}>
                  {remove.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />} Delete tag
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
};

/* ------------------------------------------------------------------ new / edit */

export const ReleaseFormPage: React.FC = () => {
  const { owner, repo, '*': splat } = useParams<{ owner: string; repo: string; '*': string }>();
  const editingTag = splat ? decodeURIComponent(splat) : null;
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { repository, canWrite } = useRepo(owner, repo);

  const { data: existing, isLoading: loadingExisting, isError: existingError } = useQuery({
    queryKey: ['release', owner, repo, editingTag],
    queryFn: () => reposApi.getRelease(owner!, repo!, editingTag!).then((r) => r.data.data.release as ReleaseInfo),
    enabled: !!editingTag && !!owner && !!repo,
    retry: false,
  });

  if (editingTag && loadingExisting) {
    return <div className="page-container py-6 max-w-3xl"><div className="card p-5" aria-busy="true"><div className="skeleton h-6 w-48 mb-4" /><div className="skeleton h-24 w-full" /></div></div>;
  }
  if (editingTag && (existingError || !existing)) {
    return <div className="page-container py-6 max-w-3xl"><EmptyState title="Release not found" action={{ label: 'All releases', href: `/${owner}/${repo}/releases` }} /></div>;
  }
  if (!repository) return null;
  if (!canWrite) {
    return <div className="page-container py-6 max-w-3xl"><EmptyState title="You can't publish releases here" description="Releases need write access to this repository." /></div>;
  }

  const done = (tag: string, draft: boolean) => {
    queryClient.invalidateQueries({ queryKey: ['releases', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['release', owner, repo, tag] });
    queryClient.invalidateQueries({ queryKey: ['tags', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['repo', owner, repo] });
    queryClient.invalidateQueries({ queryKey: ['repo-releases-latest', owner, repo] });
    navigate(draft ? `/${owner}/${repo}/releases` : `/${owner}/${repo}/releases/tag/${encRef(tag)}`);
  };

  return (
    <ReleaseForm
      key={existing?._id ?? 'new'}
      owner={owner!}
      repo={repo!}
      repository={repository}
      existing={existing}
      initialTag={params.get('tag') ?? ''}
      onSaved={(tag, draft) => {
        toast.success(draft ? 'Draft saved' : editingTag && !existing?.isDraft ? 'Release saved' : `Published ${tag}`);
        done(tag, draft);
      }}
    />
  );
};

const ReleaseForm: React.FC<{
  owner: string; repo: string; repository: Repository; existing?: ReleaseInfo; initialTag: string;
  onSaved: (tag: string, draft: boolean) => void;
}> = ({ owner, repo, repository, existing, initialTag, onSaved }) => {
  const toast = useToast();
  const [tagName, setTagName] = useState(existing?.tagName ?? initialTag);
  const [target, setTarget] = useState(repository.defaultBranch);
  const [name, setName] = useState(existing?.name ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [prerelease, setPrerelease] = useState(existing?.isPrerelease ?? false);
  const [preview, setPreview] = useState(false);

  const trimmed = tagName.trim();
  const existingTag = repository.tags?.find((t) => t.name === trimmed);
  const tagProblem = existing ? null
    : !trimmed ? null
    : repository.branches.includes(trimmed) ? 'A branch already has this name. Pick another tag name.'
    : existingTag ? null
    : branchNameProblem(trimmed)?.replace('branch', 'tag') ?? null;

  const save = useMutation({
    mutationFn: (draft: boolean): Promise<unknown> => {
      const data: ReleaseDraft = { name: name.trim(), body, prerelease, draft };
      return existing
        ? reposApi.updateRelease(owner, repo, existing.tagName, data)
        : reposApi.createRelease(owner, repo, { ...data, tagName: trimmed, ...(!existingTag && { target }) });
    },
    onSuccess: (_r, draft) => onSaved(existing?.tagName ?? trimmed, draft),
    onError: (err) => toast.error(getApiError(err)),
  });

  const canSubmit = !!trimmed && !tagProblem && !save.isPending;
  const isPublished = !!existing && !existing.isDraft;

  return (
    <div className="page-container py-6 max-w-3xl">
      <Link to={`/${owner}/${repo}/releases`} className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-accent-fg mb-4">
        <ArrowLeft className="w-4 h-4" /> All releases
      </Link>
      <h1 className="page-title mb-6">{existing ? `Edit ${existing.tagName}` : 'New release'}</h1>

      <form className="card p-5 space-y-5" onSubmit={(e) => { e.preventDefault(); /* Enter never publishes by accident; only an explicit button does. */ if (canSubmit && isPublished) save.mutate(false); }}>
        {existing ? (
          <p className="text-sm text-fg-muted flex items-center gap-2">
            <Tag className="w-4 h-4" aria-hidden /> Tag <span className="font-mono text-[13px] text-fg">{existing.tagName}</span>
            {existing.tag?.branch && <> · from <span className="font-mono text-[13px]">{existing.tag.branch}</span></>}
          </p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="release-tag" className="block text-sm font-semibold mb-1.5">Tag</label>
              <input id="release-tag" list="release-tag-options" value={tagName} onChange={(e) => setTagName(e.target.value)} className="input font-mono"
                placeholder="v1.0.0" autoComplete="off" spellCheck={false} autoFocus={!initialTag} aria-invalid={!!tagProblem} aria-describedby="release-tag-hint" />
              <datalist id="release-tag-options">
                {repository.tags?.map((t) => <option key={t.name} value={t.name} />)}
              </datalist>
              <p id="release-tag-hint" className={cn('mt-1.5 text-xs', tagProblem ? 'text-danger-fg' : 'text-fg-muted')} aria-live="polite">
                {tagProblem ?? (existingTag
                  ? <>Existing tag{existingTag.branch && <>, cut from <span className="font-mono">{existingTag.branch}</span></>} at <span className="font-mono">{existingTag.commitSha.slice(0, 7)}</span>.</>
                  : trimmed ? 'A new tag, created when you publish or save.' : 'Pick an existing tag or type a new one.')}
              </p>
            </div>
            {!existingTag && (
              <div>
                <label htmlFor="release-target" className="block text-sm font-semibold mb-1.5">From the latest commit on</label>
                <select id="release-target" value={target} onChange={(e) => setTarget(e.target.value)} className="input font-mono">
                  {repository.branches.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
            )}
          </div>
        )}

        <div>
          <label htmlFor="release-name" className="block text-sm font-semibold mb-1.5">Title <span className="font-normal text-fg-muted">(optional, defaults to the tag)</span></label>
          <input id="release-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} className="input" placeholder={trimmed || 'v1.0.0'} />
        </div>

        <div>
          <div className="flex items-end justify-between mb-1.5">
            <label htmlFor="release-body" className="block text-sm font-semibold">Release notes</label>
            <div role="tablist" aria-label="Notes view" className="flex gap-1">
              <button type="button" role="tab" aria-selected={!preview} onClick={() => setPreview(false)} className={cn('btn-ghost h-7 px-2 text-xs', !preview && 'text-fg font-semibold bg-canvas-subtle')}>Write</button>
              <button type="button" role="tab" aria-selected={preview} onClick={() => setPreview(true)} className={cn('btn-ghost h-7 px-2 text-xs', preview && 'text-fg font-semibold bg-canvas-subtle')}>Preview</button>
            </div>
          </div>
          {preview ? (
            <div className="min-h-[12rem] rounded-md border border-border px-4 py-3 prose-gitforge">
              {body.trim() ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown> : <p className="text-fg-muted italic">Nothing to preview.</p>}
            </div>
          ) : (
            <textarea id="release-body" value={body} onChange={(e) => setBody(e.target.value)} rows={10} maxLength={65536}
              className="input h-auto py-2 font-mono text-[13px] leading-relaxed" placeholder={'## What changed\n\n- '} />
          )}
          <p className="mt-1.5 text-xs text-fg-muted">Markdown works here.</p>
        </div>

        <label className="flex items-start gap-2.5 text-sm cursor-pointer">
          <input type="checkbox" checked={prerelease} onChange={(e) => setPrerelease(e.target.checked)} className="mt-0.5 w-4 h-4 rounded accent-accent-emphasis" />
          <span>
            <span className="font-semibold">This is a pre-release</span>
            <span className="block text-fg-muted">It won't be marked Latest. Use it for betas and release candidates.</span>
          </span>
        </label>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border-muted -mx-5 px-5 pt-4">
          {isPublished ? (
            <button type="button" className="btn-primary" disabled={!canSubmit} onClick={() => save.mutate(false)}>
              {save.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Save changes
            </button>
          ) : (
            <>
              <button type="button" className="btn-secondary" disabled={!canSubmit} onClick={() => save.mutate(true)}>
                {save.isPending && save.variables === true && <Loader2 className="w-4 h-4 animate-spin" />} Save draft
              </button>
              <button type="button" className="btn-primary" disabled={!canSubmit} onClick={() => save.mutate(false)}>
                {save.isPending && save.variables === false && <Loader2 className="w-4 h-4 animate-spin" />} Publish release
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
};

export default ReleasesPage;
