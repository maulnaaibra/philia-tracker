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

// 10 lightweight twinkling stars (opacity only) + static rest
const TWINKLE_STARS: Array<[number, number, number, string]> = [
  [105, 369, 2, '-0.7s'],
  [296, 30, 1.5, '-1.2s'],
  [381, 44, 2.5, '-2.9s'],
  [520, 99, 2, '-2.5s'],
  [663, 241, 2.5, '-1.6s'],
  [207, 325, 2.5, '-1.2s'],
  [586, 360, 2, '-2.7s'],
  [621, 20, 2.5, '-2.9s'],
  [454, 127, 2.5, '-0.7s'],
  [284, 298, 2.5, '-2.1s'],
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
  [440, 107, 2.5],
  [169, 172, 2],
  [657, 161, 2],
  [670, 351, 2],
  [401, 254, 1.5],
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
  id: 'Ilustrasi karakter Philia',
  en: 'Philia character illustration',
  ja: 'フィリアのキャラクターイラスト',
};

const MASCOT_ALT: Record<Language, string> = {
  id: 'Maskot Philia',
  en: 'Philia Mascot',
  ja: 'フィリアのマスコット',
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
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
}

const LoginStage3DInner: React.FC<LoginStage3DProps> = ({ lang }) => {
  const baseUrl = import.meta.env.BASE_URL;
  const reducedMotion = usePrefersReducedMotion();

  const stageRef = useRef<HTMLElement | null>(null);
  const sceneryRef = useRef<HTMLDivElement | null>(null);
  const charsRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const girlImgRef = useRef<HTMLImageElement | null>(null);
  const pcImgRef = useRef<HTMLImageElement | null>(null);

  const [lineIndex, setLineIndex] = useState(0);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );

  const jumpSrc = `${baseUrl}login-assets/jump.webp`;
  const jumpBlinkSrc = `${baseUrl}login-assets/jump-blink.webp`;
  const peaceSrc = `${baseUrl}login-assets/peace.webp`;
  const peaceBlinkSrc = `${baseUrl}login-assets/peace-blink.webp`;
  const winkSrc = `${baseUrl}login-assets/wink.webp`;

  const petals = useMemo(
    () =>
      Array.from({ length: 8 }, (_, idx) => ({
        id: idx,
        left: `${(idx * 12.1 + 5.3) % 95}%`,
        duration: `${7.5 + ((idx * 2.9) % 6)}s`,
        delay: `-${(idx * 1.6) % 10}s`,
        scale: (0.65 + ((idx * 0.23) % 0.65)).toFixed(2),
      })),
    []
  );

  // Track tab visibility so timers & CSS animations pause cleanly when hidden
  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Zero-re-render eye blink using direct img.src swap after async pre-decode
  useEffect(() => {
    if (reducedMotion || tabHidden) {
      if (girlImgRef.current) girlImgRef.current.src = jumpSrc;
      if (pcImgRef.current) pcImgRef.current.src = peaceSrc;
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const preload = (src: string) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = src;
      if (typeof img.decode === 'function') {
        void img.decode().catch(() => {});
      }
      return img;
    };
    const p1 = preload(jumpBlinkSrc);
    const p2 = preload(peaceBlinkSrc);

    const scheduleBlink = (
      imgRef: React.RefObject<HTMLImageElement | null>,
      openSrc: string,
      closedSrc: string,
      initialDelayMs: number,
      intervalMs: number
    ) => {
      const blinkOnce = () => {
        if (cancelled) return;
        if (!document.hidden && imgRef.current) {
          imgRef.current.src = closedSrc;
        }
        const openId = window.setTimeout(() => {
          if (cancelled) return;
          if (imgRef.current) imgRef.current.src = openSrc;
          const nextId = window.setTimeout(blinkOnce, intervalMs);
          timers.push(nextId);
        }, 150);
        timers.push(openId);
      };
      timers.push(window.setTimeout(blinkOnce, initialDelayMs));
    };

    scheduleBlink(girlImgRef, jumpSrc, jumpBlinkSrc, 2600, 3800);
    scheduleBlink(pcImgRef, peaceSrc, peaceBlinkSrc, 1400, 4400);

    return () => {
      cancelled = true;
      void p1;
      void p2;
      for (const id of timers) window.clearTimeout(id);
    };
  }, [jumpSrc, jumpBlinkSrc, peaceSrc, peaceBlinkSrc, reducedMotion, tabHidden]);

  // Lightweight desktop-mouse-only 2D GPU parallax (translate3d only, zero preserve-3d)
  useEffect(() => {
    const stage = stageRef.current;
    const scenery = sceneryRef.current;
    const chars = charsRef.current;
    const hud = hudRef.current;
    if (!stage || !scenery || !chars || !hud) return;

    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (reducedMotion || isCoarsePointer) {
      scenery.style.transform = '';
      chars.style.transform = '';
      hud.style.transform = '';
      return;
    }

    let rect = stage.getBoundingClientRect();
    let gx = 0;
    let gy = 0;
    let cx = 0;
    let cy = 0;
    let rafId = 0;

    const apply = () => {
      scenery.style.transform = `translate3d(${(cx * -10).toFixed(2)}px, ${(cy * -8).toFixed(2)}px, 0)`;
      chars.style.transform = `translate3d(${(cx * 6).toFixed(2)}px, ${(cy * 4).toFixed(2)}px, 0)`;
      hud.style.transform = `translate3d(${(cx * 4).toFixed(2)}px, ${(cy * 3).toFixed(2)}px, 0)`;
    };

    const tick = () => {
      rafId = 0;
      if (document.hidden) return;
      cx += (gx - cx) * 0.14;
      cy += (gy - cy) * 0.14;
      apply();
      if (Math.abs(gx - cx) > 0.002 || Math.abs(gy - cy) > 0.002) {
        rafId = requestAnimationFrame(tick);
      } else {
        cx = gx;
        cy = gy;
        apply();
      }
    };

    const wake = () => {
      if (rafId || document.hidden) return;
      rafId = requestAnimationFrame(tick);
    };

    const updateRect = () => {
      rect = stage.getBoundingClientRect();
    };

    const onPointerEnter = () => {
      updateRect();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (rect.width <= 0 || rect.height <= 0) return;
      gx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
      gy = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
      wake();
    };

    const onPointerLeave = () => {
      gx = 0;
      gy = 0;
      wake();
    };

    window.addEventListener('resize', updateRect, { passive: true });
    stage.addEventListener('pointerenter', onPointerEnter, { passive: true });
    stage.addEventListener('pointermove', onPointerMove, { passive: true });
    stage.addEventListener('pointerleave', onPointerLeave, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateRect);
      stage.removeEventListener('pointerenter', onPointerEnter);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [reducedMotion]);

  // Calm greeting line cycle (bubble only, paused when hidden or reduced-motion)
  useEffect(() => {
    if (reducedMotion || tabHidden) return;
    const timer = window.setInterval(() => {
      setLineIndex((n) => (n + 1) % GREETING_LINES.length);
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
      <div className="pl-world">
        {/* Single merged background SVG (cuts 4 GPU render passes down to 1) */}
        <div ref={sceneryRef} className="pl-layer pl-sc">
          <svg
            viewBox="0 0 800 900"
            preserveAspectRatio="xMidYMax slice"
            aria-hidden="true"
          >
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
            {/* Mt. Fuji */}
            <path
              d="M-60 780 270 390Q300 360 330 370H470Q500 360 530 390L860 780L1100 1800H-300L-60 780Z"
              fill="#1e3a5f"
            />
            <path
              d="M270 390Q300 360 330 370H470Q500 360 530 390L590 460 540 445 505 485 455 440 400 490 350 440 300 480 265 445 215 455Z"
              fill="#fdf3f6"
            />
            {/* City Silhouette */}
            <path
              d="M-1200 1800V740H0H60V700H130V760H200V720H250V780H330V750H420V790H500V730H570V765H640V695H710V745H800H2000V1800Z"
              fill="#0d1628"
            />
            {CITY_WINDOWS.map(([x, y], i) => (
              <rect key={i} x={x} y={y} width="8" height="10" fill="#7dd3fc" />
            ))}
            {/* Torii Gate */}
            <g
              fill="#38bdf8"
              transform="translate(400 900) scale(.68 .6) translate(-400 -900)"
            >
              <path d="M30 500Q400 540 770 500L780 540Q400 575 20 540Z" />
              <rect x="80" y="600" width="640" height="22" />
              <path d="M100 540h38l8 900h-54zM662 540h38l8 900h-54z" />
            </g>
          </svg>
        </div>

        {/* Character Layer (single container for smooth translate3d parallax) */}
        <div ref={charsRef} className="pl-layer">
          <img
            className="pl-char pl-ghost pl-w"
            src={winkSrc}
            width={632}
            height={900}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
          />
          <img
            ref={pcImgRef}
            className="pl-char pl-ghost pl-pc"
            src={peaceSrc}
            width={508}
            height={1100}
            alt=""
            draggable={false}
            loading="lazy"
            decoding="async"
          />
          <img
            ref={girlImgRef}
            className="pl-char pl-girl"
            src={jumpSrc}
            width={796}
            height={1200}
            alt={mascotAlt}
            draggable={false}
            loading="eager"
            decoding="async"
          />
        </div>

        {/* Lightweight Falling Petals (GPU translate3d only) */}
        <div className="pl-layer pl-petals" aria-hidden="true">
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

      {/* Greeting Bubble */}
      <div ref={hudRef} className="pl-hud">
        <div className="pl-say">
          <p key={`ja-${lineIndex}`} lang="ja" aria-label={currentLine.ja}>
            {currentLine.ja}
          </p>
          <span key={`sub-${lineIndex}-${lang}`}>{currentLine.sub[lang]}</span>
        </div>
      </div>
    </aside>
  );
};

export const LoginStage3D = React.memo(LoginStage3DInner);
