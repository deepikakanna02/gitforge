import React, { useState } from 'react';
import { Routes, Route, Link, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  LayoutDashboard, Users, BookOpen, BarChart2,
  Shield, Ban, UserCheck, Trash2, ChevronRight,
  TrendingUp, Star
} from 'lucide-react';
import { adminApi, getApiError } from '@services/api';
import { useToast } from '@components/ui/Toast';
import { User, Repository } from '@/types';
import { cn, formatCount, formatDate, getAvatarUrl, timeAgo } from '@utils/index';

// ─── Overview stats ───────────────────────────────────────────────────────────

const StatCard: React.FC<{ label: string; value: number; icon: React.ReactNode; color: string }> = ({ label, value, icon, color }) => (
  <motion.div
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    className="card p-5 flex items-center gap-4"
  >
    <div className={cn('w-12 h-12 rounded-xl flex items-center justify-center', color)}>
      {icon}
    </div>
    <div>
      <p className="text-2xl font-bold text-fg-DEFAULT">{value.toLocaleString()}</p>
      <p className="text-sm text-fg-muted">{label}</p>
    </div>
  </motion.div>
);

// ─── Dashboard Overview ───────────────────────────────────────────────────────

const Overview: React.FC = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => adminApi.getDashboard().then((r) => r.data.data),
  });

  if (isLoading) {
    return <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{[...Array(4)].map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}</div>;
  }

  const { stats, recentUsers, recentRepos } = data || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Users" value={stats?.totalUsers || 0} icon={<Users className="w-6 h-6 text-accent-fg" />} color="bg-accent-subtle" />
        <StatCard label="Repositories" value={stats?.totalRepos || 0} icon={<BookOpen className="w-6 h-6 text-success-fg" />} color="bg-success-subtle" />
        <StatCard label="Issues" value={stats?.totalIssues || 0} icon={<TrendingUp className="w-6 h-6 text-warning-fg" />} color="bg-warning-subtle" />
        <StatCard label="Pull Requests" value={stats?.totalPRs || 0} icon={<Star className="w-6 h-6 text-done-fg" />} color="bg-done-subtle" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border-DEFAULT bg-canvas-subtle">
            <h3 className="font-semibold text-fg-DEFAULT text-sm">Recent Users</h3>
          </div>
          <table className="w-full">
            <tbody className="divide-y divide-border-muted">
              {recentUsers?.map((u: User) => (
                <tr key={u._id} className="hover:bg-canvas-subtle transition-colors">
                  <td className="py-2 px-4">
                    <div className="flex items-center gap-2">
                      <img src={getAvatarUrl(u.avatar, u.username)} alt="" className="w-7 h-7 rounded-full avatar" />
                      <Link to={`/${u.username}`} className="text-sm font-medium text-fg-DEFAULT hover:text-accent-fg">{u.username}</Link>
                    </div>
                  </td>
                  <td className="py-2 px-4 text-xs text-fg-subtle text-right">{formatDate(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card overflow-hidden">
          <div className="px-4 py-3 border-b border-border-DEFAULT bg-canvas-subtle">
            <h3 className="font-semibold text-fg-DEFAULT text-sm">Recent Repositories</h3>
          </div>
          <table className="w-full">
            <tbody className="divide-y divide-border-muted">
              {recentRepos?.map((repo: Repository) => (
                <tr key={repo._id} className="hover:bg-canvas-subtle transition-colors">
                  <td className="py-2 px-4">
                    <Link to={`/${repo.fullName}`} className="text-sm font-medium text-accent-fg hover:underline">{repo.fullName}</Link>
                  </td>
                  <td className="py-2 px-4 text-xs text-fg-subtle text-right">{timeAgo(repo.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ─── Users Management ─────────────────────────────────────────────────────────

const UserManagement: React.FC = () => {
  const queryClient = useQueryClient();
  const { success, error } = useToast();
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', search],
    queryFn: () => adminApi.listUsers({ ...(search ? { q: search } : {}), limit: '30' }).then((r) => r.data.data),
  });

  const banMutation = useMutation({
    mutationFn: ({ id, banned }: { id: string; banned: boolean }) =>
      banned ? adminApi.unbanUser(id) : adminApi.banUser(id, 'Admin action'),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-users'] }); success('User updated'); },
    onError: (err) => error(getApiError(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteUser(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['admin-users'] }); success('User deleted'); },
    onError: (err) => error(getApiError(err)),
  });

  return (
    <div>
      <div className="flex items-center gap-3 mb-5">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search users..." className="input max-w-xs" />
      </div>

      <div className="card overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="border-b border-border-DEFAULT bg-canvas-subtle">
              <th className="text-left px-4 py-3 text-xs font-semibold text-fg-muted uppercase tracking-wider">User</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-fg-muted uppercase tracking-wider hidden md:table-cell">Role</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-fg-muted uppercase tracking-wider hidden md:table-cell">Status</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-fg-muted uppercase tracking-wider hidden md:table-cell">Joined</th>
              <th className="text-right px-4 py-3 text-xs font-semibold text-fg-muted uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-muted">
            {data?.users?.map((u: User) => (
              <tr key={u._id} className="hover:bg-canvas-subtle transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <img src={getAvatarUrl(u.avatar, u.username)} alt="" className="w-8 h-8 rounded-full avatar" />
                    <div>
                      <Link to={`/${u.username}`} className="text-sm font-medium text-fg-DEFAULT hover:text-accent-fg">{u.username}</Link>
                      <p className="text-xs text-fg-subtle">{u.email}</p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 hidden md:table-cell">
                  <span className={cn('badge', u.role === 'admin' ? 'badge-danger' : u.role === 'moderator' ? 'badge-warning' : 'badge-default')}>{u.role}</span>
                </td>
                <td className="px-4 py-3 hidden md:table-cell">
                  <span className={cn('badge', u.isBanned ? 'badge-danger' : 'badge-success')}>
                    {u.isBanned ? 'Banned' : 'Active'}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-fg-subtle hidden md:table-cell">{formatDate(u.createdAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <button
                      onClick={() => banMutation.mutate({ id: u._id, banned: u.isBanned })}
                      className={cn('btn-sm btn', u.isBanned ? 'btn-secondary' : 'btn-danger')}
                      title={u.isBanned ? 'Unban' : 'Ban'}
                    >
                      {u.isBanned ? <UserCheck className="w-3.5 h-3.5" /> : <Ban className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => { if (confirm(`Delete @${u.username}?`)) deleteMutation.mutate(u._id); }}
                      className="btn-sm btn-danger btn"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isLoading && <div className="p-4 text-center text-fg-muted">Loading...</div>}
        {!isLoading && !data?.users?.length && <div className="p-8 text-center text-fg-muted">No users found</div>}
      </div>
    </div>
  );
};

// ─── Main Admin Dashboard ─────────────────────────────────────────────────────

const AdminDashboard: React.FC = () => {
  const location = useLocation();

  const navItems = [
    { label: 'Overview', path: '/admin', icon: LayoutDashboard },
    { label: 'Users', path: '/admin/users', icon: Users },
    { label: 'Repositories', path: '/admin/repositories', icon: BookOpen },
    { label: 'Analytics', path: '/admin/analytics', icon: BarChart2 },
  ];

  return (
    <div className="page-container py-8">
      <div className="flex items-center gap-2 mb-6">
        <Shield className="w-6 h-6 text-accent-fg" />
        <h1 className="text-xl font-bold text-fg-DEFAULT">Admin Panel</h1>
      </div>

      <div className="flex gap-6">
        {/* Sidebar */}
        <aside className="w-48 shrink-0">
          <nav className="space-y-0.5">
            {navItems.map(({ label, path, icon: Icon }) => {
              const isActive = location.pathname === path;
              return (
                <Link
                  key={path}
                  to={path}
                  className={cn('sidebar-item', isActive && 'active')}
                >
                  <Icon className="w-4 h-4" />
                  {label}
                  <ChevronRight className={cn('w-3.5 h-3.5 ml-auto transition-transform', isActive && 'opacity-0')} />
                </Link>
              );
            })}
          </nav>
        </aside>

        {/* Content */}
        <main className="flex-1 min-w-0">
          <Routes>
            <Route index element={<Overview />} />
            <Route path="users" element={<UserManagement />} />
            <Route path="repositories" element={<div className="card p-8 text-center text-fg-muted">Repository management — same pattern as Users</div>} />
            <Route path="analytics" element={<div className="card p-8 text-center text-fg-muted">Analytics dashboard</div>} />
          </Routes>
        </main>
      </div>
    </div>
  );
};

export default AdminDashboard;
