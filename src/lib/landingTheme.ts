import { isHexColorDark, subscribeAppearanceChanges } from './appearance';

export interface LandingThemeTokens {
  isDark: boolean;
  bgPage: string;
  bgPageRgb: string;
  bgSurface: string;
  bgSurfaceRgb: string;
  bgElevated: string;
  borderSubtle: string;
  textPrimary: string;
  textPrimaryRgb: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentRgb: string;
  accentStrong: string;
  accentSoft: string;
  accentContrast: string;
  accentLight: string;
  accentLightRgb: string;
  accentDeep: string;
}

const DEFAULT_TOKENS: LandingThemeTokens = {
  isDark: true,
  bgPage: '#07111c',
  bgPageRgb: '7, 17, 28',
  bgSurface: '#0e1b2a',
  bgSurfaceRgb: '14, 27, 42',
  bgElevated: '#14263c',
  borderSubtle: 'rgba(255, 255, 255, 0.11)',
  textPrimary: '#f8fafc',
  textPrimaryRgb: '248, 250, 252',
  textSecondary: '#cbd5e1',
  textMuted: '#94a3b8',
  accent: '#38bdf8',
  accentRgb: '56, 189, 248',
  accentStrong: '#38bdf8',
  accentSoft: 'rgba(56, 189, 248, 0.15)',
  accentContrast: '#06131f',
  accentLight: '#bae6fd',
  accentLightRgb: '186, 230, 253',
  accentDeep: '#0a2240',
};

function readVar(cs: CSSStyleDeclaration, name: string, fallback: string): string {
  const val = cs.getPropertyValue(name).trim();
  return val || fallback;
}

/** Membaca token tema aktif dari CSS variables di documentElement (selaras dengan Dashboard). */
export function readLandingTheme(): LandingThemeTokens {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return DEFAULT_TOKENS;
  }
  const root = document.documentElement;
  const cs = window.getComputedStyle(root);
  const bgPage = readVar(cs, '--bg-page', DEFAULT_TOKENS.bgPage);
  const isDark = bgPage.startsWith('#')
    ? isHexColorDark(bgPage)
    : root.getAttribute('data-theme') !== 'light';

  return {
    isDark,
    bgPage,
    bgPageRgb: readVar(cs, '--bg-page-rgb', DEFAULT_TOKENS.bgPageRgb),
    bgSurface: readVar(cs, '--bg-surface', DEFAULT_TOKENS.bgSurface),
    bgSurfaceRgb: readVar(cs, '--bg-surface-rgb', DEFAULT_TOKENS.bgSurfaceRgb),
    bgElevated: readVar(cs, '--bg-elevated', DEFAULT_TOKENS.bgElevated),
    borderSubtle: readVar(cs, '--border-subtle', DEFAULT_TOKENS.borderSubtle),
    textPrimary: readVar(cs, '--text-primary', DEFAULT_TOKENS.textPrimary),
    textPrimaryRgb: readVar(cs, '--text-primary-rgb', DEFAULT_TOKENS.textPrimaryRgb),
    textSecondary: readVar(cs, '--text-secondary', DEFAULT_TOKENS.textSecondary),
    textMuted: readVar(cs, '--text-muted', DEFAULT_TOKENS.textMuted),
    accent: readVar(cs, '--accent', DEFAULT_TOKENS.accent),
    accentRgb: readVar(cs, '--accent-rgb', DEFAULT_TOKENS.accentRgb),
    accentStrong: readVar(cs, '--accent-strong', DEFAULT_TOKENS.accentStrong),
    accentSoft: readVar(cs, '--accent-soft', DEFAULT_TOKENS.accentSoft),
    accentContrast: readVar(cs, '--accent-contrast', DEFAULT_TOKENS.accentContrast),
    accentLight: readVar(cs, '--accent-light', DEFAULT_TOKENS.accentLight),
    accentLightRgb: readVar(cs, '--accent-light-rgb', DEFAULT_TOKENS.accentLightRgb),
    accentDeep: readVar(cs, '--accent-deep', DEFAULT_TOKENS.accentDeep),
  };
}

/**
 * Subscribe perubahan tema secara real-time (event appearance + MutationObserver di <html>).
 * Dide-duplicate dalam 1 rAF agar pergantian tema terasa instan tanpa render berulang.
 */
export function subscribeLandingTheme(
  callback: (theme: LandingThemeTokens) => void
): () => void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  let rafId = 0;
  let lastKey = '';

  const emit = () => {
    rafId = 0;
    const next = readLandingTheme();
    const key = `${next.isDark}|${next.bgPage}|${next.bgSurface}|${next.textPrimary}|${next.accent}|${next.accentDeep}`;
    if (key === lastKey) return;
    lastKey = key;
    callback(next);
  };

  const schedule = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(emit);
  };

  const unsubAppearance = subscribeAppearanceChanges(schedule);
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [
      'data-theme',
      'data-bg-preset',
      'data-custom-accent',
      'data-custom-bg',
      'data-custom-card',
      'data-custom-text',
      'style',
    ],
  });

  // Seed lastKey so initial identical mutation doesn't fire redundantly
  const init = readLandingTheme();
  lastKey = `${init.isDark}|${init.bgPage}|${init.bgSurface}|${init.textPrimary}|${init.accent}|${init.accentDeep}`;

  return () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    unsubAppearance();
    observer.disconnect();
  };
}
