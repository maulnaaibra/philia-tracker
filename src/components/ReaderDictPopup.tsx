import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import {
  AlertCircle,
  BookOpen,
  Check,
  GripHorizontal,
  Loader2,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  checkCanAddAnkiNote,
  mineEntryToAnki,
  type AnkiMiningConfig,
} from '../services/ankiConnect';
import {
  loadAppearanceSettings,
  subscribeAppearanceChanges,
} from '../lib/appearance';
import { kanaToRomaji } from '../lib/kanaToRomaji';
import { buildMoraPitchDiagram } from '../lib/japaneseTextAnalyzer';
import { resolvePhiliaWordAudioUrl } from '../lib/philiaAudio';
import { sanitizeCustomCss } from '../lib/sanitizeHtml';
import type { VocabStatus } from '../lib/vocabTrackerStore';
import type {
  DictDisplayData,
  DictLookupEntry,
  DictLookupResult,
  DictPopupPrefs,
} from '../lib/yomitanDictStore';
import {
  DEFAULT_DICT_POPUP_PREFS,
  loadDictPrefs,
  resolveDictPopupDimensions,
  resolveDictPopupFontCss,
  saveDictPrefs,
} from '../lib/yomitanDictStore';

export interface ActiveDictLookup {
  result: DictLookupResult;
  anchorRect: { top: number; left: number; bottom: number; width: number };
  selectedStatus?: VocabStatus;
  lookupKey?: string;
  contextSentence?: string;
  sentenceTranslation?: string;
  sourceTitle?: string;
  pictureSrc?: string;
  audioSrc?: string;
}

// Module-level singleton coordinator so only ONE dictionary lookup popup
// can ever be mounted/visible in the DOM at a time.
let activePopupId: string | null = null;
let popupHostEl: HTMLDivElement | null = null;
const popupCloseCallbacks = new Map<string, () => void>();
const popupListeners = new Set<() => void>();

function notifyPopupListeners(): void {
  popupListeners.forEach((fn) => fn());
}

let popupFsListenerAttached = false;

function resolvePopupParent(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const fs =
    document.fullscreenElement ||
    (document as unknown as { webkitFullscreenElement?: Element | null })
      .webkitFullscreenElement ||
    null;
  if (
    fs instanceof HTMLElement &&
    fs.tagName !== 'VIDEO' &&
    fs.tagName !== 'IFRAME'
  ) {
    return fs;
  }
  return document.body;
}

function getSingletonPopupHost(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const targetParent = resolvePopupParent();
  if (!targetParent) return null;

  if (!popupFsListenerAttached) {
    popupFsListenerAttached = true;
    const syncHostParent = () => {
      const nextParent = resolvePopupParent();
      if (popupHostEl && nextParent && popupHostEl.parentNode !== nextParent) {
        nextParent.appendChild(popupHostEl);
      }
    };
    document.addEventListener('fullscreenchange', syncHostParent);
    document.addEventListener('webkitfullscreenchange', syncHostParent);
  }

  if (popupHostEl && popupHostEl.isConnected) {
    if (popupHostEl.parentNode !== targetParent) {
      targetParent.appendChild(popupHostEl);
    }
    return popupHostEl;
  }
  const existing = document.getElementById(
    'philia-dict-popup-root'
  ) as HTMLDivElement | null;
  if (existing) {
    popupHostEl = existing;
    if (existing.parentNode !== targetParent) {
      targetParent.appendChild(existing);
    }
    return existing;
  }
  const host = document.createElement('div');
  host.id = 'philia-dict-popup-root';
  targetParent.appendChild(host);
  popupHostEl = host;
  return host;
}

function readViewportSafeMetrics(): {
  cssSafeTop: number;
  cssSafeBottom: number;
  bottomNavH: number;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { cssSafeTop: 0, cssSafeBottom: 0, bottomNavH: 0 };
  }
  let cssSafeTop = 0;
  let cssSafeBottom = 0;
  let bottomNavH = 0;
  try {
    let probe = document.getElementById('philia-safe-area-probe');
    if (!probe && document.body) {
      probe = document.createElement('div');
      probe.id = 'philia-safe-area-probe';
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText =
        'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);';
      document.body.appendChild(probe);
    }
    if (probe) {
      const cs = window.getComputedStyle(probe);
      cssSafeTop = parseFloat(cs.paddingTop) || 0;
      cssSafeBottom = parseFloat(cs.paddingBottom) || 0;
    }
    const navs = document.querySelectorAll<HTMLElement>(
      'nav[aria-label*="Navigasi"], [data-mobile-bottom-nav], nav.fixed.bottom-0'
    );
    navs.forEach((nav) => {
      const r = nav.getBoundingClientRect();
      if (r.height > 0 && r.height < 140 && r.bottom >= window.innerHeight - 24) {
        bottomNavH = Math.max(bottomNavH, r.height);
      }
    });
  } catch {
    // ignore measurement errors
  }
  return { cssSafeTop, cssSafeBottom, bottomNavH };
}

interface ReaderDictPopupProps {
  lookup: ActiveDictLookup;
  panelClassName: string;
  subtleBtnClass: string;
  mutedTextClass: string;
  isDark?: boolean;
  popupPrefs?: DictPopupPrefs;
  autoAudio?: boolean;
  isHoverOpened?: boolean;
  isPreview?: boolean;
  writingMode?: 'horizontal' | 'vertical';
  onUpdatePopupPrefs?: (patch: Partial<DictPopupPrefs>) => void;
  onSetStatus: (lemma: string, status: VocabStatus) => void;
  onSpeakWord: (text: string) => void;
  onAskAi?: (sentence: string) => void;
  onOpenDictSettings: () => void;
  onClose: () => void;
  ankiConfig?: AnkiMiningConfig;
  onOpenAnkiSettings?: () => void;
  viewportBounds?: { width: number; height: number };
  portalTarget?: HTMLElement | null;
  containerAnchored?: boolean;
  isRotated90?: boolean;
  avoidRect?: { top: number; bottom: number; left: number; right: number } | null;
  safeInsets?: { top: number; right: number; bottom: number; left: number };
}

const STATUS_ACTIONS: Array<{
  id: VocabStatus;
  label: string;
  activeClass: string;
}> = [
  {
    id: 'new',
    label: 'Baru',
    activeClass: 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]',
  },
  {
    id: 'learning',
    label: 'Belajar',
    activeClass: 'bg-indigo-400 text-slate-950 border-indigo-300',
  },
  {
    id: 'known',
    label: 'Hafal',
    activeClass: 'bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]',
  },
];

const FLAT_SECTION_LABELS = [
  'Konsep',
  'Catatan',
  'Kolokasi',
  'Ungkapan',
  'Contoh',
  'Bentuk',
  'Sinonim',
  'Antonim',
  'Lihat juga',
  'Referensi',
  'Keterangan',
  'Catatan penggunaan',
  'Lainnya',
];

const KNOWN_TAG_TOKENS = [
  'adverbia',
  'adjektiva',
  'verba',
  'nomina',
  'partikel',
  'kata',
  'sifat',
  'kerja',
  'benda',
  'keterangan',
  'pronomina',
  'numeralia',
  'konjungsi',
  'interjeksi',
  'prefiks',
  'sufiks',
  'transitif',
  'intransitif',
  'ichidan',
  'godan',
  'taru',
  'suru',
  'na',
  'no',
  'to',
].sort((a, b) => b.length - a.length);

type FlatBlock =
  | { kind: 'info'; label: string; text: string }
  | { kind: 'note'; label: string; text: string }
  | { kind: 'glosses'; items: string[] }
  | { kind: 'example'; ja: string; translation?: string };

function cleanLine(value: string): string {
  return value.replace(/[\u00a0\s]+/g, ' ').trim();
}

function hasJapanese(value: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(value);
}

function segmentKnownTags(line: string): string[] | null {
  const compact = line.toLowerCase().replace(/[\s-]+/g, '');
  if (!compact || !/^[a-z]+$/.test(compact)) return null;
  const tokens: string[] = [];
  let i = 0;
  while (i < compact.length) {
    const match = KNOWN_TAG_TOKENS.find((token) => compact.startsWith(token, i));
    if (!match) return null;
    tokens.push(match);
    i += match.length;
  }
  if (tokens.length < 2) return null;
  return Array.from(new Set(tokens));
}

function splitFlatLabel(
  line: string
): { label: string; rest: string } | null {
  const lower = line.toLowerCase();
  for (const label of FLAT_SECTION_LABELS) {
    const ll = label.toLowerCase();
    if (lower === ll) return { label, rest: '' };
    if (lower.startsWith(`${ll} `)) {
      return { label, rest: line.slice(label.length).trim() };
    }
  }
  return null;
}

function buildFlatBlocks(lines: string[]): FlatBlock[] {
  const blocks: FlatBlock[] = [];
  let pendingLabel: string | null = null;
  let glossBuffer: string[] = [];

  const flushGlosses = () => {
    if (glossBuffer.length > 0) {
      blocks.push({ kind: 'glosses', items: glossBuffer });
      glossBuffer = [];
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = cleanLine(lines[i]);
    if (!line || line === '·' || line === ',' || line === ';') continue;

    // Baris tag POS yang tergabung tanpa spasi dari parser lama: buang.
    if (segmentKnownTags(line)) continue;

    const labelPart = splitFlatLabel(line);
    if (labelPart) {
      flushGlosses();
      if (labelPart.rest) {
        blocks.push({
          kind: labelPart.label === 'Konsep' ? 'info' : 'note',
          label: labelPart.label,
          text: labelPart.rest,
        });
      } else {
        pendingLabel = labelPart.label;
      }
      continue;
    }

    if (pendingLabel) {
      flushGlosses();
      blocks.push({
        kind: pendingLabel === 'Konsep' ? 'info' : 'note',
        label: pendingLabel,
        text: line,
      });
      pendingLabel = null;
      continue;
    }

    const nextLine = i + 1 < lines.length ? cleanLine(lines[i + 1]) : '';
    if (
      hasJapanese(line) &&
      /[。！？]$/.test(line) &&
      line.length >= 8 &&
      nextLine &&
      !hasJapanese(nextLine) &&
      !splitFlatLabel(nextLine) &&
      !segmentKnownTags(nextLine)
    ) {
      flushGlosses();
      blocks.push({
        kind: 'example',
        ja: line,
        translation: nextLine.replace(/\s*\[\d+\]\s*$/, ''),
      });
      i += 1;
      continue;
    }

    glossBuffer.push(line);
  }
  flushGlosses();
  return blocks;
}

const BADGE_SYNONYM_MAP: Record<string, string> = {
  'adj-i': 'adjektiva-i',
  'adjektiva-i': 'adjektiva-i',
  'adj-na': 'adjektiva-na',
  'adjektiva-na': 'adjektiva-na',
  'adj-no': 'adjektiva-no',
  'adjektiva-no': 'adjektiva-no',
  'adj-t': 'adjektiva-taru',
  v1: 'verba',
  v5: 'verba',
  vk: 'verba',
  vs: 'verba',
  verba: 'verba',
  n: 'nomina',
  nomina: 'nomina',
  adv: 'adverbia',
  adverbia: 'adverbia',
  prt: 'partikel',
  partikel: 'partikel',
  conj: 'konjungsi',
  konjungsi: 'konjungsi',
  int: 'interjeksi',
  interjeksi: 'interjeksi',
};

function badgeCanonicalKey(raw: string): string {
  const norm = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  return BADGE_SYNONYM_MAP[norm] ?? norm;
}

function dedupeEntryBadges(
  entry: DictLookupEntry,
  hideGrammarTags: boolean
): Array<{ label: string; kind: 'tag' | 'rule' | 'freq' }> {
  const seen = new Set<string>();
  const out: Array<{ label: string; kind: 'tag' | 'rule' | 'freq' }> = [];
  const push = (raw: string, kind: 'tag' | 'rule' | 'freq') => {
    const label = raw.trim();
    if (!label) return;
    const key = badgeCanonicalKey(label);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ label, kind });
  };

  for (const tag of entry.tags) push(tag, 'tag');
  if (!hideGrammarTags) {
    for (const rule of entry.rules) push(rule, 'rule');
  }
  for (const freq of entry.freqs) push(freq, 'freq');
  return out;
}

function Pill({
  children,
  variant = 'neutral',
  title,
}: {
  children: React.ReactNode;
  variant?:
    | 'neutral'
    | 'dict'
    | 'priority'
    | 'freq'
    | 'pos'
    | 'pitch'
    | 'deinflect'
    | 'xref';
  title?: string;
}) {
  return (
    <span
      className={`philia-dict-pill is-${variant}`}
      title={title}
    >
      {children}
    </span>
  );
}

function PitchBlock({
  reading,
  pitchNum,
  diagram,
  showText,
  showNumber,
}: {
  reading: string;
  pitchNum: number;
  diagram: ReturnType<typeof buildMoraPitchDiagram>;
  showText: boolean;
  showNumber: boolean;
}) {
  if (diagram.length === 0) return null;
  return (
    <div className="philia-dict-pitch">
      <div className="philia-dict-pitch-head">
        <span className="philia-dict-section-label">Pitch Accent</span>
        {(showText || showNumber) && (
          <span className="philia-dict-pitch-value">
            {showText && reading}
            {showText && showNumber && ' '}
            {showNumber && (
              <span className="philia-dict-pitch-num">[{pitchNum}]</span>
            )}
          </span>
        )}
      </div>
      <div className="philia-dict-pitch-track">
        {diagram.map((step, idx) => (
          <div
            key={`${step.mora}-${idx}`}
            className={`philia-dict-mora ${step.high ? 'is-high' : 'is-low'} ${
              step.dropAfter ? 'is-drop' : ''
            }`}
          >
            <span className="philia-dict-mora-bar" />
            <span className="philia-dict-mora-text">{step.mora}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function NoteBlock({
  label,
  text,
  variant = 'note',
}: {
  label?: string;
  text: string;
  variant?: 'note' | 'info';
}) {
  return (
    <div className={`philia-dict-note is-${variant}`}>
      {label && <span className="philia-dict-section-label">{label}</span>}
      <p>{text}</p>
    </div>
  );
}

function ExampleBlock({ ja, id }: { ja: string; id?: string }) {
  return (
    <div className="philia-dict-example">
      <div className="philia-dict-example-ja">{ja}</div>
      {id && <div className="philia-dict-example-id">{id}</div>}
    </div>
  );
}

function GlossList({
  glosses,
  compact,
}: {
  glosses: string[];
  compact: boolean;
}) {
  if (glosses.length === 0) return null;
  if (compact) {
    return (
      <p className="philia-dict-glosses is-compact">
        {glosses.join(' | ')}
      </p>
    );
  }
  return (
    <ul className="philia-dict-glosses">
      {glosses.map((gloss, idx) => (
        <li key={idx}>{gloss}</li>
      ))}
    </ul>
  );
}

function StructuredEntryBody({
  display,
  hideGrammarTags,
  compactGlosses,
}: {
  display: DictDisplayData;
  hideGrammarTags: boolean;
  compactGlosses: boolean;
}) {
  return (
    <div className="philia-dict-body">
      {display.info.map((info, idx) => (
        <NoteBlock
          key={`info-${idx}`}
          label={info.label}
          text={info.text}
          variant="info"
        />
      ))}

      {display.senses.map((sense, idx) => (
        <div key={`sense-${idx}`} className="philia-dict-sense">
          {!hideGrammarTags && sense.tags.length > 0 && (
            <div className="philia-dict-chip-row">
              {sense.tags.map((tag) => (
                <Pill key={tag} variant="pos">
                  {tag}
                </Pill>
              ))}
            </div>
          )}
          <GlossList glosses={sense.glosses} compact={compactGlosses} />
          {sense.notes.map((note, nIdx) => (
            <NoteBlock
              key={`note-${idx}-${nIdx}`}
              label={note.label}
              text={note.text}
            />
          ))}
          {sense.examples.map((example, eIdx) => (
            <ExampleBlock
              key={`ex-${idx}-${eIdx}`}
              ja={example.ja}
              id={example.id}
            />
          ))}
          {sense.xrefs.length > 0 && (
            <div className="philia-dict-xrefs">
              {sense.xrefs.map((xref, xIdx) => (
                <span key={`xref-${idx}-${xIdx}`} className="philia-dict-xref">
                  {xref}
                </span>
              ))}
            </div>
          )}
        </div>
      ))}

      {display.notes.map((note, idx) => (
        <NoteBlock
          key={`top-note-${idx}`}
          label={note.label}
          text={note.text}
        />
      ))}
      {display.examples.map((example, idx) => (
        <ExampleBlock
          key={`top-ex-${idx}`}
          ja={example.ja}
          id={example.id}
        />
      ))}
      {display.xrefs.length > 0 && (
        <div className="philia-dict-xrefs">
          {display.xrefs.map((xref, idx) => (
            <span key={`top-xref-${idx}`} className="philia-dict-xref">
              {xref}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function FlatEntryBody({
  lines,
  compactGlosses,
}: {
  lines: string[];
  compactGlosses: boolean;
}) {
  const blocks = buildFlatBlocks(lines);
  if (blocks.length === 0) {
    return (
      <div className="philia-dict-body">
        <GlossList glosses={lines} compact={compactGlosses} />
      </div>
    );
  }
  return (
    <div className="philia-dict-body">
      {blocks.map((block, idx) => {
        if (block.kind === 'info') {
          return (
            <NoteBlock
              key={`flat-info-${idx}`}
              label={block.label}
              text={block.text}
              variant="info"
            />
          );
        }
        if (block.kind === 'note') {
          return (
            <NoteBlock
              key={`flat-note-${idx}`}
              label={block.label}
              text={block.text}
            />
          );
        }
        if (block.kind === 'glosses') {
          return (
            <GlossList
              key={`flat-gloss-${idx}`}
              glosses={block.items}
              compact={compactGlosses}
            />
          );
        }
        return (
          <ExampleBlock
            key={`flat-ex-${idx}`}
            ja={block.ja}
            id={block.translation}
          />
        );
      })}
    </div>
  );
}

export const ReaderDictPopup: React.FC<ReaderDictPopupProps> = ({
  lookup,
  isDark,
  popupPrefs = DEFAULT_DICT_POPUP_PREFS,
  autoAudio = false,
  isHoverOpened = false,
  isPreview = false,
  writingMode = 'horizontal',
  onUpdatePopupPrefs,
  onSetStatus,
  onSpeakWord,
  onAskAi,
  onOpenDictSettings,
  onClose,
  ankiConfig,
  onOpenAnkiSettings,
  viewportBounds,
  portalTarget,
  containerAnchored = false,
  isRotated90 = false,
  avoidRect = null,
  safeInsets,
}) => {
  const instanceId = useId();
  const [isActiveSingleton, setIsActiveSingleton] = useState(true);
  const [audioLoading, setAudioLoading] = useState(false);
  const [ankiStatusMap, setAnkiStatusMap] = useState<
    Record<
      string,
      {
        state: 'checking' | 'ready' | 'duplicate' | 'adding' | 'added' | 'error' | 'offline';
        error?: string;
      }
    >
  >({});
  const [dragPos, setDragPos] = useState<{ left: number; top: number } | null>(
    null
  );
  const [resizeDims, setResizeDims] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const autoAudioTimerRef = useRef<number | null>(null);
  const activeGestureCleanupRef = useRef<(() => void) | null>(null);
  const lockedPlacementRef = useRef<{
    key: string;
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);
  const onSpeakWordRef = useRef(onSpeakWord);
  const onCloseRef = useRef(onClose);
  const handleMineToAnkiRef = useRef<() => void>(() => {});
  const ankiAddingRef = useRef(false);
  useEffect(() => {
    onSpeakWordRef.current = onSpeakWord;
  }, [onSpeakWord]);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [webDarkMode, setWebDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const docTheme = document.documentElement.getAttribute('data-theme');
    if (docTheme === 'light') return false;
    if (docTheme === 'dark') return true;
    return loadAppearanceSettings().darkMode;
  });

  useEffect(() => {
    return subscribeAppearanceChanges((settings) => {
      setWebDarkMode(settings.darkMode);
    });
  }, []);

  const resolvedIsDark = typeof isDark === 'boolean' ? isDark : webDarkMode;
  const tone: 'light' | 'dark' =
    popupPrefs.theme === 'light'
      ? 'light'
      : popupPrefs.theme === 'dark'
        ? 'dark'
        : resolvedIsDark
          ? 'dark'
          : 'light';
  const compactGlosses = popupPrefs.glossaryLayout === 'compact';

  // Claim singleton ownership on mount and clean up safely (StrictMode-safe).
  useLayoutEffect(() => {
    const syncListener = () => {
      setIsActiveSingleton(activePopupId === instanceId || activePopupId === null);
    };
    popupListeners.add(syncListener);
    popupCloseCallbacks.set(instanceId, () => onCloseRef.current());

    const prevId = activePopupId;
    activePopupId = instanceId;
    if (prevId && prevId !== instanceId) {
      const prevClose = popupCloseCallbacks.get(prevId);
      if (prevClose) {
        try {
          prevClose();
        } catch {
          // ignore stale close callback errors
        }
      }
    }
    notifyPopupListeners();

    return () => {
      popupListeners.delete(syncListener);
      popupCloseCallbacks.delete(instanceId);
      if (activePopupId === instanceId) {
        activePopupId = null;
        notifyPopupListeners();
      }
    };
  }, [instanceId]);

  const persistPopupPatch = (patch: Partial<DictPopupPrefs>) => {
    if (onUpdatePopupPrefs) {
      onUpdatePopupPrefs(patch);
      return;
    }
    const current = loadDictPrefs();
    saveDictPrefs({
      ...current,
      popup: { ...current.popup, ...patch },
    });
  };

  useEffect(() => {
    if (!isActiveSingleton) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (
        !isPreview &&
        e.shiftKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'a'
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        e.stopPropagation();
        handleMineToAnkiRef.current();
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      if (isPreview) return;
      const el = popupRef.current;
      if (!el) return;
      const target = e.target as Node | null;
      if (target && !el.contains(target)) {
        // Ignore clicks on another word button or inside settings popovers so live edits stay open
        if (
          target instanceof Element &&
          (target.closest('[data-dict-word-trigger="true"]') ||
            target.closest('[data-reader-settings-panel="true"]') ||
            target.closest('[data-fs-settings-popover="true"]') ||
            target.closest('[data-subtitle-typo-popover="true"]'))
        ) {
          return;
        }
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [isActiveSingleton, isPreview]);

  useEffect(() => {
    return () => {
      if (activeGestureCleanupRef.current) {
        activeGestureCleanupRef.current();
        activeGestureCleanupRef.current = null;
      }
      if (autoAudioTimerRef.current !== null) {
        window.clearTimeout(autoAudioTimerRef.current);
        autoAudioTimerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const topEntry = lookup.result.entries[0];
  const primaryWord =
    topEntry?.expression || lookup.result.queryText;
  const primaryReading = topEntry?.reading || primaryWord;
  const effectiveLookupKey =
    lookup.lookupKey ||
    `${primaryWord}:${Math.round(lookup.anchorRect.left)}:${Math.round(lookup.anchorRect.top)}`;

  useEffect(() => {
    setDragPos(null);
  }, [popupPrefs.positionMode, effectiveLookupKey]);

  const ankiEntry = ankiStatusMap[effectiveLookupKey];
  const ankiState = ankiEntry?.state ?? 'ready';
  const ankiError = ankiEntry?.error ?? '';

  // Non-blocking duplicate check against AnkiConnect (only when enabled & configured).
  useEffect(() => {
    if (
      isPreview ||
      !isActiveSingleton ||
      !topEntry ||
      !ankiConfig?.enabled ||
      !ankiConfig.deckName ||
      !ankiConfig.modelName
    ) {
      return;
    }
    const controller = new AbortController();
    const delayMs = isHoverOpened ? 220 : 20;
    const timer = window.setTimeout(() => {
      void checkCanAddAnkiNote(
        ankiConfig,
        {
          entry: topEntry,
          matchedText: lookup.result.matchedText,
          sentence: lookup.contextSentence,
          sentenceTranslation: lookup.sentenceTranslation,
          sourceTitle: lookup.sourceTitle,
          pictureSrc: lookup.pictureSrc,
        },
        controller.signal
      ).then((status) => {
        if (controller.signal.aborted) return;
        setAnkiStatusMap((prev) => {
          const existing = prev[effectiveLookupKey];
          if (existing?.state === 'added' || existing?.state === 'adding') {
            return prev;
          }
          const nextState =
            status === 'duplicate' && !ankiConfig.allowDuplicate
              ? 'duplicate'
              : status === 'offline'
                ? 'offline'
                : 'ready';
          return {
            ...prev,
            [effectiveLookupKey]: { state: nextState },
          };
        });
      });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    isPreview,
    isActiveSingleton,
    isHoverOpened,
    topEntry,
    ankiConfig,
    effectiveLookupKey,
    lookup.result.matchedText,
    lookup.contextSentence,
    lookup.sentenceTranslation,
    lookup.sourceTitle,
    lookup.pictureSrc,
  ]);

  const handleMineToAnki = useCallback(async () => {
    if (!topEntry || isPreview) return;
    if (
      !ankiConfig ||
      !ankiConfig.enabled ||
      !ankiConfig.deckName ||
      !ankiConfig.modelName
    ) {
      toast('Aktifkan & atur Deck/Note Type di Pengaturan → Anki.', {
        icon: '⚙️',
      });
      onOpenAnkiSettings?.();
      return;
    }
    if (ankiAddingRef.current || ankiState === 'adding') return;
    const forceAllowDuplicate = ankiState === 'duplicate';

    ankiAddingRef.current = true;
    const controller = new AbortController();
    let settled = false;
    setAnkiStatusMap((prev) => ({
      ...prev,
      [effectiveLookupKey]: { state: 'adding' },
    }));

    const timeoutGuard = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      controller.abort();
      ankiAddingRef.current = false;
      const msg = 'Koneksi ke AnkiConnect timeout (15 detik). Pastikan Anki Desktop terbuka.';
      setAnkiStatusMap((prev) => ({
        ...prev,
        [effectiveLookupKey]: { state: 'error', error: msg },
      }));
      toast.error(msg, { duration: 4000 });
    }, 15000);

    try {
      const result = await mineEntryToAnki(
        ankiConfig,
        {
          entry: topEntry,
          matchedText: lookup.result.matchedText,
          sentence: lookup.contextSentence,
          sentenceTranslation: lookup.sentenceTranslation,
          sourceTitle: lookup.sourceTitle,
          pictureSrc: lookup.pictureSrc,
          audioSrc: lookup.audioSrc,
        },
        { forceAllowDuplicate, signal: controller.signal }
      );
      if (settled) return;
      settled = true;
      setAnkiStatusMap((prev) => ({
        ...prev,
        [effectiveLookupKey]: { state: 'added' },
      }));
      const hasAudio = Boolean(result.audioFilename || result.sentenceAudioFilename);
      toast.success(
        hasAudio
          ? 'Kartu disimpan · audio terpasang'
          : ankiConfig.includeAudio
            ? 'Kartu disimpan · tanpa audio'
            : 'Kartu disimpan',
        {
          duration: 2600,
        }
      );
      if (result.warnings.length > 0 && !hasAudio) {
        toast(result.warnings[0], { duration: 3200 });
      }
    } catch (err) {
      if (settled) return;
      settled = true;
      const msg =
        err instanceof Error ? err.message : 'Gagal menambahkan kartu ke Anki.';
      setAnkiStatusMap((prev) => ({
        ...prev,
        [effectiveLookupKey]: { state: 'error', error: msg },
      }));
      toast.error(msg, { duration: 4000 });
    } finally {
      window.clearTimeout(timeoutGuard);
      ankiAddingRef.current = false;
      setAnkiStatusMap((prev) => {
        if (prev[effectiveLookupKey]?.state !== 'adding') return prev;
        return {
          ...prev,
          [effectiveLookupKey]: { state: 'ready' },
        };
      });
    }
  }, [
    topEntry,
    isPreview,
    ankiConfig,
    ankiState,
    effectiveLookupKey,
    lookup.result.matchedText,
    lookup.contextSentence,
    lookup.sentenceTranslation,
    lookup.sourceTitle,
    lookup.pictureSrc,
    lookup.audioSrc,
    primaryWord,
    onOpenAnkiSettings,
  ]);

  useEffect(() => {
    handleMineToAnkiRef.current = () => {
      void handleMineToAnki();
    };
  }, [handleMineToAnki]);
  const isPrimaryJapanese = hasJapanese(primaryWord);
  const externalLookupUrl = isPrimaryJapanese
    ? `https://jisho.org/search/${encodeURIComponent(primaryWord)}`
    : `https://en.wiktionary.org/wiki/${encodeURIComponent(primaryWord.toLowerCase())}`;
  const externalLookupLabel = isPrimaryJapanese ? 'Jisho' : 'Wiktionary';

  // Auto-audio on lookup (debounced to prevent hover spam, cancels prior audio, silent on autoplay block)
  useEffect(() => {
    if (autoAudioTimerRef.current !== null) {
      window.clearTimeout(autoAudioTimerRef.current);
      autoAudioTimerRef.current = null;
    }
    if (!autoAudio || isPreview) return;
    const wordText = (
      topEntry?.expression ||
      lookup.result.matchedText ||
      lookup.result.queryText ||
      ''
    ).trim();
    if (!wordText) return;

    let cancelled = false;
    const delayMs = isHoverOpened ? 220 : 60;

    autoAudioTimerRef.current = window.setTimeout(() => {
      autoAudioTimerRef.current = null;
      if (cancelled) return;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }

      if (!hasJapanese(wordText)) {
        try {
          onSpeakWordRef.current(wordText);
        } catch {
          // ignore autoplay/TTS block
        }
        return;
      }

      void (async () => {
        try {
          const url = await resolvePhiliaWordAudioUrl(wordText, primaryReading);
          if (cancelled) return;
          if (url) {
            const audio = new Audio(url);
            audioRef.current = audio;
            audio.onended = () => {
              if (audioRef.current === audio) audioRef.current = null;
            };
            await audio.play();
            return;
          }
        } catch {
          // Autoplay blocked or network error: fail quietly without breaking manual speaker button
          if (cancelled) return;
          return;
        }
        if (!cancelled) {
          try {
            onSpeakWordRef.current(wordText);
          } catch {
            // ignore
          }
        }
      })();
    }, delayMs);

    return () => {
      cancelled = true;
      if (autoAudioTimerRef.current !== null) {
        window.clearTimeout(autoAudioTimerRef.current);
        autoAudioTimerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [
    autoAudio,
    isPreview,
    isHoverOpened,
    topEntry?.expression,
    primaryReading,
    lookup.result.matchedText,
    lookup.result.queryText,
    effectiveLookupKey,
  ]);

  const handleSpeak = async () => {
    const wordText = topEntry?.expression || lookup.result.matchedText || lookup.result.queryText;
    const readingText = topEntry?.reading || wordText;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (!hasJapanese(wordText)) {
      onSpeakWord(wordText);
      return;
    }
    setAudioLoading(true);
    try {
      const url = await resolvePhiliaWordAudioUrl(wordText, readingText);
      if (url) {
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          if (audioRef.current === audio) audioRef.current = null;
        };
        await audio.play();
        setAudioLoading(false);
        return;
      }
    } catch {
      // fallback to TTS
    }
    setAudioLoading(false);
    onSpeakWord(wordText);
  };

  const vw =
    viewportBounds?.width ??
    (typeof window !== 'undefined' ? window.innerWidth : 1024);
  const vh =
    viewportBounds?.height ??
    (typeof window !== 'undefined' ? window.innerHeight : 768);
  const isMobile = vw < 768;
  const {
    scaleFactor,
    paddingScale,
    width: popWidth,
    maxHeight: popMaxHeight,
  } = resolveDictPopupDimensions(popupPrefs, vw, vh, resizeDims);

  const safeMetrics = containerAnchored
    ? { cssSafeTop: 0, cssSafeBottom: 0, bottomNavH: 0 }
    : readViewportSafeMetrics();
  const safeX = 12;
  const defaultSafeTop = isMobile
    ? Math.max(safeMetrics.cssSafeTop, 56) + 8
    : 12;
  const defaultSafeBottom = isMobile
    ? Math.max(safeMetrics.bottomNavH + safeMetrics.cssSafeBottom, 68) + 8
    : 12;
  const safeTop = safeInsets?.top ?? (containerAnchored ? 10 : defaultSafeTop);
  const safeRight = safeInsets?.right ?? (containerAnchored ? 10 : safeX);
  const safeBottom =
    safeInsets?.bottom ?? (containerAnchored ? 10 : defaultSafeBottom);
  const safeLeft = safeInsets?.left ?? (containerAnchored ? 10 : safeX);

  const minClampW = isMobile ? 220 : 240;
  let computedTop = safeTop;
  let computedLeft = safeLeft;
  let finalWidth = Math.max(
    minClampW,
    Math.min(popWidth, vw - safeLeft - safeRight)
  );
  let finalMaxHeight = popMaxHeight;

  const placementKey = `${effectiveLookupKey}|${popupPrefs.positionMode}|${popupPrefs.widthPx}|${popupPrefs.heightPx}|${popupPrefs.scalePercent}|${popupPrefs.customLeftPct}|${popupPrefs.customTopPct}|${writingMode}|${isPreview ? 1 : 0}|${containerAnchored ? 1 : 0}|${vw}x${vh}|${Math.round(safeTop)},${Math.round(safeRight)},${Math.round(safeBottom)},${Math.round(safeLeft)}`;

  if (dragPos) {
    computedLeft = dragPos.left;
    computedTop = dragPos.top;
  } else if (popupPrefs.positionMode === 'top-left') {
    computedLeft = safeLeft;
    computedTop = safeTop;
  } else if (popupPrefs.positionMode === 'top-right') {
    computedLeft = vw - finalWidth - safeRight;
    computedTop = safeTop;
  } else if (popupPrefs.positionMode === 'bottom-left') {
    computedLeft = safeLeft;
    computedTop = Math.max(safeTop, vh - popMaxHeight - safeBottom);
  } else if (popupPrefs.positionMode === 'bottom-right') {
    computedLeft = vw - finalWidth - safeRight;
    computedTop = Math.max(safeTop, vh - popMaxHeight - safeBottom);
  } else if (popupPrefs.positionMode === 'custom') {
    const availX = Math.max(0, vw - finalWidth - safeLeft - safeRight);
    const availY = Math.max(0, vh - popMaxHeight - safeTop - safeBottom);
    const pctX = Math.max(0, Math.min(100, popupPrefs.customLeftPct));
    const pctY = Math.max(0, Math.min(100, popupPrefs.customTopPct));
    computedLeft = Math.round(safeLeft + (pctX / 100) * availX);
    computedTop = Math.round(safeTop + (pctY / 100) * availY);
  } else if (isPreview) {
    computedLeft = isMobile
      ? Math.round((vw - finalWidth) / 2)
      : Math.max(safeLeft, vw - 416 - finalWidth);
    computedTop = isMobile ? safeTop : Math.max(safeTop, 76);
  } else if (
    !resizeDims &&
    lockedPlacementRef.current &&
    lockedPlacementRef.current.key === placementKey
  ) {
    // Keep Auto Track placement locked for the same word so minor hover/layout shifts never jump or flip.
    computedTop = lockedPlacementRef.current.top;
    computedLeft = lockedPlacementRef.current.left;
    finalWidth = lockedPlacementRef.current.width;
    finalMaxHeight = lockedPlacementRef.current.maxHeight;
  } else if (containerAnchored && avoidRect) {
    // Fullscreen mode: avoid covering the active subtitle overlay inside playerStageRef.
    const GAP = 10;
    const spaceAbove = avoidRect.top - safeTop - GAP;
    const spaceBelow = vh - safeBottom - avoidRect.bottom - GAP;
    const anchorMidX = lookup.anchorRect.left + lookup.anchorRect.width / 2;

    if (spaceAbove >= spaceBelow || avoidRect.top >= vh * 0.42) {
      if (spaceAbove >= 110) {
        computedTop = safeTop;
        finalMaxHeight = Math.max(
          110,
          Math.min(popMaxHeight, Math.floor(spaceAbove))
        );
        computedLeft = Math.max(
          safeLeft,
          Math.min(vw - finalWidth - safeRight, Math.round(anchorMidX - finalWidth / 2))
        );
      } else if (spaceBelow >= 130) {
        computedTop = avoidRect.bottom + GAP;
        finalMaxHeight = Math.min(popMaxHeight, Math.floor(spaceBelow));
        computedLeft = Math.max(
          safeLeft,
          Math.min(vw - finalWidth - safeRight, Math.round(anchorMidX - finalWidth / 2))
        );
      } else {
        computedTop = safeTop;
        finalMaxHeight = Math.max(
          100,
          Math.min(popMaxHeight, Math.floor(Math.max(spaceAbove, vh * 0.45)))
        );
        computedLeft =
          anchorMidX > vw / 2 ? safeLeft : vw - finalWidth - safeRight;
      }
    } else {
      computedTop = avoidRect.bottom + GAP;
      finalMaxHeight = Math.max(
        110,
        Math.min(popMaxHeight, Math.floor(spaceBelow))
      );
      computedLeft = Math.max(
        safeLeft,
        Math.min(vw - finalWidth - safeRight, Math.round(anchorMidX - finalWidth / 2))
      );
    }

    if (!resizeDims) {
      lockedPlacementRef.current = {
        key: placementKey,
        top: computedTop,
        left: computedLeft,
        width: finalWidth,
        maxHeight: finalMaxHeight,
      };
    }
  } else {
    // Non-fullscreen Auto Track: Smart Flip & Clamp relative to clicked word with hard safe bounds
    const OFFSET = 10;
    let safeRightLimit = vw - safeRight;
    if (!isMobile && typeof document !== 'undefined') {
      const settingsPanel = document.querySelector<HTMLElement>(
        '[data-reader-settings-panel="true"]'
      );
      if (settingsPanel) {
        const sr = settingsPanel.getBoundingClientRect();
        if (sr.width > 0 && sr.left > finalWidth + 32) {
          safeRightLimit = Math.min(safeRightLimit, sr.left - 12);
        }
      }
    }

    if (writingMode === 'vertical') {
      const anchorRight = lookup.anchorRect.left + lookup.anchorRect.width;
      const spaceLeft = lookup.anchorRect.left - OFFSET - safeLeft;
      const spaceRight = safeRightLimit - anchorRight - OFFSET;
      if (spaceLeft >= finalWidth || spaceLeft >= spaceRight) {
        if (spaceLeft < finalWidth) {
          finalWidth = Math.max(240, Math.floor(spaceLeft));
        }
        computedLeft = Math.max(safeLeft, lookup.anchorRect.left - finalWidth - OFFSET);
      } else {
        if (spaceRight < finalWidth) {
          finalWidth = Math.max(240, Math.floor(spaceRight));
        }
        computedLeft = Math.min(
          Math.max(safeLeft, safeRightLimit - finalWidth),
          anchorRight + OFFSET
        );
      }
      const centerY = (lookup.anchorRect.top + lookup.anchorRect.bottom) / 2;
      computedTop = Math.max(
        safeTop,
        Math.min(vh - popMaxHeight - safeBottom, Math.round(centerY - popMaxHeight / 2))
      );
    } else {
      const spaceBelow = vh - safeBottom - lookup.anchorRect.bottom - OFFSET;
      const spaceAbove = lookup.anchorRect.top - safeTop - OFFSET;

      if (spaceBelow >= 200 || spaceBelow >= spaceAbove) {
        finalMaxHeight = Math.max(
          120,
          Math.min(popMaxHeight, Math.floor(spaceBelow))
        );
        computedTop = lookup.anchorRect.bottom + OFFSET;
      } else {
        const availH = Math.max(
          120,
          Math.min(popMaxHeight, Math.floor(spaceAbove))
        );
        finalMaxHeight = availH;
        computedTop = Math.max(safeTop, lookup.anchorRect.top - availH - OFFSET);
      }

      if (isMobile && finalWidth >= vw - safeLeft - safeRight - 36) {
        computedLeft = Math.round((vw - finalWidth) / 2);
      } else {
        const maxSafeLeft = Math.max(safeLeft, safeRightLimit - finalWidth);
        computedLeft = Math.max(
          safeLeft,
          Math.min(
            maxSafeLeft,
            Math.round(
              lookup.anchorRect.left + lookup.anchorRect.width / 2 - finalWidth / 2
            )
          )
        );
      }
    }

    if (!resizeDims) {
      lockedPlacementRef.current = {
        key: placementKey,
        top: computedTop,
        left: computedLeft,
        width: finalWidth,
        maxHeight: finalMaxHeight,
      };
    }
  }

  // Universal final viewport safety clamp so header & footer NEVER clip past status bar / bottom nav
  finalWidth = Math.max(minClampW, Math.min(finalWidth, vw - safeLeft - safeRight));
  const maxTotalH = Math.max(120, vh - safeTop - safeBottom);
  finalMaxHeight = Math.max(120, Math.min(finalMaxHeight, maxTotalH));
  computedTop = Math.max(
    safeTop,
    Math.min(computedTop, vh - safeBottom - finalMaxHeight)
  );
  if (
    isMobile &&
    !containerAnchored &&
    !dragPos &&
    popupPrefs.positionMode === 'auto' &&
    finalWidth >= vw - safeLeft - safeRight - 36
  ) {
    computedLeft = Math.max(safeLeft, Math.round((vw - finalWidth) / 2));
  } else {
    computedLeft = Math.max(
      safeLeft,
      Math.min(vw - safeRight - finalWidth, computedLeft)
    );
  }
  const availHeightToBottom = Math.max(100, vh - computedTop - safeBottom);
  finalMaxHeight = Math.min(finalMaxHeight, availHeightToBottom);
  if (
    containerAnchored &&
    avoidRect &&
    popupPrefs.positionMode === 'auto' &&
    !dragPos &&
    computedTop < avoidRect.top
  ) {
    finalMaxHeight = Math.min(
      finalMaxHeight,
      Math.max(100, Math.floor(avoidRect.top - computedTop - 10))
    );
  }
  finalMaxHeight = Math.max(
    Math.min(140, availHeightToBottom),
    finalMaxHeight
  );

  const top = computedTop;
  const left = computedLeft;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if ((e.target as Element | null)?.closest('button, a, input, select')) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startLeft = left;
    const startTop = top;
    let moved = false;
    let latestLeft = startLeft;
    let latestTop = startTop;

    const onMove = (ev: PointerEvent) => {
      const rawDx = ev.clientX - startX;
      const rawDy = ev.clientY - startY;
      const dx = isRotated90 ? rawDy : rawDx;
      const dy = isRotated90 ? -rawDx : rawDy;
      if (!moved && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
      moved = true;
      latestLeft = Math.max(
        safeLeft,
        Math.min(Math.max(safeLeft, vw - finalWidth - safeRight), startLeft + dx)
      );
      latestTop = Math.max(
        safeTop,
        Math.min(Math.max(safeTop, vh - 64 - safeBottom), startTop + dy)
      );
      setDragPos({ left: latestLeft, top: latestTop });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeGestureCleanupRef.current === cleanup) {
        activeGestureCleanupRef.current = null;
      }
    };

    const onUp = () => {
      cleanup();
      if (moved) {
        const popupH = popupRef.current?.offsetHeight || finalMaxHeight;
        const clampedH = Math.min(finalMaxHeight, popupH);
        const availX = Math.max(1, vw - finalWidth - safeLeft - safeRight);
        const availY = Math.max(1, vh - clampedH - safeTop - safeBottom);
        const distLeft = latestLeft - safeLeft;
        const distRight = vw - safeRight - (latestLeft + finalWidth);
        const distTop = latestTop - safeTop;
        const distBottom = vh - safeBottom - (latestTop + clampedH);

        const customLeftPct =
          distLeft <= 22
            ? 0
            : distRight <= 22
              ? 100
              : Math.max(0, Math.min(100, Math.round((distLeft / availX) * 100)));
        const customTopPct =
          distTop <= 22
            ? 0
            : distBottom <= 22
              ? 100
              : Math.max(0, Math.min(100, Math.round((distTop / availY) * 100)));

        setDragPos(null);
        persistPopupPatch({
          positionMode: 'custom',
          customLeftPct,
          customTopPct,
        });
      }
    };

    activeGestureCleanupRef.current?.();
    activeGestureCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = finalWidth;
    const startH = popupRef.current?.offsetHeight || finalMaxHeight;
    let latestW = Math.round(startW);
    let latestH = Math.round(startH);

    const onMove = (ev: PointerEvent) => {
      const rawDx = ev.clientX - startX;
      const rawDy = ev.clientY - startY;
      const dx = isRotated90 ? rawDy : rawDx;
      const dy = isRotated90 ? -rawDx : rawDy;
      latestW = Math.max(
        240,
        Math.min(Math.min(760, vw - safeLeft - safeRight), Math.round(startW + dx))
      );
      latestH = Math.max(
        140,
        Math.min(Math.min(800, vh - safeTop - safeBottom), Math.round(startH + dy))
      );
      setResizeDims({ width: latestW, height: latestH });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (activeGestureCleanupRef.current === cleanup) {
        activeGestureCleanupRef.current = null;
      }
    };

    const onUp = () => {
      cleanup();
      setResizeDims(null);
      persistPopupPatch({
        widthPx: Math.max(240, Math.min(760, Math.round(latestW / scaleFactor))),
        heightPx: Math.max(160, Math.min(800, Math.round(latestH / scaleFactor))),
      });
    };

    activeGestureCleanupRef.current?.();
    activeGestureCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  if (!isActiveSingleton) return null;
  const portalHost = portalTarget ?? getSingletonPopupHost();
  if (!portalHost) return null;

  const bgAlpha = Math.max(0.55, Math.min(1, popupPrefs.opacityPercent / 100));
  const isSolidBg = bgAlpha >= 0.999;
  const watermarkSrc = popupPrefs.watermarkUrl.trim();
  const hasWatermark = popupPrefs.watermarkEnabled && watermarkSrc !== '';
  const wmPct = Math.max(0, Math.min(100, popupPrefs.watermarkOpacityPercent));
  const watermarkOpacity =
    tone === 'light'
      ? Number(((wmPct / 100) * 0.34).toFixed(3))
      : Number(((wmPct / 100) * 0.42).toFixed(3));

  const resolvedFontCss = resolveDictPopupFontCss(popupPrefs.fontFamily);
  const romajiScale = Math.max(
    0.7,
    Math.min(1.5, (popupPrefs.romajiScalePercent ?? 100) / 100)
  );
  const showRomaji = Boolean(popupPrefs.showRomaji);

  return createPortal(
    <div
      ref={popupRef}
      data-testid="reader-dict-popup"
      data-reader-dict-popup="true"
      data-no-autotranslate="true"
      data-tone={tone}
      data-popup-theme={tone}
      data-solid-bg={isSolidBg ? 'true' : undefined}
      data-has-watermark={hasWatermark ? 'true' : undefined}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        top,
        left,
        width: finalWidth,
        maxHeight: finalMaxHeight,
        // Skala kotak mengatur padding/dimensi; ukuran teks murni dari textScalePercent & wordScalePercent.
        ['--pd-fs' as string]: popupPrefs.textScalePercent / 100,
        ['--pd-scale' as string]: paddingScale,
        ['--pd-word-scale' as string]: popupPrefs.wordScalePercent / 100,
        ['--pd-romaji-scale' as string]: romajiScale,
        ['--pd-font' as string]: resolvedFontCss,
        ['--pd-bg-alpha' as string]: bgAlpha,
        ...(tone === 'dark'
          ? {
              ['--pd-bg' as string]: 'var(--app-bg-base, #181a1f)',
              ['--pd-bg-rgb' as string]: 'var(--app-card-rgb, 24, 26, 31)',
              ['--pd-bg-elev-rgb' as string]: 'var(--app-inner-rgb, 33, 36, 42)',
            }
          : {}),
      }}
      className={`philia-dict-popup ${
        containerAnchored ? 'absolute z-[60]' : 'fixed z-[9999]'
      } flex flex-col overflow-hidden rounded-2xl`}
    >
      {(() => {
        const safeCss = sanitizeCustomCss(popupPrefs.customCss);
        return safeCss ? (
          <style data-reader-dict-custom-css="true">{safeCss}</style>
        ) : null;
      })()}
      {hasWatermark && (
        <img
          key={watermarkSrc}
          aria-hidden="true"
          alt=""
          referrerPolicy="no-referrer"
          draggable={false}
          data-reader-dict-watermark="true"
          src={watermarkSrc}
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
          className="philia-dict-watermark"
          style={{
            width: popupPrefs.watermarkSizePx,
            height: popupPrefs.watermarkSizePx,
            opacity: watermarkOpacity,
            filter: tone === 'light' ? 'saturate(0.85)' : undefined,
          }}
        />
      )}
      {/* Compact single-line draggable header */}
      <div
        onPointerDown={handleHeaderPointerDown}
        title="Geser header untuk memindahkan posisi kamus"
        className="philia-dict-head shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
      >
        <div className="philia-dict-head-main">
          <div className="philia-dict-head-title items-center">
            <GripHorizontal className="w-3.5 h-3.5 opacity-55 shrink-0" />
            <BookOpen className="philia-dict-head-icon !mt-0" />
            <span className="philia-dict-head-dict-title">
              {topEntry?.dictTitle || 'Kamus Lookup'}
            </span>
          </div>
          <div className="philia-dict-head-meta">
            <span>
              {lookup.result.entries.length > 0
                ? `${lookup.result.entries.length} entri · ${lookup.result.elapsedMs}ms`
                : 'Kamus Offline'}
            </span>
            {isPreview && (
              <span className="philia-dict-preview-badge">
                Preview Live
              </span>
            )}
          </div>
        </div>

        <div className="philia-dict-head-actions">
          {topEntry && (ankiConfig || onOpenAnkiSettings) && (
            <button
              type="button"
              disabled={ankiState === 'adding'}
              onClick={() => void handleMineToAnki()}
              title={
                ankiState === 'duplicate' && !ankiConfig?.allowDuplicate
                  ? `Kata sudah ada di deck ${ankiConfig?.deckName || 'tujuan'} — klik untuk tetap menambahkan`
                  : ankiState === 'added'
                    ? 'Berhasil ditambahkan ke Anki'
                    : ankiState === 'error'
                      ? ankiError || 'Gagal menambahkan ke Anki — klik untuk coba lagi'
                      : ankiState === 'offline'
                        ? 'Anki Desktop belum terhubung (klik untuk coba/cek pengaturan)'
                        : 'Tambang kata ini ke Anki (Shift+A)'
              }
              aria-label="Tambang kata ke Anki"
              className={`philia-dict-anki-btn ${
                ankiState === 'added'
                  ? 'is-added'
                  : ankiState === 'duplicate' && !ankiConfig?.allowDuplicate
                    ? 'is-duplicate'
                    : ankiState === 'error'
                      ? 'is-error'
                      : ankiState === 'offline'
                        ? 'is-offline'
                        : ''
              }`}
            >
              {ankiState === 'adding' ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : ankiState === 'added' ? (
                <Check className="w-3 h-3" />
              ) : ankiState === 'duplicate' && !ankiConfig?.allowDuplicate ? (
                <AlertCircle className="w-3 h-3" />
              ) : ankiState === 'error' ? (
                <AlertCircle className="w-3 h-3" />
              ) : (
                <Plus className="w-3 h-3" />
              )}
              <span>
                {ankiState === 'added'
                  ? 'Anki'
                  : ankiState === 'duplicate' && !ankiConfig?.allowDuplicate
                    ? 'Ada'
                    : ankiState === 'error'
                      ? 'Gagal'
                      : 'Anki'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onOpenDictSettings();
              onClose();
            }}
            title="Atur ukuran & posisi popup kamus"
            aria-label="Atur ukuran & posisi popup kamus"
            className="philia-dict-icon-btn"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={audioLoading}
            onClick={() => void handleSpeak()}
            title="Dengarkan pelafalan"
            className="philia-dict-icon-btn"
          >
            {audioLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Volume2 className="w-4 h-4" />
            )}
          </button>
          {onAskAi && (
            <button
              type="button"
              onClick={() => {
                onAskAi(lookup.result.queryText);
                onClose();
              }}
              title="Tanya AI kata ini"
              className="philia-dict-icon-btn is-ai"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup kamus"
            className="philia-dict-icon-btn is-close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {ankiState === 'error' && ankiError && (
        <div className="philia-dict-anki-err">
          <span className="truncate flex-1">{ankiError}</span>
          {onOpenAnkiSettings && (
            <button
              type="button"
              onClick={onOpenAnkiSettings}
              className="underline font-bold shrink-0 cursor-pointer"
            >
              Pengaturan Anki
            </button>
          )}
        </div>
      )}

      {/* Scrollable entries */}
      <div className="philia-dict-scroll flex-1 min-h-0 overflow-y-auto">
        {lookup.result.entries.length === 0 ? (
          <div className="philia-dict-empty">
            <p>
              Tidak ditemukan entri untuk 「<strong>{lookup.result.queryText}</strong>」 di kamus yang terpasang.
            </p>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenDictSettings}
                className="philia-dict-ghost-btn"
              >
                Kelola Kamus
              </button>
              <a
                href={externalLookupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="philia-dict-jisho"
              >
                <Search className="w-3 h-3" />
                <span>{externalLookupLabel}</span>
              </a>
            </div>
          </div>
        ) : (
          lookup.result.entries.map((entry, idx) => {
            const pitchNum = entry.pitches[0];
            const diagram =
              typeof pitchNum === 'number'
                ? buildMoraPitchDiagram(entry.reading || entry.expression, pitchNum)
                : [];
            const isPriorityTag = (t: string) =>
              t.includes('★') || /prioritas|priority|popular/i.test(t);
            return (
              <article
                key={`${entry.dictId}-${entry.expression}-${entry.reading}-${idx}`}
                className="philia-dict-entry"
              >
                <div className="philia-dict-entry-head">
                  <div className="min-w-0">
                    {entry.reading && entry.reading !== entry.expression && (
                      <div className="philia-dict-entry-reading">
                        {entry.reading}
                      </div>
                    )}
                    {showRomaji && (() => {
                      const romajiText = kanaToRomaji(entry.reading || entry.expression);
                      return romajiText && romajiText !== entry.expression ? (
                        <div className="philia-dict-romaji">{romajiText}</div>
                      ) : null;
                    })()}
                    <div className="philia-dict-entry-word">
                      {entry.expression}
                    </div>
                  </div>
                  <div className="philia-dict-entry-badges">
                    <Pill variant="dict" title={entry.dictTitle}>
                      {entry.dictTitle}
                    </Pill>
                    {entry.deinflectNote && (
                      <Pill variant="deinflect">← {entry.deinflectNote}</Pill>
                    )}
                  </div>
                </div>

                {(() => {
                  const badges = dedupeEntryBadges(entry, popupPrefs.hideGrammarTags);
                  if (badges.length === 0) return null;
                  return (
                    <div className="philia-dict-chip-row">
                      {badges.map((b, bIdx) => (
                        <Pill
                          key={`${b.kind}-${b.label}-${bIdx}`}
                          variant={
                            b.kind === 'rule'
                              ? 'pos'
                              : b.kind === 'freq'
                                ? 'freq'
                                : isPriorityTag(b.label)
                                  ? 'priority'
                                  : 'neutral'
                          }
                        >
                          {b.label}
                        </Pill>
                      ))}
                    </div>
                  );
                })()}

                {diagram.length > 0 && typeof pitchNum === 'number' && (
                  popupPrefs.showPitchGraph ? (
                    <PitchBlock
                      reading={entry.reading || entry.expression}
                      pitchNum={pitchNum}
                      diagram={diagram}
                      showText={popupPrefs.showPitchText}
                      showNumber={popupPrefs.showPitchNumber}
                    />
                  ) : (popupPrefs.showPitchText || popupPrefs.showPitchNumber) ? (
                    <div className="philia-dict-pitch-inline">
                      <span className="philia-dict-section-label">Pitch Accent</span>
                      <span>
                        {popupPrefs.showPitchText && (entry.reading || entry.expression)}
                        {popupPrefs.showPitchText && popupPrefs.showPitchNumber && ' '}
                        {popupPrefs.showPitchNumber && `[${pitchNum}]`}
                      </span>
                    </div>
                  ) : null
                )}

                {entry.display ? (
                  <StructuredEntryBody
                    display={entry.display}
                    hideGrammarTags={popupPrefs.hideGrammarTags}
                    compactGlosses={compactGlosses}
                  />
                ) : (
                  <FlatEntryBody
                    lines={entry.glossary}
                    compactGlosses={compactGlosses}
                  />
                )}
              </article>
            );
          })
        )}
      </div>

      {/* Footer actions */}
      {topEntry && (
        <div className="philia-dict-foot shrink-0">
          <div className="philia-dict-status-group">
            <span className="philia-dict-foot-label">
              Tandai
            </span>
            {STATUS_ACTIONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSetStatus(primaryWord, btn.id)}
                className={`philia-dict-status-btn ${
                  lookup.selectedStatus === btn.id
                    ? `is-active ${btn.activeClass}`
                    : ''
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
          <a
            href={externalLookupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="philia-dict-jisho"
          >
            <Search className="w-3 h-3" />
            <span>{externalLookupLabel}</span>
          </a>
        </div>
      )}

      {/* Bottom-right resize handle (drag to resize width & height) */}
      <div
        onPointerDown={handleResizePointerDown}
        title="Tarik sudut ini untuk ubah ukuran popup kamus"
        aria-label="Ubah ukuran popup kamus"
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize touch-none z-20 flex items-end justify-end p-0.5 opacity-45 hover:opacity-100 transition-opacity"
      >
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5 text-[var(--pd-accent)]" aria-hidden="true">
          <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </div>
    </div>,
    portalHost
  );
};
