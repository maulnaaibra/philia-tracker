import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';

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
const SHAPES = [
  { label: 'Anki', color: '#38bdf8' },
  { label: 'Baca', color: '#0ea5e9' },
  { label: 'Dengar', color: '#818cf8' },
  { label: 'Streak', color: '#7dd3fc' },
];

export function EditorialBento() {
  const sectionRef = useRef<HTMLElement>(null);
  const chartCardRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [chartVisible, setChartVisible] = useState(false);
  const [morphed, setMorphed] = useState<boolean[]>([false, true, false, true]);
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
        if (entry?.isIntersecting) {
          setChartVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const toggleShape = (idx: number) => {
    setMorphed((prev) => prev.map((val, i) => (i === idx ? !val : val)));
  };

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
              {BAR_HEIGHTS.map((h, i) => {
                const shown = chartVisible || reducedMotion;
                return (
                  <div
                    key={i}
                    style={{
                      height: `${h}%`,
                      transform: shown ? 'scaleY(1)' : 'scaleY(0.05)',
                      opacity: shown ? Math.min(0.55 + i * 0.075, 1) : 0,
                      transitionDelay: reducedMotion ? '0ms' : `${i * 80}ms`,
                    }}
                    className="flex-1 rounded-lg bg-gradient-to-t from-sky-600 to-sky-300 origin-bottom will-change-transform transition-[transform,opacity] duration-[650ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                  />
                );
              })}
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

          {/* Kartu Kanan Atas */}
          <article
            style={{ transitionDelay: '160ms' }}
            className={`lg:col-span-3 rounded-3xl bg-[#0e1c2e] border border-sky-400/15 hover:border-sky-400/35 text-white min-h-[245px] p-7 flex flex-col justify-between overflow-hidden transition-[opacity,transform,border-color] duration-500 ease-out motion-reduce:transition-none ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
            }`}
          >
            <svg aria-hidden="true" viewBox="0 0 260 120" className="w-full h-28 overflow-visible">
              <path
                d="M12,102 C95,102 108,20 248,20"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {reducedMotion ? (
                <circle cx="136" cy="58" r="10" fill="#7dd3fc" />
              ) : (
                <circle r="10" fill="#7dd3fc">
                  <animateMotion
                    dur="3.6s"
                    repeatCount="indefinite"
                    path="M12,102 C95,102 108,20 248,20"
                  />
                </circle>
              )}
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

          {/* Kartu Bawah Lebar */}
          <article
            style={{ transitionDelay: '220ms' }}
            className={`lg:col-span-7 rounded-3xl bg-[#0e1c2e] border border-sky-400/15 hover:border-sky-400/35 text-white min-h-[245px] p-7 flex flex-col justify-between overflow-hidden transition-[opacity,transform,border-color] duration-500 ease-out motion-reduce:transition-none ${
              visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
            }`}
          >
            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-4 sm:gap-5 py-2">
              {SHAPES.map((shape, idx) => {
                const isCircle = morphed[idx];
                return (
                  <button
                    key={shape.label}
                    type="button"
                    onClick={() => toggleShape(idx)}
                    onMouseEnter={() => toggleShape(idx)}
                    aria-label={`Ubah bentuk ${shape.label}`}
                    style={{ backgroundColor: shape.color }}
                    className={`w-16 h-16 sm:w-20 sm:h-20 cursor-pointer transition-transform duration-300 ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${
                      isCircle ? 'rounded-full rotate-45 scale-95' : 'rounded-2xl rotate-0 scale-100'
                    }`}
                  />
                );
              })}
            </div>
            <div className="space-y-1 pt-4">
              <h3 className="text-2xl font-bold tracking-tight text-white">
                Review &amp; Interaksi
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed max-w-[44ch]">
                Kartu kosakata FSRS, integrasi AnkiConnect, dan reader novel interaktif di satu tempat.
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
