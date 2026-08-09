import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Star, GitFork, BookOpen, Lock, GitBranch, Eye } from 'lucide-react';
import { Repository, User } from '@/types';
import { cn, formatCount, getLanguageColor, timeAgo } from '@utils/index';

interface RepoCardProps {
  repo: Repository;
  variant?: 'default' | 'compact' | 'featured';
  showOwner?: boolean;
  className?: string;
}

const RepoCard: React.FC<RepoCardProps> = ({
  repo,
  variant = 'default',
  showOwner = false,
  className,
}) => {
  const owner = typeof repo.owner === 'object' ? (repo.owner as User) : null;
  const ownerName = owner?.username || (typeof repo.owner === 'string' ? repo.owner : '');

  if (variant === 'compact') {
    return (
      <div className={cn('flex items-center justify-between py-2', className)}>
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-fg-subtle shrink-0" />
          <Link to={`/${repo.fullName}`} className="text-sm font-medium text-accent-fg hover:underline truncate">
            {showOwner ? repo.fullName : repo.name}
          </Link>
          {repo.isPrivate && <Lock className="w-3 h-3 text-fg-subtle shrink-0" />}
        </div>
        <div className="flex items-center gap-3 shrink-0 ml-4">
          {repo.language && (
            <span className="text-xs text-fg-muted flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: getLanguageColor(repo.language) }} />
              {repo.language}
            </span>
          )}
          {repo.starsCount > 0 && (
            <span className="flex items-center gap-1 text-xs text-fg-muted">
              <Star className="w-3 h-3" /> {formatCount(repo.starsCount)}
            </span>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'featured') {
    return (
      <motion.div
        whileHover={{ y: -2, boxShadow: '0 0 0 1px #1f6feb, 0 8px 24px rgba(88,166,255,0.15)' }}
        transition={{ duration: 0.15 }}
        className={cn('card p-5 cursor-pointer group', className)}
      >
        <Link to={`/${repo.fullName}`} className="block no-underline">
          <div className="flex items-start gap-3 mb-3">
            {owner?.avatar && (
              <img src={owner.avatar} alt={ownerName} className="w-8 h-8 rounded-full avatar shrink-0" />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold text-accent-fg group-hover:underline truncate">
                  {showOwner ? repo.fullName : repo.name}
                </span>
                {repo.isPrivate && <Lock className="w-3 h-3 text-fg-subtle shrink-0" />}
              </div>
            </div>
          </div>

          {repo.description && (
            <p className="text-sm text-fg-muted mb-4 line-clamp-2">{repo.description}</p>
          )}

          <div className="flex items-center gap-4 text-xs text-fg-muted">
            {repo.language && (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full" style={{ background: getLanguageColor(repo.language) }} />
                {repo.language}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Star className="w-3.5 h-3.5" /> {formatCount(repo.starsCount)}
            </span>
            <span className="flex items-center gap-1">
              <GitFork className="w-3.5 h-3.5" /> {formatCount(repo.forksCount)}
            </span>
          </div>
        </Link>
      </motion.div>
    );
  }

  // Default list variant
  return (
    <div className={cn('py-4 border-b border-border-DEFAULT last:border-0', className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <Link to={`/${repo.fullName}`} className="font-semibold text-accent-fg hover:underline text-base">
              {showOwner ? repo.fullName : repo.name}
            </Link>
            {repo.isPrivate && (
              <span className="badge-default badge text-xs">
                <Lock className="w-2.5 h-2.5" /> Private
              </span>
            )}
            {repo.isFork && (
              <span className="badge-default badge text-xs">
                <GitFork className="w-2.5 h-2.5" /> Fork
              </span>
            )}
            {repo.isArchived && (
              <span className="badge-warning badge text-xs">Archived</span>
            )}
          </div>

          {repo.description && (
            <p className="text-sm text-fg-muted mb-2">{repo.description}</p>
          )}

          {repo.topics.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {repo.topics.slice(0, 5).map((t) => (
                <span key={t} className="badge-accent badge">{t}</span>
              ))}
            </div>
          )}

          <div className="flex items-center gap-4 text-xs text-fg-muted flex-wrap">
            {repo.language && (
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-full" style={{ background: getLanguageColor(repo.language) }} />
                {repo.language}
              </span>
            )}
            {repo.starsCount > 0 && (
              <span className="flex items-center gap-1 hover:text-accent-fg cursor-pointer">
                <Star className="w-3.5 h-3.5" /> {formatCount(repo.starsCount)}
              </span>
            )}
            {repo.forksCount > 0 && (
              <span className="flex items-center gap-1">
                <GitFork className="w-3.5 h-3.5" /> {formatCount(repo.forksCount)}
              </span>
            )}
            {repo.pushedAt && (
              <span>Updated {timeAgo(repo.pushedAt)}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button className="btn-secondary btn-sm flex items-center gap-1.5">
            <Star className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Star</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default RepoCard;
