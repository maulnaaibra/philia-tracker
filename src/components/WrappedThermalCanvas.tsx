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
  ocean: 0,
  glacier: 1,
  horizon: 2,
  twilight: 3,
  silver: 4,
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

vec3 triPalette(float t, vec3 a, vec3 b, vec3 c) {
  t = clamp(t, 0.0, 1.0);
  if (t < 0.5) {
    return mix(a, b, smoothstep(0.0, 0.5, t));
  }
  return mix(b, c, smoothstep(0.5, 1.0, t));
}

void main() {
  vec2 aspect = vec2(u_res.x / max(1.0, u_res.y), 1.0);
  vec2 rawUv = (v_uv - 0.5) * aspect;
  vec2 uv = rawUv;
  float t = u_time;

  // Optical vertical fluted-glass cylindrical refraction when u_style == 1 (Glacier Prism)
  float fluteDepth = 0.0;
  float fluteCaustic = 0.0;
  if (abs(u_style - 1.0) < 0.5) {
    float cols = max(20.0, floor(u_res.x / 34.0));
    float phase = fract(v_uv.x * cols);
    float lens = sin((phase - 0.5) * 3.14159);
    uv.x += lens * 0.04 * aspect.x;
    float ribCurve = smoothstep(0.0, 0.18, phase) * (1.0 - smoothstep(0.82, 1.0, phase));
    float glassSpec = exp(-abs(phase - 0.16) * 18.0) * 0.065;
    fluteDepth = (ribCurve - 0.5) * 0.075 + glassSpec;
    fluteCaustic = 0.5 + 0.5 * sin(v_uv.x * 2.6 - t * 1.35 + rawUv.y * 1.2);
  }

  float n1 = fbm(uv * 1.45 + vec2(t * 0.42, -t * 0.34));
  float n2 = fbm(uv * 2.1 - vec2(t * 0.36, t * 0.44) + n1 * 0.55);
  vec2 flowUv = uv + vec2(n1 - 0.5, n2 - 0.5) * 0.32;
  float dist = length(flowUv);

  float field = 0.0;

  if (u_mode < 0.5) {
    // 0: waves — two unmistakable fluid liquid-aurora silk ribbons + gliding orb
    float wave1 = 0.24 * sin(flowUv.x * 2.0 - t * 1.35 + n1 * 1.7) - 0.14;
    float ribbon1 = exp(-abs(flowUv.y - wave1) * 3.8);
    float wave2 = 0.27 * cos(flowUv.x * 1.6 + t * 1.05 - n2 * 1.5) + 0.16;
    float ribbon2 = exp(-abs(flowUv.y - wave2) * 4.2);
    vec2 orbPos = vec2(0.58 * sin(t * 0.78), 0.30 * cos(t * 0.60));
    float orbGlow = exp(-length(flowUv - orbPos) * 2.2) * 0.58;
    field = clamp(ribbon1 * 0.74 + ribbon2 * 0.62 + orbGlow + n2 * 0.18, 0.0, 1.0);
  } else if (u_mode < 1.5) {
    // 1: rings — expanding ocean ripples + orbiting glint on breathing halo
    float ang = atan(flowUv.y, flowUv.x);
    float ripples = pow(1.0 - abs(fract(dist * 2.0 - t * 0.45) * 2.0 - 1.0), 2.2) * 0.65;
    float breath = 0.38 + 0.05 * sin(t * 0.92);
    float halo = exp(-abs(dist - breath) * 5.2);
    float comet = 0.65 + 0.35 * cos(ang - t * 1.45);
    field = clamp(ripples * 0.58 + halo * comet + n1 * 0.16, 0.0, 1.0);
  } else if (u_mode < 2.5) {
    // 2: prism — diagonal multi-color aurora silk curtains + counter-wave
    float diagA = pow(sin((flowUv.x * 1.2 - flowUv.y * 0.85) * 3.1 - t * 1.28 + n1 * 2.1) * 0.5 + 0.5, 1.65);
    float diagB = pow(sin((flowUv.x * 0.7 + flowUv.y * 1.1) * 2.3 + t * 0.95) * 0.5 + 0.5, 1.8);
    field = clamp(diagA * 0.68 + diagB * 0.44 + n2 * 0.15, 0.0, 1.0);
  } else if (u_mode < 3.5) {
    // 3: orbit — dual wide-orbiting multi-color aurora spheres
    vec2 p1 = vec2(-0.36 * cos(t * 0.96), 0.24 * sin(t * 0.82));
    vec2 p2 = vec2(0.36 * cos(t * 0.96), -0.24 * sin(t * 0.82));
    float o1 = exp(-length(flowUv - p1) * 2.9);
    float o2 = exp(-length(flowUv - p2) * 2.9);
    field = clamp((o1 + o2) * 0.72 + n1 * 0.18, 0.0, 1.0);
  } else if (u_mode < 4.5) {
    // 4: warp — smoothly rotating radial aurora rays + traveling wave pulse
    float ang = atan(flowUv.y, flowUv.x);
    float rays = pow(abs(sin(ang * 8.0 + t * 0.82 + n1 * 1.4)), 4.6);
    float pulse = 0.5 + 0.5 * sin(dist * 6.5 - t * 2.1);
    float mask = smoothstep(0.10, 0.82, length(rawUv));
    field = clamp(rays * mask * 0.68 + pulse * mask * 0.34 + n2 * 0.16, 0.0, 1.0);
  } else {
    // 5: arc — flowing top & bottom horizon ribbons keeping center poster clean
    float waveTop = 0.38 + 0.11 * sin(flowUv.x * 2.3 + t * 1.18 + n1 * 1.6);
    float waveBot = -0.38 + 0.11 * cos(flowUv.x * 2.1 - t * 1.05 + n2 * 1.5);
    float arcT = exp(-abs(flowUv.y - waveTop) * 4.4);
    float arcB = exp(-abs(flowUv.y - waveBot) * 4.4);
    field = clamp(arcT * 0.78 + arcB * 0.78 + n1 * 0.16, 0.0, 1.0);
  }

  // Flowing multi-color spectrum coordinate decoupled from shape luminance
  float chroma = clamp(
    0.5 + 0.5 * sin(uv.x * 1.5 - uv.y * 1.1 + t * 0.72 + n2 * 2.2),
    0.0,
    1.0
  );

  vec3 cBase = vec3(0.024, 0.048, 0.098);
  vec3 cToneA = vec3(0.10, 0.38, 0.78);
  vec3 cToneB = vec3(0.20, 0.72, 0.92);
  vec3 cToneC = vec3(0.34, 0.82, 0.76);
  vec3 cCrest = vec3(0.70, 0.92, 0.98);
  float grainAmp = 0.094;

  if (u_style < 0.5) {
    // 0: Philia Aurora (Ocean Blue -> Sky Cyan -> Seafoam Mint + subtle periwinkle shimmer)
    cBase = vec3(0.024, 0.048, 0.098);
    cToneA = vec3(0.10, 0.38, 0.78);
    cToneB = vec3(0.20, 0.72, 0.92);
    cToneC = mix(vec3(0.34, 0.82, 0.76), vec3(0.48, 0.52, 0.88), n1 * 0.45);
    cCrest = vec3(0.68, 0.91, 0.99);
    grainAmp = 0.094;
  } else if (u_style < 1.5) {
    // 1: Glacier Prism (Sapphire -> Ice Cyan -> Soft Lavender Mist behind optical fluted glass)
    field = clamp(field * 0.78 + fluteCaustic * 0.24, 0.0, 1.0);
    cBase = vec3(0.024, 0.050, 0.105);
    cToneA = vec3(0.14, 0.38, 0.80);
    cToneB = vec3(0.30, 0.76, 0.94);
    cToneC = vec3(0.62, 0.54, 0.88);
    cCrest = vec3(0.76, 0.91, 0.99);
    grainAmp = 0.104;
  } else if (u_style < 2.5) {
    // 2: Calm Horizon (Spotify-like soothing blend: Deep Teal -> Calm Mint -> Soft Peach-Coral mist)
    cBase = vec3(0.028, 0.054, 0.084);
    cToneA = vec3(0.09, 0.48, 0.54);
    cToneB = vec3(0.32, 0.78, 0.70);
    cToneC = vec3(0.84, 0.58, 0.52);
    cCrest = vec3(0.82, 0.94, 0.90);
    grainAmp = 0.088;
  } else if (u_style < 3.5) {
    // 3: Soft Twilight (Cobalt -> Soft Periwinkle -> Dewy Cyan)
    cBase = vec3(0.028, 0.040, 0.096);
    cToneA = vec3(0.18, 0.38, 0.84);
    cToneB = vec3(0.48, 0.54, 0.92);
    cToneC = vec3(0.34, 0.80, 0.90);
    cCrest = vec3(0.76, 0.86, 0.99);
    grainAmp = 0.096;
  } else {
    // 4: Denoise Mist (Clean matte obsidian -> Cool Ice-Slate -> Silver Mist)
    cBase = vec3(0.028, 0.036, 0.056);
    cToneA = vec3(0.18, 0.24, 0.35);
    cToneB = vec3(0.38, 0.48, 0.64);
    cToneC = vec3(0.62, 0.70, 0.80);
    cCrest = vec3(0.82, 0.87, 0.94);
    grainAmp = 0.112;
  }

  vec3 auroraHue = triPalette(chroma, cToneA, cToneB, cToneC);
  float glowMix = smoothstep(0.04, 0.92, field);
  vec3 col = mix(cBase, auroraHue, glowMix * 0.74);
  col += cCrest * smoothstep(0.72, 1.0, field) * 0.10;
  col += vec3(fluteDepth * 0.34, fluteDepth * 0.48, fluteDepth * 0.64);

  // Calm chiaroscuro tone map: compress the bright wash so hue stays alive without glare
  float luma = clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  col = clamp(col / (1.0 + luma * 0.55), 0.0, 1.0);

  // Crackly analog grain (kresek-kresek): re-seeded ~24x per second so it never looks frozen
  float gFrame = mod(floor(u_time * 24.0), 23.0);
  float grainFine = hash21(gl_FragCoord.xy + gFrame * vec2(13.0, 29.0)) - 0.5;
  float grainSub =
    (hash21(gl_FragCoord.xy * 0.5 + 17.3 + gFrame * vec2(7.0, 19.0)) - 0.5) * 0.45;
  float midWeight = 0.74 + 0.46 * sin(clamp(field * 3.14159, 0.0, 3.14159));
  col += (grainFine * grainAmp + grainSub * (grainAmp * 0.44)) * midWeight;

  // Deep edge vignette so UI text stays sharp & restful
  col *= 1.0 - smoothstep(0.42, 1.10, length(rawUv)) * 0.34;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

const CANVAS2D_FALLBACK_STYLES: Record<
  WrappedVisualStyle,
  { bg: string; toneA: string; toneB: string; toneC: string; waveA: string; waveB: string }
> = {
  ocean: {
    bg: '#060c18',
    toneA: 'rgba(26, 98, 198, 0.56)',
    toneB: 'rgba(52, 184, 236, 0.44)',
    toneC: 'rgba(86, 210, 194, 0.38)',
    waveA: 'rgba(125, 211, 252, 0.34)',
    waveB: 'rgba(94, 234, 212, 0.28)',
  },
  glacier: {
    bg: '#060d1a',
    toneA: 'rgba(36, 98, 204, 0.54)',
    toneB: 'rgba(76, 194, 240, 0.44)',
    toneC: 'rgba(158, 138, 224, 0.36)',
    waveA: 'rgba(186, 230, 253, 0.32)',
    waveB: 'rgba(167, 139, 250, 0.26)',
  },
  horizon: {
    bg: '#070e15',
    toneA: 'rgba(22, 122, 138, 0.54)',
    toneB: 'rgba(82, 200, 178, 0.42)',
    toneC: 'rgba(214, 148, 132, 0.34)',
    waveA: 'rgba(94, 234, 212, 0.30)',
    waveB: 'rgba(242, 181, 159, 0.26)',
  },
  twilight: {
    bg: '#070a16',
    toneA: 'rgba(46, 98, 214, 0.54)',
    toneB: 'rgba(122, 138, 235, 0.42)',
    toneC: 'rgba(86, 204, 230, 0.36)',
    waveA: 'rgba(165, 180, 252, 0.32)',
    waveB: 'rgba(103, 232, 249, 0.26)',
  },
  silver: {
    bg: '#07090e',
    toneA: 'rgba(46, 62, 88, 0.54)',
    toneB: 'rgba(96, 122, 162, 0.42)',
    toneC: 'rgba(158, 178, 204, 0.32)',
    waveA: 'rgba(203, 213, 225, 0.26)',
    waveB: 'rgba(148, 163, 184, 0.22)',
  },
};

function probeWebglSupport(): boolean {
  try {
    const probe = document.createElement('canvas');
    probe.width = 4;
    probe.height = 4;
    const pgl = probe.getContext('webgl', { alpha: false, depth: false });
    if (!pgl) return false;
    const compile = (type: number, source: string) => {
      const sh = pgl.createShader(type);
      if (!sh) return null;
      pgl.shaderSource(sh, source);
      pgl.compileShader(sh);
      if (!pgl.getShaderParameter(sh, pgl.COMPILE_STATUS)) {
        console.warn('[PhiliaWrapped] Shader compile check failed:', pgl.getShaderInfoLog(sh));
        pgl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(pgl.VERTEX_SHADER, VERT_SHADER);
    const fs = compile(pgl.FRAGMENT_SHADER, FRAG_SHADER);
    const prog = vs && fs ? pgl.createProgram() : null;
    let ok = false;
    if (prog && vs && fs) {
      pgl.attachShader(prog, vs);
      pgl.attachShader(prog, fs);
      pgl.linkProgram(prog);
      ok = Boolean(pgl.getProgramParameter(prog, pgl.LINK_STATUS));
      if (!ok) {
        console.warn('[PhiliaWrapped] Shader link check failed:', pgl.getProgramInfoLog(prog));
      }
      pgl.deleteProgram(prog);
    }
    if (vs) pgl.deleteShader(vs);
    if (fs) pgl.deleteShader(fs);
    return ok;
  } catch {
    return false;
  }
}

export const WrappedThermalCanvas: React.FC<WrappedThermalCanvasProps> = ({
  mode,
  visualStyle = 'ocean',
  paused = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<ThermalCanvasMode>(mode);
  const styleRef = useRef<WrappedVisualStyle>(visualStyle);
  const pausedRef = useRef<boolean>(paused);
  const wakeRef = useRef<(() => void) | null>(null);

  modeRef.current = mode;
  styleRef.current = visualStyle;
  pausedRef.current = paused;

  useEffect(() => {
    wakeRef.current?.();
  }, [paused, mode, visualStyle]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    let intersectionObserver: IntersectionObserver | null = null;
    let isInViewport = true;
    let isTabVisible =
      typeof document === 'undefined'
        ? true
        : document.visibilityState === 'visible';
    let timeAcc = 1.6;
    let lastNow = performance.now();
    let lastDrawNow = 0;
    let drawOnce: ((now: number, force?: boolean) => void) | null = null;
    let disposed = false;

    const MIN_FRAME_INTERVAL_MS = 33; // ~30fps: silky smooth aurora, half the GPU/battery cost

    const syncSize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const scale = 0.55;
      const targetW = Math.max(240, Math.round(w * scale));
      const targetH = Math.max(160, Math.round(h * scale));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        if (drawOnce) drawOnce(performance.now(), true);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const shouldAnimate = () =>
      !disposed && isInViewport && isTabVisible && !pausedRef.current;

    const tick = (now: number) => {
      rafId = 0;
      if (disposed || !isInViewport || !isTabVisible) return;
      if (!pausedRef.current && now - lastDrawNow >= MIN_FRAME_INTERVAL_MS) {
        drawOnce?.(now, false);
        lastDrawNow = now;
      }
      if (shouldAnimate()) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const wakeLoop = () => {
      if (disposed) return;
      lastNow = performance.now();
      if (isInViewport && isTabVisible && drawOnce) {
        drawOnce(lastNow, true);
        lastDrawNow = lastNow;
      }
      if (shouldAnimate() && !rafId) {
        rafId = requestAnimationFrame(tick);
      } else if (!shouldAnimate()) {
        stopLoop();
      }
    };

    wakeRef.current = wakeLoop;

    const onVisibility = () => {
      isTabVisible = document.visibilityState === 'visible';
      if (isTabVisible) wakeLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', onVisibility);

    syncSize();
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(syncSize);
      resizeObserver.observe(canvas.parentElement);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isInViewport = entry ? entry.isIntersecting : true;
          if (isInViewport) wakeLoop();
          else stopLoop();
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(canvas);
    }

    const canUseWebgl = probeWebglSupport();
    const gl = canUseWebgl
      ? canvas.getContext('webgl', {
          alpha: false,
          antialias: false,
          depth: false,
          stencil: false,
          powerPreference: 'high-performance',
        })
      : null;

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
          canvas.dataset.renderer = 'webgl';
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

          const renderWebGl = (now: number, force = false) => {
            const dt = force
              ? 0
              : Math.min(0.08, Math.max(0, (now - lastNow) / 1000));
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
                STYLE_INDEX[styleRef.current] ?? STYLE_INDEX.ocean
              );
            }

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          };

          drawOnce = renderWebGl;
          wakeLoop();

          return () => {
            disposed = true;
            wakeRef.current = null;
            stopLoop();
            document.removeEventListener('visibilitychange', onVisibility);
            resizeObserver?.disconnect();
            intersectionObserver?.disconnect();
            gl.deleteBuffer(buf);
            gl.deleteShader(vs);
            gl.deleteShader(fs);
            gl.deleteProgram(program);
          };
        }
      }
    }

    // Canvas2D multi-color flowing aurora waves & orbiting orbs fallback
    canvas.dataset.renderer = '2d';
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      return () => {
        disposed = true;
        wakeRef.current = null;
        stopLoop();
        document.removeEventListener('visibilitychange', onVisibility);
        resizeObserver?.disconnect();
        intersectionObserver?.disconnect();
      };
    }

    // Crackly grain: 4 pre-baked noise tiles cycled ~20x/second (cheap enough for weak phones)
    const grainTiles: CanvasPattern[] = [];
    for (let t = 0; t < 4; t++) {
      const tile = document.createElement('canvas');
      tile.width = 128;
      tile.height = 128;
      const tctx = tile.getContext('2d');
      if (!tctx) continue;
      const img = tctx.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 30;
      }
      tctx.putImageData(img, 0, 0);
      const pat = ctx2d.createPattern(tile, 'repeat');
      if (pat) grainTiles.push(pat);
    }

    const drawSineRibbon = (
      w: number,
      h: number,
      yBaseRatio: number,
      ampRatio: number,
      freq: number,
      phase: number,
      color: string,
      thickness: number
    ) => {
      ctx2d.save();
      ctx2d.beginPath();
      const step = Math.max(12, Math.round(w / 32));
      for (let x = -20; x <= w + 20; x += step) {
        const nx = (x / Math.max(1, w)) * Math.PI * 2 * freq;
        const y =
          h * yBaseRatio +
          Math.sin(nx + phase) * (h * ampRatio) +
          Math.cos(nx * 0.65 - phase * 0.7) * (h * ampRatio * 0.45);
        if (x <= -20) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.strokeStyle = color;
      ctx2d.lineWidth = thickness;
      ctx2d.lineCap = 'round';
      ctx2d.globalCompositeOperation = 'screen';
      ctx2d.stroke();
      ctx2d.restore();
    };

    const renderFallback = (now: number, force = false) => {
      const dt = force
        ? 0
        : Math.min(0.08, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      if (!pausedRef.current) timeAcc += dt;

      const w = canvas.width;
      const h = canvas.height;
      const activeStyle = styleRef.current;
      const tone =
        CANVAS2D_FALLBACK_STYLES[activeStyle] ||
        CANVAS2D_FALLBACK_STYLES.ocean;

      ctx2d.fillStyle = tone.bg;
      ctx2d.fillRect(0, 0, w, h);

      const cx1 = w * (0.45 + 0.28 * Math.cos(timeAcc * 0.78));
      const cy1 = h * (0.36 + 0.22 * Math.sin(timeAcc * 0.64));
      const g1 = ctx2d.createRadialGradient(cx1, cy1, 10, cx1, cy1, w * 0.6);
      g1.addColorStop(0, tone.toneA);
      g1.addColorStop(0.55, tone.toneB);
      g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g1;
      ctx2d.fillRect(0, 0, w, h);

      const cx2 = w * (0.55 - 0.28 * Math.sin(timeAcc * 0.68));
      const cy2 = h * (0.62 - 0.22 * Math.cos(timeAcc * 0.56));
      const g2 = ctx2d.createRadialGradient(cx2, cy2, 10, cx2, cy2, w * 0.62);
      g2.addColorStop(0, tone.toneB);
      g2.addColorStop(0.58, tone.toneC);
      g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g2;
      ctx2d.fillRect(0, 0, w, h);

      drawSineRibbon(
        w,
        h,
        0.42,
        0.13,
        1.2,
        -timeAcc * 1.3,
        tone.waveA,
        Math.max(36, h * 0.14)
      );
      drawSineRibbon(
        w,
        h,
        0.58,
        0.15,
        0.95,
        timeAcc * 1.05,
        tone.waveB,
        Math.max(42, h * 0.16)
      );

      if (activeStyle === 'glacier') {
        const ribW = Math.max(18, Math.round(w / 26));
        for (let rx = 0; rx < w; rx += ribW) {
          const sweep = 0.04 + 0.038 * Math.sin(rx * 0.025 - timeAcc * 1.65);
          const rg = ctx2d.createLinearGradient(rx, 0, rx + ribW, 0);
          rg.addColorStop(0, `rgba(186, 230, 253, ${sweep.toFixed(3)})`);
          rg.addColorStop(0.35, 'rgba(255, 255, 255, 0.01)');
          rg.addColorStop(0.65, 'rgba(5, 11, 24, 0.2)');
          rg.addColorStop(1, `rgba(186, 230, 253, ${sweep.toFixed(3)})`);
          ctx2d.fillStyle = rg;
          ctx2d.fillRect(rx, 0, ribW, h);
        }
      }

      if (grainTiles.length) {
        const gStep = Math.floor(timeAcc * 10);
        const gPattern = grainTiles[gStep % grainTiles.length];
        const gx = (gStep * 41) % 128;
        const gy = (gStep * 73) % 128;
        ctx2d.save();
        ctx2d.translate(-gx, -gy);
        ctx2d.fillStyle = gPattern;
        ctx2d.fillRect(0, 0, w + 128, h + 128);
        ctx2d.restore();
      }
    };

    drawOnce = renderFallback;
    wakeLoop();
    return () => {
      disposed = true;
      wakeRef.current = null;
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibility);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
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
