import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Star, GitFork } from 'lucide-react';
import { reposApi } from '@services/api';
import { Repository } from '@/types';
import HistoryRail from '@components/brand/HistoryRail';
import { formatCount, getLanguageColor, timeAgo } from '@utils/index';

/** Example history shown on the signed-out home page. Labelled as an example in the UI. */
const EXAMPLE = [
  { lane: 0 as const, kind: 'merge' as const, title: 'Merge pull request #12 from feature/search', meta: 'mira · main' },
  { lane: 1 as const, title: 'Highlight matches in results', meta: 'mira · feature/search' },
  { lane: 1 as const, title: 'Add search box to the header', meta: 'mira · feature/search' },
  { lane: 0 as const, title: 'Fix broken link in README', meta: 'jon · main' },
  { lane: 0 as const, title: 'Initial commit', meta: 'jon · main' },
];

const FLOW = [
  { lane: 0 as const, title: 'Share a project', meta: 'Create a repository and add files from the browser.' },
  { lane: 0 as const, title: 'Talk about the work', meta: 'Open issues, label them, and discuss in comments.' },
  { lane: 1 as const, title: 'Branch and propose', meta: 'Edit on a branch, then open a pull request with a real line diff.' },
  { lane: 1 as const, title: 'Review', meta: 'Approve or request changes; everyone sees updates live.' },
  { lane: 0 as const, kind: 'merge' as const, title: 'Merge it back', meta: 'Merges apply the changes and stop on conflicts instead of overwriting.' },
];

const HomePage: React.FC = () => {
  const { data: repos, isLoading } = useQuery({
    queryKey: ['trending-repos', 'weekly', undefined],
    queryFn: () => reposApi.getTrending('weekly').then((r) => (r.data.data?.repositories || []) as Repository[]),
  });

  return (
    <div>
      {/* ─── First viewport ─── */}
      <section className="page-container grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1.1fr_1fr] gap-12 lg:gap-16 items-center pt-14 pb-16 lg:pt-24 lg:pb-24">
        <div>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-[-0.03em] leading-[1.05] text-fg max-w-[14ch]">
            Share a project. Branch it. Merge it back.
          </h1>
          <p className="mt-5 text-md text-fg-muted max-w-[46ch]">
            GitForge is a browser-based home for code, issues and reviews. Keep files on branches, propose changes as pull requests, and review them together in real time.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/signup" className="btn-primary btn-lg">Create an account <ArrowRight className="w-4 h-4" /></Link>
            <Link to="/explore" className="btn-secondary btn-lg">Explore projects</Link>
          </div>
          <p className="mt-6 text-xs text-fg-muted max-w-[52ch]">
            Everything runs in the browser. Git command-line access (<code>git clone</code>, <code>git push</code>) isn't available yet.
          </p>
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-semibold">History of <span className="font-mono text-[13px]">jon/field-notes</span></p>
            <span className="badge-default">Example</span>
          </div>
          <HistoryRail entries={EXAMPLE} branchFrom={3} mergeAt={0} label="Example history: a branch leaves main, gets two commits, and is merged back" />
        </div>
      </section>

      {/* ─── How work flows ─── */}
      <section className="border-t border-border bg-canvas-subtle">
        <div className="page-container grid grid-cols-[minmax(0,1fr)] md:grid-cols-[1fr_1.4fr] gap-10 py-16">
          <div>
            <h2 className="text-2xl font-semibold">How work moves through a project</h2>
            <p className="mt-3 text-fg-muted max-w-[40ch]">
              The same path a team, a class or a solo project takes: from first file to reviewed change.
            </p>
          </div>
          <HistoryRail entries={FLOW} branchFrom={4} mergeAt={1} rowHeight={72} animate={false} className="max-w-xl" label="Steps from sharing a project to merging a change" />
        </div>
      </section>

      {/* ─── Real public projects ─── */}
      <section className="page-container py-16">
        <div className="flex items-end justify-between gap-4 mb-6">
          <h2 className="text-2xl font-semibold">Recently active public projects</h2>
          <Link to="/explore" className="text-sm shrink-0">See all</Link>
        </div>
        {isLoading ? (
          <div className="divide-y divide-border-muted border-y border-border-muted">
            {[0, 1, 2].map((i) => <div key={i} className="py-4"><div className="skeleton h-4 w-48 mb-2" /><div className="skeleton h-3 w-72" /></div>)}
          </div>
        ) : repos && repos.length > 0 ? (
          <ul className="divide-y divide-border-muted border-y border-border-muted">
            {repos.slice(0, 6).map((r) => (
              <li key={r._id} className="py-4 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-6">
                <div className="min-w-0 flex-1">
                  <Link to={`/${r.fullName}`} className="font-semibold">{r.fullName}</Link>
                  {r.description && <p className="text-sm text-fg-muted truncate">{r.description}</p>}
                </div>
                <div className="flex items-center gap-4 text-xs text-fg-muted shrink-0 tabular">
                  {r.language && (
                    <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: getLanguageColor(r.language) }} />{r.language}</span>
                  )}
                  <span className="flex items-center gap-1"><Star className="w-3.5 h-3.5" />{formatCount(r.starsCount)}</span>
                  <span className="flex items-center gap-1"><GitFork className="w-3.5 h-3.5" />{formatCount(r.forksCount)}</span>
                  {r.pushedAt && <span>Updated {timeAgo(r.pushedAt)}</span>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted py-8 border-y border-border-muted">
            No public projects yet. <Link to="/signup">Create an account</Link> and share the first one.
          </p>
        )}
      </section>
    </div>
  );
};

export default HomePage;
