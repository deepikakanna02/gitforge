import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookOpen, GitPullRequest, AlertCircle, Bell,
  Search, Users, Star, Inbox, PackageOpen
} from 'lucide-react';
import { cn } from '@utils/index';

type EmptyStatePreset =
  | 'noRepos' | 'noIssues' | 'noPRs' | 'noNotifications'
  | 'noResults' | 'noFollowers' | 'noStars' | 'noActivity' | 'custom';

interface EmptyStateProps {
  preset?: EmptyStatePreset;
  icon?: React.ReactNode;
  title?: string;
  description?: string;
  action?: { label: string; href?: string; onClick?: () => void };
  className?: string;
}

const PRESETS: Record<EmptyStatePreset, { icon: React.ReactNode; title: string; description: string }> = {
  noRepos: {
    icon: <BookOpen className="w-10 h-10 text-fg-subtle" />,
    title: 'No repositories yet',
    description: 'Create your first repository to start collaborating on code.',
  },
  noIssues: {
    icon: <AlertCircle className="w-10 h-10 text-fg-subtle" />,
    title: 'No issues here!',
    description: 'All issues have been resolved. Create a new one to track bugs or feature requests.',
  },
  noPRs: {
    icon: <GitPullRequest className="w-10 h-10 text-fg-subtle" />,
    title: 'No pull requests',
    description: 'There are no pull requests open right now. Create one to contribute changes.',
  },
  noNotifications: {
    icon: <Bell className="w-10 h-10 text-fg-subtle" />,
    title: "You're all caught up!",
    description: 'No new notifications. Check back later.',
  },
  noResults: {
    icon: <Search className="w-10 h-10 text-fg-subtle" />,
    title: 'No results found',
    description: 'Try adjusting your search query or filters.',
  },
  noFollowers: {
    icon: <Users className="w-10 h-10 text-fg-subtle" />,
    title: 'No followers yet',
    description: 'When people follow this user, they will appear here.',
  },
  noStars: {
    icon: <Star className="w-10 h-10 text-fg-subtle" />,
    title: 'No starred repos',
    description: 'Star repositories to bookmark them for later.',
  },
  noActivity: {
    icon: <Inbox className="w-10 h-10 text-fg-subtle" />,
    title: 'No recent activity',
    description: 'Follow users and watch repositories to see their activity here.',
  },
  custom: {
    icon: <PackageOpen className="w-10 h-10 text-fg-subtle" />,
    title: 'Nothing here',
    description: 'There is nothing to show here yet.',
  },
};

const EmptyState: React.FC<EmptyStateProps> = ({
  preset = 'custom',
  icon,
  title,
  description,
  action,
  className,
}) => {
  const defaults = PRESETS[preset];
  const displayIcon = icon ?? defaults.icon;
  const displayTitle = title ?? defaults.title;
  const displayDesc = description ?? defaults.description;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('flex flex-col items-center justify-center py-16 px-4 text-center', className)}
    >
      <div className="w-20 h-20 rounded-full bg-canvas-subtle border border-border-DEFAULT flex items-center justify-center mb-4">
        {displayIcon}
      </div>
      <h3 className="text-lg font-semibold text-fg-DEFAULT mb-2">{displayTitle}</h3>
      <p className="text-sm text-fg-muted max-w-sm">{displayDesc}</p>
      {action && (
        <div className="mt-5">
          {action.href ? (
            <Link to={action.href} className="btn-primary btn">
              {action.label}
            </Link>
          ) : (
            <button onClick={action.onClick} className="btn-primary btn">
              {action.label}
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default EmptyState;
