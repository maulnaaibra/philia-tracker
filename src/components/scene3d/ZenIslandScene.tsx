import { useEffect, useRef, useState } from 'react';
import { readLandingTheme, subscribeLandingTheme } from '../../lib/landingTheme';
import { ImmersionSceneController } from './ImmersionSceneController';
import { SceneFallback } from './SceneFallback';

interface ZenIslandSceneProps {
  trackRef: React.RefObject<HTMLElement | null>;
  calloutElRef: React.RefObject<HTMLDivElement | null>;
  onZoneChange: (zone: number) => void;
  onCalloutChange: (zone: number | null) => void;
}

type Status = 'loading' | 'ready' | 'error';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export default function ZenIslandScene({
  trackRef,
  calloutElRef,
  onZoneChange,
  onCalloutChange,
}: ZenIslandSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<ImmersionSceneController | null>(null);
  const onZoneChangeRef = useRef(onZoneChange);
  const onCalloutChangeRef = useRef(onCalloutChange);

  const [reducedMotion] = useState(prefersReducedMotion);
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    onZoneChangeRef.current = onZoneChange;
  }, [onZoneChange]);

  useEffect(() => {
    onCalloutChangeRef.current = onCalloutChange;
  }, [onCalloutChange]);

  useEffect(() => {
    const mount = mountRef.current;
    const container = containerRef.current;
    if (!mount || !container) return;

    let disposed = false;
    let controller: ImmersionSceneController | null = null;
    let winW = window.innerWidth || 1280;
    let winH = window.innerHeight || 720;

    const computeTrackMetrics = () => {
      const el = trackRef.current;
      if (!el) return { progress: 0, inView: true };
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(el.offsetHeight - winH, 1);
      const progress = clamp(-rect.top / scrollable, 0, 1);
      const inView = rect.bottom > 0 && rect.top < winH;
      return { progress, inView };
    };

    // Posisi callout diperbarui langsung ke DOM via ref (tanpa React re-render per frame).
    const updateCalloutPosition = (x: number, y: number, visible: boolean) => {
      const el = calloutElRef.current;
      if (!el) return;
      if (!visible) {
        el.style.visibility = 'hidden';
        return;
      }
      const w = container.clientWidth || winW;
      const h = container.clientHeight || winH;
      const cx =
        w >= 1024
          ? clamp(x, Math.max(w * 0.48, 440), w - 140)
          : clamp(x, 128, Math.max(128, w - 128));
      const cy =
        w >= 1024
          ? clamp(y, 100, Math.max(100, h - 84))
          : clamp(y, Math.max(300, h * 0.45), Math.max(305, h - 88));
      el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      el.style.visibility = 'visible';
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
        const { progress, inView } = computeTrackMetrics();
        controller = new ImmersionSceneController(mount, {
          reducedMotion,
          initialProgress: progress,
          onZoneChange: (idx) => onZoneChangeRef.current(idx),
          onCalloutChange: (z) => onCalloutChangeRef.current(z),
          onCalloutPosition: updateCalloutPosition,
          onContextLost: fail,
        });
        controller.init();
        controller.applyTheme(readLandingTheme());
        controller.setVisible(inView);
        controllerRef.current = controller;
        setStatus('ready');
      } catch (err) {
        console.warn('[ZenIslandScene] WebGL tidak tersedia, memakai fallback statis.', err);
        fail();
      }
    };
    void start();

    const onScroll = () => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      const { progress, inView } = computeTrackMetrics();
      ctrl.setScrollProgress(progress);
      ctrl.setVisible(inView);
    };
    const onPointerMove = (e: PointerEvent) => {
      const nx = winW > 0 ? (e.clientX / winW) * 2 - 1 : 0;
      const ny = winH > 0 ? (e.clientY / winH) * 2 - 1 : 0;
      controllerRef.current?.setPointerOffset(nx, ny);
    };
    const onMouseLeave = () => {
      controllerRef.current?.setPointerOffset(0, 0);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('mouseleave', onMouseLeave);

    const resizeObserver = new ResizeObserver(() => {
      winW = window.innerWidth || 1280;
      winH = window.innerHeight || 720;
      controllerRef.current?.resize();
    });
    resizeObserver.observe(container);

    const visibilityTarget = trackRef.current ?? container;
    const intersection = new IntersectionObserver(
      ([entry]) => controllerRef.current?.setVisible(entry?.isIntersecting ?? true),
      { threshold: 0 }
    );
    intersection.observe(visibilityTarget);

    const unsubTheme = subscribeLandingTheme((nextTheme) => {
      controllerRef.current?.applyTheme(nextTheme);
    });

    return () => {
      disposed = true;
      unsubTheme();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('mouseleave', onMouseLeave);
      resizeObserver.disconnect();
      intersection.disconnect();
      controller?.dispose();
      controller = null;
      controllerRef.current = null;
    };
  }, [reducedMotion, trackRef, calloutElRef]);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full z-0">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />
      {status !== 'ready' && <SceneFallback variant={status === 'error' ? 'error' : 'loading'} />}
    </div>
  );
}
