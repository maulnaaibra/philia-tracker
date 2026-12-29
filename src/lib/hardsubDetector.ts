import { supabase } from './supabase';
import {
  AI_SYNC_WORKER_URL,
  type WatchSubtitleMaskRect,
} from './youtubeTranscript';

export interface HardsubDetectResult {
  found: boolean;
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
  rect?: WatchSubtitleMaskRect;
  engine: 'ai-vision' | 'frame-analysis';
}

function finalizeRect(
  topPct: number,
  leftPct: number,
  widthPct: number,
  heightPct: number,
  addMargin: boolean
): {
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
  rect: WatchSubtitleMaskRect;
} {
  const margin = addMargin ? 3 : 0;
  const rawTop = Math.max(0, Math.min(96, topPct - margin));
  const rawLeft = Math.max(0, Math.min(94, leftPct - margin));
  const rawRight = Math.min(100, Math.max(rawLeft + 6, leftPct + widthPct + margin));
  const rawBottom = Math.min(100, Math.max(rawTop + 4, topPct + heightPct + margin));

  const finalLeft = rawRight - rawLeft >= 55 ? 0 : rawLeft;
  const finalWidth = rawRight - rawLeft >= 55 ? 100 : rawRight - rawLeft;
  const finalTop = rawTop;
  const finalHeight = rawBottom - rawTop;

  return {
    topPct: Math.round(finalTop * 10) / 10,
    leftPct: Math.round(finalLeft * 10) / 10,
    widthPct: Math.round(finalWidth * 10) / 10,
    heightPct: Math.round(finalHeight * 10) / 10,
    rect: {
      left: Math.round((finalLeft / 100) * 10000) / 10000,
      top: Math.round((finalTop / 100) * 10000) / 10000,
      width: Math.round((finalWidth / 100) * 10000) / 10000,
      height: Math.round((finalHeight / 100) * 10000) / 10000,
    },
  };
}

function loadImageCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function captureLocalVideoFrames(
  videoEl: HTMLVideoElement
): Promise<string[]> {
  if (!videoEl.videoWidth || !videoEl.videoHeight) return [];
  const frames: string[] = [];
  const maxW = 480;
  const scale = Math.min(1, maxW / videoEl.videoWidth);
  const w = Math.max(120, Math.round(videoEl.videoWidth * scale));
  const h = Math.max(68, Math.round(videoEl.videoHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];

  const captureCurrent = () => {
    try {
      ctx.drawImage(videoEl, 0, 0, w, h);
      frames.push(canvas.toDataURL('image/jpeg', 0.72));
    } catch {
      // ignore tainted canvas
    }
  };

  captureCurrent();

  const origTime = videoEl.currentTime;
  const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
  const targets = [origTime + 3, origTime + 8].filter(
    (t) => duration > 2 && t < duration - 0.5
  );

  if (targets.length > 0 && videoEl.readyState >= 2) {
    const wasPaused = videoEl.paused;
    for (const t of targets) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 900);
        const onSeeked = () => {
          window.clearTimeout(timer);
          videoEl.removeEventListener('seeked', onSeeked);
          captureCurrent();
          resolve();
        };
        videoEl.addEventListener('seeked', onSeeked);
        try {
          videoEl.currentTime = t;
        } catch {
          window.clearTimeout(timer);
          videoEl.removeEventListener('seeked', onSeeked);
          resolve();
        }
      });
    }
    try {
      videoEl.currentTime = origTime;
      if (!wasPaused) void videoEl.play();
    } catch {
      // ignore restore failure
    }
  }
  return frames;
}

function getRowLuminanceAvg(
  data: Uint8ClampedArray,
  w: number,
  y: number
): number {
  let sum = 0;
  const rowOff = y * w * 4;
  for (let x = 0; x < w; x += 2) {
    const i = rowOff + x * 4;
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / Math.ceil(w / 2);
}

function drawCroppedFrame(
  source: HTMLImageElement,
  canvas: HTMLCanvasElement
): ImageData | null {
  const srcW = source.naturalWidth || source.width;
  const srcH = source.naturalHeight || source.height;
  if (!srcW || !srcH) return null;

  const probeW = 240;
  const probeH = Math.max(120, Math.round((srcH / srcW) * probeW));
  canvas.width = probeW;
  canvas.height = probeH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, probeW, probeH);
  const full = ctx.getImageData(0, 0, probeW, probeH);

  // Detect 4:3 letterbox black bars (common on i.ytimg.com hq1/hq2/hq3.jpg)
  let cropTop = 0;
  let cropBottom = probeH;
  if (Math.abs(srcW / srcH - 4 / 3) < 0.08) {
    const topBand = Math.round(probeH * 0.125);
    const botBand = Math.round(probeH * 0.125);
    let topBlack = 0;
    let botBlack = 0;
    for (let y = 0; y < topBand; y += 1) {
      if (getRowLuminanceAvg(full.data, probeW, y) < 16) topBlack += 1;
    }
    for (let y = probeH - botBand; y < probeH; y += 1) {
      if (getRowLuminanceAvg(full.data, probeW, y) < 16) botBlack += 1;
    }
    if (topBlack >= topBand * 0.7 && botBlack >= botBand * 0.7) {
      cropTop = topBand;
      cropBottom = probeH - botBand;
    }
  }

  const outW = 240;
  const outH = 135;
  canvas.width = outW;
  canvas.height = outH;
  const srcCropTop = (cropTop / probeH) * srcH;
  const srcCropH = ((cropBottom - cropTop) / probeH) * srcH;
  ctx.drawImage(source, 0, srcCropTop, srcW, srcCropH, 0, 0, outW, outH);
  return ctx.getImageData(0, 0, outW, outH);
}

function analyzeImageDataFrames(frames: ImageData[]): HardsubDetectResult {
  if (frames.length === 0) {
    return {
      found: false,
      topPct: 0,
      leftPct: 0,
      widthPct: 0,
      heightPct: 0,
      engine: 'frame-analysis',
    };
  }
  const w = frames[0].width;
  const h = frames[0].height;
  const rowScores = new Float32Array(h);
  const colHitCounts = new Array<Float32Array>(h);
  for (let y = 0; y < h; y += 1) colHitCounts[y] = new Float32Array(w);

  for (const frame of frames) {
    const d = frame.data;
    const lum = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i += 1) {
      const o = i * 4;
      lum[i] = Math.round(0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]);
    }
    for (let y = 2; y < h - 2; y += 1) {
      let edges = 0;
      const rowCol = colHitCounts[y];
      for (let x = 2; x < w - 2; x += 1) {
        const idx = y * w + x;
        const c = lum[idx];
        const l = lum[idx - 1];
        const r = lum[idx + 1];
        const u = lum[idx - w];
        const dn = lum[idx + w];
        const gx = Math.abs(r - l);
        const gy = Math.abs(dn - u);
        // Strong text-like stroke: sharp luminance transition with bright or dark ink near opposite neighbor
        const isHighContrast =
          (gx >= 72 || gy >= 72) &&
          ((c >= 195 && Math.min(l, r, u, dn) <= 95) ||
            (c <= 70 && Math.max(l, r, u, dn) >= 185));
        if (isHighContrast) {
          edges += 1;
          rowCol[x] += 1;
        }
      }
      rowScores[y] += edges / w;
    }
  }

  for (let y = 0; y < h; y += 1) {
    rowScores[y] /= frames.length;
  }

  const scanZone = (yStartPct: number, yEndPct: number) => {
    const y0 = Math.max(0, Math.floor((yStartPct / 100) * h));
    const y1 = Math.min(h - 1, Math.ceil((yEndPct / 100) * h));
    const threshold = 0.042;
    let bestScore = 0;
    let bestStart = -1;
    let bestEnd = -1;

    let runStart = -1;
    let runSum = 0;
    let runGap = 0;

    for (let y = y0; y <= y1; y += 1) {
      if (rowScores[y] >= threshold) {
        if (runStart < 0) {
          runStart = y;
          runSum = 0;
        }
        runSum += rowScores[y];
        runGap = 0;
      } else if (runStart >= 0) {
        runGap += 1;
        if (runGap > 4 || y === y1) {
          const end = y - runGap;
          const span = end - runStart + 1;
          if (span >= 4 && runSum > bestScore) {
            bestScore = runSum;
            bestStart = runStart;
            bestEnd = end;
          }
          runStart = -1;
          runSum = 0;
          runGap = 0;
        }
      }
    }
    if (runStart >= 0) {
      const span = y1 - runStart + 1;
      if (span >= 4 && runSum > bestScore) {
        bestScore = runSum;
        bestStart = runStart;
        bestEnd = y1;
      }
    }

    if (bestStart < 0 || bestScore < 0.36) return null;

    let minX = w;
    let maxX = 0;
    for (let y = bestStart; y <= bestEnd; y += 1) {
      const rowCol = colHitCounts[y];
      for (let x = 0; x < w; x += 1) {
        if (rowCol[x] >= Math.max(1, frames.length * 0.34)) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxX <= minX || maxX - minX < w * 0.14) return null;

    return {
      score: bestScore,
      topPct: (bestStart / h) * 100,
      heightPct: ((bestEnd - bestStart + 1) / h) * 100,
      leftPct: (minX / w) * 100,
      widthPct: ((maxX - minX + 1) / w) * 100,
    };
  };

  const bottomBand = scanZone(55, 97);
  const topBand = scanZone(2, 28);
  const chosen =
    bottomBand && (!topBand || bottomBand.score >= topBand.score * 0.75)
      ? bottomBand
      : topBand;

  if (!chosen) {
    return {
      found: false,
      topPct: 0,
      leftPct: 0,
      widthPct: 0,
      heightPct: 0,
      engine: 'frame-analysis',
    };
  }

  const finalBox = finalizeRect(
    chosen.topPct,
    chosen.leftPct,
    chosen.widthPct,
    chosen.heightPct,
    true
  );

  return {
    found: true,
    ...finalBox,
    engine: 'frame-analysis',
  };
}

async function tryBackendVisionDetect(payload: {
  videoId?: string | null;
  timestamp: number;
  frames?: string[];
}): Promise<HardsubDetectResult | null> {
  const endpoints: Array<{ url: string; needAuth: boolean }> = [];
  if (AI_SYNC_WORKER_URL) {
    endpoints.push({
      url: `${AI_SYNC_WORKER_URL}/api/watch/detect-hardsub`,
      needAuth: false,
    });
  }
  const supaUrl = (
    (import.meta.env.VITE_SUPABASE_URL as string | undefined) || ''
  ).replace(/\/+$/, '');
  if (supaUrl) {
    endpoints.push({
      url: `${supaUrl}/functions/v1/detect-hardsub`,
      needAuth: true,
    });
  }

  let token = '';
  try {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token || '';
  } catch {
    // ignore
  }

  for (const ep of endpoints) {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      else if (ep.needAuth) continue;

      const res = await fetch(ep.url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout?.(7000),
      });
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        found?: boolean;
        topPct?: number;
        leftPct?: number;
        widthPct?: number;
        heightPct?: number;
      } | null;
      if (!data || !data.ok || typeof data.found !== 'boolean') continue;
      if (!data.found) {
        return {
          found: false,
          topPct: 0,
          leftPct: 0,
          widthPct: 0,
          heightPct: 0,
          engine: 'ai-vision',
        };
      }
      const box = finalizeRect(
        Number(data.topPct) || 74,
        Number(data.leftPct) || 0,
        Number(data.widthPct) || 100,
        Number(data.heightPct) || 22,
        false
      );
      return {
        found: true,
        ...box,
        engine: 'ai-vision',
      };
    } catch {
      // fall through to next endpoint / client fallback
    }
  }
  return null;
}

export async function detectVideoHardsubArea(opts: {
  videoId?: string | null;
  timestampSec?: number;
  localVideoEl?: HTMLVideoElement | null;
}): Promise<HardsubDetectResult> {
  const videoId = String(opts.videoId || '').trim();
  const timestamp = Math.max(0, Math.round(opts.timestampSec || 0));

  let localFrames: string[] = [];
  if (opts.localVideoEl) {
    localFrames = await captureLocalVideoFrames(opts.localVideoEl);
  }

  // 1) Try Vision AI backend first (home server worker -> Supabase Edge Function)
  if (videoId || localFrames.length > 0) {
    const aiResult = await tryBackendVisionDetect({
      videoId: videoId || undefined,
      timestamp,
      frames: localFrames.length > 0 ? localFrames : undefined,
    });
    if (aiResult) return aiResult;
  }

  // 2) Instant client-side multi-frame contrast/edge analysis fallback
  const canvas = document.createElement('canvas');
  const imageDatas: ImageData[] = [];

  if (localFrames.length > 0) {
    for (const dataUrl of localFrames) {
      const img = await loadImageCors(dataUrl);
      if (!img) continue;
      const d = drawCroppedFrame(img, canvas);
      if (d) imageDatas.push(d);
    }
  } else if (/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    const urls = [
      `https://i.ytimg.com/vi/${videoId}/hq1.jpg`,
      `https://i.ytimg.com/vi/${videoId}/hq2.jpg`,
      `https://i.ytimg.com/vi/${videoId}/hq3.jpg`,
    ];
    const imgs = await Promise.all(urls.map(loadImageCors));
    for (const img of imgs) {
      if (!img) continue;
      const d = drawCroppedFrame(img, canvas);
      if (d) imageDatas.push(d);
    }
  }

  return analyzeImageDataFrames(imageDatas);
}
