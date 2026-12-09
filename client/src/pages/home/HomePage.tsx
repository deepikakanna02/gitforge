import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion, useScroll, useSpring } from 'framer-motion';
import {
  Star, GitFork, GitBranch, GitPullRequest, MessagesSquare, CircleDot, Tag, Bell, FolderGit2, Users,
} from 'lucide-react';
import { reposApi } from '@services/api';
import { Repository } from '@/types';
import { TiltCard, PillLink } from '@components/ui/Interactive';
import { cn, formatCount, getLanguageColor, timeAgo } from '@utils/index';
import { hasWebGL, useFinePointer, usePrefersReducedMotion } from '@/hooks/useMotionPrefs';

const BranchScene = lazy(() => import('@components/brand/BranchScene'));

/** The four moves of the product, in order. They drive the 3D tree: each one lights its part. */
const STEPS = [
  { title: 'Share a project', body: 'Create a repository and add files from the browser.' },
  { title: 'Branch it', body: 'Work on a branch without touching main.' },
  { title: 'Review together', body: 'Comment, approve or ask for changes, live.' },
  { title: 'Merge it back', body: 'Merges stop on conflicts instead of overwriting.' },
];

const FEATURES = [
  { icon: FolderGit2, label: 'Repositories' },
  { icon: GitBranch, label: 'Branches' },
  { icon: GitPullRequest, label: 'Pull requests' },
  { icon: MessagesSquare, label: 'Live reviews' },
  { icon: CircleDot, label: 'Issues' },
  { icon: Tag, label: 'Labels' },
  { icon: Star, label: 'Stars and forks' },
  { icon: Bell, label: 'Notifications' },
  { icon: Users, label: 'Collaborators' },
];

const FLOW = [
  { title: 'Share a project', body: 'Create a repository, add files from the browser, and write a README people will actually read.' },
  { title: 'Talk about the work', body: 'Open issues, label them, and keep the discussion next to the code it is about.' },
  { title: 'Branch and propose', body: 'Edit on a branch, then open a pull request that shows what changed.' },
  { title: 'Review', body: 'Approve or request changes. Everyone on the page sees replies and reviews arrive live.' },
  { title: 'Merge it back', body: 'Merges apply the changes and stop on conflicts instead of quietly overwriting.' },
];

class SceneBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

// ─── Hero ────────────────────────────────────────────────────────────────────

const Hero: React.FC = () => {
  const reduced = usePrefersReducedMotion();
  const fine = useFinePointer();
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);
  const pointer = useRef({ x: 0, y: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const [webgl] = useState(() => hasWebGL());

  // The steps play through on their own until someone points at one.
  useEffect(() => {
    if (reduced || held) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % STEPS.length), 3600);
    return () => window.clearInterval(id);
  }, [reduced, held]);

  const onMove = (e: React.PointerEvent) => {
    const el = stage.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    pointer.current = { x: px * 2 - 1, y: py * 2 - 1 };
    el.style.setProperty('--hx', `${px * 100}%`);
    el.style.setProperty('--hy', `${py * 100}%`);
  };

  return (
    <section className="px-2 sm:px-3 pt-2 sm:pt-3">
      <div
        ref={stage}
        onPointerMove={fine && !reduced ? onMove : undefined}
        className="hero-stage relative overflow-hidden rounded-3xl max-w-[96rem] mx-auto min-h-[min(860px,calc(100dvh-72px))] flex flex-col"
      >
        <div className="relative flex-1 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1fr_minmax(0,22rem)] gap-6 lg:gap-10 px-6 sm:px-10 lg:px-14 pt-12 sm:pt-16 lg:pt-24">
          <h1 className="font-extrabold tracking-[-0.035em] leading-[0.95] text-[clamp(3rem,7.4vw,6rem)] self-start">
            <span className="line-mask"><span style={{ ['--i' as string]: 0 }}>Share it.</span></span>
            <span className="line-mask"><span style={{ ['--i' as string]: 1 }}>Branch it.</span></span>
            <span className="line-mask"><span style={{ ['--i' as string]: 2 }} className="text-[oklch(0.86_0.15_162)]">Merge it.</span></span>
          </h1>

          {/* 3D subject: its own band under the headline on phones, centre stage on desktop. */}
          {webgl && (
            <div className="pointer-events-none relative h-72 sm:h-96 -mx-6 sm:-mx-10 lg:mx-0 lg:h-auto lg:absolute lg:top-0 lg:bottom-2 lg:left-[30%] lg:right-[34%] fade-up" style={{ ['--i' as string]: 0 }}>
              <SceneBoundary>
                <Suspense fallback={null}>
                  <BranchScene step={step} pointer={pointer} still={reduced} />
                </Suspense>
              </SceneBoundary>
            </div>
          )}

          <div className="lg:self-center lg:pt-24 fade-up max-w-md" style={{ ['--i' as string]: 1 }}>
            <p className="text-2xl sm:text-[28px] leading-tight font-bold tracking-[-0.02em]">Version control you can see.</p>
            <p className="mt-4 hero-muted text-md leading-relaxed">
              GitForge is a browser-based home for code, issues and reviews. Small teams, classes and portfolio projects keep work on branches and review it together.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <PillLink to="/signup" tone="solid">Create an account</PillLink>
              <PillLink to="/explore" tone="ghost">Explore projects</PillLink>
            </div>
          </div>
        </div>

        {/* The four moves. Hovering or focusing one lights the matching part of the tree. */}
        <ol className="relative grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-6 px-6 sm:px-10 lg:px-14 pb-8 sm:pb-10 pt-10 fade-up" style={{ ['--i' as string]: 2 }}>
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onPointerEnter={() => { setHeld(true); setStep(i); }}
                onPointerLeave={() => setHeld(false)}
                onFocus={() => { setHeld(true); setStep(i); }}
                onBlur={() => setHeld(false)}
                onClick={() => setStep(i)}
                aria-pressed={step === i}
                className="group w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-[oklch(0.86_0.15_162)] rounded-md"
              >
                <span className="relative block h-px bg-white/20 mb-4 overflow-hidden">
                  <span
                    key={step === i ? `on-${step}-${held}` : 'off'}
                    className={cn('absolute inset-0 origin-left bg-[oklch(0.86_0.15_162)]', step === i ? (held || reduced ? 'scale-x-100' : 'step-progress') : 'scale-x-0')}
                  />
                </span>
                <span className={cn('block text-sm font-bold tabular transition-colors duration-300', step === i ? 'text-[oklch(0.86_0.15_162)]' : 'text-white/55')}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className={cn('mt-1 block text-md font-semibold transition-colors duration-300', step === i ? 'text-white' : 'text-white/75 group-hover:text-white')}>{s.title}</span>
                <span className={cn('mt-1 block text-sm hero-muted transition-opacity duration-300 hidden sm:block', step === i ? 'opacity-100' : 'opacity-60')}>{s.body}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};

// ─── Feature strip ───────────────────────────────────────────────────────────

const FeatureStrip: React.FC = () => {
  const row = (hidden: boolean) => (
    <ul className="flex items-center gap-12 pr-12 shrink-0" aria-hidden={hidden || undefined}>
      {FEATURES.map(({ icon: Icon, label }) => (
        <li key={label} className="flex items-center gap-2.5 text-lg font-bold tracking-[-0.01em] text-fg whitespace-nowrap">
          <Icon className="w-5 h-5 text-accent-fg" strokeWidth={2.2} />
          {label}
        </li>
      ))}
    </ul>
  );
  return (
    <section className="page-container py-10 grid grid-cols-[minmax(0,1fr)] md:grid-cols-[11rem_minmax(0,1fr)] gap-6 items-center">
      <p className="text-sm font-semibold text-fg-muted leading-snug">Everything a small team needs, in the browser</p>
      <div className="marquee overflow-hidden">
        <div className="marquee-track">{row(false)}{row(true)}</div>
      </div>
    </section>
  );
};

// ─── How work moves (scroll-linked rail) ─────────────────────────────────────

const Flow: React.FC = () => {
  const ref = useRef<HTMLOListElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 75%', 'end 55%'] });
  const grow = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });

  return (
    <section className="border-t border-border-muted">
      <div className="page-container grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1fr_1.25fr] gap-12 py-20 lg:py-28">
        <div className="lg:sticky lg:top-24 self-start">
          <h2 className="text-[clamp(2rem,4vw,3.25rem)] font-extrabold tracking-[-0.03em] leading-[1.02] max-w-[14ch]">How work moves through a project</h2>
          <p className="mt-5 text-md text-fg-muted max-w-[42ch]">The same path a team, a class or a solo project takes, from the first file to a reviewed change.</p>
          <p className="mt-6 text-xs text-fg-muted max-w-[46ch]">
            Everything runs in the browser. Git command-line access (<code>git clone</code>, <code>git push</code>) isn't available yet.
          </p>
        </div>

        <ol ref={ref} className="relative pl-12">
          <span className="absolute left-[11px] top-3 bottom-3 w-0.5 rounded-full bg-border" aria-hidden />
          <motion.span style={{ scaleY: grow }} className="absolute left-[11px] top-3 bottom-3 w-0.5 rounded-full bg-accent-fg origin-top" aria-hidden />
          {FLOW.map((f, i) => (
            <FlowStep key={f.title} index={i} {...f} last={i === FLOW.length - 1} />
          ))}
        </ol>
      </div>
    </section>
  );
};

const FlowStep: React.FC<{ index: number; title: string; body: string; last: boolean }> = ({ index, title, body, last }) => (
  <motion.li
    initial={{ opacity: 0.55 }}
    whileInView={{ opacity: 1 }}
    viewport={{ margin: '0px 0px -40% 0px' }}
    transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }}
    className={cn('relative', last ? '' : 'pb-14')}
  >
    <span className={cn('absolute -left-12 top-1 grid place-items-center w-6 h-6 rounded-full border-2 bg-canvas', last ? 'border-done-fg' : 'border-accent-fg')} aria-hidden>
      <span className={cn('w-2 h-2 rounded-full', last ? 'bg-done-fg' : 'bg-accent-fg')} />
    </span>
    <p className="text-sm font-bold text-accent-fg tabular">{String(index + 1).padStart(2, '0')}</p>
    <h3 className="mt-1 text-2xl font-bold tracking-[-0.02em]">{title}</h3>
    <p className="mt-2 text-md text-fg-muted max-w-[52ch] leading-relaxed">{body}</p>
  </motion.li>
);

// ─── Public projects (3D tilt cards) ─────────────────────────────────────────

const Projects: React.FC = () => {
  const { data: repos, isLoading } = useQuery({
    queryKey: ['trending-repos', 'weekly', undefined],
    queryFn: () => reposApi.getTrending('weekly').then((r) => (r.data.data?.repositories || []) as Repository[]),
  });

  return (
    <section className="page-container py-20 border-t border-border-muted">
      <div className="flex items-end justify-between gap-4 mb-10">
        <h2 className="text-[clamp(1.75rem,3.4vw,2.75rem)] font-extrabold tracking-[-0.03em] leading-[1.05]">Recently active public projects</h2>
        <Link to="/explore" className="text-sm font-semibold shrink-0">See all</Link>
      </div>
      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[0, 1, 2].map((i) => <div key={i} className="card p-6 h-44"><div className="skeleton h-5 w-40 mb-3" /><div className="skeleton h-3 w-56" /></div>)}
        </div>
      ) : repos && repos.length > 0 ? (
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {repos.slice(0, 6).map((r) => (
            <li key={r._id}>
              <TiltCard className="card h-full p-6 flex flex-col hover:border-accent-fg/40">
                <Link to={`/${r.fullName}`} className="tilt-lift block font-bold text-lg tracking-[-0.01em] text-fg hover:text-accent-fg after:absolute after:inset-0 after:content-['']">
                  <span className="text-fg-muted font-semibold">{r.fullName.split('/')[0]}/</span>{r.name}
                </Link>
                <p className="mt-2 text-sm text-fg-muted line-clamp-2 flex-1">{r.description || 'No description yet.'}</p>
                <div className="mt-6 flex items-center gap-4 text-xs text-fg-muted tabular">
                  {r.language && <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: getLanguageColor(r.language) }} />{r.language}</span>}
                  <span className="flex items-center gap-1"><Star className="w-3.5 h-3.5" />{formatCount(r.starsCount)}</span>
                  <span className="flex items-center gap-1"><GitFork className="w-3.5 h-3.5" />{formatCount(r.forksCount)}</span>
                  {r.pushedAt && <span className="ml-auto">{timeAgo(r.pushedAt)}</span>}
                </div>
              </TiltCard>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted py-8 border-y border-border-muted">
          No public projects yet. <Link to="/signup">Create an account</Link> and share the first one.
        </p>
      )}
    </section>
  );
};

// ─── Closing call to action ──────────────────────────────────────────────────

const Closing: React.FC = () => (
  <section className="px-2 sm:px-3 pb-3">
    <div className="hero-stage rounded-3xl max-w-[96rem] mx-auto px-6 sm:px-10 lg:px-14 py-16 lg:py-20 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
      <h2 className="text-[clamp(2.25rem,5vw,4rem)] font-extrabold tracking-[-0.035em] leading-[0.98] max-w-[16ch]">Start your first repository today.</h2>
      <div className="flex flex-wrap gap-3">
        <PillLink to="/signup" tone="solid">Create an account</PillLink>
        <PillLink to="/explore" tone="ghost">Look around first</PillLink>
      </div>
    </div>
  </section>
);

const HomePage: React.FC = () => (
  <div>
    <Hero />
    <FeatureStrip />
    <Flow />
    <Projects />
    <Closing />
  </div>
);

export default HomePage;
