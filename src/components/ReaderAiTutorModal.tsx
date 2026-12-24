import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Palette,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  askJapaneseAiTutor,
  discoverAvailableGeminiModels,
  GEMINI_TEXT_MODEL_OPTIONS,
  hasAiTextKey,
  isDirectOpenCodeBaseUrl,
  isLocalOpenAiEndpoint,
  isOpenCodeGoBaseUrl,
  isPhiliaAiRelayBaseUrl,
  loadAiTtsSettings,
  OPENAI_COMPAT_PRESETS,
  READER_AI_RELAY_URL,
  resolveActiveAiTextProvider,
  saveAiTtsSettings,
  type AiTextProvider,
  type AiTtsSettings,
  type AiTutorMessage,
} from '../lib/audiobookEngine';
import { sanitizeCustomCss } from '../lib/sanitizeHtml';

interface ReaderAiTutorModalProps {
  open: boolean;
  sentence: string;
  contextParagraph?: string;
  bookTitle?: string;
  requestToken?: number;
  onClose: () => void;
  onSpeakSentence?: (text: string) => void;
  theme?: string;
  accentColor?: string;
  customBgHex?: string;
  customCardHex?: string;
  customTextHex?: string;
  customBorder?: string;
}

interface AnalysisResultEntry {
  content: string;
  modelUsed: string;
  streaming: boolean;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string;
  streaming?: boolean;
}

type AiReaderThemeId =
  | 'light'
  | 'ecru'
  | 'water'
  | 'gray'
  | 'dark'
  | 'black'
  | 'slate'
  | 'navy'
  | 'charcoal'
  | 'amoled'
  | 'sepia';

interface AiPanelPalette {
  bg: string;
  bgSoft: string;
  surface: string;
  border: string;
  text: string;
  textSoft: string;
  muted: string;
  accent: string;
  onAccent: string;
  inputBg: string;
  shadow: string;
  success: string;
  danger: string;
  warning: string;
}

const AI_THEME_PALETTES: Record<AiReaderThemeId, AiPanelPalette> = {
  light: {
    bg: '#ffffff',
    bgSoft: '#f5f7fa',
    surface: '#f8fafc',
    border: 'rgba(15, 23, 42, 0.14)',
    text: '#181a1f',
    textSoft: '#334155',
    muted: '#64748b',
    accent: '#0369a1',
    onAccent: '#ffffff',
    inputBg: '#ffffff',
    shadow: '0 12px 36px rgba(15, 23, 42, 0.16)',
    success: '#15803d',
    danger: '#be123c',
    warning: '#b45309',
  },
  ecru: {
    bg: '#f8f4ea',
    bgSoft: '#f0e9d9',
    surface: '#fbf8f0',
    border: 'rgba(120, 96, 60, 0.24)',
    text: '#241d13',
    textSoft: '#3f3527',
    muted: '#73644c',
    accent: '#9a5b13',
    onAccent: '#fffaf0',
    inputBg: '#fffdf8',
    shadow: '0 12px 36px rgba(72, 52, 24, 0.18)',
    success: '#15803d',
    danger: '#9f1239',
    warning: '#92400e',
  },
  water: {
    bg: '#e6f0f8',
    bgSoft: '#d9e8f4',
    surface: '#f1f7fb',
    border: 'rgba(40, 90, 140, 0.24)',
    text: '#13202e',
    textSoft: '#2f465d',
    muted: '#4b657d',
    accent: '#0369a1',
    onAccent: '#f0f9ff',
    inputBg: '#f8fcff',
    shadow: '0 12px 36px rgba(18, 55, 90, 0.18)',
    success: '#15803d',
    danger: '#9f1239',
    warning: '#92400e',
  },
  gray: {
    bg: '#31343a',
    bgSoft: '#272a2f',
    surface: 'rgba(255, 255, 255, 0.055)',
    border: 'rgba(255, 255, 255, 0.14)',
    text: '#eef1f4',
    textSoft: '#cfd4dc',
    muted: '#a3abb7',
    accent: '#7dd3fc',
    onAccent: '#0b1220',
    inputBg: 'rgba(0, 0, 0, 0.25)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.45)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  dark: {
    bg: '#1d2026',
    bgSoft: '#16181d',
    surface: 'rgba(255, 255, 255, 0.055)',
    border: 'rgba(255, 255, 255, 0.13)',
    text: '#eef1f4',
    textSoft: '#cfd4dc',
    muted: '#9aa1ad',
    accent: '#7dd3fc',
    onAccent: '#0b1220',
    inputBg: 'rgba(0, 0, 0, 0.28)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.45)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  black: {
    bg: '#111114',
    bgSoft: '#09090b',
    surface: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(255, 255, 255, 0.15)',
    text: '#f1f3f5',
    textSoft: '#d4d8de',
    muted: '#a1a1aa',
    accent: '#7dd3fc',
    onAccent: '#0b1220',
    inputBg: 'rgba(255, 255, 255, 0.05)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.6)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  slate: {
    bg: '#282d30',
    bgSoft: '#1f2326',
    surface: 'rgba(255, 255, 255, 0.055)',
    border: 'rgba(255, 255, 255, 0.12)',
    text: '#eef1f2',
    textSoft: '#d0d6d8',
    muted: '#9aa3a7',
    accent: '#5eead4',
    onAccent: '#062a27',
    inputBg: 'rgba(0, 0, 0, 0.24)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.42)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  navy: {
    bg: '#21242a',
    bgSoft: '#17191e',
    surface: 'rgba(255, 255, 255, 0.055)',
    border: 'rgba(255, 255, 255, 0.13)',
    text: '#f1f3f5',
    textSoft: '#d2d7df',
    muted: '#9aa1ad',
    accent: '#7dd3fc',
    onAccent: '#0b1220',
    inputBg: 'rgba(0, 0, 0, 0.26)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.45)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  charcoal: {
    bg: '#21242a',
    bgSoft: '#17191e',
    surface: 'rgba(255, 255, 255, 0.055)',
    border: 'rgba(255, 255, 255, 0.13)',
    text: '#f1f3f5',
    textSoft: '#d2d7df',
    muted: '#9aa1ad',
    accent: '#7dd3fc',
    onAccent: '#0b1220',
    inputBg: 'rgba(0, 0, 0, 0.26)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.45)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  amoled: {
    bg: '#111114',
    bgSoft: '#09090b',
    surface: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(255, 255, 255, 0.15)',
    text: '#f1f3f5',
    textSoft: '#d4d8de',
    muted: '#a1a1aa',
    accent: '#7dd3fc',
    onAccent: '#0b1220',
    inputBg: 'rgba(255, 255, 255, 0.05)',
    shadow: '0 14px 45px rgba(0, 0, 0, 0.6)',
    success: '#86efac',
    danger: '#fda4af',
    warning: '#fcd34d',
  },
  sepia: {
    bg: '#f8f4ea',
    bgSoft: '#f0e9d9',
    surface: '#fbf8f0',
    border: 'rgba(120, 96, 60, 0.24)',
    text: '#241d13',
    textSoft: '#3f3527',
    muted: '#73644c',
    accent: '#9a5b13',
    onAccent: '#fffaf0',
    inputBg: '#fffdf8',
    shadow: '0 12px 36px rgba(72, 52, 24, 0.18)',
    success: '#15803d',
    danger: '#9f1239',
    warning: '#92400e',
  },
};

const AI_PANEL_WIDTH_KEY = 'immersiontrack_ai_panel_width_v1';
const AI_CUSTOM_CSS_KEY = 'immersiontrack_ai_tutor_css_v1';
const AI_FONT_SIZE_KEY = 'immersiontrack_ai_font_size_v1';
const AI_PANEL_GLASS_KEY = 'immersiontrack_ai_panel_glass_v1';
const AI_MOBILE_SHEET_KEY = 'immersiontrack_ai_mobile_sheet_v1';
const AI_MOBILE_SHEET_LEVELS = [38, 58, 88] as const;
type AiMobileSheetPct = (typeof AI_MOBILE_SHEET_LEVELS)[number];
const DEFAULT_AI_MOBILE_SHEET_PCT: AiMobileSheetPct = 58;
const MOBILE_AI_BLUR_CAP = 8;
const DEFAULT_AI_PANEL_WIDTH = 500;
const MIN_AI_PANEL_WIDTH = 340;
const MAX_AI_PANEL_WIDTH = 760;
const DEFAULT_AI_FONT_SIZE = 15;
const MIN_AI_FONT_SIZE = 13;
const MAX_AI_FONT_SIZE = 20;
const DEFAULT_AI_PANEL_OPACITY = 84;
const MIN_AI_PANEL_OPACITY = 20;
const MAX_AI_PANEL_OPACITY = 100;
const DEFAULT_AI_PANEL_BLUR = 12;
const MIN_AI_PANEL_BLUR = 0;
const MAX_AI_PANEL_BLUR = 24;

const AI_HIGHLIGHT_HEX_RE = /^#[0-9a-fA-F]{6}$/;
const AI_HIGHLIGHT_PRESETS = [
  { hex: '#a78bfa', label: 'Ungu' },
  { hex: '#38bdf8', label: 'Biru' },
  { hex: '#34d399', label: 'Hijau' },
  { hex: '#fbbf24', label: 'Kuning' },
  { hex: '#fb7185', label: 'Merah Muda' },
  { hex: '#fb923c', label: 'Oranye' },
] as const;

function hexToRgba(hex: string, alpha: number): string {
  if (!AI_HIGHLIGHT_HEX_RE.test(hex)) return `rgba(125, 211, 252, ${alpha})`;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function loadAiPanelGlass(): {
  opacity: number;
  blur: number;
  highlightColor: string;
} {
  try {
    const raw = localStorage.getItem(AI_PANEL_GLASS_KEY);
    if (!raw) {
      return {
        opacity: DEFAULT_AI_PANEL_OPACITY,
        blur: DEFAULT_AI_PANEL_BLUR,
        highlightColor: '',
      };
    }
    const parsed = JSON.parse(raw) as {
      opacity?: unknown;
      blur?: unknown;
      highlightColor?: unknown;
    };
    const op = Number(parsed?.opacity);
    const bl = Number(parsed?.blur);
    const hl =
      typeof parsed?.highlightColor === 'string' &&
      AI_HIGHLIGHT_HEX_RE.test(parsed.highlightColor.trim())
        ? parsed.highlightColor.trim().toLowerCase()
        : '';
    return {
      opacity:
        Number.isFinite(op) &&
        op >= MIN_AI_PANEL_OPACITY &&
        op <= MAX_AI_PANEL_OPACITY
          ? Math.round(op)
          : DEFAULT_AI_PANEL_OPACITY,
      blur:
        Number.isFinite(bl) && bl >= MIN_AI_PANEL_BLUR && bl <= MAX_AI_PANEL_BLUR
          ? Math.round(bl)
          : DEFAULT_AI_PANEL_BLUR,
      highlightColor: hl,
    };
  } catch {
    return {
      opacity: DEFAULT_AI_PANEL_OPACITY,
      blur: DEFAULT_AI_PANEL_BLUR,
      highlightColor: '',
    };
  }
}

function loadAiMobileSheetPct(): AiMobileSheetPct {
  try {
    const raw = Number(localStorage.getItem(AI_MOBILE_SHEET_KEY));
    if (
      AI_MOBILE_SHEET_LEVELS.includes(raw as AiMobileSheetPct)
    ) {
      return raw as AiMobileSheetPct;
    }
  } catch {
    // abaikan
  }
  return DEFAULT_AI_MOBILE_SHEET_PCT;
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

/** Tinggi keyboard iOS/Android (px) yang menutupi layout viewport. */
function useVisualViewportInset(active: boolean): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setInset(0);
      return;
    }
    const vv = window.visualViewport;
    const update = () => {
      const raw = Math.max(
        0,
        Math.round(window.innerHeight - vv.height - vv.offsetTop)
      );
      setInset(raw > 80 ? raw : 0);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [active]);
  return inset;
}

const AI_JP_FONT_STACK =
  "'Noto Sans JP', 'BIZ UDPGothic', 'Hiragino Sans', 'Yu Gothic UI', 'Meiryo', system-ui, sans-serif";
const AI_BODY_FONT_STACK =
  "'Plus Jakarta Sans', 'Noto Sans JP', 'BIZ UDPGothic', 'Hiragino Sans', 'Yu Gothic UI', system-ui, sans-serif";

const LIGHT_AI_THEMES = new Set<AiReaderThemeId>([
  'light',
  'ecru',
  'water',
  'sepia',
]);

const JP_CHAR_REGEX = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff々〆ヶ]/;
const JP_SEGMENT_WITH_READING_REGEX =
  /([\u3400-\u9fff\uf900-\ufaff々〆ヶ][\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff々〆ヶー]*)\s*([（(][\u3040-\u30ffー\s・／/]+[）)])|([\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff々〆ヶー]+)/g;

function parseHexRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let raw = m[1];
  if (raw.length === 3) {
    raw = raw
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return [
    parseInt(raw.slice(0, 2), 16),
    parseInt(raw.slice(2, 4), 16),
    parseInt(raw.slice(4, 6), 16),
  ];
}

function rgbLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(a[0] * (1 - t) + b[0] * t);
  const g = clamp(a[1] * (1 - t) + b[1] * t);
  const bl = clamp(a[2] * (1 - t) + b[2] * t);
  return `rgb(${r}, ${g}, ${bl})`;
}

function isDarkHexColor(hex: string, fallback: boolean): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return fallback;
  return rgbLuminance(rgb) < 0.35;
}

/**
 * Ensures accent-colored text, chips, and headings stay legible even when
 * the user selects a deep/saturated reader theme accent (e.g. dark crimson on dark gray).
 */
function resolveReadableAccent(accentHex: string, isDark: boolean): string {
  const rgb = parseHexRgb(accentHex);
  if (!rgb) return isDark ? '#93c5fd' : '#0369a1';
  const lum = rgbLuminance(rgb);
  if (isDark) {
    if (lum >= 0.45) return accentHex;
    const target = Math.min(0.62, Math.max(0.42, 0.56 - lum * 0.45));
    return mixRgb(rgb, [255, 255, 255], target);
  }
  if (lum <= 0.26) return accentHex;
  const target = Math.min(0.68, Math.max(0.28, (lum - 0.14) * 0.9));
  return mixRgb(rgb, [15, 23, 42], target);
}

function pickContrastText(hex: string, fallback: string): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return fallback;
  return rgbLuminance(rgb) > 0.38 ? '#0b1220' : '#ffffff';
}

const AI_BASE_CSS = `
.philia-ai-panel {
  --ai-jp-font: ${AI_JP_FONT_STACK};
  --ai-body-font: ${AI_BODY_FONT_STACK};
  --ai-accent-hover: color-mix(in srgb, var(--ai-accent) 88%, white);
  --ai-accent-soft: color-mix(in srgb, var(--ai-accent-readable) 14%, transparent);
  --ai-accent-soft-strong: color-mix(in srgb, var(--ai-accent-readable) 22%, transparent);
  --ai-accent-border: color-mix(in srgb, var(--ai-accent-readable) 36%, transparent);
  --ai-success-soft: color-mix(in srgb, var(--ai-success) 15%, transparent);
  --ai-success-soft-strong: color-mix(in srgb, var(--ai-success) 24%, transparent);
  --ai-success-border: color-mix(in srgb, var(--ai-success) 38%, transparent);
  --ai-danger-soft: color-mix(in srgb, var(--ai-danger) 14%, transparent);
  --ai-danger-soft-strong: color-mix(in srgb, var(--ai-danger) 22%, transparent);
  --ai-danger-border: color-mix(in srgb, var(--ai-danger) 38%, transparent);
  --ai-soft: color-mix(in srgb, var(--ai-text) 6%, transparent);
  --ai-soft-hover: color-mix(in srgb, var(--ai-text) 11%, transparent);
  --ai-code-bg: color-mix(in srgb, var(--ai-accent-readable) 14%, transparent);
  --ai-code-border: color-mix(in srgb, var(--ai-accent-readable) 30%, transparent);
  --ai-code-text: var(--ai-accent-readable);
  --ai-user-bubble-bg: color-mix(in srgb, var(--ai-accent) 16%, transparent);
  --ai-user-bubble-border: color-mix(in srgb, var(--ai-accent-readable) 36%, transparent);
  --ai-line-height: 1.78;
  font-family: var(--ai-body-font);
  color: var(--ai-text);
  font-size: var(--ai-font-size, ${DEFAULT_AI_FONT_SIZE}px);
  line-height: var(--ai-line-height);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
.philia-ai-panel.ai-markdown-wrap, .philia-ai-panel .ai-markdown {
  font-family: var(--ai-body-font);
  font-size: var(--ai-font-size, ${DEFAULT_AI_FONT_SIZE}px);
  line-height: var(--ai-line-height);
  letter-spacing: 0.005em;
}
.philia-ai-panel .ai-jp-text {
  font-family: var(--ai-jp-font);
  font-size: 1.06em;
  letter-spacing: 0.018em;
  font-weight: 500;
}
.philia-ai-panel strong .ai-jp-text {
  font-weight: 700;
}
.philia-ai-panel .ai-jp-chip {
  display: inline-block;
  font-family: var(--ai-jp-font);
  font-size: 1.05em;
  font-weight: 600;
  line-height: 1.38;
  letter-spacing: 0.02em;
  padding: 0.08em 0.42em;
  margin: 0 0.08em;
  border-radius: 0.42em;
  background: var(--ai-jp-chip-bg);
  border: 1px solid var(--ai-jp-chip-border);
  color: var(--ai-jp-chip-text);
  vertical-align: baseline;
  white-space: nowrap;
}
.philia-ai-panel .ai-reading-paren {
  font-family: var(--ai-jp-font);
  font-size: 0.92em;
  font-weight: 500;
  color: var(--ai-reading-text);
  letter-spacing: 0.01em;
}
.philia-ai-panel .ai-code-chip {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
  font-weight: 600;
  padding: 0.08em 0.38em;
  border-radius: 0.38em;
  background: var(--ai-code-bg);
  border: 1px solid var(--ai-code-border);
  color: var(--ai-code-text);
}
.philia-ai-panel .ai-sentence-jp {
  font-family: var(--ai-jp-font);
  font-size: clamp(14.5px, calc(var(--ai-font-size) + 0.5px), 17.5px);
  font-weight: 600;
  line-height: 1.5;
  letter-spacing: 0.02em;
  color: var(--ai-jp-chip-text);
  font-feature-settings: "palt" 0;
}
.philia-ai-panel .ai-reading-box {
  background: var(--ai-reading-box-bg);
  border: 1px solid var(--ai-reading-box-border);
  border-radius: 0.75rem;
  padding: 0.55rem 0.75rem;
}
.philia-ai-panel .ai-section-heading:first-child {
  margin-top: 0;
  padding-top: 0;
  border-top: none;
}
.philia-ai-panel .ai-messages {
  overflow-anchor: none !important;
  overscroll-behavior: contain;
  scroll-behavior: auto !important;
  overflow-x: hidden;
}
.philia-ai-panel .ai-panel-card {
  background-color: color-mix(in srgb, var(--ai-bg) var(--ai-panel-opacity, ${DEFAULT_AI_PANEL_OPACITY}%), transparent);
  backdrop-filter: blur(var(--ai-panel-blur, ${DEFAULT_AI_PANEL_BLUR}px));
  -webkit-backdrop-filter: blur(var(--ai-panel-blur, ${DEFAULT_AI_PANEL_BLUR}px));
}
.philia-ai-panel[data-ai-no-blur="true"] .ai-panel-card {
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
.philia-ai-panel .ai-header,
.philia-ai-panel .ai-composer {
  background-color: color-mix(in srgb, var(--ai-bg-soft) 52%, transparent);
}
.philia-ai-panel .ai-answer {
  background-color: color-mix(in srgb, var(--ai-surface) 78%, transparent);
}
.philia-ai-panel .ai-answer,
.philia-ai-panel .ai-markdown {
  overflow-anchor: none !important;
}
.philia-ai-panel .ai-messages::-webkit-scrollbar {
  width: 6px;
}
.philia-ai-panel .ai-messages::-webkit-scrollbar-track {
  background: transparent;
}
.philia-ai-panel .ai-messages::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--ai-text) 18%, transparent);
  border-radius: 999px;
}
.philia-ai-panel .ai-messages::-webkit-scrollbar-thumb:hover {
  background: color-mix(in srgb, var(--ai-text) 32%, transparent);
}
@media (max-width: 767px) {
  .philia-ai-panel { width: 100%; }
}
@media (min-width: 768px) {
  .philia-ai-panel { width: min(var(--ai-panel-width, ${DEFAULT_AI_PANEL_WIDTH}px), 50vw); }
}
.philia-ai-panel ::selection {
  background: color-mix(in srgb, var(--ai-accent) 35%, transparent);
}
.philia-ai-panel input::placeholder, .philia-ai-panel textarea::placeholder {
  color: var(--ai-muted);
  opacity: 0.9;
}
`;

const AI_CSS_TEMPLATE = `.philia-ai-panel {
  /* Lebar panel di desktop (340px - 760px) */
  --ai-panel-width: 520px;
  /* Transparan & blur kaca panel */
  --ai-panel-opacity: 84%;
  --ai-panel-blur: 12px;
  /* Ukuran & jarak baris jawaban AI */
  --ai-font-size: 15px;
  --ai-line-height: 1.78;
  /* Warna tema panel (opsional) */
  /* --ai-bg: #fff8e7; */
  /* --ai-text: #2b2419; */
  /* --ai-accent: #b45309; */
}

/* Contoh: atur kartu jawaban & input */
.philia-ai-panel .ai-answer {
  border-radius: 18px;
}
.philia-ai-panel .ai-markdown {
  letter-spacing: 0.01em;
}`;

function formatAiModelLabel(model: string): string {
  const clean = model.trim();
  if (!clean) return '';
  if (clean === 'deepseek-v4.1-flash') return 'DeepSeek V4.1 Flash';
  if (clean === 'step-5') return 'Step 5';
  if (clean === 'subq-savant-1.4-free') return 'SubQ Savant Free';
  return clean;
}

function formatJapaneseQuote(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const inner = trimmed.replace(/^「+/, '').replace(/」+$/, '').trim();
  return `「${inner || trimmed}」`;
}

function renderJpAwareText(text: string, keyPrefix: string): React.ReactNode[] {
  if (!JP_CHAR_REGEX.test(text)) return [text];
  const nodes: React.ReactNode[] = [];
  JP_SEGMENT_WITH_READING_REGEX.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = JP_SEGMENT_WITH_READING_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[1] && match[2]) {
      nodes.push(
        <span key={`${keyPrefix}-jr-${idx++}`} className="inline">
          <span className="ai-jp-text">{match[1]}</span>
          <span className="ai-reading-paren ml-0.5">{match[2]}</span>
        </span>
      );
    } else if (match[3]) {
      nodes.push(
        <span key={`${keyPrefix}-jp-${idx++}`} className="ai-jp-text">
          {match[3]}
        </span>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderInlineMarkdown(text: string, depth = 0): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        ...renderJpAwareText(
          text.slice(lastIndex, match.index),
          `t-${depth}-${keyIdx++}`
        )
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong
          key={`b-${keyIdx++}`}
          className="font-bold text-[color:var(--ai-text)]"
        >
          {depth < 2 && inner.includes('`')
            ? renderInlineMarkdown(inner, depth + 1)
            : renderJpAwareText(inner, `bj-${depth}-${keyIdx}`)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      const isJp = JP_CHAR_REGEX.test(inner);
      nodes.push(
        <span
          key={`c-${keyIdx++}`}
          className={isJp ? 'ai-jp-chip' : 'ai-code-chip'}
        >
          {inner}
        </span>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const inner = token.slice(1, -1);
      nodes.push(
        <em
          key={`i-${keyIdx++}`}
          className="italic text-[color:var(--ai-accent-readable)]"
        >
          {renderJpAwareText(inner, `ij-${depth}-${keyIdx}`)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(...renderJpAwareText(text.slice(lastIndex), `e-${depth}-${keyIdx}`));
  }
  return nodes;
}

function renderSectionHeading(
  rawTitle: string,
  key: string,
  explicitNum?: string
): React.ReactNode {
  const cleanTitle = rawTitle.replace(/\*\*/g, '').replace(/:$/, '').trim();
  const numFromTitle = /^(\d+)[.)]\s+(.+)$/.exec(cleanTitle);
  const badge = explicitNum ?? numFromTitle?.[1];
  const label = numFromTitle ? numFromTitle[2] : cleanTitle;

  return (
    <div
      key={key}
      className="ai-md-heading ai-section-heading flex items-center gap-2.5 pt-3.5 mt-3.5 border-t border-[color:var(--ai-border)] pb-0.5"
    >
      {badge ? (
        <span className="shrink-0 w-6 h-6 rounded-lg bg-[var(--ai-accent-soft)] border border-[color:var(--ai-accent-border)] text-[color:var(--ai-accent-readable)] text-[12px] font-extrabold inline-flex items-center justify-center leading-none">
          {badge}
        </span>
      ) : (
        <span className="shrink-0 w-1.5 h-4 rounded-full bg-[var(--ai-accent-readable)]" />
      )}
      <span className="text-[1.03em] font-extrabold text-[color:var(--ai-text)] tracking-tight leading-snug">
        {renderJpAwareText(label, `${key}-lbl`)}
      </span>
    </div>
  );
}

const AiPanelStyles = React.memo(function AiPanelStyles({
  themeCss,
  customCss,
}: {
  themeCss: string;
  customCss: string;
}) {
  const safeCustomCss = useMemo(() => sanitizeCustomCss(customCss), [customCss]);
  return (
    <>
      <style>{AI_BASE_CSS}</style>
      <style>{themeCss}</style>
      {safeCustomCss ? <style>{safeCustomCss}</style> : null}
    </>
  );
});

function createStreamCoalescer(
  onFlush: (accumulated: string, modelUsed: string) => void,
  intervalMs = 100
) {
  let timer: number | null = null;
  let latestText = '';
  let latestModel = '';
  let flushedFirst = false;

  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (latestText) {
      onFlush(latestText, latestModel);
    }
  };

  return {
    push(accumulated: string, modelUsed: string) {
      latestText = accumulated;
      latestModel = modelUsed;
      if (!flushedFirst) {
        flushedFirst = true;
        onFlush(latestText, latestModel);
        return;
      }
      if (timer === null) {
        timer = window.setTimeout(flush, intervalMs);
      }
    },
    cancel() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    },
  };
}

const FormattedAiMarkdown = React.memo(function FormattedAiMarkdown({
  text,
}: {
  text: string;
}) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string; num?: string }> = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    blocks.push(
      <ul key={`list-${blockKey++}`} className="space-y-2.5 my-2 pl-0.5">
        {listItems.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2.5">
            {isOrdered ? (
              <span className="shrink-0 mt-[0.22em] text-[color:var(--ai-accent-readable)] font-bold text-[0.9em] min-w-[1.2rem]">
                {item.num ?? idx + 1}.
              </span>
            ) : (
              <span
                aria-hidden="true"
                className="shrink-0 mt-[0.68em] w-1.5 h-1.5 rounded-full bg-[var(--ai-accent-readable)] opacity-85"
              />
            )}
            <span className="flex-1 min-w-0 text-[color:var(--ai-text)]">
              {renderInlineMarkdown(item.text)}
            </span>
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (/^([-*_]){3,}$/.test(line)) {
      flushList();
      blocks.push(
        <hr
          key={`hr-${blockKey++}`}
          className="border-0 border-t border-[color:var(--ai-border)] my-3"
        />
      );
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushList();
      blocks.push(renderSectionHeading(headingMatch[2], `h-${blockKey++}`));
      continue;
    }

    // Standalone numbered bold section headings like "2. **Nuansa & Nada Bicara**"
    const numberedSectionMatch = /^(\d+)[.)]\s+\*\*([^*]+)\*\*:?\s*$/.exec(line);
    if (numberedSectionMatch) {
      flushList();
      blocks.push(
        renderSectionHeading(
          numberedSectionMatch[2],
          `hs-${blockKey++}`,
          numberedSectionMatch[1]
        )
      );
      continue;
    }

    // Highlight explicit reading/furigana line for quick kanji scanning
    const readingLineMatch =
      /^(?:[-*•]\s+)?(?:\*\*)?(Bacaan|Cara [Bb]aca|Furigana)(?:\*\*)?\s*:\s*(?:\*\*)?\s*(.+)$/.exec(
        line
      );
    if (readingLineMatch) {
      flushList();
      blocks.push(
        <div key={`rd-${blockKey++}`} className="ai-reading-box my-1.5">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-[color:var(--ai-accent-readable)] mb-1">
            {readingLineMatch[1]}
          </div>
          <div className="ai-jp-text text-[1.06em] font-semibold leading-relaxed text-[color:var(--ai-jp-chip-text)]">
            {renderInlineMarkdown(readingLineMatch[2].trim())}
          </div>
        </div>
      );
      continue;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(line);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList();
      listItems.push({ ordered: false, text: bulletMatch[1] });
      continue;
    }

    const orderedMatch = /^(\d+)[.)]\s+(.+)$/.exec(line);
    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList();
      listItems.push({
        ordered: true,
        num: orderedMatch[1],
        text: orderedMatch[2],
      });
      continue;
    }

    flushList();
    blocks.push(
      <p key={`p-${blockKey++}`} className="text-[color:var(--ai-text)] leading-[1.78]">
        {renderInlineMarkdown(line)}
      </p>
    );
  }
  flushList();

  return (
    <div
      className="ai-markdown space-y-2"
      style={{
        fontSize: 'var(--ai-font-size, 15px)',
        lineHeight: 'var(--ai-line-height, 1.78)',
      }}
    >
      {blocks}
    </div>
  );
});

/**
 * Non-blocking Google Drive-style Gemini Side Panel:
 * - Real-time SSE streaming (tokens start rendering in < 1s, zero-thinking fast config).
 * - Single complete, thorough breakdown (Arti, Nuansa, Kosakata & Kanji, Tata Bahasa,
 *   Struktur, & Contoh Kalimat) without splitting across restrictive tabs.
 */
export const ReaderAiTutorModal: React.FC<ReaderAiTutorModalProps> = ({
  open,
  sentence,
  contextParagraph,
  bookTitle,
  requestToken = 0,
  onClose,
  onSpeakSentence,
  theme = 'dark',
  accentColor,
  customBgHex,
  customCardHex,
  customTextHex,
  customBorder,
}) => {
  const [settings, setSettings] = useState<AiTtsSettings>(() =>
    loadAiTtsSettings()
  );
  const [view, setView] = useState<'setup' | 'chat' | 'css'>('chat');
  const [panelWidthPx, setPanelWidthPx] = useState(() => {
    try {
      const raw = Number(localStorage.getItem(AI_PANEL_WIDTH_KEY));
      if (
        Number.isFinite(raw) &&
        raw >= MIN_AI_PANEL_WIDTH &&
        raw <= MAX_AI_PANEL_WIDTH
      ) {
        return Math.round(raw);
      }
    } catch {
      // abaikan
    }
    return DEFAULT_AI_PANEL_WIDTH;
  });
  const [fontSizePx, setFontSizePx] = useState(() => {
    try {
      const raw = Number(localStorage.getItem(AI_FONT_SIZE_KEY));
      if (
        Number.isFinite(raw) &&
        raw >= MIN_AI_FONT_SIZE &&
        raw <= MAX_AI_FONT_SIZE
      ) {
        return Math.round(raw);
      }
    } catch {
      // abaikan
    }
    return DEFAULT_AI_FONT_SIZE;
  });
  const [panelOpacity, setPanelOpacity] = useState(
    () => loadAiPanelGlass().opacity
  );
  const [panelBlur, setPanelBlur] = useState(() => loadAiPanelGlass().blur);
  const [highlightColor, setHighlightColor] = useState(
    () => loadAiPanelGlass().highlightColor
  );
  const glassSaveTimerRef = useRef<number | null>(null);
  const isMobile = useIsMobileViewport();
  const [sheetPct, setSheetPct] = useState<AiMobileSheetPct>(() =>
    loadAiMobileSheetPct()
  );
  const [sheetDragPct, setSheetDragPct] = useState<number | null>(null);
  const [sheetDragging, setSheetDragging] = useState(false);
  const sheetDragRef = useRef<{
    startY: number;
    startPct: number;
    currentPct: number;
    parentH: number;
    moved: boolean;
  } | null>(null);
  const keyboardInset = useVisualViewportInset(open && isMobile);
  const [mobilePasteOpen, setMobilePasteOpen] = useState(false);
  const [customCss, setCustomCss] = useState(() => {
    try {
      return localStorage.getItem(AI_CUSTOM_CSS_KEY) || '';
    } catch {
      return '';
    }
  });
  const [draftCss, setDraftCss] = useState(customCss);
  const resizeDragRef = useRef<{ startX: number; startW: number } | null>(null);

  // Setup form draft state
  const [draftProvider, setDraftProvider] = useState<AiTextProvider>('openai');
  const [draftGeminiKey, setDraftGeminiKey] = useState('');
  const [draftGeminiModel, setDraftGeminiModel] = useState('auto');
  const [liveGeminiModels, setLiveGeminiModels] = useState<string[]>([]);
  const [checkingModels, setCheckingModels] = useState(false);
  const [draftOpenAiKey, setDraftOpenAiKey] = useState('');
  const [draftOpenAiBaseUrl, setDraftOpenAiBaseUrl] = useState(
    READER_AI_RELAY_URL
  );
  const [draftOpenAiModel, setDraftOpenAiModel] = useState('deepseek-v4.1-flash');
  const [showOwnKeyField, setShowOwnKeyField] = useState(false);
  const [showKeyText, setShowKeyText] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Active Japanese sentence
  const [activeSentence, setActiveSentence] = useState(sentence.trim());

  // Full single-pass analysis result for the active sentence
  const [analysisResult, setAnalysisResult] =
    useState<AnalysisResultEntry | null>(null);
  const analysisResultRef = useRef<AnalysisResultEntry | null>(null);
  analysisResultRef.current = analysisResult;

  // Follow-up conversation below the main explanation card
  const [followUps, setFollowUps] = useState<ChatEntry[]>([]);
  const followUpsRef = useRef<ChatEntry[]>([]);
  followUpsRef.current = followUps;

  const [lastResolvedModel, setLastResolvedModel] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Menganalisis kalimat...');
  const [errorMsg, setErrorMsg] = useState('');
  const [followUpInput, setFollowUpInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sentenceExpanded, setSentenceExpanded] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const lastRetryRef = useRef<(() => void) | null>(null);

  const syncDraftFromSettings = useCallback((st: AiTtsSettings) => {
    const resolved = resolveActiveAiTextProvider(st);
    setDraftProvider(resolved ?? st.aiTextProvider ?? 'openai');
    setDraftGeminiKey(st.geminiApiKey);
    setDraftGeminiModel(st.geminiTextModel || 'auto');
    setDraftOpenAiKey(st.openaiApiKey);
    setDraftOpenAiBaseUrl(st.openaiBaseUrl || READER_AI_RELAY_URL);
    setDraftOpenAiModel(st.openaiChatModel || 'deepseek-v4.1-flash');
    setSetupError('');
  }, []);

  const runFullAnalysis = useCallback(
    async (opts: {
      targetSentence: string;
      settingsOverride?: AiTtsSettings;
    }) => {
      const st = opts.settingsOverride ?? loadAiTtsSettings();
      const cleanTarget = opts.targetSentence.trim();
      setErrorMsg('');

      if (!cleanTarget) return;

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const ac = new AbortController();
      abortRef.current = ac;

      setAnalysisResult(null);
      analysisResultRef.current = null;
      setLoading(true);
      setLoadingLabel('Menganalisis kalimat secara lengkap...');
      lastRetryRef.current = () => {
        void runFullAnalysis(opts);
      };

      const streamCoalescer = createStreamCoalescer((accumulated, modelUsed) => {
        if (ac.signal.aborted) return;
        setLastResolvedModel((prev) => (prev === modelUsed ? prev : modelUsed));
        setAnalysisResult({
          content: accumulated,
          modelUsed,
          streaming: true,
        });
      });

      try {
        const result = await askJapaneseAiTutor({
          sentence: cleanTarget,
          contextParagraph:
            cleanTarget === sentence.trim() ? contextParagraph : undefined,
          bookTitle,
          mode: 'explain',
          history: [],
          settings: st,
          signal: ac.signal,
          onChunk: (accumulated, modelUsed) => {
            streamCoalescer.push(accumulated, modelUsed);
          },
        });

        streamCoalescer.cancel();
        setLastResolvedModel((prev) =>
          prev === result.modelUsed ? prev : result.modelUsed
        );
        setSettings(loadAiTtsSettings());
        setAnalysisResult({
          content: result.reply,
          modelUsed: result.modelUsed,
          streaming: false,
        });
        setLoading(false);
      } catch (err: unknown) {
        streamCoalescer.cancel();
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi AI. Coba periksa koneksi atau API Key.';
        setErrorMsg(msg);
        setLoading(false);
      }
    },
    [bookTitle, contextParagraph, sentence, syncDraftFromSettings]
  );

  const runFollowUpRequest = useCallback(
    async (question: string, targetSentence: string) => {
      const st = loadAiTtsSettings();
      const cleanQ = question.trim();
      if (!cleanQ) return;

      if (abortRef.current) {
        abortRef.current.abort();
        if (analysisResultRef.current?.streaming) {
          setAnalysisResult(null);
          analysisResultRef.current = null;
        }
      }
      const ac = new AbortController();
      abortRef.current = ac;

      setErrorMsg('');
      setLoading(true);
      setLoadingLabel('Menjawab pertanyaanmu...');
      lastRetryRef.current = () => {
        void runFollowUpRequest(cleanQ, targetSentence);
      };

      // Build concise multi-turn context from main explanation + prior follow-ups
      const historyForApi: AiTutorMessage[] = [];
      const curAnalysis = analysisResultRef.current;
      if (curAnalysis?.content) {
        historyForApi.push({ role: 'assistant', content: curAnalysis.content });
      }
      for (const f of followUpsRef.current) {
        if (f.content.trim()) {
          historyForApi.push({ role: f.role, content: f.content });
        }
      }

      const userId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const assistantId = `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setFollowUps((prev) => [
        ...prev,
        { id: userId, role: 'user', content: cleanQ },
      ]);
      // Scroll strictly inside .ai-messages once on send; never touch scrollTop during streaming
      window.requestAnimationFrame(() => {
        const scroller = messagesContainerRef.current;
        if (scroller) {
          scroller.scrollTop = scroller.scrollHeight;
        }
      });

      const streamCoalescer = createStreamCoalescer((accumulated, modelUsed) => {
        if (ac.signal.aborted) return;
        setLastResolvedModel((prev) => (prev === modelUsed ? prev : modelUsed));
        setFollowUps((prev) => {
          const exists = prev.some((m) => m.id === assistantId);
          if (exists) {
            return prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: accumulated, modelUsed, streaming: true }
                : m
            );
          }
          return [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              content: accumulated,
              modelUsed,
              streaming: true,
            },
          ];
        });
      });

      try {
        const result = await askJapaneseAiTutor({
          sentence: targetSentence.trim(),
          contextParagraph:
            targetSentence.trim() === sentence.trim()
              ? contextParagraph
              : undefined,
          bookTitle,
          mode: 'followup',
          userQuestion: cleanQ,
          history: historyForApi,
          settings: st,
          signal: ac.signal,
          onChunk: (accumulated, modelUsed) => {
            streamCoalescer.push(accumulated, modelUsed);
          },
        });

        streamCoalescer.cancel();
        setLastResolvedModel((prev) =>
          prev === result.modelUsed ? prev : result.modelUsed
        );
        setSettings(loadAiTtsSettings());
        setFollowUps((prev) => {
          const exists = prev.some((m) => m.id === assistantId);
          if (exists) {
            return prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: result.reply,
                    modelUsed: result.modelUsed,
                    streaming: false,
                  }
                : m
            );
          }
          return [
            ...prev,
            {
              id: assistantId,
              role: 'assistant',
              content: result.reply,
              modelUsed: result.modelUsed,
              streaming: false,
            },
          ];
        });
        setLoading(false);
      } catch (err: unknown) {
        streamCoalescer.cancel();
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi AI. Coba periksa koneksi atau API Key.';
        setErrorMsg(msg);
        setLoading(false);
      }
    },
    [bookTitle, contextParagraph, sentence, syncDraftFromSettings]
  );

  // Initialize / reset whenever panel opens OR user highlights a new sentence on the left!
  useEffect(() => {
    if (!open) {
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      return;
    }

    const freshSettings = loadAiTtsSettings();
    setSettings(freshSettings);
    syncDraftFromSettings(freshSettings);
    setShowKeyText(false);
    setShowOwnKeyField(false);
    setErrorMsg('');
    setFollowUpInput('');
    setAnalysisResult(null);
    analysisResultRef.current = null;
    setFollowUps([]);
    followUpsRef.current = [];

    const cleanSentence = sentence.trim();
    setActiveSentence(cleanSentence);
    setSentenceExpanded(false);
    setMobilePasteOpen(false);

    setView('chat');
    if (cleanSentence) {
      void runFullAnalysis({
        targetSentence: cleanSentence,
        settingsOverride: freshSettings,
      });
    }
  }, [open, sentence, requestToken, runFullAnalysis, syncDraftFromSettings]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(AI_PANEL_WIDTH_KEY, String(panelWidthPx));
    } catch {
      // abaikan
    }
  }, [panelWidthPx]);

  useEffect(() => {
    try {
      localStorage.setItem(AI_FONT_SIZE_KEY, String(fontSizePx));
    } catch {
      // abaikan
    }
  }, [fontSizePx]);

  useEffect(() => {
    try {
      localStorage.setItem(AI_MOBILE_SHEET_KEY, String(sheetPct));
    } catch {
      // abaikan
    }
  }, [sheetPct]);

  useEffect(() => {
    if (glassSaveTimerRef.current !== null) {
      window.clearTimeout(glassSaveTimerRef.current);
    }
    glassSaveTimerRef.current = window.setTimeout(() => {
      glassSaveTimerRef.current = null;
      try {
        localStorage.setItem(
          AI_PANEL_GLASS_KEY,
          JSON.stringify({
            opacity: panelOpacity,
            blur: panelBlur,
            highlightColor,
          })
        );
      } catch {
        // abaikan
      }
    }, 150);
    return () => {
      if (glassSaveTimerRef.current !== null) {
        window.clearTimeout(glassSaveTimerRef.current);
        glassSaveTimerRef.current = null;
      }
    };
  }, [panelOpacity, panelBlur, highlightColor]);

  const effectiveSheetPct = sheetDragPct ?? sheetPct;
  const effectivePanelBlur = isMobile
    ? Math.min(panelBlur, sheetDragging ? 4 : MOBILE_AI_BLUR_CAP)
    : panelBlur;

  const themeKey: AiReaderThemeId = (
    theme && theme in AI_THEME_PALETTES ? theme : 'dark'
  ) as AiReaderThemeId;

  const themeDefaultHighlightHex = useMemo(() => {
    const candidate = accentColor || AI_THEME_PALETTES[themeKey].accent;
    return AI_HIGHLIGHT_HEX_RE.test(candidate)
      ? candidate.toLowerCase()
      : AI_THEME_PALETTES[themeKey].accent;
  }, [accentColor, themeKey]);

  const effectiveHighlightHex = highlightColor || themeDefaultHighlightHex;

  // Sinkronkan warna garis bawah Tanya AI ke CSS root (diwarisi ::highlight(philia-ai-target))
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--philia-ai-hl-color', effectiveHighlightHex);
    rootStyle.setProperty(
      '--philia-ai-hl-bg',
      hexToRgba(effectiveHighlightHex, 0.18)
    );
    return () => {
      rootStyle.removeProperty('--philia-ai-hl-color');
      rootStyle.removeProperty('--philia-ai-hl-bg');
    };
  }, [effectiveHighlightHex]);

  const themeCss = useMemo(() => {
    const base = { ...AI_THEME_PALETTES[themeKey] };
    if (accentColor) {
      base.accent = accentColor;
      base.onAccent = pickContrastText(accentColor, base.onAccent);
    }
    if (customBgHex) {
      base.bg = customBgHex;
      base.bgSoft = customCardHex || customBgHex;
      base.surface = customCardHex || customBgHex;
      base.inputBg = customCardHex || customBgHex;
      if (customBorder) base.border = customBorder;
    }
    if (customTextHex) {
      base.text = customTextHex;
      base.textSoft = `color-mix(in srgb, ${customTextHex} 82%, ${base.bg})`;
      base.muted = `color-mix(in srgb, ${customTextHex} 60%, ${base.bg})`;
    }
    const isDark = customBgHex
      ? isDarkHexColor(customBgHex, !LIGHT_AI_THEMES.has(themeKey))
      : !LIGHT_AI_THEMES.has(themeKey);
    const accentReadable = resolveReadableAccent(base.accent, isDark);
    const jpChipBg = isDark
      ? 'rgba(255, 255, 255, 0.085)'
      : `color-mix(in srgb, ${accentReadable} 9%, #ffffff)`;
    const jpChipBorder = isDark
      ? `color-mix(in srgb, ${accentReadable} 36%, rgba(255, 255, 255, 0.16))`
      : `color-mix(in srgb, ${accentReadable} 28%, rgba(15, 23, 42, 0.14))`;
    const jpChipText = isDark ? '#f8fafc' : '#0f172a';
    const readingText = isDark
      ? 'color-mix(in srgb, #cbd5e1 85%, #ffffff)'
      : 'color-mix(in srgb, #334155 88%, #0f172a)';
    const readingBoxBg = isDark
      ? `color-mix(in srgb, ${accentReadable} 9%, rgba(255, 255, 255, 0.04))`
      : `color-mix(in srgb, ${accentReadable} 7%, #ffffff)`;
    const readingBoxBorder = isDark
      ? `color-mix(in srgb, ${accentReadable} 28%, rgba(255, 255, 255, 0.12))`
      : `color-mix(in srgb, ${accentReadable} 24%, rgba(15, 23, 42, 0.12))`;

    return `:where(.philia-ai-panel[data-ai-theme="${themeKey}"]) {
  --ai-bg: ${base.bg};
  --ai-bg-soft: ${base.bgSoft};
  --ai-surface: ${base.surface};
  --ai-border: ${base.border};
  --ai-text: ${base.text};
  --ai-text-soft: ${base.textSoft};
  --ai-muted: ${base.muted};
  --ai-accent: ${base.accent};
  --ai-accent-readable: ${accentReadable};
  --ai-on-accent: ${base.onAccent};
  --ai-jp-chip-bg: ${jpChipBg};
  --ai-jp-chip-border: ${jpChipBorder};
  --ai-jp-chip-text: ${jpChipText};
  --ai-reading-text: ${readingText};
  --ai-reading-box-bg: ${readingBoxBg};
  --ai-reading-box-border: ${readingBoxBorder};
  --ai-input-bg: ${base.inputBg};
  --ai-shadow: ${base.shadow};
  --ai-success: ${base.success};
  --ai-danger: ${base.danger};
  --ai-warning: ${base.warning};
  --ai-panel-width: ${panelWidthPx}px;
  --ai-font-size: ${fontSizePx}px;
  --ai-panel-opacity: ${panelOpacity}%;
  --ai-panel-blur: ${effectivePanelBlur}px;
}`;
  }, [
    themeKey,
    accentColor,
    customBgHex,
    customCardHex,
    customTextHex,
    customBorder,
    panelWidthPx,
    fontSizePx,
    panelOpacity,
    effectivePanelBlur,
  ]);

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    e.preventDefault();
    resizeDragRef.current = { startX: e.clientX, startW: panelWidthPx };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // abaikan
    }
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = resizeDragRef.current;
    if (!drag) return;
    const next = Math.max(
      MIN_AI_PANEL_WIDTH,
      Math.min(MAX_AI_PANEL_WIDTH, Math.round(drag.startW + (drag.startX - e.clientX)))
    );
    setPanelWidthPx(next);
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeDragRef.current) return;
    resizeDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // abaikan
    }
  };

  const cycleSheetPct = () => {
    setSheetPct((prev) => {
      const idx = AI_MOBILE_SHEET_LEVELS.indexOf(prev);
      return AI_MOBILE_SHEET_LEVELS[
        (idx + 1) % AI_MOBILE_SHEET_LEVELS.length
      ];
    });
  };

  const handleSheetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMobile) return;
    e.preventDefault();
    const parentEl = e.currentTarget.closest('aside')?.parentElement;
    const parentH =
      parentEl?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 600);
    sheetDragRef.current = {
      startY: e.clientY,
      startPct: sheetPct,
      currentPct: sheetPct,
      parentH: Math.max(1, parentH),
      moved: false,
    };
    setSheetDragPct(sheetPct);
    setSheetDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // abaikan
    }
  };

  const handleSheetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag) return;
    const dy = drag.startY - e.clientY;
    if (Math.abs(dy) > 4) drag.moved = true;
    const next = Math.max(
      26,
      Math.min(94, drag.startPct + (dy / drag.parentH) * 100)
    );
    drag.currentPct = next;
    setSheetDragPct(next);
  };

  const handleSheetPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = sheetDragRef.current;
    if (!drag) return;
    sheetDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // abaikan
    }
    setSheetDragging(false);
    if (!drag.moved) {
      setSheetDragPct(null);
      cycleSheetPct();
      return;
    }
    const snapped = AI_MOBILE_SHEET_LEVELS.reduce((best, lvl) =>
      Math.abs(lvl - drag.currentPct) < Math.abs(best - drag.currentPct)
        ? lvl
        : best
    );
    setSheetDragPct(null);
    setSheetPct(snapped);
  };

  const handlePasteSentence = async () => {
    try {
      const text = await navigator.clipboard?.readText();
      const clean = (text || '').trim();
      if (!clean) {
        toast.error('Clipboard kosong.');
        return;
      }
      setActiveSentence(clean);
      setSentenceExpanded(false);
    } catch {
      toast.error('Tidak bisa membaca clipboard. Tempel manual di kolom teks.');
    }
  };

  const openCssEditor = () => {
    setDraftCss(customCss);
    setView('css');
  };

  const handleSaveCustomCss = () => {
    const clean = sanitizeCustomCss(draftCss);
    try {
      if (clean) localStorage.setItem(AI_CUSTOM_CSS_KEY, clean);
      else localStorage.removeItem(AI_CUSTOM_CSS_KEY);
    } catch {
      // abaikan
    }
    setCustomCss(clean);
    setDraftCss(clean);
    toast.success(
      clean
        ? 'CSS Tanya AI disimpan (aturan berisiko disaring otomatis)!'
        : 'CSS Tanya AI direset ke default.'
    );
    setView('chat');
  };

  const handleResetCustomCss = () => {
    try {
      localStorage.removeItem(AI_CUSTOM_CSS_KEY);
    } catch {
      // abaikan
    }
    setCustomCss('');
    setDraftCss('');
    toast.success('CSS Tanya AI direset ke default.');
  };

  const activeProviderSummary = useMemo(
    () =>
      `OpenCode Go · ${formatAiModelLabel(
        lastResolvedModel || 'deepseek-v4.1-flash'
      )}`,
    [lastResolvedModel]
  );

  const geminiModelSelectOptions = useMemo(() => {
    const base: Array<{ id: string; label: string }> = GEMINI_TEXT_MODEL_OPTIONS.map(
      (o) => ({ id: o.id, label: o.label })
    );
    const seen = new Set(base.map((b) => b.id));
    for (const id of liveGeminiModels) {
      if (!seen.has(id)) {
        seen.add(id);
        base.push({ id, label: `${id} (Aktif di Key-mu)` });
      }
    }
    if (draftGeminiModel && !seen.has(draftGeminiModel)) {
      base.push({ id: draftGeminiModel, label: draftGeminiModel });
    }
    return base;
  }, [liveGeminiModels, draftGeminiModel]);

  const handleCheckLiveGeminiModels = async () => {
    const key = draftGeminiKey.trim();
    if (!key) {
      setSetupError('Tempel API Key Gemini dulu sebelum cek model aktif.');
      return;
    }
    setCheckingModels(true);
    setSetupError('');
    try {
      const models = await discoverAvailableGeminiModels(key, undefined, true);
      if (models.length === 0) {
        setSetupError(
          'Tidak ada model teks Gemini ditemukan. Pastikan API Key benar.'
        );
      } else {
        setLiveGeminiModels(models);
        setDraftGeminiModel('auto');
        toast.success(
          `Key valid! Ditemukan ${models.length} model aktif (terbaru: ${models[0]}).`
        );
      }
    } catch (err: unknown) {
      setSetupError(
        err instanceof Error ? err.message : 'Gagal memeriksa API Key Gemini.'
      );
    } finally {
      setCheckingModels(false);
    }
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');

    const cleanGemini = draftGeminiKey.trim();
    const cleanOpenAi = draftOpenAiKey.trim();
    const cleanBaseUrl =
      draftOpenAiBaseUrl.trim() || 'https://api.openai.com/v1';
    const isLocalEndpoint =
      isLocalOpenAiEndpoint(cleanBaseUrl) ||
      isDirectOpenCodeBaseUrl(cleanBaseUrl) ||
      isOpenCodeGoBaseUrl(cleanBaseUrl);

    if (draftProvider === 'gemini' && !cleanGemini) {
      setSetupError(
        'Masukkan API Key Google Gemini terlebih dahulu (dimulai dengan AIza...).'
      );
      return;
    }
    if (draftProvider === 'openai' && !cleanOpenAi && !isLocalEndpoint) {
      setSetupError(
        'Masukkan API Key OpenAI / OpenRouter / Groq terlebih dahulu.'
      );
      return;
    }

    const latest = loadAiTtsSettings();
    const nextSettings: AiTtsSettings = {
      ...latest,
      aiTextProvider: draftProvider,
      geminiApiKey: cleanGemini,
      geminiTextModel: draftGeminiModel.trim() || 'auto',
      openaiApiKey: cleanOpenAi,
      openaiBaseUrl: cleanBaseUrl,
      openaiChatModel: draftOpenAiModel.trim() || 'gpt-4o-mini',
    };
    saveAiTtsSettings(nextSettings);
    const reloaded = loadAiTtsSettings();
    setSettings(reloaded);
    setLastResolvedModel('');
    setAnalysisResult(null);
    analysisResultRef.current = null;
    setFollowUps([]);
    followUpsRef.current = [];
    setView('chat');
    const savedFreeMode =
      draftProvider === 'openai' &&
      (isPhiliaAiRelayBaseUrl(cleanBaseUrl) ||
        isDirectOpenCodeBaseUrl(cleanBaseUrl)) &&
      !cleanOpenAi;
    toast.success(
      savedFreeMode
        ? 'AI Gratis aktif! Langsung siap dipakai tanpa API key.'
        : draftProvider === 'gemini'
          ? 'API Key Gemini tersimpan! AI langsung siap dipakai.'
          : 'API Key tersimpan! AI langsung siap dipakai.'
    );

    if (activeSentence.trim()) {
      void runFullAnalysis({
        targetSentence: activeSentence.trim(),
        settingsOverride: reloaded,
      });
    }
  };

  const handleClearApiKey = () => {
    const latest = loadAiTtsSettings();
    const nextSettings: AiTtsSettings = {
      ...latest,
      geminiApiKey: draftProvider === 'gemini' ? '' : latest.geminiApiKey,
      openaiApiKey: draftProvider === 'openai' ? '' : latest.openaiApiKey,
    };
    saveAiTtsSettings(nextSettings);
    const reloaded = loadAiTtsSettings();
    setSettings(reloaded);
    setLastResolvedModel('');
    syncDraftFromSettings(reloaded);
    toast.success('API Key dihapus dari browser ini.');
  };

  const handleSendFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q || loading) return;
    setFollowUpInput('');
    void runFollowUpRequest(q, activeSentence);
  };

  const handleCopyText = (id: string, text: string) => {
    try {
      void navigator.clipboard?.writeText(text);
      setCopiedId(id);
      toast.success('Disalin ke clipboard!');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      toast.error('Gagal menyalin teks.');
    }
  };

  if (!open) return null;

  const keyConfigured = hasAiTextKey(settings);
  const isOpenCodeFreeBase =
    draftProvider === 'openai' &&
    (isPhiliaAiRelayBaseUrl(draftOpenAiBaseUrl) ||
      isDirectOpenCodeBaseUrl(draftOpenAiBaseUrl));
  const isFreeModeActive = isOpenCodeFreeBase && !draftOpenAiKey.trim();
  const showOwnKeyInput = !isOpenCodeFreeBase || showOwnKeyField;
  const hasConversationStarted =
    loading || followUps.length > 0 || !!analysisResult;
  const collapseManualPaste =
    isMobile &&
    !activeSentence.trim() &&
    hasConversationStarted &&
    !mobilePasteOpen;
  const asideStyle: React.CSSProperties | undefined = isMobile
    ? ({
        height:
          keyboardInset > 0
            ? `calc(100% - ${keyboardInset}px)`
            : `${effectiveSheetPct}%`,
        transition: sheetDragging ? 'none' : 'height 180ms ease',
        '--ai-panel-blur': `${effectivePanelBlur}px`,
      } as React.CSSProperties)
    : undefined;

  return (
    <>
      <AiPanelStyles themeCss={themeCss} customCss={customCss} />
      <aside
        role="complementary"
        aria-label="Panel Samping Tanya AI"
        data-testid="reader-ai-popup"
        data-panel-layout="side-dock"
        data-ai-theme={themeKey}
        data-ai-no-blur={panelBlur <= 0 ? 'true' : undefined}
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="philia-ai-panel relative shrink-0 z-30 flex flex-col h-[58%] md:h-full p-2 pt-0 md:p-2.5 md:pl-1.5"
        style={asideStyle}
      >
        {/* MOBILE DRAG HANDLE: 3 tingkat tinggi panel (Mini / Sedang / Penuh) */}
        <div
          role="button"
          tabIndex={0}
          aria-label={`Ubah tinggi panel Tanya AI (${Math.round(effectiveSheetPct)}%)`}
          title="Tarik atau ketuk untuk ubah tinggi panel (Mini / Sedang / Penuh)"
          data-testid="reader-ai-sheet-handle"
          data-sheet-level={Math.round(effectiveSheetPct)}
          onPointerDown={handleSheetPointerDown}
          onPointerMove={handleSheetPointerMove}
          onPointerUp={handleSheetPointerUp}
          onPointerCancel={handleSheetPointerUp}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              cycleSheetPct();
            }
          }}
          className="md:hidden shrink-0 h-4 mb-0.5 flex items-center justify-center touch-none select-none cursor-grab active:cursor-grabbing focus:outline-none"
        >
          <span
            className={`h-1.5 rounded-full transition-all ${
              sheetDragging
                ? 'w-14 bg-[var(--ai-accent)]'
                : 'w-10 bg-[var(--ai-border)]'
            }`}
          />
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Geser lebar panel Tanya AI"
          title="Geser kiri/kanan untuk mengatur lebar panel"
          onPointerDown={handleResizePointerDown}
          onPointerMove={handleResizePointerMove}
          onPointerUp={handleResizePointerUp}
          onPointerCancel={handleResizePointerUp}
          className="hidden md:flex absolute left-0 top-0 bottom-0 w-2.5 z-40 cursor-col-resize items-center justify-center touch-none select-none group"
        >
          <span className="w-1 h-12 rounded-full bg-[var(--ai-border)] group-hover:bg-[var(--ai-accent)] transition-colors" />
        </div>
        <div className="ai-panel-card flex-1 min-h-0 rounded-2xl border border-[color:var(--ai-border)] text-[color:var(--ai-text)] shadow-[var(--ai-shadow)] flex flex-col overflow-hidden">
          {/* ULTRA-CLEAN SINGLE HEADER (only ~42px stays pinned while reading) */}
          <div className="ai-header px-3 py-1.5 border-b border-[color:var(--ai-border)] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-md bg-[var(--ai-accent-soft-strong)] border border-[color:var(--ai-accent-border)] flex items-center justify-center text-[color:var(--ai-accent-readable)] shrink-0">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-[13px] font-extrabold text-[color:var(--ai-text)] tracking-tight leading-none truncate">
                Tanya AI
              </h3>
              <span
                data-testid="reader-ai-provider-badge"
                title={activeProviderSummary || 'Perlu API Key'}
                aria-label={activeProviderSummary || 'Perlu API Key'}
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  activeProviderSummary
                    ? 'bg-[var(--ai-success)]'
                    : 'bg-[var(--ai-warning)]'
                }`}
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <div
                className="inline-flex items-center rounded-lg border border-[color:var(--ai-border)] bg-[var(--ai-soft)] overflow-hidden h-7"
                role="group"
                aria-label="Ukuran huruf Tanya AI"
              >
                <button
                  type="button"
                  data-testid="reader-ai-font-dec"
                  disabled={fontSizePx <= MIN_AI_FONT_SIZE}
                  onClick={() =>
                    setFontSizePx((s) => Math.max(MIN_AI_FONT_SIZE, s - 1))
                  }
                  title="Perkecil huruf jawaban & kanji"
                  className="h-full px-1.5 text-[10.5px] font-bold text-[color:var(--ai-text-soft)] hover:bg-[var(--ai-soft-hover)] hover:text-[color:var(--ai-text)] disabled:opacity-35 transition cursor-pointer"
                >
                  A-
                </button>
                <span className="h-3.5 w-px bg-[var(--ai-border)]" />
                <button
                  type="button"
                  data-testid="reader-ai-font-inc"
                  disabled={fontSizePx >= MAX_AI_FONT_SIZE}
                  onClick={() =>
                    setFontSizePx((s) => Math.min(MAX_AI_FONT_SIZE, s + 1))
                  }
                  title="Perbesar huruf jawaban & kanji"
                  className="h-full px-1.5 text-[10.5px] font-bold text-[color:var(--ai-text-soft)] hover:bg-[var(--ai-soft-hover)] hover:text-[color:var(--ai-text)] disabled:opacity-35 transition cursor-pointer"
                >
                  A+
                </button>
              </div>
              <button
                type="button"
                data-testid="reader-ai-css-toggle"
                onClick={() => {
                  if (view === 'css') {
                    setView(keyConfigured ? 'chat' : 'setup');
                  } else {
                    openCssEditor();
                  }
                }}
                title="Atur transparan, blur & CSS Tanya AI"
                aria-label="Atur transparan, blur & CSS Tanya AI"
                className={`w-7 h-7 rounded-lg border inline-flex items-center justify-center transition cursor-pointer ${
                  view === 'css'
                    ? 'bg-[var(--ai-accent-soft-strong)] border-[color:var(--ai-accent-border)] text-[color:var(--ai-accent-readable)]'
                    : 'bg-[var(--ai-soft)] border-[color:var(--ai-border)] hover:bg-[var(--ai-soft-hover)] text-[color:var(--ai-text-soft)]'
                }`}
              >
                <Palette className="w-3.5 h-3.5 text-[color:var(--ai-accent-readable)]" />
              </button>
              <button
                type="button"
                data-testid="reader-ai-resize-toggle"
                onClick={() =>
                  setPanelWidthPx((w) => (w >= 600 ? DEFAULT_AI_PANEL_WIDTH : 720))
                }
                title={panelWidthPx >= 600 ? 'Ukuran standar' : 'Perlebar panel AI'}
                aria-label={panelWidthPx >= 600 ? 'Perkecil panel AI' : 'Perlebar panel AI'}
                className="hidden md:flex w-7 h-7 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] items-center justify-center text-[color:var(--ai-text-soft)] hover:text-[color:var(--ai-text)] transition cursor-pointer"
              >
                {panelWidthPx >= 600 ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                data-testid="reader-ai-close"
                onClick={() => {
                  abortRef.current?.abort();
                  onClose();
                }}
                aria-label="Tutup panel Tanya AI"
                className="w-7 h-7 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] flex items-center justify-center text-[color:var(--ai-text-soft)] hover:text-[color:var(--ai-text)] transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

        {/* BODY: VIEW CSS / API KEY SETUP / FULL STREAMING TUTOR */}
        {view === 'css' ? (
          <div
            data-testid="reader-ai-css-editor"
            className="flex-1 overflow-y-auto p-4 space-y-3.5"
          >
            {/* GLASS OPACITY & BLUR CONTROLS */}
            <div className="rounded-xl bg-[var(--ai-soft)] border border-[color:var(--ai-border)] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12.5px] font-extrabold text-[color:var(--ai-text)]">
                  Transparan &amp; Blur Panel
                </div>
                <button
                  type="button"
                  data-testid="reader-ai-glass-reset"
                  onClick={() => {
                    setPanelOpacity(DEFAULT_AI_PANEL_OPACITY);
                    setPanelBlur(DEFAULT_AI_PANEL_BLUR);
                  }}
                  className="px-2 py-0.5 rounded-md bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[10.5px] font-bold text-[color:var(--ai-text-soft)] cursor-pointer"
                >
                  Reset
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <label
                    htmlFor="reader-ai-opacity-slider"
                    className="font-bold text-[color:var(--ai-text-soft)]"
                  >
                    Opasitas Latar
                  </label>
                  <span
                    data-testid="reader-ai-opacity-value"
                    className="font-mono font-bold text-[color:var(--ai-accent-readable)]"
                  >
                    {panelOpacity}%
                  </span>
                </div>
                <input
                  id="reader-ai-opacity-slider"
                  data-testid="reader-ai-opacity-slider"
                  type="range"
                  min={MIN_AI_PANEL_OPACITY}
                  max={MAX_AI_PANEL_OPACITY}
                  step={1}
                  value={panelOpacity}
                  onChange={(e) => setPanelOpacity(Number(e.target.value))}
                  className="w-full accent-[var(--ai-accent)] cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <label
                    htmlFor="reader-ai-blur-slider"
                    className="font-bold text-[color:var(--ai-text-soft)]"
                  >
                    Blur Kaca
                  </label>
                  <span
                    data-testid="reader-ai-blur-value"
                    className="font-mono font-bold text-[color:var(--ai-accent-readable)]"
                  >
                    {panelBlur}px
                  </span>
                </div>
                <input
                  id="reader-ai-blur-slider"
                  data-testid="reader-ai-blur-slider"
                  type="range"
                  min={MIN_AI_PANEL_BLUR}
                  max={MAX_AI_PANEL_BLUR}
                  step={1}
                  value={panelBlur}
                  onChange={(e) => setPanelBlur(Number(e.target.value))}
                  className="w-full accent-[var(--ai-accent)] cursor-pointer"
                />
              </div>
            </div>

            {/* WARNA GARIS BAWAH TEKS AKTIF */}
            <div className="rounded-xl bg-[var(--ai-soft)] border border-[color:var(--ai-border)] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-extrabold text-[color:var(--ai-text)]">
                    Warna Garis Teks
                  </div>
                  <div className="text-[10.5px] text-[color:var(--ai-muted)]">
                    {highlightColor
                      ? `Kustom (${highlightColor.toUpperCase()})`
                      : `Otomatis ikut tema (${themeDefaultHighlightHex.toUpperCase()})`}
                  </div>
                </div>
                <button
                  type="button"
                  data-testid="reader-ai-hl-theme-reset"
                  onClick={() => setHighlightColor('')}
                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold cursor-pointer shrink-0 transition ${
                    highlightColor === ''
                      ? 'bg-[var(--ai-accent-soft-strong)] border-[color:var(--ai-accent-border)] text-[color:var(--ai-accent-readable)]'
                      : 'bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)]'
                  }`}
                >
                  Sesuai Tema
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="inline-flex items-center gap-2 px-2 py-1 rounded-lg bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] cursor-pointer text-[11px] font-mono text-[color:var(--ai-text-soft)]">
                  <input
                    type="color"
                    data-testid="reader-ai-hl-color-picker"
                    aria-label="Pilih warna garis bawah Tanya AI"
                    value={effectiveHighlightHex}
                    onChange={(e) =>
                      setHighlightColor(e.target.value.toLowerCase())
                    }
                    className="w-6 h-5 rounded border-0 bg-transparent p-0 cursor-pointer"
                  />
                  <span>{effectiveHighlightHex.toUpperCase()}</span>
                </label>

                <div className="flex items-center gap-1.5">
                  {AI_HIGHLIGHT_PRESETS.map((p) => {
                    const active = highlightColor === p.hex;
                    return (
                      <button
                        key={p.hex}
                        type="button"
                        title={p.label}
                        aria-label={`Warna garis ${p.label}`}
                        onClick={() => setHighlightColor(p.hex)}
                        className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                          active
                            ? 'scale-110 border-white shadow-sm'
                            : 'border-transparent opacity-85 hover:opacity-100 hover:scale-105'
                        }`}
                        style={{ backgroundColor: p.hex }}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="rounded-lg bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] px-3 py-2 text-[12.5px] text-[color:var(--ai-text)]">
                Contoh:{' '}
                <span
                  style={{
                    backgroundColor: hexToRgba(effectiveHighlightHex, 0.18),
                    textDecorationLine: 'underline',
                    textDecorationStyle: 'solid',
                    textDecorationColor: effectiveHighlightHex,
                    textDecorationThickness: '2.5px',
                    textUnderlineOffset: '0.24em',
                    padding: '1px 2px',
                    borderRadius: '2px',
                  }}
                >
                  そんな事を言いながら笑い合う。
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--ai-accent-soft)] border border-[color:var(--ai-accent-border)] p-3 flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--ai-accent-soft-strong)] border border-[color:var(--ai-accent-border)] flex items-center justify-center text-[color:var(--ai-accent)] shrink-0 mt-0.5">
                <Palette className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-[13px] font-extrabold text-[color:var(--ai-text)]">
                  CSS Khusus Tanya AI
                </div>
                <p className="text-[11.5px] leading-relaxed text-[color:var(--ai-text-soft)]">
                  Atur tampilan panel Tanya AI sendiri: lebar panel, ukuran
                  huruf, jarak baris, warna, dan lainnya. CSS disimpan di
                  browser ini dan otomatis mengikuti tema reader yang dipilih.
                  Awali selector dengan{' '}
                  <code className="px-1 py-0.5 rounded bg-[var(--ai-code-bg)] text-[color:var(--ai-code-text)] font-mono">
                    .philia-ai-panel
                  </code>
                  .
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[10.5px] text-[color:var(--ai-muted)]">
              {[
                '--ai-panel-width',
                '--ai-panel-opacity',
                '--ai-panel-blur',
                '--ai-font-size',
                '--ai-line-height',
                '--ai-bg',
                '--ai-text',
                '--ai-accent',
              ].map((cssVar) => (
                <code
                  key={cssVar}
                  className="px-1.5 py-0.5 rounded-md bg-[var(--ai-soft)] border border-[color:var(--ai-border)] font-mono text-[color:var(--ai-text-soft)]"
                >
                  {cssVar}
                </code>
              ))}
            </div>

            <textarea
              data-testid="reader-ai-css-input"
              value={draftCss}
              onChange={(e) => setDraftCss(e.target.value)}
              rows={16}
              spellCheck={false}
              placeholder={AI_CSS_TEMPLATE}
              className="w-full min-h-[18rem] p-3 rounded-xl bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-[11.5px] font-mono leading-relaxed text-[color:var(--ai-text)] placeholder:text-[color:var(--ai-muted)] resize-y"
            />

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setDraftCss(AI_CSS_TEMPLATE)}
                className="h-9 px-3 rounded-xl bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[11px] font-bold text-[color:var(--ai-text-soft)] cursor-pointer"
              >
                Isi Contoh Template
              </button>
              <button
                type="button"
                onClick={handleResetCustomCss}
                className="h-9 px-3 rounded-xl bg-[var(--ai-danger-soft)] hover:bg-[var(--ai-danger-soft-strong)] border border-[color:var(--ai-danger-border)] text-[11px] font-bold text-[color:var(--ai-danger)] cursor-pointer"
              >
                Reset Default
              </button>
              <button
                type="button"
                onClick={handleSaveCustomCss}
                className="h-9 px-4 rounded-xl bg-[var(--ai-accent)] hover:bg-[var(--ai-accent-hover)] text-[color:var(--ai-on-accent)] text-[11.5px] font-extrabold inline-flex items-center gap-1.5 shadow-[var(--ai-shadow)] cursor-pointer ml-auto"
              >
                <Check className="w-3.5 h-3.5" />
                Simpan CSS
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[10.5px] text-[color:var(--ai-muted)]">
              <button
                type="button"
                onClick={() => setView('chat')}
                className="h-9 px-3 rounded-xl bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[11px] font-bold text-[color:var(--ai-text-soft)] cursor-pointer"
              >
                ← Kembali
              </button>
              <span>
                Kosongkan lalu simpan untuk kembali ke CSS bawaan tema.
              </span>
            </div>
          </div>
        ) : view === 'setup' ? (
          <form
            onSubmit={handleSaveApiKey}
            data-testid="reader-ai-apikey-form"
            className="flex-1 overflow-y-auto p-3.5 space-y-3.5"
          >
            <div className="rounded-xl bg-[var(--ai-accent-soft)] border border-[color:var(--ai-accent-border)] p-3 flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[var(--ai-accent-soft)] border border-[color:var(--ai-accent-border)] flex items-center justify-center text-[color:var(--ai-accent)] shrink-0 mt-0.5">
                {isFreeModeActive ? (
                  <Sparkles className="w-3.5 h-3.5" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-extrabold text-[color:var(--ai-text)]">
                  {isFreeModeActive ? 'AI Gratis Siap Dipakai' : 'Pengaturan AI'}
                </div>
                <p className="text-[11px] leading-relaxed text-[color:var(--ai-text-soft)]">
                  {isFreeModeActive
                    ? 'Langsung pakai OpenCode Go (model DeepSeek V4.1 Flash) tanpa API key. Kuota gratis 5.000.000 token/hari per akun, reset 00:00 WIB.'
                    : 'Pilih provider AI. Kamu tetap bisa membaca di sebelah kiri; pengaturan disimpan di browser ini.'}
                </p>
              </div>
            </div>

            {/* PROVIDER SELECTOR */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="reader-ai-provider-openai"
                onClick={() => {
                  setDraftProvider('openai');
                  setDraftOpenAiBaseUrl(READER_AI_RELAY_URL);
                  setDraftOpenAiModel('deepseek-v4.1-flash');
                  setShowOwnKeyField(false);
                  setSetupError('');
                }}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  draftProvider === 'openai' && isOpenCodeFreeBase
                    ? 'bg-[var(--ai-accent-soft)] border-[color:var(--ai-accent-border)] ring-1 ring-[color:var(--ai-accent-border)]'
                    : 'bg-[var(--ai-soft)] border-[color:var(--ai-border)] hover:bg-[var(--ai-soft-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[11.5px] font-extrabold text-[color:var(--ai-text)]">
                    OpenCode Go
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--ai-success-soft)] border border-[color:var(--ai-success-border)] text-[color:var(--ai-success)] text-[8.5px] font-extrabold">
                    GRATIS
                  </span>
                </div>
                <p className="text-[10px] text-[color:var(--ai-muted)] leading-snug">
                  Tanpa API key, model DeepSeek V4.1 Flash, kuota harian.
                </p>
              </button>

              <button
                type="button"
                data-testid="reader-ai-provider-gemini"
                onClick={() => {
                  setDraftProvider('gemini');
                  setSetupError('');
                }}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  draftProvider === 'gemini'
                    ? 'bg-[var(--ai-accent-soft)] border-[color:var(--ai-accent-border)] ring-1 ring-[color:var(--ai-accent-border)]'
                    : 'bg-[var(--ai-soft)] border-[color:var(--ai-border)] hover:bg-[var(--ai-soft-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[11.5px] font-extrabold text-[color:var(--ai-text)]">
                    Google Gemini
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--ai-soft)] border border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] text-[8.5px] font-bold">
                    API KEY
                  </span>
                </div>
                <p className="text-[10px] text-[color:var(--ai-muted)] leading-snug">
                  Pakai API key Gemini gratis dari Google AI Studio.
                </p>
              </button>

              <button
                type="button"
                data-testid="reader-ai-provider-other"
                onClick={() => {
                  setDraftProvider('openai');
                  if (
                    isPhiliaAiRelayBaseUrl(draftOpenAiBaseUrl) ||
                    isDirectOpenCodeBaseUrl(draftOpenAiBaseUrl) ||
                    !draftOpenAiBaseUrl.trim()
                  ) {
                    setDraftOpenAiBaseUrl('https://api.openai.com/v1');
                    setDraftOpenAiModel('gpt-4o-mini');
                  }
                  setShowOwnKeyField(true);
                  setSetupError('');
                }}
                className={`col-span-2 p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  draftProvider === 'openai' && !isOpenCodeFreeBase
                    ? 'bg-[var(--ai-accent-soft)] border-[color:var(--ai-accent-border)] ring-1 ring-[color:var(--ai-accent-border)]'
                    : 'bg-[var(--ai-soft)] border-[color:var(--ai-border)] hover:bg-[var(--ai-soft-hover)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[11.5px] font-extrabold text-[color:var(--ai-text)]">
                    OpenAI / OpenRouter / Groq / DeepSeek
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-[var(--ai-soft)] border border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] text-[8.5px] font-bold">
                    API KEY
                  </span>
                </div>
                <p className="text-[10px] text-[color:var(--ai-muted)] leading-snug">
                  Pakai API key sendiri dari provider OpenAI-compatible pilihanmu.
                </p>
              </button>
            </div>

            {draftProvider === 'gemini' ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="reader-ai-gemini-key"
                      className="text-[11px] font-bold text-[color:var(--ai-text-soft)]"
                    >
                      Gemini API Key
                    </label>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10.5px] font-bold text-[color:var(--ai-accent)] hover:text-[color:var(--ai-accent)] inline-flex items-center gap-1 underline underline-offset-2"
                    >
                      Ambil Gratis
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  </div>
                  <div className="relative">
                    <input
                      id="reader-ai-gemini-key"
                      data-testid="reader-ai-gemini-key-input"
                      type={showKeyText ? 'text' : 'password'}
                      value={draftGeminiKey}
                      onChange={(e) => {
                        setDraftGeminiKey(e.target.value);
                        if (setupError) setSetupError('');
                      }}
                      placeholder="Tempel API Key (AIzaSy...)"
                      autoComplete="off"
                      spellCheck={false}
                      autoFocus
                      className="w-full h-10 pl-3 pr-10 rounded-xl bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-xs font-mono text-[color:var(--ai-text)] placeholder:text-[color:var(--ai-muted)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((p) => !p)}
                      aria-label={
                        showKeyText ? 'Sembunyikan API Key' : 'Tampilkan API Key'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[color:var(--ai-muted)] hover:text-[color:var(--ai-text)] cursor-pointer"
                    >
                      {showKeyText ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="reader-ai-gemini-model"
                      className="text-[11px] font-bold text-[color:var(--ai-text-soft)]"
                    >
                      Model Gemini
                    </label>
                    <button
                      type="button"
                      disabled={checkingModels || !draftGeminiKey.trim()}
                      onClick={() => void handleCheckLiveGeminiModels()}
                      className="text-[10.5px] font-bold text-[color:var(--ai-accent)] hover:text-[color:var(--ai-accent)] disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {checkingModels ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>Cek Model Aktif</span>
                    </button>
                  </div>
                  <select
                    id="reader-ai-gemini-model"
                    data-testid="reader-ai-gemini-model-select"
                    value={draftGeminiModel}
                    onChange={(e) => setDraftGeminiModel(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-xs text-[color:var(--ai-text)] cursor-pointer"
                  >
                    {geminiModelSelectOptions.map((opt) => (
                      <option
                        key={opt.id}
                        value={opt.id}
                        className="bg-[var(--ai-bg)] text-[color:var(--ai-text)]"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-bold text-[color:var(--ai-text-soft)]">
                      Provider Cepat ({OPENAI_COMPAT_PRESETS.length})
                    </span>
                    <span className="text-[9.5px] text-[color:var(--ai-muted)]">
                      atau isi Base URL manual
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                    {OPENAI_COMPAT_PRESETS.map((preset) => {
                      const active =
                        draftOpenAiBaseUrl.replace(/\/+$/, '') === preset.baseUrl;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          title={`${preset.label} — ${preset.model}`}
                          onClick={() => {
                            setDraftOpenAiBaseUrl(preset.baseUrl);
                            setDraftOpenAiModel(preset.model);
                            if (preset.id === 'opencode-go') {
                              setShowOwnKeyField(false);
                            }
                            if (setupError) setSetupError('');
                          }}
                          className={`w-full px-2 py-1.5 rounded-lg border text-left text-[10.5px] font-bold transition cursor-pointer truncate ${
                            active
                              ? 'bg-[var(--ai-accent-soft)] border-[color:var(--ai-accent-border)] text-[color:var(--ai-accent)]'
                              : 'bg-[var(--ai-soft)] border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] hover:bg-[var(--ai-soft-hover)]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] leading-snug text-[color:var(--ai-muted)]">
                    Semua provider OpenAI-compatible didukung — pilih preset di
                    atas atau isi <strong>Base URL</strong> +{' '}
                    <strong>Model Chat</strong> sendiri (Azure OpenAI, vLLM,
                    llama.cpp, proxy, dll).
                  </p>
                </div>

                {isOpenCodeFreeBase && (
                  <div className="rounded-xl bg-[var(--ai-success-soft)] border border-[color:var(--ai-success-border)] p-3 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <Sparkles className="w-4 h-4 text-[color:var(--ai-success)] shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[11.5px] font-extrabold text-[color:var(--ai-success)]">
                          Mode Gratis — tanpa API key
                        </div>
                        <p className="text-[11px] leading-relaxed text-[color:var(--ai-text-soft)]">
                          Model <strong>DeepSeek V4.1 Flash</strong> · kuota 5.000.000 token/hari
                          per akun (reset 00:00 WIB). Tinggal klik simpan dan
                          langsung tanya AI.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="reader-ai-toggle-own-key"
                      onClick={() => setShowOwnKeyField((prev) => !prev)}
                      className="text-[11px] font-bold text-[color:var(--ai-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      {showOwnKeyField
                        ? 'Sembunyikan API key sendiri'
                        : draftOpenAiKey.trim()
                          ? 'Ubah API key OpenCode sendiri (tersimpan)'
                          : 'Pakai API key OpenCode sendiri (opsional)'}
                    </button>
                  </div>
                )}

                {showOwnKeyInput && (
                  <>
                    <div className="space-y-1">
                      <label
                        htmlFor="reader-ai-openai-key"
                        className="text-[11px] font-bold text-[color:var(--ai-text-soft)] block"
                      >
                        API Key{' '}
                        {isLocalOpenAiEndpoint(draftOpenAiBaseUrl) &&
                          !isOpenCodeGoBaseUrl(draftOpenAiBaseUrl) &&
                          !isDirectOpenCodeBaseUrl(draftOpenAiBaseUrl) && (
                            <span className="text-[color:var(--ai-success)] font-normal">
                              (Opsional untuk endpoint lokal)
                            </span>
                          )}
                        {(isOpenCodeGoBaseUrl(draftOpenAiBaseUrl) ||
                          isDirectOpenCodeBaseUrl(draftOpenAiBaseUrl)) && (
                          <span className="text-[color:var(--ai-success)] font-normal">
                            (Opsional — kosongkan untuk kuota gratis)
                          </span>
                        )}
                      </label>
                      <div className="relative">
                        <input
                          id="reader-ai-openai-key"
                          data-testid="reader-ai-openai-key-input"
                          type={showKeyText ? 'text' : 'password'}
                          value={draftOpenAiKey}
                          onChange={(e) => {
                            setDraftOpenAiKey(e.target.value);
                            if (setupError) setSetupError('');
                          }}
                          placeholder={
                            isOpenCodeGoBaseUrl(draftOpenAiBaseUrl) ||
                            isDirectOpenCodeBaseUrl(draftOpenAiBaseUrl)
                              ? 'Kosongkan untuk gratis, atau oc_sk_...'
                              : 'sk-... / gsk_...'
                          }
                          autoComplete="off"
                          spellCheck={false}
                          autoFocus
                          className="w-full h-10 pl-3 pr-10 rounded-xl bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-xs font-mono text-[color:var(--ai-text)] placeholder:text-[color:var(--ai-muted)]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowKeyText((p) => !p)}
                          aria-label={
                            showKeyText
                              ? 'Sembunyikan API Key'
                              : 'Tampilkan API Key'
                          }
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[color:var(--ai-muted)] hover:text-[color:var(--ai-text)] cursor-pointer"
                        >
                          {showKeyText ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="space-y-1">
                        <label
                          htmlFor="reader-ai-openai-baseurl"
                          className="text-[10.5px] font-bold text-[color:var(--ai-text-soft)] block"
                        >
                          Base URL
                        </label>
                        <input
                          id="reader-ai-openai-baseurl"
                          data-testid="reader-ai-openai-baseurl-input"
                          type="text"
                          value={draftOpenAiBaseUrl}
                          onChange={(e) => setDraftOpenAiBaseUrl(e.target.value)}
                          placeholder="https://api.openai.com/v1"
                          className="w-full h-9 px-2.5 rounded-lg bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-[11.5px] font-mono text-[color:var(--ai-text)]"
                        />
                        {(isPhiliaAiRelayBaseUrl(draftOpenAiBaseUrl) ||
                          isOpenCodeGoBaseUrl(draftOpenAiBaseUrl) ||
                          isDirectOpenCodeBaseUrl(draftOpenAiBaseUrl)) && (
                          <p className="text-[10px] text-[color:var(--ai-success)] leading-snug">
                            Mode OpenCode Go: kosongkan API Key untuk pakai
                            kuota gratis (model DeepSeek V4.1 Flash, 5.000.000 token/hari,
                            reset 00:00 WIB), atau isi key oc_sk_... milikmu
                            sendiri untuk memakai key & model pilihanmu tanpa
                            memotong kuota gratis.
                          </p>
                        )}
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor="reader-ai-openai-model"
                          className="text-[10.5px] font-bold text-[color:var(--ai-text-soft)] block"
                        >
                          Model Chat
                        </label>
                        <input
                          id="reader-ai-openai-model"
                          data-testid="reader-ai-openai-model-input"
                          type="text"
                          value={draftOpenAiModel}
                          onChange={(e) => setDraftOpenAiModel(e.target.value)}
                          placeholder="gpt-4o-mini"
                          className="w-full h-9 px-2.5 rounded-lg bg-[var(--ai-input-bg)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-[11.5px] font-mono text-[color:var(--ai-text)]"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {setupError && (
              <div className="px-3 py-2 rounded-xl bg-[var(--ai-danger-soft)] border border-[color:var(--ai-danger-border)] text-[color:var(--ai-danger)] text-[11px] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{setupError}</span>
              </div>
            )}

            <div className="flex items-center gap-2 text-[10.5px] text-[color:var(--ai-muted)] bg-[var(--ai-soft)] border border-[color:var(--ai-border)] rounded-xl px-2.5 py-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[color:var(--ai-success)] shrink-0" />
              <span>API Key disimpan hanya di browser perangkat ini.</span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
              <div className="flex items-center gap-1.5">
                {keyConfigured && (
                  <button
                    type="button"
                    onClick={() => setView('chat')}
                    className="h-9 px-3 rounded-xl bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[11px] font-bold text-[color:var(--ai-text-soft)] transition cursor-pointer"
                  >
                    Kembali
                  </button>
                )}
                {((draftProvider === 'gemini' && settings.geminiApiKey) ||
                  (draftProvider === 'openai' && settings.openaiApiKey)) && (
                  <button
                    type="button"
                    onClick={handleClearApiKey}
                    className="h-9 px-2.5 rounded-xl bg-[var(--ai-danger-soft)] hover:bg-[var(--ai-danger-soft-strong)] border border-[color:var(--ai-danger-border)] text-[11px] font-bold text-[color:var(--ai-danger)] inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus
                  </button>
                )}
              </div>

              <button
                type="submit"
                data-testid="reader-ai-save-key-btn"
                className="h-9 px-4 rounded-xl bg-[var(--ai-accent)] hover:bg-[var(--ai-accent-hover)] text-[color:var(--ai-on-accent)] text-[11.5px] font-extrabold inline-flex items-center gap-1.5 shadow-[var(--ai-shadow)] transition cursor-pointer ml-auto"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isFreeModeActive
                    ? activeSentence.trim()
                      ? 'Pakai AI Gratis & Tanya'
                      : 'Pakai AI Gratis'
                    : activeSentence.trim()
                      ? 'Simpan & Tanya AI'
                      : 'Simpan API Key'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* FULL UNSPLIT EXPLANATION + FOLLOW-UP CHAT THREAD */}
            <div
              ref={messagesContainerRef}
              data-testid="reader-ai-messages"
              className="ai-messages flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2.5 select-text"
            >
              {/* SCROLLABLE TARGET SENTENCE (scrolls away cleanly as you read!) */}
              <div className="ai-sentence">
                {activeSentence && sentence.trim() ? (
                  <div className="flex items-start gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--ai-soft)] border border-[color:var(--ai-border)]">
                    <div
                      data-testid="reader-ai-selected-sentence"
                      title={
                        activeSentence.length > 18
                          ? sentenceExpanded
                            ? 'Klik untuk meringkas kalimat'
                            : 'Klik untuk melihat kalimat penuh'
                          : 'Kalimat novel yang dipilih'
                      }
                      onClick={() => {
                        if (activeSentence.length > 18) {
                          setSentenceExpanded((prev) => !prev);
                        }
                      }}
                      className={`ai-sentence-jp flex-1 min-w-0 border-l-2 border-l-[var(--ai-accent-readable)] pl-2 break-words select-text ${
                        activeSentence.length > 18 ? 'cursor-pointer' : ''
                      } ${sentenceExpanded ? '' : 'truncate'}`}
                    >
                      {formatJapaneseQuote(activeSentence)}
                    </div>
                    <div className="flex items-center gap-1 shrink-0 pt-0.5">
                      {activeSentence.length > 18 && (
                        <button
                          type="button"
                          data-testid="reader-ai-sentence-toggle"
                          onClick={() => setSentenceExpanded((prev) => !prev)}
                          title={sentenceExpanded ? 'Ringkas kalimat' : 'Lihat kalimat penuh'}
                          aria-label={sentenceExpanded ? 'Ringkas kalimat' : 'Lihat kalimat penuh'}
                          className="w-6 h-6 rounded-md bg-[var(--ai-bg-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] inline-flex items-center justify-center transition cursor-pointer"
                        >
                          {sentenceExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {onSpeakSentence && (
                        <button
                          type="button"
                          onClick={() => onSpeakSentence(activeSentence)}
                          title="Bacakan kalimat ini"
                          aria-label="Bacakan kalimat ini"
                          className="w-6 h-6 rounded-md bg-[var(--ai-success-soft)] border border-[color:var(--ai-success-border)] hover:bg-[var(--ai-success-soft-strong)] text-[color:var(--ai-success)] inline-flex items-center justify-center transition cursor-pointer"
                        >
                          <Volume2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyText('sentence', activeSentence)}
                        title="Salin kalimat"
                        aria-label="Salin kalimat"
                        className="w-6 h-6 rounded-md bg-[var(--ai-bg-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] inline-flex items-center justify-center transition cursor-pointer"
                      >
                        {copiedId === 'sentence' ? (
                          <Check className="w-3 h-3 text-[color:var(--ai-success)]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <a
                        href={`https://jisho.org/search/${encodeURIComponent(activeSentence)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Cari di Jisho"
                        aria-label="Cari di Jisho"
                        className="w-6 h-6 rounded-md bg-[var(--ai-accent-soft)] hover:bg-[var(--ai-accent-soft-strong)] border border-[color:var(--ai-accent-border)] text-[color:var(--ai-accent-readable)] inline-flex items-center justify-center transition"
                      >
                        <Search className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ) : collapseManualPaste ? (
                  <button
                    type="button"
                    data-testid="reader-ai-paste-expand"
                    onClick={() => setMobilePasteOpen(true)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[11.5px] font-bold text-[color:var(--ai-text-soft)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-[var(--ai-accent-readable)]" />
                    <span>Tempel kalimat baru...</span>
                    <ChevronDown className="w-3.5 h-3.5 ml-auto opacity-70" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <input
                      id="reader-ai-manual-sentence"
                      type="text"
                      value={activeSentence}
                      onChange={(e) => setActiveSentence(e.target.value)}
                      placeholder={
                        isMobile
                          ? 'Tempel kalimat Jepang...'
                          : 'Blok kalimat di novel atau tempel di sini...'
                      }
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[var(--ai-soft)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-xs text-[color:var(--ai-text)] placeholder:text-[color:var(--ai-muted)]"
                    />
                    {isMobile && (
                      <button
                        type="button"
                        data-testid="reader-ai-paste-btn"
                        onClick={() => void handlePasteSentence()}
                        title="Tempel kalimat dari clipboard"
                        aria-label="Tempel kalimat dari clipboard"
                        className="h-8 px-2 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                      >
                        <ClipboardPaste className="w-3 h-3" />
                        <span>Tempel</span>
                      </button>
                    )}
                    {keyConfigured && (
                      <button
                        type="button"
                        disabled={!activeSentence.trim() || loading}
                        onClick={() => {
                          setAnalysisResult(null);
                          analysisResultRef.current = null;
                          setFollowUps([]);
                          followUpsRef.current = [];
                          void runFullAnalysis({
                            targetSentence: activeSentence.trim(),
                          });
                        }}
                        className="h-8 px-2.5 rounded-lg bg-[var(--ai-accent)] hover:bg-[var(--ai-accent-hover)] disabled:opacity-45 text-[color:var(--ai-on-accent)] text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                      >
                        <Sparkles className="w-3 h-3" />
                        Cek
                      </button>
                    )}
                    {isMobile &&
                      hasConversationStarted &&
                      !activeSentence.trim() && (
                        <button
                          type="button"
                          onClick={() => setMobilePasteOpen(false)}
                          title="Ringkas kotak tempel"
                          aria-label="Ringkas kotak tempel"
                          className="h-8 w-8 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-[color:var(--ai-text-soft)] inline-flex items-center justify-center transition cursor-pointer shrink-0"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                  </div>
                )}
              </div>
              {!activeSentence.trim() &&
                followUps.length === 0 &&
                !loading &&
                !errorMsg && (
                  <div className="py-5 space-y-3">
                    <div className="space-y-1">
                      <div className="text-base font-extrabold text-[color:var(--ai-accent-readable)]">
                        Tanyakan tentang novel ini
                      </div>
                      <p className="text-[12.5px] text-[color:var(--ai-muted)] leading-relaxed">
                        Blok kalimat Jepang di novel sebelah kiri lalu klik{' '}
                        <strong className="text-[color:var(--ai-accent-readable)]">Tanya AI</strong>,
                        atau ketik pertanyaanmu langsung di bawah.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      {[
                        'Jelaskan bedanya は dan が di kalimat novel',
                        'Apa nuansa akhiran 〜てしまう dalam dialog?',
                        'Jelaskan nuansa kalimat kasual vs sopan di light novel',
                      ].map((presetQ) => (
                        <button
                          key={presetQ}
                          type="button"
                          onClick={() =>
                            void runFollowUpRequest(presetQ, activeSentence)
                          }
                          className="w-full px-3 py-2.5 rounded-xl bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] border border-[color:var(--ai-border)] text-left text-[12.5px] text-[color:var(--ai-text-soft)] flex items-center gap-2 transition cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-[color:var(--ai-accent)] shrink-0" />
                          <span className="leading-snug">{presetQ}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {/* FULL ANALYSIS RESULT CARD */}
              {activeSentence.trim() && analysisResult && (
                <div
                  data-testid="reader-ai-assistant-reply"
                  className="ai-answer rounded-2xl bg-[var(--ai-surface)] border border-[color:var(--ai-border)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[color:var(--ai-border)]">
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-[color:var(--ai-accent-readable)] min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-[color:var(--ai-accent-readable)] shrink-0" />
                      <span className="truncate">Penjelasan Lengkap</span>
                      {analysisResult.streaming && (
                        <Loader2 className="w-3 h-3 animate-spin text-[color:var(--ai-accent-readable)] shrink-0" />
                      )}
                      {analysisResult.modelUsed && (
                        <span className="text-[10px] font-normal text-[color:var(--ai-muted)] truncate">
                          · {formatAiModelLabel(analysisResult.modelUsed)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={loading}
                        title="Buat ulang penjelasan lengkap"
                        onClick={() =>
                          void runFullAnalysis({
                            targetSentence: activeSentence.trim(),
                          })
                        }
                        className="p-1.5 rounded-md bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] disabled:opacity-40 text-[color:var(--ai-text-soft)] cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText('analysis-main', analysisResult.content)
                        }
                        className="px-2 py-1 rounded-md bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] text-[10.5px] font-semibold text-[color:var(--ai-text-soft)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === 'analysis-main' ? (
                          <>
                            <Check className="w-3 h-3 text-[color:var(--ai-success)]" />
                            Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Salin
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                  <FormattedAiMarkdown text={analysisResult.content} />
                </div>
              )}

              {/* FOLLOW-UP Q&A THREAD */}
              {followUps.map((entry) =>
                entry.role === 'user' ? (
                  <div key={entry.id} className="flex justify-end">
                    <div className="ai-user-bubble max-w-[88%] px-3.5 py-2 rounded-2xl rounded-br-md bg-[var(--ai-user-bubble-bg)] border border-[color:var(--ai-user-bubble-border)] text-[13px] text-[color:var(--ai-text)] font-medium leading-relaxed">
                      {entry.content}
                    </div>
                  </div>
                ) : (
                  <div
                    key={entry.id}
                    data-testid="reader-ai-followup-reply"
                    className="ai-answer rounded-2xl bg-[var(--ai-surface)] border border-[color:var(--ai-border)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[color:var(--ai-border)]">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[color:var(--ai-accent-readable)] min-w-0">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Jawaban Lanjutan</span>
                        {entry.streaming && (
                          <Loader2 className="w-3 h-3 animate-spin text-[color:var(--ai-accent-readable)] shrink-0" />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyText(entry.id, entry.content)}
                        className="px-2 py-1 rounded-md bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] text-[10.5px] font-semibold text-[color:var(--ai-text-soft)] inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedId === entry.id ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-[color:var(--ai-success)]" />
                            Disalin
                          </>
                        ) : (
                          <>
                            <Copy className="w-2.5 h-2.5" />
                            Salin
                          </>
                        )}
                      </button>
                    </div>
                    <FormattedAiMarkdown text={entry.content} />
                  </div>
                )
              )}

              {/* INITIAL LOADING SPINNER (hidden as soon as first SSE streaming chunk arrives!) */}
              {loading &&
                !analysisResult?.streaming &&
                !followUps[followUps.length - 1]?.streaming && (
                  <div
                    data-testid="reader-ai-loading"
                    className="rounded-2xl bg-[var(--ai-accent-soft)] border border-[color:var(--ai-accent-border)] px-3.5 py-3 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2 text-xs text-[color:var(--ai-accent-readable)] font-semibold">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[color:var(--ai-accent-readable)] shrink-0" />
                      <span>{loadingLabel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current?.abort();
                        if (analysisResultRef.current?.streaming) {
                          setAnalysisResult(null);
                          analysisResultRef.current = null;
                        }
                        setLoading(false);
                      }}
                      className="px-2 py-1 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] text-[10.5px] font-bold text-[color:var(--ai-text-soft)] cursor-pointer shrink-0"
                    >
                      Batal
                    </button>
                  </div>
                )}

              {errorMsg && !loading && (
                <div
                  data-testid="reader-ai-error"
                  className="rounded-2xl bg-[var(--ai-danger-soft)] border border-[color:var(--ai-danger-border)] p-3 space-y-2"
                >
                  <div className="flex items-start gap-2 text-[11.5px] text-[color:var(--ai-danger)] leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-[color:var(--ai-danger)] shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap pl-6">
                    {lastRetryRef.current && (
                      <button
                        type="button"
                        onClick={() => lastRetryRef.current?.()}
                        className="px-2.5 py-1 rounded-lg bg-[var(--ai-soft)] hover:bg-[var(--ai-soft-hover)] text-[11px] font-bold text-[color:var(--ai-text)] inline-flex items-center gap-1 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Coba Lagi
                      </button>
                    )}
                  </div>
                </div>
              )}

            </div>

            {/* FOLLOW-UP QUESTION BAR */}
            <form
              onSubmit={handleSendFollowUp}
              className="ai-composer px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:pb-2 border-t border-[color:var(--ai-border)] flex items-center gap-2 shrink-0"
            >
              <div className="relative flex-1 min-w-0">
                <MessageSquareText className="w-3.5 h-3.5 text-[color:var(--ai-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-testid="reader-ai-followup-input"
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  placeholder="Tanyakan lanjutan ke AI..."
                  disabled={loading}
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-[var(--ai-soft)] border border-[color:var(--ai-border)] focus:border-[color:var(--ai-accent)] focus:outline-none text-[13px] text-[color:var(--ai-text)] placeholder:text-[color:var(--ai-muted)] disabled:opacity-50"
                />
              </div>
              <button
                type="submit"
                data-testid="reader-ai-send-btn"
                disabled={loading || !followUpInput.trim()}
                className="h-9 px-3 rounded-xl bg-[var(--ai-accent)] hover:bg-[var(--ai-accent-hover)] disabled:opacity-45 text-[color:var(--ai-on-accent)] text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </>
        )}
        </div>
      </aside>
    </>
  );
};
