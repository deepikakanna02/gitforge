import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useScroll, useTransform } from 'framer-motion';
import { Star, GitFork, GitBranch, GitPullRequest, GitMerge, Check, ChevronDown, FileText, Folder, CircleDot } from 'lucide-react';
import { reposApi } from '@services/api';
import { useAppConfig } from '@hooks/useAppConfig';
import { Repository } from '@/types';
import { TiltCard, PillLink } from '@components/ui/Interactive';
import { cn, formatCount, getLanguageColor, timeAgo } from '@utils/index';
import { hasWebGL, useFinePointer, usePrefersReducedMotion } from '@/hooks/useMotionPrefs';
import type { FeatureKind } from '@components/brand/FeatureScenes';

import SceneBoundary from '@components/brand/SceneBoundary';
const BranchScene = lazy(() => import('@components/brand/BranchScene'));
const FeatureScene = lazy(() => import('@components/brand/FeatureScenes'));

const ease = [0.23, 1, 0.32, 1] as const;


const HERO_STEPS = [
  { title: 'Share a project', body: 'Create a repository and add files from the browser.' },
  { title: 'Branch it', body: 'Work on a branch without touching main.' },
  { title: 'Review together', body: 'Comment, approve or ask for changes, live.' },
  { title: 'Merge it back', body: 'Merges stop on conflicts instead of overwriting.' },
];

// ─── Hero ────────────────────────────────────────────────────────────────────

const Hero: React.FC = () => {
  const reduced = usePrefersReducedMotion();
  const fine = useFinePointer();
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);
  const pointer = useRef({ x: 0, y: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const [webgl] = useState(() => hasWebGL());

  // As the page scrolls, the panel's soft frame gives way: corners square off and it meets the edges.
  const { data: config } = useAppConfig();
  const demoAvailable = !!config?.demoAvailable;
  const { scrollY } = useScroll();
  const radius = useTransform(scrollY, [0, 280], [28, 0]);
  const inset = useTransform(scrollY, [0, 280], [12, 0]);

  useEffect(() => {
    if (reduced || held) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % HERO_STEPS.length), 3600);
    return () => window.clearInterval(id);
  }, [reduced, held]);

  const onMove = (e: React.PointerEvent) => {
    const el = stage.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    pointer.current = { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: ((e.clientY - r.top) / r.height) * 2 - 1 };
  };

  return (
    <motion.section style={{ paddingLeft: inset, paddingRight: inset, paddingTop: inset }}>
      <motion.div
        ref={stage}
        style={{ borderRadius: radius }}
        onPointerMove={fine && !reduced ? onMove : undefined}
        className="hero-stage relative overflow-hidden min-h-[min(860px,calc(100dvh-68px))] flex flex-col"
      >
        <div className="relative flex-1 grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[1fr_minmax(0,22rem)] gap-6 lg:gap-10 px-6 sm:px-10 lg:px-14 pt-12 sm:pt-16 lg:pt-24">
          <h1 className="font-display uppercase font-bold tracking-[-0.03em] leading-[0.9] text-[clamp(2.75rem,6.6vw,5.5rem)] self-start">
            <span className="line-mask"><span style={{ ['--i' as string]: 0 }}>Share it.</span></span>
            <span className="line-mask"><span style={{ ['--i' as string]: 1 }}>Branch it.</span></span>
            <span className="line-mask pr-[0.12em]"><span style={{ ['--i' as string]: 2 }} className="italic text-accent-fg">Merge it.</span></span>
          </h1>

          {webgl && (
            <div className="pointer-events-none relative h-72 sm:h-96 -mx-6 sm:-mx-10 lg:mx-0 lg:h-auto lg:absolute lg:top-0 lg:bottom-2 lg:left-[37%] lg:right-[28%] fade-up" style={{ ['--i' as string]: 0 }}>
              <SceneBoundary>
                <Suspense fallback={null}>
                  <BranchScene step={step} pointer={pointer} still={reduced} />
                </Suspense>
              </SceneBoundary>
            </div>
          )}

          <div className="lg:self-center lg:pt-24 fade-up max-w-md" style={{ ['--i' as string]: 1 }}>
            <p className="text-2xl sm:text-[26px] leading-tight font-bold tracking-[-0.02em]">Version control you can see.</p>
            <p className="mt-4 hero-muted text-md leading-relaxed">
              GitForge is a browser-based home for code, issues and reviews. Small teams, classes and portfolio projects keep work on branches and review it together.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <PillLink to="/signup" tone="solid">Create an account</PillLink>
              {demoAvailable
                ? <PillLink to="/login?demo=1" tone="ghost">Try the demo</PillLink>
                : <PillLink to="/explore" tone="ghost">Explore projects</PillLink>}
            </div>
          </div>
        </div>

        <ol className="relative grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-6 px-6 sm:px-10 lg:px-14 pb-8 sm:pb-10 pt-10 fade-up" style={{ ['--i' as string]: 2 }}>
          {HERO_STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                onPointerEnter={() => { setHeld(true); setStep(i); }}
                onPointerLeave={() => setHeld(false)}
                onFocus={() => { setHeld(true); setStep(i); }}
                onBlur={() => setHeld(false)}
                onClick={() => setStep(i)}
                aria-pressed={step === i}
                className="group w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-accent-fg rounded-md"
              >
                <span className="relative block h-px bg-white/15 mb-4 overflow-hidden">
                  <span
                    key={step === i ? `on-${step}-${held}` : 'off'}
                    className={cn('absolute inset-0 origin-left bg-accent-fg', step === i ? (held || reduced ? 'scale-x-100' : 'step-progress') : 'scale-x-0')}
                  />
                </span>
                <span className={cn('block text-sm font-bold tabular transition-colors duration-300', step === i ? 'text-accent-fg' : 'text-white/50')}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className={cn('mt-1 block text-md font-semibold transition-colors duration-300', step === i ? 'text-white' : 'text-white/70 group-hover:text-white')}>{s.title}</span>
                <span className={cn('mt-1 text-sm hero-muted transition-opacity duration-300 hidden sm:block', step === i ? 'opacity-100' : 'opacity-60')}>{s.body}</span>
              </button>
            </li>
          ))}
        </ol>
      </motion.div>
    </motion.section>
  );
};

// ─── How it works: steps on the left, a live window on the right ─────────────

const Kw: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-done-fg">{children}</span>;
const Fn: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-accent-fg">{children}</span>;
const Str: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="text-warning-fg">{children}</span>;

const Code: React.FC<{ file: string; lines: React.ReactNode[]; added?: number[] }> = ({ file, lines, added = [] }) => (
  <div className="border border-border-muted rounded-lg overflow-hidden">
    <div className="flex items-center gap-2 px-3 h-9 border-b border-border-muted text-xs text-fg-muted bg-canvas-subtle">
      <FileText className="w-3.5 h-3.5" /> <span className="font-mono">{file}</span>
    </div>
    <pre className="font-mono text-[12.5px] leading-6 py-2 overflow-x-auto">
      {lines.map((l, i) => (
        <div key={i} className={cn('flex pr-4', added.includes(i) && 'bg-success-subtle/60')}>
          <span className="w-10 shrink-0 text-right pr-3 text-fg-subtle select-none">{i + 1}</span>
          <span className={cn('w-4 shrink-0 select-none', added.includes(i) ? 'text-success-fg' : 'text-transparent')}>+</span>
          <span className="whitespace-pre">{l}</span>
        </div>
      ))}
    </pre>
  </div>
);

const SEARCH_TS = [
  <><Kw>export function</Kw> <Fn>searchNotes</Fn>(notes: Note[], query: <Kw>string</Kw>) {'{'}</>,
  <>  <Kw>const</Kw> q = query.<Fn>trim</Fn>().<Fn>toLowerCase</Fn>();</>,
  <>  <Kw>if</Kw> (!q) <Kw>return</Kw> notes;</>,
  <>  <Kw>return</Kw> notes.<Fn>filter</Fn>((n) =&gt;</>,
  <>    n.title.<Fn>toLowerCase</Fn>().<Fn>includes</Fn>(q) ||</>,
  <>    n.body.<Fn>toLowerCase</Fn>().<Fn>includes</Fn>(q));</>,
  <>{'}'}</>,
];

const PanelShare: React.FC = () => (
  <div className="space-y-4">
    <div className="border border-border-muted rounded-lg divide-y divide-border-muted text-sm">
      {[{ i: Folder, n: 'notes', m: 'Add ridge walk note' }, { i: Folder, n: 'src', m: 'Build script' }, { i: FileText, n: 'README.md', m: 'Describe the project' }].map(({ i: I, n, m }) => (
        <div key={n} className="flex items-center gap-3 px-3 h-10">
          <I className={cn('w-4 h-4', I === Folder ? 'text-accent-fg' : 'text-fg-muted')} />
          <span className="font-medium w-28">{n}</span>
          <span className="text-fg-muted truncate">{m}</span>
        </div>
      ))}
    </div>
    <Code file="README.md" lines={[<><Fn># Field notes</Fn></>, <>A small static site for publishing notes from weekend walks.</>, <></>, <><Fn>## Getting started</Fn></>, <>1. Write a note in <Str>`notes/`</Str> as Markdown.</>]} />
  </div>
);

const PanelBranch: React.FC = () => (
  <div className="space-y-4">
    <div className="border border-border-muted rounded-lg p-3 text-sm max-w-xs">
      <div className="flex items-center gap-2 h-8 px-2.5 rounded-full border border-border w-fit font-mono text-xs"><GitBranch className="w-3.5 h-3.5" /> main <ChevronDown className="w-3.5 h-3.5" /></div>
      <div className="mt-2 border border-border-muted rounded-md">
        <div className="px-3 h-9 flex items-center border-b border-border-muted font-mono text-xs">feature/search<span className="ml-0.5 w-px h-4 bg-accent-fg animate-pulse" /></div>
        <div className="px-3 h-10 flex items-center gap-2 text-xs"><GitBranch className="w-3.5 h-3.5 text-accent-fg" /> Create branch <b className="font-mono">feature/search</b> from main</div>
      </div>
    </div>
    <Code file="src/search.ts" lines={SEARCH_TS} added={[0, 1, 2, 3, 4, 5, 6]} />
  </div>
);

const PanelPropose: React.FC = () => (
  <div className="space-y-4">
    <div>
      <p className="text-xl font-bold tracking-[-0.03em]">Add search across notes <span className="text-fg-muted font-medium">#1</span></p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <span className="state-open"><GitPullRequest className="w-4 h-4" /> Open</span>
        mira wants to merge <code>feature/search</code> into <code>main</code>
      </div>
    </div>
    <div className="border border-border-muted rounded-lg divide-y divide-border-muted text-sm">
      {['Add search box to the header', 'Highlight matches in results'].map((c, i) => (
        <div key={c} className="flex items-center gap-3 px-3 h-10">
          <span className="w-2.5 h-2.5 rounded-full border-2 border-accent-fg" />
          <span className="flex-1">{c}</span>
          <span className="font-mono text-xs text-fg-muted">{['a3f9c21', '7be0d4e'][i]}</span>
        </div>
      ))}
    </div>
    <div className="flex items-center gap-3 text-sm"><FileText className="w-4 h-4 text-fg-muted" /> 2 files changed <span className="text-success-fg font-semibold tabular">+24</span><span className="text-danger-fg font-semibold tabular">−3</span></div>
  </div>
);

const PanelReview: React.FC = () => (
  <div className="relative pl-8 space-y-4 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-border">
    {[{ who: 'jon', c: 'Could the search ignore accents too? "café" should match "cafe".' }, { who: 'mira', c: 'Good call, normalising both sides now.' }].map((m, i) => (
      <div key={i} className="relative">
        <span className="absolute -left-8 top-2 w-6 h-6 rounded-full bg-canvas-subtle border border-border grid place-items-center text-[10px] font-bold uppercase">{m.who.slice(0, 2)}</span>
        <div className="border border-border-muted rounded-lg">
          <div className="px-3 h-9 flex items-center gap-2 border-b border-border-muted text-xs bg-canvas-subtle"><b>{m.who}</b> <span className="text-fg-muted">commented just now</span></div>
          <p className="px-3 py-2.5 text-sm">{m.c}</p>
        </div>
      </div>
    ))}
    <div className="relative flex items-center gap-2 text-sm">
      <span className="absolute -left-8 w-6 h-6 rounded-full bg-success-emphasis text-fg-onEmphasis grid place-items-center"><Check className="w-3.5 h-3.5" /></span>
      <b>jon</b> approved these changes
      <span className="ml-auto flex items-center gap-1.5 text-xs text-accent-fg"><span className="w-1.5 h-1.5 rounded-full bg-accent-fg animate-pulse" /> live</span>
    </div>
  </div>
);

const PanelMerge: React.FC = () => (
  <div className="space-y-4">
    <div className="border border-border-muted rounded-lg p-4">
      <div className="flex items-center gap-2 text-sm font-semibold"><Check className="w-4 h-4 text-success-fg" /> No conflicts with main</div>
      <p className="mt-1 text-sm text-fg-muted">1 approval · 2 commits · checks are not set up for this project</p>
      <div className="mt-4 inline-flex items-center gap-2 h-9 px-4 rounded-full bg-done-emphasis text-fg-onEmphasis text-sm font-semibold"><GitMerge className="w-4 h-4" /> Merge pull request</div>
    </div>
    <svg viewBox="0 0 320 90" className="w-full max-w-md" aria-hidden>
      <path d="M10 70 H310" className="stroke-fg-subtle" strokeWidth="2" fill="none" />
      <path d="M60 70 C 100 70 100 22 140 22 H200 C 240 22 240 70 270 70" className="stroke-accent-fg" strokeWidth="2" fill="none" />
      {[60, 140, 200].map((x, i) => <circle key={x} cx={x} cy={i ? 22 : 70} r="6" className="fill-canvas stroke-accent-fg" strokeWidth="2" />)}
      <circle cx="270" cy="70" r="8" className="fill-done-fg" />
    </svg>
  </div>
);

const FLOW = [
  { title: 'Share a project', body: 'Create a repository, add files from the browser, and write a README people will actually read.', panel: PanelShare, path: 'jon/field-notes' },
  { title: 'Branch and write', body: 'Start a branch from main and edit files on it. Main stays exactly as it was.', panel: PanelBranch, path: 'jon/field-notes · feature/search' },
  { title: 'Propose the change', body: 'Open a pull request. It lists the commits and how much each file changed.', panel: PanelPropose, path: 'jon/field-notes · pull/1' },
  { title: 'Review it live', body: 'Comment, approve or ask for changes. Everyone on the page sees replies and reviews arrive.', panel: PanelReview, path: 'jon/field-notes · pull/1' },
  { title: 'Merge it back', body: 'Merges apply the changes and stop on conflicts instead of quietly overwriting.', panel: PanelMerge, path: 'jon/field-notes · pull/1' },
];

const Window: React.FC<{ index: number; path: string; children: React.ReactNode }> = ({ index, path, children }) => (
  <div className="rounded-xl border border-border bg-canvas-subtle overflow-hidden shadow-[0_30px_80px_-40px_oklch(0.6_0.15_162/0.45)]">
    <div className="flex items-center gap-3 h-11 px-4 border-b border-border-muted text-xs text-fg-muted">
      <span className="font-mono tabular text-accent-fg">{String(index + 1).padStart(2, '0')}</span>
      <span className="font-mono truncate">{path}</span>
      <span className="ml-auto">Illustration</span>
    </div>
    <div className="p-5 sm:p-6 min-h-[22rem]">{children}</div>
  </div>
);

const HowItWorks: React.FC = () => {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i)); }),
      { rootMargin: '-45% 0px -50% 0px' },
    );
    refs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  const Current = FLOW[active].panel;
  return (
    <section className="border-t border-border-muted">
      <div className="page-container pt-20 lg:pt-28">
        <h2 className="font-display uppercase font-[650] tracking-[-0.03em] leading-[0.95] text-[clamp(1.6rem,2.8vw,2.4rem)] max-w-[22ch]">How work moves through a project</h2>
        <p className="mt-4 text-[15px] text-fg-muted max-w-[52ch]">From the first file to a reviewed change, all in the browser. Git command-line access (<code>git clone</code>, <code>git push</code>) isn't available yet.</p>
      </div>
      <div className="page-container grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] gap-10 lg:gap-16 pb-20 lg:pb-28">
        <ol className="lg:py-[18vh]">
          {FLOW.map((f, i) => {
            const P = f.panel;
            return (
              <li key={f.title} ref={(el) => { refs.current[i] = el; }} data-i={i} className="py-8 lg:py-0 lg:min-h-[62vh] flex flex-col justify-center">
                <div className={cn('transition-opacity duration-500', active === i ? 'opacity-100' : 'lg:opacity-40')}>
                  <p className="text-sm font-bold text-accent-fg tabular">{String(i + 1).padStart(2, '0')}</p>
                  <h3 className="mt-1 text-xl sm:text-2xl font-bold tracking-[-0.02em]">{f.title}</h3>
                  <p className="mt-2 text-[15px] text-fg-muted max-w-[44ch] leading-relaxed">{f.body}</p>
                </div>
                {/* Phones get each window inline under its step. */}
                <div className="mt-6 lg:hidden"><Window index={i} path={f.path}><P /></Window></div>
              </li>
            );
          })}
        </ol>
        <div className="hidden lg:block">
          <div className="sticky top-[calc(50vh-14rem)]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={active}
                initial={reduced ? false : { opacity: 0, y: 14, filter: 'blur(6px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? undefined : { opacity: 0, y: -10, filter: 'blur(6px)' }}
                transition={{ duration: 0.28, ease }}
              >
                <Window index={active} path={FLOW[active].path}><Current /></Window>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
};

// ─── Features: cards with 3D models ──────────────────────────────────────────

const FEATURES: { kind: FeatureKind; title: string; body: string; span?: string; icon: React.ElementType }[] = [
  { kind: 'repos', title: 'Repositories', body: 'Files, folders, READMEs and history, public or private, with collaborators by role.', span: 'lg:col-span-2', icon: Folder },
  { kind: 'branches', title: 'Branches', body: 'Try an idea without touching main.', icon: GitBranch },
  { kind: 'pulls', title: 'Pull requests', body: 'Propose a change and merge it when it is ready.', icon: GitPullRequest },
  { kind: 'reviews', title: 'Live reviews', body: 'Comments, approvals and requested changes arrive for everyone on the page, as they happen.', span: 'lg:col-span-2', icon: GitMerge },
  { kind: 'issues', title: 'Issues and labels', body: 'Track bugs and ideas, filter by label, close as completed or not planned.', span: 'lg:col-span-2', icon: CircleDot },
  { kind: 'stars', title: 'Stars and forks', body: 'Bookmark projects you like and copy one to build on.', icon: Star },
];

const FeatureCard: React.FC<(typeof FEATURES)[number] & { webgl: boolean; still: boolean }> = ({ kind, title, body, span, icon: Icon, webgl, still }) => {
  const [active, setActive] = useState(false);
  return (
    <li
      tabIndex={0}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      className={cn('group relative min-h-[19rem] border border-border-muted rounded-xl bg-canvas-subtle overflow-hidden outline-none transition-colors duration-300 hover:border-accent-fg/50 focus-visible:border-accent-fg', span)}
    >
      <div className="absolute inset-x-0 top-0 h-[64%]">
        {webgl && (
          <SceneBoundary>
            <Suspense fallback={null}>
              <FeatureScene kind={kind} active={active} still={still} />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
        <p className="flex items-center gap-2 font-semibold text-md"><Icon className="w-4 h-4 text-accent-fg" /> {title}</p>
        <p className="mt-1.5 text-sm text-fg-muted max-w-[46ch]">{body}</p>
      </div>
    </li>
  );
};

const Features: React.FC = () => {
  const [webgl] = useState(() => hasWebGL());
  const still = usePrefersReducedMotion();
  return (
    <section className="border-t border-border-muted">
      <div className="page-container py-20 lg:py-28">
        <h2 className="font-display uppercase font-[650] tracking-[-0.03em] leading-[0.95] text-[clamp(1.6rem,2.8vw,2.4rem)] max-w-[22ch]">Everything a small team needs</h2>
        <p className="mt-4 text-[15px] text-fg-muted max-w-[52ch]">One place for the code, the conversation about it, and the decision to ship it.</p>
        <ul className="mt-12 grid grid-cols-[minmax(0,1fr)] sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f) => <FeatureCard key={f.kind} {...f} webgl={webgl} still={still} />)}
        </ul>
      </div>
    </section>
  );
};

// ─── Public projects ─────────────────────────────────────────────────────────

const Projects: React.FC = () => {
  const { data: repos, isLoading } = useQuery({
    queryKey: ['trending-repos', 'weekly', undefined],
    queryFn: () => reposApi.getTrending('weekly').then((r) => (r.data.data?.repositories || []) as Repository[]),
  });

  return (
    <section className="page-container py-20 border-t border-border-muted">
      <div className="flex items-end justify-between gap-4 mb-10">
        <h2 className="font-display uppercase font-[650] tracking-[-0.03em] leading-[0.95] text-[clamp(1.6rem,2.8vw,2.4rem)]">Recently active projects</h2>
        <Link to="/explore" className="text-sm font-semibold shrink-0">See all</Link>
      </div>
      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => <div key={i} className="card p-6 h-44"><div className="skeleton h-5 w-40 mb-3" /><div className="skeleton h-3 w-56" /></div>)}
        </div>
      ) : repos && repos.length > 0 ? (
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {repos.slice(0, 6).map((r) => (
            <li key={r._id}>
              <TiltCard className="card h-full p-6 flex flex-col bg-canvas-subtle border-border-muted hover:border-accent-fg/40">
                <Link to={`/${r.fullName}`} className="tilt-lift block font-bold text-lg tracking-[-0.03em] text-fg hover:text-accent-fg after:absolute after:inset-0 after:content-['']">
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

const Closing: React.FC = () => (
  <section className="border-t border-border-muted">
    <div className="page-container py-20 lg:py-24 flex flex-col lg:flex-row lg:items-end justify-between gap-8">
      <h2 className="font-display uppercase font-bold tracking-[-0.03em] leading-[0.92] text-[clamp(2rem,4.4vw,3.5rem)] max-w-[18ch]">
        Start your first repository <span className="italic text-accent-fg">today.</span>
      </h2>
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
    <HowItWorks />
    <Features />
    <Projects />
    <Closing />
  </div>
);

export default HomePage;
