import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import * as THREE from 'three';
import { readLandingTheme, subscribeLandingTheme } from '../../lib/landingTheme';

export interface ShowcaseCatalogItem {
  id: string;
  section: string;
  category: string;
  difficultyTier: string;
  title: string;
  romajiTitle?: string;
  description: string;
  coverImage?: string;
  isNsfw?: boolean;
}

interface ImmersionShowcase3DProps {
  catalog: ShowcaseCatalogItem[];
  catalogTotal: number;
  isCloudLoggedIn: boolean;
  onOpenCatalog: () => void;
}

interface CardDatum {
  id: string;
  section: string;
  title: string;
  romajiTitle?: string;
  difficultyTier?: string;
  description: string;
  hue: number;
  coverImage?: string;
}

interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  sc: number;
  op: number;
}

interface TextureSlot {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  token: number;
}

const SLOTS = 8;
const CARD_COUNT = 32;
const RING_COUNT = 14;
const FOV = 40;
const DUST_COUNT_MOBILE = 220;
const DUST_COUNT_DESKTOP = 440;
const DUST_Z_MIN = -1950;
const DUST_Z_MAX = 520;
const CARD_W = 540;
const CARD_H = 768;

const PREFERRED_SECTIONS = ['Anime', 'Manga', 'Novels', 'Movies', 'Visual Novels', 'Drama & TV', 'Podcasts'];

function normalizeCoverUrl(rawUrl?: string): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (/^\/?covers\//i.test(clean)) {
    const base = import.meta.env.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    return `${normalizedBase}${clean.replace(/^\/+/, '')}`;
  }
  return '';
}

function isSameOriginCover(url: string): boolean {
  return url.startsWith('/');
}

type HeadingSegment = {
  text?: string;
  em?: boolean;
  br?: boolean;
  noSpaceAfter?: boolean;
};

function renderSplitLines(segments: HeadingSegment[]): React.ReactNode {
  let charIdx = 0;
  const nodes: React.ReactNode[] = [];
  segments.forEach((seg, sIdx) => {
    if (seg.br) {
      nodes.push(<br key={`br-${sIdx}`} />);
      return;
    }
    const text = seg.text ?? '';
    const words = text.split(' ').filter(Boolean);
    words.forEach((word, wIdx) => {
      const letters = Array.from(word).map((ch, lIdx) => {
        const idx = charIdx++;
        return (
          <span
            key={`c-${sIdx}-${wIdx}-${lIdx}`}
            className="im-ch"
            style={{ '--i': idx } as React.CSSProperties}
          >
            {ch}
          </span>
        );
      });
      nodes.push(
        seg.em ? (
          <em key={`w-${sIdx}-${wIdx}`} className="im-w">
            {letters}
          </em>
        ) : (
          <span key={`w-${sIdx}-${wIdx}`} className="im-w">
            {letters}
          </span>
        )
      );
      if (wIdx < words.length - 1) {
        nodes.push(' ');
      }
    });
    const next = segments[sIdx + 1];
    if (next && !next.br && !seg.noSpaceAfter) {
      nodes.push(' ');
    }
  });
  return <span aria-hidden="true">{nodes}</span>;
}

function toProxiedCoverUrl(rawUrl?: string): string {
  const clean = (rawUrl || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return '';
  return `https://wsrv.nl/?url=${encodeURIComponent(clean)}&w=540&h=768&fit=cover&output=webp&q=90`;
}

function upgradeAnilistLargeUrl(url: string): string {
  return url.replace('/cover/medium/', '/cover/large/');
}

// 16 real SFW catalog items with verified s4.anilist.co covers across Anime, Manga, Movies, Novels
const FALLBACK_CARDS: CardDatum[] = [
  {
    id: 'bm-110277',
    section: 'Anime',
    title: '進撃の巨人 The Final Season',
    romajiTitle: 'Attack on Titan Final Season',
    difficultyTier: 'Hard',
    description: 'Empat tahun setelah Scout Regiment mencapai pantai, nasib dunia dan Paradis berada di titik puncak.',
    hue: 205,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx110277-sKUNXAsWMNFw.jpg',
  },
  {
    id: 'anilist-34632',
    section: 'Manga',
    title: 'Goodnight Punpun',
    difficultyTier: 'Hard',
    description: 'Kisah pendewasaan Punpun Punyama yang jujur, melankolis, dan penuh renungan hidup.',
    hue: 210,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx34632-5xMDkx3pXsEh.png',
  },
  {
    id: 'anilist-20954',
    section: 'Movies',
    title: 'A Silent Voice',
    difficultyTier: 'Hard',
    description: 'Shouya berusaha menebus kesalahan masa lalunya kepada Shouko, teman tuli yang dulu ia rundung.',
    hue: 198,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20954-sYRfE5jQRtSB.jpg',
  },
  {
    id: 'anilist-85134',
    section: 'Novels',
    title: 'The Empty Box and Zeroth Maria',
    difficultyTier: 'Hard',
    description: 'Kehidupan biasa Kazuki Hoshino berubah sejak kedatangan murid pindahan misterius Maria Otonashi.',
    hue: 200,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx85134-a6TDxeB6jQES.png',
  },
  {
    id: 'bm-20755',
    section: 'Anime',
    title: '暗殺教室 (Assassination Classroom)',
    romajiTitle: 'Assassination Classroom',
    difficultyTier: 'Medium',
    description: 'Kelas 3-E diberi misi membunuh wali kelas monster mereka sebelum hari kelulusan.',
    hue: 196,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20755-dWrhs569YGUO.jpg',
  },
  {
    id: 'anilist-30656',
    section: 'Manga',
    title: 'Vagabond',
    difficultyTier: 'Hard',
    description: 'Perjalanan panjang Miyamoto Musashi mencari makna kekuatan dan jalan pedang sejati.',
    hue: 208,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx30656-9mW113O7rDnA.png',
  },
  {
    id: 'anilist-21519',
    section: 'Movies',
    title: 'Your Name.',
    difficultyTier: 'Hard',
    description: 'Mitsuha dan Taki saling bertukar tubuh melintasi jarak kota dan waktu.',
    hue: 202,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21519-SUo3ZQuCbYhJ.png',
  },
  {
    id: 'anilist-98610',
    section: 'Novels',
    title: '86―EIGHTY-SIX',
    difficultyTier: 'Hard',
    description: 'Di balik klaim perang tanpa korban jiwa, Skuadron Spearhead bertarung di garis depan.',
    hue: 212,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx98610-TIf7R1gkU0vc.jpg',
  },
  {
    id: 'bm-21355',
    section: 'Anime',
    title: 'Re:ゼロから始める異世界生活',
    romajiTitle: 'Re:ZERO -Starting Life in Another World-',
    difficultyTier: 'Medium',
    description: 'Subaru Natsuki terlempar ke dunia lain dengan kekuatan kembali dari kematian.',
    hue: 204,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21355-wRVUrGxpvIQQ.jpg',
  },
  {
    id: 'anilist-119257',
    section: 'Manga',
    title: 'Omniscient Reader',
    difficultyTier: 'Hard',
    description: 'Novel web favorit Dok-Ja mendadak menjadi kenyataan dan hanya ia yang tahu akhirnya.',
    hue: 200,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx119257-Pi21aq3ey9GG.jpg',
  },
  {
    id: 'anilist-112151',
    section: 'Movies',
    title: 'Demon Slayer: Mugen Train',
    difficultyTier: 'Medium',
    description: 'Tanjiro bersama Pilar Api Rengoku menyelidiki hilangnya penumpang di Kereta Mugen.',
    hue: 199,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx112151-1qlQwPB1RrJe.png',
  },
  {
    id: 'anilist-70171',
    section: 'Novels',
    title: 'My Youth Romantic Comedy Is Wrong',
    difficultyTier: 'Hard',
    description: 'Hikigaya Hachiman yang sinis dipaksa bergabung ke Klub Relawan bersama Yukino.',
    hue: 206,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx70171-SjwD5wlgUpJV.jpg',
  },
  {
    id: 'bm-104578',
    section: 'Anime',
    title: '進撃の巨人 Season 3 Part 2',
    romajiTitle: 'Attack on Titan Season 3 Part 2',
    difficultyTier: 'Hard',
    description: 'Pertempuran merebut kembali Wall Maria demi mengungkap kebenaran di balik dinding.',
    hue: 205,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx104578-k61nx3LPjvgd.jpg',
  },
  {
    id: 'anilist-132029',
    section: 'Manga',
    title: 'Dandadan',
    difficultyTier: 'Medium',
    description: 'Momo dan Okarun membuktikan keberadaan hantu dan alien dalam petualangan super kocak.',
    hue: 197,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx132029-prGF4gePdSKv.jpg',
  },
  {
    id: 'bm-100166',
    section: 'Anime',
    title: '僕のヒーローアカデミア 3',
    romajiTitle: 'My Hero Academia Season 3',
    difficultyTier: 'Medium',
    description: 'Kamp pelatihan musim panas Kelas 1-A berubah menjadi pertarungan bertahan hidup.',
    hue: 201,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx100166-jUCZYbzn2XLw.jpg',
  },
  {
    id: 'bm-20464',
    section: 'Anime',
    title: 'ハイキュー!! (HAIKYU!!)',
    romajiTitle: 'HAIKYU!!',
    difficultyTier: 'Medium',
    description: 'Shouyou Hinata mengejar impiannya di lapangan voli bersama rivalnya Tobio Kageyama.',
    hue: 203,
    coverImage: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20464-ooZUyBe4ptp9.png',
  },
];

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const rnd = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

function hashHue(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % 360;
}

/**
 * Single merged two-sided card geometry with two FrontSide faces offset along Z.
 * The back face is rotated 180deg around Y so text/artwork reads naturally left-to-right
 * without relying on gl_FrontFacing or DoubleSide z-fighting.
 */
function createDoubleSidedCardGeometry(
  width: number,
  height: number,
  widthSegs: number,
  heightSegs: number
): THREE.BufferGeometry {
  const front = new THREE.PlaneGeometry(width, height, widthSegs, heightSegs);
  front.translate(0, 0, 0.001);

  const back = new THREE.PlaneGeometry(width, height, widthSegs, heightSegs);
  back.rotateY(Math.PI);
  back.translate(0, 0, -0.001);

  const fPos = front.getAttribute('position') as THREE.BufferAttribute;
  const bPos = back.getAttribute('position') as THREE.BufferAttribute;
  const fNorm = front.getAttribute('normal') as THREE.BufferAttribute;
  const bNorm = back.getAttribute('normal') as THREE.BufferAttribute;
  const fUv = front.getAttribute('uv') as THREE.BufferAttribute;
  const bUv = back.getAttribute('uv') as THREE.BufferAttribute;
  const fIdx = front.getIndex()!;
  const bIdx = back.getIndex()!;

  const pos = new Float32Array((fPos.count + bPos.count) * 3);
  pos.set(fPos.array as Float32Array, 0);
  pos.set(bPos.array as Float32Array, fPos.array.length);

  const norm = new Float32Array((fNorm.count + bNorm.count) * 3);
  norm.set(fNorm.array as Float32Array, 0);
  norm.set(bNorm.array as Float32Array, fNorm.array.length);

  const uv = new Float32Array((fUv.count + bUv.count) * 2);
  uv.set(fUv.array as Float32Array, 0);
  uv.set(bUv.array as Float32Array, fUv.array.length);

  const idx = new Uint16Array(fIdx.count + bIdx.count);
  idx.set(fIdx.array as Uint16Array, 0);
  const offset = fPos.count;
  for (let i = 0; i < bIdx.count; i += 1) {
    idx[fIdx.count + i] = bIdx.getX(i) + offset;
  }

  front.dispose();
  back.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  merged.setIndex(new THREE.BufferAttribute(idx, 1));
  return merged;
}

const POOL_TARGET = 72;
const LOAD_TIMEOUT_MS = 8000;
const MAX_SLOT_RETRIES = 4;

interface ShowcasePool {
  active: CardDatum[];
  reserve: CardDatum[];
}

function selectShowcasePool(catalog: ShowcaseCatalogItem[]): ShowcasePool {
  // Strictly pick SFW items with valid unique cover URLs (prefer same-origin /covers/* for 100% CORS-free reliability on mobile & desktop)
  const withCover = catalog
    .filter((item) => !item.isNsfw && item.title?.trim())
    .map((item) => ({ item, normUrl: normalizeCoverUrl(item.coverImage) }))
    .filter((entry) => Boolean(entry.normUrl));

  if (withCover.length === 0) {
    // Pad fallback to 32 items until catalog JSON chunk finishes loading
    const active: CardDatum[] = Array.from({ length: CARD_COUNT }, (_, i) => ({
      ...FALLBACK_CARDS[i % FALLBACK_CARDS.length],
      id: i < FALLBACK_CARDS.length ? FALLBACK_CARDS[i].id : `fb-dup-${i}`,
    }));
    return { active, reserve: [] };
  }

  const bySection = new Map<string, Array<{ item: ShowcaseCatalogItem; normUrl: string }>>();
  for (const entry of withCover) {
    const key = entry.item.section || 'Anime';
    const list = bySection.get(key) ?? [];
    list.push(entry);
    bySection.set(key, list);
  }

  // Sort same-origin local covers first within each section to eliminate CORS failures on iOS Safari & mobile
  bySection.forEach((list) => {
    list.sort((a, b) => {
      const aLocal = isSameOriginCover(a.normUrl) ? 0 : 1;
      const bLocal = isSameOriginCover(b.normUrl) ? 0 : 1;
      if (aLocal !== bLocal) return aLocal - bLocal;
      return a.item.id.localeCompare(b.item.id);
    });
  });

  const picked: Array<{ item: ShowcaseCatalogItem; normUrl: string }> = [];
  const usedIds = new Set<string>();
  const usedUrls = new Set<string>();
  const sectionOrder = [
    ...PREFERRED_SECTIONS,
    ...[...bySection.keys()].filter((k) => !PREFERRED_SECTIONS.includes(k)),
  ];

  // Round-robin across diverse sections with zero duplicate covers
  let round = 0;
  while (picked.length < POOL_TARGET && round < 80) {
    let addedInRound = false;
    for (const sec of sectionOrder) {
      if (picked.length >= POOL_TARGET) break;
      const list = bySection.get(sec);
      if (!list || round >= list.length) continue;
      const candidate = list[round];
      if (!candidate || usedIds.has(candidate.item.id) || usedUrls.has(candidate.normUrl)) continue;
      usedIds.add(candidate.item.id);
      usedUrls.add(candidate.normUrl);
      picked.push(candidate);
      addedInRound = true;
    }
    if (!addedInRound) break;
    round += 1;
  }

  const mapped: CardDatum[] = picked.map(({ item, normUrl }) => ({
    id: item.id,
    section: item.section || item.category || 'Immersion',
    title: item.title,
    romajiTitle: item.romajiTitle,
    difficultyTier: item.difficultyTier,
    description:
      item.description || 'Jelajahi judul ini di katalog lengkap Philia Tracker.',
    hue: hashHue(`${item.id}:${item.title}`),
    coverImage: normUrl,
  }));

  // Ensure active always has CARD_COUNT entries
  while (mapped.length < CARD_COUNT) {
    const fb = FALLBACK_CARDS[mapped.length % FALLBACK_CARDS.length];
    mapped.push({ ...fb, id: `fb-pad-${mapped.length}` });
  }

  return {
    active: mapped.slice(0, CARD_COUNT),
    reserve: mapped.slice(CARD_COUNT),
  };
}

function paintPlaceholderCover(ctx: CanvasRenderingContext2D): void {
  const lt = readLandingTheme();
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.fillStyle = lt.bgSurface;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.strokeStyle = `rgba(${lt.accentRgb}, 0.22)`;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, CARD_W - 2, CARD_H - 2);
  ctx.restore();
}

function paintImageToCanvas(slot: TextureSlot, img: HTMLImageElement): boolean {
  try {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (!iw || !ih) return false;
    const targetRatio = CARD_W / CARD_H;
    const imgRatio = iw / ih;
    let sx = 0;
    let sy = 0;
    let sw = iw;
    let sh = ih;
    if (imgRatio > targetRatio) {
      sw = ih * targetRatio;
      sx = (iw - sw) / 2;
    } else {
      sh = iw / targetRatio;
      sy = (ih - sh) / 2;
    }
    slot.ctx.save();
    slot.ctx.shadowBlur = 0;
    slot.ctx.globalAlpha = 1;
    slot.ctx.imageSmoothingEnabled = true;
    slot.ctx.imageSmoothingQuality = 'high';
    slot.ctx.drawImage(img, sx, sy, sw, sh, 0, 0, CARD_W, CARD_H);
    // Subtle dark scrim at bottom edge to match dark theme
    const scrim = slot.ctx.createLinearGradient(0, CARD_H - 120, 0, CARD_H);
    scrim.addColorStop(0, 'rgba(8, 17, 27, 0)');
    scrim.addColorStop(1, 'rgba(8, 17, 27, 0.55)');
    slot.ctx.fillStyle = scrim;
    slot.ctx.fillRect(0, CARD_H - 120, CARD_W, 120);
    slot.ctx.restore();
    slot.texture.needsUpdate = true;
    return true;
  } catch {
    return false;
  }
}

function isAnilistHost(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase().endsWith('anilist.co');
  } catch {
    return false;
  }
}

function loadVerifiedCardTexture(
  slot: TextureSlot,
  initialCard: CardDatum,
  takeReserve: () => CardDatum | null,
  onSwap: (nextCard: CardDatum) => void,
  onDone?: (loaded: boolean, url: string) => void,
  retriesLeft = MAX_SLOT_RETRIES
): void {
  const token = ++slot.token;
  paintPlaceholderCover(slot.ctx);
  slot.texture.needsUpdate = true;

  const attemptCard = (card: CardDatum, remaining: number) => {
    const rawUrl = (card.coverImage || '').trim();
    const failOrReplace = () => {
      if (slot.token !== token) return;
      if (remaining > 0) {
        const replacement = takeReserve();
        if (replacement) {
          onSwap(replacement);
          attemptCard(replacement, remaining - 1);
          return;
        }
      }
      console.warn('[ImmersionShowcase3D] Cover unavailable after retries:', card.title, rawUrl);
      onDone?.(false, rawUrl);
    };

    if (!rawUrl || (!isSameOriginCover(rawUrl) && !/^https?:\/\//i.test(rawUrl))) {
      failOrReplace();
      return;
    }

    const loadImage = (url: string, useCors: boolean, onFail: () => void) => {
      let settled = false;
      const img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
      img.decoding = 'async';

      const timer = window.setTimeout(() => {
        if (settled || slot.token !== token) return;
        settled = true;
        img.src = '';
        onFail();
      }, LOAD_TIMEOUT_MS);

      img.onload = () => {
        if (settled || slot.token !== token) return;
        settled = true;
        window.clearTimeout(timer);
        if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
          onFail();
          return;
        }
        const ok = paintImageToCanvas(slot, img);
        if (ok) {
          onDone?.(true, url);
        } else {
          onFail();
        }
      };

      img.onerror = () => {
        if (settled || slot.token !== token) return;
        settled = true;
        window.clearTimeout(timer);
        onFail();
      };

      img.src = url;
    };

    if (isSameOriginCover(rawUrl)) {
      loadImage(rawUrl, false, failOrReplace);
      return;
    }

    // s4.anilist.co natively supports Access-Control-Allow-Origin directly (wsrv.nl blocks it).
    // Upgrade /cover/medium/ -> /cover/large/ for crisp textures on desktop & retina displays.
    if (isAnilistHost(rawUrl)) {
      const largeUrl = upgradeAnilistLargeUrl(rawUrl);
      if (largeUrl !== rawUrl) {
        loadImage(largeUrl, true, () => loadImage(rawUrl, true, failOrReplace));
      } else {
        loadImage(rawUrl, true, failOrReplace);
      }
    } else {
      const proxiedUrl = toProxiedCoverUrl(rawUrl);
      if (proxiedUrl) {
        loadImage(proxiedUrl, true, () => loadImage(rawUrl, true, failOrReplace));
      } else {
        loadImage(rawUrl, true, failOrReplace);
      }
    }
  };

  attemptCard(initialCard, retriesLeft);
}

const makePose = (
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
  sc: number,
  op: number
): Pose => ({ x, y, z, rx, ry, rz, sc, op });

export const ImmersionShowcase3D: React.FC<ImmersionShowcase3DProps> = ({
  catalog,
  catalogTotal,
  isCloudLoggedIn,
  onOpenCatalog,
}) => {
  const showcasePool = useMemo(() => selectShowcasePool(catalog), [catalog]);
  const [gridItems, setGridItems] = useState<CardDatum[]>(() =>
    showcasePool.active.slice(0, SLOTS)
  );

  const blockRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const catalogSectionRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const storyRefs = useRef<Array<HTMLElement | null>>([]);
  const ringFloatRef = useRef<HTMLDivElement>(null);
  const itemBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const slotSpanRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const infoDialogRef = useRef<HTMLElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const cardsDataRef = useRef<CardDatum[]>(showcasePool.active);
  const reserveQueueRef = useRef<CardDatum[]>(showcasePool.reserve);
  const textureSlotsRef = useRef<TextureSlot[]>([]);
  const meshDataRef = useRef<THREE.Mesh[]>([]);
  const infoOpenRef = useRef<boolean>(false);

  const takeReserveCard = (): CardDatum | null => {
    const next = reserveQueueRef.current.shift() ?? null;
    return next;
  };

  const [activeInfo, setActiveInfo] = useState<CardDatum | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [webglFallback, setWebglFallback] = useState<boolean>(false);
  const [catalogVisible, setCatalogVisible] = useState<boolean>(false);

  const say = (text: string) => {
    setStatusMsg(text);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setStatusMsg(''), 3500);
  };

  const openInfo = (datum: CardDatum) => {
    if (
      document.activeElement instanceof HTMLElement &&
      !infoDialogRef.current?.contains(document.activeElement)
    ) {
      lastFocusRef.current = document.activeElement;
    }
    setActiveInfo(datum);
    infoOpenRef.current = true;
  };

  const closeInfo = () => {
    const wasInside = Boolean(
      document.activeElement && infoDialogRef.current?.contains(document.activeElement)
    );
    setActiveInfo(null);
    infoOpenRef.current = false;
    if (wasInside && lastFocusRef.current) {
      lastFocusRef.current.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    if (activeInfo) {
      closeBtnRef.current?.focus({ preventScroll: true });
    }
  }, [activeInfo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && infoOpenRef.current) {
        closeInfo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Refresh all 32 unique textures & reserve queue whenever real catalog items load
  useEffect(() => {
    cardsDataRef.current = [...showcasePool.active];
    reserveQueueRef.current = [...showcasePool.reserve];
    setGridItems(showcasePool.active.slice(0, SLOTS));

    const slots = textureSlotsRef.current;
    const meshes = meshDataRef.current;
    if (slots.length === CARD_COUNT) {
      let finished = 0;
      let loadedOk = 0;
      showcasePool.active.forEach((d, i) => {
        const slot = slots[i];
        if (!slot) return;
        if (meshes[i]) meshes[i].userData.d = d;
        loadVerifiedCardTexture(
          slot,
          d,
          takeReserveCard,
          (nextCard) => {
            cardsDataRef.current[i] = nextCard;
            if (meshes[i]) meshes[i].userData.d = nextCard;
            if (i < SLOTS) {
              setGridItems((prev) => {
                const copy = [...prev];
                copy[i] = nextCard;
                return copy;
              });
            }
          },
          (ok) => {
            finished += 1;
            if (ok) loadedOk += 1;
            if (finished === CARD_COUNT) {
              console.info(
                `[ImmersionShowcase3D] Verified real catalog cover textures: ${loadedOk}/${CARD_COUNT}`
              );
            }
          }
        );
      });
    }
  }, [showcasePool]);

  // Guarantee #im-catalog HTML grid always becomes visible on scroll (even if WebGL is slow)
  useEffect(() => {
    const el = catalogSectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setCatalogVisible(true);
        }
      },
      { threshold: 0.05 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Main Three.js + 6-scene scroll choreography effect
  useEffect(() => {
    const block = blockRef.current;
    const stage = stageRef.current;
    if (!block || !stage) return;

    const reduce = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );

    // Strict hysteresis reveal controller: headings never flicker off while inside viewport
    const ringSection = storyRefs.current[3];
    const ringTxt = ringSection?.querySelector<HTMLElement>('.im-txt.im-rv') ?? null;
    const rvEls = Array.from(block.querySelectorAll<HTMLElement>('.im-rv'));
    const revealedSet = new Set<HTMLElement>();
    let ringSettleTimer = 0;

    const syncAllReveals = () => {
      if (reduce) {
        rvEls.forEach((el) => {
          revealedSet.add(el);
          el.classList.add('on');
          if (el === ringTxt) el.classList.add('settled');
        });
        return;
      }
      const vh = window.innerHeight || 800;
      for (const el of rvEls) {
        if (el === ringTxt && ringSection) {
          const sr = ringSection.getBoundingClientRect();
          if (sr.bottom < -80 || sr.top > vh + 80) {
            if (revealedSet.has(el)) {
              revealedSet.delete(el);
              window.clearTimeout(ringSettleTimer);
              ringSettleTimer = 0;
              el.classList.remove('on', 'settled');
            }
            continue;
          }
          if (revealedSet.has(el)) continue;
          const tr = el.getBoundingClientRect();
          if (
            sr.top <= vh * 0.45 &&
            sr.bottom >= vh * 0.28 &&
            tr.top <= vh * 0.78 &&
            tr.bottom >= 40
          ) {
            revealedSet.add(el);
            el.classList.remove('settled');
            el.classList.add('on');
            window.clearTimeout(ringSettleTimer);
            ringSettleTimer = window.setTimeout(() => {
              el.classList.add('settled');
              ringSettleTimer = 0;
            }, 1250);
          }
        } else {
          const rect = el.getBoundingClientRect();
          if (rect.bottom < -80 || rect.top > vh + 80) {
            if (revealedSet.has(el)) {
              revealedSet.delete(el);
              el.classList.remove('on');
            }
            continue;
          }
          if (!revealedSet.has(el) && rect.top < vh * 0.88 && rect.bottom > vh * 0.12) {
            revealedSet.add(el);
            el.classList.add('on');
          }
        }
      }
    };

    const rvIo = new IntersectionObserver(
      () => {
        syncAllReveals();
      },
      { threshold: 0.15 }
    );
    rvEls.forEach((el) => {
      if (reduce) {
        el.classList.add('on');
        revealedSet.add(el);
        return;
      }
      rvIo.observe(el);
    });

    window.addEventListener('scroll', syncAllReveals, { passive: true });
    window.addEventListener('resize', syncAllReveals, { passive: true });
    syncAllReveals();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: window.innerWidth >= 760,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      say('Browser ini tidak mendukung 3D (WebGL).');
      itemBtnRefs.current.forEach((btn, i) => {
        if (!btn) return;
        const slotEl = slotSpanRefs.current[i];
        const d = cardsDataRef.current[i];
        if (slotEl && d) {
          slotEl.style.background = `linear-gradient(155deg, hsl(${d.hue} 70% 66%), hsl(${(d.hue + 45) % 360} 55% 28%))`;
        }
        btn.classList.add('on');
      });
      return () => {
        window.clearTimeout(ringSettleTimer);
        rvIo.disconnect();
        window.removeEventListener('scroll', syncAllReveals);
        window.removeEventListener('resize', syncAllReveals);
      };
    }

    renderer.sortObjects = true;
    renderer.domElement.className = 'im-gl-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.appendChild(renderer.domElement);

    const initialTheme = readLandingTheme();
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(initialTheme.bgPage, 1, 2);
    const fogColorUniform = { value: new THREE.Color(initialTheme.bgPage) };
    const dustUniforms = {
      uTime: { value: 0 },
      uScrollZ: { value: 0 },
      uScrollBoost: { value: 0 },
      uOpacity: { value: 1 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uNeutralColor: {
        value: new THREE.Color(initialTheme.isDark ? '#f5f2eb' : '#64748b'),
      },
      uAccentColor: { value: new THREE.Color(initialTheme.accent) },
      uThemeScale: { value: initialTheme.isDark ? 1.0 : 0.82 },
      uZMin: { value: DUST_Z_MIN },
      uZMax: { value: DUST_Z_MAX },
    };

    const cam = new THREE.PerspectiveCamera(FOV, 1, 1, 20000);
    let W = window.innerWidth;
    let H = window.innerHeight;
    let D = H / 2 / Math.tan((FOV * Math.PI) / 360);

    // Cached layout metrics (eliminates ALL getBoundingClientRect calls inside rAF)
    let scrollY = window.scrollY;
    let blockTopDoc = 0;
    let blockHeight = 0;
    let gridOffsetInBlock = 0;
    let storyOffsets: number[] = [0, H * 1.2, H * 2.4, H * 3.6, H * 5.8];
    const slotMetrics: Array<{ cx: number; topInBlock: number; w: number; h: number }> =
      Array.from({ length: SLOTS }, () => ({ cx: 0, topInBlock: 0, w: 0, h: 0 }));

    const measureLayout = () => {
      scrollY = window.scrollY;
      const br = block.getBoundingClientRect();
      blockTopDoc = br.top + scrollY;
      blockHeight = br.height;

      const gridEl = gridRef.current;
      gridOffsetInBlock = gridEl
        ? gridEl.getBoundingClientRect().top - br.top
        : blockHeight;

      storyOffsets = storyRefs.current.map((el, idx) =>
        el ? el.getBoundingClientRect().top - br.top : idx * H * 1.2
      );

      for (let i = 0; i < SLOTS; i += 1) {
        const slotEl = slotSpanRefs.current[i];
        if (!slotEl) continue;
        const r = slotEl.getBoundingClientRect();
        slotMetrics[i] = {
          cx: r.left + r.width * 0.5,
          topInBlock: r.top - br.top,
          w: r.width,
          h: r.height,
        };
      }
    };

    const resize = (force = false) => {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      // Ignore small height-only shifts caused by iOS Safari address bar collapsing/expanding
      if (!force && Math.abs(nextW - W) < 2 && Math.abs(nextH - H) < 120) {
        return;
      }
      W = nextW;
      H = nextH;
      D = H / 2 / Math.tan((FOV * Math.PI) / 360);
      const pr = Math.min(window.devicePixelRatio || 1, 1.5);
      renderer.setPixelRatio(pr);
      dustUniforms.uPixelRatio.value = pr;
      renderer.setSize(W, H, false);
      cam.aspect = W / Math.max(1, H);
      cam.position.z = D;
      cam.updateProjectionMatrix();
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = D + 1600;
        scene.fog.far = D + 7500;
      }
      measureLayout();
    };
    const onResize = () => resize(false);
    const onOrientationChange = () => resize(true);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('orientationchange', onOrientationChange, { passive: true });
    resize(true);

    // Build 32 UNIQUE direct-CORS CanvasTextures with automatic reserve fail-swap
    const maxAniso = Math.min(16, renderer.capabilities.getMaxAnisotropy() || 4);
    let initFinished = 0;
    let initLoadedOk = 0;
    const textureSlots: TextureSlot[] = Array.from({ length: CARD_COUNT }, () => {
      const canvas = document.createElement('canvas');
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      const ctx = canvas.getContext('2d')!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = maxAniso;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.generateMipmaps = true;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      const slot: TextureSlot = { canvas, ctx, texture, token: 0 };
      return slot;
    });
    textureSlotsRef.current = textureSlots;

    const bend = { value: 0 };
    const geo = createDoubleSidedCardGeometry(1, CARD_H / CARD_W, 14, 18);
    const cardMaterials: THREE.MeshBasicMaterial[] = [];
    const cardDimUniforms: Array<{ value: number }> = [];
    const cardSoftUniforms: Array<{ value: number }> = [];

    const cards: THREE.Mesh[] = Array.from({ length: CARD_COUNT }, (_, i) => {
      const dimU = { value: 0 };
      const softU = { value: 0 };
      cardDimUniforms.push(dimU);
      cardSoftUniforms.push(softU);

      const mat = new THREE.MeshBasicMaterial({
        map: textureSlots[i].texture,
        transparent: true,
        depthWrite: true,
        side: THREE.FrontSide,
      });
      mat.customProgramCacheKey = () => 'im-3d-bend-lod-v5';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uBend = bend;
        shader.uniforms.uDim = dimU;
        shader.uniforms.uSoft = softU;
        shader.uniforms.uFogColor = fogColorUniform;
        shader.vertexShader =
          'uniform float uBend;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            transformed.z += (position.y * position.y * 0.55 + position.x * position.x * 0.35 - 0.2) * uBend;`
          );
        shader.fragmentShader =
          'uniform float uDim;\nuniform float uSoft;\nuniform vec3 uFogColor;\n' +
          shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#ifdef USE_MAP
              vec4 sampledDiffuseColor = uSoft > 0.02
                ? texture2D( map, vMapUv, uSoft * 2.6 )
                : texture2D( map, vMapUv );
              if ( uDim > 0.001 ) {
                sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, uFogColor, uDim );
              }
              #ifdef DECODE_VIDEO_TEXTURE
                sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
              #endif
              diffuseColor *= sampledDiffuseColor;
            #endif`
          );
      };
      cardMaterials.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      const cardData = cardsDataRef.current[i] ?? FALLBACK_CARDS[i % FALLBACK_CARDS.length];
      mesh.userData.d = cardData;
      scene.add(mesh);
      return mesh;
    });
    meshDataRef.current = cards;

    // Kick off initial verified cover loads for all 32 unique slots
    textureSlots.forEach((slot, i) => {
      const cardData = cardsDataRef.current[i] ?? FALLBACK_CARDS[i % FALLBACK_CARDS.length];
      loadVerifiedCardTexture(
        slot,
        cardData,
        takeReserveCard,
        (nextCard) => {
          cardsDataRef.current[i] = nextCard;
          if (cards[i]) cards[i].userData.d = nextCard;
          if (i < SLOTS) {
            setGridItems((prev) => {
              const copy = [...prev];
              copy[i] = nextCard;
              return copy;
            });
          }
        },
        (ok) => {
          initFinished += 1;
          if (ok) initLoadedOk += 1;
          if (initFinished === CARD_COUNT) {
            console.info(
              `[ImmersionShowcase3D] Verified real catalog cover textures: ${initLoadedOk}/${CARD_COUNT}`
            );
          }
        }
      );
    });

    // 3-layer circular glowing Starfield / Ambient Dust (1 WebGL draw call)
    const particleCount = W < 768 ? DUST_COUNT_MOBILE : DUST_COUNT_DESKTOP;
    const pg = new THREE.BufferGeometry();
    const pts = new Float32Array(particleCount * 3);
    const aSize = new Float32Array(particleCount);
    const aAlpha = new Float32Array(particleCount);
    const aParallax = new Float32Array(particleCount);
    const aPhase = new Float32Array(particleCount);
    const aTwinkleSpeed = new Float32Array(particleCount);
    const aIsAccent = new Float32Array(particleCount);
    const aBokeh = new Float32Array(particleCount);

    for (let i = 0; i < particleCount; i += 1) {
      const ratio = i / particleCount;
      pts[i * 3] = (rnd(i * 3.1 + 1) - 0.5) * 3300;
      pts[i * 3 + 1] = (rnd(i * 3.7 + 2) - 0.5) * 2300;

      aPhase[i] = rnd(i * 5.9 + 3) * Math.PI * 2;
      aIsAccent[i] = rnd(i * 11.3 + 7) < 0.35 ? 1.0 : 0.0;

      if (ratio < 0.6) {
        // Layer 0 — Far (~60%): tiny distant stars (1–1.8px visible core), slow parallax
        pts[i * 3 + 2] = lerp(DUST_Z_MIN, -650, rnd(i * 7.3 + 4));
        aSize[i] = lerp(2.2, 3.6, rnd(i * 13.7 + 5));
        aAlpha[i] = lerp(0.30, 0.55, rnd(i * 17.1 + 6));
        aParallax[i] = 0.35;
        aTwinkleSpeed[i] = lerp(0.4, 0.9, rnd(i * 19.3 + 8));
        aBokeh[i] = 0.0;
      } else if (ratio < 0.9) {
        // Layer 1 — Mid (~30%): medium twinkling stars (2–3.5px visible core)
        pts[i * 3 + 2] = lerp(-750, 140, rnd(i * 7.3 + 4));
        aSize[i] = lerp(4.0, 7.0, rnd(i * 13.7 + 5));
        aAlpha[i] = lerp(0.52, 0.85, rnd(i * 17.1 + 6));
        aParallax[i] = 0.78;
        aTwinkleSpeed[i] = lerp(1.1, 2.2, rnd(i * 19.3 + 8));
        aBokeh[i] = 0.0;
      } else {
        // Layer 2 — Near (~10%): soft large ambient bokeh discs (4–7px visible core)
        pts[i * 3 + 2] = lerp(-120, 460, rnd(i * 7.3 + 4));
        aSize[i] = lerp(9.0, 14.5, rnd(i * 13.7 + 5));
        aAlpha[i] = lerp(0.15, 0.30, rnd(i * 17.1 + 6));
        aParallax[i] = 1.38;
        aTwinkleSpeed[i] = lerp(0.5, 1.0, rnd(i * 19.3 + 8));
        aBokeh[i] = 1.0;
      }
    }

    pg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    pg.setAttribute('aSize', new THREE.BufferAttribute(aSize, 1));
    pg.setAttribute('aAlpha', new THREE.BufferAttribute(aAlpha, 1));
    pg.setAttribute('aParallax', new THREE.BufferAttribute(aParallax, 1));
    pg.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1));
    pg.setAttribute('aTwinkleSpeed', new THREE.BufferAttribute(aTwinkleSpeed, 1));
    pg.setAttribute('aIsAccent', new THREE.BufferAttribute(aIsAccent, 1));
    pg.setAttribute('aBokeh', new THREE.BufferAttribute(aBokeh, 1));

    const dustMat = new THREE.ShaderMaterial({
      uniforms: dustUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aParallax;
        attribute float aPhase;
        attribute float aTwinkleSpeed;
        attribute float aIsAccent;
        attribute float aBokeh;

        uniform float uTime;
        uniform float uScrollZ;
        uniform float uScrollBoost;
        uniform float uOpacity;
        uniform float uPixelRatio;
        uniform vec3 uNeutralColor;
        uniform vec3 uAccentColor;
        uniform float uThemeScale;
        uniform float uZMin;
        uniform float uZMax;

        varying vec3 vColor;
        varying float vAlpha;
        varying float vBokeh;

        void main() {
          float spanZ = uZMax - uZMin;
          float zTravel = (uScrollZ * 0.55 + uTime * 18.0) * aParallax;
          float z = uZMin + mod((position.z - uZMin) + zTravel, spanZ);

          float driftX = sin(uTime * 0.35 + aPhase) * 16.0 * aParallax;
          float driftY = cos(uTime * 0.28 + aPhase * 1.3) * 16.0 * aParallax;
          vec3 pos = vec3(position.x + driftX, position.y + driftY, z);

          float zFade = smoothstep(uZMin, uZMin + 280.0, z) * smoothstep(uZMax, uZMax - 240.0, z);
          float twinkle = mix(0.72, 1.0, 0.5 + 0.5 * sin(uTime * aTwinkleSpeed + aPhase));

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp(
            aSize * uPixelRatio * (1.0 + uScrollBoost * 0.12 * aParallax),
            1.5,
            22.0
          );

          vColor = mix(uNeutralColor, uAccentColor, aIsAccent);
          vAlpha = aAlpha * zFade * twinkle * uOpacity * uThemeScale;
          vBokeh = aBokeh;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vBokeh;

        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;

          float mask;
          if (vBokeh < 0.5) {
            float core = smoothstep(0.5, 0.06, d);
            float halo = exp(-d * d * 18.0);
            mask = mix(core * core, halo, 0.55);
          } else {
            float b = smoothstep(0.5, 0.02, d);
            mask = b * b;
          }

          gl_FragColor = vec4(vColor, mask * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: initialTheme.isDark ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    const dust = new THREE.Points(pg, dustMat);
    dust.frustumCulled = false;
    scene.add(dust);

    const unsubTheme = subscribeLandingTheme((nextTheme) => {
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set(nextTheme.bgPage);
      }
      fogColorUniform.value.set(nextTheme.bgPage);
      dustUniforms.uNeutralColor.value.set(nextTheme.isDark ? '#f5f2eb' : '#64748b');
      dustUniforms.uAccentColor.value.set(nextTheme.accent);
      dustUniforms.uThemeScale.value = nextTheme.isDark ? 1.0 : 0.82;
      const nextBlending = nextTheme.isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
      if (dustMat.blending !== nextBlending) {
        dustMat.blending = nextBlending;
        dustMat.needsUpdate = true;
      }
      renderer.render(scene, cam);
    });

    // Input state
    let px = 0;
    let py = 0;
    let sx = 0;
    let sy = 0;
    let downX: number | null = null;
    let spin = 0;
    let vel = 0;
    let autoOrbit = 0;
    let currentSceneK = 0;
    let touchStartX = 0;
    let touchStartY = 0;
    let ringTouchActive = false;
    let ringHorizontalLock = false;

    const onTouchStart = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        e.touches.length === 1 &&
        target &&
        (target.closest('.im-story.im-ring') ||
          (currentSceneK === 3 && target.closest('#katalog')))
      ) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
        ringTouchActive = true;
        ringHorizontalLock = false;
      } else {
        ringTouchActive = false;
        ringHorizontalLock = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!ringTouchActive || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      if (!ringHorizontalLock && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        if (Math.abs(dx) > Math.abs(dy)) {
          ringHorizontalLock = true;
        } else {
          ringTouchActive = false;
        }
      }
      if (ringHorizontalLock && e.cancelable) {
        e.preventDefault();
      }
    };

    const onTouchEnd = () => {
      ringTouchActive = false;
      ringHorizontalLock = false;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        px = (e.clientX / Math.max(1, W)) * 2 - 1;
        py = (e.clientY / Math.max(1, H)) * 2 - 1;
      }
      if (downX !== null) {
        vel += ((e.clientX - downX) / Math.max(320, W)) * 0.16;
        vel = Math.max(-0.18, Math.min(0.18, vel));
        downX = e.clientX;
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      downX = target?.closest('#katalog') ? e.clientX : null;
    };
    const onPointerUp = (e: PointerEvent) => {
      downX = null;
      if (e.pointerType !== 'mouse') px = 0;
    };

    const ray = new THREE.Raycaster();
    const pointerVec = new THREE.Vector2();
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('#katalog') || target.closest('button, a, .im-txt, #im-info')) {
        return;
      }
      pointerVec.set(
        (e.clientX / Math.max(1, W)) * 2 - 1,
        -(e.clientY / Math.max(1, H)) * 2 + 1
      );
      ray.setFromCamera(pointerVec, cam);
      const hit = ray.intersectObjects(cards).find((h) => h.object.visible);
      if (hit) {
        openInfo(hit.object.userData.d as CardDatum);
      } else if (infoOpenRef.current) {
        closeInfo();
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('click', onClick);

    const qa = new THREE.Quaternion();
    const qb = new THREE.Quaternion();
    const eu = new THREE.Euler();
    const vec = new THREE.Vector3();

    const collage = (i: number, size: number, now: number): Pose => {
      const a = i * 2.39996;
      const rx = 0.31 + rnd(i) * 0.21;
      const ry = 0.34 + rnd(i + 5) * 0.2;
      return makePose(
        Math.cos(a) * W * rx * (W < 760 ? 1.3 : 1),
        Math.sin(a) * H * ry + Math.sin(now * 0.0008 + i) * 12,
        rnd(i + 2) * 520 - 380,
        rnd(i + 3) * 0.5 - 0.25,
        rnd(i + 4) * 1 - 0.5,
        rnd(i + 6) * 0.9 - 0.45,
        size * 1.12,
        1
      );
    };

    const logo = (i: number, tau: number, size: number): Pose => {
      const hid = makePose(0, 0, -4200, 0, 0, 0, size, 0);
      if (reduce || tau > 3.4) return hid;
      const C = collage(i, size, 0);
      const a = smooth(clamp01((tau - 0.1 - i * 0.015) / 1.3));
      const b = smooth(clamp01((tau - 1.9 - i * 0.012) / 1));
      return makePose(
        C.x * a * (1 + b * 1.8),
        C.y * a * (1 + b * 1.8),
        lerp(lerp(-4200, C.z, a), D * 0.8, b),
        C.rx * a,
        C.ry * a + (1 - a) * 2.5,
        C.rz * a,
        C.sc,
        clamp01(a * 3) * (1 - b)
      );
    };

    const shelf = (i: number, size: number, now: number, small: boolean): Pose => {
      const cols = small ? 5 : 6;
      const rows = Math.ceil(CARD_COUNT / cols);
      const col = i % cols;
      const gx = size * 1.16;
      const gy = size * 1.6;
      const y =
        (Math.floor(i / cols) - (rows - 1) / 2) * gy +
        (col % 2 ? 1 : -1) * (reduce ? 0 : Math.sin(now * 0.00035) * gy * 0.45) +
        (col % 2) * gy * 0.3;
      const tilt = eu.set(0.16, -0.48, -0.09);
      vec.set((col - (cols - 1) / 2) * gx, y, 0).applyEuler(tilt);
      const sc = small ? 0.62 : 0.9;
      return makePose(
        vec.x * sc + (small ? 0 : W * 0.23),
        vec.y * sc + (small ? H * 0.2 : 0),
        vec.z * sc - 120,
        0.16,
        -0.48,
        -0.09,
        size * sc,
        1
      );
    };

    const ring = (i: number, size: number, turn: number, small: boolean): Pose => {
      const R = small ? W * 0.62 : Math.min(W * 0.37, 760);
      const a = ((i % RING_COUNT) / RING_COUNT) * Math.PI * 2 + turn;
      const depth = (Math.cos(a) + 1) * 0.5;
      const focus = smooth(depth);
      const depthScale = lerp(0.74, 1.14, focus);
      return makePose(
        Math.sin(a) * R,
        -Math.cos(a) * H * (small ? 0.08 : 0.095) - H * (small ? 0.16 : 0.165),
        Math.cos(a) * R - R,
        0,
        a,
        -0.06,
        size * (small ? 0.82 : 1.02) * depthScale,
        i < RING_COUNT ? lerp(0.56, 1, focus) : 0
      );
    };

    const tunnel = (
      i: number,
      size: number,
      now: number,
      small: boolean,
      run: number
    ): Pose => {
      const L = 5200;
      const gap = L / (CARD_COUNT / 4);
      const near = D * 0.6;
      const lane = i % 4;
      const side = lane % 2 ? 1 : -1;
      const row = lane < 2 ? 1 : -1;
      const along =
        (((Math.floor(i / 4) * gap + lane * gap * 0.27 + run * 3 + (reduce ? 0 : now * 0.06)) % L) + L) % L;
      return makePose(
        side * (small ? W * 0.56 : W * 0.37),
        row * H * (small ? 0.3 : 0.25),
        near - L + along,
        0,
        -side * 0.85,
        0,
        size,
        clamp01(along / 900) * clamp01((L - along) / 350)
      );
    };

    const onScroll = () => {
      scrollY = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    let layoutMeasureRaf = 0;
    const scheduleMeasure = () => {
      if (layoutMeasureRaf) return;
      layoutMeasureRaf = window.requestAnimationFrame(() => {
        layoutMeasureRaf = 0;
        measureLayout();
      });
    };
    const layoutRo =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleMeasure) : null;
    layoutRo?.observe(block);

    const into = () => Math.max(0, -(blockTopDoc - scrollY));
    let s = into();
    let sv = 0;
    let started: number | null = null;
    let last = performance.now();
    let idleOff = false;
    let inViewport = false;
    let lastClipTop = -1;
    let lastClipBottom = -1;
    let rafId = 0;

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const frame = (now: number) => {
      if (!inViewport || document.hidden) {
        rafId = 0;
        return;
      }
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.04);
      last = now;

      const brTop = blockTopDoc - scrollY;
      const brBottom = brTop + blockHeight;
      const off = brBottom <= 0 || brTop >= H;

      if (off) {
        stage.style.visibility = 'hidden';
        if (brTop > H) started = null;
        idleOff = true;
        return;
      }

      if (idleOff) {
        s = Math.max(0, -brTop);
        sv = 0;
        idleOff = false;
        stage.style.visibility = '';
      }

      // Spring physics on scroll (freeze vertical spring while user spins ring horizontally)
      if (ringHorizontalLock) {
        sv = 0;
      } else {
        sv += ((Math.max(0, -brTop) - s) * 55 - sv * 12) * dt;
        s += sv * dt;
      }
      if (reduce) {
        s = Math.max(0, -brTop);
        sv = 0;
      }

      const clipTop = Math.round(Math.max(0, brTop));
      const clipBottom = Math.round(Math.max(0, H - brBottom));
      if (clipTop !== lastClipTop || clipBottom !== lastClipBottom) {
        lastClipTop = clipTop;
        lastClipBottom = clipBottom;
        stage.style.clipPath = `inset(${clipTop}px 0 ${clipBottom}px 0)`;
      }

      if (brTop < H * 0.28 && started === null) started = now;
      else if (brTop > H) started = null;

      if (!reduce && downX === null) {
        autoOrbit += dt * 0.22;
      }
      spin += vel * (dt * 60);
      vel *= Math.pow(0.92, dt * 60);
      if (Math.abs(vel) < 0.00005) vel = 0;
      sx += ((reduce ? 0 : px) - sx) * 0.05;
      sy += ((reduce ? 0 : py) - sy) * 0.05;

      const gridTop = brTop + gridOffsetInBlock;
      const land = clamp01((H * 1.15 - gridTop) / (H * 0.85));
      const small = W < 760;
      const size = small ? W * 0.3 : Math.min(W * 0.13, H * 0.24);
      const s0 = gridOffsetInBlock - H * 1.15;

      // Camera parallax following pointer
      const look = 1 - land;
      cam.position.set(sx * W * 0.09 * look, -sy * H * 0.09 * look, D);
      cam.lookAt(-sx * W * 0.1 * look, sy * H * 0.1 * look, -1800);
      const nextFov = FOV + (reduce ? 0 : Math.min(14, Math.abs(sv) / 260) * look);
      if (Math.abs(nextFov - cam.fov) > 0.01) {
        cam.fov = nextFov;
        cam.updateProjectionMatrix();
      }

      const o = storyOffsets;
      const ringSpan = Math.max(H * 1.2, o[4] - o[3]);
      const top = [o[0], o[1], o[2], o[3], o[3] + ringSpan * 0.72, o[4]];
      let k = 0;
      while (k < 5 && s >= top[k + 1]) k += 1;
      currentSceneK = k;
      const span = Math.max(1, top[k + 1] - top[k]);
      const f = k < 5 ? clamp01((s - top[k]) / span) : 0;
      const tau = started === null ? 0 : (now - started) / 1000;

      // Flatten cards during ring plateau so neighboring cards never clip/z-fight
      const targetBend =
        reduce || k === 3 ? 0 : Math.max(-0.45, Math.min(0.45, sv / 3200));
      bend.value += (targetBend - bend.value) * 0.08;

      dustUniforms.uTime.value = reduce ? 0 : now * 0.001;
      dustUniforms.uScrollZ.value = s;
      dustUniforms.uScrollBoost.value = reduce ? 0 : Math.min(1.0, Math.abs(sv) / 2400);
      dustUniforms.uOpacity.value = Math.max(0.18, look);

      const ringTurn =
        ((s - o[3]) / Math.max(1, H)) * 2.1 + spin * 3 + autoOrbit + sx * 0.22;
      const ringWeight =
        k === 3
          ? 1
          : k === 2
            ? smooth(clamp01(f / 0.8))
            : k === 4
              ? 1 - smooth(clamp01(f / 0.8))
              : 0;

      const rf = ringFloatRef.current;
      if (rf) {
        if (reduce) {
          rf.style.transform = '';
        } else if (k >= 2 && k <= 4) {
          const floatY = Math.sin(now * 0.0013) * 6;
          const spinLean = Math.max(-1, Math.min(1, vel * 18));
          const tx = sx * (small ? 14 : 26) + spinLean * (small ? 12 : 18);
          const ty = sy * (small ? 10 : 18) + floatY;
          const rx = -sy * (small ? 7 : 9);
          const ry = sx * (small ? 9 : 12) + spinLean * 9;
          const sc3d = 1 + Math.sin(now * 0.0013) * 0.012;
          rf.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${sc3d.toFixed(4)})`;
        }
      }

      for (let i = 0; i < CARD_COUNT; i += 1) {
        const c = cards[i];
        const R = ring(i, size, ringTurn, small);
        if (i < RING_COUNT && ringWeight > 0.001) {
          const a = ((i % RING_COUNT) / RING_COUNT) * Math.PI * 2 + ringTurn;
          const depth = (Math.cos(a) + 1) * 0.5;
          const focus = smooth(depth);
          cardDimUniforms[i].value = ringWeight * (1 - focus) * 0.56;
          // 1-tap hardware mipmap LOD blur strictly on back cards behind the focus arc
          const backBlur =
            depth < 0.62 ? Math.pow((0.62 - depth) / 0.62, 1.35) : 0;
          cardSoftUniforms[i].value = ringWeight * backBlur;
        } else {
          cardDimUniforms[i].value = 0;
          cardSoftUniforms[i].value = 0;
        }
        const P: Pose[] = [
          logo(i, tau, size),
          collage(i, size, now),
          shelf(i, size, now, small),
          R,
          R,
          tunnel(i, size, now, small, i < SLOTS ? Math.min(s, Math.max(0, s0)) : s),
        ];

        const t = k < 5 ? smooth(clamp01((f - (i % 8) * 0.025) / 0.8)) : 0;
        const A = P[k];
        const B = P[Math.min(5, k + 1)];
        const arc = k === 0 || k === 3 ? 0 : Math.sin(t * Math.PI);

        let x = lerp(A.x, B.x, t);
        let y = lerp(A.y, B.y, t);
        let z = lerp(A.z, B.z, t) + (k ? arc * ((i % 5) - 2) * 120 : 0);

        qa.setFromEuler(eu.set(A.rx, A.ry, A.rz));
        qb.setFromEuler(eu.set(B.rx, B.ry, B.rz));
        qa.slerp(qb, t);

        let sc = lerp(A.sc, B.sc, t);
        let op = lerp(A.op, B.op, t);

        if (i < SLOTS) {
          const u = smooth(reduce ? 1 : clamp01((land - i * 0.045) / 0.62));
          const sm = slotMetrics[i];
          if (u > 0 && sm && sm.w > 0) {
            x = lerp(x, sm.cx - W * 0.5, u);
            y = lerp(y, H * 0.5 - (brTop + sm.topInBlock + sm.h * 0.5), u);
            z = lerp(z, 0, u) + Math.sin(u * Math.PI) * 180;
            qa.slerp(qb.identity(), u);
            sc = lerp(sc, sm.w, u);
            // Smoothly hand off from 3D mesh to crisp HTML <img> inside .im-slot
            op = u > 0.86 ? lerp(1, 0, clamp01((u - 0.86) / 0.14)) : lerp(op, 1, u);
          }
          const btnEl = itemBtnRefs.current[i];
          if (btnEl) {
            btnEl.classList.toggle('on', u > 0.72 || reduce || land > 0.82);
          }
        } else {
          x *= 1 + land * 1.6;
          y *= 1 + land * 1.6;
          z += land * 900;
          op *= look;
        }

        c.position.set(x, y, z);
        c.quaternion.copy(qa);
        c.scale.setScalar(sc);
        const mat = cardMaterials[i];
        mat.opacity = op;
        mat.depthWrite = op >= 0.92;
        c.visible = op > 0.01;
        c.renderOrder = Math.round(z) * 64 + i;
      }

      renderer.render(scene, cam);
    };

    const startLoop = () => {
      if (rafId || !inViewport || document.hidden) return;
      measureLayout();
      last = performance.now();
      idleOff = false;
      stage.style.visibility = '';
      rafId = window.requestAnimationFrame(frame);
    };

    const stageIo = new IntersectionObserver(
      ([entry]) => {
        inViewport = Boolean(entry?.isIntersecting);
        if (inViewport) {
          startLoop();
        } else {
          stopLoop();
          stage.style.visibility = 'hidden';
          idleOff = true;
        }
      },
      { rootMargin: '240px 0px 240px 0px' }
    );
    stageIo.observe(block);

    const onVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else if (inViewport) {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stopLoop();
      unsubTheme();
      window.cancelAnimationFrame(layoutMeasureRaf);
      window.clearTimeout(ringSettleTimer);
      stageIo.disconnect();
      layoutRo?.disconnect();
      rvIo.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('scroll', syncAllReveals);
      window.removeEventListener('resize', syncAllReveals);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onOrientationChange);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('click', onClick);

      geo.dispose();
      pg.dispose();
      dustMat.dispose();
      cardMaterials.forEach((m) => m.dispose());
      textureSlots.forEach((slot) => {
        slot.token += 1;
        slot.texture.dispose();
      });
      textureSlotsRef.current = [];
      meshDataRef.current = [];
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const portalRoot = typeof document !== 'undefined' ? document.body : null;

  return (
    <div id="katalog" ref={blockRef} className="im-showcase-block">
      {/* Fixed WebGL stage clipped precisely to #katalog (no clipped radial glow blob) */}
      <div ref={stageRef} className="im-stage" aria-hidden="true" />

      {/* 1. Logo explosion */}
      <section
        className="im-story"
        ref={(el) => {
          storyRefs.current[0] = el;
        }}
      >
        <div className="im-txt im-word im-rv">
          <h1 aria-label="Immersion.">
            {renderSplitLines([
              { text: 'Immersion', noSpaceAfter: true },
              { text: '.', em: true },
            ])}
          </h1>
          <p>没入 ・ scroll untuk masuk</p>
        </div>
      </section>

      {/* 2. Collage */}
      <section
        className="im-story"
        ref={(el) => {
          storyRefs.current[1] = el;
        }}
      >
        <div className="im-txt im-rv">
          <h2 aria-label="Ribuan cerita, satu pintu.">
            {renderSplitLines([
              { text: 'Ribuan cerita,' },
              { br: true },
              { text: 'satu pintu.', em: true },
            ])}
          </h2>
        </div>
      </section>

      {/* 3. Tilted 3D shelf */}
      <section
        className="im-story im-side"
        ref={(el) => {
          storyRefs.current[2] = el;
        }}
      >
        <div className="im-txt im-rv">
          <h1 aria-label="Belajar Jepang lewat yang kamu suka.">
            {renderSplitLines([
              { text: 'Belajar Jepang' },
              { br: true },
              { text: 'lewat yang' },
              { br: true },
              { text: 'kamu suka.', em: true },
            ])}
          </h1>
          <p>
            {catalogTotal.toLocaleString('id-ID')}+ judul, dari yang paling mudah
            sampai yang menantang.
          </p>
        </div>
      </section>

      {/* 4. Interactive tilted 14-card ring (3D floating title) */}
      <section
        className="im-story im-ring"
        ref={(el) => {
          storyRefs.current[3] = el;
        }}
      >
        <div className="im-ring-sticky">
          <div ref={ringFloatRef} className="im-ring-float">
            <div className="im-txt im-rv">
              <h2 aria-label="Putar, temukan.">
                {renderSplitLines([
                  { text: 'Putar,' },
                  { br: true },
                  { text: 'temukan.', em: true },
                ])}
              </h2>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Infinite scroll tunnel */}
      <section
        className="im-story"
        ref={(el) => {
          storyRefs.current[4] = el;
        }}
      >
        <div className="im-txt im-rv">
          <h2 aria-label="Anime, manga, sampai podcast.">
            {renderSplitLines([
              { text: 'Anime, manga,' },
              { br: true },
              { text: 'sampai podcast.', em: true },
            ])}
          </h2>
        </div>
      </section>

      {/* 6. Landing grid where the first 8 3D covers dock */}
      <section id="im-catalog" ref={catalogSectionRef}>
        <h2 className="im-rv" aria-label="Pilih cerita pertamamu.">
          {renderSplitLines([
            { text: 'Pilih' },
            { text: 'cerita pertamamu.', em: true },
          ])}
        </h2>
        <p>Ketuk cover untuk melihat detailnya.</p>

        <div id="im-grid" ref={gridRef}>
          {gridItems.map((item, i) => (
            <button
              key={item.id}
              type="button"
              ref={(el) => {
                itemBtnRefs.current[i] = el;
              }}
              className={`im-item ${webglFallback || catalogVisible ? 'on' : ''}`}
              onClick={() => openInfo(item)}
            >
              <span
                className="im-slot"
                ref={(el) => {
                  slotSpanRefs.current[i] = el;
                }}
              >
                {item.coverImage && (
                  <img
                    src={item.coverImage}
                    alt={item.title}
                    crossOrigin="anonymous"
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                    className="im-slot-img"
                    onError={() => {
                      const replacement = takeReserveCard();
                      if (replacement) {
                        cardsDataRef.current[i] = replacement;
                        const mesh = meshDataRef.current[i];
                        if (mesh) mesh.userData.d = replacement;
                        setGridItems((prev) => {
                          const copy = [...prev];
                          copy[i] = replacement;
                          return copy;
                        });
                      }
                    }}
                  />
                )}
              </span>
              <span className="im-cap">
                <small>{item.section}</small>
                <b>{item.title}</b>
              </span>
            </button>
          ))}
        </div>

        <div className="im-cat-cta">
          <div>
            <div className="im-cat-cta-title">
              Ingin membuka seluruh {catalogTotal.toLocaleString('id-ID')}+ katalog
              &amp; Reader Novel Philia?
            </div>
            <p className="im-cat-cta-sub">
              Pencarian penuh, filter JLPT, simpan ke Daftar Saya, dan tombol baca
              langsung tersedia eksklusif di dalam Dashboard setelah login.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenCatalog}
            className="im-btn-acc"
          >
            <span>
              {isCloudLoggedIn
                ? 'Buka Katalog di Dashboard'
                : 'Masuk untuk Buka Katalog Lengkap'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Portaled overlays so fixed positioning never fights clip-path or z-index */}
      {portalRoot &&
        createPortal(
          <>
            <div
              className="im-toast-msg"
              role="status"
              style={{ opacity: statusMsg ? 1 : 0 }}
            >
              {statusMsg}
            </div>

            <aside
              id="im-info"
              ref={infoDialogRef}
              role="dialog"
              aria-labelledby="im-info-title"
              aria-hidden={!activeInfo}
              className={`im-info-dialog ${activeInfo ? 'on' : ''}`}
            >
              <small>
                {activeInfo?.section}
                {activeInfo?.difficultyTier ? ` · ${activeInfo.difficultyTier}` : ''}
              </small>
              <h3 id="im-info-title">{activeInfo?.title}</h3>
              {activeInfo?.romajiTitle && (
                <div className="im-info-romaji">{activeInfo.romajiTitle}</div>
              )}
              <p>{activeInfo?.description}</p>
              <div className="im-info-actions">
                <button
                  ref={closeBtnRef}
                  type="button"
                  className="im-btn"
                  onClick={closeInfo}
                >
                  Tutup
                </button>
                <button
                  type="button"
                  className="im-btn-acc"
                  onClick={() => {
                    closeInfo();
                    onOpenCatalog();
                  }}
                >
                  <span>Buka Katalog</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </aside>
          </>,
          portalRoot
        )}
    </div>
  );
};
