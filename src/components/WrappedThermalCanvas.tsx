import React, { useEffect, useRef } from 'react';
import type { WrappedVisualStyle } from '../lib/wrappedAnalytics';

export type ThermalCanvasMode =
  | 'waves'
  | 'rings'
  | 'prism'
  | 'orbit'
  | 'warp'
  | 'arc';

interface WrappedThermalCanvasProps {
  mode: ThermalCanvasMode;
  visualStyle?: WrappedVisualStyle;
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

const STYLE_INDEX: Record<WrappedVisualStyle, number> = {
  velvet: 0,
  dusk: 1,
  fluted: 2,
  fjord: 3,
  noir: 4,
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
uniform float u_style;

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

// Calm low-glare chiaroscuro palette LUT (never neon rainbow)
vec3 calmPalette(float t, vec3 shadow, vec3 midtone, vec3 highlight) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.5) {
    return mix(shadow, midtone, smoothstep(0.04, 0.5, t));
  }
  return mix(midtone, highlight, smoothstep(0.5, 1.0, t));
}

void main() {
  vec2 aspect = vec2(u_res.x / max(1.0, u_res.y), 1.0);
  vec2 rawUv = (v_uv - 0.5) * aspect;
  vec2 uv = rawUv;

  // Optical vertical fluted-glass cylindrical refraction when u_style == 2 (Fluted Glass)
  float fluteDepth = 0.0;
  if (abs(u_style - 2.0) < 0.5) {
    float cols = max(20.0, floor(u_res.x / 34.0));
    float phase = fract(v_uv.x * cols);
    float lens = sin((phase - 0.5) * 3.14159);
    uv.x += lens * 0.038 * aspect.x;
    float ribCurve = smoothstep(0.0, 0.18, phase) * (1.0 - smoothstep(0.82, 1.0, phase));
    float glassSpec = exp(-abs(phase - 0.16) * 20.0) * 0.06;
    fluteDepth = (ribCurve - 0.5) * 0.08 + glassSpec;
  }

  float t = u_time;

  // Dynamic dual-octave FBM domain warp so background visibly breathes & flows
  float n1 = fbm(uv * 1.48 + vec2(t * 0.32, -t * 0.24));
  float n2 = fbm(uv * 2.15 - vec2(t * 0.28, t * 0.34) + n1 * 0.58);
  vec2 flowUv = uv + vec2(n1 - 0.5, n2 - 0.5) * 0.42;
  float dist = length(flowUv);

  float field = 0.0;

  if (u_mode < 0.5) {
    // 0: waves — gliding silk ribbon + drifting chiaroscuro highlight orb
    float silk = sin(flowUv.x * 2.35 - flowUv.y * 1.9 + n1 * 4.0 + t * 0.92) * 0.5 + 0.5;
    vec2 orbPos = vec2(0.32 * cos(t * 0.62), 0.24 * sin(t * 0.48));
    float orbGlow = exp(-length(flowUv - orbPos) * 2.75) * 0.55;
    float edgeMask = smoothstep(0.04, 0.85, length(rawUv));
    field = clamp((0.12 + 0.64 * pow(silk, 1.32)) * (0.5 + 0.5 * n2) * (0.42 + 0.58 * edgeMask) + orbGlow, 0.0, 1.0);
  } else if (u_mode < 1.5) {
    // 1: rings — breathing chromatic halo ring + orbiting glint
    float ang = atan(flowUv.y, flowUv.x);
    float breath = 0.36 + 0.045 * sin(t * 0.78) + 0.03 * sin(ang * 2.0 + t * 0.9 + n1 * 2.2);
    float ringDist = abs(dist - breath);
    float halo = exp(-ringDist * 6.0);
    float orbitGlint = 0.66 + 0.34 * cos(ang - t * 0.86);
    field = clamp(halo * orbitGlint + smoothstep(0.45, 0.96, dist) * 0.22 * n1, 0.0, 1.0);
  } else if (u_mode < 2.5) {
    // 2: prism — sweeping diagonal velvet curtain folds
    float diag = sin((flowUv.x * 0.9 - flowUv.y * 1.2) * 3.6 + n1 * 3.4 - t * 0.86) * 0.5 + 0.5;
    field = clamp((diag * 0.7 + n2 * 0.32) * (0.38 + 0.62 * smoothstep(0.05, 0.72, dist)), 0.0, 1.0);
  } else if (u_mode < 3.5) {
    // 3: orbit — orbiting dual nebula spheres
    vec2 p1 = vec2(-0.24 * cos(t * 0.72), 0.2 * sin(t * 0.64));
    vec2 p2 = vec2(0.24 * cos(t * 0.72), -0.2 * sin(t * 0.64));
    float o1 = exp(-length(flowUv - p1) * 3.6);
    float o2 = exp(-length(flowUv - p2) * 3.6);
    field = clamp((o1 + o2) * 0.62 + n1 * 0.24, 0.0, 1.0);
  } else if (u_mode < 4.5) {
    // 4: warp — slowly rotating midnight silver rays
    float ang = atan(flowUv.y, flowUv.x);
    float rays = pow(abs(sin(ang * 10.0 + t * 0.64 + n1 * 1.5)), 5.8);
    float mask = smoothstep(0.12, 0.78, length(rawUv));
    field = clamp(mask * 0.44 * n2 + smoothstep(0.45, 0.92, rays) * mask * 0.58, 0.0, 1.0);
  } else {
    // 5: arc — billowing twin horizon silk waves
    float wave = sin(flowUv.x * 2.5 + t * 0.9 + n1 * 2.2) * 0.125;
    float bandLow = exp(-abs(flowUv.y + 0.28 + wave) * 4.5);
    float bandHigh = exp(-abs(flowUv.y - 0.34 - wave * 0.75) * 5.0);
    field = clamp((bandLow * 0.78 + bandHigh * 0.58) * (0.58 + 0.42 * n2), 0.0, 1.0);
  }

  // Curated soothing dark chiaroscuro palettes with living directional sweeps
  vec3 cShadow = vec3(0.020, 0.008, 0.040);
  vec3 cMid = vec3(0.16, 0.055, 0.28);
  vec3 cHigh = vec3(0.42, 0.22, 0.62);
  float grainAmp = 0.095;

  if (u_style < 0.5) {
    // 0: Velvet Orchid — moving purple silk fold ripple across void obsidian
    float silkRipple = smoothstep(0.14, 0.92, sin((v_uv.x * 2.4 - v_uv.y * 1.9) + t * 0.72 + n1 * 2.5) * 0.5 + 0.5);
    field = clamp(field * 0.64 + silkRipple * 0.36, 0.0, 1.0);
    cShadow = vec3(0.018, 0.007, 0.036);
    cMid = vec3(0.175, 0.056, 0.32);
    cHigh = vec3(0.50, 0.26, 0.74);
  } else if (u_style < 1.5) {
    // 1: Equipp Dusk — breathing warm copper-amber horizon tide over midnight navy
    float horizon = smoothstep(0.08, 0.94, v_uv.x * 0.52 + (1.0 - v_uv.y) * 0.48 + sin(t * 0.55) * 0.12 + (n1 - 0.5) * 0.22);
    field = clamp(field * 0.54 + horizon * 0.46, 0.0, 1.0);
    cShadow = vec3(0.032, 0.048, 0.090);
    cMid = vec3(0.24, 0.132, 0.165);
    cHigh = vec3(0.58, 0.325, 0.168);
  } else if (u_style < 2.5) {
    // 2: Fluted Glass — horizontal optical light caustic sweep refracted through glass lenses
    float caustic = 0.5 + 0.5 * sin(v_uv.x * 3.8 - t * 0.92 + n1 * 1.7);
    float blushZone = smoothstep(0.25, 0.95, caustic * 0.55 + (1.0 - v_uv.y) * 0.45);
    field = clamp(field * 0.68 + caustic * 0.32, 0.0, 1.0);
    cShadow = vec3(0.024, 0.035, 0.070);
    cMid = vec3(0.125, 0.245, 0.46);
    cHigh = mix(vec3(0.30, 0.39, 0.66), vec3(0.47, 0.30, 0.45), blushZone);
    grainAmp = 0.088;
  } else if (u_style < 3.5) {
    // 3: Frosted Fjord — rolling cool slate-teal mist & soft lavender-blush swells
    field = clamp(field * 0.76 + (0.5 + 0.5 * sin(v_uv.y * 2.8 + t * 0.68 + n2 * 2.0)) * 0.24, 0.0, 1.0);
    cShadow = vec3(0.032, 0.054, 0.096);
    cMid = vec3(0.145, 0.325, 0.385);
    cHigh = vec3(0.46, 0.305, 0.40);
  } else {
    // 4: Denoise Noir — fluid monochrome chiaroscuro graphite mist
    field = clamp(field * 0.74 + (n1 - n2 + 0.5) * 0.26, 0.0, 1.0);
    cShadow = vec3(0.020, 0.023, 0.032);
    cMid = vec3(0.105, 0.125, 0.175);
    cHigh = vec3(0.265, 0.305, 0.39);
    grainAmp = 0.118;
  }

  vec3 col = calmPalette(field, cShadow, cMid, cHigh);
  col += vec3(fluteDepth * 0.55, fluteDepth * 0.6, fluteDepth * 0.72);

  // Pure isotropic analog stipple grain (zero periodic grid/moire lines)
  float grainFine = hash21(gl_FragCoord.xy) - 0.5;
  float grainSub = (hash21(gl_FragCoord.xy * 0.5 + 17.3) - 0.5) * 0.45;
  float midWeight = 0.72 + 0.5 * sin(clamp(field * 3.14159, 0.0, 3.14159));
  col += (grainFine * grainAmp + grainSub * (grainAmp * 0.44)) * midWeight;

  // Soft edge vignette so foreground typography stays crisp
  col *= 1.0 - smoothstep(0.42, 1.1, length(rawUv)) * 0.34;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const CANVAS2D_FALLBACK_STYLES: Record<
  WrappedVisualStyle,
  { bg: string; mid: string; glow: string; rim: string }
> = {
  velvet: {
    bg: '#06030c',
    mid: 'rgba(82, 24, 140, 0.62)',
    glow: 'rgba(148, 86, 224, 0.38)',
    rim: 'rgba(42, 12, 74, 0.48)',
  },
  dusk: {
    bg: '#090d16',
    mid: 'rgba(72, 38, 48, 0.6)',
    glow: 'rgba(164, 92, 48, 0.4)',
    rim: 'rgba(24, 38, 68, 0.5)',
  },
  fluted: {
    bg: '#070a12',
    mid: 'rgba(34, 68, 132, 0.6)',
    glow: 'rgba(132, 82, 120, 0.38)',
    rim: 'rgba(64, 88, 152, 0.44)',
  },
  fjord: {
    bg: '#080e17',
    mid: 'rgba(46, 102, 118, 0.58)',
    glow: 'rgba(136, 88, 112, 0.36)',
    rim: 'rgba(26, 56, 78, 0.48)',
  },
  noir: {
    bg: '#06070a',
    mid: 'rgba(42, 52, 70, 0.58)',
    glow: 'rgba(84, 98, 122, 0.34)',
    rim: 'rgba(22, 26, 36, 0.5)',
  },
};

export const WrappedThermalCanvas: React.FC<WrappedThermalCanvasProps> = ({
  mode,
  visualStyle = 'velvet',
  paused = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<ThermalCanvasMode>(mode);
  const styleRef = useRef<WrappedVisualStyle>(visualStyle);
  const pausedRef = useRef<boolean>(paused);

  modeRef.current = mode;
  styleRef.current = visualStyle;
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
          const styleLoc = gl.getUniformLocation(program, 'u_style');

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
            if (styleLoc) {
              gl.uniform1f(
                styleLoc,
                STYLE_INDEX[styleRef.current] ?? STYLE_INDEX.velvet
              );
            }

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

    // Canvas2D dark chiaroscuro fallback + visible orbiting aura clouds + fluted light sweep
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
      const activeStyle = styleRef.current;
      const tone =
        CANVAS2D_FALLBACK_STYLES[activeStyle] ||
        CANVAS2D_FALLBACK_STYLES.velvet;

      ctx2d.fillStyle = tone.bg;
      ctx2d.fillRect(0, 0, w, h);

      const cx1 = w * (0.42 + 0.24 * Math.cos(timeAcc * 0.72));
      const cy1 = h * (0.36 + 0.2 * Math.sin(timeAcc * 0.58));
      const g1 = ctx2d.createRadialGradient(cx1, cy1, 10, cx1, cy1, w * 0.62);
      g1.addColorStop(0, tone.mid);
      g1.addColorStop(0.52, tone.glow);
      g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g1;
      ctx2d.fillRect(0, 0, w, h);

      const cx2 = w * (0.58 - 0.24 * Math.sin(timeAcc * 0.64));
      const cy2 = h * (0.64 - 0.2 * Math.cos(timeAcc * 0.52));
      const g2 = ctx2d.createRadialGradient(cx2, cy2, 10, cx2, cy2, w * 0.64);
      g2.addColorStop(0, tone.glow);
      g2.addColorStop(0.55, tone.mid);
      g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g2;
      ctx2d.fillRect(0, 0, w, h);

      const cx3 = w * (0.5 + 0.28 * Math.sin(timeAcc * 0.46));
      const cy3 = h * (0.5 + 0.22 * Math.cos(timeAcc * 0.42));
      const g3 = ctx2d.createRadialGradient(cx3, cy3, 8, cx3, cy3, w * 0.52);
      g3.addColorStop(0, tone.rim);
      g3.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g3;
      ctx2d.fillRect(0, 0, w, h);

      if (activeStyle === 'fluted') {
        const ribW = Math.max(18, Math.round(w / 26));
        for (let rx = 0; rx < w; rx += ribW) {
          const sweep = 0.04 + 0.035 * Math.sin(rx * 0.025 - timeAcc * 1.6);
          const rg = ctx2d.createLinearGradient(rx, 0, rx + ribW, 0);
          rg.addColorStop(0, `rgba(255, 255, 255, ${sweep.toFixed(3)})`);
          rg.addColorStop(0.35, 'rgba(255, 255, 255, 0.01)');
          rg.addColorStop(0.65, 'rgba(5, 7, 13, 0.22)');
          rg.addColorStop(1, `rgba(255, 255, 255, ${sweep.toFixed(3)})`);
          ctx2d.fillStyle = rg;
          ctx2d.fillRect(rx, 0, ribW, h);
        }
      }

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
