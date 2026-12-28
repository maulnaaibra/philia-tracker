import { useEffect, useRef, useState } from 'react';

interface EditorialStatsProps {
  catalogTotal: number;
}

const COUNT_UP_MS = 900;
const HOLD_MS = 3000;
const CYCLE_MS = COUNT_UP_MS + HOLD_MS;

export function EditorialStats({ catalogTotal }: EditorialStatsProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const targetRef = useRef(catalogTotal);
  const lastRenderedRef = useRef<[number, number, number]>([0, 0, 0]);

  const [inView, setInView] = useState(false);
  const [counts, setCounts] = useState<[number, number, number]>(() => {
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    const initial: [number, number, number] = reduced
      ? [catalogTotal, 180, 60]
      : [0, 0, 0];
    return initial;
  });

  useEffect(() => {
    targetRef.current = catalogTotal;
  }, [catalogTotal]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reducedMotion = Boolean(mq?.matches);
    let isIntersecting = false;
    let raf = 0;
    let cycleStart = 0;

    const commitCounts = (a: number, b: number, c: number) => {
      const prev = lastRenderedRef.current;
      if (prev[0] === a && prev[1] === b && prev[2] === c) return;
      lastRenderedRef.current = [a, b, c];
      setCounts([a, b, c]);
    };

    const stopLoop = () => {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const tick = (now: number) => {
      if (!isIntersecting || reducedMotion) {
        raf = 0;
        return;
      }

      const elapsed = (now - cycleStart) % CYCLE_MS;
      const mediaTarget = targetRef.current;

      if (elapsed < COUNT_UP_MS) {
        const t = elapsed / COUNT_UP_MS;
        // easeOutCubic
        const eased = 1 - Math.pow(1 - t, 3);
        commitCounts(
          Math.round(mediaTarget * eased),
          Math.round(180 * eased),
          Math.round(60 * eased)
        );
      } else {
        // Hold smoothly at exact final targets for ~3s (0 React re-renders during hold)
        commitCounts(mediaTarget, 180, 60);
      }

      raf = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (!isIntersecting || reducedMotion || raf) return;
      cycleStart = performance.now();
      raf = window.requestAnimationFrame(tick);
    };

    const onMotionChange = () => {
      reducedMotion = Boolean(mq?.matches);
      if (reducedMotion) {
        stopLoop();
        commitCounts(targetRef.current, 180, 60);
      } else {
        startLoop();
      }
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        isIntersecting = Boolean(entry?.isIntersecting);
        if (isIntersecting) {
          setInView(true);
          if (reducedMotion) {
            commitCounts(targetRef.current, 180, 60);
          } else {
            startLoop();
          }
        } else {
          stopLoop();
        }
      },
      { threshold: 0.2 }
    );

    mq?.addEventListener?.('change', onMotionChange);
    io.observe(el);

    return () => {
      stopLoop();
      io.disconnect();
      mq?.removeEventListener?.('change', onMotionChange);
    };
  }, []);

  const items = [
    {
      display: `${counts[0].toLocaleString('id-ID')}+`,
      label: 'Katalog media bergambar',
      colorClass: 'text-[var(--accent-strong)]',
    },
    {
      display: String(counts[1]),
      label: 'Target streak konsisten',
      colorClass: 'text-[var(--accent)]',
    },
    {
      display: `${counts[2]} FPS`,
      label: 'Dashboard ringan & mulus',
      colorClass: 'text-[var(--text-primary)]',
    },
  ];

  return (
    <section
      ref={sectionRef}
      className="relative w-full bg-[var(--bg-page)] text-[var(--text-primary)] py-16 sm:py-20 overflow-x-clip overflow-y-hidden"
    >
      {/* Subtle orbital rings background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[-140px] sm:right-[-60px] top-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[640px] sm:h-[640px]"
      >
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              animationDelay: `${i * 1.1}s`,
              boxShadow: 'inset 0 0 0 1px rgba(var(--accent-rgb), 0.16)',
            }}
            className="editorial-anim-pulse absolute inset-0 rounded-full"
          />
        ))}
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 space-y-6">
        <p className="text-sm sm:text-base font-medium text-[var(--text-muted)]">
          Dirancang ringan untuk kebiasaan immersion jangka panjang.
        </p>

        <div className="space-y-2 sm:space-y-4">
          {items.map((stat, idx) => (
            <div
              key={stat.label}
              style={{ transitionDelay: `${idx * 80}ms` }}
              className={`py-6 sm:py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-6 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
                inView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
              }`}
            >
              <div
                className={`font-extrabold tabular-nums tracking-tight leading-none text-[clamp(3.1rem,9.5vw,6rem)] ${stat.colorClass}`}
              >
                {stat.display}
              </div>
              <div className="text-lg sm:text-2xl lg:text-3xl font-semibold text-[var(--text-secondary)] sm:text-right">
                {stat.label}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
