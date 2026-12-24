/**
 * WebGL page-curl for the reader's "Gulung" effect.
 *
 * The old page is a texture on a finely tessellated quad. A cylinder roll
 * sweeps upward from the bottom edge along a slightly diagonal axis (bottom
 * corner lifts first, like a real sheet peeled by hand): the paper ahead of
 * the peel line stays
 * flat, the paper behind it wraps around the cylinder — real per-vertex 3D
 * geometry, so the printed content bends with the sheet exactly like Fushi's
 * shader, but running on plain WebGL1 with no dependencies.
 *
 * Motion is one continuous sweep: the edge lifts and the sheet rolls all the
 * way away in a single smooth pass — no mid-animation hold/pause.
 *
 * Performance: the WebGL context, shader program, vertex buffer and texture
 * are created ONCE and reused across page turns (creating a context and
 * compiling shaders per turn is a big jank source on phones). Per turn we only
 * resize, upload the new texture and start the rAF loop; the canvas is removed
 * from the DOM when the turn ends.
 */

export interface PageCurlHandle {
  dispose(): void;
}

export const CURL_DURATION_MS = 900;

// 2D grid: the cylinder wrap has to be smooth along BOTH axes. A 1-row strip
// (only X segments) was fine for a horizontal sweep, but with a vertical /
// diagonal sweep the curvature varies mostly along Y — a 1-row mesh made the
// GPU linearly interpolate the whole wrap across the page height, so the old
// sheet tore into chunks/streaks (halaman kebuka duluan, sisa lembaran
// "kresek-kresek" yang nyangkut). 64x64 cells = 8192 triangles, trivial even
// for phones, and gives a clean roll at any angle.
const SEG_X = 64;
const SEG_Y = 64;
const VERTEX_COUNT = SEG_X * SEG_Y * 6;

/**
 * Travel angle of the peel in the curl frame (radians from +X, y down).
 * -PI/2 + 0.62 = sweep bottom → top on a clearly diagonal (menyerong) tilt:
 * the bottom corner lifts first and the roll climbs up to the opposite top
 * corner at ~35° from vertical.
 */
const CURL_ANGLE = -Math.PI / 2 + 0.62;

/**
 * Cap for the GL drawing buffer and the page texture pixel size. 2x keeps the
 * sheet crisp on phones/Retina, while the snapshot LAYOUT is always rendered at
 * the real devicePixelRatio (see pageTexture.rasterizeSnapshot) so glyph
 * advances round exactly like the live page on any DPR.
 */
export const CURL_DPR_CAP = 2;

// Both stages share these constants so the vertex stage can fold the mesh and
// the fragment stage can classify each pixel (flat page / rolled tube) from
// the same original page coordinates. Doing the classification per-pixel is
// what keeps the diagonal edges of the roll crisp instead of staircase-shaped
// (per-vertex flags mixed across mesh cells produced a sawtooth rim).
const CURL_CONSTS = `
const float PI = 3.14159265;
const float RADIUS_END = 0.115;
const float HALF_PI = 1.5707963;
const float TAIL = 0.06;
`;

const VERT_SRC = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
attribute vec2 a_pos;
uniform float u_flip;
uniform float u_peel;
uniform float u_radius;
uniform float u_angle;
uniform float u_aspect;
uniform float u_persp;
varying vec2 v_uv;
${CURL_CONSTS}
void main() {
  // a_pos.y is normalized 0..1; multiply by aspect to get width units.
  float X = a_pos.x;
  float Yn = a_pos.y;

  // Travel space: mirror X so the peel always runs from the lifted side
  // toward the bound side regardless of reading direction.
  float px = mix(X, 1.0 - X, u_flip);
  float dx = px - 0.5;
  float dy = (Yn - 0.5) * u_aspect;
  float c = cos(u_angle);
  float sn = sin(u_angle);

  // Rotate into the curl frame: u runs along the peel travel direction,
  // v runs along the cylinder axis (the diagonal crease in the page).
  float u = dx * c + dy * sn;
  float v = -dx * sn + dy * c;

  // Extent of the page along travel (width units). The peel boundary sweeps
  // from one extreme corner to just past the opposite one, so every vertex
  // wraps around the cylinder and disappears.
  float halfSpan = 0.5 * abs(c) + 0.5 * u_aspect * abs(sn);
  float span = halfSpan * 2.0;
  float B = -halfSpan + (span + PI * RADIUS_END + TAIL) * u_peel;
  float s = B - u;

  float tu = u;
  float tz = 0.0;
  if (s > 0.0) {
    float theta = s / max(u_radius, 0.0001);
    tu = B - u_radius * sin(theta);
    tz = u_radius * (1.0 - cos(theta));
  }

  // Rotate the lifted point back into the page plane. ONLY the curled strip
  // gains height (tz); the flat part stays exactly where it was.
  float dx1 = tu * c - v * sn;
  float dy1 = tu * sn + v * c;
  float px1 = 0.5 + dx1;
  float py1 = u_aspect * 0.5 + dy1;
  float x1 = mix(px1, 1.0 - px1, u_flip);
  float y1 = py1;

  // Manual perspective (width-normalized units, y down).
  float k = u_persp / max(u_persp - tz, 0.08);
  float cy = u_aspect * 0.5;
  float sx = 0.5 + (x1 - 0.5) * k;
  float sy = cy + (y1 - cy) * k;
  float ndcX = sx * 2.0 - 1.0;
  float ndcY = 1.0 - (sy / u_aspect) * 2.0;
  // Feed k as w so the GPU interpolates UVs perspective-correctly.
  gl_Position = vec4(ndcX * k, ndcY * k, 0.0, k);
  v_uv = vec2(X, Yn);
}
`;

const FRAG_SRC = `
// Samakan presisi uniform antara VERTEX dan FRAGMENT, tapi tetap aman di GPU
// mobile lama yang tidak mendukung highp di fragment shader.
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_uvScale;
uniform vec3 u_back;
uniform float u_flip;
uniform float u_peel;
uniform float u_radius;
uniform float u_angle;
uniform float u_aspect;
${CURL_CONSTS}
void main() {
  float X = v_uv.x;
  float Yn = v_uv.y;
  float px = mix(X, 1.0 - X, u_flip);
  float dx = px - 0.5;
  float dy = (Yn - 0.5) * u_aspect;
  float c = cos(u_angle);
  float sn = sin(u_angle);
  float u = dx * c + dy * sn;
  float halfSpan = 0.5 * abs(c) + 0.5 * u_aspect * abs(sn);
  float span = halfSpan * 2.0;
  float B = -halfSpan + (span + PI * RADIUS_END + TAIL) * u_peel;
  float s = B - u;

  float shade = 1.0;
  float backMix = 0.0;
  float alpha = 1.0;
  if (s <= 0.0) {
    // Flat page ahead of the peel: the lifted sheet casts a soft shadow.
    // Ramp bayangan dari 0 seiring peel naik: di p=0 (frame datar pengganti
    // halaman live) tidak boleh ada sudut yang tiba-tiba menghitam.
    float d = -s;
    float shadowGate = smoothstep(0.0, 0.035, u_peel);
    shade = 1.0 - 0.40 * exp(-(d * d) / 0.0225) * shadowGate;
  } else {
    float theta = s / max(u_radius, 0.0001);
    if (theta >= HALF_PI) discard;
    // Soft silhouette edge: fade over the last few degrees (no hard rim).
    alpha = clamp((HALF_PI - theta) / 0.14, 0.0, 1.0);
    if (alpha <= 0.004) discard;
    // Original roll shading: bright rim at the lifting edge, Lambert-ish roll.
    shade = 0.60 + 0.40 * sin(theta) + 0.55 * exp(-theta * 6.0);
    // Near the silhouette the printed texture is foreshortened to almost zero
    // width (infinite minification -> aliased dashes/streaks). Blend smoothly
    // into the plain paper back there so the bend stays readable but breaks
    // nothing into "kresek-kresek".
    backMix = smoothstep(0.50, 1.30, theta);
  }

  // Tekstur di-pad ke ukuran power-of-two (lihat startPageCurl) supaya bisa
  // pakai mipmap; v_uv 0..1 tetap ruang halaman, dipetakan ke ruang POT di sini.
  vec4 t = texture2D(u_tex, v_uv * u_uvScale);
  vec3 base = mix(t.rgb, u_back, backMix);
  gl_FragColor = vec4(base * shade, t.a * alpha);
}
`;

function easeInOutSine(t: number): number {
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}

interface CurlState {
  /** Normalized sweep progress 0..1 (geometry scaling lives in the shader). */
  peel: number;
  radius: number;
}

/**
 * One continuous sweep: the edge lifts and the sheet rolls all the way away in
 * a single smooth pass — no mid-animation hold/pause (the old 32-62% plateau
 * read as "stopping halfway").
 */
export function curlStateAt(p: number): CurlState {
  const t = Math.min(1, Math.max(0, p));
  // Smooth start (corner lifts) and smooth finish (sheet rolls away), with
  // steady visible motion in between — no front-loaded rush and no plateau.
  const e = easeInOutSine(t);
  return {
    peel: e,
    radius: 0.6 - (0.6 - 0.115) * e,
  };
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

interface GlRenderer {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  buf: WebGLBuffer;
  tex: WebGLTexture;
  aPos: number;
  uFlip: WebGLUniformLocation | null;
  uPeel: WebGLUniformLocation | null;
  uRadius: WebGLUniformLocation | null;
  uAngle: WebGLUniformLocation | null;
  uAspect: WebGLUniformLocation | null;
  uPersp: WebGLUniformLocation | null;
  uTex: WebGLUniformLocation | null;
  uBack: WebGLUniformLocation | null;
  uUvScale: WebGLUniformLocation | null;
}

function createRenderer(): GlRenderer | null {
  const canvas = document.createElement('canvas');
  canvas.className = 'jp-curl-canvas';
  // Small probe so the context exists before we commit; real size is set per
  // turn in startPageCurl.
  canvas.width = 2;
  canvas.height = 2;

  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    depth: true,
    premultipliedAlpha: false,
  }) as WebGLRenderingContext | null;
  if (!gl) return null;

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (renderer?.canvas === canvas) {
      renderer = null;
    }
  });

  const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = vs && fs ? gl.createProgram() : null;
  if (!vs || !fs || !prog) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  gl.useProgram(prog);

  // Full 2D grid: 6 vertices per cell (two triangles). Static geometry:
  // x/y are normalized 0..1, aspect is applied in the shader.
  const verts = new Float32Array(VERTEX_COUNT * 2);
  let o = 0;
  for (let iy = 0; iy < SEG_Y; iy += 1) {
    const y0 = iy / SEG_Y;
    const y1 = (iy + 1) / SEG_Y;
    for (let ix = 0; ix < SEG_X; ix += 1) {
      const x0 = ix / SEG_X;
      const x1 = (ix + 1) / SEG_X;
      verts[o++] = x0; verts[o++] = y0;
      verts[o++] = x1; verts[o++] = y0;
      verts[o++] = x1; verts[o++] = y1;
      verts[o++] = x0; verts[o++] = y0;
      verts[o++] = x1; verts[o++] = y1;
      verts[o++] = x0; verts[o++] = y1;
    }
  }
  const buf = gl.createBuffer();
  if (!buf) {
    gl.deleteProgram(prog);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const tex = gl.createTexture();
  if (!tex) {
    gl.deleteBuffer(buf);
    gl.deleteProgram(prog);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // LINEAR biasa dulu; startPageCurl menaikkan ke mipmap saat tekstur POT
  // sudah ter-upload.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // Filter anisotropik: bagian gulungan dilihat miring (sudut grazing) dan
  // sangat termampatkan — tanpa ini teks tipis berkedip/shimmer tiap frame.
  try {
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic') as
      | EXT_texture_filter_anisotropic
      | null;
    if (aniso) {
      const max = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number;
      gl.texParameterf(
        gl.TEXTURE_2D,
        aniso.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, Math.max(1, max || 1))
      );
    }
  } catch {
    // ignore — mipmap tetap jalan
  }

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  const uTex = u('u_tex');
  gl.uniform1i(uTex, 0);
  gl.uniform1f(u('u_persp'), 1.5);
  gl.uniform1f(u('u_angle'), CURL_ANGLE);

  return {
    canvas,
    gl,
    prog,
    buf,
    tex,
    aPos,
    uFlip: u('u_flip'),
    uPeel: u('u_peel'),
    uRadius: u('u_radius'),
    uAngle: u('u_angle'),
    uAspect: u('u_aspect'),
    uPersp: u('u_persp'),
    uTex,
    uBack: u('u_back'),
    uUvScale: u('u_uvScale'),
  };
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

// Kanvas bantu untuk padding tekstur ke ukuran POT & probe warna punggung.
let padCanvas: HTMLCanvasElement | null = null;
let probeCanvas: HTMLCanvasElement | null = null;
function getPadCanvas(w: number, h: number): HTMLCanvasElement {
  if (!padCanvas) padCanvas = document.createElement('canvas');
  if (padCanvas.width !== w) padCanvas.width = w;
  if (padCanvas.height !== h) padCanvas.height = h;
  return padCanvas;
}

// The renderer outlives individual turns; only a lost context or reader close rebuilds/frees it.
let renderer: GlRenderer | null = null;
let ownerToken = 0;

export function disposePageCurlResources(): void {
  ownerToken += 1;
  if (renderer) {
    try {
      renderer.canvas.remove();
      renderer.gl.deleteTexture(renderer.tex);
      renderer.gl.deleteBuffer(renderer.buf);
      renderer.gl.deleteProgram(renderer.prog);
      renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // ignore
    }
    renderer = null;
  }
  if (padCanvas) {
    padCanvas.width = 0;
    padCanvas.height = 0;
    padCanvas = null;
  }
  if (probeCanvas) {
    probeCanvas.width = 0;
    probeCanvas.height = 0;
    probeCanvas = null;
  }
}

function getRenderer(): GlRenderer | null {
  if (renderer && !renderer.gl.isContextLost()) return renderer;
  if (renderer) {
    try {
      renderer.gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      // ignore
    }
  }
  renderer = createRenderer();
  return renderer;
}

export interface StartPageCurlOptions {
  host: HTMLElement;
  left: number;
  top: number;
  width: number;
  height: number;
  texture: HTMLCanvasElement;
  /** 1 = sweep right-to-left (maju untuk LTR), 0 = left-to-right. */
  flip: 0 | 1;
  durationMs: number;
  /**
   * Dipanggil setelah kanvas gulungan (p=0, tekstur halaman lama datar)
   * benar-benar sudah ter-paint minimal 2 frame, tepat sebelum animasi mulai.
   * Pemanggil menunda scroll ke halaman baru sampai titik ini supaya halaman
   * baru tidak pernah tampil duluan sebelum lembaran kertasnya muncul.
   */
  onReady?: () => void;
  onDone: () => void;
}

/**
 * Start the curl animation. Returns null when WebGL is unavailable so the
 * caller can fall back to a plain CSS effect.
 */
export function startPageCurl(opts: StartPageCurlOptions): PageCurlHandle | null {
  const { host, left, top, width, height, texture, flip, durationMs, onReady, onDone } = opts;
  if (width < 40 || height < 40) return null;

  const r = getRenderer();
  if (!r) return null;
  const { canvas, gl, prog, buf, tex } = r;

  const myToken = ++ownerToken;
  const dpr = Math.min(CURL_DPR_CAP, Math.max(1, window.devicePixelRatio || 1));
  const bw = Math.max(2, Math.round(width * dpr));
  const bh = Math.max(2, Math.round(height * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  host.appendChild(canvas);

  // Re-bind everything the shared context needs (cheap; the program, buffer
  // and texture objects are reused).
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.enableVertexAttribArray(r.aPos);
  gl.vertexAttribPointer(r.aPos, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, bw, bh);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  // Mipmap butuh tekstur power-of-two di WebGL1. Batasi padCanvas <= 2048px
  // supaya layar Retina/FHD besar tidak mengalokasikan buffer 4096x4096 (64 MB)
  // tiap kali membalik halaman.
  const potW = nextPow2(bw);
  const potH = nextPow2(bh);
  const maxTex = (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 2048;
  const maxMipDim = Math.min(2048, maxTex);
  const useMip = potW <= maxMipDim && potH <= maxMipDim;
  try {
    if (useMip) {
      const pad = getPadCanvas(potW, potH);
      const pctx = pad.getContext('2d');
      if (!pctx) throw new Error('no-2d');
      pctx.clearRect(0, 0, potW, potH);
      // Skala tekstur ke ukuran backing canvas persis (1:1 kalau ukurannya
      // sudah sama) supaya frame datar p=0 tidak di-resample ulang.
      pctx.drawImage(texture, 0, 0, bw, bh);
      const tw = texture.width;
      const th = texture.height;
      if (potW > bw) {
        pctx.drawImage(texture, tw - 1, 0, 1, th, bw, 0, potW - bw, bh);
      }
      if (potH > bh) {
        pctx.drawImage(texture, 0, th - 1, tw, 1, 0, bh, bw, potH - bh);
        if (potW > bw) {
          pctx.drawImage(texture, tw - 1, th - 1, 1, 1, bw, bh, potW - bw, potH - bh);
        }
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pad);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR
      );
      gl.uniform2f(r.uUvScale, bw / potW, bh / potH);
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
      gl.uniform2f(r.uUvScale, 1, 1);
    }
  } catch {
    // Sumber tekstur terkontaminasi (tainted) — mundur ke fallback CSS.
    canvas.remove();
    return null;
  }
  gl.uniform1f(r.uAspect, height / width);
  gl.uniform1f(r.uFlip, flip);
  gl.uniform1i(r.uTex, 0);

  // Warna kertas punggung untuk gulungan: rata-rata warna tekstur halaman,
  // sedikit dicerahkan supaya roll tetap terbaca di tema gelap maupun terang.
  let br = 0.14;
  let bg = 0.15;
  let bb = 0.17;
  try {
    if (!probeCanvas) {
      probeCanvas = document.createElement('canvas');
      probeCanvas.width = 1;
      probeCanvas.height = 1;
    }
    const pctx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (pctx) {
      pctx.clearRect(0, 0, 1, 1);
      pctx.drawImage(texture, 0, 0, 1, 1);
      const d = pctx.getImageData(0, 0, 1, 1).data;
      br = d[0] / 255;
      bg = d[1] / 255;
      bb = d[2] / 255;
      const lift = 0.16;
      br = br + (1 - br) * lift;
      bg = bg + (1 - bg) * lift;
      bb = bb + (1 - bb) * lift;
    }
  } catch {
    // ignore — pakai default
  }
  gl.uniform3f(r.uBack, br, bg, bb);

  const draw = (p: number) => {
    const state = curlStateAt(p);
    gl.uniform1f(r.uPeel, state.peel);
    gl.uniform1f(r.uRadius, state.radius);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, VERTEX_COUNT);
  };

  draw(0);

  let raf = 0;
  let startTs: number | null = null;
  let warmupFrames = 0;
  let ready = false;
  let finished = false;
  let disposed = false;
  // Canvas WebGL yang baru di-append bisa belum ikut ter-composite di frame
  // pertama; tahan lembaran datar (p=0) dulu beberapa frame sebelum memanggil
  // onReady (yang men-scroll ke halaman baru) supaya halaman baru tidak
  // pernah terlihat sebelum lembaran lama menutupi.
  const WARMUP_FRAMES = 2;

  const finish = () => {
    if (finished) return;
    finished = true;
    onDone();
  };

  const loop = (ts: number) => {
    if (disposed || ownerToken !== myToken) return;
    if (!ready) {
      draw(0);
      warmupFrames += 1;
      if (warmupFrames >= WARMUP_FRAMES) {
        ready = true;
        startTs = ts;
        try {
          onReady?.();
        } catch {
          // ignore
        }
      }
      raf = window.requestAnimationFrame(loop);
      return;
    }
    if (startTs === null) startTs = ts;
    const p = Math.min(1, Math.max(0, (ts - startTs) / durationMs));
    draw(p);
    if (p >= 1) {
      finish();
      return;
    }
    raf = window.requestAnimationFrame(loop);
  };
  raf = window.requestAnimationFrame(loop);

  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(raf);
      // Only detach if a newer turn hasn't already claimed the shared canvas.
      if (ownerToken === myToken) canvas.remove();
    },
  };
}
