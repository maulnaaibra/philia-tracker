import React, { useEffect, useRef } from 'react';

export type ThermalCanvasMode =
  | 'waves'
  | 'rings'
  | 'prism'
  | 'orbit'
  | 'warp'
  | 'arc';

interface WrappedThermalCanvasProps {
  mode: ThermalCanvasMode;
  paused?: boolean;
  className?: string;
}

const MODE_INDEX: Record<ThermalCanvasMode, number> = {
  waves: 0,
  rings: 1,
  prism: 2,
  orbit: 3,
  warp: 4,
  arc: 5,
};

const VERT_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform vec2 u_res;
uniform float u_time;
uniform float u_mode;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 1.9;
    a *= 0.5;
  }
  return v;
}

// Calm low-glare chiaroscuro monochrome-tinted palette LUT (never neon rainbow)
vec3 calmPalette(float t, vec3 shadow, vec3 midtone, vec3 highlight) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.55) {
    return mix(shadow, midtone, smoothstep(0.04, 0.55, t));
  }
  return mix(midtone, highlight, smoothstep(0.55, 1.0, t));
}

void main() {
  vec2 aspect = vec2(u_res.x / max(1.0, u_res.y), 1.0);
  vec2 uv = (v_uv - 0.5) * aspect;
  float dist = length(uv);
  float t = u_time;

  float n1 = fbm(uv * 1.65 + vec2(t * 0.075, -t * 0.055));
  float n2 = fbm(uv * 2.35 - vec2(t * 0.06, t * 0.08) + n1 * 0.55);

  float field = 0.0;
  vec3 cShadow = vec3(0.025, 0.027, 0.038);
  vec3 cMid = vec3(0.11, 0.14, 0.21);
  vec3 cHigh = vec3(0.27, 0.34, 0.45);

  if (u_mode < 0.5) {
    // 0: waves — Smoked Slate Mist chiaroscuro
    float band = sin(uv.x * 2.2 + uv.y * 1.7 + n1 * 3.8 + t * 0.22) * 0.5 + 0.5;
    float edgeMask = smoothstep(0.08, 0.82, dist);
    field = (0.14 + 0.65 * pow(band, 1.45)) * (0.45 + 0.55 * n2) * (0.35 + 0.65 * edgeMask);
    cShadow = vec3(0.024, 0.027, 0.036);
    cMid = vec3(0.10, 0.14, 0.20);
    cHigh = vec3(0.28, 0.36, 0.46);
  } else if (u_mode < 1.5) {
    // 1: rings — Smoked Graphite & Dusk Indigo misty halo
    float ringDist = abs(dist - (0.38 + 0.03 * sin(atan(uv.y, uv.x) * 2.0 + t * 0.28 + n1 * 2.0)));
    float halo = exp(-ringDist * 6.5);
    field = clamp(halo * (0.55 + 0.32 * n2) + smoothstep(0.45, 0.95, dist) * 0.18 * n1, 0.0, 1.0);
    cShadow = vec3(0.026, 0.026, 0.042);
    cMid = vec3(0.11, 0.11, 0.22);
    cHigh = vec3(0.25, 0.25, 0.42);
  } else if (u_mode < 2.5) {
    // 2: prism — Velvet Plum & Charcoal silk folds
    float diag = sin((uv.x * 0.8 - uv.y * 1.1) * 3.6 + n1 * 3.4 - t * 0.24) * 0.5 + 0.5;
    field = clamp((diag * 0.6 + n2 * 0.3) * (0.32 + 0.68 * smoothstep(0.08, 0.72, dist)), 0.0, 1.0);
    cShadow = vec3(0.034, 0.024, 0.038);
    cMid = vec3(0.15, 0.085, 0.145);
    cHigh = vec3(0.32, 0.17, 0.26);
  } else if (u_mode < 3.5) {
    // 3: orbit — Deep Fjord Slate Teal soft converging orbs
    vec2 p1 = vec2(-0.2 + 0.06 * cos(t * 0.3), -0.12 + 0.05 * sin(t * 0.25));
    vec2 p2 = vec2(0.2 - 0.06 * cos(t * 0.3), 0.12 - 0.05 * sin(t * 0.25));
    float o1 = exp(-length(uv - p1) * 4.2);
    float o2 = exp(-length(uv - p2) * 4.2);
    field = clamp((o1 + o2) * 0.56 + n1 * 0.2, 0.0, 1.0);
    cShadow = vec3(0.022, 0.032, 0.038);
    cMid = vec3(0.075, 0.16, 0.185);
    cHigh = vec3(0.18, 0.32, 0.36);
  } else if (u_mode < 4.5) {
    // 4: warp — Quiet Midnight Silver Starlight rays
    float ang = atan(uv.y, uv.x);
    float rays = pow(abs(sin(ang * 12.0 + sin(t * 0.2) * 0.8 + n1 * 1.4)), 7.0);
    float mask = smoothstep(0.14, 0.75, dist);
    field = clamp(mask * 0.42 * n1 + smoothstep(0.58, 0.92, rays) * mask * 0.52, 0.0, 1.0);
    cShadow = vec3(0.024, 0.028, 0.044);
    cMid = vec3(0.09, 0.12, 0.23);
    cHigh = vec3(0.30, 0.37, 0.52);
  } else {
    // 5: arc — Smoked Espresso & Warm Bronze chiaroscuro arc
    float wave = sin(uv.x * 2.4 + t * 0.2 + n1 * 2.1) * 0.1;
    float bandLow = exp(-abs(uv.y + 0.32 + wave) * 5.2);
    float bandHigh = exp(-abs(uv.y - 0.38 - wave * 0.7) * 5.8);
    field = clamp((bandLow * 0.75 + bandHigh * 0.52) * (0.62 + 0.38 * n2), 0.0, 1.0);
    cShadow = vec3(0.032, 0.026, 0.024);
    cMid = vec3(0.14, 0.105, 0.078);
    cHigh = vec3(0.32, 0.24, 0.17);
  }

  vec3 col = calmPalette(field, cShadow, cMid, cHigh);

  // Pure isotropic analog stipple grain (zero periodic grid/moire lines)
  float grainFine = hash21(gl_FragCoord.xy) - 0.5;
  float grainSub = (hash21(gl_FragCoord.xy * 0.5 + 17.3) - 0.5) * 0.45;
  float midWeight = 0.72 + 0.52 * sin(clamp(field * 3.14159, 0.0, 3.14159));
  col += (grainFine * 0.105 + grainSub * 0.045) * midWeight;

  // Soft edge vignette so typography stays sharp
  col *= 1.0 - smoothstep(0.38, 1.08, dist) * 0.38;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const CANVAS2D_FALLBACK_TONES: Record<
  ThermalCanvasMode,
  { mid: string; glow: string }
> = {
  waves: { mid: 'rgba(42, 56, 78, 0.52)', glow: 'rgba(84, 108, 140, 0.28)' },
  rings: { mid: 'rgba(46, 44, 86, 0.5)', glow: 'rgba(92, 92, 152, 0.26)' },
  prism: { mid: 'rgba(68, 36, 56, 0.52)', glow: 'rgba(116, 62, 92, 0.26)' },
  orbit: { mid: 'rgba(30, 68, 76, 0.52)', glow: 'rgba(64, 120, 130, 0.26)' },
  warp: { mid: 'rgba(36, 48, 88, 0.52)', glow: 'rgba(94, 118, 168, 0.24)' },
  arc: { mid: 'rgba(68, 50, 34, 0.52)', glow: 'rgba(116, 86, 58, 0.26)' },
};

export const WrappedThermalCanvas: React.FC<WrappedThermalCanvasProps> = ({
  mode,
  paused = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<ThermalCanvasMode>(mode);
  const pausedRef = useRef<boolean>(paused);

  modeRef.current = mode;
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let timeAcc = 1.4;
    let lastNow = performance.now();

    const syncSize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const scale = 0.72;
      const targetW = Math.max(280, Math.round(w * scale));
      const targetH = Math.max(200, Math.round(h * scale));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };

    syncSize();
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(canvas.parentElement);
    }

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (gl) {
      const compile = (type: number, source: string) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          gl.deleteShader(shader);
          return null;
        }
        return shader;
      };

      const vs = compile(gl.VERTEX_SHADER, VERT_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SHADER);
      const program = vs && fs ? gl.createProgram() : null;

      if (program && vs && fs) {
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);

        if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            gl.STATIC_DRAW
          );

          const posLoc = gl.getAttribLocation(program, 'a_pos');
          const resLoc = gl.getUniformLocation(program, 'u_res');
          const timeLoc = gl.getUniformLocation(program, 'u_time');
          const modeLoc = gl.getUniformLocation(program, 'u_mode');

          const renderWebGl = (now: number) => {
            const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
            lastNow = now;
            if (!pausedRef.current) timeAcc += dt;

            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            if (resLoc) gl.uniform2f(resLoc, canvas.width, canvas.height);
            if (timeLoc) gl.uniform1f(timeLoc, timeAcc);
            if (modeLoc) gl.uniform1f(modeLoc, MODE_INDEX[modeRef.current]);

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            rafId = requestAnimationFrame(renderWebGl);
          };

          rafId = requestAnimationFrame(renderWebGl);

          return () => {
            cancelAnimationFrame(rafId);
            resizeObserver?.disconnect();
            gl.deleteBuffer(buf);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            gl.deleteProgram(program);
          };
        }
      }
    }

    // Canvas2D dark chiaroscuro fallback + static stippled grain
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      return () => resizeObserver?.disconnect();
    }

    const grainTile = document.createElement('canvas');
    grainTile.width = 128;
    grainTile.height = 128;
    const gctx = grainTile.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 28;
      }
      gctx.putImageData(img, 0, 0);
    }
    const grainPattern = ctx2d.createPattern(grainTile, 'repeat');

    const renderFallback = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      if (!pausedRef.current) timeAcc += dt;

      const w = canvas.width;
      const h = canvas.height;
      const tone = CANVAS2D_FALLBACK_TONES[modeRef.current];
      ctx2d.fillStyle = '#07080b';
      ctx2d.fillRect(0, 0, w, h);

      const cx1 = w * (0.24 + 0.08 * Math.cos(timeAcc * 0.25));
      const cy1 = h * (0.24 + 0.08 * Math.sin(timeAcc * 0.22));
      const g1 = ctx2d.createRadialGradient(cx1, cy1, 10, cx1, cy1, w * 0.62);
      g1.addColorStop(0, tone.mid);
      g1.addColorStop(0.55, tone.glow);
      g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g1;
      ctx2d.fillRect(0, 0, w, h);

      const cx2 = w * (0.76 - 0.08 * Math.sin(timeAcc * 0.24));
      const cy2 = h * (0.76 - 0.08 * Math.cos(timeAcc * 0.2));
      const g2 = ctx2d.createRadialGradient(cx2, cy2, 10, cx2, cy2, w * 0.65);
      g2.addColorStop(0, tone.mid);
      g2.addColorStop(0.6, 'rgba(20, 24, 34, 0.3)');
      g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g2;
      ctx2d.fillRect(0, 0, w, h);

      if (grainPattern) {
        ctx2d.fillStyle = grainPattern;
        ctx2d.fillRect(0, 0, w, h);
      }
      rafId = requestAnimationFrame(renderFallback);
    };

    rafId = requestAnimationFrame(renderFallback);
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none block w-full h-full object-cover ${className}`}
    />
  );
};
