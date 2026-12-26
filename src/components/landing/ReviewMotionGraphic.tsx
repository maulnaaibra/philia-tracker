import { useEffect, useRef, useState } from 'react';
import styles from './ReviewMotionGraphic.module.css';

const STAGE_WIDTH = 1600;
const LOOP_DURATION_S = 15;
const POSTER_TIME_S = 12.6;
const HITS = [9.55, 9.8, 10.05, 10.3] as const;

type VocabTuple = readonly [
  level: string,
  plain: string,
  rubyWordHtml: string,
  meaning: string,
  sentenceHtml: string,
  startSec: number,
  endSec: number,
];

const D: ReadonlyArray<VocabTuple> = [
  [
    'N5',
    '覚える',
    '<ruby>覚<rt>おぼ</rt></ruby>える',
    'mengingat, menghafal',
    '<ruby>新<rt>あたら</rt></ruby>しい<ruby>言葉<rt>ことば</rt></ruby>をカードで<ruby>覚<rt>おぼ</rt></ruby>える。',
    1.25,
    3.5,
  ],
  [
    'N4',
    'もうすぐ',
    'もうすぐ',
    'segera, sebentar lagi',
    '<ruby>今<rt>いま</rt></ruby><ruby style="margin-left:18px">11時半<rt>じゅういちじはん</rt></ruby>。もうすぐランチの<ruby>時間<rt>じかん</rt></ruby>です。',
    3.5,
    5.55,
  ],
  [
    'N3',
    '習慣',
    '<ruby>習慣<rt>しゅうかん</rt></ruby>',
    'kebiasaan',
    '<ruby>毎日<rt>まいにち</rt></ruby><ruby>少<rt>すこ</rt></ruby>しずつ<ruby>復習<rt>ふくしゅう</rt></ruby>する<ruby>習慣<rt>しゅうかん</rt></ruby>がある。',
    5.55,
    7.45,
  ],
  [
    'N2',
    '雰囲気',
    '<ruby>雰囲気<rt>ふんいき</rt></ruby>',
    'suasana',
    'この<ruby>店<rt>みせ</rt></ruby>の<ruby>落<rt>お</rt></ruby>ち<ruby>着<rt>つ</rt></ruby>いた<ruby>雰囲気<rt>ふんいき</rt></ruby>が<ruby>好<rt>す</rt></ruby>き。',
    7.45,
    9.0,
  ],
  [
    'N1',
    '把握',
    '<ruby>把握<rt>はあく</rt></ruby>',
    'memahami secara menyeluruh',
    '<ruby>文脈<rt>ぶんみゃく</rt></ruby>を<ruby>正確<rt>せいかく</rt></ruby>に<ruby>把握<rt>はあく</rt></ruby>する。',
    11.1,
    13.3,
  ],
];

const cl = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const p = (t: number, a: number, d: number) => cl((t - a) / d);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const out = (k: number) => (k >= 1 ? 1 : 1 - Math.pow(2, -10 * k));
const io = (k: number) =>
  k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const sp = (t: number, a: number, f = 13, d = 8) =>
  t < a
    ? 0
    : 1 -
      Math.exp(-d * (t - a)) *
        (Math.cos(f * (t - a)) + (d / f) * Math.sin(f * (t - a)));

function setTransformState(
  e: HTMLElement,
  x: number,
  y: number,
  s = 1,
  r = 0,
  o = 1,
  extra = ''
) {
  e.style.opacity = String(o);
  e.style.visibility = o < 0.004 ? 'hidden' : 'visible';
  e.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${s}) ${extra}`;
}

export interface ReviewMotionGraphicProps {
  playing?: boolean;
  reducedMotionOverride?: boolean;
  className?: string;
}

export function ReviewMotionGraphic({
  playing = true,
  reducedMotionOverride,
  className = '',
}: ReviewMotionGraphicProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const scalerRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const seekRef = useRef<((t: number) => void) | null>(null);
  const elapsedSecRef = useRef(0);

  const [inView, setInView] = useState(false);
  const [systemReducedMotion, setSystemReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setSystemReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  // Responsive scale strictly preserving native 1600×660 aspect ratio
  useEffect(() => {
    const vp = viewportRef.current;
    const scaler = scalerRef.current;
    if (!vp || !scaler) return;

    let rafResize = 0;
    const applyScale = () => {
      const w = vp.getBoundingClientRect().width;
      if (w > 0) {
        scaler.style.transform = `scale(${(w / STAGE_WIDTH).toFixed(6)})`;
      }
    };

    applyScale();
    const ro = new ResizeObserver(() => {
      window.cancelAnimationFrame(rafResize);
      rafResize = window.requestAnimationFrame(applyScale);
    });
    ro.observe(vp);
    return () => {
      window.cancelAnimationFrame(rafResize);
      ro.disconnect();
    };
  }, []);

  // Pause animation when scrolled out of viewport
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const ioObs = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 }
    );
    ioObs.observe(vp);
    return () => ioObs.disconnect();
  }, []);

  // Build exact DOM from philia-source/index.html inside StrictMode-safe scoped container
  useEffect(() => {
    const R = rootRef.current;
    if (!R) return;
    R.innerHTML = '';

    const el = (cls: string, html = '', par: HTMLElement = R) => {
      const node = document.createElement('div');
      node.className = cls;
      node.innerHTML = html;
      par.appendChild(node);
      return node;
    };

    interface CardRefs {
      el: HTMLDivElement;
      word: HTMLElement;
      wordRt: HTMLElement | null;
      mean: HTMLElement;
      sen: HTMLElement;
      senDiv: HTMLElement;
      ag: HTMLElement;
      gd: HTMLElement;
      waves: NodeListOf<HTMLElement>;
      cv: SVGPathElement | null;
      cvCircles: NodeListOf<SVGCircleElement> | null;
    }

    const cards: CardRefs[] = D.map((d, i) => {
      const c = el(
        `${styles.a} ${styles.card}`,
        `<div class="${styles.badge}">${d[0]} · Tango ${d[0]}</div>` +
          `<div class="${styles.cnt}">${i + 1} / 5</div>` +
          `<div class="${styles.word}" lang="ja">${d[2]}</div>` +
          `<div class="${styles.mean}">${d[3]}</div>` +
          `<div class="${styles.sen}"><div lang="ja">${d[4]}</div></div>` +
          `<div class="${styles.btn} ${styles.ag}">Again</div>` +
          `<div class="${styles.btn} ${styles.gd}">Good</div>` +
          `<div class="${styles.wave}">${'<i></i>'.repeat(14)}</div>`
      );

      let cv: SVGPathElement | null = null;
      let cvCircles: NodeListOf<SVGCircleElement> | null = null;
      if (i === 2) {
        c.insertAdjacentHTML(
          'beforeend',
          `<svg style="left:850px;top:86px" width="290" height="150" viewBox="0 0 290 150" fill="none">` +
            `<path data-mograph-cv="true" d="M8 24 C30 70 48 84 70 90 L70 28 C100 66 130 76 156 80 L156 32 C200 58 240 66 282 68" stroke="#38bdf8" stroke-width="5" stroke-linecap="round" pathLength="1" stroke-dasharray="1"/>` +
            `<circle cx="70" cy="28" r="8" fill="#e0f2fe" stroke="#38bdf8" stroke-width="3"/>` +
            `<circle cx="156" cy="32" r="8" fill="#e0f2fe" stroke="#38bdf8" stroke-width="3"/>` +
            `<text x="145" y="134" text-anchor="middle" fill="#bae6fd" font-size="24" font-weight="700" font-family="Inter, sans-serif">FSRS · jadwal review</text>` +
            `</svg>`
        );
        cv = c.querySelector<SVGPathElement>('[data-mograph-cv="true"]');
        cvCircles = cv?.parentNode
          ? (cv.parentNode as Element).querySelectorAll<SVGCircleElement>(
              'circle'
            )
          : null;
      }

      const word = c.querySelector<HTMLElement>(`.${styles.word}`)!;
      const sen = c.querySelector<HTMLElement>(`.${styles.sen}`)!;
      return {
        el: c,
        word,
        wordRt: word.querySelector<HTMLElement>('rt'),
        mean: c.querySelector<HTMLElement>(`.${styles.mean}`)!,
        sen,
        senDiv: sen.querySelector<HTMLElement>('div')!,
        ag: c.querySelector<HTMLElement>(`.${styles.ag}`)!,
        gd: c.querySelector<HTMLElement>(`.${styles.gd}`)!,
        waves: c.querySelectorAll<HTMLElement>(`.${styles.wave} i`),
        cv,
        cvCircles,
      };
    });

    const minis = D.map((d) =>
      el(
        `${styles.a} ${styles.mini}`,
        `<div class="${styles.miniL}">${d[0]}</div>` +
          `<div class="${styles.miniW}" lang="ja">${d[2]}</div>` +
          `<div class="${styles.miniM}">${d[3]}</div>`
      )
    );
    const rings = [0, 1, 2, 3].map(() => el(`${styles.a} ${styles.ring}`));
    const stars = Array.from({ length: 24 }, () =>
      el(`${styles.a} ${styles.st}`)
    );
    const logo = el(
      `${styles.a} ${styles.logo}`,
      `<img src="/anki.png" alt="Anki" /><div class="${styles.shine}"></div>`
    );
    const shineEl = logo.querySelector<HTMLElement>(`.${styles.shine}`)!;

    const brand = el(`${styles.a} ${styles.brand}`, 'Philia <b>Tracker</b>');
    const track = el(`${styles.a} ${styles.tr}`);
    track.style.width = '520px';
    const fill = el(`${styles.a} ${styles.tr}`);
    fill.style.cssText =
      'width:520px;background:linear-gradient(90deg,#0ea5e9,#38bdf8);transform-origin:0 50%;box-shadow:0 0 14px rgba(56,189,248,0.55)';
    const lvs = D.map((d) => el(`${styles.a} ${styles.lv}`, d[0]));

    const sync = el(
      `${styles.a} ${styles.center}`,
      `<span style="display:inline-flex;align-items:center;gap:18px;font-size:42px;font-weight:700;letter-spacing:-.02em">Tersinkron ke AnkiConnect <span data-mograph-ck="true" style="display:inline-flex;width:54px;height:54px;border-radius:50%;background:#38bdf8;color:#07111c;align-items:center;justify-content:center;font-size:34px">✓</span></span>`
    );
    const ckEl = sync.querySelector<HTMLElement>('[data-mograph-ck="true"]')!;

    const tag = el(
      `${styles.a} ${styles.center}`,
      '<span style="font-size:58px;font-weight:800;letter-spacing:-.04em">N5 sampai N1, <span style="color:#38bdf8">lengkap.</span></span>'
    );

    const seek = (t: number) => {
      const end = 1 - io(p(t, 14.45, 0.5));

      // Header
      const bi = sp(t, 0.1);
      const mv = io(p(t, 0.85, 0.6));
      const bw = brand.offsetWidth || 260;
      setTransformState(
        brand,
        lerp(800 - bw / 2, 56, mv),
        lerp(270, 44, mv) + (1 - bi) * 50,
        lerp(2, 1, mv),
        0,
        p(t, 0.1, 0.25) * end,
        ''
      );
      brand.style.transformOrigin = `${lerp(50, 0, mv)}% 50%`;

      const hi = out(p(t, 0.9, 0.8)) * end;
      setTransformState(track, 1024, 88, 1, 0, hi);
      let prog = 0;
      [1.25, 3.5, 5.55, 7.45, 11.1].forEach((a) => {
        prog += 0.2 * io(p(t, a, 0.55));
      });
      setTransformState(
        fill,
        1024,
        88,
        1,
        0,
        hi,
        `scaleX(${Math.max(prog, 0.001)})`
      );
      lvs.forEach((l, i) => {
        const on = prog > i * 0.2 + 0.1;
        l.style.color = on ? '#F3F6FA' : '#60758f';
        setTransformState(
          l,
          1024 + i * 104,
          44 + (1 - out(p(t, 0.9 + i * 0.06, 0.5))) * 20,
          1,
          0,
          hi
        );
      });

      // Cards
      cards.forEach((ref, i) => {
        const a = D[i][5];
        const b = D[i][6];
        const n1 = i === 4;
        const inK = sp(t, a, n1 ? 11 : 12, n1 ? 7 : 9);
        const ex = io(p(t, b - 0.12, 0.42));
        let x = 210 + (1 - inK) * (n1 ? 0 : 760) - ex * 900;
        let y = 132 - ex * 30;
        let s = 1 - ex * 0.3;
        let r = (1 - inK) * (n1 ? 0 : 5) - ex * 7;
        const ry = (1 - inK) * (n1 ? 0 : -50);
        let o = p(t, a, 0.14) * (1 - p(t, b, 0.3));

        if (n1) {
          s = lerp(0.15, 1, inK) * (1 + 0.025 * p(t, a, 2.2)) - ex * 0.25;
          y = lerp(230, 132, out(p(t, a, 0.5))) - ex * 40;
          x = 210;
        }
        if (i === 3) {
          x = 210 + (1 - inK) * 760;
          s = 1 - 0.8 * io(p(t, 8.75, 0.35));
          r = (1 - inK) * 5;
          y = 132;
          o = p(t, a, 0.14) * (1 - p(t, 8.85, 0.2));
        }

        const blur =
          t < a + 0.14
            ? (1 - p(t, a, 0.14)) * 10
            : Math.sin(Math.PI * ex) * 7;
        ref.el.style.filter = n1 ? '' : `blur(${blur.toFixed(1)}px)`;
        if (n1) {
          ref.el.style.borderColor = '#38bdf8';
          ref.el.style.boxShadow = `0 30px 70px #0009, 0 0 ${40 + 50 * out(p(t, a + 0.2, 0.8))}px rgba(56,189,248,0.48)`;
        }
        setTransformState(
          ref.el,
          x,
          y,
          s,
          r,
          o * end,
          `perspective(1600px) rotateY(${ry}deg)`
        );

        const u = t - a;
        const k = n1 ? 1 : i === 3 ? 0.6 : 1;
        const rise = (node: HTMLElement, d: number) => {
          const v = out(p(u, d * k, 0.55));
          node.style.opacity = String(v);
          node.style.transform = `translateY(${(1 - v) * 26}px)`;
        };

        rise(ref.word, 0.08);
        if (ref.wordRt) {
          ref.wordRt.style.opacity = String(out(p(u, 0.34 * k, 0.4)));
        }
        rise(ref.mean, 0.28);
        rise(ref.sen, 0.4);
        ref.senDiv.style.clipPath = `inset(0 ${(1 - p(u, 0.5 * k, 0.6 * k)) * 100}% 0 0)`;

        const tap = (b - a) * 0.68;
        const pr = Math.sin(Math.PI * p(u, tap, 0.28));
        rise(ref.ag, 0.5);
        rise(ref.gd, 0.55);
        ref.gd.style.transform += ` scale(${1 - 0.1 * pr})`;
        const lit = u > tap + 0.1;
        ref.gd.style.background = lit ? '#38bdf8' : 'rgba(56, 189, 248, 0.14)';
        ref.gd.style.color = lit ? '#07111c' : '#bae6fd';
        ref.gd.textContent = lit ? '✓ Good' : 'Good';

        ref.waves.forEach((w, j) => {
          const act =
            p(u, 0.35 * k, 0.2) * (1 - p(u, (b - a) * 0.62, 0.3));
          w.style.left = `${j * 16}px`;
          w.style.height = `${8 + act * 66 * Math.abs(Math.sin(u * 9 + j * 0.9) * Math.sin(u * 3.7 + j * 0.43 + 1))}px`;
        });

        if (ref.cv) {
          ref.cv.style.strokeDashoffset = String(1 - io(p(u, 0.45, 1)));
          ref.cvCircles?.forEach((circle, j) => {
            circle.style.opacity = String(p(u, 0.7 + j * 0.3, 0.15));
          });
        }
      });

      // Logo moment
      const drop = sp(t, 8.85, 14, 7);
      const leave = io(p(t, 11.05, 0.45));
      let pulse = 0;
      HITS.forEach((h) => {
        pulse += Math.sin(Math.PI * p(t, h, 0.24)) * 0.11;
      });
      const sq = Math.sin(Math.PI * p(t, 9.05, 0.3)) * 0.1;
      const lx = 630;
      const ly = t >= 13.3 ? 100 : lerp(-380, 100, drop);
      const ls = 1 + pulse;
      setTransformState(
        logo,
        lerp(lx, 1315, leave),
        lerp(ly, 390, leave),
        lerp(ls, 0.32, leave),
        Math.sin(t * 2.2) * 2 * (1 - leave),
        p(t, 8.85, 0.1) * (1 - p(t, 13.05, 0.25)),
        `scale(${1 + sq},${1 - sq})`
      );
      const sh = p(t, 10.45, 0.6) * 200 - 50;
      shineEl.style.background = `linear-gradient(115deg,transparent ${sh - 18}%,#ffffffcc ${sh}%,transparent ${sh + 18}%)`;

      minis.forEach((m, i) => {
        const fan = sp(t, 13.3 + i * 0.07, 11, 8);
        if (t >= 13.2) {
          const d = i - 2;
          setTransformState(
            m,
            lerp(685, 685 + d * 262, fan),
            lerp(200, 150 + Math.abs(d) * 16, fan) + Math.sin(t * 3 + i) * 3,
            lerp(0.5, 1, fan),
            d * 4.5 * fan,
            p(t, 13.25 + i * 0.05, 0.15) * end
          );
          return;
        }
        if (i === 4) {
          setTransformState(m, 0, 0, 1, 0, 0);
          return;
        }
        const suck = io(p(t, HITS[i] - 0.4, 0.42));
        const ap = out(p(t, 8.9 + i * 0.06, 0.4));
        const ang = -2.6 + i * 1.55 + (t - 9) * 1.5;
        const rad = 1 - suck;
        setTransformState(
          m,
          685 + Math.cos(ang) * 560 * rad,
          115 + Math.sin(ang) * 185 * rad,
          lerp(0.66 * ap, 0.08, suck),
          Math.cos(ang) * 9 * rad + suck * 40,
          t > 8.9 ? ap * (1 - p(suck, 0.85, 0.15)) : 0
        );
      });

      rings.forEach((g, i) => {
        const k = p(t, HITS[i] + 0.02, 0.6);
        setTransformState(
          g,
          650,
          120,
          0.8 + out(k) * 1.2,
          0,
          t > HITS[i] ? (1 - k) * 0.7 : 0
        );
      });

      stars.forEach((s, j) => {
        const w = j % 4;
        const k = p(t, HITS[w], 0.75);
        const a = j * 2.4 + w;
        const r = 140 + out(k) * (220 + (j % 3) * 70);
        setTransformState(
          s,
          783 + Math.cos(a) * r * 1.35,
          253 + Math.sin(a) * r * 0.75,
          1.1 - k * 0.8,
          k * 160,
          k > 0 && k < 1 ? 1 - k : 0
        );
      });

      const si = sp(t, 10.2);
      setTransformState(
        sync,
        0,
        500 + (1 - si) * 60,
        1,
        0,
        p(t, 10.2, 0.2) * (1 - p(t, 10.95, 0.2))
      );
      ckEl.style.transform = `scale(${sp(t, 10.45, 16, 7)})`;
      setTransformState(
        tag,
        0,
        525 + (1 - out(p(t, 13.65, 0.6))) * 40,
        1,
        0,
        p(t, 13.65, 0.3) * end
      );
    };

    seekRef.current = seek;
    seek(POSTER_TIME_S);

    return () => {
      seekRef.current = null;
      R.innerHTML = '';
    };
  }, []);

  // Playback loop driven strictly by visibility + playing + reduced-motion
  const effectiveReducedMotion = reducedMotionOverride ?? systemReducedMotion;
  useEffect(() => {
    const seek = seekRef.current;
    if (!seek) return;

    if (effectiveReducedMotion) {
      seek(POSTER_TIME_S);
      return;
    }

    if (!inView || !playing) return;

    let prevNow = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(Math.max((now - prevNow) / 1000, 0), 0.05);
      prevNow = now;
      elapsedSecRef.current = (elapsedSecRef.current + dt) % LOOP_DURATION_S;
      seek(elapsedSecRef.current);
      rafId = window.requestAnimationFrame(tick);
    };

    seek(elapsedSecRef.current);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [inView, playing, effectiveReducedMotion]);

  return (
    <div
      ref={viewportRef}
      role="img"
      aria-label="Animasi review kosakata JLPT N5 sampai N1 tersinkron ke AnkiConnect"
      className={`${styles.viewport} ${className}`}
    >
      <div ref={scalerRef} className={styles.scaler}>
        <div className={styles.stage}>
          <div className={`${styles.a} ${styles.bg}`} />
          <div
            ref={rootRef}
            className={styles.a}
            style={{ width: '1600px', height: '660px' }}
          />
        </div>
      </div>
    </div>
  );
}
