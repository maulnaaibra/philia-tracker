import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calculator } from 'lucide-react';
import {
  JLPT_MILESTONES,
  type JlptMilestoneCode,
} from '../../lib/publicShowcase';
import { AnimatedNumber } from '../AnimatedNumber';

export interface JlptCalculatorSectionProps {
  title: string;
  onApplyGoal: (minutes: number) => void;
}

const CALC_PRESETS = [45, 75, 90, 120, 180] as const;

const CALC_DEMO_STEPS: ReadonlyArray<{
  code: JlptMilestoneCode;
  minutes: (typeof CALC_PRESETS)[number];
}> = [
  { code: 'N1', minutes: 180 },
  { code: 'N2', minutes: 120 },
  { code: 'N3', minutes: 90 },
  { code: 'N4', minutes: 75 },
  { code: 'N5', minutes: 45 },
];

export function JlptCalculatorSection({
  title,
  onApplyGoal,
}: JlptCalculatorSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const milestoneGridRef = useRef<HTMLDivElement>(null);
  const milestoneBtnRefs = useRef<Map<JlptMilestoneCode, HTMLButtonElement>>(
    new Map()
  );
  const demoStepRef = useRef(0);
  const sliderValueRef = useRef(180);
  const sliderRafRef = useRef(0);
  const userInteractedRef = useRef(false);

  const [selectedMilestoneCode, setSelectedMilestoneCode] =
    useState<JlptMilestoneCode>('N1');
  const [calcMinutes, setCalcMinutes] = useState(180);
  const [sliderValue, setSliderValue] = useState(180);
  const [calcRevision, setCalcRevision] = useState(0);
  const [calcRevealed, setCalcRevealed] = useState(false);
  const [calcInView, setCalcInView] = useState(false);
  const [userInteracted, setUserInteracted] = useState(false);
  const [reducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );
  const [baseTimestamp] = useState(() => Date.now());
  const [milestoneRail, setMilestoneRail] = useState({
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    ready: false,
  });

  const stopAutoDemo = useCallback(() => {
    if (sliderRafRef.current) {
      window.cancelAnimationFrame(sliderRafRef.current);
      sliderRafRef.current = 0;
    }
    if (!userInteractedRef.current) {
      userInteractedRef.current = true;
      setUserInteracted(true);
    }
  }, []);

  // Observe section visibility for entrance + auto-loop lifecycle
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const visible = Boolean(entry?.isIntersecting);
        setCalcInView(visible);
        if (visible) setCalcRevealed(true);
      },
      { threshold: 0.2 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Measure active milestone button geometry for GPU-only gliding rail
  useEffect(() => {
    const grid = milestoneGridRef.current;
    if (!grid) return;
    let rafId = 0;

    const measure = () => {
      const btn = milestoneBtnRefs.current.get(selectedMilestoneCode);
      if (!btn) return;
      setMilestoneRail({
        x: btn.offsetLeft,
        y: btn.offsetTop,
        w: btn.offsetWidth,
        h: btn.offsetHeight,
        ready: true,
      });
    };

    const scheduleMeasure = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(measure);
    };

    scheduleMeasure();

    const ro = new ResizeObserver(scheduleMeasure);
    ro.observe(grid);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [selectedMilestoneCode]);

  // Smooth auto-loop demo when visible and untouched (disabled on reduced motion)
  useEffect(() => {
    if (!calcInView || userInteracted || reducedMotion) {
      if (sliderRafRef.current) {
        window.cancelAnimationFrame(sliderRafRef.current);
        sliderRafRef.current = 0;
      }
      return;
    }

    const animateSliderTo = (target: number) => {
      if (sliderRafRef.current) {
        window.cancelAnimationFrame(sliderRafRef.current);
        sliderRafRef.current = 0;
      }
      const from = sliderValueRef.current;
      if (from === target) return;
      const startTime = performance.now();
      const duration = 620;

      const step = (now: number) => {
        if (userInteractedRef.current) {
          sliderRafRef.current = 0;
          return;
        }
        const elapsed = now - startTime;
        const p = Math.min(elapsed / duration, 1);
        const eased = 1 - (1 - p) ** 3;
        const nextVal = p >= 1 ? target : from + (target - from) * eased;
        sliderValueRef.current = nextVal;
        setSliderValue(nextVal);
        if (p < 1) {
          sliderRafRef.current = window.requestAnimationFrame(step);
        } else {
          sliderRafRef.current = 0;
        }
      };

      sliderRafRef.current = window.requestAnimationFrame(step);
    };

    const intervalId = window.setInterval(() => {
      if (userInteractedRef.current) return;
      demoStepRef.current = (demoStepRef.current + 1) % CALC_DEMO_STEPS.length;
      const nextStep = CALC_DEMO_STEPS[demoStepRef.current];
      setSelectedMilestoneCode(nextStep.code);
      setCalcMinutes(nextStep.minutes);
      setCalcRevision((r) => r + 1);
      animateSliderTo(nextStep.minutes);
    }, 2800);

    return () => {
      window.clearInterval(intervalId);
      if (sliderRafRef.current) {
        window.cancelAnimationFrame(sliderRafRef.current);
        sliderRafRef.current = 0;
      }
    };
  }, [calcInView, userInteracted, reducedMotion]);

  const calculatorResult = useMemo(() => {
    const target =
      JLPT_MILESTONES.find((m) => m.code === selectedMilestoneCode) ??
      JLPT_MILESTONES[0];
    const totalMinutesNeeded = target.hours * 60;
    const daysNeeded = Math.max(1, Math.ceil(totalMinutesNeeded / calcMinutes));
    const monthsNeeded = Number((daysNeeded / 30).toFixed(1));
    const targetDate = new Date(baseTimestamp + daysNeeded * 86_400_000);
    const etaLabel = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
    }).format(targetDate);

    const animeEpisodes = Math.round((target.hours * 0.45 * 60) / 24);
    const mangaVolumes = Math.round(target.hours * 0.35 * 1.4);
    const estimatedCards = Math.round(target.hours * 4.5);
    const weeklyHours = Number(((calcMinutes * 7) / 60).toFixed(1));

    return {
      target,
      daysNeeded,
      monthsNeeded,
      etaLabel,
      weeklyHours,
      animeEpisodes,
      mangaVolumes,
      estimatedCards,
    };
  }, [baseTimestamp, calcMinutes, selectedMilestoneCode]);

  const isDemoActive = calcInView && !userInteracted && !reducedMotion;
  const displayMinutes = Math.round(sliderValue);
  const sliderPct = ((sliderValue - 30) / (240 - 30)) * 100;
  const presetIdx = CALC_PRESETS.indexOf(
    calcMinutes as (typeof CALC_PRESETS)[number]
  );

  return (
    <section id="kalkulator" ref={sectionRef} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-400">
            <Calculator className="w-3.5 h-3.5" />
            SIMULASI RENCANA BELAJAR
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold text-white">{title}</h2>
          <p className="text-sm font-medium text-slate-400">
            Atur durasi immersion harian untuk menghitung perkiraan waktu
            mencapai level JLPT tujuanmu.
          </p>
        </div>
      </div>

      <div className="rounded-3xl bg-[#0e1c2e] border border-sky-400/15 p-5 sm:p-7 space-y-6">
        {/* 1. Milestone selector: N1 -> N5 */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              1. Pilih Target Milestone JLPT
            </label>
            {isDemoActive && (
              <span className="text-[10px] font-semibold text-sky-300/80 bg-sky-500/10 border border-sky-400/20 px-2 py-0.5 rounded-full whitespace-nowrap">
                Demo otomatis
              </span>
            )}
          </div>

          <div
            ref={milestoneGridRef}
            className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
          >
            {/* Gliding active rail indicator (#38bdf8, GPU transform-only) */}
            <div
              aria-hidden="true"
              style={{
                width: `${milestoneRail.w}px`,
                height: `${milestoneRail.h}px`,
                transform: `translate3d(${milestoneRail.x}px, ${milestoneRail.y}px, 0)`,
                opacity: milestoneRail.ready ? 1 : 0,
              }}
              className="pointer-events-none absolute top-0 left-0 z-10 rounded-xl border-[1.5px] border-sky-400 bg-sky-500/12 shadow-[inset_0_1px_0_rgba(56,189,248,0.35)] transition-[transform,opacity] duration-[340ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none will-change-transform"
            />
            {JLPT_MILESTONES.map((item, idx) => {
              const active = item.code === selectedMilestoneCode;
              return (
                <button
                  key={item.code}
                  ref={(el) => {
                    if (el) milestoneBtnRefs.current.set(item.code, el);
                    else milestoneBtnRefs.current.delete(item.code);
                  }}
                  type="button"
                  aria-pressed={active}
                  onPointerDown={stopAutoDemo}
                  onFocus={stopAutoDemo}
                  onClick={() => {
                    stopAutoDemo();
                    if (item.code !== selectedMilestoneCode) {
                      setSelectedMilestoneCode(item.code);
                      setCalcRevision((r) => r + 1);
                    }
                  }}
                  style={{
                    transitionDelay: calcRevealed ? `${idx * 40}ms` : '0ms',
                  }}
                  className={`relative z-20 min-w-0 p-3 rounded-xl text-left border transition-[transform,opacity,background-color,border-color] duration-[420ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none cursor-pointer ${
                    idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                  } ${
                    calcRevealed
                      ? 'opacity-100 translate-y-0'
                      : 'opacity-0 translate-y-2.5'
                  } ${
                    active
                      ? 'bg-transparent border-transparent'
                      : 'bg-[#0b1623] border-sky-400/15 hover:bg-white/[0.06] hover:border-sky-400/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span
                      className={`text-sm font-bold whitespace-nowrap transition-colors duration-200 ${
                        active ? 'text-sky-300' : 'text-white'
                      }`}
                    >
                      JLPT {item.code}
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-400 shrink-0">
                      {item.hours.toLocaleString('id-ID')}j
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-slate-400 mt-0.5 truncate">
                    {item.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Daily commitment controls + Result panel */}
        <div className="grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="calc-daily-slider"
                className="text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                2. Komitmen Immersion Harian
              </label>
              <span className="text-sm font-semibold tabular-nums text-sky-300 whitespace-nowrap">
                {displayMinutes} menit / hari (
                {(displayMinutes / 60).toFixed(1)} jam)
              </span>
            </div>

            <input
              id="calc-daily-slider"
              type="range"
              min={30}
              max={240}
              step={isDemoActive ? 1 : 15}
              value={sliderValue}
              onPointerDown={stopAutoDemo}
              onFocus={stopAutoDemo}
              onChange={(e) => {
                stopAutoDemo();
                const raw = Number(e.target.value);
                const snapped = Math.min(
                  240,
                  Math.max(30, Math.round(raw / 15) * 15)
                );
                sliderValueRef.current = snapped;
                setSliderValue(snapped);
                setCalcMinutes(snapped);
                setCalcRevision((r) => r + 1);
              }}
              style={{
                background: `linear-gradient(to right, #38bdf8 0%, #38bdf8 ${sliderPct}%, rgba(255, 255, 255, 0.16) ${sliderPct}%, rgba(255, 255, 255, 0.16) 100%)`,
              }}
              className="landing-calc-slider w-full cursor-pointer"
            />

            <div className="relative grid grid-cols-5 gap-1.5 w-full">
              <span
                aria-hidden="true"
                style={{
                  width: 'calc((100% - 1.5rem) / 5)',
                  transform:
                    presetIdx >= 0
                      ? `translate3d(calc(${presetIdx} * (100% + 0.375rem)), 0, 0)`
                      : 'translate3d(0, 0, 0)',
                  opacity: presetIdx >= 0 ? 1 : 0,
                }}
                className="pointer-events-none absolute top-0 left-0 z-10 h-full rounded-full border border-sky-400 bg-sky-500/20 transition-[transform,opacity] duration-[300ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none will-change-transform"
              />
              {CALC_PRESETS.map((preset) => {
                const active = calcMinutes === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onPointerDown={stopAutoDemo}
                    onFocus={stopAutoDemo}
                    onClick={() => {
                      stopAutoDemo();
                      sliderValueRef.current = preset;
                      setSliderValue(preset);
                      if (calcMinutes !== preset) {
                        setCalcMinutes(preset);
                        setCalcRevision((r) => r + 1);
                      }
                    }}
                    className={`relative z-20 min-w-0 py-1.5 rounded-full text-xs font-semibold tabular-nums text-center border transition-colors cursor-pointer ${
                      active
                        ? 'bg-transparent text-sky-200 border-transparent'
                        : 'bg-[#0b1623] text-slate-300 border-sky-400/15 hover:bg-white/[0.1]'
                    }`}
                  >
                    {preset}m
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative overflow-hidden lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-[#0b1623] border border-sky-400/15 space-y-5">
            {/* One-shot diagonal light-sweep when calculator values change */}
            {calcRevision > 0 && (
              <span
                key={`sweep-${calcRevision}`}
                aria-hidden="true"
                className="editorial-calc-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,transparent_0%,rgba(56,189,248,0.24)_50%,transparent_100%)] will-change-transform"
              />
            )}

            <div
              key={calcRevision > 0 ? `settle-${calcRevision}` : 'settle-init'}
              className={`relative z-10 flex items-start justify-between gap-3 ${
                calcRevision > 0 ? 'editorial-calc-settle' : ''
              }`}
            >
              <div className="min-w-0">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Estimasi Tercapai
                </span>
                <div className="text-2xl sm:text-3xl font-bold text-white mt-0.5 tabular-nums">
                  {calculatorResult.etaLabel}
                </div>
                <p className="text-xs font-medium text-slate-400 mt-1 tabular-nums">
                  Sekitar{' '}
                  <strong className="font-bold tabular-nums text-sky-300">
                    <AnimatedNumber value={calculatorResult.daysNeeded} /> hari
                  </strong>{' '}
                  ({calculatorResult.monthsNeeded} bulan) dengan {calcMinutes}{' '}
                  mnt/hari.
                </p>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-right shrink-0">
                <div className="text-[10px] font-semibold uppercase text-slate-300">
                  Beban Mingguan
                </div>
                <div className="text-sm font-bold tabular-nums text-sky-300">
                  <AnimatedNumber
                    value={calculatorResult.weeklyHours}
                    decimals={1}
                    suffix=" jam/mgg"
                  />
                </div>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-3 gap-2.5">
              <div className="p-3 rounded-xl bg-[#0e1c2e] border border-sky-400/15 min-w-0">
                <div className="text-[11px] font-medium text-slate-400">
                  Anime
                </div>
                <div className="text-base font-bold tabular-nums text-white mt-0.5">
                  ~<AnimatedNumber value={calculatorResult.animeEpisodes} />
                </div>
                <div className="text-[10px] font-medium text-slate-500">
                  episode
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0e1c2e] border border-sky-400/15 min-w-0">
                <div className="text-[11px] font-medium text-slate-400">
                  Manga
                </div>
                <div className="text-base font-bold tabular-nums text-white mt-0.5">
                  ~<AnimatedNumber value={calculatorResult.mangaVolumes} />
                </div>
                <div className="text-[10px] font-medium text-slate-500">
                  volume
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0e1c2e] border border-sky-400/15 min-w-0">
                <div className="text-[11px] font-medium text-slate-400">
                  Anki Mining
                </div>
                <div className="text-base font-bold tabular-nums text-white mt-0.5">
                  ~<AnimatedNumber value={calculatorResult.estimatedCards} />
                </div>
                <div className="text-[10px] font-medium text-slate-500">
                  kartu kosakata
                </div>
              </div>
            </div>

            <button
              type="button"
              onPointerDown={stopAutoDemo}
              onClick={() => {
                stopAutoDemo();
                onApplyGoal(calcMinutes);
              }}
              className="relative z-10 w-full py-3 rounded-full bg-sky-500 hover:bg-sky-400 text-[#06131f] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              Terapkan Target {calcMinutes} mnt/hari ke Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
