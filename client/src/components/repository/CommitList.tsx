import React from 'react';
import { Link } from 'react-router-dom';
import { GitCommitHorizontal } from 'lucide-react';
import { CommitSummary, User } from '@/types';
import { getAvatarUrl, timeAgo } from '@utils/index';

/** Commits grouped by day, newest first, each linking to its own page. */

const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

const CommitList: React.FC<{ commits: CommitSummary[]; owner: string; repo: string }> = ({ commits, owner, repo }) => {
  const groups: { day: string; items: CommitSummary[] }[] = [];
  for (const c of commits) {
    const day = dayLabel(c.createdAt);
    const g = groups[groups.length - 1];
    if (g && g.day === day) g.items.push(c);
    else groups.push({ day, items: [c] });
  }

  return (
    <ol className="space-y-6">
      {groups.map((g) => (
        <li key={g.day}>
          <h3 className="section-title mb-2 flex items-center gap-2">
            <GitCommitHorizontal className="w-4 h-4" aria-hidden /> Commits on {g.day}
          </h3>
          <ul className="card divide-y divide-border-muted">
            {g.items.map((c) => {
              const user = typeof c.author.user === 'object' ? (c.author.user as User) : null;
              return (
                <li key={c.sha} className="flex items-center gap-3 px-4 py-3">
                  <img src={getAvatarUrl(user?.avatar, user?.username ?? c.author.name)} alt="" className="w-6 h-6 avatar shrink-0" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/${owner}/${repo}/commit/${c.sha}`} className="font-semibold text-fg hover:text-accent-fg block truncate">{c.message}</Link>
                    <p className="text-xs text-fg-muted">
                      {user ? <Link to={`/${user.username}`} className="text-fg-muted hover:text-fg font-medium">{user.username}</Link> : c.author.name}
                      {' '}committed {timeAgo(c.createdAt)}
                    </p>
                  </div>
                  <span className="hidden sm:inline text-xs tabular shrink-0">
                    <span className="text-success-fg">+{c.additions}</span> <span className="text-danger-fg">−{c.deletions}</span>
                  </span>
                  <Link to={`/${owner}/${repo}/commit/${c.sha}`} className="badge-default font-mono shrink-0" aria-label={`Commit ${c.shortSha}`}>{c.shortSha}</Link>
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
};

export default CommitList;
