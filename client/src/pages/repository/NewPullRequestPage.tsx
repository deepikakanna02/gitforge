import React, { useState } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { GitPullRequest, ArrowLeft, GitMerge, Send, AlertCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import { pullsApi, reposApi, getApiError } from '@services/api';
import { Comparison } from '@/types';
import DiffView from '@components/repository/DiffView';
import CommitList from '@components/repository/CommitList';

const NewPullRequestPage: React.FC = () => {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [head, setHead] = useState('');
  const [base, setBase] = useState('main');
  const [isDraft, setIsDraft] = useState(false);
  const [error, setError] = useState('');

  // Fetch repository info to get available branches
  const { data: repoData } = useQuery({
    queryKey: ['repo', owner, repo],
    queryFn: () => reposApi.getByFullName(owner!, repo!).then((r) => r.data.data),
    enabled: !!owner && !!repo,
  });

  const repository = repoData?.repository;
  const branches: string[] = React.useMemo(() => repository?.branches || ['main'], [repository?.branches]);

  // Pick the branches once per repository, when it loads. A later refetch (a push, a new
  // branch) must not overwrite what the person has already chosen.
  const pickedFor = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (repository && pickedFor.current !== repository._id) {
      pickedFor.current = repository._id;
      const wantBase = params.get('base');
      const wantHead = params.get('head');
      setBase(wantBase && branches.includes(wantBase) ? wantBase : repository.defaultBranch || 'main');
      // Use the branch named in the link, or suggest a non-default branch.
      const nonDefault = branches.find((b) => b !== repository.defaultBranch);
      const pick = wantHead && branches.includes(wantHead) ? wantHead : nonDefault;
      if (pick) setHead(pick);
    }
  }, [repository, branches, params]);

  const ready = !!head && head !== base;
  const { data: cmp, isFetching: comparing, isError: compareFailed } = useQuery({
    queryKey: ['compare', owner, repo, base, head],
    queryFn: () => reposApi.compare(owner!, repo!, base, head).then((r) => r.data.data.comparison as Comparison),
    enabled: !!owner && !!repo && ready,
    staleTime: 10_000,
  });
  const nothingToMerge = !!cmp && cmp.changedFiles === 0;

  const createMutation = useMutation({
    mutationFn: () =>
      pullsApi.create(owner!, repo!, {
        title: title.trim(),
        body: body.trim(),
        head,
        base,
        isDraft,
      }),
    onSuccess: (res) => {
      const number = res.data?.data?.pullRequest?.number;
      if (number) {
        navigate(`/${owner}/${repo}/pull/${number}`);
      } else {
        navigate(`/${owner}/${repo}/pull`);
      }
    },
    onError: (err) => {
      setError(getApiError(err));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!title.trim()) {
      setError('Pull request title is required');
      return;
    }
    if (title.trim().length > 256) {
      setError('Title must be 256 characters or less');
      return;
    }
    if (!head) {
      setError('Please select the branch you want to merge from');
      return;
    }
    if (head === base) {
      setError('The head and base branches must be different');
      return;
    }

    createMutation.mutate();
  };

  return (
    <div className="page-container py-8 max-w-5xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 mb-6 text-sm">
        <Link to={`/${owner}/${repo}/pull`} className="flex items-center gap-1.5 text-fg-muted hover:text-accent-fg transition-colors">
          <ArrowLeft className="w-4 h-4" />
          Back to Pull Requests
        </Link>
        <span className="text-fg-muted">/</span>
        <span className="text-fg font-medium">New Pull Request</span>
      </div>

      <div
        className="card p-6"
      >
        <div className="flex items-center gap-3 mb-6">
          <GitPullRequest className="w-5 h-5 text-success-fg" />
          <h1 className="display-title text-[1.6rem]">Open a new pull request</h1>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Branch comparison */}
          <div className="card p-4 bg-canvas-subtle">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex-1 min-w-32">
                <label htmlFor="pr-base" className="block text-xs font-medium text-fg-muted mb-1">
                  Base branch (merge into)
                </label>
                <select
                  id="pr-base"
                  value={base}
                  onChange={(e) => setBase(e.target.value)}
                  className="input w-full text-sm"
                >
                  {branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>

              <GitMerge className="w-5 h-5 text-fg-muted shrink-0 mt-4" />

              <div className="flex-1 min-w-32">
                <label htmlFor="pr-head" className="block text-xs font-medium text-fg-muted mb-1">
                  Compare branch (from)
                </label>
                <select
                  id="pr-head"
                  value={head}
                  onChange={(e) => setHead(e.target.value)}
                  className="input w-full text-sm"
                >
                  <option value="">Select branch…</option>
                  {branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
            </div>
            {ready && (
              <p className="mt-3 text-sm flex items-center gap-2" aria-live="polite">
                {comparing && !cmp ? <span className="text-fg-muted">Comparing branches…</span>
                  : compareFailed ? <span className="text-danger-fg">Couldn't compare these branches.</span>
                  : nothingToMerge ? <><AlertCircle className="w-4 h-4 text-fg-muted" /> <span className="text-fg-muted">There's nothing to merge: <code>{head}</code> has no changes compared to <code>{base}</code>.</span></>
                  : cmp && cmp.conflicts.length > 0 ? <><AlertTriangle className="w-4 h-4 text-warning-fg" /> <span><span className="font-semibold text-warning-fg">Can't merge automatically.</span> <span className="text-fg-muted">{cmp.conflicts.length} {cmp.conflicts.length === 1 ? 'file was' : 'files were'} changed on both branches. You can still open the pull request.</span></span></>
                  : cmp ? <><CheckCircle2 className="w-4 h-4 text-success-fg" /> <span><span className="font-semibold text-success-fg">Able to merge.</span> <span className="text-fg-muted">These branches can be merged automatically.</span></span></>
                  : null}
              </p>
            )}
          </div>

          {/* Title */}
          <div>
            <label htmlFor="pr-title" className="block text-sm font-medium text-fg mb-1.5">
              Title <span className="text-danger-fg">*</span>
            </label>
            <input
              id="pr-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Pull request title"
              maxLength={256}
              required
              className="input w-full"
              autoFocus
            />
            <p className="mt-1 text-xs text-fg-subtle text-right">{title.length}/256</p>
          </div>

          {/* Body */}
          <div>
            <label htmlFor="pr-body" className="block text-sm font-medium text-fg mb-1.5">
              Description
            </label>
            <textarea
              id="pr-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Describe the changes in this pull request. Markdown is supported."
              rows={10}
              className="input w-full resize-y font-mono text-sm"
            />
          </div>

          {/* Draft toggle */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isDraft}
              onChange={(e) => setIsDraft(e.target.checked)}
              className="w-4 h-4 rounded border-border accent-accent-fg"
            />
            <div>
              <span className="text-sm font-medium text-fg">Draft pull request</span>
              <p className="text-xs text-fg-muted">Draft PRs cannot be merged until marked as ready.</p>
            </div>
          </label>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-danger-subtle border border-danger-muted text-danger-fg text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Link
              to={`/${owner}/${repo}/pull`}
              className="btn-secondary btn"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={createMutation.isPending || !title.trim() || !ready || nothingToMerge}
              className="btn-primary btn flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              {isDraft
                ? createMutation.isPending ? 'Creating draft…' : 'Create draft PR'
                : createMutation.isPending ? 'Creating…' : 'Create pull request'
              }
            </button>
          </div>
        </form>
      </div>

      {cmp && cmp.changedFiles > 0 && (
        <section aria-labelledby="compare-title" className="mt-10 space-y-8">
          <h2 id="compare-title" className="display-title text-2xl">
            Comparing <span className="normal-case font-mono text-[0.8em]">{base}</span> ← <span className="normal-case font-mono text-[0.8em]">{head}</span>
          </h2>
          {cmp.commits.length > 0 && <CommitList commits={cmp.commits} owner={owner!} repo={repo!} />}
          <DiffView
            files={cmp.files}
            fileHref={(path) => `/${owner}/${repo}/blob/${head}/${path}`}
            notice={cmp.conflicts.length > 0 ? (
              <p className="text-sm text-fg-muted">Files marked <span className="text-warning-fg font-semibold">changed on both branches</span> are shown against <code>{base}</code> as it is now.</p>
            ) : undefined}
          />
        </section>
      )}
    </div>
  );
};

export default NewPullRequestPage;
