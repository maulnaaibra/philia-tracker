import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Language } from '../../lib/i18n';

interface GreetingLine {
  ja: string;
  sub: Record<Language, string>;
}

const GREETING_LINES: GreetingLine[] = [
  {
    ja: 'おかえり！',
    sub: {
      id: 'Selamat datang kembali',
      en: 'Welcome back',
      ja: 'また会えてうれしい',
    },
  },
  {
    ja: '今日も読もう！',
    sub: {
      id: 'Hari ini baca lagi, yuk',
      en: "Let's read again today",
      ja: '今日も一緒に読もう',
    },
  },
  {
    ja: 'いっしょに頑張ろう！',
    sub: {
      id: 'Semangat bareng, ya',
      en: "Let's keep going together",
      ja: '毎日少しずつ続けよう',
    },
  },
];

// 18 twinkling stars (animated opacity only) + static background stars
const TWINKLE_STARS: Array<[number, number, number, string]> = [
  [105, 369, 2, '-0.7s'],
  [296, 30, 1.5, '-1.2s'],
  [368, 141, 1.5, '-1.6s'],
  [296, 321, 3, '-0.5s'],
  [381, 44, 3, '-2.9s'],
  [484, 143, 1.5, '-0.5s'],
  [586, 360, 2, '-2.7s'],
  [520, 99, 2, '-2.5s'],
  [473, 320, 2, '-0.2s'],
  [663, 241, 3, '-1.6s'],
  [207, 325, 3, '-1.2s'],
  [328, 324, 3, '-2.2s'],
  [284, 298, 3, '-2.1s'],
  [292, 376, 3, '-2.1s'],
  [172, 304, 3, '-0.2s'],
  [621, 20, 3, '-2.9s'],
  [454, 127, 3, '-0.7s'],
  [412, 334, 3, '-3.0s'],
];

const STATIC_STARS: Array<[number, number, number]> = [
  [92, 34, 1.5],
  [268, 109, 1.5],
  [266, 139, 1.5],
  [397, 259, 1.5],
  [560, 153, 1.5],
  [295, 220, 2],
  [312, 132, 1.5],
  [689, 100, 1.5],
  [188, 182, 2],
  [331, 51, 1.5],
  [125, 169, 1.5],
  [26, 21, 2],
  [18, 165, 2],
  [156, 333, 2],
  [635, 348, 1.5],
  [196, 227, 2],
  [390, 306, 1.5],
  [9, 186, 1.5],
  [373, 185, 2],
  [449, 106, 2],
  [116, 30, 1.5],
  [255, 164, 1.5],
  [541, 149, 2],
  [205, 244, 1.5],
  [420, 251, 1.5],
  [220, 255, 1.5],
  [260, 129, 1.5],
  [790, 118, 2],
  [145, 166, 1.5],
  [322, 289, 1.5],
  [734, 20, 2],
  [440, 107, 3],
  [169, 172, 2],
  [657, 161, 2],
  [670, 351, 2],
  [401, 254, 1.5],
  [286, 321, 3],
  [404, 317, 1.5],
  [275, 341, 1.5],
  [704, 325, 2],
  [764, 206, 2],
  [3, 108, 1.5],
];

const CITY_WINDOWS: Array<[number, number]> = [
  [20, 741],
  [54, 818],
  [88, 772],
  [122, 754],
  [156, 790],
  [190, 788],
  [224, 768],
  [258, 810],
  [292, 746],
  [326, 765],
  [360, 760],
  [394, 817],
  [428, 782],
  [462, 811],
  [496, 800],
  [530, 807],
  [564, 796],
  [598, 743],
  [632, 750],
  [666, 744],
  [700, 816],
  [734, 754],
  [768, 802],
];

const STAGE_ARIA: Record<Language, string> = {
  id: 'Panggung karakter, geser untuk memutar',
  en: 'Character stage, drag to rotate',
  ja: 'キャラクターステージ（ドラッグで回転）',
};

const MASCOT_ALT: Record<Language, string> = {
  id: 'Maskot Philia',
  en: 'Philia Mascot',
  ja: 'フィリアのマスコット',
};

const MAX_ZOOM = 1.5;

function clamp(v: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, v));
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

export interface LoginStage3DProps {
  lang: Language;
  onCycleReplay?: () => void;
}

export const LoginStage3D: React.FC<LoginStage3DProps> = ({
  lang,
  onCycleReplay,
}) => {
  const baseUrl = import.meta.env.BASE_URL;
  const reducedMotion = usePrefersReducedMotion();

  const stageRef = useRef<HTMLElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);

  const onCycleReplayRef = useRef(onCycleReplay);
  onCycleReplayRef.current = onCycleReplay;

  const [lineIndex, setLineIndex] = useState(0);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );
  const [girlBlink, setGirlBlink] = useState(false);
  const [pcBlink, setPcBlink] = useState(false);

  const jumpSrc = `${baseUrl}login-assets/jump.webp`;
  const jumpBlinkSrc = `${baseUrl}login-assets/jump-blink.webp`;
  const peaceSrc = `${baseUrl}login-assets/peace.webp`;
  const peaceBlinkSrc = `${baseUrl}login-assets/peace-blink.webp`;
  const winkSrc = `${baseUrl}login-assets/wink.webp`;

  const petals = useMemo(
    () =>
      Array.from({ length: 10 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 10.3 + 4.7) % 98}%`,
        duration: `${6.5 + ((idx * 3.17) % 6.5)}s`,
        delay: `-${(idx * 1.43) % 12}s`,
        scale: (0.6 + ((idx * 0.27) % 0.9)).toFixed(2),
      })),
    []
  );

  // Track tab visibility so timers & CSS animations pause cleanly when hidden
  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Preload blink frames once so swapping src never flickers
  useEffect(() => {
    if (reducedMotion) return;
    const preloads = [jumpBlinkSrc, peaceBlinkSrc].map((src) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      return img;
    });
    return () => {
      preloads.length = 0;
    };
  }, [jumpBlinkSrc, peaceBlinkSrc, reducedMotion]);

  // Lightweight timer-based eye blink (replaces 3 heavy WebGL canvas render loops)
  useEffect(() => {
    if (reducedMotion || tabHidden) {
      setGirlBlink(false);
      setPcBlink(false);
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const scheduleBlink = (
      setBlink: React.Dispatch<React.SetStateAction<boolean>>,
      initialDelayMs: number,
      intervalMs: number
    ) => {
      const openTimer = () => {
        if (cancelled) return;
        setBlink(true);
        const closeId = window.setTimeout(() => {
          if (cancelled) return;
          setBlink(false);
          const nextId = window.setTimeout(openTimer, intervalMs);
          timers.push(nextId);
        }, 160);
        timers.push(closeId);
      };
      const startId = window.setTimeout(openTimer, initialDelayMs);
      timers.push(startId);
    };

    scheduleBlink(setGirlBlink, 2400, 3400);
    scheduleBlink(setPcBlink, 1200, 4100);

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
  }, [reducedMotion, tabHidden]);

  // On-demand 3D parallax camera (stops RAF completely when settled or tab hidden)
  useEffect(() => {
    const stage = stageRef.current;
    const world = worldRef.current;
    const hud = hudRef.current;
    if (!stage || !world || !hud) return;

    const goal = { ry: 0, rx: 0, z: 1, px: 0, py: 0 };
    const cam = { ...goal };
    const hover = { x: 0, y: 0, gx: 0, gy: 0 };
    const vel = { x: 0, y: 0 };
    const pts = new Map<number, { x: number; y: number }>();

    let lastMove = 0;
    let prev = performance.now();
    let rafId = 0;

    const applyTransform = () => {
      const ry = cam.ry + hover.x;
      const rx = cam.rx + hover.y;
      world.style.transform = `translate3d(${cam.px.toFixed(2)}px,${cam.py.toFixed(2)}px,0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale3d(${cam.z.toFixed(3)},${cam.z.toFixed(3)},1)`;
      hud.style.transform = `translate3d(0,${((1 - cam.z) * 110).toFixed(2)}px,0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    };

    const tick = () => {
      rafId = 0;
      if (document.hidden) return;

      const t = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (t - prev) / 1000));
      prev = t;
      const ease = (k: number) => 1 - Math.exp(-dt * k);

      if (!pts.size) {
        if (Math.abs(vel.x) > 0.5 || Math.abs(vel.y) > 0.5) {
          goal.ry = clamp(goal.ry + vel.x * dt * 0.22, -35, 35);
          goal.rx = clamp(goal.rx - vel.y * dt * 0.16, -18, 18);
          const damp = Math.exp(-dt * 4);
          vel.x *= damp;
          vel.y *= damp;
        } else {
          vel.x = 0;
          vel.y = 0;
        }
      }

      hover.x += (hover.gx - hover.x) * ease(7);
      hover.y += (hover.gy - hover.y) * ease(7);

      cam.ry += (goal.ry - cam.ry) * ease(12);
      cam.rx += (goal.rx - cam.rx) * ease(12);
      cam.z += (goal.z - cam.z) * ease(12);
      cam.px += (goal.px - cam.px) * ease(12);
      cam.py += (goal.py - cam.py) * ease(12);

      applyTransform();

      const unsettled =
        pts.size > 0 ||
        Math.abs(vel.x) > 0.5 ||
        Math.abs(vel.y) > 0.5 ||
        Math.abs(goal.ry - cam.ry) > 0.02 ||
        Math.abs(goal.rx - cam.rx) > 0.02 ||
        Math.abs(goal.z - cam.z) > 0.001 ||
        Math.abs(goal.px - cam.px) > 0.1 ||
        Math.abs(goal.py - cam.py) > 0.1 ||
        Math.abs(hover.gx - hover.x) > 0.02 ||
        Math.abs(hover.gy - hover.y) > 0.02;

      if (unsettled) {
        rafId = requestAnimationFrame(tick);
      } else {
        // Snap exactly to target and stop looping
        cam.ry = goal.ry;
        cam.rx = goal.rx;
        cam.z = goal.z;
        cam.px = goal.px;
        cam.py = goal.py;
        hover.x = hover.gx;
        hover.y = hover.gy;
        applyTransform();
      }
    };

    const wake = () => {
      if (rafId || document.hidden) return;
      prev = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const keepInside = () => {
      const r = stage.getBoundingClientRect();
      const mx = ((goal.z - 1) * r.width) / 2;
      const my = ((goal.z - 1) * r.height) / 2;
      goal.px = clamp(goal.px, -mx, mx);
      goal.py = clamp(goal.py, -my, my);
    };

    const zoomAt = (cx: number, cy: number, f: number) => {
      const r = stage.getBoundingClientRect();
      const x = cx - r.left - r.width / 2;
      const y = cy - r.top - r.height / 2;
      const z = clamp(goal.z * f, 1, MAX_ZOOM);
      const k = z / goal.z;
      goal.px = x - (x - goal.px) * k;
      goal.py = y - (y - goal.py) * k;
      goal.z = z;
      keepInside();
    };

    const turn = (dx: number, dy: number) => {
      goal.ry = clamp(goal.ry + dx * 0.22, -35, 35);
      goal.rx = clamp(goal.rx - dy * 0.16, -18, 18);
    };

    const two = () => {
      const values = Array.from(pts.values());
      const [a, b] = values;
      return {
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
        d: Math.hypot(a.x - b.x, a.y - b.y),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
      vel.x = 0;
      vel.y = 0;
      lastMove = performance.now();
      wake();
    };

    const onPointerMove = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse' && !reducedMotion) {
          const r = stage.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            hover.gx = ((e.clientX - r.left) / r.width - 0.5) * 8;
            hover.gy = (0.5 - (e.clientY - r.top) / r.height) * 5;
          }
          wake();
        }
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      const before = pts.size === 2 ? two() : null;
      p.x = e.clientX;
      p.y = e.clientY;
      if (before) {
        const now = two();
        if (before.d > 0) zoomAt(now.x, now.y, now.d / before.d);
        goal.px += now.x - before.x;
        goal.py += now.y - before.y;
        keepInside();
        wake();
        return;
      }
      if (pts.size > 1) return;
      const now = performance.now();
      const dt = Math.max(8, now - lastMove) / 1000;
      lastMove = now;
      turn(dx, dy);
      vel.x = clamp(dx / dt, -1200, 1200);
      vel.y = clamp(dy / dt, -1200, 1200);
      wake();
    };

    const onRelease = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (performance.now() - lastMove > 80 || pts.size) {
        vel.x = 0;
        vel.y = 0;
      }
      wake();
    };

    const onPointerLeave = () => {
      hover.gx = 0;
      hover.gy = 0;
      wake();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoomAt(e.clientX, e.clientY, Math.exp(-clamp(d, -100, 100) * (e.ctrlKey ? 0.006 : 0.0008)));
      wake();
    };

    const onDblClick = (e: MouseEvent) => {
      vel.x = 0;
      vel.y = 0;
      if (goal.z > 1.05 || Math.abs(goal.ry) + Math.abs(goal.rx) > 4) {
        Object.assign(goal, { ry: 0, rx: 0, z: 1, px: 0, py: 0 });
      } else {
        zoomAt(e.clientX, e.clientY, 1.3);
      }
      wake();
    };

    applyTransform();

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onRelease);
    stage.addEventListener('pointercancel', onRelease);
    stage.addEventListener('lostpointercapture', onRelease);
    stage.addEventListener('pointerleave', onPointerLeave);
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('dblclick', onDblClick);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', onRelease);
      stage.removeEventListener('pointercancel', onRelease);
      stage.removeEventListener('lostpointercapture', onRelease);
      stage.removeEventListener('pointerleave', onPointerLeave);
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('dblclick', onDblClick);
    };
  }, [reducedMotion]);

  // 18s greeting cycle (paused when tab hidden or reduced-motion)
  useEffect(() => {
    if (reducedMotion || tabHidden) return;
    let count = 1;
    const timer = window.setInterval(() => {
      const next = count++;
      if (next % GREETING_LINES.length === 0) {
        onCycleReplayRef.current?.();
      }
      setLineIndex(next);
    }, 6000);

    return () => window.clearInterval(timer);
  }, [reducedMotion, tabHidden]);

  const currentLine = GREETING_LINES[lineIndex % GREETING_LINES.length];
  const mascotAlt = MASCOT_ALT[lang];

  return (
    <aside
      ref={stageRef}
      className={`pl-stage${tabHidden ? ' is-paused' : ''}`}
      aria-label={STAGE_ARIA[lang]}
    >
      <div ref={worldRef} className="pl-world">
        {/* Layer 1: Stars (18 twinkling + static rest) & Moon */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-260px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            {STATIC_STARS.map(([cx, cy, r], i) => (
              <circle key={`s-${i}`} cx={cx} cy={cy} r={r} fill="#fff" opacity="0.82" />
            ))}
            {TWINKLE_STARS.map(([cx, cy, r, delay], i) => (
              <circle
                key={`t-${i}`}
                className="pl-tw"
                style={{ animationDelay: delay }}
                cx={cx}
                cy={cy}
                r={r}
                fill="#fff"
              />
            ))}
            <circle cx="400" cy="430" r="230" fill="#d8f1ff" />
          </svg>
        </div>

        {/* Layer 2: Mt. Fuji */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-190px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <path
              d="M-60 780 270 390Q300 360 330 370H470Q500 360 530 390L860 780L1100 1800H-300L-60 780Z"
              fill="#1e3a5f"
            />
            <path
              d="M270 390Q300 360 330 370H470Q500 360 530 390L590 460 540 445 505 485 455 440 400 490 350 440 300 480 265 445 215 455Z"
              fill="#fdf3f6"
            />
          </svg>
        </div>

        {/* Layer 3: City Silhouette */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-120px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <path
              d="M-1200 1800V740H0H60V700H130V760H200V720H250V780H330V750H420V790H500V730H570V765H640V695H710V745H800H2000V1800Z"
              fill="#0d1628"
            />
            {CITY_WINDOWS.map(([x, y], i) => (
              <rect key={i} x={x} y={y} width="8" height="10" fill="#7dd3fc" />
            ))}
          </svg>
        </div>

        {/* Layer 4: Torii Gate */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-50px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <g fill="#38bdf8" transform="translate(400 900) scale(.68 .6) translate(-400 -900)">
              <path d="M30 500Q400 540 770 500L780 540Q400 575 20 540Z" />
              <rect x="80" y="600" width="640" height="22" />
              <path d="M100 540h38l8 900h-54zM662 540h38l8 900h-54z" />
            </g>
          </svg>
        </div>

        {/* Ghost Left (wink.webp) */}
        <div
          className="pl-layer"
          style={{ '--z': '-90px' } as React.CSSProperties}
        >
          <img
            className="pl-char pl-ghost pl-w"
            src={winkSrc}
            alt=""
            draggable={false}
            decoding="async"
          />
        </div>

        {/* Ghost Right (peace.webp / peace-blink.webp) */}
        <div
          className="pl-layer"
          style={{ '--z': '-30px' } as React.CSSProperties}
        >
          <img
            className="pl-char pl-ghost pl-pc"
            src={pcBlink ? peaceBlinkSrc : peaceSrc}
            alt=""
            draggable={false}
            decoding="async"
          />
        </div>

        {/* Main Mascot (jump.webp / jump-blink.webp) */}
        <div
          className="pl-layer"
          style={{ '--z': '40px' } as React.CSSProperties}
        >
          <img
            className="pl-char pl-girl"
            src={girlBlink ? jumpBlinkSrc : jumpSrc}
            alt={mascotAlt}
            draggable={false}
            decoding="async"
          />
        </div>

        {/* Falling Petals (GPU translate3d only) */}
        <div
          className="pl-layer pl-petals"
          style={{ '--z': '140px' } as React.CSSProperties}
          aria-hidden="true"
        >
          {!reducedMotion &&
            petals.map((p) => (
              <b
                key={p.id}
                style={
                  {
                    left: p.left,
                    animationDuration: p.duration,
                    animationDelay: p.delay,
                    '--s': p.scale,
                  } as React.CSSProperties
                }
              />
            ))}
        </div>
      </div>

      {/* 3D Greeting Bubble */}
      <div ref={hudRef} className="pl-hud">
        <div className="pl-say">
          <p key={`ja-${lineIndex}`} lang="ja" aria-label={currentLine.ja}>
            {Array.from(currentLine.ja).map((ch, i) => (
              <em
                key={`${lineIndex}-${i}`}
                style={{
                  animationDelay: reducedMotion
                    ? '0s'
                    : `${0.15 + i * 0.06}s, ${1.0 + i * 0.07}s`,
                }}
              >
                {ch}
              </em>
            ))}
          </p>
          <span key={`sub-${lineIndex}-${lang}`}>{currentLine.sub[lang]}</span>
        </div>
      </div>
    </aside>
  );
};
