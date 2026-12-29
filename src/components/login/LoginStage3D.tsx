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
  id: 'Panggung karakter 3D, geser atau arahkan kursor untuk memiringkan',
  en: '3D character stage, hover or drag to tilt',
  ja: '3Dキャラクターステージ（ホバー・ドラッグで傾きます）',
};

const MASCOT_ALT: Record<Language, string> = {
  id: 'Maskot Philia',
  en: 'Philia Mascot',
  ja: 'フィリアのマスコット',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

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

interface LoginGreetingBubbleProps {
  lang: Language;
  reducedMotion: boolean;
  tabHidden: boolean;
}

const LoginGreetingBubble = React.memo<LoginGreetingBubbleProps>(
  ({ lang, reducedMotion, tabHidden }) => {
    const [lineIndex, setLineIndex] = useState(0);

    useEffect(() => {
      if (reducedMotion || tabHidden) return;
      const timer = window.setInterval(() => {
        setLineIndex((n) => (n + 1) % GREETING_LINES.length);
      }, 6000);
      return () => window.clearInterval(timer);
    }, [reducedMotion, tabHidden]);

    const currentLine = GREETING_LINES[lineIndex % GREETING_LINES.length];

    return (
      <div className="pl-hud" style={{ '--z': '80px' } as React.CSSProperties}>
        <div className="pl-say">
          <p key={`ja-${lineIndex}`} lang="ja" aria-label={currentLine.ja}>
            {currentLine.ja}
          </p>
          <span key={`sub-${lineIndex}-${lang}`}>{currentLine.sub[lang]}</span>
        </div>
      </div>
    );
  }
);

interface LoginStage3DSceneProps {
  baseUrl: string;
  mascotAlt: string;
  reducedMotion: boolean;
  girlOpenRef: React.RefObject<HTMLImageElement | null>;
  girlBlinkRef: React.RefObject<HTMLImageElement | null>;
  pcOpenRef: React.RefObject<HTMLImageElement | null>;
  pcBlinkRef: React.RefObject<HTMLImageElement | null>;
}

const LoginStage3DScene = React.memo<LoginStage3DSceneProps>(
  ({
    baseUrl,
    mascotAlt,
    reducedMotion,
    girlOpenRef,
    girlBlinkRef,
    pcOpenRef,
    pcBlinkRef,
  }) => {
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

    return (
      <>
        {/* Layer 1: Sky & Stars — translateZ(0px) */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '0px' } as React.CSSProperties}
          aria-hidden="true"
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice">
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
          </svg>
        </div>

        {/* Layer 2: Moon, Mt. Fuji & City Silhouette — translateZ(15px) */}
        <div
          className="pl-layer pl-sc"
          style={{ '--z': '15px' } as React.CSSProperties}
          aria-hidden="true"
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice">
            <circle cx="400" cy="430" r="230" fill="#d8f1ff" />
            <path
              d="M-60 780 270 390Q300 360 330 370H470Q500 360 530 390L860 780L1100 1800H-300L-60 780Z"
              fill="#1e3a5f"
            />
            <path
              d="M270 390Q300 360 330 370H470Q500 360 530 390L590 460 540 445 505 485 455 440 400 490 350 440 300 480 265 445 215 455Z"
              fill="#fdf3f6"
            />
            <path
              d="M-1200 1800V740H0H60V700H130V760H200V720H250V780H330V750H420V790H500V730H570V765H640V695H710V745H800H2000V1800Z"
              fill="#0d1628"
            />
            {CITY_WINDOWS.map(([x, y], i) => (
              <rect key={i} x={x} y={y} width="8" height="10" fill="#7dd3fc" />
            ))}
          </svg>
        </div>

        {/* Layer 3: Left & Right Ghost Mascots — translateZ(30px) */}
        <div
          className="pl-layer"
          style={{ '--z': '30px' } as React.CSSProperties}
          aria-hidden="true"
        >
          <img
            className="pl-char pl-ghost pl-w"
            src={winkSrc}
            width={632}
            height={900}
            alt=""
            draggable={false}
            loading="eager"
            decoding="sync"
          />
          <img
            ref={pcOpenRef}
            className="pl-char pl-ghost pl-pc"
            src={peaceSrc}
            width={508}
            height={1100}
            alt=""
            draggable={false}
            loading="eager"
            decoding="sync"
          />
          <img
            ref={pcBlinkRef}
            className="pl-char pl-ghost pl-pc pl-char-blink"
            src={peaceBlinkSrc}
            width={508}
            height={1100}
            alt=""
            draggable={false}
            loading="eager"
            decoding="sync"
          />
        </div>

        {/* Layer 4: Main Hero Mascot — translateZ(50px) */}
        <div
          className="pl-layer"
          style={{ '--z': '50px' } as React.CSSProperties}
        >
          <img
            ref={girlOpenRef}
            className="pl-char pl-girl"
            src={jumpSrc}
            width={796}
            height={1200}
            alt={mascotAlt}
            draggable={false}
            loading="eager"
            decoding="sync"
          />
          <img
            ref={girlBlinkRef}
            className="pl-char pl-girl pl-char-blink"
            src={jumpBlinkSrc}
            width={796}
            height={1200}
            alt=""
            aria-hidden="true"
            draggable={false}
            loading="eager"
            decoding="sync"
          />
        </div>

        {/* Layer 5: Front Torii Gate — translateZ(65px) */}
        <div
          className="pl-layer pl-sc-torii"
          style={{ '--z': '65px' } as React.CSSProperties}
          aria-hidden="true"
        >
          <svg viewBox="0 0 800 900" preserveAspectRatio="xMidYMax slice">
            <g
              fill="#38bdf8"
              opacity="0.92"
              transform="translate(400 900) scale(.68 .6) translate(-400 -900)"
            >
              <path d="M30 500Q400 540 770 500L780 540Q400 575 20 540Z" />
              <rect x="80" y="600" width="640" height="22" />
              <path d="M100 540h38l8 900h-54zM662 540h38l8 900h-54z" />
            </g>
          </svg>
        </div>

        {/* Layer 6: Lightweight Falling Petals — translateZ(72px) */}
        <div
          className="pl-layer pl-petals"
          style={{ '--z': '72px' } as React.CSSProperties}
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
      </>
    );
  }
);

export interface LoginStage3DProps {
  lang: Language;
}

const LoginStage3DInner: React.FC<LoginStage3DProps> = ({ lang }) => {
  const baseUrl = import.meta.env.BASE_URL;
  const reducedMotion = usePrefersReducedMotion();

  const stageRef = useRef<HTMLElement | null>(null);
  const scene3DRef = useRef<HTMLDivElement | null>(null);
  const girlOpenRef = useRef<HTMLImageElement | null>(null);
  const girlBlinkRef = useRef<HTMLImageElement | null>(null);
  const pcOpenRef = useRef<HTMLImageElement | null>(null);
  const pcBlinkRef = useRef<HTMLImageElement | null>(null);

  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  );

  // Track tab visibility so timers & animations pause cleanly when hidden
  useEffect(() => {
    const onVisibility = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Pre-warm all 5 mascot images once so textures never evict/flicker on blink
  useEffect(() => {
    const files = [
      'wink.webp',
      'peace.webp',
      'peace-blink.webp',
      'jump.webp',
      'jump-blink.webp',
    ];
    const imgs = files.map((file) => {
      const img = new Image();
      img.decoding = 'sync';
      img.src = `${baseUrl}login-assets/${file}`;
      if (typeof img.decode === 'function') {
        void img.decode().catch(() => {});
      }
      return img;
    });
    return () => {
      imgs.length = 0;
    };
  }, [baseUrl]);

  // Zero-re-render, zero-src-swap eye blink (opacity toggle on pre-mounted siblings)
  useEffect(() => {
    const resetEyes = () => {
      if (girlOpenRef.current) girlOpenRef.current.style.opacity = '1';
      if (girlBlinkRef.current) girlBlinkRef.current.style.opacity = '0';
      if (pcOpenRef.current) pcOpenRef.current.style.opacity = '0.6';
      if (pcBlinkRef.current) pcBlinkRef.current.style.opacity = '0';
    };

    if (reducedMotion || tabHidden) {
      resetEyes();
      return;
    }

    let cancelled = false;
    const timers: number[] = [];

    const scheduleBlink = (
      openRef: React.RefObject<HTMLImageElement | null>,
      blinkRef: React.RefObject<HTMLImageElement | null>,
      openOpacity: string,
      initialDelayMs: number,
      intervalMs: number
    ) => {
      const blinkOnce = () => {
        if (cancelled) return;
        if (!document.hidden && openRef.current && blinkRef.current) {
          blinkRef.current.style.opacity = openOpacity;
          openRef.current.style.opacity = '0';
        }
        const openId = window.setTimeout(() => {
          if (cancelled) return;
          if (openRef.current && blinkRef.current) {
            openRef.current.style.opacity = openOpacity;
            blinkRef.current.style.opacity = '0';
          }
          const nextId = window.setTimeout(blinkOnce, intervalMs);
          timers.push(nextId);
        }, 145);
        timers.push(openId);
      };
      timers.push(window.setTimeout(blinkOnce, initialDelayMs));
    };

    scheduleBlink(girlOpenRef, girlBlinkRef, '1', 2600, 3900);
    scheduleBlink(pcOpenRef, pcBlinkRef, '0.6', 1500, 4500);

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
      resetEyes();
    };
  }, [reducedMotion, tabHidden]);

  // Smooth 60fps desktop 3D tilt & drag-to-rotate (zero setState, on-demand rAF)
  useEffect(() => {
    const stage = stageRef.current;
    const scene = scene3DRef.current;
    if (!stage || !scene) return;

    const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    if (reducedMotion || isCoarsePointer) {
      scene.style.transform = '';
      return;
    }

    const isDesktop = () => window.innerWidth >= 1024;
    let rect = stage.getBoundingClientRect();
    let targetX = 0;
    let targetY = 0;
    let curX = 0;
    let curY = 0;
    let dragBaseX = 0;
    let dragBaseY = 0;
    let dragStartPx = 0;
    let dragStartPy = 0;
    let isDragging = false;
    let activePointerId: number | null = null;
    let rafId = 0;

    const apply = () => {
      if (!isDesktop()) {
        scene.style.transform = '';
        return;
      }
      scene.style.transform = `rotateX(${curX.toFixed(2)}deg) rotateY(${curY.toFixed(2)}deg)`;
    };

    const tick = () => {
      rafId = 0;
      if (document.hidden || !isDesktop()) {
        if (!isDesktop()) scene.style.transform = '';
        return;
      }
      curX += (targetX - curX) * 0.12;
      curY += (targetY - curY) * 0.12;
      apply();
      if (Math.abs(targetX - curX) >= 0.01 || Math.abs(targetY - curY) >= 0.01) {
        rafId = requestAnimationFrame(tick);
      } else {
        curX = targetX;
        curY = targetY;
        apply();
      }
    };

    const wake = () => {
      if (rafId || document.hidden || !isDesktop()) return;
      rafId = requestAnimationFrame(tick);
    };

    const onResize = () => {
      rect = stage.getBoundingClientRect();
      if (!isDesktop()) {
        targetX = 0;
        targetY = 0;
        curX = 0;
        curY = 0;
        dragBaseX = 0;
        dragBaseY = 0;
        scene.style.transform = '';
      }
    };

    const onPointerEnter = () => {
      rect = stage.getBoundingClientRect();
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType !== 'mouse' || !isDesktop()) return;
      isDragging = true;
      activePointerId = e.pointerId;
      dragStartPx = e.clientX;
      dragStartPy = e.clientY;
      dragBaseX = targetX;
      dragBaseY = targetY;
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !isDesktop()) return;
      if (isDragging && activePointerId === e.pointerId) {
        const dx = e.clientX - dragStartPx;
        const dy = e.clientY - dragStartPy;
        targetY = clamp(dragBaseY + dx * 0.06, -16, 16);
        targetX = clamp(dragBaseX - dy * 0.045, -10, 10);
        wake();
        return;
      }
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = clamp(((e.clientX - rect.left) / rect.width - 0.5) * 2, -1, 1);
      const ny = clamp(((e.clientY - rect.top) / rect.height - 0.5) * 2, -1, 1);
      targetY = nx * 10;
      targetX = -ny * 7;
      wake();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId !== e.pointerId) return;
      isDragging = false;
      activePointerId = null;
    };

    const onPointerLeave = () => {
      if (isDragging) return;
      targetX = 0;
      targetY = 0;
      wake();
    };

    const onDblClick = () => {
      if (!isDesktop()) return;
      targetX = 0;
      targetY = 0;
      dragBaseX = 0;
      dragBaseY = 0;
      wake();
    };

    window.addEventListener('resize', onResize, { passive: true });
    stage.addEventListener('pointerenter', onPointerEnter, { passive: true });
    stage.addEventListener('pointerdown', onPointerDown, { passive: true });
    stage.addEventListener('pointermove', onPointerMove, { passive: true });
    stage.addEventListener('pointerup', onPointerUp, { passive: true });
    stage.addEventListener('pointercancel', onPointerUp, { passive: true });
    stage.addEventListener('lostpointercapture', onPointerUp, { passive: true });
    stage.addEventListener('pointerleave', onPointerLeave, { passive: true });
    stage.addEventListener('dblclick', onDblClick, { passive: true });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      stage.removeEventListener('pointerenter', onPointerEnter);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointerup', onPointerUp);
      stage.removeEventListener('pointercancel', onPointerUp);
      stage.removeEventListener('lostpointercapture', onPointerUp);
      stage.removeEventListener('pointerleave', onPointerLeave);
      stage.removeEventListener('dblclick', onDblClick);
    };
  }, [reducedMotion]);

  const mascotAlt = MASCOT_ALT[lang];

  return (
    <aside
      ref={stageRef}
      className={`pl-stage${tabHidden ? ' is-paused' : ''}`}
      aria-label={STAGE_ARIA[lang]}
    >
      <div ref={scene3DRef} className="pl-world">
        <LoginStage3DScene
          baseUrl={baseUrl}
          mascotAlt={mascotAlt}
          reducedMotion={reducedMotion}
          girlOpenRef={girlOpenRef}
          girlBlinkRef={girlBlinkRef}
          pcOpenRef={pcOpenRef}
          pcBlinkRef={pcBlinkRef}
        />

        {/* Layer 7: Greeting Speech Bubble — translateZ(80px) on desktop, in-flow on mobile */}
        <LoginGreetingBubble
          lang={lang}
          reducedMotion={reducedMotion}
          tabHidden={tabHidden}
        />
      </div>
    </aside>
  );
};

export const LoginStage3D = React.memo(LoginStage3DInner);
