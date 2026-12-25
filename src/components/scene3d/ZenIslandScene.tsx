import { useEffect, useRef, useState } from 'react';
import { ImmersionSceneController } from './ImmersionSceneController';
import { SceneFallback } from './SceneFallback';

interface ZenIslandSceneProps {
  trackRef: React.RefObject<HTMLElement | null>;
  onZoneChange: (zone: number) => void;
}

type Status = 'loading' | 'ready' | 'error';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function ZenIslandScene({ trackRef, onZoneChange }: ZenIslandSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ImmersionSceneController | null>(null);
  const onZoneChangeRef = useRef(onZoneChange);

  const [reducedMotion] = useState(prefersReducedMotion);
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    onZoneChangeRef.current = onZoneChange;
  }, [onZoneChange]);

  useEffect(() => {
    const mount = mountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    let disposed = false;
    let controller: ImmersionSceneController | null = null;

    const computeScrollProgress = (): number => {
      const el = trackRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(el.offsetHeight - window.innerHeight, 1);
      return Math.min(Math.max(-rect.top / scrollable, 0), 1);
    };

    const fail = () => {
      controller?.dispose();
      controller = null;
      controllerRef.current = null;
      if (!disposed) setStatus('error');
    };

    const start = async () => {
      // Tunggu font Jepang sebentar agar tekstur kanji & layar grafik tajam.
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
          initialProgress: computeScrollProgress(),
          onZoneChange: (idx) => onZoneChangeRef.current(idx),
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

    const onScroll = () => {
      controllerRef.current?.setScrollProgress(computeScrollProgress());
    };
    const onPointerMove = (e: PointerEvent) => {
      const nx = window.innerWidth > 0 ? (e.clientX / window.innerWidth) * 2 - 1 : 0;
      const ny = window.innerHeight > 0 ? (e.clientY / window.innerHeight) * 2 - 1 : 0;
      controllerRef.current?.setPointerOffset(nx, ny);
    };
    const onMouseLeave = () => {
      controllerRef.current?.setPointerOffset(0, 0);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onMouseLeave);

    const resizeObserver = new ResizeObserver(() => controllerRef.current?.resize());
    resizeObserver.observe(container);

    const visibilityTarget = trackRef.current ?? container;
    const intersection = new IntersectionObserver(
      ([entry]) => controllerRef.current?.setVisible(entry?.isIntersecting ?? true),
      { threshold: 0 }
    );
    intersection.observe(visibilityTarget);

    return () => {
      disposed = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onMouseLeave);
      resizeObserver.disconnect();
      intersection.disconnect();
      controller?.dispose();
      controller = null;
      controllerRef.current = null;
    };
  }, [reducedMotion, trackRef]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full z-0">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      {status !== 'ready' && <SceneFallback variant={status === 'error' ? 'error' : 'loading'} />}
    </div>
  );
}
