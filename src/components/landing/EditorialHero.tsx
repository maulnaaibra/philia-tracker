import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Brain,
  Compass,
  LayoutDashboard,
  LogIn,
  PlayCircle,
  Rss,
  Sparkles,
  Target,
  Trophy,
  User,
  Users,
  type LucideIcon,
} from 'lucide-react';

interface EditorialHeroProps {
  isCloudLoggedIn: boolean;
  loginLabel: string;
  onOpenDashboard: () => void;
  onOpenAuth: () => void;
}

interface SidebarPillSpec {
  id: string;
  label: string;
  Icon: LucideIcon;
  // Target offsets (px) relative to orb center
  dxDesktop: number;
  dyDesktop: number;
  dxMobile: number;
  dyMobile: number;
  mobileBatch: 0 | 1;
  burstOrder: number;
  floatPhase: number;
}

// All 13 primary dashboard sidebar menus: full spread on desktop, clean 7/6 alternating batches on mobile (390px)
const SIDEBAR_ORBIT_PILLS: ReadonlyArray<SidebarPillSpec> = [
  {
    id: 'wrapped',
    label: 'Wrapped',
    Icon: Sparkles,
    dxDesktop: -6,
    dyDesktop: -182,
    dxMobile: 0,
    dyMobile: -146,
    mobileBatch: 0,
    burstOrder: 0,
    floatPhase: 0.2,
  },
  {
    id: 'overview',
    label: 'Overview',
    Icon: LayoutDashboard,
    dxDesktop: -142,
    dyDesktop: -158,
    dxMobile: -112,
    dyMobile: -102,
    mobileBatch: 0,
    burstOrder: 3,
    floatPhase: 1.1,
  },
  {
    id: 'stats',
    label: 'Stats',
    Icon: BarChart3,
    dxDesktop: 132,
    dyDesktop: -154,
    dxMobile: 114,
    dyMobile: -98,
    mobileBatch: 0,
    burstOrder: 6,
    floatPhase: 2.3,
  },
  {
    id: 'goals',
    label: 'Goals',
    Icon: Target,
    dxDesktop: 214,
    dyDesktop: -88,
    dxMobile: 122,
    dyMobile: -12,
    mobileBatch: 0,
    burstOrder: 9,
    floatPhase: 3.1,
  },
  {
    id: 'library',
    label: 'Library',
    Icon: BookOpen,
    dxDesktop: -214,
    dyDesktop: -18,
    dxMobile: -122,
    dyMobile: 6,
    mobileBatch: 0,
    burstOrder: 2,
    floatPhase: 4.0,
  },
  {
    id: 'video-immersion',
    label: 'Video Immersion',
    Icon: PlayCircle,
    dxDesktop: 196,
    dyDesktop: 66,
    dxMobile: -88,
    dyMobile: 126,
    mobileBatch: 0,
    burstOrder: 7,
    floatPhase: 5.2,
  },
  {
    id: 'community',
    label: 'Community',
    Icon: Users,
    dxDesktop: 152,
    dyDesktop: 136,
    dxMobile: 96,
    dyMobile: 126,
    mobileBatch: 0,
    burstOrder: 11,
    floatPhase: 0.8,
  },
  // Mobile batch 1 (6 pills)
  {
    id: 'profil',
    label: 'Profil',
    Icon: User,
    dxDesktop: -206,
    dyDesktop: -96,
    dxMobile: -104,
    dyMobile: -118,
    mobileBatch: 1,
    burstOrder: 1,
    floatPhase: 1.9,
  },
  {
    id: 'achievements',
    label: 'Achievements',
    Icon: Trophy,
    dxDesktop: 210,
    dyDesktop: -12,
    dxMobile: 98,
    dyMobile: -116,
    mobileBatch: 1,
    burstOrder: 4,
    floatPhase: 2.8,
  },
  {
    id: 'practice',
    label: 'Practice',
    Icon: Brain,
    dxDesktop: -198,
    dyDesktop: 62,
    dxMobile: -120,
    dyMobile: 8,
    mobileBatch: 1,
    burstOrder: 8,
    floatPhase: 3.7,
  },
  {
    id: 'katalog',
    label: 'Katalog',
    Icon: Compass,
    dxDesktop: -134,
    dyDesktop: 142,
    dxMobile: 120,
    dyMobile: 8,
    mobileBatch: 1,
    burstOrder: 5,
    floatPhase: 4.6,
  },
  {
    id: 'feed',
    label: 'Feed',
    Icon: Rss,
    dxDesktop: -46,
    dyDesktop: 184,
    dxMobile: -96,
    dyMobile: 124,
    mobileBatch: 1,
    burstOrder: 10,
    floatPhase: 5.5,
  },
  {
    id: 'activity',
    label: 'Activity',
    Icon: Activity,
    dxDesktop: 54,
    dyDesktop: 184,
    dxMobile: 96,
    dyMobile: 124,
    mobileBatch: 1,
    burstOrder: 12,
    floatPhase: 1.4,
  },
];

const HERO_CYCLE_MS = 6200;

function solveHeroBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const sampleX = (t: number) =>
    ((1 - 3 * x2 + 3 * x1) * t + (3 * x2 - 6 * x1)) * t * t + 3 * x1 * t;
  const sampleDerivX = (t: number) =>
    (3 * (1 - 3 * x2 + 3 * x1) * t + 2 * (3 * x2 - 6 * x1)) * t + 3 * x1;
  const sampleY = (t: number) =>
    ((1 - 3 * y2 + 3 * y1) * t + (3 * y2 - 6 * y1)) * t * t + 3 * y1 * t;

  let lo = 0;
  let hi = 1;
  let t = x;
  for (let i = 0; i < 7; i += 1) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-4) return sampleY(t);
    if (err < 0) lo = t;
    else hi = t;
    const dx = sampleDerivX(t);
    if (Math.abs(dx) < 1e-6) {
      t = (lo + hi) * 0.5;
    } else {
      const next = t - err / dx;
      t = next > lo && next < hi ? next : (lo + hi) * 0.5;
    }
  }
  return sampleY(t);
}

const easeHeroOut = (x: number) => solveHeroBezier(0.16, 1, 0.3, 1, x);
const easeHeroIn = (x: number) => solveHeroBezier(0.7, 0, 0.84, 0, x);

export function EditorialHero({
  isCloudLoggedIn,
  loginLabel,
  onOpenDashboard,
  onOpenAuth,
}: EditorialHeroProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const ankiWrapRef = useRef<HTMLDivElement>(null);
  const pillElsRef = useRef<Array<HTMLDivElement | null>>([]);
  const [stageInView, setStageInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setStageInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Unified 60fps rAF choreography: Gather -> Anki Pop-In & 13-Pill Burst -> Idle Float -> Gather-Out
  useEffect(() => {
    const stageEl = stageRef.current;
    const ankiEl = ankiWrapRef.current;
    if (!stageEl || !ankiEl) return;

    const getCompactMode = () => stageEl.clientWidth < 470;

    const applyStaticSpread = () => {
      const compact = getCompactMode();
      ankiEl.style.transform = 'translate3d(0, 0, 0) scale(1)';
      ankiEl.style.opacity = '1';

      for (let i = 0; i < SIDEBAR_ORBIT_PILLS.length; i += 1) {
        const el = pillElsRef.current[i];
        if (!el) continue;
        const spec = SIDEBAR_ORBIT_PILLS[i];
        if (compact && spec.mobileBatch !== 0) {
          el.style.transform = 'translate3d(-50%, -50%, 0) scale(0.25)';
          el.style.opacity = '0';
          continue;
        }
        const tx = compact ? spec.dxMobile : spec.dxDesktop;
        const ty = compact ? spec.dyMobile : spec.dyDesktop;
        el.style.transform = `translate3d(calc(-50% + ${tx}px), calc(-50% + ${ty}px), 0) scale(1)`;
        el.style.opacity = '1';
      }
    };

    if (!stageInView || reducedMotion) {
      applyStaticSpread();
      const ro = new ResizeObserver(applyStaticSpread);
      ro.observe(stageEl);
      return () => ro.disconnect();
    }

    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const totalElapsed = now - startTime;
      const cycleIndex = Math.floor(totalElapsed / HERO_CYCLE_MS);
      const elapsed = totalElapsed % HERO_CYCLE_MS;
      const compact = getCompactMode();
      const activeMobileBatch: 0 | 1 = cycleIndex % 2 === 0 ? 0 : 1;

      // 1. Anki central emblem scale-in (0.2 -> 1.06 -> 1) -> gentle float -> gather shrink
      if (elapsed < 220) {
        ankiEl.style.transform = 'translate3d(0, 0, 0) scale(0.2)';
        ankiEl.style.opacity = '0';
      } else if (elapsed < 820) {
        const p = (elapsed - 220) / 600;
        const e = easeHeroOut(p);
        const overshoot = Math.sin(p * Math.PI) * 0.08;
        const sc = 0.2 + 0.8 * e + overshoot * (1 - p * 0.35);
        ankiEl.style.transform = `translate3d(0, 0, 0) scale(${sc.toFixed(4)})`;
        ankiEl.style.opacity = String(Math.min(1, p * 2.4));
      } else if (elapsed < 5280) {
        const floatY = Math.sin(((elapsed - 820) / 1000) * 1.4) * 4;
        ankiEl.style.transform = `translate3d(0, ${floatY.toFixed(2)}px, 0) scale(1)`;
        ankiEl.style.opacity = '1';
      } else if (elapsed < 5900) {
        const p = (elapsed - 5280) / 620;
        const e = easeHeroIn(p);
        const sc = 1 - 0.8 * e;
        ankiEl.style.transform = `translate3d(0, 0, 0) scale(${sc.toFixed(4)})`;
        ankiEl.style.opacity = String(Math.max(0, 1 - e * 1.08));
      } else {
        ankiEl.style.transform = 'translate3d(0, 0, 0) scale(0.2)';
        ankiEl.style.opacity = '0';
      }

      // 2. Sidebar menu pills choreography
      const sec = elapsed * 0.001;
      for (let i = 0; i < SIDEBAR_ORBIT_PILLS.length; i += 1) {
        const el = pillElsRef.current[i];
        if (!el) continue;
        const spec = SIDEBAR_ORBIT_PILLS[i];

        if (compact && spec.mobileBatch !== activeMobileBatch) {
          el.style.transform = 'translate3d(-50%, -50%, 0) scale(0.25)';
          el.style.opacity = '0';
          continue;
        }

        const tx = compact ? spec.dxMobile : spec.dxDesktop;
        const ty = compact ? spec.dyMobile : spec.dyDesktop;
        const burstDelay = 300 + spec.burstOrder * 28;
        const gatherDelay = 5160 + (12 - spec.burstOrder) * 14;

        if (elapsed < burstDelay) {
          el.style.transform = 'translate3d(-50%, -50%, 0) scale(0.25)';
          el.style.opacity = '0';
        } else if (elapsed < burstDelay + 520) {
          // Staggered scatter burst outward from behind Anki
          const p = (elapsed - burstDelay) / 520;
          const e = easeHeroOut(p);
          const cx = tx * e;
          const cy = ty * e;
          const sc = 0.25 + 0.75 * e;
          el.style.transform = `translate3d(calc(-50% + ${cx.toFixed(1)}px), calc(-50% + ${cy.toFixed(1)}px), 0) scale(${sc.toFixed(4)})`;
          el.style.opacity = String(Math.min(1, p * 2.1));
        } else if (elapsed < gatherDelay) {
          // Gentle idle float around orbit position
          const fx = tx + Math.sin(sec * 1.15 + spec.floatPhase) * 3.5;
          const fy = ty + Math.cos(sec * 1.35 + spec.floatPhase) * 4.5;
          el.style.transform = `translate3d(calc(-50% + ${fx.toFixed(1)}px), calc(-50% + ${fy.toFixed(1)}px), 0) scale(1)`;
          el.style.opacity = '1';
        } else if (elapsed < gatherDelay + 420) {
          // Accelerating gather-out back to center (cubic-bezier(0.7, 0, 0.84, 0))
          const p = (elapsed - gatherDelay) / 420;
          const e = easeHeroIn(p);
          const cx = tx * (1 - e);
          const cy = ty * (1 - e);
          const sc = 1 - 0.78 * e;
          el.style.transform = `translate3d(calc(-50% + ${cx.toFixed(1)}px), calc(-50% + ${cy.toFixed(1)}px), 0) scale(${sc.toFixed(4)})`;
          el.style.opacity = String(Math.max(0, 1 - e * 1.12));
        } else {
          el.style.transform = 'translate3d(-50%, -50%, 0) scale(0.25)';
          el.style.opacity = '0';
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      applyStaticSpread();
    };
  }, [stageInView, reducedMotion]);

  const loopState = stageInView && !reducedMotion ? 'running' : 'paused';

  return (
    <section
      aria-label="Philia Tracker Hero"
      className="relative w-full bg-[#07111c] text-white overflow-x-clip pt-10 sm:pt-14 lg:pt-16 pb-14 sm:pb-20"
    >
      {/* Ambient radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_75%_40%,rgba(56,189,248,0.12),rgba(14,165,233,0.06)_45%,transparent_72%)]"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8 grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left column */}
        <div className="lg:col-span-6 space-y-5 sm:space-y-6 text-center lg:text-left">
          <div
            style={{ animationDelay: '0ms' }}
            className="editorial-anim-hero-enter inline-flex items-center justify-center gap-2 max-w-full px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/25 text-sky-300 text-[10.5px] sm:text-[11px] font-semibold leading-tight will-change-[transform,opacity]"
          >
            <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>Platform Pelacakan &amp; Analitik Immersion Bahasa</span>
          </div>

          <h1
            style={{ animationDelay: '90ms' }}
            className="editorial-anim-hero-enter font-display leading-[0.98] tracking-[0.02em] text-[clamp(2.15rem,8.5vw,4.25rem)] lg:text-[clamp(2.9rem,4.5vw,4.65rem)] will-change-[transform,opacity]"
          >
            <span className="block text-white">Ukur Konsistensi &amp;</span>
            <span className="block">
              <span className="text-white">Progres</span>{' '}
              <span className="text-sky-400">Immersion</span>
            </span>
            <span className="block text-sky-400">Bahasamu</span>
          </h1>

          <p
            style={{ animationDelay: '190ms' }}
            className="editorial-anim-hero-enter text-sm sm:text-base lg:text-lg text-slate-300 font-medium leading-relaxed max-w-md mx-auto lg:mx-0 will-change-[transform,opacity]"
          >
            Catat setiap sesi menonton anime, membaca novel, manga, visual novel, podcast, hingga review Anki dalam satu dashboard modern.
          </p>

          <div
            style={{ animationDelay: '280ms' }}
            className="editorial-anim-hero-enter flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-1 will-change-[transform,opacity]"
          >
            <button
              type="button"
              onClick={onOpenDashboard}
              className="w-full sm:w-auto px-6 py-3.5 rounded-full bg-sky-400 hover:bg-sky-300 text-[#07111c] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Mulai Tracking</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full sm:w-auto px-6 py-3.5 rounded-full border border-sky-400/25 text-slate-200 hover:bg-sky-500/10 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-sky-400" />
              <span>{isCloudLoggedIn ? 'Akun & Ganti Login' : loginLabel}</span>
            </button>
          </div>
        </div>

        {/* Right column: Frameless multi-ring orbit + 13 sidebar menu burst pills */}
        <div className="lg:col-span-6">
          <div
            ref={stageRef}
            className="relative min-h-[360px] sm:min-h-[430px] lg:min-h-[450px] flex items-center justify-center p-4 sm:p-6"
          >
            {/* Soft background radial aura */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(56,189,248,0.13),rgba(14,165,233,0.04)_44%,transparent_70%)]"
            />

            {/* Multi-ring concentric orbit arena (5 rings + particles, counter-rotating) */}
            <div className="relative flex items-center justify-center w-64 h-64 sm:w-[340px] sm:h-[340px]">
              {/* Ring 1 (outer, CW 34s, SVG dashed circle + 2 particles) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '0ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-0 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '34s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 340 340" className="w-full h-full">
                    <circle
                      cx="170"
                      cy="170"
                      r="168"
                      fill="none"
                      stroke="rgba(56,189,248,0.15)"
                      strokeWidth="1"
                      strokeDasharray="5 10"
                    />
                  </svg>
                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.9)]" />
                  <span className="absolute bottom-[13%] right-[13%] w-1.5 h-1.5 rounded-full bg-sky-300/90 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                </div>
              </div>

              {/* Ring 2 (CCW 26s, solid thin border + 2 particles) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '80ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-4 sm:inset-5 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '26s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-sky-400/20 will-change-transform"
                >
                  <span className="absolute top-[14%] right-[13%] w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
                  <span className="absolute bottom-[14%] left-[13%] w-1.5 h-1.5 rounded-full bg-sky-300/80 shadow-[0_0_8px_rgba(56,189,248,0.75)]" />
                </div>
              </div>

              {/* Ring 3 (CW 20s, SVG base ring + brighter partial arc + 2 particles) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '160ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-9 sm:inset-12 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '20s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 260 260" className="w-full h-full">
                    <circle
                      cx="130"
                      cy="130"
                      r="128"
                      fill="none"
                      stroke="rgba(56,189,248,0.12)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="130"
                      cy="130"
                      r="128"
                      fill="none"
                      stroke="rgba(56,189,248,0.32)"
                      strokeWidth="1.5"
                      strokeDasharray="110 680"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                  <span className="absolute -bottom-0.5 right-[28%] w-1.5 h-1.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                </div>
              </div>

              {/* Ring 4 (CCW 16s, dashed thin border + 1 particle) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '240ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-[3.75rem] sm:inset-20 will-change-[transform,opacity]"
              >
                <div
                  style={{ animationDuration: '16s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-dashed border-sky-400/25 will-change-transform"
                >
                  <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                </div>
              </div>

              {/* Ring 5 (inner breathing pulse ring) */}
              <div
                aria-hidden="true"
                style={{ animationDelay: '300ms' }}
                className="editorial-anim-orbit-enter pointer-events-none absolute inset-[5.25rem] sm:inset-[6.75rem] will-change-[transform,opacity]"
              >
                <div
                  style={{ animationPlayState: loopState }}
                  className="editorial-anim-orbit-pulse absolute inset-0 rounded-full border border-sky-400/30 will-change-[transform,opacity]"
                />
              </div>

              {/* Ambient floating micro-particles */}
              <span
                aria-hidden="true"
                style={{ animationDelay: '0.2s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute top-[18%] left-[12%] w-1 h-1 rounded-full bg-sky-300/60 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '1.3s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute top-[26%] right-[6%] w-1.5 h-1.5 rounded-full bg-sky-400/50 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '2.1s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute bottom-[22%] left-[5%] w-1.5 h-1.5 rounded-full bg-sky-400/45 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '0.8s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute bottom-[12%] right-[22%] w-1 h-1 rounded-full bg-sky-300/60 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '2.7s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute top-[6%] right-[30%] w-1 h-1 rounded-full bg-sky-300/55 will-change-transform"
              />
              <span
                aria-hidden="true"
                style={{ animationDelay: '1.7s', animationPlayState: loopState }}
                className="editorial-anim-float pointer-events-none absolute bottom-[8%] left-[32%] w-1 h-1 rounded-full bg-sky-400/55 will-change-transform"
              />

              {/* Borderless floating Anki emblem (rAF scale-in 0.2 -> 1.06 -> 1) */}
              <div
                ref={ankiWrapRef}
                className="group relative z-20 flex items-center justify-center w-32 h-32 sm:w-44 sm:h-44 rounded-full overflow-hidden will-change-[transform,opacity]"
              >
                {/* Pulsing radial glow behind Anki stars */}
                <div
                  aria-hidden="true"
                  style={{ animationPlayState: loopState }}
                  className="editorial-anim-anki-glow pointer-events-none absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.34)_0%,rgba(14,165,233,0.10)_50%,transparent_74%)] will-change-[transform,opacity]"
                />
                <div className="relative z-10 w-[76%] h-[76%]">
                  <div
                    style={{
                      maskImage:
                        'radial-gradient(circle at 50% 50%, black 24%, rgba(0,0,0,0.6) 40%, transparent 60%)',
                      WebkitMaskImage:
                        'radial-gradient(circle at 50% 50%, black 24%, rgba(0,0,0,0.6) 40%, transparent 60%)',
                    }}
                    className="w-full h-full flex items-center justify-center transition-transform duration-300 ease-out group-hover:scale-105 hover:scale-105 motion-reduce:transition-none"
                  >
                    <img
                      src="https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/webp/anki.webp"
                      alt="Logo Anki"
                      loading="eager"
                      decoding="async"
                      draggable={false}
                      className="w-full h-full object-contain mix-blend-screen contrast-[1.7] brightness-[0.76] saturate-[1.45]"
                    />
                  </div>
                </div>
                {/* Diagonal blue-white optical flare light streak sweeping across emblem */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-full z-20"
                >
                  <span
                    style={{ animationPlayState: loopState }}
                    className="editorial-anim-optical-flare absolute -inset-y-8 left-0 w-1/3 bg-[linear-gradient(90deg,transparent_0%,rgba(56,189,248,0.22)_30%,rgba(255,255,255,0.58)_50%,rgba(56,189,248,0.22)_70%,transparent_100%)] will-change-[transform,opacity]"
                  />
                </div>
              </div>
            </div>

            {/* 13 Dashboard Sidebar Menu Floating Pills (burst out from center behind Anki) */}
            <div
              aria-label="Fitur menu Philia Tracker"
              className="pointer-events-none absolute inset-0 z-10"
            >
              {SIDEBAR_ORBIT_PILLS.map((pill, idx) => {
                const Icon = pill.Icon;
                return (
                  <div
                    key={pill.id}
                    ref={(el) => {
                      pillElsRef.current[idx] = el;
                    }}
                    data-hero-pill={pill.id}
                    style={{
                      left: '50%',
                      top: '50%',
                      transform: 'translate3d(-50%, -50%, 0) scale(0.25)',
                      opacity: 0,
                    }}
                    className="absolute will-change-[transform,opacity]"
                  >
                    <div className="bg-[#0b1929]/92 border border-sky-400/28 text-slate-100 text-[10px] sm:text-[11px] font-semibold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full shadow-[0_8px_20px_rgba(2,10,20,0.45)] inline-flex items-center gap-1.5 whitespace-nowrap">
                      <Icon className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
                      <span>{pill.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
