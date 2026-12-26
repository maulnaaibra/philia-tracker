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
  // Target offsets (px) relative to orb center on desktop
  dxDesktop: number;
  dyDesktop: number;
  burstOrder: number;
  floatDuration: number;
  floatDelay: number;
}

// 6 non-overlapping hexagonal slots for mobile (390px); leaves bottom-right clear for audio pill
const MOBILE_HEX_SLOTS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: -108, dy: -118 },
  { dx: 108, dy: -118 },
  { dx: -120, dy: -4 },
  { dx: 120, dy: -4 },
  { dx: -96, dy: 96 },
  { dx: 96, dy: 96 },
];

// All 13 primary dashboard sidebar menus: full spread on desktop, rotating 6-pill batches on mobile
const SIDEBAR_ORBIT_PILLS: ReadonlyArray<SidebarPillSpec> = [
  { id: 'wrapped', label: 'Wrapped', Icon: Sparkles, dxDesktop: -6, dyDesktop: -182, burstOrder: 0, floatDuration: 4.8, floatDelay: -0.4 },
  { id: 'overview', label: 'Overview', Icon: LayoutDashboard, dxDesktop: -142, dyDesktop: -158, burstOrder: 1, floatDuration: 5.5, floatDelay: -1.7 },
  { id: 'stats', label: 'Stats', Icon: BarChart3, dxDesktop: 132, dyDesktop: -154, burstOrder: 2, floatDuration: 4.4, floatDelay: -2.9 },
  { id: 'goals', label: 'Goals', Icon: Target, dxDesktop: 214, dyDesktop: -88, burstOrder: 3, floatDuration: 5.9, floatDelay: -0.9 },
  { id: 'library', label: 'Library', Icon: BookOpen, dxDesktop: -214, dyDesktop: -18, burstOrder: 4, floatDuration: 6.2, floatDelay: -3.5 },
  { id: 'video-immersion', label: 'Video Immersion', Icon: PlayCircle, dxDesktop: 196, dyDesktop: 66, burstOrder: 5, floatDuration: 4.6, floatDelay: -2.1 },
  { id: 'community', label: 'Community', Icon: Users, dxDesktop: 152, dyDesktop: 136, burstOrder: 6, floatDuration: 5.7, floatDelay: -4.2 },
  { id: 'profil', label: 'Profil', Icon: User, dxDesktop: -206, dyDesktop: -96, burstOrder: 7, floatDuration: 4.2, floatDelay: -1.2 },
  { id: 'achievements', label: 'Achievements', Icon: Trophy, dxDesktop: 210, dyDesktop: -12, burstOrder: 8, floatDuration: 6.5, floatDelay: -3.1 },
  { id: 'practice', label: 'Practice', Icon: Brain, dxDesktop: -198, dyDesktop: 62, burstOrder: 9, floatDuration: 5.1, floatDelay: -4.8 },
  { id: 'katalog', label: 'Katalog', Icon: Compass, dxDesktop: -134, dyDesktop: 142, burstOrder: 10, floatDuration: 5.4, floatDelay: -0.6 },
  { id: 'feed', label: 'Feed', Icon: Rss, dxDesktop: -46, dyDesktop: 184, burstOrder: 11, floatDuration: 4.9, floatDelay: -2.6 },
  { id: 'activity', label: 'Activity', Icon: Activity, dxDesktop: 54, dyDesktop: 184, burstOrder: 12, floatDuration: 6.0, floatDelay: -3.9 },
];

const clampGlideOffset = (val: number) => Math.max(-38, Math.min(38, Math.round(val)));

type MobilePillPhase = 'entering' | 'shown' | 'exiting';

const MOBILE_EXIT_START_MS = 4400;
const MOBILE_SWAP_MS = 5450; // exit finishes at 4400 + 5*70 + 420 = 5170ms (+280ms safety buffer)

export function EditorialHero({
  isCloudLoggedIn,
  loginLabel,
  onOpenDashboard,
  onOpenAuth,
}: EditorialHeroProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageInView, setStageInView] = useState(true);
  const [isCompact, setIsCompact] = useState(false);
  const [mobileBatchIdx, setMobileBatchIdx] = useState(0);
  const [mobilePhase, setMobilePhase] = useState<MobilePillPhase>('entering');
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );
  const [stageHasEntered, setStageHasEntered] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) setStageHasEntered(true);
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const updateCompact = () => {
      setIsCompact(el.clientWidth < 470);
    };
    updateCompact();

    const ro = new ResizeObserver(updateCompact);
    ro.observe(el);

    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        setStageInView(visible);
        if (visible) setStageHasEntered(true);
      },
      { threshold: 0.1 }
    );
    io.observe(el);

    return () => {
      ro.disconnect();
      io.disconnect();
    };
  }, []);

  // Mobile 6-slot rotating batch choreography (double-rAF guarantees transition plays from frame 0)
  useEffect(() => {
    if (!isCompact || !stageInView || reducedMotion) return;

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setMobilePhase('shown');
      });
    });

    const exitTimer = window.setTimeout(() => {
      setMobilePhase('exiting');
    }, MOBILE_EXIT_START_MS);

    const swapTimer = window.setTimeout(() => {
      setMobilePhase('entering');
      setMobileBatchIdx((prev) => prev + 1);
    }, MOBILE_SWAP_MS);

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(exitTimer);
      window.clearTimeout(swapTimer);
    };
  }, [isCompact, stageInView, reducedMotion, mobileBatchIdx]);

  const loopState = stageInView && !reducedMotion ? 'running' : 'paused';
  const totalPills = SIDEBAR_ORBIT_PILLS.length;
  const mobileStartIdx = (mobileBatchIdx * MOBILE_HEX_SLOTS.length) % totalPills;
  const mobileStaticShown = !stageInView || reducedMotion;

  return (
    <section
      aria-label="Philia Tracker Hero"
      className="relative w-full bg-[#07111c] text-white overflow-clip pt-10 sm:pt-14 lg:pt-16 pb-14 sm:pb-20"
    >
      {/* Ambient radial glow (pure Dark Navy + Sky/Cyan #38bdf8, zero green/teal) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_46%,rgba(56,189,248,0.10),transparent_62%)]"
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

        {/* Right column: 9 expanded concentric rings + sequential Anki + 2-layer sequential pills */}
        <div className="lg:col-span-6">
          <div
            ref={stageRef}
            className="relative min-h-[360px] sm:min-h-[430px] lg:min-h-[450px] flex items-center justify-center p-4 sm:p-6"
          >
            {/* Wide soft background radial aura (strictly #38bdf8, zero green/teal) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-16 sm:-inset-28 bg-[radial-gradient(circle_at_50%_50%,rgba(56,189,248,0.13)_0%,rgba(56,189,248,0.04)_44%,transparent_72%)]"
            />

            {/* 9 expanded concentric orbital rings reaching near left hero text with soft radial mask */}
            <div
              aria-hidden="true"
              style={{
                maskImage:
                  'radial-gradient(circle at 50% 50%, black 46%, rgba(0,0,0,0.48) 74%, transparent 98%)',
                WebkitMaskImage:
                  'radial-gradient(circle at 50% 50%, black 46%, rgba(0,0,0,0.48) 74%, transparent 98%)',
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[590px] h-[590px] sm:w-[880px] sm:h-[880px] flex items-center justify-center"
            >
              {/* Ring 9 (outermost, CW 104s, ultra-wide dashed halo + faint arc) */}
              <div
                data-orbit-ring="9"
                style={{ animationDelay: '480ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[580px] h-[580px] sm:w-[856px] sm:h-[856px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '104s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 856 856" className="w-full h-full">
                    <circle
                      cx="428"
                      cy="428"
                      r="426"
                      fill="none"
                      stroke="rgba(56,189,248,0.10)"
                      strokeWidth="1"
                      strokeDasharray="4 16"
                    />
                    <circle
                      cx="428"
                      cy="428"
                      r="426"
                      fill="none"
                      stroke="rgba(56,189,248,0.20)"
                      strokeWidth="1.25"
                      strokeDasharray="160 2520"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>

              {/* Ring 8 (CCW 96s, ultra-thin solid + 1 soft white micro-dot) */}
              <div
                data-orbit-ring="8"
                style={{ animationDelay: '420ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[524px] h-[524px] sm:w-[760px] sm:h-[760px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '96s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-sky-400/10 will-change-transform"
                >
                  <span className="absolute top-1/2 -left-0.5 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-white/70" />
                </div>
              </div>

              {/* Ring 7 (CW 88s, wide dashed SVG + faint cyan arc + 1 satellite) */}
              <div
                data-orbit-ring="7"
                style={{ animationDelay: '360ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[468px] h-[468px] sm:w-[668px] sm:h-[668px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '88s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 668 668" className="w-full h-full">
                    <circle
                      cx="334"
                      cy="334"
                      r="332"
                      fill="none"
                      stroke="rgba(56,189,248,0.11)"
                      strokeWidth="1"
                      strokeDasharray="5 14"
                    />
                    <circle
                      cx="334"
                      cy="334"
                      r="332"
                      fill="none"
                      stroke="rgba(56,189,248,0.22)"
                      strokeWidth="1.25"
                      strokeDasharray="135 1960"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute bottom-[14.6%] right-[14.6%] translate-x-1/2 translate-y-1/2 w-1.5 h-1.5 rounded-full bg-sky-300/80 shadow-[0_0_8px_rgba(56,189,248,0.7)]" />
                </div>
              </div>

              {/* Ring 6 (CCW 80s, solid thin border + 1 satellite) */}
              <div
                data-orbit-ring="6"
                style={{ animationDelay: '300ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[412px] h-[412px] sm:w-[582px] sm:h-[582px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '80s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-sky-400/12 will-change-transform"
                >
                  <span className="absolute top-[14.6%] left-[14.6%] -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-sky-300/75 shadow-[0_0_8px_rgba(56,189,248,0.65)]" />
                </div>
              </div>

              {/* Ring 5 (CW 72s, SVG dashed + cyan arc + 2 satellites) */}
              <div
                data-orbit-ring="5"
                style={{ animationDelay: '240ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[358px] h-[358px] sm:w-[498px] sm:h-[498px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '72s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 498 498" className="w-full h-full">
                    <circle
                      cx="249"
                      cy="249"
                      r="247"
                      fill="none"
                      stroke="rgba(56,189,248,0.14)"
                      strokeWidth="1"
                      strokeDasharray="6 12"
                    />
                    <circle
                      cx="249"
                      cy="249"
                      r="247"
                      fill="none"
                      stroke="rgba(56,189,248,0.28)"
                      strokeWidth="1.5"
                      strokeDasharray="120 1440"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-sky-400/90 shadow-[0_0_10px_rgba(56,189,248,0.8)]" />
                  <span className="absolute bottom-[13%] right-[13%] w-1.5 h-1.5 rounded-full bg-sky-300/85 shadow-[0_0_8px_rgba(56,189,248,0.75)]" />
                </div>
              </div>

              {/* Ring 4 (CCW 64s, solid thin border + 2 satellites) */}
              <div
                data-orbit-ring="4"
                style={{ animationDelay: '180ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[304px] h-[304px] sm:w-[418px] sm:h-[418px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '64s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-sky-400/15 will-change-transform"
                >
                  <span className="absolute top-[14%] right-[13%] w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.85)]" />
                  <span className="absolute bottom-[14%] left-[13%] w-1.5 h-1.5 rounded-full bg-white/75" />
                </div>
              </div>

              {/* Ring 3 (CW 56s, SVG base ring + glowing cyan partial arc + 2 satellites) */}
              <div
                data-orbit-ring="3"
                style={{ animationDelay: '120ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[252px] h-[252px] sm:w-[340px] sm:h-[340px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '56s', animationPlayState: loopState }}
                  className="editorial-anim-spin absolute inset-0 will-change-transform"
                >
                  <svg viewBox="0 0 340 340" className="w-full h-full">
                    <circle
                      cx="170"
                      cy="170"
                      r="168"
                      fill="none"
                      stroke="rgba(56,189,248,0.12)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="170"
                      cy="170"
                      r="168"
                      fill="none"
                      stroke="rgba(56,189,248,0.34)"
                      strokeWidth="1.5"
                      strokeDasharray="128 940"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="absolute top-1/2 -left-1 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                  <span className="absolute -bottom-0.5 right-[28%] w-1.5 h-1.5 rounded-full bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
                </div>
              </div>

              {/* Ring 2 (CCW 48s, dashed thin border + 1 satellite) */}
              <div
                data-orbit-ring="2"
                style={{ animationDelay: '60ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[200px] h-[200px] sm:w-[266px] sm:h-[266px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationDuration: '48s', animationPlayState: loopState }}
                  className="editorial-anim-spin-rev absolute inset-0 rounded-full border border-dashed border-sky-400/20 will-change-transform"
                >
                  <span className="absolute top-1/2 -right-1 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.9)]" />
                </div>
              </div>

              {/* Ring 1 (innermost breathing glow ring) */}
              <div
                data-orbit-ring="1"
                style={{ animationDelay: '0ms' }}
                className={`${
                  stageHasEntered ? 'editorial-ring-reveal' : 'opacity-0'
                } absolute w-[150px] h-[150px] sm:w-[196px] sm:h-[196px] will-change-[transform,opacity]`}
              >
                <div
                  style={{ animationPlayState: loopState }}
                  className="editorial-anki-inner-breath absolute inset-0 rounded-full border border-sky-400/30 shadow-[0_0_24px_rgba(56,189,248,0.14)] will-change-[transform,opacity]"
                />
              </div>
            </div>

            {/* Calm borderless circular Anki emblem center (zooms in cleanly after rings) */}
            <div
              style={{ animationDelay: '220ms' }}
              className={`${
                stageHasEntered ? 'editorial-anki-calm-enter' : 'opacity-0'
              } group relative z-20 flex items-center justify-center w-32 h-32 sm:w-44 sm:h-44 rounded-full overflow-hidden will-change-[transform,opacity]`}
            >
              {/* Pulsing radial glow behind Anki stars (pure #38bdf8, zero teal/green) */}
              <div
                aria-hidden="true"
                style={{ animationPlayState: loopState }}
                className="editorial-anim-anki-glow pointer-events-none absolute inset-2 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,0.32)_0%,rgba(56,189,248,0.10)_50%,transparent_74%)] will-change-[transform,opacity]"
              />
              <div className="relative z-10 w-[76%] h-[76%] rounded-full overflow-hidden">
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

            {/* 2-layer floating pills: .pill-orbit-slot (static orbit + enter/exit) / .pill-float-body (independent idle float) */}
            <div
              aria-label="Fitur menu Philia Tracker"
              className="pointer-events-none absolute inset-0 z-10"
            >
              {isCompact
                ? MOBILE_HEX_SLOTS.map((slot, slotIdx) => {
                    const pill = SIDEBAR_ORBIT_PILLS[(mobileStartIdx + slotIdx) % totalPills];
                    const Icon = pill.Icon;
                    const inwardX = clampGlideOffset(-slot.dx * 0.16);
                    const inwardY = clampGlideOffset(-slot.dy * 0.16);
                    const isShown = mobileStaticShown || mobilePhase === 'shown';
                    const transitionCss = mobileStaticShown
                      ? 'none'
                      : mobilePhase === 'exiting'
                        ? 'transform 420ms cubic-bezier(0.4, 0, 0.8, 0.2), opacity 340ms ease-in'
                        : 'transform 580ms cubic-bezier(0.22, 1, 0.36, 1), opacity 420ms ease-out';
                    const delayMs = mobileStaticShown
                      ? 0
                      : mobilePhase === 'exiting'
                        ? slotIdx * 70
                        : 180 + slotIdx * 140;

                    return (
                      <div
                        key={`mobile-${mobileBatchIdx}-${slotIdx}-${pill.id}`}
                        data-hero-pill={pill.id}
                        style={{
                          left: `calc(50% + ${slot.dx}px)`,
                          top: `calc(50% + ${slot.dy}px)`,
                          transform: isShown
                            ? 'translate3d(0, 0, 0) scale(1)'
                            : `translate3d(${inwardX}px, ${inwardY}px, 0) scale(0.6)`,
                          opacity: isShown ? 1 : 0,
                          transition: transitionCss,
                          transitionDelay: `${delayMs}ms`,
                        }}
                        className="pill-orbit-slot absolute -translate-x-1/2 -translate-y-1/2 will-change-[transform,opacity]"
                      >
                        <div
                          style={{
                            animationDuration: `${pill.floatDuration}s`,
                            animationDelay: `${pill.floatDelay}s`,
                            animationPlayState: loopState,
                          }}
                          className="pill-float-body bg-[#0b1929]/92 border border-sky-400/28 text-slate-100 text-[10px] sm:text-[11px] font-semibold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full shadow-[0_8px_20px_rgba(2,10,20,0.45)] inline-flex items-center gap-1.5 whitespace-nowrap will-change-transform"
                        >
                          <Icon className="w-3 h-3 text-sky-400 shrink-0" aria-hidden="true" />
                          <span>{pill.label}</span>
                        </div>
                      </div>
                    );
                  })
                : SIDEBAR_ORBIT_PILLS.map((pill) => {
                    const Icon = pill.Icon;
                    const inwardX = clampGlideOffset(-pill.dxDesktop * 0.24);
                    const inwardY = clampGlideOffset(-pill.dyDesktop * 0.24);
                    const delayMs = reducedMotion ? 0 : 520 + pill.burstOrder * 145;

                    return (
                      <div
                        key={pill.id}
                        data-hero-pill={pill.id}
                        style={
                          {
                            left: `calc(50% + ${pill.dxDesktop}px)`,
                            top: `calc(50% + ${pill.dyDesktop}px)`,
                            '--glide-x': `${inwardX}px`,
                            '--glide-y': `${inwardY}px`,
                            animationDelay: `${delayMs}ms`,
                          } as React.CSSProperties
                        }
                        className={`pill-orbit-slot absolute -translate-x-1/2 -translate-y-1/2 will-change-[transform,opacity] ${
                          stageHasEntered ? 'editorial-pill-slot-enter' : 'opacity-0'
                        }`}
                      >
                        <div
                          style={{
                            animationDuration: `${pill.floatDuration}s`,
                            animationDelay: `${pill.floatDelay}s`,
                            animationPlayState: loopState,
                          }}
                          className="pill-float-body bg-[#0b1929]/92 border border-sky-400/28 text-slate-100 text-[10px] sm:text-[11px] font-semibold px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full shadow-[0_8px_20px_rgba(2,10,20,0.45)] inline-flex items-center gap-1.5 whitespace-nowrap will-change-transform"
                        >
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
