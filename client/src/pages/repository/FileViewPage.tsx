import React, { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ChevronRight, Copy, Check, Pencil, Trash2, File as FileIcon } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { reposApi, getApiError } from '@services/api';
import { RepoPermissions } from '@/types';
import { splitRef, refUrl } from '@utils/ref';
import { formatBytes, timeAgo } from '@utils/index';
import { useRepoEvents } from '@/hooks/useRepoEvents';

/** Map the server's detected language to a Prism grammar name. */
const prismLanguage = (language?: string) =>
  ({
    TypeScript: 'typescript', JavaScript: 'javascript', Python: 'python', Java: 'java', Go: 'go', Rust: 'rust',
    Ruby: 'ruby', PHP: 'php', 'C#': 'csharp', 'C++': 'cpp', C: 'c', CSS: 'css', SCSS: 'scss', HTML: 'markup',
    JSON: 'json', YAML: 'yaml', Markdown: 'markdown', Shell: 'bash', SQL: 'sql', Kotlin: 'kotlin', Swift: 'swift',
  } as Record<string, string>)[language ?? ''] ?? 'text';

const FileViewPage: React.FC = () => {
  const params = useParams<{ owner: string; repo: string; '*': string }>();
  const { owner, repo } = params;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [error, setError] = useState('');

  const { data: repoData, isError: repoError } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });
  const repository = repoData?.repository;
  const permissions: RepoPermissions | undefined = repoData?.permissions;
  const { branch, path } = splitRef(params['*'] || '', repository?.branches, repository?.defaultBranch || 'main');
  useRepoEvents(owner, repo, repository?._id);

  const { data: file, isLoading, isError } = useQuery({
    queryKey: ['repo-file', owner, repo, branch, path],
    queryFn: () => reposApi.getFile(owner!, repo!, branch, path).then((r) => r.data.data.file),
    enabled: !!repository && !!path,
    retry: false,
  });

  const deleteMutation = useMutation({
    mutationFn: () => reposApi.deleteFile(owner!, repo!, { path, branch, message: `Delete ${path}`.slice(0, 72) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['repo-files', owner, repo] });
      navigate(refUrl(owner!, repo!, 'tree', branch, path.split('/').slice(0, -1).join('/')));
    },
    onError: (err) => setError(getApiError(err)),
  });

  const segments = path.split('/');
  const isMarkdown = /\.(md|markdown)$/i.test(path);
  const canWrite = !!permissions?.canWrite && !repository?.isArchived;

  if (repoError || isError) {
    return (
      <div className="page-container py-16 text-center">
        <AlertCircle className="w-12 h-12 text-danger-fg mx-auto mb-3" aria-hidden />
        <h1 className="text-2xl font-bold text-fg-DEFAULT mb-2">File not found</h1>
        <p className="text-fg-muted mb-4">
          {path} doesn't exist on {branch}, or you don't have access to this repository.
        </p>
        <Link to={`/${owner}/${repo}`} className="btn-primary btn">Back to repository</Link>
      </div>
    );
  }

  const copy = () => {
    navigator.clipboard?.writeText(file?.content ?? '').then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => undefined);
  };

  // A final newline ends the last line; it does not start a new one.
  const body = (file?.content ?? '').replace(/\n$/, '');
  const lines = body ? body.split('\n').length : 0;

  return (
    <div className="page-container py-6">
      <nav aria-label="File path" className="flex items-center gap-1 text-sm flex-wrap mb-4">
        <Link to={`/${owner}/${repo}`} className="text-accent-fg hover:underline font-semibold">{owner}/{repo}</Link>
        <span className="text-fg-subtle mx-1">@</span>
        <Link to={refUrl(owner!, repo!, 'tree', branch)} className="text-accent-fg hover:underline">{branch}</Link>
        {segments.map((s, i) => (
          <React.Fragment key={i}>
            <ChevronRight className="w-3.5 h-3.5 text-fg-subtle" aria-hidden />
            {i === segments.length - 1
              ? <span className="font-semibold text-fg-DEFAULT" aria-current="page">{s}</span>
              : <Link to={refUrl(owner!, repo!, 'tree', branch, segments.slice(0, i + 1).join('/'))} className="text-accent-fg hover:underline">{s}</Link>}
          </React.Fragment>
        ))}
      </nav>

      {error && (
        <div role="alert" className="flex items-start gap-2 p-3 mb-4 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {error}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-2 border-b border-border-DEFAULT bg-canvas-subtle">
          <div className="flex items-center gap-3 text-xs text-fg-muted">
            <FileIcon className="w-4 h-4" aria-hidden />
            {file ? (
              <>
                <span>{lines} {lines === 1 ? 'line' : 'lines'}</span>
                <span>{formatBytes(file.size)}</span>
                {file.lastCommit?.message && <span className="hidden md:inline truncate max-w-xs">{file.lastCommit.message}</span>}
                {file.updatedAt && <span>{timeAgo(file.updatedAt)}</span>}
              </>
            ) : <span className="skeleton h-3 w-32" />}
          </div>
          <div className="flex items-center gap-2">
            {isMarkdown && (
              <button className="btn-secondary btn-sm" onClick={() => setShowSource((v) => !v)} aria-pressed={showSource}>
                {showSource ? 'Preview' : 'Code'}
              </button>
            )}
            <button className="btn-secondary btn-sm" onClick={copy} aria-label={copied ? 'Copied' : 'Copy contents'} disabled={!file}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
            {canWrite && (
              <>
                <Link to={`/${owner}/${repo}/new/${branch}?path=${encodeURIComponent(path)}`} className="btn-secondary btn-sm" aria-label="Edit file">
                  <Pencil className="w-3.5 h-3.5" />
                </Link>
                <button
                  className="btn-secondary btn-sm text-danger-fg"
                  aria-label="Delete file"
                  disabled={deleteMutation.isPending}
                  onClick={() => {
                    if (window.confirm(`Delete ${path} from ${branch}? This creates a commit removing the file.`)) deleteMutation.mutate();
                  }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {isLoading || !file ? (
          <div className="p-4 space-y-2">{[...Array(8)].map((_, i) => <div key={i} className="skeleton h-4 w-full" />)}</div>
        ) : isMarkdown && !showSource ? (
          <div className="p-6 prose-gitforge">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{file.content}</ReactMarkdown>
          </div>
        ) : file.content === '' ? (
          <p className="p-6 text-sm text-fg-muted">This file is empty.</p>
        ) : (
          <SyntaxHighlighter
            language={prismLanguage(file.language)}
            showLineNumbers
            useInlineStyles={false}
            className="!m-0 text-sm overflow-auto font-mono p-4"
          >
            {body}
          </SyntaxHighlighter>
        )}
      </div>
    </div>
  );
};

export default FileViewPage;
