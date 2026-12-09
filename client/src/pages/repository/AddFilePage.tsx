import React, { useState, useRef, useCallback, useEffect } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, Save, FileCode, AlertCircle, Loader2,
  Upload, FilePlus, X, FileText,
} from 'lucide-react';
import { reposApi, getApiError } from '@services/api';
import { cn } from '@utils/index';

type Mode = 'create' | 'upload';

// Must match the server limit (validators/common.validator.ts MAX_FILE_BYTES).
const MAX_FILE_SIZE_BYTES = 1024 * 1024; // 1 MB

const AddFilePage: React.FC = () => {
  const params = useParams<{ owner: string; repo: string; '*': string }>();
  const { owner, repo } = params;
  // The whole splat is the branch (branch names may contain "/").
  const branch = params['*'] || 'main';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // ?path=a/b.ts edits an existing file; ?dir=src pre-fills the folder for a new one.
  const editPath = searchParams.get('path') || '';
  const dir = searchParams.get('dir') || '';

  const [mode, setMode] = useState<Mode>('create');

  // ── Create-file state ─────────────────────────────────────────────────────
  const [filePath, setFilePath] = useState(editPath || (dir ? `${dir}/` : ''));
  const [content, setContent] = useState('');

  // ── Upload-file state ─────────────────────────────────────────────────────
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadPath, setUploadPath] = useState('');
  const [uploadContent, setUploadContent] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Shared state ──────────────────────────────────────────────────────────
  const [commitMessage, setCommitMessage] = useState('');
  const [commitBranch, setCommitBranch] = useState(branch);
  const [error, setError] = useState('');

  // ── Repo data (branches) ──────────────────────────────────────────────────
  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });

  const repository = repoData?.repository;
  const branches: string[] = repository?.branches || [branch];

  // ── Existing file (edit mode) ─────────────────────────────────────────────
  const { data: existingFile, isLoading: existingLoading } = useQuery({
    queryKey: ['repo-file', owner, repo, branch, editPath],
    queryFn: () => reposApi.getFile(owner!, repo!, branch, editPath).then((r) => r.data.data.file),
    enabled: !!editPath,
  });

  useEffect(() => {
    if (existingFile) {
      setContent(existingFile.content ?? '');
      setCommitMessage((m) => m || `Update ${editPath}`);
    }
  }, [existingFile, editPath]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const handlePathChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const path = e.target.value;
    setFilePath(path);
    if (path && !commitMessage) setCommitMessage(`Create ${path}`);
  };

  /** Text files only for now: storage keeps UTF-8 text, so binaries would be corrupted. */
  const isProbablyBinary = async (file: File): Promise<boolean> => {
    const head = new Uint8Array(await file.slice(0, 8000).arrayBuffer());
    return head.includes(0);
  };

  const readFileAsText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve((e.target?.result as string) ?? '');
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    });

  const processFile = useCallback(async (file: File) => {
    setError('');

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setError('File is too large. The maximum size is 1 MB.');
      return;
    }

    if (await isProbablyBinary(file)) {
      setError("Binary files (images, archives, executables) aren't supported yet. Upload a text file.");
      return;
    }

    try {
      const text = await readFileAsText(file);
      setUploadedFile(file);
      setUploadContent(text);
      // Pre-fill path with the file's name; user can override
      setUploadPath(file.name);
      if (!commitMessage) setCommitMessage(`Upload ${file.name}`);
    } catch {
      setError('Could not read the selected file. Make sure it is a text file.');
    }
  }, [commitMessage]);

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) await processFile(file);
    // Reset the input so the same file can be re-selected
    e.target.value = '';
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processFile(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const clearUpload = () => {
    setUploadedFile(null);
    setUploadPath('');
    setUploadContent('');
    setCommitMessage('');
    setError('');
  };

  // ── Validation ────────────────────────────────────────────────────────────
  const validatePath = (path: string): string | null => {
    if (!path.trim()) return 'File name / path is required';
    if (path.startsWith('/')) return 'Path must not start with /';
    if (path.includes('..')) return 'Path must not contain ..';
    // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
    if (/[<>:"|?*\x00-\x1F]/.test(path)) return 'Path contains invalid characters';
    return null;
  };

  // ── Save mutation ─────────────────────────────────────────────────────────
  const saveMutation = useMutation({
    mutationFn: () => {
      const path = mode === 'create' ? filePath.trim() : uploadPath.trim();
      const fileContent = mode === 'create' ? content : uploadContent;
      const message = commitMessage.trim() || `${mode === 'create' ? 'Create' : 'Upload'} ${path}`;

      return reposApi.createOrUpdateFile(owner!, repo!, {
        path,
        content: fileContent,
        message,
        branch: commitBranch,
      });
    },
    onSuccess: () => {
      const path = mode === 'create' ? filePath.trim() : uploadPath.trim();
      navigate(`/${owner}/${repo}/blob/${commitBranch}/${path}`);
    },
    onError: (err) => {
      setError(getApiError(err));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const path = mode === 'create' ? filePath.trim() : uploadPath.trim();
    const pathError = validatePath(path);
    if (pathError) { setError(pathError); return; }

    if (mode === 'upload' && !uploadedFile) {
      setError('Please select a file to upload');
      return;
    }

    if (!commitMessage.trim()) {
      setError('Commit message is required');
      return;
    }

    if (commitMessage.trim().length > 72) {
      setError('Keep the commit summary to 72 characters or fewer');
      return;
    }

    if (editPath && existingFile && content === existingFile.content && filePath.trim() === editPath) {
      setError('No changes to commit');
      return;
    }

    saveMutation.mutate();
  };

  // ── Active path / name for display ────────────────────────────────────────
  const activePath = mode === 'create' ? filePath : uploadPath;

  return (
    <div className="page-container py-8 max-w-4xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-sm flex-wrap">
        <Link
          to={`/${owner}/${repo}`}
          className="text-fg-muted hover:text-accent-fg transition-colors font-medium"
        >
          {owner}/{repo}
        </Link>
        <span className="text-fg-subtle">/</span>
        <span className="text-fg-DEFAULT font-medium">
          {editPath ? `Edit ${editPath}` : mode === 'create' ? 'Create new file' : 'Upload file'}
        </span>
        {editPath && existingLoading && <Loader2 className="w-4 h-4 animate-spin text-fg-muted" />}
      </div>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        {/* Mode switcher */}
        <div className="flex items-center gap-2 mb-4">
          <button
            type="button"
            onClick={() => { setMode('create'); setError(''); }}
            className={cn(
              'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all',
              mode === 'create'
                ? 'bg-accent-subtle border border-accent-emphasis text-accent-fg'
                : 'btn-secondary btn-sm'
            )}
          >
            <FilePlus className="w-4 h-4" />
            Create new file
          </button>
          <button
            type="button"
            onClick={() => { setMode('upload'); setError(''); }}
            className={cn(
              'flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-all',
              mode === 'upload'
                ? 'bg-accent-subtle border border-accent-emphasis text-accent-fg'
                : 'btn-secondary btn-sm'
            )}
          >
            <Upload className="w-4 h-4" />
            Upload from computer
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <AnimatePresence mode="wait">
            {mode === 'create' ? (
              <motion.div
                key="create"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="space-y-4"
              >
                {/* File path */}
                <div className="card p-4">
                  <div className="flex items-center gap-2">
                    <span className="text-fg-muted text-sm font-mono shrink-0">
                      {owner}/{repo}/
                    </span>
                    <input
                      type="text"
                      value={filePath}
                      onChange={handlePathChange}
                      placeholder="Name your file… (e.g. src/index.ts)"
                      className="input flex-1 font-mono text-sm"
                      autoFocus
                    />
                  </div>
                  <p className="text-xs text-fg-muted mt-1.5">
                    Use <code className="bg-canvas-subtle px-1 rounded">/</code> to create
                    subdirectories (e.g.{' '}
                    <code className="bg-canvas-subtle px-1 rounded">src/utils/helpers.ts</code>)
                  </p>
                </div>

                {/* Content editor */}
                <div className="card overflow-hidden">
                  <div className="flex items-center gap-2 px-4 py-2 border-b border-border-DEFAULT bg-canvas-subtle">
                    <FileCode className="w-4 h-4 text-fg-muted" />
                    <span className="text-sm text-fg-muted font-mono">
                      {filePath || 'new file'}
                    </span>
                  </div>
                  <textarea
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Enter file content here…"
                    rows={22}
                    className="w-full bg-canvas-DEFAULT text-fg-DEFAULT font-mono text-sm p-4 resize-y border-none outline-none"
                    style={{ minHeight: '380px' }}
                    spellCheck={false}
                  />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="upload"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="space-y-4"
              >
                {/* Drop zone or file preview */}
                {!uploadedFile ? (
                  <div
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragLeave={() => setIsDragging(false)}
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      'card p-10 flex flex-col items-center justify-center gap-4 cursor-pointer',
                      'border-2 border-dashed transition-colors',
                      isDragging
                        ? 'border-accent-emphasis bg-accent-subtle'
                        : 'border-border-DEFAULT hover:border-accent-muted hover:bg-canvas-subtle'
                    )}
                  >
                    <Upload className={cn('w-10 h-10', isDragging ? 'text-accent-fg' : 'text-fg-muted')} />
                    <div className="text-center">
                      <p className="font-medium text-fg-DEFAULT">
                        {isDragging ? 'Drop file here' : 'Drag & drop a file here'}
                      </p>
                      <p className="text-sm text-fg-muted mt-1">
                        or{' '}
                        <span className="text-accent-fg hover:underline">
                          click to browse
                        </span>
                      </p>
                    </div>
                    <p className="text-xs text-fg-subtle">
                      Text files only · Max 5 MB
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileInput}
                      accept="text/*,.md,.ts,.tsx,.js,.jsx,.json,.yml,.yaml,.toml,.env,.sh,.py,.rb,.go,.rs,.java,.c,.cpp,.h,.cs,.php,.swift,.kt,.html,.css,.scss,.sql,.graphql,.txt,.csv,.xml"
                    />
                  </div>
                ) : (
                  <div className="card p-4 space-y-3">
                    {/* Selected file info */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-accent-subtle flex items-center justify-center shrink-0">
                          <FileText className="w-5 h-5 text-accent-fg" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-fg-DEFAULT">{uploadedFile.name}</p>
                          <p className="text-xs text-fg-muted">
                            {(uploadedFile.size / 1024).toFixed(1)} KB
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={clearUpload}
                        className="p-1 hover:text-danger-fg text-fg-muted rounded transition-colors"
                        title="Remove selected file"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Destination path */}
                    <div>
                      <label className="block text-xs font-medium text-fg-muted mb-1">
                        Destination path in repository
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-fg-muted text-sm font-mono shrink-0">
                          {owner}/{repo}/
                        </span>
                        <input
                          type="text"
                          value={uploadPath}
                          onChange={(e) => setUploadPath(e.target.value)}
                          placeholder="e.g. docs/readme.md"
                          className="input flex-1 font-mono text-sm"
                        />
                      </div>
                    </div>

                    {/* Preview */}
                    <div>
                      <label className="block text-xs font-medium text-fg-muted mb-1">
                        Content preview
                      </label>
                      <div className="card bg-canvas-subtle p-3 rounded font-mono text-xs text-fg-DEFAULT overflow-auto max-h-48 whitespace-pre">
                        {uploadContent.slice(0, 2000)}
                        {uploadContent.length > 2000 && (
                          <span className="text-fg-muted">
                            {'\n'}… ({uploadContent.length - 2000} more characters)
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="btn-secondary btn-sm"
                    >
                      Choose different file
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      className="hidden"
                      onChange={handleFileInput}
                      accept="text/*,.md,.ts,.tsx,.js,.jsx,.json,.yml,.yaml,.toml,.env,.sh,.py,.rb,.go,.rs,.java,.c,.cpp,.h,.cs,.php,.swift,.kt,.html,.css,.scss,.sql,.graphql,.txt,.csv,.xml"
                    />
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Commit section */}
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-fg-DEFAULT mb-3">Commit changes</h3>
            <div className="space-y-3">
              <div>
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder={`${mode === 'create' ? 'Create' : 'Upload'} ${activePath || 'new file'}`}
                  className="input w-full"
                  maxLength={72}
                />
                <div className="flex justify-between mt-1">
                  <p className="text-xs text-fg-muted">Brief description of your change.</p>
                  <span className="text-xs text-fg-subtle">{commitMessage.length}/72</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <label className="text-sm text-fg-muted whitespace-nowrap">Commit to branch:</label>
                <select
                  value={commitBranch}
                  onChange={(e) => setCommitBranch(e.target.value)}
                  className="input max-w-xs text-sm"
                >
                  {branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-danger-subtle border border-danger-muted text-danger-fg text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3">
            <Link
              to={`/${owner}/${repo}`}
              className="btn-secondary btn flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Cancel
            </Link>
            <button
              type="submit"
              disabled={
                saveMutation.isPending ||
                (mode === 'create' && !filePath.trim()) ||
                (mode === 'upload' && !uploadedFile)
              }
              className="btn-primary btn flex items-center gap-2"
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Committing…
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  Commit {mode === 'create' ? 'new file' : 'uploaded file'}
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};

export default AddFilePage;
