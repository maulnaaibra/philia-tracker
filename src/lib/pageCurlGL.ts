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

/** Cap for both the GL drawing buffer and the page texture raster. */
const DPR_CAP = 1.5;

// Both stages share these constants so the vertex stage can fold the mesh and
// the fragment stage can classify each pixel (flat page / rolled tube) from
// the same original page coordinates. Doing the classification per-pixel is
// what keeps the diagonal edges of the roll crisp instead of staircase-shaped
// (per-vertex flags mixed across mesh cells produced a sawtooth rim).
const CURL_CONSTS = `
const float PI = 3.14159265;
const float RADIUS_END = 0.085;
const float HALF_PI = 1.5707963;
const float TAIL = 0.06;
`;

const VERT_SRC = `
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
// highp di fragment = presisi sama dengan uniform di vertex (tanpa ini linker
// WebGL menolak: "Precisions of uniform differ between VERTEX and FRAGMENT").
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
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
  float roll = 0.0;
  float alpha = 1.0;
  if (s <= 0.0) {
    // Flat page ahead of the peel: the roll casts a soft shadow.
    float d = -s;
    shade = 1.0 - 0.40 * exp(-(d * d) / 0.0225);
  } else {
    float theta = s / max(u_radius, 0.0001);
    if (theta >= HALF_PI) discard;
    // 0 = printed front face (flat), 1 = outside of the rolled tube. The tube
    // shows the PAPER BACK (solid surface), not the squeezed page text: when
    // a page rolls up its printed side faces inward, and sampling the text on
    // the tube squashed it into diagonal streaks ("kresek-kresek").
    roll = 1.0;
    // Soft silhouette edge: fade over the last few degrees (no hard rim).
    alpha = clamp((HALF_PI - theta) / 0.14, 0.0, 1.0);
    if (alpha <= 0.004) discard;
    // Cylinder shading: soft crease shadow toward theta=0 (continuous with
    // the flat shadow), glossy highlight along the crest of the roll, and a
    // dark silhouette rim — reads as a rolled sheet even on dark themes.
    float hi = exp(-((theta - 0.42) * (theta - 0.42)) / 0.045);
    shade = 0.52 + 0.42 * cos(theta * 1.1) + 0.55 * hi;
  }

  vec4 t = texture2D(u_tex, v_uv);
  vec3 base = mix(t.rgb, u_back, roll);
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
    // Slim tube (a real roll, not a huge smear): starts as a corner curl,
    // fattens slightly mid-sweep, tightens as it rolls off the page.
    radius: 0.085 + 0.075 * Math.sin(Math.PI * e),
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
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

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
  };
}

// The renderer outlives individual turns; only a lost context rebuilds it.
let renderer: GlRenderer | null = null;
let ownerToken = 0;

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
  const dpr = Math.min(DPR_CAP, Math.max(1, window.devicePixelRatio || 1));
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
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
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
    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const pctx = probe.getContext('2d', { willReadFrequently: true });
    if (pctx) {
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
    if (disposed) return;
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
