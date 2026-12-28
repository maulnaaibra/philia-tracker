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
const SLIDER_MIN = 30;
const SLIDER_MAX = 240;

type DemoPhase = 'reset' | 'holdMin' | 'sweep' | 'holdMax';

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
  const sliderValueRef = useRef(90);
  const sliderRafRef = useRef(0);
  const userInteractedRef = useRef(false);

  const [selectedMilestoneCode, setSelectedMilestoneCode] =
    useState<JlptMilestoneCode>('N1');
  const [calcMinutes, setCalcMinutes] = useState(90);
  const [sliderValue, setSliderValue] = useState(90);
  const [calcRevision, setCalcRevision] = useState(0);
  const [milestoneRevision, setMilestoneRevision] = useState(0);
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

  const stopAutoDemo = useCallback((snapToStep = true) => {
    if (sliderRafRef.current) {
      window.cancelAnimationFrame(sliderRafRef.current);
      sliderRafRef.current = 0;
    }
    if (!userInteractedRef.current) {
      userInteractedRef.current = true;
      setUserInteracted(true);
      if (snapToStep) {
        const snapped = Math.min(
          SLIDER_MAX,
          Math.max(SLIDER_MIN, Math.round(sliderValueRef.current / 15) * 15)
        );
        sliderValueRef.current = snapped;
        setSliderValue(snapped);
        setCalcMinutes(snapped);
      }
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

  // Continuous rAF state-machine auto-loop: sweeps slider 30 -> 240, then cycles N1 -> N5
  useEffect(() => {
    if (!calcInView || userInteracted || reducedMotion) {
      if (sliderRafRef.current) {
        window.cancelAnimationFrame(sliderRafRef.current);
        sliderRafRef.current = 0;
      }
      return;
    }

    let phase: DemoPhase = 'reset';
    let phaseStart = performance.now();
    let resetFrom = sliderValueRef.current;

    const tick = (now: number) => {
      if (userInteractedRef.current) {
        sliderRafRef.current = 0;
        return;
      }

      const elapsed = now - phaseStart;

      if (phase === 'reset') {
        const duration = 320;
        const p = Math.min(elapsed / duration, 1);
        const eased = 1 - (1 - p) ** 3;
        const nextVal = p >= 1 ? SLIDER_MIN : resetFrom + (SLIDER_MIN - resetFrom) * eased;
        sliderValueRef.current = nextVal;
        setSliderValue(nextVal);
        if (p >= 1) {
          phase = 'holdMin';
          phaseStart = now;
        }
      } else if (phase === 'holdMin') {
        if (elapsed >= 260) {
          phase = 'sweep';
          phaseStart = now;
        }
      } else if (phase === 'sweep') {
        const duration = 2300;
        const p = Math.min(elapsed / duration, 1);
        const eased = p < 0.5 ? 4 * p * p * p : 1 - ((-2 * p + 2) ** 3) / 2;
        const nextVal =
          p >= 1 ? SLIDER_MAX : SLIDER_MIN + (SLIDER_MAX - SLIDER_MIN) * eased;
        sliderValueRef.current = nextVal;
        setSliderValue(nextVal);
        if (p >= 1) {
          phase = 'holdMax';
          phaseStart = now;
        }
      } else if (phase === 'holdMax') {
        if (elapsed >= 850) {
          demoStepRef.current = (demoStepRef.current + 1) % JLPT_MILESTONES.length;
          const nextMilestone = JLPT_MILESTONES[demoStepRef.current];
          setSelectedMilestoneCode(nextMilestone.code);
          setMilestoneRevision((m) => m + 1);
          setCalcRevision((r) => r + 1);
          resetFrom = sliderValueRef.current;
          phase = 'reset';
          phaseStart = now;
        }
      }

      sliderRafRef.current = window.requestAnimationFrame(tick);
    };

    sliderRafRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (sliderRafRef.current) {
        window.cancelAnimationFrame(sliderRafRef.current);
        sliderRafRef.current = 0;
      }
    };
  }, [calcInView, userInteracted, reducedMotion]);

  const isDemoActive = calcInView && !userInteracted && !reducedMotion;
  const effectiveMinutes = isDemoActive
    ? Math.max(SLIDER_MIN, Math.round(sliderValue))
    : calcMinutes;

  const calculatorResult = useMemo(() => {
    const target =
      JLPT_MILESTONES.find((m) => m.code === selectedMilestoneCode) ??
      JLPT_MILESTONES[0];
    const totalMinutesNeeded = target.hours * 60;
    const daysNeeded = Math.max(1, Math.ceil(totalMinutesNeeded / effectiveMinutes));
    const monthsNeeded = Number((daysNeeded / 30).toFixed(1));
    const targetDate = new Date(baseTimestamp + daysNeeded * 86_400_000);
    const etaLabel = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
    }).format(targetDate);

    const animeEpisodes = Math.round((target.hours * 0.45 * 60) / 24);
    const mangaVolumes = Math.round(target.hours * 0.35 * 1.4);
    const estimatedCards = Math.round(target.hours * 4.5);
    const weeklyHours = Number(((effectiveMinutes * 7) / 60).toFixed(1));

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
  }, [baseTimestamp, effectiveMinutes, selectedMilestoneCode]);

  const displayMinutes = effectiveMinutes;
  const sliderPct = ((sliderValue - SLIDER_MIN) / (SLIDER_MAX - SLIDER_MIN)) * 100;
  let activePresetIdx = -1;
  if (isDemoActive) {
    for (let i = CALC_PRESETS.length - 1; i >= 0; i -= 1) {
      if (effectiveMinutes >= CALC_PRESETS[i]) {
        activePresetIdx = i;
        break;
      }
    }
  } else {
    activePresetIdx = CALC_PRESETS.indexOf(
      calcMinutes as (typeof CALC_PRESETS)[number]
    );
  }

  return (
    <section id="kalkulator" ref={sectionRef} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-strong)]">
            <Calculator className="w-3.5 h-3.5" />
            SIMULASI RENCANA BELAJAR
          </div>
          <h2 className="[font-family:'Cormorant_Garamond','Noto_Serif_JP',Georgia,serif] text-3xl sm:text-5xl font-semibold tracking-[-0.02em] leading-[1.08] text-[var(--text-primary)]">
            {title}
          </h2>
          <p className="text-sm font-medium text-[var(--text-muted)]">
            Atur durasi immersion harian untuk menghitung perkiraan waktu
            mencapai level JLPT tujuanmu.
          </p>
        </div>
      </div>

      <div className="min-w-0 pt-2 space-y-8">
        {/* 1. Milestone selector: N1 -> N5 */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              1. Pilih Target Milestone JLPT
            </label>
            {isDemoActive && (
              <span className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] uppercase text-[var(--accent-strong)]/85 whitespace-nowrap">
                <span aria-hidden="true" className="w-4 h-[1px] bg-[var(--accent)]/60 shrink-0" />
                <span>Demo otomatis</span>
              </span>
            )}
          </div>

          <div
            ref={milestoneGridRef}
            className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
          >
            {/* Gliding active rail indicator */}
            <div
              aria-hidden="true"
              style={{
                width: `${milestoneRail.w}px`,
                height: `${milestoneRail.h}px`,
                transform: `translate3d(${milestoneRail.x}px, ${milestoneRail.y}px, 0)`,
                opacity: milestoneRail.ready ? 1 : 0,
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                boxShadow: 'inset 0 1px 0 rgba(var(--accent-rgb), 0.3)',
              }}
              className="pointer-events-none absolute top-0 left-0 z-10 rounded-xl border-[1.5px] transition-[transform,opacity] duration-[340ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none will-change-transform"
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
                  onPointerDown={() => stopAutoDemo(true)}
                  onTouchStart={() => stopAutoDemo(true)}
                  onFocus={() => stopAutoDemo(true)}
                  onClick={() => {
                    stopAutoDemo(true);
                    if (item.code !== selectedMilestoneCode) {
                      setSelectedMilestoneCode(item.code);
                      setMilestoneRevision((m) => m + 1);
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
                      : 'bg-transparent border-transparent hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span
                      className={`text-sm font-bold whitespace-nowrap transition-colors duration-200 ${
                        active ? 'text-[var(--accent-strong)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      JLPT {item.code}
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-[var(--text-muted)] shrink-0">
                      {item.hours.toLocaleString('id-ID')}j
                    </span>
                  </div>
                  <div className="text-[11px] font-medium text-[var(--text-muted)] mt-0.5 truncate">
                    {item.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Daily commitment controls + Result panel */}
        <div className="grid lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 space-y-4 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <label
                htmlFor="calc-daily-slider"
                className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                2. Komitmen Immersion Harian
              </label>
              <span className="text-sm font-semibold tabular-nums text-[var(--accent-strong)] whitespace-nowrap">
                {displayMinutes} menit / hari (
                {(displayMinutes / 60).toFixed(1)} jam)
              </span>
            </div>

            <input
              id="calc-daily-slider"
              type="range"
              min={SLIDER_MIN}
              max={SLIDER_MAX}
              step={isDemoActive ? 1 : 15}
              value={sliderValue}
              onPointerDown={() => stopAutoDemo(false)}
              onTouchStart={() => stopAutoDemo(false)}
              onFocus={() => stopAutoDemo(true)}
              onInput={(e) => {
                stopAutoDemo(false);
                const raw = Number((e.target as HTMLInputElement).value);
                const snapped = Math.min(
                  SLIDER_MAX,
                  Math.max(SLIDER_MIN, Math.round(raw / 15) * 15)
                );
                sliderValueRef.current = snapped;
                setSliderValue(snapped);
                setCalcMinutes(snapped);
              }}
              onChange={(e) => {
                stopAutoDemo(false);
                const raw = Number(e.target.value);
                const snapped = Math.min(
                  SLIDER_MAX,
                  Math.max(SLIDER_MIN, Math.round(raw / 15) * 15)
                );
                sliderValueRef.current = snapped;
                setSliderValue(snapped);
                setCalcMinutes(snapped);
                setCalcRevision((r) => r + 1);
              }}
              style={{
                background: `linear-gradient(to right, var(--accent) 0%, var(--accent) ${sliderPct}%, var(--border-subtle) ${sliderPct}%, var(--border-subtle) 100%)`,
              }}
              className="landing-calc-slider w-full cursor-pointer"
            />

            <div className="grid grid-cols-5 gap-1.5 w-full min-w-0">
              {CALC_PRESETS.map((preset, idx) => {
                const active = activePresetIdx === idx;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onPointerDown={() => stopAutoDemo(false)}
                    onTouchStart={() => stopAutoDemo(false)}
                    onFocus={() => stopAutoDemo(false)}
                    onClick={() => {
                      stopAutoDemo(false);
                      sliderValueRef.current = preset;
                      setSliderValue(preset);
                      if (calcMinutes !== preset) {
                        setCalcMinutes(preset);
                        setCalcRevision((r) => r + 1);
                      }
                    }}
                    className={`min-w-0 py-1.5 rounded-full text-xs font-semibold tabular-nums text-center border transition-[background-color,border-color,color] duration-200 cursor-pointer ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)] border-[var(--accent)]'
                        : 'bg-transparent text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-surface)] hover:border-[var(--accent)]/45'
                    }`}
                  >
                    {preset}m
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative min-w-0 overflow-hidden lg:col-span-7 pt-4 lg:pt-0 lg:pl-6 space-y-6">
            {/* One-shot diagonal light-sweep when calculator values change */}
            {calcRevision > 0 && (
              <span
                key={`sweep-${calcRevision}`}
                aria-hidden="true"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(var(--accent-rgb), 0.24) 50%, transparent 100%)',
                }}
                className="editorial-calc-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 will-change-transform"
              />
            )}

            <div className="relative z-10 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="min-w-0 flex-1">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Estimasi Tercapai
                </span>
                <div
                  key={milestoneRevision > 0 ? `eta-${milestoneRevision}` : 'eta-init'}
                  className={`${
                    milestoneRevision > 0 ? 'editorial-eta-swap' : ''
                  } whitespace-nowrap text-[clamp(1.35rem,6vw,1.875rem)] leading-tight font-bold text-[var(--text-primary)] mt-0.5 tabular-nums min-h-[1.9rem] sm:min-h-[2.25rem] flex items-center will-change-[transform,opacity]`}
                >
                  {calculatorResult.etaLabel}
                </div>
                <p className="text-xs font-medium text-[var(--text-muted)] mt-1 tabular-nums min-h-[2.25rem] leading-relaxed">
                  Sekitar{' '}
                  <strong className="font-bold tabular-nums text-[var(--accent-strong)]">
                    {isDemoActive ? (
                      calculatorResult.daysNeeded.toLocaleString('id-ID')
                    ) : (
                      <AnimatedNumber
                        value={calculatorResult.daysNeeded}
                        durationMs={250}
                      />
                    )}{' '}
                    hari
                  </strong>{' '}
                  (
                  {isDemoActive ? (
                    calculatorResult.monthsNeeded.toFixed(1)
                  ) : (
                    <AnimatedNumber
                      value={calculatorResult.monthsNeeded}
                      decimals={1}
                      durationMs={250}
                    />
                  )}{' '}
                  bulan) dengan {effectiveMinutes} mnt/hari.
                </p>
              </div>
              <div className="self-start sm:self-auto px-3 py-1.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-left sm:text-right shrink-0 min-w-0 max-w-full overflow-hidden">
                <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                  Beban Mingguan
                </div>
                <div className="text-sm font-bold tabular-nums text-[var(--accent-strong)] whitespace-nowrap">
                  {isDemoActive ? (
                    `${calculatorResult.weeklyHours.toFixed(1)} jam/mgg`
                  ) : (
                    <AnimatedNumber
                      value={calculatorResult.weeklyHours}
                      decimals={1}
                      durationMs={250}
                      suffix=" jam/mgg"
                    />
                  )}
                </div>
              </div>
            </div>

            <div
              key={milestoneRevision > 0 ? `stats-${milestoneRevision}` : 'stats-init'}
              className={`relative z-10 grid grid-cols-3 gap-4 sm:gap-6 py-2 ${
                milestoneRevision > 0 ? 'editorial-milestone-swap' : ''
              }`}
            >
              <div className="min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-medium text-[var(--text-muted)] leading-tight">
                  Anime
                </div>
                <div className="text-[13.5px] sm:text-base font-bold tabular-nums text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                  ~
                  <AnimatedNumber
                    value={calculatorResult.animeEpisodes}
                    durationMs={250}
                  />
                </div>
                <div className="text-[10px] font-medium text-[var(--text-muted)]">
                  episode
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-medium text-[var(--text-muted)] leading-tight">
                  Manga
                </div>
                <div className="text-[13.5px] sm:text-base font-bold tabular-nums text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                  ~
                  <AnimatedNumber
                    value={calculatorResult.mangaVolumes}
                    durationMs={250}
                  />
                </div>
                <div className="text-[10px] font-medium text-[var(--text-muted)]">
                  volume
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10.5px] sm:text-[11px] font-medium text-[var(--text-muted)] leading-tight">
                  Anki Mining
                </div>
                <div className="text-[13.5px] sm:text-base font-bold tabular-nums text-[var(--text-primary)] mt-0.5 whitespace-nowrap">
                  ~
                  <AnimatedNumber
                    value={calculatorResult.estimatedCards}
                    durationMs={250}
                  />
                </div>
                <div className="text-[10px] font-medium text-[var(--text-muted)]">
                  kartu kosakata
                </div>
              </div>
            </div>

            <button
              type="button"
              onPointerDown={() => stopAutoDemo(true)}
              onTouchStart={() => stopAutoDemo(true)}
              onClick={() => {
                stopAutoDemo(true);
                onApplyGoal(effectiveMinutes);
              }}
              className="relative z-10 w-full py-3 rounded-full bg-[var(--accent)] hover:brightness-110 text-[var(--accent-contrast)] text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              Terapkan Target {effectiveMinutes} mnt/hari ke Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
