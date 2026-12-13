import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import { Logo } from '@components/brand/Logo';
import HistoryRail from '@components/brand/HistoryRail';
import ThemeToggle from '@components/layout/ThemeToggle';
import SceneBoundary from '@components/brand/SceneBoundary';
import { hasWebGL, usePrefersReducedMotion } from '@/hooks/useMotionPrefs';

const BranchScene = lazy(() => import('@components/brand/BranchScene'));

const STEPS = [
  { lane: 0 as const, kind: 'merge' as const, title: 'Merge it back', meta: 'Reviewed changes join main' },
  { lane: 1 as const, title: 'Review together', meta: 'Comments and approvals, live' },
  { lane: 1 as const, title: 'Propose on a branch', meta: 'A pull request proposes the change' },
  { lane: 0 as const, title: 'Share a project', meta: 'Files, issues and history in one place' },
];

/** The sign-in side panel: the home page's stage and commit tree, quietly cycling through the four steps. */
const StagePanel: React.FC = () => {
  const reduced = usePrefersReducedMotion();
  const [webgl] = useState(() => hasWebGL());
  const [step, setStep] = useState(3);
  const pointer = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (reduced) return;
    const t = window.setInterval(() => setStep((s) => (s + 1) % 4), 3600);
    return () => window.clearInterval(t);
  }, [reduced]);

  const rail = <HistoryRail entries={STEPS} branchFrom={3} mergeAt={0} rowHeight={68} />;

  return (
    <aside
      className="dark stage hidden lg:flex flex-col justify-between m-3 rounded-3xl hero-stage overflow-hidden relative px-10 py-10 text-fg"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        pointer.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
      }}
    >
      <p className="font-display uppercase font-bold tracking-[-0.03em] leading-[0.92] text-[2.4rem] relative z-10">
        Share it.<br />Branch it.<br /><span className="italic text-accent-fg">Merge it.</span>
      </p>
      {webgl ? (
        <div className="absolute inset-x-0 top-[22%] bottom-[14%]" aria-hidden>
          <SceneBoundary fallback={<div className="px-10 pt-24">{rail}</div>}>
            <Suspense fallback={null}>
              <BranchScene step={step} pointer={pointer} still={reduced} />
            </Suspense>
          </SceneBoundary>
        </div>
      ) : (
        <div className="relative z-10">{rail}</div>
      )}
      <p className="text-sm hero-muted relative z-10 max-w-[30ch]">Version control you can see: branches, reviews and merges, in the browser.</p>
    </aside>
  );
};

const AuthLayout: React.FC = () => (
  <div className="min-h-dvh grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] bg-canvas">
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
    <StagePanel />
  </div>
);

export default AuthLayout;
