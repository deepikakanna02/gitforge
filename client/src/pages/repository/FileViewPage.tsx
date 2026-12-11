import React, { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Copy, Check, Pencil, Trash2, File as FileIcon } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
// The light build plus only the grammars prismLanguage() can return: the full build bundles
// every Prism language (~300) and made this page's script about 230 kB gzipped.
import SyntaxHighlighter from 'react-syntax-highlighter/dist/esm/prism-light';
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript';
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript';
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python';
import java from 'react-syntax-highlighter/dist/esm/languages/prism/java';
import go from 'react-syntax-highlighter/dist/esm/languages/prism/go';
import rust from 'react-syntax-highlighter/dist/esm/languages/prism/rust';
import ruby from 'react-syntax-highlighter/dist/esm/languages/prism/ruby';
import php from 'react-syntax-highlighter/dist/esm/languages/prism/php';
import csharp from 'react-syntax-highlighter/dist/esm/languages/prism/csharp';
import cpp from 'react-syntax-highlighter/dist/esm/languages/prism/cpp';
import c from 'react-syntax-highlighter/dist/esm/languages/prism/c';
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css';
import scss from 'react-syntax-highlighter/dist/esm/languages/prism/scss';
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup';
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json';
import yaml from 'react-syntax-highlighter/dist/esm/languages/prism/yaml';
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown';
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash';
import sql from 'react-syntax-highlighter/dist/esm/languages/prism/sql';
import kotlin from 'react-syntax-highlighter/dist/esm/languages/prism/kotlin';
import swift from 'react-syntax-highlighter/dist/esm/languages/prism/swift';
import { reposApi, getApiError } from '@services/api';
import { RepoPermissions } from '@/types';
import { splitRef, refUrl, refNames, isTagRef } from '@utils/ref';
import { formatBytes, timeAgo } from '@utils/index';
import PathRail from '@components/brand/PathRail';

/** Map the server's detected language to a Prism grammar name. */
const prismLanguage = (language?: string) =>
  ({
    TypeScript: 'typescript', JavaScript: 'javascript', Python: 'python', Java: 'java', Go: 'go', Rust: 'rust',
    Ruby: 'ruby', PHP: 'php', 'C#': 'csharp', 'C++': 'cpp', C: 'c', CSS: 'css', SCSS: 'scss', HTML: 'markup',
    JSON: 'json', YAML: 'yaml', Markdown: 'markdown', Shell: 'bash', SQL: 'sql', Kotlin: 'kotlin', Swift: 'swift',
  } as Record<string, string>)[language ?? ''] ?? 'text';

for (const [name, grammar] of Object.entries({ typescript, javascript, python, java, go, rust, ruby, php, csharp, cpp, c, css, scss, markup, json, yaml, markdown, bash, sql, kotlin, swift })) SyntaxHighlighter.registerLanguage(name, grammar);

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
  const { branch, path } = splitRef(params['*'] || '', refNames(repository), repository?.defaultBranch || 'main');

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
  const onTag = isTagRef(repository, branch);
  // A tag is a frozen snapshot: nothing on it can be edited.
  const canWrite = !!permissions?.canWrite && !repository?.isArchived && !onTag;

  if (repoError || isError) {
    return (
      <div className="page-container py-16 text-center">
        <AlertCircle className="w-12 h-12 text-danger-fg mx-auto mb-3" aria-hidden />
        <h1 className="display-title text-2xl mb-3">File not found</h1>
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
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Link to={refUrl(owner!, repo!, 'tree', branch)} className="badge-default font-mono hover:no-underline">{branch}</Link>
        <PathRail
          label="File path"
          items={[
            { label: repo, to: refUrl(owner!, repo!, 'tree', branch) },
            ...segments.map((s, i) => ({ label: s, to: i < segments.length - 1 ? refUrl(owner!, repo!, 'tree', branch, segments.slice(0, i + 1).join('/')) : undefined })),
          ]}
        />
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 p-3 mb-4 rounded-lg bg-danger-subtle border border-danger-emphasis text-danger-fg text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden /> {error}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 flex-wrap px-4 py-2 border-b border-border bg-canvas-subtle">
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
            className="code-view !m-0 !bg-transparent overflow-auto p-4"
          >
            {body}
          </SyntaxHighlighter>
        )}
      </div>
    </div>
  );
};

export default FileViewPage;
