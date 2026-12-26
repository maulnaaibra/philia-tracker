import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ReviewInteractionCard } from './ReviewInteractionCard';

const OwlGlobeCanvas = lazy(() => import('./OwlGlobeCanvas'));

function StaticWireframeFallback() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 320"
      className="w-56 h-56 sm:w-64 sm:h-64"
    >
      <circle cx="160" cy="160" r="112" fill="none" stroke="#38bdf8" strokeOpacity="0.32" strokeWidth="1.5" />
      <ellipse cx="160" cy="160" rx="112" ry="42" fill="none" stroke="#38bdf8" strokeOpacity="0.26" strokeWidth="1.5" />
      <ellipse cx="160" cy="160" rx="112" ry="78" fill="none" stroke="#38bdf8" strokeOpacity="0.18" strokeWidth="1.2" />
      <ellipse cx="160" cy="160" rx="44" ry="112" fill="none" stroke="#38bdf8" strokeOpacity="0.26" strokeWidth="1.5" />
      <ellipse cx="160" cy="160" rx="82" ry="112" fill="none" stroke="#38bdf8" strokeOpacity="0.18" strokeWidth="1.2" />
      <line x1="48" y1="160" x2="272" y2="160" stroke="#38bdf8" strokeOpacity="0.2" strokeWidth="1.2" />
    </svg>
  );
}

class OwlErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <StaticWireframeFallback />;
  }
}

const BAR_HEIGHTS = [26, 38, 50, 62, 74, 86, 98];
const HABIT_CURVE_PATH = 'M12,102 C95,102 108,20 248,20';
const HABIT_CYCLE_MS = 2400;

function solveHabitBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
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

// Fast mid-climb surge with crisp deceleration at the peak
const habitSpeedGraph = (x: number) => solveHabitBezier(0.76, 0, 0.24, 1, x);

export function EditorialBento() {
  const sectionRef = useRef<HTMLElement>(null);
  const chartCardRef = useRef<HTMLElement>(null);
  const habitCardRef = useRef<HTMLElement>(null);
  const habitPathRef = useRef<SVGPathElement>(null);
  const habitDotRef = useRef<SVGCircleElement>(null);
  const habitPulseRef = useRef<SVGCircleElement>(null);
  const [visible, setVisible] = useState(false);
  const [chartInView, setChartInView] = useState(false);
  const [habitInView, setHabitInView] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.16 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = chartCardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setChartInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = habitCardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        setHabitInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // 2.4s speed-graphed Ritme & Habit loop (stroke-dashoffset + dot + peak micro-pulse)
  useEffect(() => {
    const pathEl = habitPathRef.current;
    const dotEl = habitDotRef.current;
    const pulseEl = habitPulseRef.current;
    if (!pathEl || !dotEl || !pulseEl) return;

    const totalLen = pathEl.getTotalLength();
    pathEl.style.strokeDasharray = `${totalLen}`;

    const setStaticPeak = () => {
      const endPt = pathEl.getPointAtLength(totalLen);
      pathEl.style.strokeDashoffset = '0';
      pathEl.style.opacity = '1';
      dotEl.setAttribute('transform', `translate(${endPt.x.toFixed(2)}, ${endPt.y.toFixed(2)}) scale(1)`);
      dotEl.style.opacity = '1';
      pulseEl.setAttribute('transform', `translate(${endPt.x.toFixed(2)}, ${endPt.y.toFixed(2)}) scale(1)`);
      pulseEl.style.opacity = '0';
    };

    if (!habitInView || reducedMotion) {
      setStaticPeak();
      return;
    }

    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = (now - startTime) % HABIT_CYCLE_MS;

      if (elapsed < 1560) {
        // Climb phase with decisive cubic-bezier(0.76, 0, 0.24, 1) speed graph
        const p = elapsed / 1560;
        const e = habitSpeedGraph(p);
        const pt = pathEl.getPointAtLength(e * totalLen);
        pathEl.style.strokeDashoffset = String(totalLen * (1 - e));
        pathEl.style.opacity = '1';
        const dotScale = 0.85 + 0.15 * Math.min(1, p * 3);
        dotEl.setAttribute(
          'transform',
          `translate(${pt.x.toFixed(2)}, ${pt.y.toFixed(2)}) scale(${dotScale.toFixed(3)})`
        );
        dotEl.style.opacity = String(Math.min(1, p * 5));
        pulseEl.style.opacity = '0';
      } else if (elapsed < 2040) {
        // Peak micro-pulse phase
        const p = (elapsed - 1560) / 480;
        const endPt = pathEl.getPointAtLength(totalLen);
        pathEl.style.strokeDashoffset = '0';
        pathEl.style.opacity = '1';
        const pop = 1 + Math.sin(p * Math.PI) * 0.24;
        dotEl.setAttribute(
          'transform',
          `translate(${endPt.x.toFixed(2)}, ${endPt.y.toFixed(2)}) scale(${pop.toFixed(3)})`
        );
        dotEl.style.opacity = '1';
        const pulseScale = 1 + p * 1.45;
        const pulseOp = (1 - p) * 0.72;
        pulseEl.setAttribute(
          'transform',
          `translate(${endPt.x.toFixed(2)}, ${endPt.y.toFixed(2)}) scale(${pulseScale.toFixed(3)})`
        );
        pulseEl.style.opacity = pulseOp.toFixed(3);
      } else {
        // Fast clean sweep-out & reset
        const p = (elapsed - 2040) / (HABIT_CYCLE_MS - 2040);
        const e = p * p;
        const endPt = pathEl.getPointAtLength(totalLen);
        pathEl.style.strokeDashoffset = String(-totalLen * e);
        pathEl.style.opacity = String(Math.max(0, 1 - e));
        dotEl.setAttribute(
          'transform',
          `translate(${endPt.x.toFixed(2)}, ${endPt.y.toFixed(2)}) scale(${(1 - 0.35 * e).toFixed(3)})`
        );
        dotEl.style.opacity = String(Math.max(0, 1 - e * 1.3));
        pulseEl.style.opacity = '0';
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      setStaticPeak();
    };
  }, [habitInView, reducedMotion]);

  return (
    <section
      id="fitur"
      ref={sectionRef}
      className="relative w-full bg-[#07111c] text-white py-16 sm:py-24 overflow-x-clip"
    >
      <div className="max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 space-y-10">
        {/* Header */}
        <div
          className={`flex flex-col sm:flex-row sm:items-end justify-between gap-3 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
            visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
          }`}
        >
          <h2 className="font-display uppercase leading-[0.96] text-[clamp(2.6rem,6.5vw,4.8rem)] text-white">
            APA YANG KAMU DAPAT
          </h2>
          <span className="text-sm sm:text-base font-semibold text-sky-400/80 tabular-nums shrink-0">
            (04 fitur inti)
          </span>
        </div>

        {/* Asymmetric 4-Card Bento Grid (Unified Dark Navy Philia Tracker) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Kartu Kiri Tinggi */}
          <article
            className={`lg:col-span-5 lg:row-span-2 rounded-3xl bg-[#0e1c2e] border border-sky-400/15 hover:border-sky-400/35 text-white min-h-[360px] lg:min-h-[520px] p-7 sm:p-8 flex flex-col justify-between relative overflow-hidden transition-[opacity,transform,border-color] duration-500 ease-out motion-reduce:transition-none ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
            }`}
          >
            <div className="relative flex-1 flex items-center justify-center w-full h-64 sm:h-72 lg:h-80 min-h-[256px]">
              <OwlErrorBoundary>
                <Suspense fallback={<StaticWireframeFallback />}>
                  <OwlGlobeCanvas />
                </Suspense>
              </OwlErrorBoundary>
              <span className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-[#07111c]/60 border border-sky-400/15 text-[11px] font-medium text-slate-400/80 whitespace-nowrap">
                Geser untuk memutar
              </span>
            </div>
            <div className="space-y-1.5 relative z-10">
              <h3 className="text-2xl sm:text-[1.7rem] font-bold tracking-tight text-white">
                Immersion 3D &amp; Tracker
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed max-w-[34ch]">
                Visualisasi progres WebGL yang ringan, stopwatch persisten lintas tab, dan sinkronisasi cloud otomatis.
              </p>
            </div>
          </article>

          {/* Kartu Tengah Atas */}
          <article
            ref={chartCardRef}
            style={{ transitionDelay: '80ms' }}
            className={`lg:col-span-4 rounded-3xl bg-[#0e1c2e] border border-sky-400/15 hover:border-sky-400/35 text-white min-h-[245px] p-7 flex flex-col justify-between overflow-hidden transition-[opacity,transform,border-color] duration-500 ease-out motion-reduce:transition-none ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
            }`}
          >
            <div className="h-28 flex items-end gap-2.5 px-1" aria-hidden="true">
              {BAR_HEIGHTS.map((h, i) => (
                <div
                  key={i}
                  style={{
                    height: `${h}%`,
                    animationDelay: `${i * 110}ms`,
                    animationPlayState: chartInView ? 'running' : 'paused',
                  }}
                  className="editorial-anim-stair-bar flex-1 rounded-lg bg-gradient-to-t from-sky-600 to-sky-300 origin-bottom will-change-transform"
                />
              ))}
            </div>
            <div className="space-y-1 pt-5">
              <h3 className="text-2xl font-bold tracking-tight text-white">
                Statistik Bercerita
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Jam baca, dengar, dan target JLPT yang mudah dipahami dalam sekali lihat.
              </p>
            </div>
          </article>

          {/* Kartu Kanan Atas: Ritme & Habit (2.4s speed graph + peak micro-pulse) */}
          <article
            ref={habitCardRef}
            style={{ transitionDelay: '160ms' }}
            className={`lg:col-span-3 rounded-3xl bg-[#0e1c2e] border border-sky-400/15 hover:border-sky-400/35 text-white min-h-[245px] p-7 flex flex-col justify-between overflow-hidden transition-[opacity,transform,border-color] duration-500 ease-out motion-reduce:transition-none ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
            }`}
          >
            <svg aria-hidden="true" viewBox="0 0 260 120" className="w-full h-28 overflow-visible">
              {/* Subtle guide track */}
              <path
                d={HABIT_CURVE_PATH}
                fill="none"
                stroke="rgba(56, 189, 248, 0.16)"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {/* Active speed-graphed stroke */}
              <path
                ref={habitPathRef}
                d={HABIT_CURVE_PATH}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Peak micro-pulse halo */}
              <circle
                ref={habitPulseRef}
                cx="0"
                cy="0"
                r="11"
                fill="none"
                stroke="#7dd3fc"
                strokeWidth="2"
                opacity="0"
              />
              {/* Glowing lead dot */}
              <circle
                ref={habitDotRef}
                cx="0"
                cy="0"
                r="8.5"
                fill="#7dd3fc"
              />
            </svg>
            <div className="space-y-1 pt-3">
              <h3 className="text-2xl font-bold tracking-tight text-white">
                Ritme &amp; Habit
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Streak harian dan pace mingguan yang menjaga konsistensi.
              </p>
            </div>
          </article>

          {/* Kartu Bawah Lebar: FSRS Stack -> Sync Bridge -> Tango/Reader Stage */}
          <ReviewInteractionCard visible={visible} />
        </div>
      </div>
    </section>
  );
}
