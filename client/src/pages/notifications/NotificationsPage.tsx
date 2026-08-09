import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Bell, Check, CheckCheck, Trash2, Circle } from 'lucide-react';
import { notificationsApi, getApiError } from '@services/api';
import { useNotificationStore } from '@store/notificationStore';
import { Notification } from '@/types';
import { cn, timeAgo } from '@utils/index';
import { useToast } from '@components/ui/Toast';
import EmptyState from '@components/ui/EmptyState';
import { getAvatarUrl } from '@utils/index';

const TYPE_ICONS: Record<string, string> = {
  follow: '👤', star: '⭐', fork: '🍴', issue: '🐛',
  issue_comment: '💬', pull_request: '🔄', pr_comment: '💬',
  pr_review: '✅', mention: '@', repository: '📁', release: '🚀',
};

const NotificationsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { markRead, markAllRead, deleteNotification } = useNotificationStore();
  const { success, error } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const { data, isLoading } = useQuery({
    queryKey: ['notifications-page', filter],
    queryFn: () =>
      notificationsApi.list({ ...(filter === 'unread' ? { unread: 'true' } : {}), limit: '50' })
        .then((r) => r.data),
  });

  const notifications: Notification[] = data?.data?.notifications || [];
  const unreadCount: number = data?.data?.unreadCount || 0;

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: (_, id) => {
      markRead(id);
      queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      markAllRead();
      queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
      success('All marked as read');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.delete(id),
    onSuccess: (_, id) => {
      deleteNotification(id);
      queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
  });

  return (
    <div className="page-container py-8 max-w-3xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-fg-DEFAULT">Notifications</h1>
          {unreadCount > 0 && (
            <span className="badge-danger badge">{unreadCount} unread</span>
          )}
        </div>

        {unreadCount > 0 && (
          <button
            onClick={() => markAllReadMutation.mutate()}
            disabled={markAllReadMutation.isPending}
            className="btn-secondary btn-sm flex items-center gap-1.5"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark all read
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-2 mb-5">
        {(['all', 'unread'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cn('px-3 py-1.5 text-sm rounded-md transition-all capitalize', filter === f ? 'bg-accent-muted text-accent-fg font-medium' : 'text-fg-muted hover:bg-canvas-subtle hover:text-fg-DEFAULT')}
          >
            {f === 'all' ? 'All' : `Unread (${unreadCount})`}
          </button>
        ))}
      </div>

      {/* List */}
      {isLoading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => <div key={i} className="skeleton h-16 rounded-lg" />)}
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState preset="noNotifications" />
      ) : (
        <div className="card divide-y divide-border-DEFAULT overflow-hidden">
          {notifications.map((n, i) => (
            <motion.div
              key={n._id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: i * 0.03 }}
              className={cn('flex items-start gap-3 px-4 py-3 group hover:bg-canvas-subtle transition-colors', !n.isRead && 'bg-accent-subtle')}
            >
              {/* Unread indicator */}
              <div className="shrink-0 mt-1.5">
                {!n.isRead ? (
                  <Circle className="w-2 h-2 fill-accent-fg text-accent-fg" />
                ) : (
                  <div className="w-2 h-2" />
                )}
              </div>

              {/* Sender avatar */}
              {n.sender ? (
                <img src={getAvatarUrl(n.sender.avatar, n.sender.username)} alt={n.sender.username} className="w-8 h-8 rounded-full avatar shrink-0" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-canvas-subtle border border-border-DEFAULT flex items-center justify-center text-sm shrink-0">
                  {TYPE_ICONS[n.type] || '🔔'}
                </div>
              )}

              {/* Content */}
              <Link
                to={n.link}
                onClick={() => { if (!n.isRead) markReadMutation.mutate(n._id); }}
                className="flex-1 min-w-0 no-underline"
              >
                <p className="text-sm text-fg-DEFAULT font-medium truncate">{n.title}</p>
                <p className="text-xs text-fg-muted truncate">{n.message}</p>
                <p className="text-xs text-fg-subtle mt-0.5">{timeAgo(n.createdAt)}</p>
              </Link>

              {/* Actions */}
              <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                {!n.isRead && (
                  <button
                    onClick={() => markReadMutation.mutate(n._id)}
                    className="btn-icon w-7 h-7"
                    title="Mark as read"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  onClick={() => deleteMutation.mutate(n._id)}
                  className="btn-icon w-7 h-7 text-danger-fg hover:bg-danger-subtle"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default NotificationsPage;
