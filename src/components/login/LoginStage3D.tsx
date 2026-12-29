import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Language } from '../../lib/i18n';
import {
  loadLoginRigParts,
  mountCharacterRig,
  type RigCharacterKey,
  type TalkState,
} from './loginStageRig';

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

const STARS: Array<[number, number, number, string]> = [
  [105, 369, 2, '-0.7s'],
  [92, 34, 1.5, '-1.4s'],
  [296, 30, 1.5, '-1.2s'],
  [368, 141, 1.5, '-1.6s'],
  [268, 109, 1.5, '-2.5s'],
  [266, 139, 1.5, '-2.5s'],
  [296, 321, 3, '-0.5s'],
  [381, 44, 3, '-2.9s'],
  [397, 259, 1.5, '-1.0s'],
  [484, 143, 1.5, '-0.5s'],
  [560, 153, 1.5, '-2.8s'],
  [586, 360, 2, '-2.7s'],
  [520, 99, 2, '-2.5s'],
  [295, 220, 2, '-1.3s'],
  [312, 132, 1.5, '-0.5s'],
  [473, 320, 2, '-0.2s'],
  [663, 241, 3, '-1.6s'],
  [689, 100, 1.5, '-1.0s'],
  [207, 325, 3, '-1.2s'],
  [188, 182, 2, '-1.3s'],
  [328, 324, 3, '-2.2s'],
  [331, 51, 1.5, '-0.6s'],
  [284, 298, 3, '-2.1s'],
  [125, 169, 1.5, '-2.6s'],
  [26, 21, 2, '-0.9s'],
  [292, 376, 3, '-2.1s'],
  [18, 165, 2, '-2.9s'],
  [156, 333, 2, '-1.0s'],
  [635, 348, 1.5, '-2.6s'],
  [196, 227, 2, '-0.9s'],
  [390, 306, 1.5, '-0.4s'],
  [9, 186, 1.5, '-1.0s'],
  [373, 185, 2, '-1.4s'],
  [449, 106, 2, '-1.7s'],
  [116, 30, 1.5, '-2.7s'],
  [172, 304, 3, '-0.2s'],
  [621, 20, 3, '-2.9s'],
  [255, 164, 1.5, '-1.5s'],
  [541, 149, 2, '-0.4s'],
  [205, 244, 1.5, '-2.0s'],
  [420, 251, 1.5, '-0.7s'],
  [454, 127, 3, '-0.7s'],
  [220, 255, 1.5, '-2.7s'],
  [260, 129, 1.5, '-0.1s'],
  [790, 118, 2, '-1.6s'],
  [145, 166, 1.5, '-2.6s'],
  [322, 289, 1.5, '-2.7s'],
  [412, 334, 3, '-3.0s'],
  [734, 20, 2, '-2.6s'],
  [440, 107, 3, '-1.2s'],
  [169, 172, 2, '-2.7s'],
  [657, 161, 2, '-2.0s'],
  [670, 351, 2, '-1.6s'],
  [401, 254, 1.5, '-1.0s'],
  [286, 321, 3, '-2.6s'],
  [404, 317, 1.5, '-0.6s'],
  [275, 341, 1.5, '-2.3s'],
  [704, 325, 2, '-2.6s'],
  [764, 206, 2, '-1.7s'],
  [3, 108, 1.5, '-0.7s'],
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

  const girlCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const talkRef = useRef<TalkState>({ from: 0, until: 0 });
  const onCycleReplayRef = useRef(onCycleReplay);
  onCycleReplayRef.current = onCycleReplay;

  const [rigReady, setRigReady] = useState<Record<RigCharacterKey, boolean>>({
    girl: false,
    pc: false,
    w: false,
  });
  const [lineIndex, setLineIndex] = useState(0);

  const petals = useMemo(
    () =>
      Array.from({ length: 10 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 10.3 + 4.7) % 98}%`,
        duration: `${6 + ((idx * 3.17) % 7)}s`,
        delay: `-${(idx * 1.43) % 12}s`,
        scale: 0.6 + ((idx * 0.27) % 0.95),
      })),
    []
  );

  // WebGL character rigs (strictly cleaned up on unmount / StrictMode remount)
  useEffect(() => {
    const partsPromise = loadLoginRigParts(baseUrl);
    const cleanups: Array<() => void> = [];

    const specs: Array<{
      key: RigCharacterKey;
      canvas: HTMLCanvasElement | null;
      baseSrc: string;
      blinkSrc?: string;
    }> = [
      {
        key: 'girl',
        canvas: girlCanvasRef.current,
        baseSrc: `${baseUrl}login-assets/jump.webp`,
        blinkSrc: `${baseUrl}login-assets/jump-blink.webp`,
      },
      {
        key: 'pc',
        canvas: pcCanvasRef.current,
        baseSrc: `${baseUrl}login-assets/peace.webp`,
        blinkSrc: `${baseUrl}login-assets/peace-blink.webp`,
      },
      {
        key: 'w',
        canvas: wCanvasRef.current,
        baseSrc: `${baseUrl}login-assets/wink.webp`,
      },
    ];

    for (const spec of specs) {
      if (!spec.canvas) continue;
      cleanups.push(
        mountCharacterRig({
          canvas: spec.canvas,
          charKey: spec.key,
          baseSrc: spec.baseSrc,
          blinkSrc: spec.blinkSrc,
          partsPromise,
          talkRef: talkRef.current,
          reducedMotion,
          onReady: () => {
            setRigReady((prev) =>
              prev[spec.key] ? prev : { ...prev, [spec.key]: true }
            );
          },
          onLost: () => {
            setRigReady((prev) =>
              prev[spec.key] ? { ...prev, [spec.key]: false } : prev
            );
          },
        })
      );
    }

    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [baseUrl, reducedMotion]);

  // Interactive 3D camera (mouse/touch drag + inertia + wheel/pinch zoom + dblclick reset)
  // No DeviceOrientationEvent / gyroscope listeners.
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

    let lastInput = -1e9;
    let lastMove = 0;
    let idle = 0;
    let prev = performance.now();
    let rafId = 0;

    const touched = () => {
      lastInput = performance.now();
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
      touched();
    };

    const onPointerMove = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) {
        if (e.pointerType === 'mouse') {
          const r = stage.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            hover.gx = ((e.clientX - r.left) / r.width - 0.5) * 8;
            hover.gy = (0.5 - (e.clientY - r.top) / r.height) * 5;
          }
          touched();
        }
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      const before = pts.size === 2 ? two() : null;
      p.x = e.clientX;
      p.y = e.clientY;
      touched();
      if (before) {
        const now = two();
        if (before.d > 0) zoomAt(now.x, now.y, now.d / before.d);
        goal.px += now.x - before.x;
        goal.py += now.y - before.y;
        keepInside();
        return;
      }
      if (pts.size > 1) return;
      const now = performance.now();
      const dt = Math.max(8, now - lastMove) / 1000;
      lastMove = now;
      turn(dx, dy);
      vel.x = clamp(dx / dt, -1200, 1200);
      vel.y = clamp(dy / dt, -1200, 1200);
    };

    const onRelease = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      touched();
      if (performance.now() - lastMove > 80 || pts.size) {
        vel.x = 0;
        vel.y = 0;
      }
    };

    const onPointerLeave = () => {
      hover.gx = 0;
      hover.gy = 0;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched();
      const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      zoomAt(e.clientX, e.clientY, Math.exp(-clamp(d, -100, 100) * (e.ctrlKey ? 0.006 : 0.0008)));
    };

    const onDblClick = (e: MouseEvent) => {
      touched();
      vel.x = 0;
      vel.y = 0;
      if (goal.z > 1.05 || Math.abs(goal.ry) + Math.abs(goal.rx) > 4) {
        Object.assign(goal, { ry: 0, rx: 0, z: 1, px: 0, py: 0 });
      } else {
        zoomAt(e.clientX, e.clientY, 1.3);
      }
    };

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointerup', onRelease);
    stage.addEventListener('pointercancel', onRelease);
    stage.addEventListener('lostpointercapture', onRelease);
    stage.addEventListener('pointerleave', onPointerLeave);
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('dblclick', onDblClick);

    const loop = () => {
      const t = performance.now();
      const dt = Math.min(0.05, Math.max(0, (t - prev) / 1000));
      prev = t;
      const ease = (k: number) => 1 - Math.exp(-dt * k);

      if (!pts.size) {
        turn(vel.x * dt, vel.y * dt);
        const damp = Math.exp(-dt * 4);
        vel.x *= damp;
        vel.y *= damp;
      }

      hover.x += (hover.gx - hover.x) * ease(6);
      hover.y += (hover.gy - hover.y) * ease(6);

      const targetIdle = !reducedMotion && !pts.size && t - lastInput > 2500 ? 1 : 0;
      idle += (targetIdle - idle) * ease(1.2);

      cam.ry += (goal.ry - cam.ry) * ease(12);
      cam.rx += (goal.rx - cam.rx) * ease(12);
      cam.z += (goal.z - cam.z) * ease(12);
      cam.px += (goal.px - cam.px) * ease(12);
      cam.py += (goal.py - cam.py) * ease(12);

      const ry = cam.ry + hover.x + Math.sin(t / 2800) * 5 * idle;
      const rx = cam.rx + hover.y + Math.sin(t / 3900) * 2 * idle;

      world.style.transform = `translate3d(${cam.px}px,${cam.py}px,0) rotateX(${rx}deg) rotateY(${ry}deg) scale3d(${cam.z},${cam.z},${cam.z})`;
      hud.style.transform = `translateY(${(1 - cam.z) * 110}px) rotateX(${rx}deg) rotateY(${ry}deg)`;

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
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

  // Speech bubble lip-sync timing & 18s cycle replay
  useEffect(() => {
    const line = GREETING_LINES[lineIndex % GREETING_LINES.length];
    const from = performance.now() + 200;
    talkRef.current.from = from;
    talkRef.current.until = from + Math.max(1100, line.ja.length * 180);
  }, [lineIndex]);

  useEffect(() => {
    if (reducedMotion) return;
    let count = 1;
    const timer = window.setInterval(() => {
      const next = count++;
      if (next % GREETING_LINES.length === 0) {
        const stage = stageRef.current;
        if (stage && typeof stage.getAnimations === 'function') {
          for (const anim of stage.getAnimations({ subtree: true })) {
            const timing = anim.effect?.getTiming?.();
            if (timing && timing.duration === 18000) {
              anim.currentTime = 0;
            }
          }
        }
        onCycleReplayRef.current?.();
      }
      setLineIndex(next);
    }, 6000);

    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  const currentLine = GREETING_LINES[lineIndex % GREETING_LINES.length];
  const mascotAlt = MASCOT_ALT[lang];

  return (
    <aside
      ref={stageRef}
      className="pl-stage"
      aria-label={STAGE_ARIA[lang]}
    >
      <div ref={worldRef} className="pl-world">
        {/* Layer 1: Stars & Moon */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-260px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            {STARS.map(([cx, cy, r, delay], i) => (
              <circle
                key={i}
                className="pl-tw"
                style={{ animationDelay: delay }}
                cx={cx}
                cy={cy}
                r={r}
              />
            ))}
            <circle className="pl-moon" cx="400" cy="430" r="230" />
          </svg>
        </div>

        {/* Layer 2: Mt. Fuji */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-190px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <path
              className="pl-fuji-body"
              d="M-60 780 270 390Q300 360 330 370H470Q500 360 530 390L860 780L1100 1800H-300L-60 780Z"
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
              className="pl-city-body"
              d="M-1200 1800V740H0H60V700H130V760H200V720H250V780H330V750H420V790H500V730H570V765H640V695H710V745H800H2000V1800Z"
            />
            {CITY_WINDOWS.map(([x, y], i) => (
              <rect key={i} className="pl-city-win" x={x} y={y} width="8" height="10" />
            ))}
          </svg>
        </div>

        {/* Layer 4: Torii Gate */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '-50px' } as React.CSSProperties}
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
            <g className="pl-torii" transform="translate(400 900) scale(.68 .6) translate(-400 -900)">
              <path d="M30 500Q400 540 770 500L780 540Q400 575 20 540Z" />
              <rect x="80" y="600" width="640" height="22" />
              <path d="M100 540h38l8 900h-54zM662 540h38l8 900h-54z" />
            </g>
          </svg>
        </div>

        {/* Character: Ghost Left (wink.webp) */}
        <div
          className="pl-layer"
          style={{ '--z': '-90px' } as React.CSSProperties}
        >
          <img
            className={`pl-char pl-ghost pl-w${rigReady.w ? ' pl-char-hidden' : ''}`}
            src={`${baseUrl}login-assets/wink.webp`}
            alt=""
            loading="eager"
            decoding="async"
            draggable={false}
          />
          <canvas
            ref={wCanvasRef}
            className={`pl-char pl-ghost pl-w${rigReady.w ? '' : ' pl-char-hidden'}`}
            aria-hidden="true"
          />
        </div>

        {/* Character: Ghost Right (peace.webp) */}
        <div
          className="pl-layer"
          style={{ '--z': '-30px' } as React.CSSProperties}
        >
          <img
            className={`pl-char pl-ghost pl-pc${rigReady.pc ? ' pl-char-hidden' : ''}`}
            src={`${baseUrl}login-assets/peace.webp`}
            alt=""
            loading="eager"
            decoding="async"
            draggable={false}
          />
          <canvas
            ref={pcCanvasRef}
            className={`pl-char pl-ghost pl-pc${rigReady.pc ? '' : ' pl-char-hidden'}`}
            aria-hidden="true"
          />
        </div>

        {/* Character: Main Hero (jump.webp) */}
        <div
          className="pl-layer"
          style={{ '--z': '40px' } as React.CSSProperties}
        >
          <img
            className={`pl-char pl-girl${rigReady.girl ? ' pl-char-hidden' : ''}`}
            src={`${baseUrl}login-assets/jump.webp`}
            alt={mascotAlt}
            loading="eager"
            decoding="async"
            draggable={false}
          />
          <canvas
            ref={girlCanvasRef}
            className={`pl-char pl-girl${rigReady.girl ? '' : ' pl-char-hidden'}`}
            role="img"
            aria-label={mascotAlt}
          />
        </div>

        {/* Falling Petals */}
        <div
          className="pl-layer pl-petals"
          style={{ '--z': '140px' } as React.CSSProperties}
          aria-hidden="true"
        >
          {!reducedMotion &&
            petals.map((p) => (
              <b
                key={p.id}
                style={{
                  left: p.left,
                  animationDuration: p.duration,
                  animationDelay: p.delay,
                  scale: String(p.scale),
                }}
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
                    : `${0.2 + i * 0.07}s, ${1.2 + i * 0.08}s`,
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
