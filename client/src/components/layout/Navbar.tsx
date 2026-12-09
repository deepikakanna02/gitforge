import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@store/authStore';
import { useNotificationStore } from '@store/notificationStore';
import { authApi, notificationsApi } from '@services/api';
import { cn, getAvatarUrl } from '@utils/index';
import {
  Bell, Search, Plus, Menu, X, GitBranch, BookOpen,
  Star, Users, Settings, LogOut, User, Shield,
  ChevronDown, Circle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';

// ─── Command Palette (simplified search) ─────────────────────────────────────

const SearchBar: React.FC = () => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        inputRef.current?.blur();
        setFocused(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    if (timerRef.current) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
    }
    if (val.length >= 2) {
      timerRef.current = setTimeout(async () => {
        try {
          const res = await import('@services/api').then((m) => m.searchApi.autocomplete(val));
          setSuggestions(res.data.data?.suggestions || []);
        } catch { setSuggestions([]); }
      }, 300);
    } else {
      setSuggestions([]);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
      setFocused(false);
      setQuery('');
    }
  };

  return (
    <div className="relative flex-1 max-w-md">
      <form onSubmit={handleSubmit}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={handleChange}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder="Search or jump to..."
            className="input pl-9 pr-16 h-8 bg-canvas border-border-muted text-sm focus:border-accent-fg focus:bg-canvas-subtle w-full"
          />
          <kbd className="absolute right-3 top-1/2 -translate-y-1/2 hidden sm:flex items-center gap-0.5 text-xs text-fg-subtle">
            <span className="font-sans">⌘</span><span>K</span>
          </kbd>
        </div>
      </form>

      <AnimatePresence>
        {focused && suggestions.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="absolute top-full mt-1 left-0 right-0 bg-canvas-overlay border border-border-DEFAULT rounded-lg shadow-overlay z-50 overflow-hidden"
          >
            {suggestions.map((s, i) => (
              <Link
                key={i}
                to={s.type === 'repository' ? `/${s.fullName}` : `/${s.username}`}
                className="flex items-center gap-3 px-3 py-2 hover:bg-canvas-subtle transition-colors text-sm no-underline"
                onClick={() => { setFocused(false); setQuery(''); }}
              >
                {s.type === 'repository' ? (
                  <>
                    <BookOpen className="w-4 h-4 text-fg-subtle shrink-0" />
                    <div>
                      <span className="text-fg-DEFAULT font-medium">{s.fullName}</span>
                      {s.description && <p className="text-xs text-fg-muted truncate">{s.description}</p>}
                    </div>
                  </>
                ) : (
                  <>
                    <img src={getAvatarUrl(s.avatar, s.username)} alt={s.username} className="w-5 h-5 rounded-full avatar" />
                    <div>
                      <span className="text-fg-DEFAULT font-medium">{s.username}</span>
                      <span className="text-fg-muted ml-2 text-xs">{s.displayName}</span>
                    </div>
                  </>
                )}
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── Notification Bell ────────────────────────────────────────────────────────

const NotificationBell: React.FC = () => {
  const { unreadCount, isOpen, setOpen, notifications, setNotifications, setUnreadCount, markRead, markAllRead } = useNotificationStore();
  const ref = useRef<HTMLDivElement>(null);

  useQuery({
    queryKey: ['notifications-count'],
    queryFn: async () => {
      const res = await notificationsApi.getUnreadCount();
      setUnreadCount(res.data.data?.count || 0);
      return res.data;
    },
    refetchInterval: 30000,
  });

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadNotifications = async () => {
    setOpen(!isOpen);
    if (!isOpen) {
      try {
        const res = await notificationsApi.list({ limit: '10' });
        setNotifications(res.data.data?.notifications || []);
      } catch { /* silent */ }
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={loadNotifications}
        className="btn-icon relative"
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 bg-danger-emphasis text-white text-[10px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -8 }}
            className="absolute right-0 top-full mt-2 w-96 bg-canvas-overlay border border-border-DEFAULT rounded-xl shadow-overlay z-50 overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border-DEFAULT">
              <h3 className="font-semibold text-fg-DEFAULT text-sm">Notifications</h3>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button onClick={markAllRead} className="text-xs text-accent-fg hover:underline">
                    Mark all read
                  </button>
                )}
                <Link to="/notifications" onClick={() => setOpen(false)} className="text-xs text-accent-fg hover:underline no-underline">
                  View all
                </Link>
              </div>
            </div>

            <div className="max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-fg-subtle">
                  <Bell className="w-8 h-8 mb-2 opacity-40" />
                  <p className="text-sm">You're all caught up!</p>
                </div>
              ) : (
                notifications.map((n) => (
                  <Link
                    key={n._id}
                    to={n.link}
                    onClick={() => { markRead(n._id); notificationsApi.markRead(n._id); setOpen(false); }}
                    className={cn(
                      'flex items-start gap-3 px-4 py-3 border-b border-border-muted hover:bg-canvas-subtle transition-colors no-underline',
                      !n.isRead && 'bg-accent-subtle'
                    )}
                  >
                    {n.sender && (
                      <img src={getAvatarUrl(n.sender.avatar, n.sender.username)} alt={n.sender.username} className="w-8 h-8 rounded-full avatar shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-fg-DEFAULT font-medium truncate">{n.title}</p>
                      <p className="text-xs text-fg-muted truncate">{n.message}</p>
                    </div>
                    {!n.isRead && <Circle className="w-2 h-2 text-accent-fg fill-accent-fg shrink-0 mt-1.5" />}
                  </Link>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── User Menu ────────────────────────────────────────────────────────────────

const UserMenu: React.FC = () => {
  const { user, logout } = useAuthStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    try { await authApi.logout(); } catch { /* silent */ }
    logout();
    navigate('/login');
  };

  if (!user) return null;

  const menuItems = [
    { label: 'Signed in as', value: user.username, divider: false, disabled: true },
    { divider: true },
    { label: 'Your profile', icon: User, href: `/${user.username}` },
    { label: 'Your repositories', icon: BookOpen, href: `/${user.username}?tab=repositories` },
    { label: 'Your stars', icon: Star, href: `/${user.username}?tab=stars` },
    { divider: true },
    { label: 'Settings', icon: Settings, href: '/settings/profile' },
    ...(user.role === 'admin' ? [{ label: 'Admin Panel', icon: Shield, href: '/admin' }] : []),
    { divider: true },
    { label: 'Sign out', icon: LogOut, onClick: handleLogout, danger: true },
  ];

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-1.5 p-0.5 rounded-full hover:opacity-80 transition-opacity">
        <img src={getAvatarUrl(user.avatar, user.username)} alt={user.username} className="w-8 h-8 rounded-full avatar" />
        <ChevronDown className={cn('w-3 h-3 text-fg-muted transition-transform', open && 'rotate-180')} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: -8 }}
            className="absolute right-0 top-full mt-2 w-56 bg-canvas-overlay border border-border-DEFAULT rounded-xl shadow-overlay z-50 overflow-hidden py-1"
          >
            {menuItems.map((item, i) => {
              if (item.divider) return <div key={i} className="divider my-1" />;
              if (item.disabled) return (
                <div key={i} className="px-4 py-2">
                  <p className="text-xs text-fg-subtle">{item.label}</p>
                  <p className="text-sm font-semibold text-fg-DEFAULT">@{item.value}</p>
                </div>
              );
              const Icon = item.icon;
              const content = (
                <div className={cn('flex items-center gap-2.5 px-4 py-1.5 text-sm hover:bg-canvas-subtle transition-colors cursor-pointer', item.danger && 'text-danger-fg hover:bg-danger-subtle')}>
                  {Icon && <Icon className="w-4 h-4 shrink-0" />}
                  <span>{item.label}</span>
                </div>
              );
              if (item.href) return (
                <Link key={i} to={item.href} onClick={() => setOpen(false)} className="block no-underline text-fg-DEFAULT">
                  {content}
                </Link>
              );
              return <div key={i} onClick={() => { item.onClick?.(); setOpen(false); }}>{content}</div>;
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── Main Navbar ──────────────────────────────────────────────────────────────

const Navbar: React.FC = () => {
  const { isAuthenticated } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border-DEFAULT bg-canvas/95 backdrop-blur supports-[backdrop-filter]:bg-canvas/60">
      <div className="page-container">
        <div className="flex items-center h-14 gap-4">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 shrink-0 no-underline group">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-accent-emphasis to-done-emphasis flex items-center justify-center text-white font-bold text-sm group-hover:shadow-glow transition-shadow">
              ⬡
            </div>
            <span className="hidden sm:block text-lg font-bold text-fg-DEFAULT tracking-tight">GitForge</span>
          </Link>

          {/* Search bar */}
          <div className="flex-1 hidden sm:flex">
            <SearchBar />
          </div>

          {/* Nav links */}
          <nav className="hidden md:flex items-center gap-1">
            <Link to="/explore" className="btn-ghost btn-sm">Explore</Link>
            {isAuthenticated && (
              <Link to="/" className="btn-ghost btn-sm">Dashboard</Link>
            )}
          </nav>

          <div className="flex items-center gap-2 ml-auto sm:ml-0">
            {isAuthenticated ? (
              <>
                {/* New repo button */}
                <button
                  onClick={() => navigate('/new')}
                  className="btn-secondary btn-sm hidden sm:flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>

                <NotificationBell />
                <UserMenu />
              </>
            ) : (
              <>
                <Link to="/login" className="btn-ghost btn-sm">Sign in</Link>
                <Link to="/signup" className="btn-primary btn-sm">Sign up</Link>
              </>
            )}

            {/* Mobile menu toggle */}
            <button onClick={() => setMobileOpen(!mobileOpen)} className="btn-icon md:hidden">
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden md:hidden border-t border-border-DEFAULT"
            >
              <div className="py-3 space-y-1">
                <SearchBar />
                <Link to="/explore" className="sidebar-item" onClick={() => setMobileOpen(false)}>
                  <Search className="w-4 h-4" /> Explore
                </Link>
                {isAuthenticated && (
                  <Link to="/new" className="sidebar-item" onClick={() => setMobileOpen(false)}>
                    <Plus className="w-4 h-4" /> New Repository
                  </Link>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
};

export default Navbar;
