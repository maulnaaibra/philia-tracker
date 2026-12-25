import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  ImmersionSceneController,
  ZONE_COUNT,
  type CameraPreset,
  type SceneProjection,
} from './ImmersionSceneController';
import { SceneFallback } from './SceneFallback';

interface Zone {
  name: string;
  jp: string;
  meaning: string;
}

const ZONES: Zone[] = [
  { name: 'Gerbang', jp: 'ようこそ！', meaning: 'Selamat datang di Philia!' },
  { name: 'Reading', jp: '本を読もう', meaning: 'Ayo membaca bersama' },
  { name: 'Listening', jp: 'よく聞いてね', meaning: 'Dengarkan baik-baik' },
  { name: 'Vocab SRS', jp: '毎日復習しよう', meaning: 'Ulangi kosakata tiap hari' },
  { name: 'Streak', jp: '180日連続！', meaning: '180 hari berturut-turut!' },
].slice(0, ZONE_COUNT);

const PRESETS: Array<{ id: Exclude<CameraPreset, 'reset'>; label: string }> = [
  { id: 'front', label: 'Depan' },
  { id: 'side', label: 'Samping' },
  { id: 'back', label: 'Belakang' },
];

type Status = 'loading' | 'ready' | 'error';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const pad = (n: number) => String(n).padStart(2, '0');

const barClass =
  'pointer-events-auto flex items-center gap-0.5 p-1 max-w-full overflow-x-auto rounded-full bg-[#101d35]/90 border border-[#7dd3fc]/20 shadow-lg backdrop-blur-sm';
const btnBase =
  'inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#56CCF7] motion-reduce:transition-none';
const btnIdle = 'text-[#CDD5E1] hover:bg-white/10 hover:text-white';
const btnOn = 'bg-[#1D6CE0] text-white';

export default function ZenIslandScene() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ImmersionSceneController | null>(null);
  const pinRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const bubbleRef = useRef<HTMLDivElement>(null);

  const [reducedMotion] = useState(prefersReducedMotion);
  const [status, setStatus] = useState<Status>('loading');
  const [zone, setZone] = useState(0);
  const [autoPlay, setAutoPlay] = useState(() => !reducedMotion);
  const [arrived, setArrived] = useState(false);
  const [preset, setPreset] = useState<Exclude<CameraPreset, 'reset'> | null>(null);

  // Nilai awal untuk (re)inisialisasi engine tanpa menjadikan effect bergantung pada state UI.
  const initRef = useRef({ zone, autoPlay });
  useEffect(() => {
    initRef.current = { zone, autoPlay };
  }, [zone, autoPlay]);

  // Posisi overlay 2D diperbarui langsung di DOM tiap frame (tanpa re-render React).
  const applyProjection = useCallback((p: SceneProjection) => {
    p.pins.forEach((pt, i) => {
      const el = pinRefs.current[i];
      if (!el) return;
      el.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      el.style.visibility = pt.visible ? 'visible' : 'hidden';
    });
    const bubble = bubbleRef.current;
    if (bubble) {
      const w = containerRef.current?.clientWidth ?? 0;
      const h = containerRef.current?.clientHeight ?? 0;
      const bx = w > 220 ? Math.min(Math.max(p.hero.x, 112), w - 112) : p.hero.x;
      const by = h > 160 ? Math.min(Math.max(p.hero.y, 88), h - 64) : p.hero.y;
      bubble.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0) translate(-50%, -100%)`;
      bubble.style.visibility = p.hero.visible ? 'visible' : 'hidden';
    }
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    let disposed = false;
    let controller: ImmersionSceneController | null = null;

    const fail = () => {
      controller?.dispose();
      controller = null;
      controllerRef.current = null;
      if (!disposed) setStatus('error');
    };

    const start = async () => {
      // Tunggu font Jepang sebentar agar tekstur kanji tidak memakai font fallback.
      try {
        await Promise.race([
          document.fonts?.load('700 90px "Noto Sans JP"', '読聴語書愛間'),
          new Promise((resolve) => window.setTimeout(resolve, 1200)),
        ]);
      } catch {
        // font gagal dimuat: lanjut dengan fallback sistem
      }
      if (disposed) return;
      try {
        controller = new ImmersionSceneController(mount, {
          reducedMotion,
          initialZone: initRef.current.zone,
          autoPlay: initRef.current.autoPlay,
          onZoneChange: setZone,
          onArrivalChange: setArrived,
          onRender: applyProjection,
          onContextLost: fail,
        });
        controller.init();
        controllerRef.current = controller;
        setStatus('ready');
      } catch (err) {
        console.warn('[ZenIslandScene] WebGL tidak tersedia, memakai fallback statis.', err);
        fail();
      }
    };
    void start();

    const resizeObserver = new ResizeObserver(() => controllerRef.current?.resize());
    resizeObserver.observe(container);

    const intersection = new IntersectionObserver(
      ([entry]) => controllerRef.current?.setVisible(entry?.isIntersecting ?? true),
      { threshold: 0 }
    );
    intersection.observe(container);

    let scrollFrame = 0;
    const onScroll = () => {
      if (scrollFrame) return;
      scrollFrame = window.requestAnimationFrame(() => {
        scrollFrame = 0;
        const rect = container.getBoundingClientRect();
        controllerRef.current?.setScrollProgress(rect.height ? -rect.top / rect.height : 0);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      disposed = true;
      window.removeEventListener('scroll', onScroll);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      resizeObserver.disconnect();
      intersection.disconnect();
      controller?.dispose();
      controller = null;
      controllerRef.current = null;
    };
  }, [reducedMotion, applyProjection]);

  const goToZone = (i: number) => {
    setZone(i);
    controllerRef.current?.goToZone(i);
  };

  const toggleAutoPlay = () => {
    const next = !autoPlay;
    setAutoPlay(next);
    controllerRef.current?.setAutoPlay(next);
  };

  const applyPreset = (p: CameraPreset) => {
    setPreset(p === 'reset' ? null : p);
    controllerRef.current?.setCameraPreset(p);
  };

  const ready = status === 'ready';
  const current = ZONES[zone] ?? ZONES[0];

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[440px] sm:h-[500px] lg:h-[580px] rounded-3xl overflow-hidden isolate bg-[radial-gradient(circle_at_50%_55%,#14284a,#0B1220_65%)] border border-[#7dd3fc]/15 shadow-2xl"
    >
      {/* Canvas WebGL dipasang di sini oleh engine */}
      <div ref={mountRef} className="absolute inset-0" />

      {status !== 'ready' && <SceneFallback variant={status === 'error' ? 'error' : 'loading'} />}

      {ready && (
        <>
          {/* Overlay 2D: pin zona + bubble info (container tidak menghalangi drag/scroll) */}
          <div className="pointer-events-none absolute inset-0">
            {ZONES.map((z, i) => (
              <button
                key={z.name}
                ref={(el) => {
                  pinRefs.current[i] = el;
                }}
                type="button"
                onClick={() => goToZone(i)}
                aria-label={`Pindah ke zona ${pad(i + 1)}: ${z.name}`}
                title={z.name}
                style={{ visibility: 'hidden' }}
                className="pointer-events-auto absolute left-0 top-0 grid place-items-center w-8 h-8 rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-[#56CCF7]"
              >
                <span
                  className={`block rounded-full border-2 transition-all duration-200 ease-out motion-reduce:transition-none ${
                    zone === i
                      ? 'w-3.5 h-3.5 bg-[#56CCF7] border-white shadow-[0_0_14px_rgba(86,204,247,0.9)]'
                      : 'w-3 h-3 bg-[#FFE4A8] border-[#0B1220]/60 shadow-[0_0_10px_rgba(255,228,168,0.7)] hover:scale-125'
                  }`}
                />
              </button>
            ))}

            <div ref={bubbleRef} className="absolute left-0 top-0" style={{ visibility: 'hidden' }}>
              <div
                aria-live="polite"
                className={`mb-1 w-max max-w-[210px] rounded-2xl bg-[#0d1b33]/90 border border-[#7dd3fc]/25 px-3 py-2 shadow-lg backdrop-blur-sm transition-[opacity,translate] duration-200 ease-out motion-reduce:transition-none ${
                  arrived ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1'
                }`}
              >
                <span className="inline-block rounded-full bg-[#1D6CE0]/30 border border-[#56CCF7]/30 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-[#7DD3FC]">
                  Zona {pad(zone + 1)} · {current.name}
                </span>
                <p lang="ja" className="mt-1 text-sm font-bold text-[#F2F5FA] [font-family:'Noto_Sans_JP',sans-serif]">
                  {current.jp}
                </p>
                <p className="text-[11px] font-semibold text-[#CDD5E1] truncate">{current.meaning}</p>
              </div>
            </div>
          </div>

          <p className="pointer-events-none absolute right-3 top-3 hidden sm:block rounded-full bg-[#101d35]/70 border border-[#7dd3fc]/15 px-3 py-1 text-[10px] font-bold tracking-wide text-[#CDD5E1]">
            Seret untuk memutar
          </p>

          {/* Kontrol minimal */}
          <div className="pointer-events-none absolute inset-x-2 bottom-2 sm:inset-x-3 sm:bottom-3 flex flex-wrap-reverse items-end justify-between gap-2">
            <div role="group" aria-label="Pilih zona" className={barClass}>
              {ZONES.map((z, i) => (
                <button
                  key={z.name}
                  type="button"
                  onClick={() => goToZone(i)}
                  aria-pressed={zone === i}
                  aria-label={`Zona ${pad(i + 1)}: ${z.name}`}
                  title={z.name}
                  className={`${btnBase} tabular-nums ${zone === i ? btnOn : btnIdle}`}
                >
                  {pad(i + 1)}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Kontrol kamera" className={barClass}>
              <button
                type="button"
                onClick={toggleAutoPlay}
                aria-pressed={!autoPlay}
                className={`${btnBase} ${btnIdle}`}
              >
                {autoPlay ? <Pause aria-hidden="true" className="w-3 h-3" /> : <Play aria-hidden="true" className="w-3 h-3" />}
                {autoPlay ? 'Jeda' : 'Jalan'}
              </button>
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  aria-pressed={preset === p.id}
                  className={`${btnBase} ${preset === p.id ? btnOn : btnIdle}`}
                >
                  {p.label}
                </button>
              ))}
              <button type="button" onClick={() => applyPreset('reset')} className={`${btnBase} ${btnIdle}`}>
                <RotateCcw aria-hidden="true" className="w-3 h-3" />
                Reset
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
