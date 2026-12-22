/**
 * WebGL page-curl for the reader's "Gulung" effect.
 *
 * The old page is a texture on a finely tessellated quad. A vertical roll
 * (cylinder axis) sweeps across it: the paper ahead of the peel line stays
 * flat, the paper behind it wraps around the cylinder — real per-vertex 3D
 * geometry, so the printed content bends with the sheet exactly like Fushi's
 * shader, but running on plain WebGL1 with no dependencies.
 *
 * Motion is staged to feel like a hand pulling the page: the edge lifts
 * toward the reader ("ditarik"), holds with a slight wobble ("ditahan"), then
 * releases and rolls the sheet away ("dilepas").
 */

export interface PageCurlHandle {
  dispose(): void;
}

export const CURL_DURATION_MS = 900;

const SEGMENTS = 72;

const VERT_SRC = `
attribute vec2 a_pos;
uniform float u_flip;
uniform float u_peel;
uniform float u_radius;
uniform float u_tilt;
uniform float u_aspect;
uniform float u_persp;
varying vec2 v_uv;
varying float v_shade;
varying float v_hide;
const float PI = 3.14159265;

void main() {
  float X = a_pos.x;
  float Y = a_pos.y;
  // Travel space: the peel always runs 0 -> 1 regardless of reading direction.
  float tu = mix(X, 1.0 - X, u_flip);
  float s = u_peel - tu;
  float tx = tu;
  float tz = 0.0;
  float shade = 1.0;
  float hide = 0.0;
  if (s <= 0.0) {
    // Flat page ahead of the peel: the lifted sheet casts a soft shadow.
    float d = tu - u_peel;
    shade = 1.0 - 0.40 * exp(-(d * d) / 0.0225);
  } else {
    float theta = s / max(u_radius, 0.0001);
    if (theta >= PI) {
      hide = 1.0; // wrapped out of sight — the new page shows through
    } else {
      tx = u_peel - u_radius * sin(theta);
      tz = u_radius * (1.0 - cos(theta));
      // Lambert-ish roll shading, continuous with the flat shade at theta=0,
      // plus a bright rim at the lifting edge: a real sheet catches light
      // exactly where it peels off, which is what makes the curl readable
      // even on dark themes (dark texture x dark shading would vanish).
      shade = 0.60 + 0.40 * sin(theta) + 0.55 * exp(-theta * 6.0);
    }
  }
  float px = mix(tx, 1.0 - tx, u_flip);

  // Whole-sheet yaw: the peel side leans toward the reader while pulled.
  float rx = px - 0.5;
  float c = cos(u_tilt);
  float sn = sin(u_tilt);
  float rx1 = rx * c + tz * sn;
  float z1 = -rx * sn + tz * c;
  float x1 = 0.5 + rx1;

  // Manual perspective (width-normalized units, y down).
  float k = u_persp / max(u_persp - z1, 0.08);
  float cy = u_aspect * 0.5;
  float sx = 0.5 + (x1 - 0.5) * k;
  float sy = cy + (Y - cy) * k;
  float ndcX = sx * 2.0 - 1.0;
  float ndcY = 1.0 - (sy / u_aspect) * 2.0;
  // Feed k as w so the GPU interpolates UVs perspective-correctly.
  gl_Position = vec4(ndcX * k, ndcY * k, z1 * 0.5 * k, k);
  v_uv = vec2(X, Y / u_aspect);
  v_shade = shade;
  v_hide = hide;
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
varying float v_shade;
varying float v_hide;
uniform sampler2D u_tex;

void main() {
  if (v_hide > 0.5) discard;
  vec4 t = texture2D(u_tex, v_uv);
  gl_FragColor = vec4(t.rgb * v_shade, t.a);
}
`;

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

interface CurlState {
  peel: number;
  radius: number;
  tiltMag: number;
}

/** Staged motion: pull (0-32%), hold (32-62%), release (62-100%). */
export function curlStateAt(p: number): CurlState {
  if (p < 0.32) {
    const t = easeOutCubic(p / 0.32);
    return {
      peel: 0.16 * t,
      radius: 0.6 - 0.43 * t,
      tiltMag: 0.115 * t,
    };
  }
  if (p < 0.62) {
    const t = (p - 0.32) / 0.3;
    return {
      peel: 0.16 + 0.045 * t,
      radius: 0.17 - 0.02 * t,
      tiltMag: 0.115 + 0.018 * Math.sin(t * Math.PI * 3) * (1 - 0.4 * t),
    };
  }
  const t = easeInOutCubic((p - 0.62) / 0.38);
  const peelEnd = 1 + Math.PI * 0.115 + 0.06;
  return {
    peel: 0.205 + (peelEnd - 0.205) * t,
    radius: 0.15 - 0.035 * t,
    tiltMag: 0.115 * (1 - t),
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
  onDone: () => void;
}

/**
 * Start the curl animation. Returns null when WebGL is unavailable so the
 * caller can fall back to a plain CSS effect.
 */
export function startPageCurl(opts: StartPageCurlOptions): PageCurlHandle | null {
  const { host, left, top, width, height, texture, flip, durationMs, onDone } = opts;
  if (width < 40 || height < 40) return null;

  const canvas = document.createElement('canvas');
  canvas.className = 'jp-curl-canvas';
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const bw = Math.max(2, Math.round(width * dpr));
  const bh = Math.max(2, Math.round(height * dpr));
  canvas.width = bw;
  canvas.height = bh;
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  host.appendChild(canvas);

  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    depth: true,
    premultipliedAlpha: false,
  }) as WebGLRenderingContext | null;
  if (!gl) {
    canvas.remove();
    return null;
  }

  const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = vs && fs ? gl.createProgram() : null;
  if (!vs || !fs || !prog) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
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
    canvas.remove();
    return null;
  }
  gl.useProgram(prog);

  // Two-row strip: 6 vertices per segment (two triangles).
  const aspect = height / width;
  const verts = new Float32Array(SEGMENTS * 6 * 2);
  let o = 0;
  for (let i = 0; i < SEGMENTS; i += 1) {
    const x0 = i / SEGMENTS;
    const x1 = (i + 1) / SEGMENTS;
    verts[o++] = x0; verts[o++] = 0;
    verts[o++] = x1; verts[o++] = 0;
    verts[o++] = x1; verts[o++] = aspect;
    verts[o++] = x0; verts[o++] = 0;
    verts[o++] = x1; verts[o++] = aspect;
    verts[o++] = x0; verts[o++] = aspect;
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  const uFlip = u('u_flip');
  const uPeel = u('u_peel');
  const uRadius = u('u_radius');
  const uTilt = u('u_tilt');
  const uAspect = u('u_aspect');
  const uPersp = u('u_persp');
  const uTex = u('u_tex');
  gl.uniform1f(uAspect, aspect);
  gl.uniform1f(uPersp, 1.5);
  gl.uniform1f(uFlip, flip);

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  try {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
  } catch {
    // Sumber tekstur terkontaminasi (tainted) — mundur ke fallback CSS.
    gl.deleteTexture(tex);
    gl.deleteBuffer(buf);
    gl.deleteProgram(prog);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
    return null;
  }
  gl.uniform1i(uTex, 0);

  gl.viewport(0, 0, bw, bh);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const draw = (p: number) => {
    const state = curlStateAt(p);
    const tilt = flip ? -state.tiltMag : state.tiltMag;
    gl.uniform1f(uPeel, state.peel);
    gl.uniform1f(uRadius, state.radius);
    gl.uniform1f(uTilt, tilt);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, SEGMENTS * 6);
  };

  draw(0);

  let raf = 0;
  let startTs: number | null = null;
  let finished = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    onDone();
  };

  const loop = (ts: number) => {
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

  let disposed = false;
  return {
    dispose() {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(raf);
      canvas.remove();
      try {
        gl.deleteTexture(tex);
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } catch {
        // context may already be lost
      }
    },
  };
}
