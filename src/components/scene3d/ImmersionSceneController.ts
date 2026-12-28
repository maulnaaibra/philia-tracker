import * as THREE from 'three';
import type { LandingThemeTokens } from '../../lib/landingTheme';

/**
 * Engine Three.js untuk Full-Screen Sticky Scrollytelling "Pulau Philia" Philia Tracker.
 * Mempertahankan seluruh desain pulau, gerbang torii, stasiun, jalur CatmullRomCurve3,
 * dan karakter chibi (dengan kulit porselen cerah #FFF1E8).
 * Tanpa auto-play default: gerak karakter & kamera murni mengikuti scroll (0..1)
 * dengan damping 60fps serta mouse parallax tipis.
 */

export interface ImmersionSceneOptions {
  reducedMotion: boolean;
  initialProgress?: number;
  onZoneChange?: (index: number) => void;
  onCalloutChange?: (zone: number | null) => void;
  onCalloutPosition?: (x: number, y: number, visible: boolean) => void;
  onContextLost?: () => void;
}

type Vec3 = [number, number, number];
type Rot3 = [number, number, number];
/** [x, y, z, sx, sy, sz, rotY?, color?] */
type InstanceSpec = [number, number, number, number, number, number, number?, string?];
type UnitKey = 'box' | 'cyl' | 'ico' | 'rock' | 'sph' | 'plane' | 'dot';

interface Stage {
  t: Vec3;
  r: number;
  th: number;
  ph: number;
}

interface CameraState {
  t: THREE.Vector3;
  r: number;
  th: number;
  ph: number;
}

// Titik jalur (x, z); STOPS = indeks titik yang menjadi zona (tidak diubah).
const WAY: [number, number][] = [
  [0.3, 5.9], [0, 3.8], [-3.6, 3], [-4.6, 1.5], [-3.8, 2.7], [-1, 2.6],
  [1.8, 1.7], [0.8, -0.3], [-1.4, -1.6], [0.4, -1.2], [2.4, -2.2],
];
const STOPS = [0, 3, 6, 8, 10];
// t: target kamera, r: jarak, th/ph: sudut kamera per zona (01..05).
const STAGES: Stage[] = [
  { t: [0, 1, 0], r: 24, th: 0.22, ph: 1.16 },
  { t: [-3.2, 1.5, 0.8], r: 13.5, th: -0.42, ph: 1.13 },
  { t: [3.2, 1.6, 0.8], r: 13.5, th: 0.42, ph: 1.13 },
  { t: [-1.8, 1.9, -3], r: 13.5, th: -0.14, ph: 1.02 },
  { t: [2.5, 1.9, -3], r: 13.5, th: 0.18, ph: 1.05 },
];
export const ZONE_COUNT = STAGES.length;

// Titik jangkar 3D untuk micro callout tiap zona (sedikit di atas/samping objek).
const CALLOUT_ANCHORS: Vec3[] = [
  [1.5, 3.65, 5.0],
  [-4.2, 3.1, -0.2],
  [3.8, 3.15, 0.6],
  [-2.0, 3.2, -3.4],
  [2.8, 3.55, -3.9],
];
const CALLOUT_RADIUS = 0.085;
const SCROLL_DAMPING = 0.08;

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;

export class ImmersionSceneController {
  private readonly container: HTMLElement;
  private readonly opts: ImmersionSceneOptions;
  private readonly canvas: HTMLCanvasElement;
  private readonly reduced: boolean;
  private readonly abort = new AbortController();
  private readonly loop = (now: number) => this.frame(now);

  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(38, 1, 0.5, 200);
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly mats = new Map<string, THREE.Material>();
  private readonly texs = new Set<THREE.Texture>();
  private readonly anim: Array<(t: number) => void> = [];
  private readonly o = new THREE.Object3D();
  private readonly tv = new THREE.Vector3();
  private readonly pv = new THREE.Vector3();
  private readonly stageTarget = new THREE.Vector3();
  private readonly calloutAnchors = CALLOUT_ANCHORS.map((p) => new THREE.Vector3(...p));

  private curve!: THREE.CatmullRomCurve3;
  private len = 1;
  private stops: number[] = [];

  private hero!: THREE.Group;
  private body!: THREE.Group;
  private head!: THREE.Group;
  private arms: THREE.Group[] = [];
  private legs: THREE.Group[] = [];
  private charm!: THREE.Group;
  private gem!: THREE.Mesh;

  // Live Streak counter & animated bars (Zona 05)
  private streakCtx: CanvasRenderingContext2D | null = null;
  private streakTex: THREE.CanvasTexture | null = null;
  private streakBars: Array<{ mesh: THREE.Mesh; fullH: number; delay: number }> = [];
  private lastRenderedStreakDay = -1;

  // Dynamic theme handles (updated in-place without recreating WebGL context)
  private hemiLight: THREE.HemisphereLight | null = null;
  private sunLight: THREE.DirectionalLight | null = null;
  private accentLamp: THREE.PointLight | null = null;
  private starMat: THREE.MeshBasicMaterial | null = null;
  private fenceGlowMat: THREE.MeshBasicMaterial | null = null;
  private toriiAccentMat: THREE.MeshLambertMaterial | null = null;
  private toriiPillarMat: THREE.MeshLambertMaterial | null = null;
  private pathTubeMat: THREE.MeshBasicMaterial | null = null;
  private altarRingMat: THREE.MeshLambertMaterial | null = null;
  private screenFrameMat: THREE.MeshLambertMaterial | null = null;
  private gemMat: THREE.MeshBasicMaterial | null = null;
  private waveMats: THREE.MeshBasicMaterial[] = [];
  private streakBarMats: THREE.MeshBasicMaterial[] = [];
  private headphoneAccentMats: THREE.MeshLambertMaterial[] = [];
  private activeAccentStrongHex = '#1d6ce0';
  private activeAccentLightHex = '#7dd3fc';
  private activeIsDark = true;

  private cur: CameraState | null = null;
  private visible = true;
  private dead = false;
  private raf = 0;
  private prev = 0;
  private time = 0;
  private slow = 0;
  private frames = 0;
  private dpr = 1;
  private downgraded = false;
  private width = 1;
  private height = 1;
  private zoom = 1;

  // Scroll scrollytelling state (0..1)
  private targetProgress = 0;
  private currentProgress = 0;
  private activeZone = 0;
  private activeCallout: number | null = null;

  // Mouse parallax state (-1..1)
  private ptrTargetX = 0;
  private ptrTargetY = 0;
  private ptrCurX = 0;
  private ptrCurY = 0;

  // Karakter walk state
  private d = 0;
  private phase = 0;
  private face = STAGES[0].th;
  private walkBlend = 0;
  private seed = 11;

  constructor(container: HTMLElement, opts: ImmersionSceneOptions) {
    this.container = container;
    this.opts = opts;
    this.reduced = opts.reducedMotion;
    const initP = clamp(opts.initialProgress ?? 0, 0, 1);
    this.targetProgress = initP;
    this.currentProgress = initP;
    this.activeZone = this.progressToZone(initP);
    this.activeCallout = this.progressToCallout(initP);

    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', 'Diorama 3D pulau belajar bahasa Jepang Philia Tracker');
    canvas.setAttribute('role', 'img');
    Object.assign(canvas.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      display: 'block',
    });
    this.canvas = canvas;
  }

  /** Membangun renderer & scene. Melempar error bila WebGL tidak tersedia. */
  init(): void {
    this.container.appendChild(this.canvas);
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    renderer.shadowMap.enabled = false;
    renderer.setClearColor(0x000000, 0);
    this.renderer = renderer;
    const initW = this.container.clientWidth || window.innerWidth || 1280;
    this.dpr = Math.min(window.devicePixelRatio || 1, initW >= 1024 ? 1.25 : 2);
    renderer.setPixelRatio(this.dpr);

    // Biarkan latar transparan agar bintang & pulau menyatu mulus di atas kanvas Deep Navy halaman.
    this.scene.background = null;

    this.canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        this.opts.onContextLost?.();
      },
      { signal: this.abort.signal }
    );

    // Pencahayaan: hemisphere, key sun, warm lamp & accent lamp (diperbarui lewat applyTheme).
    this.hemiLight = new THREE.HemisphereLight('#EAF4FF', '#B8CBE0', 1.2);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE.DirectionalLight('#ffe9c7', 1.6);
    this.sunLight.position.set(6, 12, 9);
    this.scene.add(this.sunLight);
    const warmLamp = new THREE.PointLight('#FFE4A8', 18, 11, 1.6);
    warmLamp.position.set(-3, 2.4, 1.6);
    this.scene.add(warmLamp);
    this.accentLamp = new THREE.PointLight('#38BDF8', 20, 11, 1.6);
    this.accentLamp.position.set(2.8, 3, -2);
    this.scene.add(this.accentLamp);
    this.scene.fog = new THREE.Fog('#07111c', 36, 98);

    this.buildIsland();
    this.buildStations();
    this.buildNature();
    this.buildPath();
    this.buildChibi();

    const s = this.sampleStage(this.currentProgress);
    this.cur = { t: s.t.clone(), r: s.r, th: s.th, ph: s.ph };
    this.resize();
    this.opts.onZoneChange?.(this.activeZone);
    this.opts.onCalloutChange?.(this.activeCallout);
  }

  /* ========== API publik ========== */

  /** t = 0..1 dari posisi scroll dalam track scrollytelling. */
  setScrollProgress(t: number): void {
    const v = clamp(Number.isFinite(t) ? t : 0, 0, 1);
    if (Math.abs(v - this.targetProgress) < 0.0001) return;
    this.targetProgress = v;
    this.wake();
  }

  /** x, y ternormalisasi [-1..1] dari pointermove untuk mouse parallax tipis. */
  setPointerOffset(x: number, y: number): void {
    if (this.reduced) return;
    this.ptrTargetX = clamp(Number.isFinite(x) ? x : 0, -1, 1);
    this.ptrTargetY = clamp(Number.isFinite(y) ? y : 0, -1, 1);
    this.wake();
  }

  /** Hentikan render saat canvas di luar layar untuk menghemat baterai/GPU. */
  setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible) {
      this.wake();
    } else if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }

  resize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h || !this.renderer) return;
    this.width = w;
    this.height = h;
    const maxDpr = this.downgraded ? 1 : w >= 1024 ? 1.25 : 2;
    const nextDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    if (nextDpr !== this.dpr) {
      this.dpr = nextDpr;
      this.renderer.setPixelRatio(nextDpr);
    }
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;

    // Offset frustum agar teks hero di kiri (desktop) atau atas (mobile) tidak menutupi pulau/karakter.
    if (w >= 1024) {
      this.camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
      this.zoom = Math.max(1, 1.12 / this.camera.aspect);
    } else {
      this.camera.setViewOffset(w, h, 0, -h * 0.17, w, h);
      this.zoom = Math.max(1.05, 0.95 / this.camera.aspect);
    }
    this.camera.updateProjectionMatrix();
    this.wake();
  }

  dispose(): void {
    if (this.dead) return;
    this.dead = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.abort.abort();
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
    });
    this.geos.forEach((g) => g.dispose());
    this.mats.forEach((m) => m.dispose());
    this.texs.forEach((t) => t.dispose());
    this.geos.clear();
    this.mats.clear();
    this.texs.clear();
    this.anim.length = 0;
    this.scene.clear();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    this.canvas.remove();
  }

  /* ========== helper geometry & material (dipakai bersama) ========== */

  private progressToZone(progress: number): number {
    return clamp(Math.round(progress * (ZONE_COUNT - 1)), 0, ZONE_COUNT - 1);
  }

  private progressToCallout(progress: number): number | null {
    const nearest = this.progressToZone(progress);
    const center = nearest / (ZONE_COUNT - 1);
    return Math.abs(progress - center) <= CALLOUT_RADIUS ? nearest : null;
  }

  private progressToDistance(progress: number): number {
    const seg = clamp(progress, 0, 1) * (ZONE_COUNT - 1);
    const i = Math.min(Math.floor(seg), ZONE_COUNT - 2);
    const f = seg - i;
    return lerp(this.stops[i], this.stops[i + 1], f);
  }

  private sampleStage(progress: number): { t: THREE.Vector3; r: number; th: number; ph: number } {
    const seg = clamp(progress, 0, 1) * (ZONE_COUNT - 1);
    const i = Math.min(Math.floor(seg), ZONE_COUNT - 2);
    const rawF = seg - i;
    // Smoothstep halus antar zona agar kamera tenang saat berada dekat tiap titik zona.
    const f = rawF * rawF * (3 - 2 * rawF);
    const a = STAGES[i];
    const b = STAGES[i + 1];
    this.stageTarget.set(
      lerp(a.t[0], b.t[0], f),
      lerp(a.t[1], b.t[1], f),
      lerp(a.t[2], b.t[2], f)
    );
    return {
      t: this.stageTarget,
      r: lerp(a.r, b.r, f),
      th: lerp(a.th, b.th, f),
      ph: lerp(a.ph, b.ph, f),
    };
  }

  private geo<G extends THREE.BufferGeometry>(key: string, make: () => G): G {
    let g = this.geos.get(key);
    if (!g) {
      g = make();
      this.geos.set(key, g);
    }
    return g as G;
  }

  private unit(key: UnitKey): THREE.BufferGeometry {
    return this.geo(key, () => {
      switch (key) {
        case 'box':
          return new THREE.BoxGeometry(1, 1, 1);
        case 'cyl':
          return new THREE.CylinderGeometry(1, 1, 1, 28);
        case 'ico':
          return new THREE.IcosahedronGeometry(1, 0);
        case 'rock': {
          const g = new THREE.ConeGeometry(1, 1, 9).toNonIndexed();
          g.computeVertexNormals();
          return g;
        }
        case 'sph':
          return new THREE.SphereGeometry(1, 20, 14);
        case 'plane':
          return new THREE.PlaneGeometry(1, 1);
        case 'dot':
          return new THREE.CircleGeometry(1, 5);
      }
    });
  }

  private mat(color: string, basic = false, extra?: THREE.MaterialParameters): THREE.Material {
    const key = `${color}|${basic}|${extra ? JSON.stringify(extra) : ''}`;
    let m = this.mats.get(key);
    if (!m) {
      m = basic
        ? new THREE.MeshBasicMaterial({ color, ...extra })
        : new THREE.MeshLambertMaterial({ color, ...extra });
      this.mats.set(key, m);
    }
    return m;
  }

  private tex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    if (!g) throw new Error('Canvas 2D tidak tersedia untuk tekstur scene.');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.texs.add(t);
    return t;
  }

  private textured(t: THREE.Texture, opacity = 1): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({
      map: t,
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mats.set(t.uuid, m);
    return m;
  }

  private mesh(
    g: THREE.BufferGeometry,
    m: THREE.Material,
    p: Vec3,
    s: Vec3 = [1, 1, 1],
    parent: THREE.Object3D = this.scene
  ): THREE.Mesh {
    const o = new THREE.Mesh(g, m);
    o.position.set(...p);
    o.scale.set(...s);
    parent.add(o);
    return o;
  }

  private box(c: string, p: Vec3, s: Vec3, parent?: THREE.Object3D): THREE.Mesh {
    return this.mesh(this.unit('box'), this.mat(c), p, s, parent);
  }

  private cyl(c: string, p: Vec3, r: number, h: number, parent?: THREE.Object3D): THREE.Mesh {
    return this.mesh(this.unit('cyl'), this.mat(c), p, [r, h, r], parent);
  }

  private inst(
    g: THREE.BufferGeometry,
    m: THREE.Material,
    list: InstanceSpec[],
    parent: THREE.Object3D = this.scene
  ): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(g, m, list.length);
    const o = this.o;
    const col = new THREE.Color();
    list.forEach(([x, y, z, a, b, c, ry = 0, cl], i) => {
      o.position.set(x, y, z);
      o.scale.set(a, b, c);
      o.rotation.set(0, ry, 0);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
      if (cl) im.setColorAt(i, col.set(cl));
    });
    parent.add(im);
    return im;
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /* ========== pulau, torii, pagar, bintang ========== */

  private buildIsland(): void {
    this.cyl('#2b4a55', [0, -0.3, 0], 7, 0.6);
    this.cyl('#8d93ab', [0, -0.72, 0], 6.8, 0.25);
    this.mesh(this.unit('rock'), this.mat('#2a2f4d'), [0, -3.35, 0], [6.6, 5, 6.6]).rotation.x = Math.PI;
    const rockPos: Vec3[] = [[-9, -1.5, -2], [9.2, -0.6, -3], [7.5, -3, 4]];
    const rocks = rockPos.map((p) => this.mesh(this.unit('ico'), this.mat('#343a5e'), p, [0.8, 0.55, 0.8]));
    this.anim.push((t) =>
      rocks.forEach((r, i) => {
        r.position.y = rockPos[i][1] + Math.sin(t + i * 2) * 0.12;
      })
    );
    this.inst(
      this.unit('cyl'),
      this.mat('#a9aec4'),
      Array.from({ length: 8 }, (_, i): InstanceSpec => [Math.sin(i * 1.7) * 0.18, 0.03, 6 - i * 0.75, 0.38, 0.06, 0.3])
    );
    // Pagar di tepi belakang.
    const posts = Array.from({ length: 34 }, (_, i): InstanceSpec => {
      const a = Math.PI * 0.55 + (i / 33) * Math.PI * 0.9;
      return [Math.sin(a) * 6.7, 0.35, Math.cos(a) * 6.7, 0.12, 0.7, 0.12, a];
    });
    this.inst(this.unit('box'), this.mat('#38456b'), posts);
    this.fenceGlowMat = new THREE.MeshBasicMaterial({ color: '#56CCF7' });
    this.mats.set('theme-fence-glow', this.fenceGlowMat);
    this.inst(
      this.unit('box'),
      this.fenceGlowMat,
      posts.map(([x, , z, , , , a]): InstanceSpec => [x, 0.74, z, 0.62, 0.05, 0.08, a])
    );
    this.starMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 });
    this.mats.set('theme-stars', this.starMat);
    this.inst(
      this.unit('ico'),
      this.starMat,
      Array.from({ length: 240 }, (): InstanceSpec => {
        const a = this.rnd() * 6.283;
        const y = this.rnd() * 55 - 18;
        const s = 0.04 + this.rnd() * 0.08;
        return [Math.sin(a) * 70, y, Math.cos(a) * 70, s, s, s];
      })
    );
    // Torii modern.
    this.toriiPillarMat = new THREE.MeshLambertMaterial({ color: '#1D6CE0' });
    this.mats.set('theme-torii-pillar', this.toriiPillarMat);
    this.toriiAccentMat = new THREE.MeshLambertMaterial({ color: '#38BDF8' });
    this.mats.set('theme-torii-accent', this.toriiAccentMat);
    for (const x of [-1.7, 1.7]) {
      this.mesh(this.unit('cyl'), this.toriiPillarMat, [x, 1.6, 5], [0.14, 3.2, 0.14]);
      this.cyl('#202842', [x, 0.15, 5], 0.24, 0.3);
    }
    this.mesh(this.unit('box'), this.toriiAccentMat, [0, 3.3, 5], [4.6, 0.2, 0.34]);
    this.mesh(this.unit('box'), this.toriiPillarMat, [0, 2.75, 5], [3.8, 0.14, 0.2]);
  }

  /* ========== stasiun: reading, listening, vocab, streak ========== */

  private buildStations(): void {
    const W = '#8a6247';
    const D = '#202842';
    // Reading: rak terbuka + meja lentera.
    for (const x of [-5.4, -3.2]) this.box(W, [x, 1.3, -0.2], [0.12, 2.6, 0.55]);
    for (const y of [0.2, 1, 1.8, 2.6]) this.box(W, [-4.3, y, -0.2], [2.3, 0.1, 0.55]);
    const pal = ['#38BDF8', '#e58b87', '#FFE4A8', '#e8e4da', '#a58bc2'];
    const books: InstanceSpec[] = [];
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < 12; i++) {
        const h = 0.45 + this.rnd() * 0.22;
        books.push([-5.22 + i * 0.165, 0.25 + r * 0.8 + h / 2, -0.2, 0.12, h, 0.34, 0, pal[(i + r * 2) % 5]]);
      }
    }
    this.inst(this.unit('box'), this.mat('#ffffff'), books);
    this.box(W, [-3, 0.75, 1.4], [1.9, 0.12, 1]);
    for (const x of [-3.8, -2.2]) this.box(D, [x, 0.37, 1.4], [0.12, 0.74, 0.8]);
    for (const x of [-3.28, -2.78]) {
      this.box('#f2efe6', [x, 0.83, 1.5], [0.48, 0.04, 0.6]).rotation.z = x < -3 ? -0.08 : 0.08;
    }
    this.mesh(this.unit('cyl'), this.mat('#FFE4A8', true), [-3.75, 1.1, 1.15], [0.18, 0.4, 0.18]);
    for (const y of [0.86, 1.34]) this.cyl(D, [-3.75, y, 1.15], 0.23, 0.08);

    // Listening: headphone raksasa + gelombang suara.
    this.cyl('#38456b', [3.8, 0.15, 0.6], 1.5, 0.3);
    this.cyl(D, [3.8, 0.9, 0.6], 0.09, 1.3);
    this.mesh(this.geo('band', () => new THREE.TorusGeometry(0.95, 0.11, 8, 28, Math.PI)), this.mat('#e8e4da'), [3.8, 1.9, 0.6]);
    const cupMat = new THREE.MeshLambertMaterial({ color: '#1D6CE0' });
    const cupRingMat = new THREE.MeshLambertMaterial({ color: '#56CCF7' });
    this.mats.set('theme-hp-cup', cupMat);
    this.mats.set('theme-hp-ring', cupRingMat);
    this.headphoneAccentMats = [cupMat, cupRingMat];
    for (const x of [2.85, 4.75]) {
      this.mesh(this.unit('cyl'), cupMat, [x, 1.75, 0.6], [0.46, 0.34, 0.46]).rotation.z = Math.PI / 2;
      this.mesh(this.unit('cyl'), cupRingMat, [x + (x < 3.8 ? -0.2 : 0.2), 1.75, 0.6], [0.27, 0.06, 0.27]).rotation.z = Math.PI / 2;
    }
    const rg = this.geo('wave', () => new THREE.RingGeometry(0.96, 1, 40));
    const waveMats = [0, 1, 2].map((i) => {
      const m = new THREE.MeshBasicMaterial({ color: '#56CCF7', transparent: true, depthWrite: false, side: THREE.DoubleSide });
      this.mats.set(`wave-${i}`, m);
      return m;
    });
    this.waveMats = waveMats;
    const waves = waveMats.map((m) => this.mesh(rg, m, [3.8, 1.75, 0.5]));
    const pulse = (t: number) =>
      waves.forEach((w, i) => {
        const p = (t * 0.35 + i / 3) % 1;
        w.scale.setScalar(0.4 + p * 1.5);
        waveMats[i].opacity = (1 - p) * 0.7;
      });
    pulse(0.4);
    this.anim.push(pulse);

    // Vocab: altar + kartu FSRS melayang.
    this.cyl('#38456b', [-2, 0.25, -3.4], 1.3, 0.5);
    this.altarRingMat = new THREE.MeshLambertMaterial({ color: '#56CCF7' });
    this.mats.set('theme-altar-ring', this.altarRingMat);
    this.mesh(this.unit('cyl'), this.altarRingMat, [-2, 0.53, -3.4], [0.9, 0.05, 0.9]);
    const words: Array<[string, string]> = [['読', 'membaca'], ['聴', 'mendengar'], ['語', 'bahasa'], ['書', 'menulis']];
    const faces = words.map(([k, s]) =>
      this.textured(
        this.tex(256, 340, (g) => {
          g.fillStyle = '#f2f5fa';
          g.fillRect(0, 0, 256, 340);
          g.strokeStyle = '#38BDF8';
          g.lineWidth = 14;
          g.strokeRect(7, 7, 242, 326);
          g.fillStyle = '#101d35';
          g.textAlign = 'center';
          g.font = '700 140px "Noto Sans JP",sans-serif';
          g.fillText(k, 128, 200);
          g.font = '700 30px sans-serif';
          g.fillText(s, 128, 285);
        })
      )
    );
    const cards = faces.map((m) => this.mesh(this.unit('plane'), m, [0, 0, 0], [0.75, 1, 1]));
    const orbit = (t: number) =>
      cards.forEach((c, i) => {
        const a = t * 0.3 + (i * Math.PI) / 2;
        c.position.set(-2 + Math.cos(a) * 1.4, 2 + Math.sin(t * 1.4 + i * 2) * 0.2, -3.4 + Math.sin(a) * 0.8);
        c.rotation.y = Math.cos(a) * -0.35;
      });
    orbit(0);
    this.anim.push(orbit);

    // Streak: layar grafik live mengikuti scrollProgress (0 -> 180 hari).
    const screenW = 3.25;
    const screenH = 2.05;
    const screenX = 2.8;
    const screenY = 2.2;
    const chartCanvas = document.createElement('canvas');
    chartCanvas.width = 640;
    chartCanvas.height = 400;
    const chartCtx = chartCanvas.getContext('2d');
    if (chartCtx) {
      this.streakCtx = chartCtx;
      const chartTex = new THREE.CanvasTexture(chartCanvas);
      chartTex.colorSpace = THREE.SRGBColorSpace;
      this.texs.add(chartTex);
      this.streakTex = chartTex;
      this.mesh(this.unit('plane'), this.textured(chartTex), [screenX, screenY, -3.83], [screenW, screenH, 1]);
    }
    this.screenFrameMat = new THREE.MeshLambertMaterial({ color: '#56CCF7' });
    this.mats.set('theme-screen-frame', this.screenFrameMat);
    this.mesh(this.unit('box'), this.screenFrameMat, [screenX, screenY, -3.9], [3.4, 2.2, 0.1]);
    for (const x of [1.6, 4]) this.box(D, [x, 0.55, -3.9], [0.14, 1.1, 0.14]);

    // Batang grafik dipisahkan sebagai mesh 3D ringan agar scale.y tumbuh tanpa redraw canvas.
    const barGeo = this.geo('streakBar', () => {
      const g = new THREE.PlaneGeometry(1, 1);
      g.translate(0, 0.5, 0);
      return g;
    });
    const baseY = screenY + (0.5 - 360 / 400) * screenH;
    const barHeights = [80, 120, 100, 170, 150, 220, 260];
    this.streakBarMats = [];
    this.streakBars = barHeights.map((h, i) => {
      const xCenter = 40 + i * 82 + 27;
      const bx = screenX + (xCenter / 640 - 0.5) * screenW;
      const bw = (54 / 640) * screenW;
      const fullH = (h / 400) * screenH;
      const mat = new THREE.MeshBasicMaterial({ color: i > 4 ? '#56CCF7' : '#1D6CE0' });
      this.mats.set(`theme-streak-bar-${i}`, mat);
      this.streakBarMats.push(mat);
      const mesh = this.mesh(barGeo, mat, [bx, baseY, -3.815], [bw, fullH * 0.04, 1]);
      return { mesh, fullH, delay: i * 0.06 };
    });
    this.updateStreakDisplay(this.currentProgress);
  }

  /* ========== sakura & kelopak (tanpa mutasi needsUpdate di RAF loop) ========== */

  private buildNature(): void {
    const trunks: InstanceSpec[] = [];
    const bloom: InstanceSpec[] = [];
    const trees: Vec3[] = [[-5.6, -2.8, 1.3], [5.8, -1.2, 1.1], [-5.2, 3.4, 0.85], [0.4, -5.7, 1.2]];
    for (const [x, z, s] of trees) {
      trunks.push([x, 0.9 * s, z, 0.16 * s, 1.8 * s, 0.16 * s]);
      const blobs: Array<[number, number, number, number]> = [[0, 2.2, 0, 0.85], [0.65, 1.85, 0.2, 0.6], [-0.6, 1.9, -0.1, 0.65], [0.1, 2.75, 0, 0.55]];
      blobs.forEach(([a, b, c, r], i) =>
        bloom.push([x + a * s, b * s, z + c * s, r * s, r * s * 0.8, r * s, i, i % 2 ? '#e3a6c4' : '#b886b4'])
      );
    }
    this.inst(this.unit('cyl'), this.mat('#4a3440'), trunks);
    this.inst(this.unit('ico'), this.mat('#ffffff'), bloom);

    // 4 lapis InstancedMesh kelopak (~40 kelopak total) yang digerakkan lewat transform Group.
    const petalMat = this.mat('#f0bdd5', true, { side: THREE.DoubleSide });
    const layers = [0, 1, 2, 3].map((layerIdx) => {
      const g = new THREE.Group();
      this.scene.add(g);
      const specs = Array.from({ length: 10 }, (): InstanceSpec => [
        this.rnd() * 14 - 7,
        this.rnd() * 6,
        this.rnd() * 14 - 7,
        0.075,
        0.055,
        0.075,
        this.rnd() * Math.PI * 2,
      ]);
      this.inst(this.unit('dot'), petalMat, specs, g);
      return { g, phase: layerIdx * 1.57, speed: 0.32 + layerIdx * 0.05 };
    });

    this.anim.push((t) => {
      layers.forEach(({ g, phase, speed }, i) => {
        const drop = ((t * speed + i * 1.5) % 6);
        g.position.set(Math.sin(t * 0.8 + phase) * 0.45, 3 - drop * 0.65, Math.cos(t * 0.6 + phase) * 0.35);
        g.rotation.y = t * 0.08 * (i % 2 ? 1 : -1);
      });
    });
  }

  /* ========== jalur cahaya biru ========== */

  private buildPath(): void {
    this.curve = new THREE.CatmullRomCurve3(
      WAY.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal'
    );
    const L = this.curve.getLengths(200);
    this.len = L[200];
    this.stops = STOPS.map((i) => L[(i * 200) / (WAY.length - 1)]);
    this.pathTubeMat = new THREE.MeshBasicMaterial({ color: '#38BDF8' });
    this.mats.set('theme-path-tube', this.pathTubeMat);
    this.mesh(this.geo('line', () => new THREE.TubeGeometry(this.curve, 200, 0.035, 5)), this.pathTubeMat, [0, 0.08, 0]);
  }

  /* ========== karakter chibi + ransel ========== */

  private buildChibi(): void {
    const PI = Math.PI;
    const HAIR = '#DEC09E';
    const NAVY = '#233552';
    const MINT = '#84C7BC';
    const WHITE = '#F4F5FA';
    const GOLD = '#D9A434';
    const YEL = '#E8B931';
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

    // Kulit porselen cerah: emissive menjaga wajah/leher/tangan selalu bersih & terang.
    const skin = new THREE.MeshStandardMaterial({
      color: '#FFF1E8',
      emissive: '#FFE4D6',
      emissiveIntensity: 0.45,
      roughness: 0.85,
      metalness: 0,
    });
    this.mats.set('skin', skin);

    const std = (c: string, rough = 0.72, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial => {
      const k = `std|${c}|${rough}|${side}`;
      let m = this.mats.get(k) as THREE.MeshStandardMaterial | undefined;
      if (!m) {
        m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0.02, side });
        this.mats.set(k, m);
      }
      return m;
    };
    const grp = (par: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      par.add(g);
      return g;
    };
    const add = (
      par: THREE.Object3D,
      g: THREE.BufferGeometry,
      m: string | THREE.Material,
      pos: Vec3 = [0, 0, 0],
      sc: Vec3 = [1, 1, 1],
      rot?: Rot3
    ): THREE.Mesh => {
      const o = this.mesh(g, typeof m === 'string' ? std(m) : m, pos, sc, par);
      o.castShadow = false;
      if (rot) o.rotation.set(...rot);
      return o;
    };
    const S = this.unit('sph');
    const BX = this.unit('box');
    const cylG = (k: string, a: number, b: number, h: number) => this.geo(k, () => new THREE.CylinderGeometry(a, b, h, 24));
    const torG = (k: string, r: number, t: number) => this.geo(k, () => new THREE.TorusGeometry(r, t, 8, 48));
    const latheG = (k: string, pts: Array<[number, number]>, st = 0, len = PI * 2) =>
      this.geo(k, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48, st, len));

    const root = grp(this.scene);
    root.rotation.order = 'YXZ';
    this.hero = root;
    const body = grp(root);
    this.body = body;
    const head = grp(body, 0, 1.18, 0);
    this.head = head;
    const C = 0.45;
    const RX = 0.47;
    const RY = 0.49;
    const RZ = 0.45;

    // Fill light lembut tanpa bayangan dari depan-bawah yang mengikuti karakter.
    const fill = new THREE.PointLight('#FFF6EE', 0.6, 3.2, 1.2);
    fill.position.set(0, 1.25, 1.1);
    root.add(fill);

    /* kepala & wajah */
    add(body, cylG('neck', 0.09, 0.1, 0.14), skin, [0, 1.22, 0]);
    add(head, S, skin, [0, C, 0], [RX, RY, RZ]);
    const faceTex = this.tex(512, 512, (g) => {
      const E = (c: string | CanvasGradient, x: number, y: number, a: number, b: number) => {
        g.fillStyle = c;
        g.beginPath();
        g.ellipse(x, y, a, b, 0, 0, 7);
        g.fill();
      };
      const path = (c: string, w: number, f: () => void) => {
        g.strokeStyle = c;
        g.lineWidth = w;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        f();
        g.stroke();
      };
      const eyes: Array<[number, number]> = [[150, -1], [362, 1]];
      for (const [x, d] of eyes) {
        E('#fff', x, 295, 40, 59);
        const q = g.createLinearGradient(0, 242, 0, 355);
        q.addColorStop(0, '#4d290c');
        q.addColorStop(0.35, '#9A5B1F');
        q.addColorStop(1, '#E09F3E');
        E(q, x, 298, 35, 56);
        E('#3a1f0d', x, 294, 15, 26);
        E('#ffd58a', x, 335, 20, 11);
        E('#fff', x - 13, 268, 13, 17);
        E('#fff', x + 15, 327, 6, 8);
        path('#3b2317', 13, () => {
          g.moveTo(x - d * 40, 258);
          g.bezierCurveTo(x - d * 22, 225, x + d * 32, 222, x + d * 46, 268);
        });
        path('#a07a5c', 5, () => {
          g.moveTo(x - 30, 207);
          g.quadraticCurveTo(x, 195, x + 30, 207);
        });
        const b = g.createRadialGradient(x + d * 26, 388, 2, x + d * 26, 388, 42);
        b.addColorStop(0, '#F6B0B0d9');
        b.addColorStop(0.55, '#F6B0B088');
        b.addColorStop(1, '#F6B0B000');
        E(b, x + d * 26, 388, 42, 26);
        path('#1c1b22', 7, () => {
          g.moveTo(x + d * 62, 292);
          g.bezierCurveTo(x + d * 62, 360, x + d * 52, 374, x + d * 22, 375);
          g.lineTo(x - d * 22, 373);
          g.quadraticCurveTo(x - d * 48, 368, x - d * 46, 318);
        });
        path('#1c1b22', 13, () => {
          g.moveTo(x + d * 56, 292);
          g.lineTo(x + d * 74, 286);
        });
      }
      path('#1c1b22', 6, () => {
        g.moveTo(196, 328);
        g.quadraticCurveTo(256, 308, 316, 328);
      });
      g.beginPath();
      g.moveTo(226, 400);
      g.lineTo(286, 400);
      g.bezierCurveTo(283, 458, 229, 458, 226, 400);
      g.fillStyle = '#e9777f';
      g.fill();
      g.save();
      g.clip();
      g.fillStyle = '#fff';
      g.fillRect(220, 398, 72, 10);
      E('#f6a9a4', 256, 445, 22, 14);
      g.restore();
      path('#8c3b36', 4, () => {
        g.moveTo(226, 400);
        g.lineTo(286, 400);
        g.bezierCurveTo(283, 458, 229, 458, 226, 400);
      });
    });
    add(
      head,
      this.geo('face', () => new THREE.SphereGeometry(1, 40, 32, PI / 2 - 0.95, 1.9, PI / 2 - 0.75, 1.5)),
      this.textured(faceTex),
      [0, C, 0],
      [RX * 1.006, RY * 1.006, RZ * 1.006]
    );

    /* rambut & baret putih tanpa pentil */
    const hm = std(HAIR, 0.72, THREE.DoubleSide);
    const strand = (a: number, t0: number, t1: number, w: number, drift = 0, lift = 1.05) =>
      add(
        head,
        this.geo(`h${a},${t0},${t1},${w}`, () => {
          const p: number[] = [];
          const ix: number[] = [];
          for (let j = 0; j <= 10; j++) {
            const u = j / 10;
            const th = t0 + (t1 - t0) * u;
            const half = w * (1 - u ** 2.4) + 0.004;
            const k = lift + 0.035 * Math.sin(u * PI);
            for (const e of [-1, 0, 1]) {
              const az = a + drift * u * u + e * half;
              const r = k + (e ? 0 : 0.025);
              p.push(Math.sin(th) * Math.sin(az) * RX * r, Math.cos(th) * RY * r, Math.sin(th) * Math.cos(az) * RZ * r);
            }
            if (j < 10) {
              const n = j * 3;
              for (const i of [n, n + 1]) ix.push(i, i + 3, i + 1, i + 1, i + 3, i + 4);
            }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
          g.setIndex(ix);
          g.computeVertexNormals();
          return g;
        }),
        hm,
        [0, C, 0]
      );
    add(head, this.geo('hairBack', () => new THREE.SphereGeometry(1, 36, 24, PI / 2 + 1.1, PI * 2 - 2.2, 0, PI * 0.73)), hm, [0, C, 0], [RX * 1.07, RY * 1.06, RZ * 1.09]);
    add(head, this.geo('hairTop', () => new THREE.SphereGeometry(1, 36, 10, 0, PI * 2, 0, PI * 0.23)), hm, [0, C, 0], [RX * 1.055, RY * 1.055, RZ * 1.055]);
    add(head, this.geo('fringe', () => new THREE.SphereGeometry(1, 30, 12, PI / 2 - 1, 2, 0, 1.14)), hm, [0, C, 0], [RX * 1.045, RY * 1.045, RZ * 1.045]);
    const fringeStrands: Array<[number, number, number]> = [
      [-0.82, 1.42, -0.06], [-0.56, 1.34, 0.02], [-0.31, 1.27, 0.07], [-0.06, 1.33, 0.09],
      [0.2, 1.25, 0.05], [0.46, 1.33, 0.04], [0.74, 1.42, 0.07],
    ];
    fringeStrands.forEach(([a, end, d], i) => strand(a, 0.25, end, 0.25, d, 1.055 + (i % 2) * 0.012));
    for (const e of [-1, 1]) {
      strand(e * 1.02, 0.45, 2.3, 0.17, -e * 0.12, 1.08);
      strand(e * 1.38, 0.5, 2.15, 0.25, 0, 1.07);
    }
    for (const a of [2, 2.55, PI, 3.73, 4.28]) strand(a, 0.9, 2.38, 0.32, 0, 1.075);
    const tail = grp(head, 0.41, 0.17, -0.2);
    tail.rotation.z = 0.35;
    add(tail, torG('tie', 0.055, 0.024), '#E6B83A', [0, 0, 0], [1, 1, 1], [PI / 2, 0, 0]);
    add(tail, S, hm, [0.01, -0.11, 0], [0.085, 0.12, 0.07]);
    add(tail, this.geo('lock', () => new THREE.ConeGeometry(0.08, 0.17, 16)), hm, [0.01, -0.24, 0], [1, 1, 0.8], [PI, 0, 0]);
    const beret = grp(head, 0, 0.86, -0.07);
    beret.rotation.set(-0.22, 0, -0.14);
    add(beret, latheG('beret', [[0.36, -0.09], [0.47, -0.07], [0.54, 0], [0.5, 0.08], [0.33, 0.16], [0, 0.19]]), std('#F4F5F8', 0.72, THREE.DoubleSide));

    /* capelet biru navy, list mint, kerah, pita kuning, kancing, teks 愛間 */
    add(body, latheG('cape', [[0.36, 0.86], [0.33, 0.95], [0.27, 1.1], [0.19, 1.2], [0.12, 1.25]]), std(NAVY, 0.72, THREE.DoubleSide));
    add(body, latheG('trim', [[0.366, 0.854], [0.348, 0.912]]), std(MINT, 0.72, THREE.DoubleSide));
    add(body, latheG('collar', [[0.218, 1.188], [0.172, 1.24], [0.108, 1.278]], 0.25, PI * 2 - 0.5), std(NAVY, 0.6, THREE.DoubleSide), [0, 0.008, 0]);
    add(body, S, YEL, [0, 1.15, 0.254], [0.03, 0.03, 0.024]);
    for (const e of [-1, 1]) {
      add(body, torG('loop', 0.044, 0.01), YEL, [e * 0.058, 1.145, 0.262], [1.25, 0.75, 1], [-0.5, 0, e * 0.45]);
      add(body, BX, YEL, [e * 0.032, 1.065, 0.302], [0.016, 0.14, 0.01], [-0.48, 0, e * 0.26]);
    }
    const buttons: Array<[number, number]> = [[1.19, 0.212], [1.04, 0.308], [0.94, 0.346]];
    for (const [y, z] of buttons) add(body, S, std(GOLD, 0.4), [0, y, z], [0.022, 0.022, 0.014]);
    const kanji = this.tex(128, 256, (g) => {
      g.fillStyle = '#DCE8EE';
      g.font = '700 100px "Noto Sans JP",sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('愛', 64, 68);
      g.fillText('間', 64, 184);
    });
    add(body, latheG('kanji', [[0.357, 0.915], [0.335, 0.97], [0.303, 1.04], [0.268, 1.11]], 0.55, 0.46), this.textured(kanji));

    /* rok lipit & baju dalam */
    add(body, cylG('torso', 0.12, 0.16, 0.4), WHITE, [0, 0.99, 0]);
    body.position.y = 0.08;
    add(
      body,
      this.geo('skirt', () => {
        const g = new THREE.CylinderGeometry(0.155, 0.31, 0.36, 40, 1, true);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const k = (i % 41) % 2 ? 1.09 : 0.97;
          p.setX(i, p.getX(i) * k);
          p.setZ(i, p.getZ(i) * k);
        }
        const n = g.toNonIndexed();
        g.dispose();
        n.computeVertexNormals();
        return n;
      }),
      std(WHITE, 0.72, THREE.DoubleSide),
      [0, 0.69, 0]
    );

    /* lengan & kaki */
    const limbArm = (e: number) => {
      const g = grp(body, e * 0.22, 1.13, 0);
      g.rotation.z = e * 0.36;
      add(g, latheG('sleeve', [[0.06, -0.47], [0.095, -0.44], [0.088, -0.32], [0.068, -0.15], [0.045, 0]]), std(WHITE, 0.72, THREE.DoubleSide));
      add(g, S, skin, [0, -0.49, 0], [0.056, 0.066, 0.05]);
      return g;
    };
    const limbLeg = (e: number) => {
      const g = grp(root, e * 0.095, 0.63, 0);
      add(g, cylG('stock', 0.072, 0.05, 0.55), '#3B2E2B', [0, -0.28, 0]);
      add(g, S, std('#1D2026', 0.25), [0, -0.568, 0.04], [0.082, 0.058, 0.135]);
      add(g, cylG('sole', 1, 1, 0.025), '#1D2026', [0, -0.6175, 0.04], [0.086, 1, 0.14]);
      add(g, torG('stitch', 1, 0.025), YEL, [0, -0.605, 0.04], [0.086, 0.14, 0.09], [PI / 2, 0, 0]);
      return g;
    };
    this.arms = [limbArm(-1), limbArm(1)];
    this.legs = [limbLeg(-1), limbLeg(1)];

    /* tas randoseru cokelat & gantungan bintang kuning */
    const rbox = (k: string, w: number, h: number, d: number, r: number) =>
      this.geo(k, () => {
        const s = new THREE.Shape();
        const x = -w / 2;
        const y = -h / 2;
        s.moveTo(x + r, y);
        s.lineTo(-x - r, y);
        s.quadraticCurveTo(-x, y, -x, y + r);
        s.lineTo(-x, -y - r);
        s.quadraticCurveTo(-x, -y, -x - r, -y);
        s.lineTo(x + r, -y);
        s.quadraticCurveTo(x, -y, x, -y - r);
        s.lineTo(x, y + r);
        s.quadraticCurveTo(x, y, x + r, y);
        const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3 });
        g.translate(0, 0, -d / 2);
        return g;
      });
    const bag = grp(body, 0, 0.99, -0.4);
    bag.rotation.x = 0.38;
    bag.scale.setScalar(0.92);
    add(bag, rbox('bag', 0.42, 0.36, 0.13, 0.08), std('#5C3A21', 0.55));
    add(bag, rbox('flap', 0.43, 0.23, 0.035, 0.09), std('#7A4B2A', 0.55), [0, 0.08, -0.09]);
    add(bag, BX, std(GOLD, 0.35), [0, -0.055, -0.135], [0.055, 0.065, 0.02]);
    const strapPts: Vec3[] = [[0.12, 1.11, -0.34], [0.135, 1.2, -0.2], [0.14, 1.235, 0], [0.135, 1.19, 0.17], [0.135, 1.09, 0.25], [0.15, 0.99, 0.3], [0.17, 0.92, 0.315]];
    for (const e of [-1, 1]) {
      add(
        body,
        this.geo(`strap${e}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts.map(([x, y, z]) => V(e * x, y, z))), 40, 0.016, 8)),
        std('#4A2E1A', 0.55)
      );
    }
    add(bag, BX, std('#4A2E1A', 0.55), [0.28, 0.06, 0], [0.16, 0.022, 0.022]);
    const charm = grp(bag, 0.36, 0.06, 0);
    this.charm = charm;
    add(charm, cylG('cord', 0.006, 0.006, 0.12), GOLD, [0, -0.06, 0]);
    add(
      charm,
      this.geo('star', () => {
        const h = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const a = (i * PI) / 5;
          const r = i % 2 ? 0.034 : 0.078;
          if (i) h.lineTo(Math.sin(a) * r, Math.cos(a) * r);
          else h.moveTo(Math.sin(a) * r, Math.cos(a) * r);
        }
        return new THREE.ExtrudeGeometry(h, { depth: 0.025, bevelEnabled: false });
      }),
      std(YEL, 0.4),
      [0, -0.18, -0.012]
    );

    /* bayangan blob statis, cincin & berlian */
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#050b14',
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.mats.set('blobShadow', shadowMat);
    const shadow = this.mesh(this.geo('blobShadow', () => new THREE.CircleGeometry(0.42, 24)), shadowMat, [0, 0.055, 0], [1, 1, 1], root);
    shadow.rotation.x = -PI / 2;
    this.gemMat = new THREE.MeshBasicMaterial({ color: '#56CCF7' });
    this.mats.set('theme-gem', this.gemMat);
    this.gem = this.mesh(this.geo('gem', () => new THREE.OctahedronGeometry(0.14)), this.gemMat, [0, 2.5, 0], [1, 1.3, 1], root);

    this.d = this.progressToDistance(this.currentProgress);
    this.phase = 0;
    this.face = STAGES[this.activeZone].th;
    this.updateHero(0, 0);
  }

  /** Update warna, cahaya, kabut, dan partikel saat tema berubah tanpa membuat ulang WebGL context. */
  applyTheme(theme: LandingThemeTokens): void {
    if (this.dead) return;
    this.activeAccentStrongHex = theme.accentStrong;
    this.activeAccentLightHex = theme.accentLight;
    this.activeIsDark = theme.isDark;

    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(theme.bgPage);
    }
    if (this.hemiLight) {
      this.hemiLight.color.set(theme.isDark ? '#EAF4FF' : '#FFFFFF');
      this.hemiLight.groundColor.set(theme.isDark ? '#B8CBE0' : theme.accentLight);
      this.hemiLight.intensity = theme.isDark ? 1.2 : 1.55;
    }
    if (this.sunLight) {
      this.sunLight.color.set(theme.isDark ? '#ffe9c7' : '#fff8ed');
      this.sunLight.intensity = theme.isDark ? 1.6 : 1.85;
    }
    if (this.accentLamp) {
      this.accentLamp.color.set(theme.accent);
      this.accentLamp.intensity = theme.isDark ? 20 : 12;
    }
    if (this.starMat) {
      this.starMat.color.set(theme.isDark ? '#ffffff' : theme.accent);
      this.starMat.opacity = theme.isDark ? 0.9 : 0.35;
    }
    this.fenceGlowMat?.color.set(theme.accentLight);
    this.toriiAccentMat?.color.set(theme.accent);
    this.toriiPillarMat?.color.set(theme.accentStrong);
    this.pathTubeMat?.color.set(theme.accent);
    this.altarRingMat?.color.set(theme.accentLight);
    this.screenFrameMat?.color.set(theme.accent);
    this.gemMat?.color.set(theme.accentLight);
    this.waveMats.forEach((m) => m.color.set(theme.accent));
    if (this.headphoneAccentMats[0]) this.headphoneAccentMats[0].color.set(theme.accentStrong);
    if (this.headphoneAccentMats[1]) this.headphoneAccentMats[1].color.set(theme.accentLight);
    this.streakBarMats.forEach((m, i) => {
      m.color.set(i > 4 ? theme.accentLight : theme.accent);
    });
    // Redraw streak screen canvas label color cleanly
    this.lastRenderedStreakDay = -1;
    this.updateStreakDisplay(this.currentProgress);
    this.wake();
  }

  /* ========== sinkronisasi karakter terhadap scroll ========== */

  private updateHero(dt: number, scrollDiff: number): void {
    const nextD = this.progressToDistance(this.currentProgress);
    const stepD = nextD - this.d;
    this.d = nextD;

    const scrollSpeed = Math.abs(scrollDiff);
    const targetBlend = this.reduced ? 0 : clamp(scrollSpeed * 28, 0, 1);
    const blendRate = dt ? 1 - Math.exp(-dt * 12) : 1;
    this.walkBlend += (targetBlend - this.walkBlend) * blendRate;
    if (this.walkBlend < 0.005) this.walkBlend = 0;

    if (!this.reduced) {
      this.phase += Math.abs(stepD) * 5.2;
    }

    const u = clamp(this.d / this.len, 0, 1);
    const p = this.hero.position;
    this.curve.getPointAt(u, p);

    // Orientasi karakter mengikuti tangen jalur sesuai arah gerak maju/mundur.
    let aim = STAGES[this.activeZone].th;
    if (scrollSpeed > 0.0012 && Math.abs(stepD) > 0.0002) {
      const tangent = this.curve.getTangentAt(u, this.tv);
      const dir = Math.sign(scrollDiff);
      aim = Math.atan2(tangent.x * dir, tangent.z * dir);
    }
    const turn = Math.atan2(Math.sin(aim - this.face), Math.cos(aim - this.face));
    this.face += turn * (this.reduced || !dt ? 1 : 1 - Math.exp(-dt * 9));

    const w = this.walkBlend;
    const idleW = 1 - w;
    const sw = Math.sin(this.phase) * 0.62 * w;
    const t = this.time;

    this.hero.rotation.set(0.1 * w, this.face, 0);
    this.legs[0].rotation.x = sw;
    this.legs[1].rotation.x = -sw;
    this.arms[0].rotation.x = -sw * 0.82;
    this.arms[1].rotation.x = sw * 0.82;
    p.y = Math.abs(Math.sin(this.phase)) * 0.065 * w;

    // Breathing halus saat diam, bobbing & sway saat berjalan.
    this.body.scale.y = 1 + Math.sin(t * 2) * 0.015 * idleW;
    this.head.rotation.x = Math.max(0, Math.sin(t * 1.3)) ** 4 * 0.14 * idleW;
    this.body.rotation.z = Math.sin(this.phase) * 0.045 * w;
    this.charm.rotation.z = Math.sin(this.phase * 0.9) * 0.45 * w + Math.sin(t * 1.6) * 0.08 * idleW;
    this.gem.rotation.y = t * 1.2;
    this.gem.position.y = 2.5 + Math.sin(t * 2) * 0.08;
  }

  /* ========== render loop ========== */

  private wake(): void {
    if (!this.raf && !this.dead && this.visible && this.cur && this.renderer) {
      this.prev = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  private frame(now: number): void {
    this.raf = 0;
    const renderer = this.renderer;
    const c = this.cur;
    if (this.dead || !renderer || !c) return;
    const raw = Math.max(now - this.prev, 0) / 1000;
    const dt = Math.min(raw, 0.05);
    this.prev = now;

    // Damping scroll progress (0.08 per frame 60fps, frame-rate independent)
    const scrollDiff = this.targetProgress - this.currentProgress;
    if (this.reduced) {
      this.currentProgress = this.targetProgress;
    } else {
      const alpha = 1 - Math.pow(1 - SCROLL_DAMPING, dt * 60);
      this.currentProgress += scrollDiff * alpha;
    }

    const nextZone = this.progressToZone(this.currentProgress);
    if (nextZone !== this.activeZone) {
      this.activeZone = nextZone;
      this.opts.onZoneChange?.(nextZone);
    }

    const nextCallout = this.progressToCallout(this.currentProgress);
    if (nextCallout !== this.activeCallout) {
      this.activeCallout = nextCallout;
      this.opts.onCalloutChange?.(nextCallout);
    }

    if (!this.reduced) {
      this.time += dt;
      for (const f of this.anim) f(this.time);
      // Turunkan resolusi sekali bila perangkat tidak sanggup.
      if (raw > 0 && this.dpr > 1 && this.frames < 120) {
        this.slow += raw;
        if (++this.frames === 120 && this.slow / 120 > 0.022) {
          this.downgraded = true;
          this.dpr = 1;
          renderer.setPixelRatio(1);
          this.resize();
        }
      }
      const pAlpha = 1 - Math.exp(-dt * 6);
      this.ptrCurX += (this.ptrTargetX - this.ptrCurX) * pAlpha;
      this.ptrCurY += (this.ptrTargetY - this.ptrCurY) * pAlpha;
    }

    this.updateHero(dt, scrollDiff);
    this.updateStreakDisplay(this.currentProgress);

    const sampled = this.sampleStage(this.currentProgress);
    const k = this.reduced ? 1 : 1 - Math.exp(-dt * 5);
    const goalR = sampled.r * this.zoom;
    const goalTh = sampled.th + this.ptrCurX * 0.14;
    const goalPh = clamp(sampled.ph + this.ptrCurY * 0.07, 0.65, 1.38);

    c.r += (goalR - c.r) * k;
    c.th += Math.atan2(Math.sin(goalTh - c.th), Math.cos(goalTh - c.th)) * k;
    c.ph += (goalPh - c.ph) * k;

    const h = this.hero.position;
    const followW = lerp(0.32, 0.55, clamp(this.currentProgress * 4, 0, 1));
    this.tv.copy(sampled.t).multiplyScalar(1 - followW);
    this.tv.x += h.x * followW;
    this.tv.y += 1.3 * followW;
    this.tv.z += h.z * followW;
    c.t.lerp(this.tv, k);

    this.camera.position.setFromSphericalCoords(c.r, c.ph, c.th).add(c.t);
    this.camera.lookAt(c.t);
    renderer.render(this.scene, this.camera);

    if (this.activeCallout !== null && this.opts.onCalloutPosition) {
      this.pv.copy(this.calloutAnchors[this.activeCallout]).project(this.camera);
      const vis = this.pv.z < 1 && Math.abs(this.pv.x) <= 1.2 && Math.abs(this.pv.y) <= 1.2;
      const sx = (this.pv.x * 0.5 + 0.5) * this.width;
      const sy = (-this.pv.y * 0.5 + 0.5) * this.height;
      this.opts.onCalloutPosition(sx, sy, vis);
    }

    const settled =
      Math.abs(this.targetProgress - this.currentProgress) < 0.0005 &&
      Math.abs(goalR - c.r) + Math.abs(goalTh - c.th) + Math.abs(goalPh - c.ph) < 0.002 &&
      c.t.distanceTo(this.tv) < 0.005;

    if (this.visible && (!this.reduced || !settled)) {
      this.raf = requestAnimationFrame(this.loop);
    }
  }

  private updateStreakDisplay(progress: number): void {
    const clamped = clamp(progress, 0, 1);
    const day = Math.round(clamped * 180);

    // Gambar ulang CanvasTexture hanya saat angka bulat hari berubah (anti-lag Windows).
    if (this.streakCtx && this.streakTex && day !== this.lastRenderedStreakDay) {
      this.lastRenderedStreakDay = day;
      const g = this.streakCtx;
      g.fillStyle = this.activeIsDark ? '#0d1b33' : '#f1f5f9';
      g.fillRect(0, 0, 640, 400);
      g.fillStyle = this.activeIsDark ? '#F2F5FA' : '#0f172a';
      g.font = '800 44px "Plus Jakarta Sans",sans-serif';
      g.fillText(`Streak ${day} hari`, 36, 70);
      g.fillStyle = this.activeIsDark ? this.activeAccentLightHex : this.activeAccentStrongHex;
      g.fillRect(36, 86, 96, 6);
      this.streakTex.needsUpdate = true;
    }

    // Skala tinggi batang grafik tumbuh halus mengikuti scrollProgress.
    for (let i = 0; i < this.streakBars.length; i++) {
      const bar = this.streakBars[i];
      const localT = clamp((clamped - bar.delay) / (0.85 - bar.delay), 0, 1);
      const eased = localT * localT * (3 - 2 * localT);
      bar.mesh.scale.y = Math.max(bar.fullH * 0.04, bar.fullH * eased);
    }
  }
}
