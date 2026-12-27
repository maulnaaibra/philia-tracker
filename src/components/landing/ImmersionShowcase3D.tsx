import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight } from 'lucide-react';
import * as THREE from 'three';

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
const DUST_COUNT = 240;
const CARD_W = 360;
const CARD_H = 512;

const PREFERRED_SECTIONS = [
  'Visual Novels',
  'Anime',
  'Drama & TV',
  'Novels',
  'Video Games',
  'Manga',
  'Movies',
  'Podcasts',
  'YouTube',
  'VTubers',
];

const FALLBACK_CARDS: CardDatum[] = [
  { id: 'fb-0', section: 'Visual Novel', title: '東京NECRO', description: 'Asap mesiu dan mayat hidup di Tokyo yang membeku.', hue: 222 },
  { id: 'fb-1', section: 'Anime', title: 'はたらく魔王さま！！', description: 'Raja iblis bekerja di restoran cepat saji.', hue: 335 },
  { id: 'fb-2', section: 'Drama & TV', title: '消えた初恋', description: 'Cinta di bangku kelas yang berbelok tak terduga.', hue: 198 },
  { id: 'fb-3', section: 'Novel', title: '恋する寄生虫', description: 'Pria dengan OCD kebersihan yang membuat virus komputer.', hue: 265 },
  { id: 'fb-4', section: 'Video Game', title: '真・女神転生III', description: 'Pelajar yang berubah wujud di Tokyo pasca kiamat.', hue: 2 },
  { id: 'fb-5', section: 'Manga', title: '同級生', description: 'Hikaru mengenal sisi lain teman sekelasnya, Rihito.', hue: 95 },
  { id: 'fb-6', section: 'Novel', title: 'ステラステップ', description: 'Idola menjadi senjata setelah meteor jatuh.', hue: 180 },
  { id: 'fb-7', section: 'Visual Novel', title: '夢見鳥', description: 'Makoto tinggal bersama kakaknya.', hue: 240 },
  { id: 'fb-8', section: 'Movie', title: 'PSYCHO-PASS', description: 'Tahun 2116, Sybil System hendak diekspor.', hue: 208 },
  { id: 'fb-9', section: 'Podcast', title: 'After Hours', description: 'Obrolan santai dengan kecepatan penutur asli.', hue: 32 },
  { id: 'fb-10', section: 'YouTube', title: 'ことラボ', description: 'Video esai pendek tentang linguistik.', hue: 18 },
  { id: 'fb-11', section: 'VTuber', title: 'AZKi', description: 'Diva virtual yang andal bernyanyi.', hue: 345 },
  { id: 'fb-12', section: 'Drama & TV', title: 'HERO', description: 'Jaksa nyentrik yang bekerja di Tokyo.', hue: 40 },
  { id: 'fb-13', section: 'Video Game', title: '遊戯王GX', description: 'Murid pindahan di Duel Academy.', hue: 50 },
  { id: 'fb-14', section: 'Podcast', title: 'Nihongo con Teppei', description: 'Bahasa Jepang pelan dan berulang untuk pemula.', hue: 145 },
  { id: 'fb-15', section: 'YouTube', title: 'SDGs media', description: 'Video informatif tentang keberlanjutan.', hue: 160 },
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

function selectShowcaseCards(catalog: ShowcaseCatalogItem[]): CardDatum[] {
  const safe = catalog.filter((item) => !item.isNsfw && item.title?.trim());
  if (safe.length === 0) return FALLBACK_CARDS;

  const bySection = new Map<string, ShowcaseCatalogItem[]>();
  for (const item of safe) {
    const key = item.section || 'Lainnya';
    const list = bySection.get(key) ?? [];
    list.push(item);
    bySection.set(key, list);
  }

  // Sort each bucket deterministically: prefer items with coverImage and concise descriptions
  bySection.forEach((list) => {
    list.sort((a, b) => {
      const aImg = a.coverImage ? 1 : 0;
      const bImg = b.coverImage ? 1 : 0;
      if (aImg !== bImg) return bImg - aImg;
      return a.id.localeCompare(b.id);
    });
  });

  const picked: ShowcaseCatalogItem[] = [];
  const usedIds = new Set<string>();
  const sectionOrder = [
    ...PREFERRED_SECTIONS,
    ...[...bySection.keys()].filter((k) => !PREFERRED_SECTIONS.includes(k)),
  ];

  // Round-robin across diverse sections up to 16 cards
  let round = 0;
  while (picked.length < 16 && round < 6) {
    let addedInRound = false;
    for (const sec of sectionOrder) {
      if (picked.length >= 16) break;
      const list = bySection.get(sec);
      if (!list || round >= list.length) continue;
      const candidate = list[round];
      if (!candidate || usedIds.has(candidate.id)) continue;
      usedIds.add(candidate.id);
      picked.push(candidate);
      addedInRound = true;
    }
    if (!addedInRound) break;
    round += 1;
  }

  // Pad with fallback cards if catalog is very small
  const mapped: CardDatum[] = picked.map((item) => ({
    id: item.id,
    section: item.section || item.category || 'Immersion',
    title: item.title,
    romajiTitle: item.romajiTitle,
    difficultyTier: item.difficultyTier,
    description: item.description || 'Jelajahi judul ini di katalog lengkap Philia Tracker.',
    hue: hashHue(`${item.id}:${item.title}`),
    coverImage: item.coverImage,
  }));

  while (mapped.length < 16) {
    mapped.push(FALLBACK_CARDS[mapped.length]);
  }
  return mapped;
}

function paintProceduralCover(ctx: CanvasRenderingContext2D, d: CardDatum): void {
  const h = d.hue;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  const gr = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
  gr.addColorStop(0, `hsl(${h}, 72%, 72%)`);
  gr.addColorStop(1, `hsl(${(h + 45) % 360}, 55%, 28%)`);
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, CARD_W, CARD_H);

  ctx.fillStyle = `hsl(${(h + 180) % 360}, 80%, 88%)`;
  ctx.globalAlpha = 0.8;
  ctx.beginPath();
  ctx.arc(100 + (h % 160), 190, 105, 0, Math.PI * 2);
  ctx.fill();

  ctx.globalAlpha = 0.35;
  ctx.fillStyle = `hsl(${(h + 20) % 360}, 60%, 22%)`;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.moveTo(0, 360 + i * 40);
    ctx.quadraticCurveTo(
      90 + ((h + i * 70) % 180),
      260 + i * 50,
      CARD_W,
      350 + i * 45
    );
    ctx.lineTo(CARD_W, CARD_H);
    ctx.lineTo(0, CARD_H);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.46)';
  ctx.shadowBlur = 12;
  ctx.textAlign = 'center';
  ctx.font = '700 40px "Noto Sans JP", Inter, sans-serif';

  const title = d.title.trim();
  if (/^[ -~]+$/.test(title)) {
    const words = title.split(/\s+/).slice(0, 4);
    words.forEach((w, idx) => {
      const startY = 380 - (words.length - 1) * 20;
      ctx.fillText(w, CARD_W / 2, startY + idx * 46, 320);
    });
  } else {
    [...title].slice(0, 9).forEach((ch, idx) => {
      ctx.fillText(ch, 310, 62 + idx * 46);
    });
  }

  ctx.textAlign = 'left';
  ctx.font = '700 22px Inter, sans-serif';
  ctx.fillText(d.section.toUpperCase().slice(0, 22), 24, 484);
  ctx.restore();
}

function drawCardTexture(slot: TextureSlot, d: CardDatum): void {
  const token = ++slot.token;
  paintProceduralCover(slot.ctx, d);
  slot.texture.needsUpdate = true;

  if (!d.coverImage || !/^https?:\/\//i.test(d.coverImage)) return;

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  img.onload = () => {
    if (slot.token !== token) return;
    try {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      if (!iw || !ih) return;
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
      slot.ctx.drawImage(img, sx, sy, sw, sh, 0, 0, CARD_W, CARD_H);
      // Subtle bottom gradient scrim for visual harmony
      const scrim = slot.ctx.createLinearGradient(0, CARD_H - 96, 0, CARD_H);
      scrim.addColorStop(0, 'rgba(0,0,0,0)');
      scrim.addColorStop(1, 'rgba(0,0,0,0.45)');
      slot.ctx.fillStyle = scrim;
      slot.ctx.fillRect(0, CARD_H - 96, CARD_W, 96);
      slot.ctx.restore();
      slot.texture.needsUpdate = true;
    } catch {
      // Canvas tainted by CORS or failed draw — keep procedural cover
    }
  };
  img.onerror = () => {
    // Keep procedural gradient cover
  };
  img.src = d.coverImage;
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
  const showcaseCards = useMemo(() => selectShowcaseCards(catalog), [catalog]);
  const gridItems = useMemo(() => showcaseCards.slice(0, SLOTS), [showcaseCards]);

  const blockRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const catalogSectionRef = useRef<HTMLElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const storyRefs = useRef<Array<HTMLElement | null>>([]);
  const itemBtnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const slotSpanRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const infoDialogRef = useRef<HTMLElement>(null);
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number>(0);

  const cardsDataRef = useRef<CardDatum[]>(showcaseCards);
  const textureSlotsRef = useRef<TextureSlot[]>([]);
  const meshDataRef = useRef<THREE.Mesh[]>([]);
  const infoOpenRef = useRef<boolean>(false);

  const [activeInfo, setActiveInfo] = useState<CardDatum | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [gyroVisible, setGyroVisible] = useState<boolean>(false);
  const [gyroOnScreen, setGyroOnScreen] = useState<boolean>(false);
  const [webglFallback, setWebglFallback] = useState<boolean>(false);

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

  // Refresh textures in-place whenever real catalog items load
  useEffect(() => {
    cardsDataRef.current = showcaseCards;
    const slots = textureSlotsRef.current;
    if (slots.length === 16) {
      showcaseCards.forEach((d, i) => {
        const slot = slots[i];
        if (slot) drawCardTexture(slot, d);
      });
    }
    const meshes = meshDataRef.current;
    if (meshes.length === CARD_COUNT) {
      meshes.forEach((m, i) => {
        m.userData.d = showcaseCards[i % showcaseCards.length];
      });
    }
  }, [showcaseCards]);

  // Gyro button only on coarse-pointer touch screens
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    setGyroVisible(window.matchMedia('(pointer: coarse)').matches);
  }, []);

  // Main Three.js + 6-scene scroll choreography effect
  useEffect(() => {
    const block = blockRef.current;
    const stage = stageRef.current;
    const glow = glowRef.current;
    if (!block || !stage || !glow) return;

    const reduce = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );

    // Reveal observer for .im-rv story headings
    const rvEls = block.querySelectorAll<HTMLElement>('.im-rv');
    const rvIo = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          entry.target.classList.toggle('on', entry.isIntersecting);
        }
      },
      { rootMargin: '0px 0px -12% 0px' }
    );
    rvEls.forEach((el) => rvIo.observe(el));

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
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
        rvIo.disconnect();
      };
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.domElement.className = 'im-gl-canvas';
    renderer.domElement.setAttribute('aria-hidden', 'true');
    stage.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf6f1ea, 1, 2);

    const cam = new THREE.PerspectiveCamera(FOV, 1, 1, 20000);
    let W = window.innerWidth;
    let H = window.innerHeight;
    let D = H / 2 / Math.tan((FOV * Math.PI) / 360);

    const resize = () => {
      W = window.innerWidth;
      H = window.innerHeight;
      D = H / 2 / Math.tan((FOV * Math.PI) / 360);
      renderer.setSize(W, H, false);
      cam.aspect = W / Math.max(1, H);
      cam.position.z = D;
      cam.updateProjectionMatrix();
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.near = D + 500;
        scene.fog.far = D + 4600;
      }
    };
    window.addEventListener('resize', resize, { passive: true });
    resize();

    // Build 16 procedural/CORS-safe CanvasTextures
    const textureSlots: TextureSlot[] = Array.from({ length: 16 }, (_, i) => {
      const canvas = document.createElement('canvas');
      canvas.width = CARD_W;
      canvas.height = CARD_H;
      const ctx = canvas.getContext('2d')!;
      const texture = new THREE.CanvasTexture(canvas);
      texture.anisotropy = 4;
      texture.colorSpace = THREE.SRGBColorSpace;
      const slot: TextureSlot = { canvas, ctx, texture, token: 0 };
      drawCardTexture(slot, cardsDataRef.current[i] ?? FALLBACK_CARDS[i]);
      return slot;
    });
    textureSlotsRef.current = textureSlots;

    const bend = { value: 0 };
    const geo = new THREE.PlaneGeometry(1, CARD_H / CARD_W, 14, 18);
    const cardMaterials: THREE.MeshBasicMaterial[] = [];

    const cards: THREE.Mesh[] = Array.from({ length: CARD_COUNT }, (_, i) => {
      const mat = new THREE.MeshBasicMaterial({
        map: textureSlots[i % textureSlots.length].texture,
        transparent: true,
        side: THREE.DoubleSide,
      });
      // Three.js 0.188 uses vMapUv inside #include <map_fragment>
      mat.customProgramCacheKey = () => 'im-3d-bend-v1';
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uBend = bend;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 imUv = vec2(gl_FrontFacing ? vMapUv.x : 1.0 - vMapUv.x, vMapUv.y);
            vec4 sampledDiffuseColor = texture2D( map, imUv );
            #ifdef DECODE_VIDEO_TEXTURE
              sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
            #endif
            diffuseColor *= sampledDiffuseColor;
          #endif`
        );
        shader.vertexShader =
          'uniform float uBend;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
            transformed.z += (position.y * position.y * 0.55 + position.x * position.x * 0.35 - 0.2) * uBend;`
          );
      };
      cardMaterials.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.d = cardsDataRef.current[i % cardsDataRef.current.length];
      scene.add(mesh);
      return mesh;
    });
    meshDataRef.current = cards;

    // 240 floating vermilion dust particles
    const pg = new THREE.BufferGeometry();
    const pts = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i += 1) {
      pts[i * 3] = (Math.random() - 0.5) * 2600;
      pts[i * 3 + 1] = (Math.random() - 0.5) * 1800;
      pts[i * 3 + 2] = (Math.random() - 0.8) * 1800;
    }
    pg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xe23d5a,
      size: 5,
      transparent: true,
      opacity: 0.5,
    });
    const dust = new THREE.Points(pg, dustMat);
    scene.add(dust);

    // Input state
    let px = 0;
    let py = 0;
    let sx = 0;
    let sy = 0;
    let downX: number | null = null;
    let spin = 0;
    let vel = 0;
    let gyroBase: { g: number; b: number } | null = null;
    let gyroSeen = false;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') {
        px = (e.clientX / Math.max(1, W)) * 2 - 1;
        py = (e.clientY / Math.max(1, H)) * 2 - 1;
      }
      if (downX !== null) {
        vel += (e.clientX - downX) * 0.00012;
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

    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      if (!gyroBase) gyroBase = { g: e.gamma, b: e.beta };
      gyroSeen = true;
      px = Math.max(-1, Math.min(1, (e.gamma - gyroBase.g) / 25));
      py = Math.max(-1, Math.min(1, (e.beta - gyroBase.b) / 25));
    };

    // Expose gyro activation handler via DOM node property
    const gyroActivator = async () => {
      try {
        const Ori = window.DeviceOrientationEvent as unknown as {
          requestPermission?: () => Promise<'granted' | 'denied'>;
        };
        if (!Ori) throw new Error('unavailable');
        if (Ori.requestPermission) {
          const perm = await Ori.requestPermission();
          if (perm !== 'granted') throw new Error('denied');
        }
        gyroBase = null;
        window.addEventListener('deviceorientation', onTilt);
        window.setTimeout(() => {
          say(
            gyroSeen
              ? 'Gerak HP aktif, coba miringkan.'
              : 'Sensor tidak terbaca di sini. Geser layar saja.'
          );
        }, 900);
      } catch {
        say('Sensor gerak diblokir atau tidak tersedia. Geser layar saja.');
      }
    };
    (block as HTMLDivElement & { __activateGyro?: () => Promise<void> }).__activateGyro =
      gyroActivator;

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
      const R = small ? W * 0.66 : Math.min(W * 0.37, 760);
      const a = ((i % RING_COUNT) / RING_COUNT) * Math.PI * 2 + turn;
      return makePose(
        Math.sin(a) * R,
        -Math.cos(a) * H * 0.13 - H * 0.07,
        Math.cos(a) * R - R,
        0,
        a,
        -0.06,
        size * (small ? 0.92 : 1.1),
        i < RING_COUNT ? 1 : 0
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

    const into = () => Math.max(0, -block.getBoundingClientRect().top);
    let s = into();
    let sv = 0;
    let started: number | null = null;
    let last = performance.now();
    let idleOff = false;
    let lastGyroShown = false;
    let rafId = 0;

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.04);
      last = now;

      const br = block.getBoundingClientRect();
      const off = br.bottom <= 0 || br.top >= H;

      if (lastGyroShown !== !off) {
        lastGyroShown = !off;
        setGyroOnScreen(!off);
      }

      if (off) {
        stage.style.visibility = 'hidden';
        if (br.top > H) started = null;
        idleOff = true;
        return;
      }

      if (idleOff) {
        s = into();
        sv = 0;
        idleOff = false;
        stage.style.visibility = '';
      }

      // Spring physics on scroll
      sv += ((into() - s) * 55 - sv * 12) * dt;
      s += sv * dt;
      if (reduce) {
        s = into();
        sv = 0;
      }

      stage.style.clipPath = `inset(${Math.max(0, br.top)}px 0 ${Math.max(0, H - br.bottom)}px 0)`;
      if (br.top < H * 0.28 && started === null) started = now;
      else if (br.top > H) started = null;

      spin += vel;
      vel *= 0.93;
      bend.value += ((reduce ? 0 : Math.max(-0.7, Math.min(0.7, sv / 2600))) - bend.value) * 0.08;
      sx += ((reduce ? 0 : px) - sx) * 0.05;
      sy += ((reduce ? 0 : py) - sy) * 0.05;

      const gridEl = gridRef.current;
      const gridRect = gridEl?.getBoundingClientRect();
      const gridTop = gridRect ? gridRect.top : H * 2;
      const gridOffsetInBlock = gridRect ? gridRect.top - br.top : 0;
      const land = clamp01((H * 1.15 - gridTop) / (H * 0.85));
      const small = W < 760;
      const size = small ? W * 0.3 : Math.min(W * 0.13, H * 0.24);
      const s0 = gridOffsetInBlock - H * 1.15;

      // Camera parallax following mouse / gyro
      const look = 1 - land;
      cam.position.set(sx * W * 0.09 * look, -sy * H * 0.09 * look, D);
      cam.lookAt(-sx * W * 0.1 * look, sy * H * 0.1 * look, -1800);
      cam.fov = FOV + (reduce ? 0 : Math.min(14, Math.abs(sv) / 260) * look);
      cam.updateProjectionMatrix();

      glow.style.opacity = String(look);
      glow.style.transform = `translate(calc(-50% + ${(-sx * 70).toFixed(1)}px), calc(-50% + ${(-sy * 70).toFixed(1)}px)) scale(${(1 + Math.min(0.5, Math.abs(sv) / 5000)).toFixed(3)})`;

      const o = storyRefs.current.map((el, idx) =>
        el ? el.getBoundingClientRect().top - br.top : idx * H * 1.2
      );
      const top = [o[0], o[1], o[2], o[3], o[3] + H * 1.2, o[4]];
      let k = 0;
      while (k < 5 && s >= top[k + 1]) k += 1;
      const span = Math.max(1, top[k + 1] - top[k]);
      const f = k < 5 ? clamp01((s - top[k]) / span) : 0;
      const tau = started === null ? 0 : (now - started) / 1000;

      dust.rotation.z = now * 0.00002;
      dust.position.y = (s * 0.25) % 300;
      dustMat.opacity = 0.5 * look;

      for (let i = 0; i < CARD_COUNT; i += 1) {
        const c = cards[i];
        const turn = (s - o[3]) / Math.max(1, H) * 2.4 + spin * 3;
        const R = ring(i, size, turn, small);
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
        const arc = Math.sin(t * Math.PI);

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
          const slotEl = slotSpanRefs.current[i];
          if (u > 0 && slotEl) {
            const r = slotEl.getBoundingClientRect();
            x = lerp(x, r.left + r.width / 2 - W / 2, u);
            y = lerp(y, H / 2 - (r.top + r.height / 2), u);
            z = lerp(z, 0, u) + Math.sin(u * Math.PI) * 180;
            qa.slerp(qb.identity(), u);
            sc = lerp(sc, r.width, u);
            op = lerp(op, 1, u);
          }
          const btnEl = itemBtnRefs.current[i];
          if (btnEl) {
            btnEl.classList.toggle('on', u > 0.92);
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
        cardMaterials[i].opacity = op;
        c.visible = op > 0.01;
        c.renderOrder = z;
      }

      renderer.render(scene, cam);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      rvIo.disconnect();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('click', onClick);
      window.removeEventListener('deviceorientation', onTilt);
      delete (block as HTMLDivElement & { __activateGyro?: () => Promise<void> }).__activateGyro;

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

  const handleGyroClick = () => {
    const fn = (blockRef.current as (HTMLDivElement & { __activateGyro?: () => Promise<void> }) | null)
      ?.__activateGyro;
    if (fn) void fn();
  };

  const portalRoot = typeof document !== 'undefined' ? document.body : null;

  return (
    <div id="katalog" ref={blockRef} className="im-showcase-block">
      {/* Fixed WebGL stage clipped precisely to #katalog */}
      <div ref={stageRef} className="im-stage" aria-hidden="true">
        <div ref={glowRef} className="im-glow" />
      </div>

      {/* 1. Logo explosion */}
      <section
        className="im-story"
        ref={(el) => {
          storyRefs.current[0] = el;
        }}
      >
        <div className="im-txt im-word im-rv">
          <h1>
            Immersion<em>.</em>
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
          <h2>
            Ribuan cerita,
            <br />
            <em>satu pintu.</em>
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
          <h1>
            Belajar Jepang
            <br />
            lewat yang
            <br />
            <em>kamu suka.</em>
          </h1>
          <p>
            {catalogTotal.toLocaleString('id-ID')}+ judul, dari yang paling mudah
            sampai yang menantang.
          </p>
        </div>
      </section>

      {/* 4. Interactive tilted 14-card ring (sticky title) */}
      <section
        className="im-story im-ring"
        ref={(el) => {
          storyRefs.current[3] = el;
        }}
      >
        <div className="im-txt im-rv">
          <h2>
            Putar,
            <br />
            <em>temukan.</em>
          </h2>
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
          <h2>
            Anime, manga,
            <br />
            <em>sampai podcast.</em>
          </h2>
        </div>
      </section>

      {/* 6. Landing grid where the first 8 3D covers dock */}
      <section id="im-catalog" ref={catalogSectionRef}>
        <h2>
          Pilih <em>cerita pertamamu.</em>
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
              className={`im-item ${webglFallback ? 'on' : ''}`}
              onClick={() => openInfo(item)}
            >
              <span
                className="im-slot"
                ref={(el) => {
                  slotSpanRefs.current[i] = el;
                }}
              />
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

            {gyroVisible && (
              <button
                type="button"
                className="im-btn im-gyro-btn"
                style={{ visibility: gyroOnScreen ? 'visible' : 'hidden' }}
                onClick={handleGyroClick}
              >
                Aktifkan gerak HP
              </button>
            )}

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
