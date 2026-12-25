import { useEffect, useState } from 'react';

const PRELOADER_KEY = 'philia_editorial_preloader_v1';
const DURATION_MS = 1250;

function shouldSkipPreloader(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return true;
  try {
    return window.sessionStorage.getItem(PRELOADER_KEY) === '1';
  } catch {
    return false;
  }
}

export function EditorialPreloader() {
  const [visible, setVisible] = useState(() => !shouldSkipPreloader());
  const [leaving, setLeaving] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!visible) return;
    try {
      window.sessionStorage.setItem(PRELOADER_KEY, '1');
    } catch {
      // abaikan bila storage diblokir
    }

    let raf = 0;
    let hideTimer = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const raw = Math.min((now - start) / DURATION_MS, 1);
      // easeOutQuart agar angka terasa cepat lalu melambat mulus di 100
      const eased = 1 - Math.pow(1 - raw, 4);
      setProgress(eased);
      if (raw < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setLeaving(true);
        hideTimer = window.setTimeout(() => setVisible(false), 320);
      }
    };

    raf = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(hideTimer);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      aria-hidden={leaving}
      role="status"
      aria-label="Menyiapkan ruang immersion Philia Tracker"
      className={`fixed inset-0 z-50 bg-[#0e0f12] text-[#f4f1ea] flex flex-col justify-between p-6 sm:p-10 transition-[opacity,transform] duration-300 ease-out ${
        leaving ? 'opacity-0 -translate-y-4 pointer-events-none' : 'opacity-100 translate-y-0'
      }`}
    >
      {/* Top-left logo */}
      <div className="font-display text-2xl sm:text-3xl tracking-wide text-[#f4f1ea]">
        PHILIA<span className="text-[#ff4d1a]">°</span>
      </div>

      {/* Center orbital rings */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full border border-[#f4f1ea]/15 editorial-anim-spin"
            style={{ animationDuration: '6s' }}
          >
            <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-[#2b44ff]" />
          </div>
          <div
            className="absolute inset-7 rounded-full border border-[#f4f1ea]/20 editorial-anim-spin-rev"
            style={{ animationDuration: '4.5s' }}
          >
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[#c8ff2e]" />
          </div>
          <div
            className="absolute inset-16 rounded-full border border-[#f4f1ea]/25 editorial-anim-spin"
            style={{ animationDuration: '3.2s' }}
          >
            <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[#ff4d1a]" />
          </div>
        </div>
      </div>

      {/* Bottom info & giant counter */}
      <div className="relative z-10 flex items-end justify-between gap-4">
        <p className="text-xs sm:text-sm font-medium text-[#f4f1ea]/75">
          Menyiapkan ruang immersion
        </p>
        <div className="font-display tabular-nums text-[5.25rem] sm:text-[9rem] leading-[0.85] text-[#f4f1ea]">
          {Math.round(progress * 100)}
        </div>
      </div>

      {/* Progress bar oranye tipis */}
      <div className="absolute left-6 right-6 sm:left-10 sm:right-10 bottom-4 sm:bottom-5 h-[3px] bg-[#f4f1ea]/15 overflow-hidden rounded-full">
        <div
          className="h-full bg-[#ff4d1a] origin-left"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}
