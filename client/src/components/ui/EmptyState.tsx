import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, GitPullRequest, CircleDot, Bell, Search, Users, Star, Inbox, FolderOpen } from 'lucide-react';
import { cn } from '@utils/index';

type EmptyStatePreset =
  | 'noRepos' | 'noIssues' | 'noPRs' | 'noNotifications'
  | 'noResults' | 'noFollowers' | 'noStars' | 'noActivity' | 'custom';

interface EmptyStateProps {
  preset?: EmptyStatePreset;
  icon?: React.ReactNode;
  title?: string;
  description?: React.ReactNode;
  action?: { label: string; href?: string; onClick?: () => void };
  className?: string;
  compact?: boolean;
}

const ICON = 'w-5 h-5';
const PRESETS: Record<EmptyStatePreset, { icon: React.ReactNode; title: string; description: string }> = {
  noRepos: { icon: <BookOpen className={ICON} />, title: 'No repositories yet', description: 'Repositories you create or join will appear here.' },
  noIssues: { icon: <CircleDot className={ICON} />, title: 'No issues', description: 'Issues track bugs, ideas and tasks. None match right now.' },
  noPRs: { icon: <GitPullRequest className={ICON} />, title: 'No pull requests', description: 'Pull requests propose changes from one branch to another. None match right now.' },
  noNotifications: { icon: <Bell className={ICON} />, title: "You're all caught up", description: 'New activity on your repositories, issues and reviews shows up here.' },
  noResults: { icon: <Search className={ICON} />, title: 'No results', description: 'Try a different word, or remove a filter.' },
  noFollowers: { icon: <Users className={ICON} />, title: 'No followers yet', description: 'People who follow this account appear here.' },
  noStars: { icon: <Star className={ICON} />, title: 'No stars yet', description: 'Star a repository to keep it close; it will be listed here.' },
  noActivity: { icon: <Inbox className={ICON} />, title: 'No recent activity', description: 'Activity from your repositories will appear here.' },
  custom: { icon: <FolderOpen className={ICON} />, title: 'Nothing here yet', description: '' },
};

/**
 * Empty states share one mark: a rail whose next node is still open, holding the
 * context icon. It says "nothing has grown here yet" without clip-art.
 */
const EmptyState: React.FC<EmptyStateProps> = ({ preset = 'custom', icon, title, description, action, className, compact }) => {
  const d = PRESETS[preset];
  return (
    <div className={cn('flex flex-col items-center text-center px-4', compact ? 'py-10' : 'py-16', className)}>
      <div className="relative flex items-center mb-5" aria-hidden>
        <span className="w-2 h-2 rounded-full border-2 border-fg-subtle" />
        <span className="w-10 h-px bg-border" />
        <span className="w-12 h-12 rounded-full border-2 border-dashed border-border flex items-center justify-center text-fg-muted">
          {icon ?? d.icon}
        </span>
      </div>
      <h3 className="text-md font-semibold text-fg mb-1">{title ?? d.title}</h3>
      {(description ?? d.description) && <p className="text-sm text-fg-muted max-w-[42ch]">{description ?? d.description}</p>}
      {action && (
        <div className="mt-5">
          {action.href ? (
            <Link to={action.href} className="btn-primary">{action.label}</Link>
          ) : (
            <button onClick={action.onClick} className="btn-primary">{action.label}</button>
          )}
        </div>
      )}
    </div>
  );
};

export default EmptyState;
