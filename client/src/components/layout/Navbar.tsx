import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell, Search, Plus, Menu, X, BookOpen, Star, Settings, LogOut, User, Shield, ChevronDown, Compass, LayoutGrid, Building2 } from 'lucide-react';
import { useAuthStore } from '@store/authStore';
import { useNotificationStore } from '@store/notificationStore';
import { authApi, notificationsApi, searchApi } from '@services/api';
import { cn, getAvatarUrl, timeAgo } from '@utils/index';
import { useDismiss } from '@/hooks/useDismiss';
import { Logo } from '@components/brand/Logo';
import ThemeToggle from './ThemeToggle';

interface Suggestion {
  type: 'repository' | 'user';
  fullName?: string;
  description?: string;
  username?: string;
  displayName?: string;
  avatar?: string;
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

// ─── Search ───────────────────────────────────────────────────────────────────

const SearchBar: React.FC<{ onDone?: () => void }> = ({ onDone }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(wrap, open, close);

  // "/" or Ctrl/Cmd+K focuses search from anywhere except a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === '/' && !isTyping(e.target)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onChange = (value: string) => {
    setQuery(value);
    setActive(-1);
    clearTimeout(timer.current);
    if (value.trim().length < 2) return setSuggestions([]);
    timer.current = setTimeout(async () => {
      try {
        const res = await searchApi.autocomplete(value.trim());
        setSuggestions(res.data.data?.suggestions || []);
        setOpen(true);
      } catch {
        setSuggestions([]);
      }
    }, 200);
  };

  const hrefFor = (s: Suggestion) => (s.type === 'repository' ? `/${s.fullName}` : `/${s.username}`);
  const finish = (to: string) => {
    navigate(to);
    setQuery('');
    setSuggestions([]);
    setOpen(false);
    input.current?.blur();
    onDone?.();
  };

  return (
    <div ref={wrap} className="relative w-full">
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && suggestions[active]) finish(hrefFor(suggestions[active]));
          else if (query.trim()) finish(`/search?q=${encodeURIComponent(query.trim())}`);
        }}
      >
        <label htmlFor="global-search" className="sr-only">Search repositories and people</label>
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-subtle pointer-events-none" aria-hidden />
        <input
          ref={input}
          id="global-search"
          type="search"
          autoComplete="off"
          value={query}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => suggestions.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, suggestions.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
            if (e.key === 'Escape') { setOpen(false); input.current?.blur(); }
          }}
          role="combobox"
          aria-expanded={open && suggestions.length > 0}
          aria-controls="search-suggestions"
          aria-activedescendant={active >= 0 ? `suggestion-${active}` : undefined}
          placeholder="Search projects and people"
          className="input pl-8 pr-8 bg-canvas-subtle border-border-muted"
        />
        <kbd className="absolute right-2 top-1/2 -translate-y-1/2 hidden sm:inline-flex" aria-hidden>/</kbd>
      </form>

      {open && suggestions.length > 0 && (
        <ul id="search-suggestions" role="listbox" className="menu menu-left left-0 right-0 top-full mt-1">
          {suggestions.map((s, i) => (
            <li key={i} id={`suggestion-${i}`} role="option" aria-selected={i === active}>
              <Link
                to={hrefFor(s)}
                onClick={(e) => { e.preventDefault(); finish(hrefFor(s)); }}
                className={cn('menu-item h-auto py-2', i === active && 'bg-canvas-subtle')}
              >
                {s.type === 'repository' ? (
                  <BookOpen className="w-4 h-4 text-fg-subtle shrink-0" aria-hidden />
                ) : (
                  <img src={getAvatarUrl(s.avatar, s.username)} alt="" className="w-5 h-5 avatar shrink-0" />
                )}
                <span className="min-w-0">
                  <span className="block font-medium truncate">{s.type === 'repository' ? s.fullName : s.username}</span>
                  {(s.description || s.displayName) && (
                    <span className="block text-xs text-fg-muted truncate">{s.description || s.displayName}</span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ─── Notifications ────────────────────────────────────────────────────────────

const NotificationBell: React.FC = () => {
  const { unreadCount, isOpen, setOpen, notifications, setNotifications, setUnreadCount, markRead, markAllRead } = useNotificationStore();
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), [setOpen]);
  useDismiss(ref, isOpen, close, btn);

  useQuery({
    queryKey: ['notifications-count'],
    queryFn: async () => {
      const res = await notificationsApi.getUnreadCount();
      setUnreadCount(res.data.data?.count || 0);
      return res.data;
    },
    refetchInterval: 60000,
  });

  const toggle = async () => {
    setOpen(!isOpen);
    if (!isOpen) {
      try {
        const res = await notificationsApi.list({ limit: '8' });
        setNotifications(res.data.data?.notifications || []);
      } catch { /* the menu shows the last known list */ }
    }
  };

  const readAll = async () => {
    markAllRead();
    try { await notificationsApi.markAllRead(); } catch { /* next count refresh corrects it */ }
  };

  return (
    <div ref={ref} className="relative">
      <button
        ref={btn}
        onClick={toggle}
        className="btn-icon border-transparent bg-transparent relative"
        aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full ring-2 ring-canvas bg-accent-emphasis text-fg-onEmphasis text-[10px] font-bold leading-4 text-center tabular">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="menu right-0 top-full mt-2 w-[min(24rem,calc(100vw-2rem))] py-0 overflow-hidden">
          <div className="flex items-center justify-between px-4 h-11 border-b border-border-muted">
            <h2 className="text-sm font-semibold">Notifications</h2>
            <div className="flex items-center gap-3 text-xs">
              {unreadCount > 0 && <button onClick={readAll} className="text-accent-fg hover:underline">Mark all read</button>}
              <Link to="/notifications" onClick={close}>View all</Link>
            </div>
          </div>
          <div className="max-h-[22rem] overflow-y-auto">
            {notifications.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-fg-muted">Nothing new. You're all caught up.</p>
            ) : (
              notifications.map((n) => (
                <Link
                  key={n._id}
                  to={n.link}
                  onClick={() => {
                    if (!n.isRead) { markRead(n._id); notificationsApi.markRead(n._id).catch(() => undefined); }
                    close();
                  }}
                  className="flex items-start gap-3 px-4 py-3 border-b border-border-muted last:border-0 hover:bg-canvas-subtle no-underline hover:no-underline"
                >
                  {n.sender
                    ? <img src={getAvatarUrl(n.sender.avatar, n.sender.username)} alt="" className="w-7 h-7 avatar shrink-0" />
                    : <span className="w-7 h-7 shrink-0" />}
                  <span className="flex-1 min-w-0">
                    <span className={cn('block text-sm truncate', n.isRead ? 'text-fg-muted' : 'text-fg font-semibold')}>{n.title}</span>
                    <span className="block text-xs text-fg-muted truncate">{n.message}</span>
                    <span className="block text-xs text-fg-subtle mt-0.5">{timeAgo(n.createdAt)}</span>
                  </span>
                  {!n.isRead && <span className="mt-1.5 w-2 h-2 rounded-full bg-accent-fg shrink-0" aria-label="Unread" />}
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── New menu ─────────────────────────────────────────────────────────────────

const NewMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close, btn);
  return (
    <div ref={ref} className="relative hidden sm:block">
      <button ref={btn} onClick={() => setOpen((v) => !v)} className="btn-secondary" aria-haspopup="menu" aria-expanded={open}>
        <Plus className="w-4 h-4" /> New <ChevronDown className="w-3 h-3 text-fg-muted" />
      </button>
      {open && (
        <div role="menu" className="menu right-0 top-full mt-2 w-52">
          <Link role="menuitem" to="/new" onClick={close} className="menu-item"><BookOpen className="w-4 h-4 text-fg-muted" /> New repository</Link>
          <Link role="menuitem" to="/organizations/new" onClick={close} className="menu-item"><Building2 className="w-4 h-4 text-fg-muted" /> New organization</Link>
        </div>
      )}
    </div>
  );
};

// ─── User menu ────────────────────────────────────────────────────────────────

const UserMenu: React.FC = () => {
  const { user, logout } = useAuthStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close, btn);
  if (!user) return null;

  const signOut = async () => {
    try { await authApi.logout(); } catch { /* the local session ends either way */ }
    logout();
    navigate('/login');
  };

  return (
    <div ref={ref} className="relative">
      <button ref={btn} onClick={() => setOpen((v) => !v)} className="flex items-center gap-1 rounded-full p-0.5" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open}>
        <img src={getAvatarUrl(user.avatar, user.username)} alt="" className="w-8 h-8 avatar" />
        <ChevronDown className="w-3 h-3 text-fg-muted" aria-hidden />
      </button>
      {open && (
        <div role="menu" className="menu right-0 top-full mt-2 w-60">
          <div className="px-3 py-2">
            <p className="text-xs text-fg-muted">Signed in as</p>
            <p className="text-sm font-semibold truncate">{user.displayName || user.username}</p>
            <p className="text-xs text-fg-muted truncate">@{user.username}</p>
          </div>
          <div className="menu-sep" />
          <Link role="menuitem" to={`/${user.username}`} onClick={close} className="menu-item"><User className="w-4 h-4 text-fg-muted" /> Your profile</Link>
          <Link role="menuitem" to={`/${user.username}?tab=repositories`} onClick={close} className="menu-item"><BookOpen className="w-4 h-4 text-fg-muted" /> Your repositories</Link>
          <Link role="menuitem" to={`/${user.username}?tab=stars`} onClick={close} className="menu-item"><Star className="w-4 h-4 text-fg-muted" /> Your stars</Link>
          <div className="menu-sep" />
          <Link role="menuitem" to="/settings/profile" onClick={close} className="menu-item"><Settings className="w-4 h-4 text-fg-muted" /> Settings</Link>
          {user.role === 'admin' && (
            <Link role="menuitem" to="/admin" onClick={close} className="menu-item"><Shield className="w-4 h-4 text-fg-muted" /> Admin</Link>
          )}
          <div className="menu-sep" />
          <button role="menuitem" onClick={signOut} className="menu-item text-danger-fg"><LogOut className="w-4 h-4" /> Sign out</button>
        </div>
      )}
    </div>
  );
};

// ─── Navbar ───────────────────────────────────────────────────────────────────

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn('btn-ghost', isActive && 'text-fg bg-canvas-subtle');

const Navbar: React.FC = () => {
  const { isAuthenticated, status } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-canvas/90 backdrop-blur-md">
      <div className="page-container flex items-center h-14 gap-3">
        <Link to="/" className="shrink-0 no-underline hover:no-underline" aria-label="GitForge home">
          <Logo showName={false} className="sm:hidden" />
          <Logo className="hidden sm:inline-flex" />
        </Link>

        <nav aria-label="Main" className="hidden md:flex items-center gap-1 ml-2">
          <NavLink to="/explore" className={navLink}>Explore</NavLink>
          {isAuthenticated && <NavLink to="/" end className={navLink}>Dashboard</NavLink>}
        </nav>

        <div className="hidden sm:block flex-1 max-w-sm ml-auto">
          <SearchBar />
        </div>

        <div className="flex items-center gap-1.5 ml-auto sm:ml-0">
          <ThemeToggle />
          {status === 'restoring' ? (
            <span className="w-8 h-8 rounded-full skeleton" aria-hidden />
          ) : isAuthenticated ? (
            <>
              <NewMenu />
              <NotificationBell />
              <UserMenu />
            </>
          ) : (
            <>
              <Link to="/login" className="btn-ghost">Sign in</Link>
              <Link to="/signup" className="btn-primary hidden sm:inline-flex">Create account</Link>
            </>
          )}
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="btn-icon md:hidden border-transparent bg-transparent"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div id="mobile-nav" className="md:hidden border-t border-border animate-fade-in">
          <div className="page-container py-3 space-y-1">
            <div className="sm:hidden pb-2"><SearchBar onDone={() => setMobileOpen(false)} /></div>
            <Link to="/explore" className="sidebar-item" onClick={() => setMobileOpen(false)}><Compass className="w-4 h-4" /> Explore</Link>
            {isAuthenticated ? (
              <>
                <Link to="/" className="sidebar-item" onClick={() => setMobileOpen(false)}><LayoutGrid className="w-4 h-4" /> Dashboard</Link>
                <Link to="/new" className="sidebar-item" onClick={() => setMobileOpen(false)}><Plus className="w-4 h-4" /> New repository</Link>
                <Link to="/organizations/new" className="sidebar-item" onClick={() => setMobileOpen(false)}><Building2 className="w-4 h-4" /> New organization</Link>
              </>
            ) : (
              <Link to="/signup" className="sidebar-item" onClick={() => setMobileOpen(false)}><User className="w-4 h-4" /> Create account</Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
