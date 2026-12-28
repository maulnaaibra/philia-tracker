import { useEffect, useRef, useState } from 'react';
import styles from './ReviewMotionGraphic.module.css';

const STAGE_WIDTH = 1600;
const LOOP_DURATION_S = 26.6;
const POSTER_TIME_S = 4.3;
const ACT_SPLIT_S = 10.4;
const SVG_NS = 'http://www.w3.org/2000/svg';

type JourneyTuple = readonly [
  level: string,
  word: string,
  reading: string,
  meaning: string,
  sentenceHtml: string,
  startSec: number,
];

const D: ReadonlyArray<JourneyTuple> = [
  [
    'N5',
    '覚える',
    'おぼ',
    'mengingat, menghafal',
    '<ruby>新<rt>あたら</rt></ruby>しい<ruby>言葉<rt>ことば</rt></ruby>をカードで<em><ruby>覚<rt>おぼ</rt></ruby>える</em>。',
    1.0,
  ],
  [
    'N4',
    'もうすぐ',
    '',
    'segera, sebentar lagi',
    '<ruby>今<rt>いま</rt></ruby><ruby style="margin-left:22px">11時半<rt>じゅういちじはん</rt></ruby>。<em>もうすぐ</em>ランチの<ruby>時間<rt>じかん</rt></ruby>です。',
    2.9,
  ],
  [
    'N3',
    '習慣',
    'しゅうかん',
    'kebiasaan',
    '<ruby>毎日<rt>まいにち</rt></ruby><ruby>少<rt>すこ</rt></ruby>しずつ<ruby>復習<rt>ふくしゅう</rt></ruby>する<em><ruby>習慣<rt>しゅうかん</rt></ruby></em>がある。',
    4.75,
  ],
  [
    'N2',
    '雰囲気',
    'ふんいき',
    'suasana',
    'この<ruby>店<rt>みせ</rt></ruby>の<ruby>落<rt>お</rt></ruby>ち<ruby>着<rt>つ</rt></ruby>いた<em><ruby>雰囲気<rt>ふんいき</rt></ruby></em>が<ruby>好<rt>す</rt></ruby>き。',
    6.55,
  ],
  [
    'N1',
    '把握',
    'はあく',
    'memahami secara menyeluruh',
    '<ruby>文脈<rt>ぶんみゃく</rt></ruby>を<ruby>正確<rt>せいかく</rt></ruby>に<em><ruby>把握<rt>はあく</rt></ruby></em>する。',
    8.3,
  ],
];

const FPOS: ReadonlyArray<readonly [number, number]> = [
  [190, 300],
  [495, 260],
  [800, 195],
  [1105, 135],
  [1410, 60],
];
const HIT_TIMES = [12.3, 12.52, 12.74, 12.96, 13.18] as const;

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

function setEl(
  e: HTMLElement | SVGElement,
  x: number,
  y: number,
  s = 1,
  o = 1,
  r = 0
) {
  e.style.opacity = String(o);
  e.style.visibility = o < 0.004 ? 'hidden' : 'visible';
  e.style.transform = `translate(${x}px,${y}px) rotate(${r}deg) scale(${s})`;
}

function createDiv(cls: string, html: string, parent: HTMLElement) {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = html;
  parent.appendChild(e);
  return e;
}

function createSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
  parent: Element
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) {
    e.setAttribute(k, String(attrs[k]));
  }
  parent.appendChild(e);
  return e;
}

interface MinedWordItem {
  w: number;
  r: string;
  k: string;
  m: string;
  c: number;
  b: number;
  f: number;
  h: number;
  up?: boolean;
  el: HTMLDivElement;
  addBtn: HTMLElement;
  x: number;
  y: number;
  ww: number;
  px: number;
  py: number;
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
  const stageRef = useRef<HTMLDivElement>(null);
  const seekRef = useRef<((t: number) => void) | null>(null);
  const measureRef = useRef<(() => void) | null>(null);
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

  // Responsive scale preserving native 1600×660 ratio
  useEffect(() => {
    const vp = viewportRef.current;
    const scaler = scalerRef.current;
    if (!vp || !scaler) return;

    let rafResize = 0;
    const applyScale = () => {
      const w = vp.getBoundingClientRect().width;
      if (w > 0) {
        scaler.style.transform = `scale(${(w / STAGE_WIDTH).toFixed(6)})`;
        measureRef.current?.();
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

  // Build two-act PAKE_INI animation strictly scoped to stageRef (StrictMode-safe, zero global IDs)
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;
    let disposed = false;
    stageEl.innerHTML = '';

    // ─── ACT 2 DOM (Kanji Journey N5 → N1 + AnkiConnect) ───
    const glowEl = createDiv(`${styles.a} ${styles.full} ${styles.glow}`, '', stageEl);
    const bigsContainer = createDiv('', '', stageEl);

    const worldSvg = createSvg('svg', { viewBox: '0 0 1600 660', fill: 'none' }, stageEl);
    worldSvg.setAttribute('class', `${styles.a} ${styles.full}`);
    const camGroup = createSvg('g', {}, worldSvg);
    const pwPath = createSvg(
      'path',
      { stroke: 'var(--accent)', 'stroke-width': 5, 'stroke-linecap': 'round' },
      camGroup
    );
    const nodesGroup = createSvg('g', {}, camGroup);
    const haloCircle = createSvg(
      'circle',
      { r: 26, fill: 'var(--accent)', opacity: '.25' },
      worldSvg
    );
    const headCircle = createSvg('circle', { r: 10, fill: 'var(--text-primary)' }, worldSvg);

    const stationsContainer = createDiv('', '', stageEl);

    const finSvg = createSvg('svg', { viewBox: '0 0 1600 660', fill: 'none' }, stageEl);
    finSvg.setAttribute('class', `${styles.a} ${styles.full}`);
    const pfPath = createSvg(
      'path',
      {
        d: 'M50 500 C110 490 130 480 190 480 C340 480 370 445 495 440 S690 385 800 375 S990 325 1105 315 S1300 245 1410 240 S1520 225 1560 215',
        stroke: 'var(--accent)',
        'stroke-width': 4,
        'stroke-linecap': 'round',
        pathLength: 1,
        'stroke-dasharray': 1,
      },
      finSvg
    );

    const ringSvg = createSvg('svg', { viewBox: '0 0 1600 660', fill: 'none' }, stageEl);
    ringSvg.setAttribute('class', `${styles.a} ${styles.full}`);
    const topContainer = createDiv('', '', stageEl);

    const nodeCoord = (i: number): readonly [number, number] => [
      800 + i * 1600,
      590 - i * 220,
    ];
    let pathD = 'M-800 590 L800 590';
    for (let i = 0; i < 4; i += 1) {
      const [x, y] = nodeCoord(i);
      const [X, Y] = nodeCoord(i + 1);
      pathD += ` C${x + 800} ${y + 12} ${x + 800} ${Y + 12} ${X} ${Y}`;
    }
    pwPath.setAttribute('d', `${pathD} l900 0`);

    const nodes = D.map((_, i) => {
      const [x, y] = nodeCoord(i);
      const strokeColor = i === 4 ? 'var(--accent-light)' : 'var(--accent)';
      return [
        createSvg(
          'circle',
          {
            cx: x,
            cy: y,
            r: 16,
            fill: 'var(--bg-page)',
            stroke: strokeColor,
            'stroke-width': 5,
          },
          nodesGroup
        ),
        createSvg(
          'circle',
          { cx: x, cy: y, r: 16, stroke: strokeColor, 'stroke-width': 3 },
          nodesGroup
        ),
      ] as const;
    });

    const [nx, ny] = nodeCoord(2);
    const fsrsText = createSvg(
      'text',
      {
        x: nx + 34,
        y: ny + 44,
        fill: 'var(--accent-strong)',
        'font-size': 26,
        'font-weight': 700,
        'font-family': 'Inter, sans-serif',
      },
      nodesGroup
    );
    fsrsText.textContent = 'FSRS · review tepat sebelum lupa';

    const bigs = D.map((x) =>
      createDiv(`${styles.a} ${styles.big}`, x[0], bigsContainer)
    );

    const stations = D.map((x, i) => {
      const el = createDiv(
        `${styles.a} ${styles.st}${i === 4 ? ` ${styles.n1}` : ''}`,
        `<div class="${styles.fu}" lang="ja">${x[2]}</div>` +
          `<div class="${styles.wd}" lang="ja">${[...x[1]].map((ch) => `<span>${ch}</span>`).join('')}</div>` +
          `<div class="${styles.mn}">${x[3]}</div>` +
          `<div class="${styles.se}" lang="ja">${x[4]}</div>`,
        stationsContainer
      );
      return {
        el,
        fu: el.querySelector<HTMLElement>(`.${styles.fu}`)!,
        wdSpans: el.querySelectorAll<HTMLElement>(`.${styles.wd} span`),
        mn: el.querySelector<HTMLElement>(`.${styles.mn}`)!,
        se: el.querySelector<HTMLElement>(`.${styles.se}`)!,
        seEm: el.querySelector<HTMLElement>(`.${styles.se} em`)!,
      };
    });

    const journeyRings = [0, 1, 2].map(() =>
      createSvg(
        'circle',
        { cx: 800, cy: 262, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 3 },
        ringSvg
      )
    );
    const journeySparks = Array.from({ length: 30 }, () =>
      createSvg('circle', { r: 4, fill: 'var(--accent-light)' }, ringSvg)
    );
    const fws = D.map((x) =>
      createDiv(
        `${styles.a} ${styles.fw}`,
        `<div class="${styles.fwL}">${x[0]}</div>` +
          `<div class="${styles.fwR}" lang="ja">${x[2] || '&nbsp;'}</div>` +
          `<div class="${styles.fwW}" lang="ja">${x[1]}</div>`,
        topContainer
      )
    );

    const logoEl = createDiv(
      `${styles.a} ${styles.logo}`,
      `<img src="/anki.png" alt="Anki" /><div class="${styles.shine}"></div>`,
      topContainer
    );
    const shineEl = logoEl.querySelector<HTMLElement>(`.${styles.shine}`)!;

    const headEl = createDiv(
      `${styles.a} ${styles.center}`,
      '<span style="font-size:56px;font-weight:800;letter-spacing:-.04em">Seluruh Kanji, <b>Tersinkronisasi.</b></span>',
      topContainer
    );
    const syncEl = createDiv(
      `${styles.a} ${styles.center}`,
      '<span style="font-size:46px;font-weight:700;letter-spacing:-.025em">Tersinkron ke <b>AnkiConnect</b> <span data-ck="true" style="display:inline-block;width:56px;height:56px;line-height:56px;border-radius:50%;background:var(--accent);color:var(--accent-contrast);font-size:34px;vertical-align:6px">✓</span></span>',
      topContainer
    );
    const ckEl = syncEl.querySelector<HTMLElement>('[data-ck="true"]')!;

    const journey = (t: number) => {
      const end = 1 - io(p(t, 14.5, 0.47));
      let c = 0;
      for (let i = 1; i < 5; i += 1) {
        c += io(p(t, D[i][5] - 0.35, 0.75));
      }
      const camx = c * 1600;
      const camy = -c * 220;
      const drawing = out(p(t, 0.15, 1));
      const gone = io(p(t, 10.6, 0.55));
      camGroup.setAttribute('transform', `translate(${-camx} ${-camy})`);
      worldSvg.style.opacity = String((1 - gone) * end);

      let lo = 0;
      let hi = pwPath.getTotalLength();
      const tx = camx + 800 * drawing;
      for (let k = 0; k < 22; k += 1) {
        const m = (lo + hi) / 2;
        if (pwPath.getPointAtLength(m).x < tx) lo = m;
        else hi = m;
      }
      const pt = pwPath.getPointAtLength(lo);
      pwPath.style.strokeDasharray = `${lo} 99999`;
      headCircle.setAttribute('cx', String(pt.x - camx));
      headCircle.setAttribute('cy', String(pt.y - camy));
      haloCircle.setAttribute('cx', String(pt.x - camx));
      haloCircle.setAttribute('cy', String(pt.y - camy));
      haloCircle.setAttribute('r', String(24 + Math.sin(t * 9) * 6));

      nodes.forEach(([a, b], i) => {
        const k = p(t, D[i][5], 0.7);
        a.style.opacity = String(t >= D[i][5] - 0.05 ? 1 : 0.35);
        b.setAttribute('r', String(16 + out(k) * 70));
        b.style.opacity = String(k > 0 ? 1 - k : 0);
      });
      fsrsText.style.opacity = String(out(p(t, 5.2, 0.5)));

      bigs.forEach((b, i) =>
        setEl(
          b,
          (i - c) * 800 - 30,
          (c - i) * 90,
          1,
          cl(1 - Math.abs(i - c) * 1.2) * p(t, 0.8, 0.5) * (1 - gone)
        )
      );

      stations.forEach((st, i) => {
        const a = D[i][5];
        const u = t - a;
        const dx = (i - c) * 1600;
        const dy = (c - i) * 220;
        const vis = Math.abs(i - c) < 1 && u > -0.35;
        setEl(st.el, dx, dy, 1 + 0.035 * p(u, 0, 2), vis ? 1 - gone : 0);

        const show = (node: HTMLElement, delay: number, dist = 34) => {
          const k = out(p(u, delay, 0.6));
          node.style.opacity = String(k);
          node.style.transform = `translateY(${(1 - k) * dist}px)`;
          node.style.filter = k > 0.99 ? 'none' : `blur(${((1 - k) * 8).toFixed(2)}px)`;
        };

        st.wdSpans.forEach((ch, j) => {
          const k = sp(u, j * 0.07, 15, 10);
          ch.style.transform = `translateY(${(1 - k) * 220}px)`;
          ch.style.opacity = String(u > j * 0.07 ? 1 : 0);
        });
        const fk = out(p(u, 0.3, 0.6));
        st.fu.style.opacity = String(fk);
        st.fu.style.letterSpacing = `${lerp(1, 0.3, fk)}em`;
        show(st.mn, 0.34);
        show(st.se, 0.5);
        st.seEm.style.setProperty('--u', `${out(p(u, 0.85, 0.6)) * 100}%`);
      });

      pfPath.style.strokeDashoffset = String(1 - io(p(t, 10.8, 0.9)));
      finSvg.style.opacity = String(p(t, 10.75, 0.2) * (1 - p(t, 11.95, 0.35)));
      setEl(
        headEl,
        0,
        540 + (1 - out(p(t, 11.15, 0.6))) * 40,
        1,
        p(t, 11.15, 0.25) * (1 - p(t, 11.95, 0.25))
      );

      fws.forEach((f, i) => {
        const k = sp(t, 10.75 + i * 0.09, 11, 8);
        const s = io(p(t, HIT_TIMES[i] - 0.45, 0.45));
        const [x, y] = FPOS[i];
        const X = lerp(x, 800, s);
        const Y =
          lerp(y + (1 - k) * 130, 185, s) -
          Math.sin(Math.PI * s) * (i % 2 ? -150 : 150);
        setEl(
          f,
          X,
          Y,
          lerp(1, 0.12, s),
          p(t, 10.75 + i * 0.09, 0.15) * (1 - p(s, 0.88, 0.12))
        );
      });

      const li = sp(t, 11.85, 12, 7);
      let pulse = 0;
      HIT_TIMES.forEach((h) => {
        pulse += Math.sin(Math.PI * p(t, h - 0.04, 0.22)) * 0.09;
      });
      const big = Math.sin(Math.PI * p(t, 13.25, 0.45)) * 0.12;
      setEl(
        logoEl,
        650,
        112 + (1 - li) * 120,
        lerp(0.2, 1, li) + pulse + big,
        p(t, 11.85, 0.15) * end,
        (1 - li) * -14
      );
      const sh = p(t, 13.3, 0.65) * 200 - 50;
      shineEl.style.background = `linear-gradient(115deg,transparent ${sh - 18}%,#ffffffd0 ${sh}%,transparent ${sh + 18}%)`;

      journeyRings.forEach((r, j) => {
        const k = p(t, 13.22 + j * 0.14, 0.9);
        r.setAttribute('r', String(150 + out(k) * (180 + j * 110)));
        r.style.opacity = String(k > 0 && k < 1 ? (1 - k) * 0.8 : 0);
      });
      journeySparks.forEach((s, j) => {
        const k = p(t, 13.22, 0.9);
        const a = j * 2.4;
        const r = 130 + out(k) * (220 + (j % 5) * 85);
        s.setAttribute('cx', String(800 + Math.cos(a) * r * 1.4));
        s.setAttribute('cy', String(262 + Math.sin(a) * r * 0.7));
        s.setAttribute('r', String(2 + (j % 3) * 2));
        s.style.opacity = String(k > 0 && k < 1 ? 1 - k : 0);
      });

      setEl(
        syncEl,
        0,
        492 + (1 - out(p(t, 13.35, 0.6))) * 50,
        1,
        p(t, 13.35, 0.2) * end
      );
      ckEl.style.transform = `scale(${sp(t, 13.6, 16, 7)})`;

      // Unified sky glow (no hue-rotate to orange at N1)
      glowEl.style.opacity = String(
        cl(0.7 + 0.3 * Math.sin(Math.PI * p(t, 8.3, 1.4)) + pulse * 3)
      );
      glowEl.style.filter = 'none';
    };

    // ─── ACT 1 DOM (Philia Reader + cursor + dictionary popups flying into Anki) ───
    const rbgEl = createDiv(`${styles.a} ${styles.rbg}`, '', stageEl);
    const readerEl = createDiv(`${styles.a} ${styles.full}`, '', stageEl);

    const panEl = createDiv(
      `${styles.a} ${styles.pan}`,
      `<div class="${styles.panH}"><span><b>Philia</b> Reader</span><span lang="ja">第三章　手紙</span></div>` +
        `<div class="${styles.ln}" lang="ja" style="top:122px">雨の音を聞きながら、彼は古い<span class="${styles.rw}">手紙</span>を開いた。</div>` +
        `<div class="${styles.ln}" lang="ja" style="top:222px">そこには、忘れられない<span class="${styles.rw}">約束</span>が書かれていた。</div>` +
        `<div class="${styles.ln}" lang="ja" style="top:322px">読み終えると、静かに窓の外を<span class="${styles.rw}">眺めた</span>。</div>`,
      readerEl
    );

    const fxSvg = createSvg(
      'svg',
      { width: 1600, height: 660, viewBox: '0 0 1600 660', fill: 'none' },
      readerEl
    );
    fxSvg.setAttribute('class', styles.a);

    const rlogoEl = createDiv(
      `${styles.a} ${styles.rlogo}`,
      `<img src="/anki.png" alt="Anki" /><div class="${styles.rshine}"></div>`,
      readerEl
    );
    const rshineEl = rlogoEl.querySelector<HTMLElement>(`.${styles.rshine}`)!;

    const countEl = createDiv(`${styles.a} ${styles.c}`, '', readerEl);
    countEl.style.fontSize = '36px';
    countEl.style.fontWeight = '700';

    const popsContainer = createDiv('', '', readerEl);
    const tapEl = createDiv(`${styles.a} ${styles.tap}`, '', readerEl);

    const curSvg = createSvg('svg', { viewBox: '0 0 24 24' }, readerEl);
    curSvg.setAttribute('class', `${styles.a} ${styles.cur}`);
    createSvg(
      'path',
      {
        d: 'M4 2 L4 20 L9 15.5 L12.5 22 L16 20.3 L12.6 14 L19 13.5 Z',
        fill: '#fff',
        stroke: 'var(--bg-page)',
        'stroke-width': 1.5,
      },
      curSvg
    );

    const rendEl = createDiv(
      `${styles.a} ${styles.end}`,
      'Masuk ke <b>Anki</b> <span data-rck="true" style="display:inline-block;width:56px;height:56px;line-height:56px;border-radius:50%;background:var(--accent);color:var(--accent-contrast);font-size:34px;vertical-align:6px">✓</span>',
      readerEl
    );
    const rckEl = rendEl.querySelector<HTMLElement>('[data-rck="true"]')!;

    const rbrandEl = createDiv(
      `${styles.a} ${styles.rbrand}`,
      'Philia <b>Tracker</b>',
      stageEl
    );

    const lines = panEl.querySelectorAll<HTMLElement>(`.${styles.ln}`);
    const words = panEl.querySelectorAll<HTMLElement>(`.${styles.rw}`);

    const rawMined: ReadonlyArray<{
      w: number;
      r: string;
      k: string;
      m: string;
      c: number;
      b: number;
      up?: boolean;
    }> = [
      { w: 1, r: 'やくそく', k: '約束', m: 'janji', c: 3.45, b: 4.95 },
      { w: 0, r: 'てがみ', k: '手紙', m: 'surat', c: 6.55, b: 7.35 },
      { w: 2, r: 'ながめる', k: '眺める', m: 'memandang', c: 8.45, b: 9.2, up: true },
    ];

    const mined: MinedWordItem[] = rawMined.map((cfg) => {
      const f = cfg.b + 0.3;
      const h = f + 0.65;
      const d = createDiv(
        `${styles.a} ${styles.pop}`,
        `<div lang="ja" style="top:14px;font-size:22px;color:var(--accent-strong);font-weight:700">${cfg.r}</div>` +
          `<div lang="ja" style="top:34px;font-size:54px;font-weight:900;line-height:84px">${cfg.k}</div>` +
          `<div style="top:114px;font-size:28px;color:var(--text-secondary)">${cfg.m}</div>` +
          `<div class="${styles.add}"></div>`,
        popsContainer
      );
      return {
        ...cfg,
        f,
        h,
        el: d,
        addBtn: d.querySelector<HTMLElement>(`.${styles.add}`)!,
        x: 680,
        y: 122 + cfg.w * 100,
        ww: 90,
        px: 620,
        py: cfg.up ? 100 : 290,
      };
    });

    const readerRings = [0, 1, 2].map(() =>
      createSvg('circle', { stroke: 'var(--accent)', 'stroke-width': 3 }, fxSvg)
    );
    const readerSparks = Array.from({ length: 30 }, () =>
      createSvg('circle', { fill: 'var(--accent-light)' }, fxSvg)
    );

    let bw = 260;
    let measured = false;

    const measureReaderWords = () => {
      if (disposed) return;
      const prevPanTransform = panEl.style.transform;
      const prevBrandTransform = rbrandEl.style.transform;
      panEl.style.transform = 'none';
      rbrandEl.style.transform = 'none';

      const stageRect = stageEl.getBoundingClientRect();
      const sc = stageRect.width > 0 ? stageRect.width / STAGE_WIDTH : 1;
      bw = rbrandEl.offsetWidth || 260;

      mined.forEach((o) => {
        const wEl = words[o.w];
        if (!wEl) return;
        const r = wEl.getBoundingClientRect();
        const left = (r.left - stageRect.left) / sc;
        const top = (r.top - stageRect.top) / sc;
        const width = r.width / sc;
        o.x = left;
        o.y = top;
        o.ww = width;
        o.px = Math.min(left - 60, 640);
        o.py = o.up ? top - 242 : top + 72;
      });

      panEl.style.transform = prevPanTransform;
      rbrandEl.style.transform = prevBrandTransform;
      measured = stageRect.width > 0;
    };

    const seek = (t: number) => {
      if (!measured) measureReaderWords();

      const end = 1 - io(p(t, 26.05, 0.5));
      const bi = sp(t, 0.1, 12, 8);
      const mv = io(p(t, 1.15, 0.7));
      const s = lerp(2.4 * lerp(0.85, 1, bi), 1, mv);
      setEl(
        rbrandEl,
        lerp(800 - (bw * s) / 2, 56, mv),
        lerp(330 - 31 * s + (1 - bi) * 60, 36, mv),
        s,
        p(t, 0.1, 0.3) * end
      );

      const inK = out(p(t, 1.5, 0.8));
      setEl(panEl, 0, (1 - inK) * 70, 1, p(t, 1.5, 0.3));
      lines.forEach((l, i) => {
        l.style.clipPath = `inset(-10px ${(1 - io(p(t, 1.85 + i * 0.22, 0.6))) * 100}% -10px 0)`;
      });

      let cx = 1000;
      let cy = 700;
      let press = 0;
      let tapK = 0;
      let tx = 0;
      let ty = 0;
      mined.forEach((o) => {
        const wx = o.x + o.ww * 0.6;
        const wy = o.y + 40;
        const bx = o.px + 285;
        const by = o.py + 190;
        const a = io(p(t, o.c - 0.75, 0.65));
        cx = lerp(cx, wx, a);
        cy = lerp(cy, wy, a);
        const g = io(p(t, o.b - 0.55, 0.45));
        cx = lerp(cx, bx, g);
        cy = lerp(cy, by, g);
        for (const hitT of [o.c, o.b]) {
          press += Math.sin(Math.PI * p(t, hitT - 0.08, 0.24));
          const k = p(t, hitT, 0.45);
          if (k > 0 && k < 1) {
            tapK = k;
            tx = cx;
            ty = cy;
          }
        }
      });
      const away = io(p(t, 9.7, 0.7));
      cx = lerp(cx, 1150, away);
      cy = lerp(cy, 720, away);
      setEl(curSvg, cx, cy, 1 - 0.2 * press, p(t, 2.6, 0.2) * (1 - p(t, 10.1, 0.3)));
      setEl(tapEl, tx - 28, ty - 28, 0.4 + out(tapK) * 1.4, tapK ? 1 - tapK : 0);

      mined.forEach((o) => {
        const wEl = words[o.w];
        if (wEl) {
          wEl.style.background = `rgba(var(--accent-rgb), ${0.35 * p(t, o.c, 0.15)})`;
        }
        const k = sp(t, o.c + 0.05, 14, 9);
        const f = io(p(t, o.f, 0.7));
        setEl(
          o.el,
          lerp(o.px, 1115, f),
          lerp(o.py, 213, f) - Math.sin(Math.PI * f) * 150,
          lerp(0.7, 1, k) * lerp(1, 0.12, f),
          p(t, o.c + 0.05, 0.12) * (1 - p(f, 0.85, 0.15)),
          f * 14
        );
        const done = t > o.b + 0.08;
        o.addBtn.textContent = done ? '✓ Ditambahkan' : '+ Tambah ke Anki';
        o.addBtn.style.background = done ? 'var(--accent-light)' : 'var(--accent)';
        o.addBtn.style.color = 'var(--accent-contrast)';
        o.addBtn.style.transform = `scale(${1 - 0.07 * Math.sin(Math.PI * p(t, o.b - 0.08, 0.24))})`;
      });

      const li = sp(t, 4.9, 12, 7);
      let pulse = 0;
      let n = 0;
      mined.forEach((o) => {
        pulse += Math.sin(Math.PI * p(t, o.h - 0.05, 0.35)) * 0.16;
        if (t >= o.h) n += 1;
      });
      const big = Math.sin(Math.PI * p(t, 11.2, 0.45)) * 0.12;
      setEl(
        rlogoEl,
        1215,
        190 + (1 - li) * 90,
        lerp(0.3, 1, li) + pulse + big,
        p(t, 4.9, 0.15) * end,
        (1 - li) * -14
      );
      const sh = p(t, 11.3, 0.7) * 200 - 50;
      rshineEl.style.background = `linear-gradient(115deg,transparent ${sh - 18}%,#ffffffd0 ${sh}%,transparent ${sh + 18}%)`;
      countEl.innerHTML = `<b>+${n}</b> kartu`;
      setEl(
        countEl,
        1160,
        460,
        1 + pulse * 0.6,
        p(t, mined[0].h, 0.2) * (1 - p(t, 10.4, 0.3))
      );

      readerRings.forEach((r, j) => {
        const k = p(t, 11.2 + j * 0.15, 0.9);
        r.setAttribute('cx', '800');
        r.setAttribute('cy', '240');
        r.setAttribute('r', String(160 + out(k) * (180 + j * 110)));
        r.style.opacity = String(k > 0 && k < 1 ? (1 - k) * 0.8 : 0);
      });
      readerSparks.forEach((q, j) => {
        const k = p(t, 11.2, 0.9);
        const a = j * 2.4;
        const r = 140 + out(k) * (220 + (j % 5) * 80);
        q.setAttribute('cx', String(800 + Math.cos(a) * r * 1.4));
        q.setAttribute('cy', String(240 + Math.sin(a) * r * 0.7));
        q.setAttribute('r', String(2 + (j % 3) * 2));
        q.style.opacity = String(k > 0 && k < 1 ? 1 - k : 0);
      });

      setEl(
        rendEl,
        0,
        475 + (1 - out(p(t, 11.3, 0.6))) * 50,
        1,
        p(t, 11.3, 0.25) * end
      );
      rckEl.style.transform = `scale(${sp(t, 11.55, 16, 7)})`;

      const gone = io(p(t, ACT_SPLIT_S, 0.55));
      readerEl.style.opacity = String(1 - gone);
      readerEl.style.visibility = gone < 1 ? 'visible' : 'hidden';
      readerEl.style.transform = `translateX(${-gone * 260}px)`;
      rbgEl.style.opacity = String(1 - gone);
      rbgEl.style.visibility = gone < 1 ? 'visible' : 'hidden';

      const u = Math.max(0, t - ACT_SPLIT_S);
      const jt = u < 11.75 ? u : Math.max(11.75, u - 1.2);
      journey(jt);
    };

    measureRef.current = measureReaderWords;
    seekRef.current = seek;
    measureReaderWords();
    seek(POSTER_TIME_S);

    document.fonts?.ready.then(() => {
      if (disposed) return;
      measureReaderWords();
      seek(elapsedSecRef.current || POSTER_TIME_S);
    });

    return () => {
      disposed = true;
      measureRef.current = null;
      seekRef.current = null;
      stageEl.innerHTML = '';
    };
  }, []);

  // Playback loop paused outside viewport and frozen at poster frame for reduced motion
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
      aria-label="Animasi Philia Reader interaktif, popup kamus ke Anki, dan perjalanan kanji N5 sampai N1"
      className={`${styles.viewport} ${className}`}
    >
      <div ref={scalerRef} className={styles.scaler}>
        <div ref={stageRef} className={styles.stage} />
      </div>
    </div>
  );
}
