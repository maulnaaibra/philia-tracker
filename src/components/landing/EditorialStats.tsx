import { useEffect, useRef, useState } from 'react';

interface EditorialStatsProps {
  catalogTotal: number;
}

interface StatItem {
  value: number;
  suffix: string;
  label: string;
  colorClass: string;
  format?: 'id';
}

export function EditorialStats({ catalogTotal }: EditorialStatsProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [started, setStarted] = useState(false);
  const [progress, setProgress] = useState(0);

  const stats: StatItem[] = [
    {
      value: catalogTotal,
      suffix: '+',
      label: 'Katalog media bergambar',
      colorClass: 'text-[#ff4d1a]',
      format: 'id',
    },
    {
      value: 180,
      suffix: '',
      label: 'Target streak konsisten',
      colorClass: 'text-[#c8ff2e]',
    },
    {
      value: 60,
      suffix: 'FPS',
      label: 'Dashboard ringan & mulus',
      colorClass: 'text-[#f4f1ea]',
    },
  ];

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setStarted(true);
        if (reduced) {
          setProgress(1);
        }
        io.disconnect();
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!started || progress >= 1) return;
    let raf = 0;
    const startAt = performance.now();
    const duration = 1200;

    const tick = (now: number) => {
      const t = Math.min((now - startAt) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setProgress(eased);
      if (t < 1) raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [started, progress]);

  return (
    <section
      ref={sectionRef}
      className="relative w-full bg-[#0e0f12] text-[#f4f1ea] [color-scheme:dark] py-20 sm:py-28 overflow-x-clip overflow-y-hidden"
    >
      {/* Subtle orbital rings background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-[-140px] sm:right-[-60px] top-1/2 -translate-y-1/2 w-[520px] h-[520px] sm:w-[680px] sm:h-[680px]"
      >
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            style={{ animationDelay: `${i * 1.1}s` }}
            className="editorial-anim-pulse absolute inset-0 rounded-full border border-[#2b44ff]/45"
          />
        ))}
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 lg:px-10 space-y-6">
        <p className="text-sm sm:text-base font-medium text-[#f4f1ea]/65">
          Bukan cuma tampilan cantik.
        </p>

        <div className="divide-y divide-[#f4f1ea]/15 border-t border-b border-[#f4f1ea]/15">
          {stats.map((stat, idx) => {
            const currentVal = Math.round(stat.value * progress);
            const display =
              stat.format === 'id'
                ? currentVal.toLocaleString('id-ID')
                : String(currentVal);
            return (
              <div
                key={stat.label}
                style={{ transitionDelay: `${idx * 90}ms` }}
                className={`py-6 sm:py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-6 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${
                  started ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
                }`}
              >
                <div
                  className={`font-display tabular-nums leading-[0.9] text-[clamp(3.6rem,11vw,7.2rem)] ${stat.colorClass}`}
                >
                  {display}
                  {stat.suffix}
                </div>
                <div className="text-lg sm:text-2xl lg:text-3xl font-semibold text-[#f4f1ea]/85 sm:text-right">
                  {stat.label}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
