import React from 'react';
import { Outlet, Link } from 'react-router-dom';
import { Logo } from '@components/brand/Logo';
import HistoryRail from '@components/brand/HistoryRail';
import ThemeToggle from '@components/layout/ThemeToggle';

const STEPS = [
  { lane: 0 as const, kind: 'merge' as const, title: 'Merge it back', meta: 'Reviewed changes join main' },
  { lane: 1 as const, title: 'Review together', meta: 'Comments and approvals, live' },
  { lane: 1 as const, title: 'Propose on a branch', meta: 'A pull request proposes the change' },
  { lane: 0 as const, title: 'Share a project', meta: 'Files, issues and history in one place' },
];

const AuthLayout: React.FC = () => (
  <div className="min-h-dvh grid lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] bg-canvas">
    <div className="flex flex-col px-4 sm:px-8">
      <header className="flex items-center justify-between h-16">
        <Link to="/" className="no-underline hover:no-underline" aria-label="GitForge home"><Logo /></Link>
        <ThemeToggle />
      </header>
      <main id="main" className="flex-1 flex items-center justify-center py-10">
        <div className="w-full max-w-[22rem]">
          <Outlet />
        </div>
      </main>
      <footer className="h-14 flex items-center justify-center gap-4 text-xs text-fg-muted">
        <span>© {new Date().getFullYear()} GitForge</span>
        <Link to="/explore" className="text-fg-muted hover:text-fg">Explore without an account</Link>
      </footer>
    </div>

    <aside className="hidden lg:flex flex-col justify-center px-12 border-l border-border bg-canvas-subtle">
      <p className="text-sm font-semibold text-fg-muted mb-6">How a change grows</p>
      <HistoryRail entries={STEPS} branchFrom={3} mergeAt={0} rowHeight={68} />
    </aside>
  </div>
);

export default AuthLayout;
