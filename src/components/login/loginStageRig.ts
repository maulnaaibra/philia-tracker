// Ported cleanly from philia-login/rig.js with strict cleanup & zero global window mutations.

export type RigCharacterKey = 'girl' | 'pc' | 'w';

export interface TalkState {
  from: number;
  until: number;
}

interface RigSpritePart {
  x: number;
  y: number;
  src: string;
}

interface RigJoint {
  hole: RigSpritePart;
  part: RigSpritePart;
  cuff?: RigSpritePart;
  pivot: [number, number];
  amp: number;
  speed: number;
  bias?: number;
}

export interface CharacterPartsData {
  eyes?: [number, number, number, number];
  blink?: RigSpritePart;
  closed?: RigSpritePart;
  half?: RigSpritePart;
  joints?: RigJoint[];
}

export type LoginRigPartsMap = Partial<Record<RigCharacterKey, CharacterPartsData>>;

interface LimbConfig {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
  amp: number;
  sp: number;
  ph: number;
}

interface RigConfig {
  limbs: LimbConfig[];
  knee?: number;
}

const RIGS: Record<RigCharacterKey, RigConfig> = {
  girl: {
    limbs: [
      { ax: 0.39, ay: 0.215, bx: 0.15, by: 0.02, r: 0.11, amp: 0.1, sp: 2.4, ph: 0 },
      { ax: 0.66, ay: 0.375, bx: 0.98, by: 0.52, r: 0.1, amp: 0.085, sp: 2.0, ph: 1.4 },
    ],
  },
  pc: { limbs: [], knee: 0.014 },
  w: { limbs: [] },
};

const BLINK_PHASE_OFFSET: Record<RigCharacterKey, number> = {
  girl: 0,
  pc: 1.7,
  w: 2.6,
};

let cachedPartsPromise: Promise<LoginRigPartsMap> | null = null;

export function loadLoginRigParts(baseUrl: string): Promise<LoginRigPartsMap> {
  if (!cachedPartsPromise) {
    cachedPartsPromise = fetch(`${baseUrl}login-assets/parts.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch parts.json (${res.status})`);
        return res.json() as Promise<LoginRigPartsMap>;
      })
      .catch(() => {
        cachedPartsPromise = null;
        return {};
      });
  }
  return cachedPartsPromise;
}

function smoothstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

function turnAt(q: [number, number], px: number, py: number, a: number): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const x = q[0] - px;
  const y = q[1] - py;
  q[0] = px + x * c - y * s;
  q[1] = py + x * s + y * c;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    let settled = false;
    const finishOk = () => {
      if (settled) return;
      if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        settled = true;
        reject(new Error('Image dimensions unavailable'));
        return;
      }
      settled = true;
      resolve(img);
    };
    const finishErr = () => {
      if (settled) return;
      settled = true;
      reject(new Error('Image decode failed'));
    };
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(finishOk);
      } else {
        finishOk();
      }
    };
    img.onerror = finishErr;
    img.src = src;
    if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(finishOk);
      } else {
        finishOk();
      }
    }
  });
}

type Rect = [number, number, number, number];

function boxOf(x: number, y: number, img: HTMLImageElement): Rect {
  return [x, y, x + img.width, y + img.height];
}

function joinRect(a: Rect, b: Rect): Rect {
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

interface LoadedPart {
  x: number;
  y: number;
  img: HTMLImageElement;
}

interface LoadedJoint {
  hole: LoadedPart;
  part: LoadedPart;
  cuff?: LoadedPart;
  pivot: [number, number];
  amp: number;
  speed: number;
  bias: number;
  area: Rect;
  last: number | null;
}

function createCompositor(
  baseImg: HTMLImageElement,
  partsData: CharacterPartsData,
  loadedMap: Map<string, HTMLImageElement>,
  getBlinkImg: () => HTMLImageElement | null,
  talkRef: TalkState
): ((T: number, wantShut: boolean) => { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dirty: Rect[] } | null) | null {
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  c.width = baseImg.naturalWidth;
  c.height = baseImg.naturalHeight;

  const toLoaded = (p?: RigSpritePart): LoadedPart | undefined => {
    if (!p) return undefined;
    const img = loadedMap.get(p.src);
    return img ? { x: p.x, y: p.y, img } : undefined;
  };

  const swap = (p: LoadedPart) => {
    g.clearRect(p.x, p.y, p.img.width, p.img.height);
    g.drawImage(p.img, p.x, p.y);
  };

  const joints: LoadedJoint[] = [];
  for (const j of partsData.joints || []) {
    const hole = toLoaded(j.hole);
    const part = toLoaded(j.part);
    if (!hole || !part) continue;
    const cuff = toLoaded(j.cuff);
    const bias = j.bias || 0;
    let area = joinRect(boxOf(hole.x, hole.y, hole.img), boxOf(part.x, part.y, part.img));
    const [px, py] = j.pivot;
    const [a, b, x, y] = boxOf(part.x, part.y, part.img);
    for (const angle of [bias - j.amp, bias + j.amp]) {
      const corners: [number, number][] = [
        [a, b],
        [x, b],
        [a, y],
        [x, y],
      ];
      for (const q of corners) {
        turnAt(q, px, py, angle);
        area = joinRect(area, [q[0], q[1], q[0], q[1]]);
      }
    }
    joints.push({
      hole,
      part,
      cuff,
      pivot: j.pivot,
      amp: j.amp,
      speed: j.speed,
      bias,
      area,
      last: null,
    });
  }

  const closedPart = toLoaded(partsData.closed);
  const halfPart = toLoaded(partsData.half);
  const blinkPart = toLoaded(partsData.blink);

  const mouthArea: Rect | null =
    closedPart && halfPart
      ? joinRect(
          boxOf(closedPart.x, closedPart.y, closedPart.img),
          boxOf(halfPart.x, halfPart.y, halfPart.img)
        )
      : null;

  const eyeArea: Rect | null = blinkPart
    ? boxOf(blinkPart.x, blinkPart.y, blinkPart.img)
    : partsData.eyes ?? null;

  let mouth: '' | 'closed' | 'half' = '';
  let shut = false;

  return (T: number, wantShut: boolean) => {
    const t = performance.now();
    const dirty: Rect[] = [];

    let nextMouth: '' | 'closed' | 'half' = '';
    if (closedPart && halfPart && mouthArea && t > talkRef.from && t < talkRef.until) {
      const seq: Array<'' | 'closed' | 'half'> = [
        '',
        'half',
        'closed',
        'half',
        '',
        'closed',
      ];
      nextMouth = seq[Math.floor((t - talkRef.from) / 110) % seq.length];
    }

    for (const j of joints) {
      const a = Math.round((j.bias + Math.sin(T * j.speed) * j.amp) * 500) / 500;
      if (a !== j.last) {
        j.last = a;
        dirty.push(j.area);
      }
    }

    if (nextMouth !== mouth && mouthArea) {
      mouth = nextMouth;
      dirty.push(mouthArea);
    }

    const blinkImg = getBlinkImg();
    const nextShut = Boolean(wantShut && eyeArea && (blinkPart || blinkImg));
    if (nextShut !== shut && eyeArea) {
      shut = nextShut;
      dirty.push(eyeArea);
    }

    if (!dirty.length) return null;

    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(baseImg, 0, 0);

    for (const j of joints) {
      const [px, py] = j.pivot;
      swap(j.hole);
      g.save();
      g.translate(px, py);
      g.rotate(j.last ?? 0);
      g.translate(-px, -py);
      g.drawImage(j.part.img, j.part.x, j.part.y);
      g.restore();
      if (j.cuff) {
        g.drawImage(j.cuff.img, j.cuff.x, j.cuff.y);
      }
    }

    if (mouth === 'closed' && closedPart) swap(closedPart);
    else if (mouth === 'half' && halfPart) swap(halfPart);

    if (shut) {
      if (blinkPart) {
        swap(blinkPart);
      } else if (partsData.eyes && blinkImg) {
        const [a, b, x, y] = partsData.eyes;
        g.clearRect(a, b, x - a, y - b);
        g.drawImage(blinkImg, a, b, x - a, y - b, a, b, x - a, y - b);
      }
    }

    return { canvas: c, ctx: g, dirty };
  };
}

export interface MountCharacterRigOptions {
  canvas: HTMLCanvasElement;
  charKey: RigCharacterKey;
  baseSrc: string;
  blinkSrc?: string;
  partsPromise: Promise<LoginRigPartsMap>;
  talkRef: TalkState;
  reducedMotion: boolean;
  onReady: () => void;
  onLost?: () => void;
}

export function mountCharacterRig({
  canvas,
  charKey,
  baseSrc,
  blinkSrc,
  partsPromise,
  talkRef,
  reducedMotion,
  onReady,
  onLost,
}: MountCharacterRigOptions): () => void {
  let cancelled = false;
  let rafId = 0;
  let disposeGl: (() => void) | null = null;

  void loadImage(baseSrc)
    .then((baseImg) => {
      if (cancelled) return;

      if (!baseImg.complete || !baseImg.naturalWidth || !baseImg.naturalHeight) return;

      const W = baseImg.naturalWidth;
      const H = baseImg.naturalHeight;

      canvas.width = W;
      canvas.height = H;

      const gl = canvas.getContext('webgl', {
        alpha: true,
        premultipliedAlpha: true,
        depth: false,
        stencil: false,
        antialias: false,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      if (!gl) return;

      const asp = W / H;
      const N = 48;
      const uv: number[] = [];
      const idx: number[] = [];

      for (let j = 0; j <= N; j++) {
        for (let i = 0; i <= N; i++) {
          uv.push(i / N, j / N);
        }
      }
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const k = j * (N + 1) + i;
          idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1);
        }
      }

      const cfg = RIGS[charKey];
      const wt: number[][] = [];
      for (let n = 0; n < uv.length; n += 2) {
        const x = uv[n] * asp;
        const y = uv[n + 1];
        wt.push(
          cfg.limbs.map(({ ax, ay, bx, by, r }) => {
            const dx = (bx - ax) * asp;
            const dy = by - ay;
            const t = ((x - ax * asp) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
            const c = Math.max(0, Math.min(1.3, t));
            return (
              smoothstep((r - Math.hypot(x - ax * asp - dx * c, y - ay - dy * c)) / (r * 0.35)) *
              smoothstep(t * 3)
            );
          })
        );
      }

      const compileShader = (type: number, src: string): WebGLShader | null => {
        const s = gl.createShader(type);
        if (!s) return null;
        gl.shaderSource(s, src);
        gl.compileShader(s);
        return s;
      };

      const vs = compileShader(
        gl.VERTEX_SHADER,
        'attribute vec2 p,t;varying vec2 v;void main(){v=t;gl_Position=vec4(p,0,1);}'
      );
      const fs = compileShader(
        gl.FRAGMENT_SHADER,
        'precision mediump float;varying vec2 v;uniform sampler2D s;void main(){gl_FragColor=texture2D(s,v);}'
      );
      const program = gl.createProgram();
      if (!vs || !fs || !program) {
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
        if (program) gl.deleteProgram(program);
        return;
      }
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.deleteProgram(program);
        return;
      }
      gl.useProgram(program);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.colorMask(true, true, true, true);

      const createArrayBuffer = (name: string, data: Float32Array, usage: number) => {
        const b = gl.createBuffer();
        const a = gl.getAttribLocation(program, name);
        gl.bindBuffer(gl.ARRAY_BUFFER, b);
        gl.bufferData(gl.ARRAY_BUFFER, data, usage);
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        return b;
      };

      const uvBuffer = createArrayBuffer('t', new Float32Array(uv), gl.STATIC_DRAW);
      const pos = new Float32Array(uv.length);
      const posBuffer = createArrayBuffer('p', pos, gl.DYNAMIC_DRAW);
      const idxBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, baseImg);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      let blinkImg: HTMLImageElement | null = null;
      let compose: ReturnType<typeof createCompositor> = null;

      if (blinkSrc) {
        void loadImage(blinkSrc)
          .then((img) => {
            if (!cancelled) blinkImg = img;
          })
          .catch(() => {
            // optional blink asset
          });
      }

      void partsPromise
        .then((partsMap) => {
          if (cancelled) return;
          const partsData = partsMap[charKey];
          if (!partsData) return;

          const sources = new Set<string>();
          if (partsData.blink) sources.add(partsData.blink.src);
          if (partsData.closed) sources.add(partsData.closed.src);
          if (partsData.half) sources.add(partsData.half.src);
          for (const j of partsData.joints || []) {
            sources.add(j.hole.src);
            sources.add(j.part.src);
            if (j.cuff) sources.add(j.cuff.src);
          }

          const loadedMap = new Map<string, HTMLImageElement>();
          return Promise.all(
            Array.from(sources).map((src) =>
              loadImage(src).then((img) => {
                loadedMap.set(src, img);
              })
            )
          ).then(() => {
            if (cancelled) return;
            compose = createCompositor(baseImg, partsData, loadedMap, () => blinkImg, talkRef);
          });
        })
        .catch(() => {
          // fall back gracefully to base mesh animation
        });

      const upload = (frame: {
        canvas: HTMLCanvasElement;
        ctx: CanvasRenderingContext2D;
        dirty: Rect[];
      }) => {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        for (const [a, b, x, y] of frame.dirty) {
          const l = Math.max(0, Math.floor(a));
          const t = Math.max(0, Math.floor(b));
          const w = Math.min(W, Math.ceil(x)) - l;
          const h = Math.min(H, Math.ceil(y)) - t;
          if (w <= 0 || h <= 0) continue;
          const pixels = frame.ctx.getImageData(l, t, w, h);
          gl.texSubImage2D(gl.TEXTURE_2D, 0, l, t, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        }
      };

      const onContextLost = (e: Event) => {
        e.preventDefault();
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        onLost?.();
      };
      canvas.addEventListener('webglcontextlost', onContextLost);

      disposeGl = () => {
        canvas.removeEventListener('webglcontextlost', onContextLost);
        if (tex) gl.deleteTexture(tex);
        if (uvBuffer) gl.deleteBuffer(uvBuffer);
        if (posBuffer) gl.deleteBuffer(posBuffer);
        if (idxBuffer) gl.deleteBuffer(idxBuffer);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.deleteProgram(program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      };

      let readyFired = false;
      const draw = (ms: number) => {
        if (cancelled) return;
        if (gl.isContextLost()) {
          onLost?.();
          return;
        }
        const T = reducedMotion ? 0 : ms / 1000;
        const breath = Math.sin(T * 1.9);
        const sway = Math.sin(T * 0.95);

        for (let n = 0, v = 0; n < uv.length; n += 2, v++) {
          const y0 = uv[n + 1];
          const q: [number, number] = [uv[n] * asp, y0];
          const w = wt[v];
          for (let i = 0; i < cfg.limbs.length; i++) {
            if (w[i]) {
              const limb = cfg.limbs[i];
              turnAt(q, limb.ax * asp, limb.ay, w[i] * limb.amp * Math.sin(T * limb.sp + limb.ph));
            }
          }
          q[0] += sway * 0.008 * (1 - y0);
          q[1] -= 0.004 * breath * smoothstep((0.75 - y0) / 0.35);
          if (cfg.knee && y0 > 0.56 && y0 < 0.93) {
            q[0] += cfg.knee * Math.sin(T * 2.4) * Math.sin(((y0 - 0.56) / 0.37) * Math.PI);
          }
          pos[n] = (q[0] / asp) * 2 - 1;
          pos[n] *= 0.94;
          pos[n + 1] = (1 - q[1] * 2) * 0.94;
        }

        const k = (T + BLINK_PHASE_OFFSET[charKey]) % 6.8;
        const wantShut = !reducedMotion && (k % 3.4 < 0.16 || (k > 3.7 && k < 3.86));
        const frame = compose && !reducedMotion ? compose(T, wantShut) : null;
        if (frame) upload(frame);

        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);
        gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);

        if (!readyFired) {
          readyFired = true;
          onReady();
        }

        if (!reducedMotion) {
          rafId = requestAnimationFrame(draw);
        }
      };

      draw(0);
    })
    .catch(() => {
      // Leave fallback <img> visible if decoding fails
    });

  return () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (disposeGl) {
      disposeGl();
      disposeGl = null;
    }
  };
}
