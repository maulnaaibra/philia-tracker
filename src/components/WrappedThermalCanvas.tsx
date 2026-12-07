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
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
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
    p = rot * p * 1.92;
    a *= 0.5;
  }
  return v;
}

vec3 thermalLut(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.075, 0.075, 0.088); // matte charcoal
  vec3 c1 = vec3(0.24, 0.11, 0.55);    // deep violet
  vec3 c2 = vec3(0.14, 0.39, 0.94);    // cobalt blue
  vec3 c3 = vec3(0.12, 0.83, 0.91);    // neon cyan
  vec3 c4 = vec3(0.72, 0.95, 0.36);    // acid lime
  vec3 c5 = vec3(0.99, 0.54, 0.18);    // tangerine
  vec3 c6 = vec3(1.00, 0.25, 0.22);    // hot coral
  vec3 c7 = vec3(1.00, 0.93, 0.82);    // incandescent core

  if (t < 0.14) return mix(c0, c1, smoothstep(0.02, 0.14, t));
  if (t < 0.30) return mix(c1, c2, (t - 0.14) / 0.16);
  if (t < 0.46) return mix(c2, c3, (t - 0.30) / 0.16);
  if (t < 0.62) return mix(c3, c4, (t - 0.46) / 0.16);
  if (t < 0.78) return mix(c4, c5, (t - 0.62) / 0.16);
  if (t < 0.91) return mix(c5, c6, (t - 0.78) / 0.13);
  return mix(c6, c7, (t - 0.91) / 0.09);
}

void main() {
  vec2 aspect = vec2(u_res.x / max(1.0, u_res.y), 1.0);
  vec2 uv = (v_uv - 0.5) * aspect;
  float dist = length(uv);
  float t = u_time;

  float n1 = fbm(uv * 1.9 + vec2(t * 0.16, -t * 0.12));
  float n2 = fbm(uv * 2.8 - vec2(t * 0.11, t * 0.14) + n1 * 0.65);

  float field = 0.0;

  if (u_mode < 0.5) {
    // 0: waves — organic edge ribbons leaving center crisp & matte
    float edgeMask = smoothstep(0.18, 0.72, dist);
    float band = sin(uv.x * 2.8 + uv.y * 2.2 + n1 * 5.2 + t * 0.55) * 0.5 + 0.5;
    field = edgeMask * (0.28 + 0.76 * pow(band, 1.35)) * (0.55 + 0.55 * n2);
  } else if (u_mode < 1.5) {
    // 1: rings — hypnotic 360 thermal halo ring
    float ringDist = abs(dist - (0.37 + 0.04 * sin(atan(uv.y, uv.x) * 3.0 + t * 0.7 + n1 * 2.5)));
    float halo = exp(-ringDist * 8.2);
    float edgeGlow = smoothstep(0.46, 0.86, dist) * 0.36;
    field = clamp(halo * (0.72 + 0.35 * n2) + edgeGlow * n1, 0.0, 1.0);
  } else if (u_mode < 2.5) {
    // 2: prism — diagonal iridescent thermal folds
    float diag = sin((uv.x * 0.85 - uv.y * 1.15) * 4.5 + n1 * 4.4 - t * 0.65) * 0.5 + 0.5;
    float edge = smoothstep(0.15, 0.68, dist);
    field = clamp((diag * 0.68 + n2 * 0.35) * (0.45 + 0.65 * edge), 0.0, 1.0);
  } else if (u_mode < 3.5) {
    // 3: orbit — dual converging twin plasma orbs
    vec2 p1 = vec2(-0.22 + 0.08 * cos(t * 0.7), -0.14 + 0.06 * sin(t * 0.55));
    vec2 p2 = vec2(0.22 - 0.08 * cos(t * 0.7), 0.14 - 0.06 * sin(t * 0.55));
    float o1 = exp(-length(uv - p1) * 4.8);
    float o2 = exp(-length(uv - p2) * 4.8);
    float crest = smoothstep(0.55, 0.95, abs(uv.y)) * 0.35;
    field = clamp((o1 + o2) * 0.68 + n1 * 0.24 + crest, 0.0, 1.0);
  } else if (u_mode < 4.5) {
    // 4: warp — radiating midnight-cobalt & neon streaks
    float ang = atan(uv.y, uv.x);
    float rays = pow(abs(sin(ang * 14.0 + sin(t * 0.5) * 1.2 + n1 * 1.8)), 6.0);
    float streakMask = smoothstep(0.12, 0.68, dist);
    float starNoise = smoothstep(0.56, 0.92, rays) * streakMask;
    vec3 base = mix(vec3(0.055, 0.06, 0.12), vec3(0.11, 0.14, 0.36), streakMask * 0.85);
    vec3 beam = mix(vec3(0.28, 0.52, 0.98), vec3(0.75, 0.88, 1.0), starNoise);
    vec3 col = mix(base, beam, starNoise * 0.88);
    float grain = (hash21(gl_FragCoord.xy + floor(t * 20.0) * 17.7) - 0.5) * 0.08;
    col += grain;
    col *= 1.0 - smoothstep(0.45, 1.08, dist) * 0.35;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    return;
  } else {
    // 5: arc — sweeping lower & upper luminous thermal crescent
    float wave = sin(uv.x * 3.1 + t * 0.45 + n1 * 2.6) * 0.12;
    float bottomBand = exp(-abs(uv.y + 0.34 + wave) * 6.5);
    float topBand = exp(-abs(uv.y - 0.42 - wave * 0.8) * 7.2);
    field = clamp((bottomBand * 0.88 + topBand * 0.65) * (0.68 + 0.42 * n2), 0.0, 1.0);
  }

  vec3 col = thermalLut(field);

  // Authentic analog film grain stepped ~20fps + gentle vignette
  float grain = (hash21(gl_FragCoord.xy + floor(t * 20.0) * 19.3) - 0.5) * 0.085;
  col += grain;
  col *= 1.0 - smoothstep(0.42, 1.08, dist) * 0.28;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export const WrappedThermalCanvas: React.FC<WrappedThermalCanvasProps> = ({
  mode,
  paused = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modeRef = useRef<number>(MODE_INDEX[mode]);
  const pausedRef = useRef<boolean>(paused);

  modeRef.current = MODE_INDEX[mode];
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
      const scale = 0.55;
      const targetW = Math.max(240, Math.round(w * scale));
      const targetH = Math.max(180, Math.round(h * scale));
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
            if (modeLoc) gl.uniform1f(modeLoc, modeRef.current);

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

    // Canvas2D software fallback with multi-stop thermal gradients + film grain
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) {
      return () => resizeObserver?.disconnect();
    }

    const grainTile = document.createElement('canvas');
    grainTile.width = 96;
    grainTile.height = 96;
    const gctx = grainTile.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(96, 96);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(Math.random() * 255);
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 24;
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
      ctx2d.fillStyle = '#121215';
      ctx2d.fillRect(0, 0, w, h);

      const cx1 = w * (0.22 + 0.1 * Math.cos(timeAcc * 0.55));
      const cy1 = h * (0.2 + 0.1 * Math.sin(timeAcc * 0.48));
      const g1 = ctx2d.createRadialGradient(cx1, cy1, 10, cx1, cy1, w * 0.65);
      g1.addColorStop(0, 'rgba(255, 66, 56, 0.72)');
      g1.addColorStop(0.38, 'rgba(251, 146, 60, 0.44)');
      g1.addColorStop(0.68, 'rgba(132, 204, 22, 0.25)');
      g1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx2d.fillStyle = g1;
      ctx2d.fillRect(0, 0, w, h);

      const cx2 = w * (0.78 - 0.1 * Math.sin(timeAcc * 0.5));
      const cy2 = h * (0.8 - 0.1 * Math.cos(timeAcc * 0.42));
      const g2 = ctx2d.createRadialGradient(cx2, cy2, 10, cx2, cy2, w * 0.7);
      g2.addColorStop(0, 'rgba(34, 211, 238, 0.68)');
      g2.addColorStop(0.45, 'rgba(59, 130, 246, 0.42)');
      g2.addColorStop(0.75, 'rgba(139, 92, 246, 0.22)');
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
