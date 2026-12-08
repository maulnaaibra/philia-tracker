import type { VnAnimationStyle } from './epubReaderStore';

export interface VnRevealController {
  finishNow: () => void;
  cancel: () => void;
  isRunning: () => boolean;
  hasUnrevealedLines: () => boolean;
}

export interface VnRevealOptions {
  style: VnAnimationStyle;
  writingMode: 'horizontal' | 'vertical';
  durationPerLineMs: number;
  onComplete?: () => void;
}

const MAX_SLIDE_ANIMATION_MS = 4500;

const NOOP_CONTROLLER: VnRevealController = {
  finishNow: () => {},
  cancel: () => {},
  isRunning: () => false,
  hasUnrevealedLines: () => false,
};

function animationFor(
  style: VnAnimationStyle,
  writingMode: 'horizontal' | 'vertical'
): string {
  if (style === 'blur-in') return 'philia-vn-block-blur';
  if (style === 'slide') {
    return writingMode === 'vertical'
      ? 'philia-vn-wipe-v'
      : 'philia-vn-wipe-h';
  }
  if (style === 'typewriter') {
    return writingMode === 'vertical'
      ? 'philia-vn-wipe-v'
      : 'philia-vn-wipe-h';
  }
  return 'philia-vn-block-fade';
}

function easingFor(style: VnAnimationStyle): string {
  if (style === 'typewriter') return 'linear';
  if (style === 'blur-in') return 'cubic-bezier(0.37, 0, 0.63, 1)';
  return 'cubic-bezier(0.22, 1, 0.36, 1)';
}

function estimateLineCount(el: HTMLElement): number {
  try {
    const rect = el.getBoundingClientRect();
    const style = window.getComputedStyle(el);
    const lineHeight = Number.parseFloat(style.lineHeight);
    const fontSize = Number.parseFloat(style.fontSize);
    const lh =
      Number.isFinite(lineHeight) && lineHeight > 0
        ? lineHeight
        : Number.isFinite(fontSize) && fontSize > 0
          ? fontSize * 1.7
          : 24;
    const vertical = style.writingMode?.startsWith('vertical');
    const extent = vertical ? rect.width : rect.height;
    if (!Number.isFinite(extent) || extent <= 0) return 1;
    return Math.max(1, Math.round(extent / lh));
  } catch {
    return 1;
  }
}

/**
 * Reveal VN paragraph blocks with a CSS animation (no DOM mutation).
 *
 * Versi lama membungkus tiap baris dengan <span opacity:0> lalu menganimasikan
 * via rAF. Itu rapuh: bisa nyangkut samar, teks lama tertinggal, dan bentrok
 * dengan render React. Sekarang cukup animasi CSS pada blok paragrafnya:
 * tidak ada span, tidak ada yang bisa tertinggal, dan kalau animasi gagal
 * teks tetap tampil penuh.
 */
export function startLineByLineReveal(
  elements: HTMLElement[],
  options: VnRevealOptions
): VnRevealController {
  const { style, writingMode, durationPerLineMs, onComplete } = options;

  if (elements.length === 0 || style === 'none' || durationPerLineMs <= 0) {
    onComplete?.();
    return NOOP_CONTROLLER;
  }

  const animationName = animationFor(style, writingMode);
  const easing = easingFor(style);

  let running = true;
  let finishTimerId: number | null = null;
  let totalMs = 0;

  elements.forEach((el, index) => {
    const lines = estimateLineCount(el);
    const duration = Math.min(
      MAX_SLIDE_ANIMATION_MS,
      Math.max(160, Math.round(lines * durationPerLineMs))
    );
    const delay = index * 40;
    totalMs = Math.max(totalMs, delay + duration);
    el.style.animation = `${animationName} ${duration}ms ${easing} ${delay}ms both`;
  });

  const clearAnimations = () => {
    for (const el of elements) {
      el.style.animation = 'none';
    }
  };

  const cleanup = () => {
    running = false;
    if (finishTimerId !== null) {
      window.clearTimeout(finishTimerId);
      finishTimerId = null;
    }
    clearAnimations();
  };

  finishTimerId = window.setTimeout(
    () => {
      if (!running) return;
      cleanup();
      onComplete?.();
    },
    Math.min(MAX_SLIDE_ANIMATION_MS + 200, totalMs + 80)
  );

  return {
    finishNow: () => {
      if (!running) return;
      cleanup();
      onComplete?.();
    },
    cancel: () => {
      if (!running) return;
      cleanup();
    },
    isRunning: () => running,
    hasUnrevealedLines: () => running,
  };
}
