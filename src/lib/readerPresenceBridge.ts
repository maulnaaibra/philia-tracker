import { bridgeFetch, hasPhiliaExtension } from './localBridge';

export const PHILIA_PRESENCE_BRIDGE_ID = 'philia-presence-bridge';
export const PHILIA_PRESENCE_EVENT = 'philia:presence-updated';

export const LOCAL_DISCORD_PORTS = [8766, 8767, 8768, 8769, 8770] as const;
export const LOCAL_DISCORD_BRIDGE_URL = 'http://127.0.0.1:8766';
export const LOCAL_DISCORD_TRACKER_LOGO_URL =
  'https://philiatracker.my.id/philia-tracker-logo.png';
export const LOCAL_DISCORD_READER_ICON_URL =
  'https://philiatracker.my.id/icons/rpc-reading.png';
export const LOCAL_DISCORD_LOGO_ASSET_KEY = LOCAL_DISCORD_READER_ICON_URL;

const DISCORD_PREFS_STORAGE_KEY = 'philia_discord_companion_prefs_v1';
const COMPANION_PROTOCOL_VERSION = 1;
const HEALTH_PROBE_TIMEOUT_MS = 700;
const HEALTH_CACHE_TTL_MS = 5000;
const LOCAL_DISCORD_HEARTBEAT_MS = 20000;
const MIN_HEARTBEAT_GAP_MS = 10000;
const PAUSE_DEBOUNCE_MS = 1500;

export type DiscordPresenceAppMode = 'reader' | 'tracker';
export type DiscordPresenceSource = 'reader' | 'watch' | 'audio' | 'anki' | 'tracker';
export type DiscordActivityType = 0 | 2 | 3 | 5;
export type DiscordActivityStyle = 'auto' | 'voice_icon';
export type DiscordRpcImageMode = 'cover' | 'logo' | 'alternate';

export interface PhiliaReaderPresencePayload {
  active: boolean;
  appMode?: DiscordPresenceAppMode;
  source?: DiscordPresenceSource;
  activityType?: DiscordActivityType;
  title?: string;
  chapter?: number;
  totalChapters?: number;
  progressPct?: number;
  state?: 'reading' | 'paused';
  statusText?: string;
  startTimestamp?: number;
  coverUrl?: string;
  largeText?: string;
  smallText?: string;
}

export interface DiscordPresencePrefs {
  enabled: boolean;
  privacyMode: boolean;
  activityStyle: DiscordActivityStyle;
  imageMode: DiscordRpcImageMode;
  updatedAtMs: number;
}

export type DiscordCompanionStatus =
  | 'disabled'
  | 'checking'
  | 'ready'
  | 'discord_not_running'
  | 'not_detected'
  | 'blocked'
  | 'error';

export interface DiscordRpcActiveSource {
  source: string;
  slot: string;
  label: string;
  title: string | null;
  pid: number | null;
  clientId: string | null;
  active: boolean;
  paused?: boolean;
  updatedAt?: number | null;
}

export interface DiscordPresenceRuntimeState {
  prefs: DiscordPresencePrefs;
  status: DiscordCompanionStatus;
  port: number | null;
  kind: string | null;
  version: string | null;
  pid: number | null;
  activeClientId: string | null;
  exclusiveLock: string | null;
  activeSources: DiscordRpcActiveSource[];
  paired: boolean | null;
  lastSyncedAt: string | null;
  lastSyncSummary: string | null;
  viaExtension: boolean;
  lastError: string | null;
  checkedAt: number | null;
  isSharing: boolean;
  activeSource: DiscordPresenceSource | null;
  activeLabel: string | null;
  activeTitle: string | null;
  voicePriority: boolean;
  imageMode: DiscordRpcImageMode;
}

interface CompanionHealthResponse {
  ok?: boolean;
  app?: string;
  protocol?: number;
  version?: string;
  pendingRestartVersion?: string | null;
  kind?: string;
  pid?: number;
  bridge?: string;
  port?: number;
  voicePriority?: boolean;
  rpc_voice_priority?: boolean;
  imageMode?: DiscordRpcImageMode;
  rpc_image_mode?: DiscordRpcImageMode;
  ankiOnlyReview?: boolean;
  rpc_anki_only_review?: boolean;
  rpcConfigUpdatedAt?: number;
  rpc_config_updated_at?: number;
  activeSource?: DiscordPresenceSource | null;
  activeOrigin?: string | null;
  activeLabel?: string | null;
  exclusiveLock?: string | null;
  active_sources?: Array<{
    source?: string;
    slot?: string;
    label?: string;
    title?: string | null;
    pid?: number | null;
    clientId?: string | null;
    client_id?: string | null;
    active?: boolean;
    paused?: boolean;
    updatedAt?: number | null;
  }>;
  activeSources?: Array<{
    source?: string;
    slot?: string;
    label?: string;
    title?: string | null;
    pid?: number | null;
    clientId?: string | null;
    client_id?: string | null;
    active?: boolean;
    paused?: boolean;
    updatedAt?: number | null;
  }>;
  paired?: boolean;
  hasSyncToken?: boolean;
  accountLabel?: string | null;
  lastSyncedAt?: string | null;
  lastSyncSummary?: string | null;
  lastReviewedCards?: number | null;
  lastNewCards?: number | null;
  lastDurationMinutes?: number | null;
  pendingQueueCount?: number | null;
  discordConnected?: boolean;
  discord?: {
    state?: string;
    activeClientId?: string | null;
    lastError?: string | null;
  };
  presence?: {
    active?: boolean;
    activeSource?: DiscordPresenceSource | null;
    activeOrigin?: string | null;
    activeLabel?: string | null;
    targetClientId?: string | null;
    paused?: boolean;
    voicePriority?: boolean;
    imageMode?: DiscordRpcImageMode;
    title?: string | null;
    details?: string | null;
  };
}

interface LocalDiscordBridgeActivity {
  appMode: DiscordPresenceAppMode;
  source: DiscordPresenceSource;
  activityType: DiscordActivityType;
  type: DiscordActivityType;
  title: string;
  details: string;
  state: string;
  chapter?: number | null;
  imageMode: DiscordRpcImageMode;
  coverUrl: string | null;
  paused: boolean;
  trackerPaused: boolean;
  startTimestamp: number | null;
  timerStartedAtUnix: number | null;
  largeImageKey: string;
  largeText: string;
  smallImageKey: string;
  smallText: string;
  updatedAtUnix: number;
}

declare global {
  interface Window {
    __PHILIA_PRESENCE__?: PhiliaReaderPresencePayload;
  }
}

const DEFAULT_PREFS: DiscordPresencePrefs = {
  enabled: true,
  privacyMode: false,
  activityStyle: 'voice_icon',
  imageMode: 'cover',
  updatedAtMs: 0,
};

function normalizeImageMode(raw: unknown): DiscordRpcImageMode {
  if (raw === 'logo' || raw === 'alternate' || raw === 'cover') return raw;
  return 'cover';
}

const alternateImageChoiceByKey = new Map<string, boolean>();
let alternateNextUseLogo = false;

function resolveUseLogoForImageMode(
  source: DiscordPresenceSource,
  title: string,
  chapter: number | null,
  hasCover: boolean
): boolean {
  if (!hasCover) return true;
  if (currentPrefs.imageMode === 'logo') return true;
  if (currentPrefs.imageMode === 'cover') return false;
  if (source === 'reader' && chapter !== null && chapter > 0) {
    return chapter % 2 === 0;
  }
  const key = `${source}:${title.trim().toLowerCase()}`;
  if (!alternateImageChoiceByKey.has(key)) {
    if (alternateImageChoiceByKey.size >= 64) {
      const oldest = alternateImageChoiceByKey.keys().next();
      if (!oldest.done) alternateImageChoiceByKey.delete(oldest.value);
    }
    alternateImageChoiceByKey.set(key, alternateNextUseLogo);
    alternateNextUseLogo = !alternateNextUseLogo;
  }
  return alternateImageChoiceByKey.get(key) === true;
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `philia-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const tabSessionId =
  typeof window !== 'undefined' ? generateSessionId() : 'philia-ssr';

export function loadDiscordPresencePrefs(): DiscordPresencePrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(DISCORD_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<DiscordPresencePrefs>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      privacyMode:
        typeof parsed.privacyMode === 'boolean' ? parsed.privacyMode : false,
      activityStyle:
        parsed.activityStyle === 'auto' ? 'auto' : 'voice_icon',
      imageMode: normalizeImageMode(parsed.imageMode),
      updatedAtMs:
        typeof parsed.updatedAtMs === 'number' && Number.isFinite(parsed.updatedAtMs)
          ? Math.floor(parsed.updatedAtMs)
          : 0,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function resolveActivityType(
  appMode: DiscordPresenceAppMode,
  preferredType?: DiscordActivityType
): DiscordActivityType {
  if (currentPrefs.activityStyle === 'voice_icon') {
    return 0;
  }
  if (appMode === 'reader') {
    return 3;
  }
  if (preferredType === 2) {
    return 2;
  }
  return 3;
}

let currentPrefs: DiscordPresencePrefs = loadDiscordPresencePrefs();
let runtimeState: DiscordPresenceRuntimeState = {
  prefs: currentPrefs,
  status: currentPrefs.enabled ? 'not_detected' : 'disabled',
  port: null,
  kind: null,
  version: null,
  pid: null,
  activeClientId: null,
  exclusiveLock: null,
  activeSources: [],
  paired: null,
  lastSyncedAt: null,
  lastSyncSummary: null,
  viaExtension: false,
  lastError: null,
  checkedAt: null,
  isSharing: false,
  activeSource: null,
  activeLabel: null,
  activeTitle: null,
  voicePriority: currentPrefs.activityStyle === 'voice_icon',
  imageMode: currentPrefs.imageMode,
};

const stateListeners = new Set<(state: DiscordPresenceRuntimeState) => void>();

function emitState(patch: Partial<DiscordPresenceRuntimeState>): void {
  runtimeState = { ...runtimeState, ...patch, prefs: currentPrefs };
  stateListeners.forEach((listener) => {
    try {
      listener(runtimeState);
    } catch {
      // ignore listener errors
    }
  });
}

export function getDiscordPresenceState(): DiscordPresenceRuntimeState {
  return runtimeState;
}

export function subscribeDiscordPresenceState(
  listener: (state: DiscordPresenceRuntimeState) => void
): () => void {
  stateListeners.add(listener);
  listener(runtimeState);
  return () => {
    stateListeners.delete(listener);
  };
}

export function sanitizeHttpsCoverUrl(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256 || /\s/.test(trimmed)) return undefined;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
      if (
        !host ||
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '0.0.0.0' ||
        host === '::1' ||
        host.endsWith('.local')
      ) {
        return undefined;
      }
      return trimmed;
    } catch {
      return undefined;
    }
  }
  if (
    trimmed.startsWith('/') &&
    typeof window !== 'undefined' &&
    window.location.protocol === 'https:'
  ) {
    const resolved = `${window.location.origin}${trimmed}`;
    return resolved.length <= 256 ? resolved : undefined;
  }
  return undefined;
}

function ensurePresenceBridgeElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;

  let el = document.getElementById(PHILIA_PRESENCE_BRIDGE_ID);
  if (el) return el;

  const parent = document.body || document.documentElement;
  if (!parent) return null;

  el = document.createElement('div');
  el.id = PHILIA_PRESENCE_BRIDGE_ID;
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  el.style.display = 'none';
  parent.appendChild(el);
  return el;
}

function writePresenceSnapshot(payload: PhiliaReaderPresencePayload): void {
  window.__PHILIA_PRESENCE__ = payload;

  const el = ensurePresenceBridgeElement();
  if (el) {
    try {
      el.setAttribute('data-philia-presence', JSON.stringify(payload));
    } catch {
      // ignore serialization error
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PHILIA_PRESENCE_EVENT, { detail: payload })
    );
  }
}

function clampText(raw: string, maxLen: number): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'Philia Reader';
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function normalizeStartMs(raw?: number): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  return raw > 1e12 ? Math.floor(raw) : Math.floor(raw * 1000);
}

function applyPrivacyMask(
  payload: PhiliaReaderPresencePayload,
  effectivePaused: boolean,
  overrideStartMs: number | null
): PhiliaReaderPresencePayload {
  if (payload.active !== true) return { active: false };
  const appMode: DiscordPresenceAppMode =
    payload.appMode === 'tracker' ? 'tracker' : 'reader';
  const startMs =
    !effectivePaused
      ? overrideStartMs ?? normalizeStartMs(payload.startTimestamp) ?? Date.now()
      : undefined;
  if (currentPrefs.privacyMode) {
    return {
      active: true,
      appMode,
      title:
        appMode === 'tracker'
          ? 'Aktif di Philia Tracker'
          : 'Membaca di Philia Reader',
      state: effectivePaused ? 'paused' : 'reading',
      ...(startMs ? { startTimestamp: startMs } : {}),
    };
  }
  return {
    ...payload,
    appMode,
    state: effectivePaused ? 'paused' : 'reading',
    ...(startMs ? { startTimestamp: startMs } : { startTimestamp: undefined }),
  };
}

function buildLocalDiscordActivity(
  payload: PhiliaReaderPresencePayload,
  effectivePaused: boolean,
  overrideStartMs: number | null
): LocalDiscordBridgeActivity | null {
  if (payload.active !== true) return null;

  const appMode: DiscordPresenceAppMode =
    payload.appMode === 'tracker' ? 'tracker' : 'reader';
  const source: DiscordPresenceSource =
    payload.source ?? (appMode === 'reader' ? 'reader' : 'tracker');
  const activityType = resolveActivityType(appMode, payload.activityType);
  const paused = Boolean(effectivePaused || payload.state === 'paused');
  const statusLabel =
    appMode === 'tracker'
      ? paused
        ? 'Paused'
        : 'Tracking Immersion'
      : paused
        ? 'Paused'
        : 'Membaca';
  const nowSec = Math.floor(Date.now() / 1000);
  const startMs = paused
    ? null
    : overrideStartMs ?? normalizeStartMs(payload.startTimestamp) ?? Date.now();
  const startSec = startMs ? Math.floor(startMs / 1000) : null;

  const modeLogoUrl =
    appMode === 'tracker'
      ? LOCAL_DISCORD_TRACKER_LOGO_URL
      : LOCAL_DISCORD_READER_ICON_URL;
  const fallbackTitle =
    appMode === 'tracker' ? 'Philia Tracker' : 'Philia Reader';

  if (currentPrefs.privacyMode) {
    const privacyTitle =
      appMode === 'tracker'
        ? 'Aktif di Philia Tracker'
        : 'Membaca di Philia Reader';
    return {
      appMode,
      source,
      activityType,
      type: activityType,
      title: privacyTitle,
      details: privacyTitle,
      state: statusLabel,
      chapter: null,
      imageMode: currentPrefs.imageMode,
      coverUrl: null,
      paused,
      trackerPaused: paused,
      startTimestamp: startMs,
      timerStartedAtUnix: startSec,
      largeImageKey: modeLogoUrl,
      largeText: fallbackTitle,
      smallImageKey: '',
      smallText:
        appMode === 'reader' ? 'Membaca di Philia Reader' : fallbackTitle,
      updatedAtUnix: nowSec,
    };
  }

  let stateText =
    typeof payload.statusText === 'string' && payload.statusText.trim()
      ? payload.statusText.trim()
      : statusLabel;
  if (appMode === 'reader') {
    const chapter =
      typeof payload.chapter === 'number' &&
      Number.isFinite(payload.chapter) &&
      payload.chapter > 0
        ? Math.floor(payload.chapter)
        : 0;
    const totalChapters =
      typeof payload.totalChapters === 'number' &&
      Number.isFinite(payload.totalChapters) &&
      payload.totalChapters > 0
        ? Math.floor(payload.totalChapters)
        : 0;
    const pct =
      typeof payload.progressPct === 'number' && Number.isFinite(payload.progressPct)
        ? Math.max(0, Math.min(100, Math.round(payload.progressPct)))
        : null;
    const pctSuffix = pct !== null ? ` (${pct}%)` : '';

    if (chapter > 0 && totalChapters > 0) {
      stateText = paused
        ? `Paused · Bab ${chapter}/${totalChapters}${pctSuffix}`
        : `Membaca · Bab ${chapter}/${totalChapters}${pctSuffix}`;
    } else if (chapter > 0) {
      stateText = paused
        ? `Paused · Bab ${chapter}${pctSuffix}`
        : `Membaca · Bab ${chapter}${pctSuffix}`;
    }
  }

  const rawCover = sanitizeHttpsCoverUrl(payload.coverUrl);
  const coverUrl =
    rawCover && rawCover.length <= 256 && /^https:\/\/\S+$/i.test(rawCover)
      ? rawCover
      : null;

  const chapter =
    typeof payload.chapter === 'number' &&
    Number.isFinite(payload.chapter) &&
    payload.chapter > 0
      ? Math.floor(payload.chapter)
      : null;
  const title = clampText(payload.title || fallbackTitle, 128);
  const useLogo = resolveUseLogoForImageMode(
    source,
    title,
    chapter,
    Boolean(coverUrl)
  );
  const largeText = clampText(
    payload.largeText ||
      (appMode === 'reader'
        ? `Philia Reader · ${title}`
        : coverUrl
          ? title
          : fallbackTitle),
    128
  );
  const smallText = clampText(
    payload.smallText ||
      (appMode === 'reader' ? 'Membaca di Philia Reader' : fallbackTitle),
    128
  );
  return {
    appMode,
    source,
    activityType,
    type: activityType,
    title,
    details: title,
    state: clampText(stateText, 128),
    chapter,
    imageMode: currentPrefs.imageMode,
    coverUrl,
    paused,
    trackerPaused: paused,
    startTimestamp: startMs,
    timerStartedAtUnix: startSec,
    largeImageKey: useLogo ? modeLogoUrl : coverUrl || modeLogoUrl,
    largeText,
    smallImageKey: useLogo ? '' : modeLogoUrl,
    smallText,
    updatedAtUnix: nowSec,
  };
}

let activePort: number | null = null;
let activeViaExtension = false;
let lastProbeAt = 0;
let lastSyncedConfigPushTs = 0;
let inflightProbe: Promise<DiscordPresenceRuntimeState> | null = null;
let bridgeHeartbeatTimer: number | null = null;
let heartbeatWorker: Worker | null = null;
let heartbeatWorkerUrl: string | null = null;
let lastPresenceSentAt = 0;
let pauseDebounceTimer: number | null = null;
let rawBookPayload: PhiliaReaderPresencePayload | null = null;
let rawWatchPayload: PhiliaReaderPresencePayload | null = null;
let rawAudioPayload: PhiliaReaderPresencePayload | null = null;
let rawTrackerPayload: PhiliaReaderPresencePayload | null = null;
let effectivePausedState = false;
let customStartMs: number | null = null;
let latestBridgeActivity: LocalDiscordBridgeActivity | null = null;

function getEffectivePayload(): PhiliaReaderPresencePayload | null {
  if (rawBookPayload && rawBookPayload.active === true) {
    return {
      ...rawBookPayload,
      appMode: 'reader',
      source: 'reader',
      activityType: resolveActivityType('reader', rawBookPayload.activityType),
    };
  }
  if (rawWatchPayload && rawWatchPayload.active === true) {
    return {
      ...rawWatchPayload,
      appMode: 'tracker',
      source: 'watch',
      activityType: resolveActivityType('tracker', rawWatchPayload.activityType ?? 3),
    };
  }
  if (rawAudioPayload && rawAudioPayload.active === true) {
    return {
      ...rawAudioPayload,
      appMode: 'tracker',
      source: 'audio',
      activityType: resolveActivityType('tracker', rawAudioPayload.activityType ?? 2),
    };
  }
  if (rawTrackerPayload && rawTrackerPayload.active === true) {
    return {
      ...rawTrackerPayload,
      appMode: 'tracker',
      source: 'tracker',
      activityType: resolveActivityType('tracker', rawTrackerPayload.activityType ?? 3),
    };
  }
  return null;
}

function mapHealthToStatus(health: CompanionHealthResponse): DiscordCompanionStatus {
  const discordState = health.discord?.state;
  if (discordState === 'ready' || health.discordConnected === true) {
    return 'ready';
  }
  if (discordState === 'discord_not_running') {
    return 'discord_not_running';
  }
  if (discordState === 'rpc_error') {
    return 'error';
  }
  return 'discord_not_running';
}

function isValidHealthResponse(data: unknown): data is CompanionHealthResponse {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
  const obj = data as CompanionHealthResponse;
  return (
    obj.app === 'philia-companion' ||
    obj.bridge === 'philia-reader' ||
    (obj.ok === true && typeof obj.discordConnected === 'boolean')
  );
}

async function fetchHealthDirect(
  port: number
): Promise<{ health: CompanionHealthResponse; port: number } | { blocked: true } | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), HEALTH_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/v1/health`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        Accept: 'application/json',
        'X-Philia-Companion-Protocol': String(COMPANION_PROTOCOL_VERSION),
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    if (isValidHealthResponse(json)) {
      return { health: json, port: typeof json.port === 'number' ? json.port : port };
    }
    return null;
  } catch (err) {
    if (err instanceof TypeError) {
      return { blocked: true };
    }
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchHealthViaExtension(
  port: number
): Promise<{ health: CompanionHealthResponse; port: number } | null> {
  const res = await bridgeFetch(
    `http://127.0.0.1:${port}/v1/health`,
    {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Philia-Companion-Protocol': String(COMPANION_PROTOCOL_VERSION),
      },
    },
    1200
  );
  if (!res || !res.ok || (res.status && res.status >= 400) || !res.text) {
    return null;
  }
  try {
    const json = JSON.parse(res.text) as unknown;
    if (isValidHealthResponse(json)) {
      return { health: json, port: typeof json.port === 'number' ? json.port : port };
    }
    return null;
  } catch {
    return null;
  }
}

export async function probeDiscordCompanion(
  force = false
): Promise<DiscordPresenceRuntimeState> {
  if (typeof window === 'undefined') return runtimeState;
  if (!currentPrefs.enabled) {
    activePort = null;
    activeViaExtension = false;
    emitState({
      status: 'disabled',
      port: null,
      kind: null,
      version: null,
      pid: null,
      activeClientId: null,
      exclusiveLock: null,
      activeSources: [],
      viaExtension: false,
      lastError: null,
      checkedAt: Date.now(),
      isSharing: false,
    });
    return runtimeState;
  }

  const now = Date.now();
  if (!force && activePort && now - lastProbeAt < HEALTH_CACHE_TTL_MS) {
    return runtimeState;
  }
  if (inflightProbe) return inflightProbe;

  emitState({ status: 'checking', lastError: null });

  inflightProbe = (async () => {
    try {
      const results = await Promise.all(
        LOCAL_DISCORD_PORTS.map((port) => fetchHealthDirect(port))
      );
      const found = results.find(
        (r): r is { health: CompanionHealthResponse; port: number } =>
          Boolean(r && 'health' in r)
      );
      if (found) {
        activePort = found.port;
        activeViaExtension = false;
        lastProbeAt = Date.now();
        syncPrefsFromBridgeHealth(found.health);
        const hasPairedFlag =
          typeof found.health.paired === 'boolean' ||
          typeof found.health.hasSyncToken === 'boolean';
        emitState({
          status: mapHealthToStatus(found.health),
          port: found.port,
          kind: found.health.kind || 'companion',
          version: found.health.version || null,
          pid: typeof found.health.pid === 'number' ? found.health.pid : null,
          activeClientId: found.health.discord?.activeClientId ?? null,
          exclusiveLock: found.health.exclusiveLock ?? null,
          activeSources: extractActiveSources(found.health),
          paired: hasPairedFlag
            ? Boolean(found.health.paired ?? found.health.hasSyncToken)
            : null,
          lastSyncedAt: found.health.lastSyncedAt ?? null,
          lastSyncSummary: found.health.lastSyncSummary ?? null,
          viaExtension: false,
          lastError: found.health.discord?.lastError || null,
          checkedAt: lastProbeAt,
        });
        return runtimeState;
      }

      const sawBlocked = results.some((r) => Boolean(r && 'blocked' in r));

      // Fallback via Ekstensi Philia if installed (bypasses Chrome 141+ Local Network Access)
      if (await hasPhiliaExtension()) {
        const extResults = await Promise.all(
          LOCAL_DISCORD_PORTS.map((port) => fetchHealthViaExtension(port))
        );
        const extFound = extResults.find((r) => Boolean(r));
        if (extFound) {
          activePort = extFound.port;
          activeViaExtension = true;
          lastProbeAt = Date.now();
          syncPrefsFromBridgeHealth(extFound.health);
          const hasPairedFlag =
            typeof extFound.health.paired === 'boolean' ||
            typeof extFound.health.hasSyncToken === 'boolean';
          emitState({
            status: mapHealthToStatus(extFound.health),
            port: extFound.port,
            kind: extFound.health.kind || 'companion',
            version: extFound.health.version || null,
            pid: typeof extFound.health.pid === 'number' ? extFound.health.pid : null,
            activeClientId: extFound.health.discord?.activeClientId ?? null,
            exclusiveLock: extFound.health.exclusiveLock ?? null,
            activeSources: extractActiveSources(extFound.health),
            paired: hasPairedFlag
              ? Boolean(extFound.health.paired ?? extFound.health.hasSyncToken)
              : null,
            lastSyncedAt: extFound.health.lastSyncedAt ?? null,
            lastSyncSummary: extFound.health.lastSyncSummary ?? null,
            viaExtension: true,
            lastError: extFound.health.discord?.lastError || null,
            checkedAt: lastProbeAt,
          });
          return runtimeState;
        }
      }

      activePort = null;
      activeViaExtension = false;
      lastProbeAt = Date.now();
      emitState({
        status: sawBlocked ? 'blocked' : 'not_detected',
        port: null,
        kind: null,
        version: null,
        pid: null,
        activeClientId: null,
        exclusiveLock: null,
        activeSources: [],
        paired: null,
        lastSyncedAt: null,
        lastSyncSummary: null,
        viaExtension: false,
        lastError: sawBlocked
          ? 'Browser memblokir akses ke 127.0.0.1. Izinkan jaringan lokal atau pasang Ekstensi Philia.'
          : 'Companion belum terdeteksi di port 8766–8770.',
        checkedAt: lastProbeAt,
      });
      return runtimeState;
    } finally {
      inflightProbe = null;
    }
  })();

  return inflightProbe;
}

export interface LocalAnkiAddonStatus {
  detected: boolean;
  port: number | null;
  kind: string | null;
  version: string | null;
  pendingRestartVersion?: string | null;
  paired: boolean;
  accountLabel?: string | null;
  lastSyncedAt: string | null;
  lastSyncSummary: string | null;
  lastReviewedCards?: number | null;
  lastNewCards?: number | null;
  lastDurationMinutes?: number | null;
  pendingQueueCount?: number | null;
  viaExtension: boolean;
}

export async function probeLocalAnkiAddonStatus(): Promise<LocalAnkiAddonStatus> {
  if (typeof window === 'undefined') {
    return {
      detected: false,
      port: null,
      kind: null,
      version: null,
      paired: false,
      lastSyncedAt: null,
      lastSyncSummary: null,
      viaExtension: false,
    };
  }
  const results = await Promise.all(
    LOCAL_DISCORD_PORTS.map((port) => fetchHealthDirect(port))
  );
  const found = results.find(
    (r): r is { health: CompanionHealthResponse; port: number } =>
      Boolean(r && 'health' in r)
  );
  if (found) {
    const paired = Boolean(found.health.paired ?? found.health.hasSyncToken);
    syncPrefsFromBridgeHealth(found.health);
    emitState({
      port: found.port,
      kind: found.health.kind || 'companion',
      version: found.health.version || null,
      pid: typeof found.health.pid === 'number' ? found.health.pid : null,
      activeClientId: found.health.discord?.activeClientId ?? null,
      exclusiveLock: found.health.exclusiveLock ?? null,
      activeSources: extractActiveSources(found.health),
      paired:
        typeof found.health.paired === 'boolean' ||
        typeof found.health.hasSyncToken === 'boolean'
          ? paired
          : null,
      lastSyncedAt: found.health.lastSyncedAt ?? null,
      lastSyncSummary: found.health.lastSyncSummary ?? null,
    });
    return {
      detected: true,
      port: found.port,
      kind: found.health.kind || 'companion',
      version: found.health.version || null,
      pendingRestartVersion: found.health.pendingRestartVersion ?? null,
      paired,
      accountLabel: found.health.accountLabel ?? null,
      lastSyncedAt: found.health.lastSyncedAt ?? null,
      lastSyncSummary: found.health.lastSyncSummary ?? null,
      lastReviewedCards:
        typeof found.health.lastReviewedCards === 'number'
          ? found.health.lastReviewedCards
          : null,
      lastNewCards:
        typeof found.health.lastNewCards === 'number'
          ? found.health.lastNewCards
          : null,
      lastDurationMinutes:
        typeof found.health.lastDurationMinutes === 'number'
          ? found.health.lastDurationMinutes
          : null,
      pendingQueueCount:
        typeof found.health.pendingQueueCount === 'number'
          ? found.health.pendingQueueCount
          : null,
      viaExtension: false,
    };
  }
  if (await hasPhiliaExtension()) {
    const extResults = await Promise.all(
      LOCAL_DISCORD_PORTS.map((port) => fetchHealthViaExtension(port))
    );
    const extFound = extResults.find((r) => Boolean(r));
    if (extFound) {
      const paired = Boolean(
        extFound.health.paired ?? extFound.health.hasSyncToken
      );
      return {
        detected: true,
        port: extFound.port,
        kind: extFound.health.kind || 'companion',
        version: extFound.health.version || null,
        pendingRestartVersion: extFound.health.pendingRestartVersion ?? null,
        paired,
        accountLabel: extFound.health.accountLabel ?? null,
        lastSyncedAt: extFound.health.lastSyncedAt ?? null,
        lastSyncSummary: extFound.health.lastSyncSummary ?? null,
        lastReviewedCards:
          typeof extFound.health.lastReviewedCards === 'number'
            ? extFound.health.lastReviewedCards
            : null,
        lastNewCards:
          typeof extFound.health.lastNewCards === 'number'
            ? extFound.health.lastNewCards
            : null,
        lastDurationMinutes:
          typeof extFound.health.lastDurationMinutes === 'number'
            ? extFound.health.lastDurationMinutes
            : null,
        pendingQueueCount:
          typeof extFound.health.pendingQueueCount === 'number'
            ? extFound.health.pendingQueueCount
            : null,
        viaExtension: true,
      };
    }
  }
  return {
    detected: false,
    port: null,
    kind: null,
    version: null,
    paired: false,
    lastSyncedAt: null,
    lastSyncSummary: null,
    viaExtension: false,
  };
}

async function postLocalAddonJson<T extends Record<string, unknown>>(
  path: string,
  payload: Record<string, unknown>,
  timeoutMs = 10000
): Promise<T | null> {
  const probed = await probeLocalAnkiAddonStatus();
  if (!probed.detected || !probed.port) return null;
  const url = `http://127.0.0.1:${probed.port}${path}`;
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'X-Philia-Companion-Protocol': String(COMPANION_PROTOCOL_VERSION),
  };

  if (probed.viaExtension) {
    const bridged = await bridgeFetch(url, { method: 'POST', headers, body }, timeoutMs);
    if (!bridged || !bridged.text) return null;
    try {
      return JSON.parse(bridged.text) as T;
    } catch {
      return null;
    }
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      headers,
      body,
      signal: controller.signal,
    });
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function pairLocalAnkiAddon(payload: {
  syncToken: string;
  apiBaseUrl?: string;
  accountLabel?: string;
  userId?: string;
}): Promise<{
  ok: boolean;
  paired?: boolean;
  lastSyncedAt?: string | null;
  lastSyncSummary?: string | null;
  lastReviewedCards?: number | null;
  lastNewCards?: number | null;
  lastDurationMinutes?: number | null;
  pendingQueueCount?: number | null;
  error?: string;
}> {
  const res = await postLocalAddonJson<{
    ok?: boolean;
    paired?: boolean;
    lastSyncedAt?: string | null;
    lastSyncSummary?: string | null;
    lastReviewedCards?: number | null;
    lastNewCards?: number | null;
    lastDurationMinutes?: number | null;
    pendingQueueCount?: number | null;
    error?: string;
  }>('/v1/pair', payload, 8000);
  if (!res) {
    return { ok: false, error: 'Add-on Anki tidak merespons.' };
  }
  if (res.ok) {
    emitState({
      paired: true,
      lastSyncedAt: res.lastSyncedAt ?? null,
      lastSyncSummary: res.lastSyncSummary ?? null,
    });
  }
  return {
    ok: Boolean(res.ok),
    paired: res.paired,
    lastSyncedAt: res.lastSyncedAt ?? null,
    lastSyncSummary: res.lastSyncSummary ?? null,
    lastReviewedCards:
      typeof res.lastReviewedCards === 'number' ? res.lastReviewedCards : null,
    lastNewCards:
      typeof res.lastNewCards === 'number' ? res.lastNewCards : null,
    lastDurationMinutes:
      typeof res.lastDurationMinutes === 'number'
        ? res.lastDurationMinutes
        : null,
    pendingQueueCount:
      typeof res.pendingQueueCount === 'number' ? res.pendingQueueCount : null,
    error: res.error,
  };
}

export async function triggerLocalAnkiAddonSync(): Promise<{
  ok: boolean;
  message?: string;
  lastSyncedAt?: string | null;
  lastSyncSummary?: string | null;
  lastReviewedCards?: number | null;
  lastNewCards?: number | null;
  lastDurationMinutes?: number | null;
  pendingQueueCount?: number | null;
  error?: string;
}> {
  const res = await postLocalAddonJson<{
    ok?: boolean;
    message?: string;
    lastSyncedAt?: string | null;
    lastSyncSummary?: string | null;
    lastReviewedCards?: number | null;
    lastNewCards?: number | null;
    lastDurationMinutes?: number | null;
    pendingQueueCount?: number | null;
    error?: string;
  }>('/v1/sync-now', {}, 16000);
  if (!res) {
    return { ok: false, error: 'Add-on Anki tidak merespons.' };
  }
  if (res.ok) {
    emitState({
      paired: true,
      lastSyncedAt: res.lastSyncedAt ?? null,
      lastSyncSummary: res.lastSyncSummary ?? null,
    });
  }
  return {
    ok: Boolean(res.ok),
    message: res.message,
    lastSyncedAt: res.lastSyncedAt ?? null,
    lastSyncSummary: res.lastSyncSummary ?? null,
    lastReviewedCards:
      typeof res.lastReviewedCards === 'number' ? res.lastReviewedCards : null,
    lastNewCards:
      typeof res.lastNewCards === 'number' ? res.lastNewCards : null,
    lastDurationMinutes:
      typeof res.lastDurationMinutes === 'number'
        ? res.lastDurationMinutes
        : null,
    pendingQueueCount:
      typeof res.pendingQueueCount === 'number' ? res.pendingQueueCount : null,
    error: res.error,
  };
}

export async function triggerLocalAnkiAddonUpdate(): Promise<{
  ok: boolean;
  updated?: boolean;
  needsRestart?: boolean;
  version?: string | null;
  previousVersion?: string | null;
  pendingRestartVersion?: string | null;
  changelog?: string | null;
  message?: string;
  error?: string;
  unsupported?: boolean;
}> {
  const res = await postLocalAddonJson<{
    ok?: boolean;
    updated?: boolean;
    needsRestart?: boolean;
    version?: string | null;
    previousVersion?: string | null;
    pendingRestartVersion?: string | null;
    changelog?: string | null;
    message?: string;
    error?: string;
  }>('/v1/update', {}, 30000);
  if (!res) {
    return { ok: false, error: 'Add-on Anki tidak merespons.' };
  }
  if (res.ok === false && /not found/i.test(String(res.error || ''))) {
    return {
      ok: false,
      unsupported: true,
      error: 'Versi add-on lama belum mendukung update dari web.',
    };
  }
  return {
    ok: Boolean(res.ok),
    updated: res.updated,
    needsRestart: res.needsRestart,
    version: res.version ?? null,
    previousVersion: res.previousVersion ?? null,
    pendingRestartVersion: res.pendingRestartVersion ?? null,
    changelog: res.changelog ?? null,
    message: res.message,
    error: res.error,
  };
}

function syncPrefsFromBridgeHealth(health: CompanionHealthResponse): void {
  const bridgeTs =
    Number(health.rpcConfigUpdatedAt ?? health.rpc_config_updated_at ?? 0) || 0;
  const localTs = currentPrefs.updatedAtMs || 0;
  const rawImg =
    health.rpc_image_mode ?? health.imageMode ?? health.presence?.imageMode;
  const rawVoice =
    health.rpc_voice_priority ??
    health.voicePriority ??
    health.presence?.voicePriority;

  if (bridgeTs > localTs && (rawImg !== undefined || typeof rawVoice === 'boolean')) {
    const nextPrefs: DiscordPresencePrefs = {
      ...currentPrefs,
      imageMode:
        rawImg !== undefined ? normalizeImageMode(rawImg) : currentPrefs.imageMode,
      activityStyle:
        typeof rawVoice === 'boolean'
          ? rawVoice
            ? 'voice_icon'
            : 'auto'
          : currentPrefs.activityStyle,
      updatedAtMs: bridgeTs,
    };
    const changed =
      nextPrefs.imageMode !== currentPrefs.imageMode ||
      nextPrefs.activityStyle !== currentPrefs.activityStyle;
    currentPrefs = nextPrefs;
    try {
      window.localStorage.setItem(
        DISCORD_PREFS_STORAGE_KEY,
        JSON.stringify(currentPrefs)
      );
    } catch {
      // ignore storage errors
    }
    if (changed && latestBridgeActivity) {
      const effectivePayload = getEffectivePayload();
      if (effectivePayload) {
        const isTrackerFallback = effectivePayload.appMode === 'tracker';
        const pausedFlag = isTrackerFallback
          ? effectivePayload.state === 'paused'
          : effectivePausedState;
        const startOverride = isTrackerFallback ? null : customStartMs;
        latestBridgeActivity = buildLocalDiscordActivity(
          effectivePayload,
          pausedFlag,
          startOverride
        );
      }
    }
    emitState({
      voicePriority: currentPrefs.activityStyle === 'voice_icon',
      imageMode: currentPrefs.imageMode,
    });
    return;
  }

  if (localTs > bridgeTs && localTs > lastSyncedConfigPushTs) {
    lastSyncedConfigPushTs = localTs;
    const isVoice = currentPrefs.activityStyle === 'voice_icon';
    void companionRequest('/v1/config', 'POST', {
      voicePriority: isVoice,
      rpc_voice_priority: isVoice,
      imageMode: currentPrefs.imageMode,
      rpc_image_mode: currentPrefs.imageMode,
      rpcConfigUpdatedAt: localTs,
      rpc_config_updated_at: localTs,
    });
  }
}

function extractActiveSources(
  health: CompanionHealthResponse
): DiscordRpcActiveSource[] {
  const rawList = health.active_sources ?? health.activeSources;
  const fallbackPid = typeof health.pid === 'number' ? health.pid : null;
  if (Array.isArray(rawList)) {
    return rawList.map((item) => ({
      source: String(item.source || item.slot || 'unknown'),
      slot: String(item.slot || item.source || 'unknown'),
      label: String(item.label || item.source || 'Philia Tracker'),
      title: item.title ?? null,
      pid: typeof item.pid === 'number' ? item.pid : fallbackPid,
      clientId: item.clientId ?? item.client_id ?? null,
      active: Boolean(item.active),
      paused: Boolean(item.paused),
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : null,
    }));
  }
  const pres = health.presence;
  if (pres?.active) {
    return [
      {
        source: String(pres.activeOrigin || health.activeOrigin || pres.activeSource || 'philia'),
        slot: String(pres.activeSource || health.activeSource || 'tracker'),
        label: String(pres.activeLabel || health.activeLabel || 'Philia Tracker'),
        title: pres.title ?? pres.details ?? null,
        pid: fallbackPid,
        clientId: pres.targetClientId ?? health.discord?.activeClientId ?? null,
        active: true,
        paused: Boolean(pres.paused),
        updatedAt: null,
      },
    ];
  }
  return [];
}

function applyHealthToState(health: CompanionHealthResponse): void {
  syncPrefsFromBridgeHealth(health);
  const pres = health.presence;
  emitState({
    status: mapHealthToStatus(health),
    pid: typeof health.pid === 'number' ? health.pid : null,
    activeClientId: health.discord?.activeClientId ?? null,
    exclusiveLock: health.exclusiveLock ?? null,
    activeSources: extractActiveSources(health),
    lastError: health.discord?.lastError || null,
    checkedAt: Date.now(),
    activeSource: (health.activeSource ?? pres?.activeSource ?? null) as DiscordPresenceSource | null,
    activeLabel: health.activeLabel ?? pres?.activeLabel ?? (pres?.active ? 'Philia Tracker' : 'Idle'),
    activeTitle: pres?.active ? (pres.title ?? pres.details ?? null) : null,
    voicePriority:
      typeof health.rpc_voice_priority === 'boolean'
        ? health.rpc_voice_priority
        : typeof health.voicePriority === 'boolean'
          ? health.voicePriority
          : typeof pres?.voicePriority === 'boolean'
            ? pres.voicePriority
            : currentPrefs.activityStyle === 'voice_icon',
    imageMode: normalizeImageMode(
      health.rpc_image_mode ??
        health.imageMode ??
        pres?.imageMode ??
        currentPrefs.imageMode
    ),
  });
}

async function companionRequest(
  path: string,
  method: 'POST' | 'DELETE',
  bodyObj?: Record<string, unknown>,
  keepalive = false
): Promise<boolean> {
  if (!activePort) {
    const probed = await probeDiscordCompanion(false);
    if (!probed.port) return false;
  }
  const port = activePort;
  if (!port) return false;
  const url = `http://127.0.0.1:${port}${path}`;
  const body = bodyObj ? JSON.stringify(bodyObj) : undefined;
  const headers: Record<string, string> = {
    'X-Philia-Companion-Protocol': String(COMPANION_PROTOCOL_VERSION),
  };
  if (body) headers['Content-Type'] = 'application/json';

  if (activeViaExtension && !keepalive) {
    const bridged = await bridgeFetch(url, { method, headers, body }, 2500);
    if (bridged && bridged.ok) {
      if (bridged.text) {
        try {
          const parsed = JSON.parse(bridged.text) as CompanionHealthResponse;
          if (isValidHealthResponse(parsed)) {
            applyHealthToState(parsed);
          }
        } catch {
          // ignore parse error
        }
      }
      return true;
    }
    return false;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body,
      keepalive,
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    try {
      const parsed = (await res.json()) as CompanionHealthResponse;
      if (isValidHealthResponse(parsed)) {
        applyHealthToState(parsed);
      }
    } catch {
      // ignore empty JSON body
    }
    return true;
  } catch (err) {
    if (err instanceof TypeError && !keepalive && (await hasPhiliaExtension())) {
      const bridged = await bridgeFetch(url, { method, headers, body }, 2500);
      if (bridged && bridged.ok) {
        activeViaExtension = true;
        return true;
      }
    }
    if (err instanceof TypeError) {
      activePort = null;
      emitState({
        status: 'blocked',
        port: null,
        lastError: 'Akses ke companion lokal diblokir browser.',
      });
    } else {
      activePort = null;
      emitState({ status: 'not_detected', port: null });
    }
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

async function sendPresencePayload(
  activity: LocalDiscordBridgeActivity
): Promise<void> {
  lastPresenceSentAt = Date.now();
  const isVoice = currentPrefs.activityStyle === 'voice_icon';
  const ok = await companionRequest('/v1/presence', 'POST', {
    protocol: COMPANION_PROTOCOL_VERSION,
    sessionId: tabSessionId,
    appMode: activity.appMode,
    source: activity.source,
    voicePriority: isVoice,
    rpc_voice_priority: isVoice,
    imageMode: currentPrefs.imageMode,
    rpc_image_mode: currentPrefs.imageMode,
    rpcConfigUpdatedAt: currentPrefs.updatedAtMs || 0,
    rpc_config_updated_at: currentPrefs.updatedAtMs || 0,
    activityType: activity.activityType,
    enabled: true,
    activity,
  });
  emitState({ isSharing: ok && Boolean(activity) });
}

function sendClearRequest(keepalive: boolean, source?: DiscordPresenceSource): void {
  if (typeof window === 'undefined') return;
  const port = activePort || 8766;
  const query = source ? `?source=${encodeURIComponent(source)}` : '';
  if (keepalive) {
    try {
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
      ) {
        const blob = new Blob(
          [JSON.stringify({ sessionId: tabSessionId, ...(source ? { source } : {}) })],
          { type: 'text/plain' }
        );
        if (
          navigator.sendBeacon(
            `http://127.0.0.1:${port}/v1/presence/clear`,
            blob
          )
        ) {
          return;
        }
      }
    } catch {
      // fall through
    }
    void companionRequest(
      `/v1/presence/${encodeURIComponent(tabSessionId)}${query}`,
      'DELETE',
      undefined,
      true
    );
    return;
  }

  void companionRequest(
    `/v1/presence/${encodeURIComponent(tabSessionId)}${query}`,
    'DELETE',
    undefined,
    false
  );
  if (!source) {
    emitState({ isSharing: false, activeSource: null, activeLabel: 'Idle', activeTitle: null });
  }
}

function sendHeartbeatTick(force = false): void {
  if (!latestBridgeActivity || !currentPrefs.enabled) return;
  if (!force && Date.now() - lastPresenceSentAt < MIN_HEARTBEAT_GAP_MS) return;
  latestBridgeActivity.updatedAtUnix = Math.floor(Date.now() / 1000);
  void sendPresencePayload(latestBridgeActivity);
}

function startHeartbeat(): void {
  if (typeof window === 'undefined') return;
  if (heartbeatWorker || bridgeHeartbeatTimer !== null) return;

  try {
    if (
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'
    ) {
      const code = `const id=setInterval(()=>postMessage('tick'),${LOCAL_DISCORD_HEARTBEAT_MS});self.onmessage=e=>{if(e.data==='stop')clearInterval(id);};`;
      const blob = new Blob([code], { type: 'text/javascript' });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      worker.onmessage = () => sendHeartbeatTick(false);
      worker.onerror = () => {
        stopHeartbeat();
        if (bridgeHeartbeatTimer === null) {
          bridgeHeartbeatTimer = window.setInterval(
            () => sendHeartbeatTick(false),
            LOCAL_DISCORD_HEARTBEAT_MS
          );
        }
      };
      heartbeatWorkerUrl = url;
      heartbeatWorker = worker;
      return;
    }
  } catch {
    // Fall back to main-thread interval if Blob Worker is blocked by CSP
  }

  bridgeHeartbeatTimer = window.setInterval(
    () => sendHeartbeatTick(false),
    LOCAL_DISCORD_HEARTBEAT_MS
  );
}

function stopHeartbeat(): void {
  if (heartbeatWorker) {
    try {
      heartbeatWorker.postMessage('stop');
      heartbeatWorker.terminate();
    } catch {
      // ignore worker teardown errors
    }
    heartbeatWorker = null;
  }
  if (heartbeatWorkerUrl) {
    try {
      URL.revokeObjectURL(heartbeatWorkerUrl);
    } catch {
      // ignore revoke errors
    }
    heartbeatWorkerUrl = null;
  }
  if (bridgeHeartbeatTimer !== null) {
    window.clearInterval(bridgeHeartbeatTimer);
    bridgeHeartbeatTimer = null;
  }
}

function stopPauseDebounce(): void {
  if (pauseDebounceTimer !== null) {
    window.clearTimeout(pauseDebounceTimer);
    pauseDebounceTimer = null;
  }
}

function pushCurrentEffectiveState(): void {
  if (typeof window === 'undefined') return;
  const effectivePayload = getEffectivePayload();
  if (!currentPrefs.enabled || !effectivePayload) {
    writePresenceSnapshot({ active: false });
    latestBridgeActivity = null;
    stopHeartbeat();
    emitState({ isSharing: false });
    return;
  }

  const isTrackerFallback = effectivePayload.appMode === 'tracker';
  const pausedFlag = isTrackerFallback
    ? effectivePayload.state === 'paused'
    : effectivePausedState;
  const startOverride = isTrackerFallback ? null : customStartMs;

  const masked = applyPrivacyMask(effectivePayload, pausedFlag, startOverride);
  writePresenceSnapshot(masked);

  const activity = buildLocalDiscordActivity(
    effectivePayload,
    pausedFlag,
    startOverride
  );
  if (!activity) return;
  latestBridgeActivity = activity;
  void sendPresencePayload(activity);
  startHeartbeat();
}

export function saveDiscordPresencePrefs(
  patch: Partial<DiscordPresencePrefs>
): DiscordPresencePrefs {
  const rpcCfgChanged =
    patch.activityStyle !== undefined || patch.imageMode !== undefined;
  currentPrefs = {
    ...currentPrefs,
    ...patch,
    ...(rpcCfgChanged ? { updatedAtMs: Date.now() } : {}),
  };
  try {
    window.localStorage.setItem(
      DISCORD_PREFS_STORAGE_KEY,
      JSON.stringify(currentPrefs)
    );
  } catch {
    // ignore storage errors
  }

  if (!currentPrefs.enabled) {
    stopPauseDebounce();
    stopHeartbeat();
    latestBridgeActivity = null;
    writePresenceSnapshot({ active: false });
    sendClearRequest(false);
    emitState({ status: 'disabled', isSharing: false });
  } else {
    if (rpcCfgChanged) {
      const isVoice = currentPrefs.activityStyle === 'voice_icon';
      lastSyncedConfigPushTs = currentPrefs.updatedAtMs;
      void companionRequest('/v1/config', 'POST', {
        voicePriority: isVoice,
        rpc_voice_priority: isVoice,
        imageMode: currentPrefs.imageMode,
        rpc_image_mode: currentPrefs.imageMode,
        rpcConfigUpdatedAt: currentPrefs.updatedAtMs,
        rpc_config_updated_at: currentPrefs.updatedAtMs,
      });
    }
    void probeDiscordCompanion(true);
    if (getEffectivePayload()) {
      pushCurrentEffectiveState();
    } else {
      emitState({
        voicePriority: currentPrefs.activityStyle === 'voice_icon',
        imageMode: currentPrefs.imageMode,
      });
    }
  }
  return currentPrefs;
}

export function resetDiscordPresenceTimer(): void {
  if (typeof window === 'undefined') return;
  if (effectivePausedState || rawBookPayload?.state === 'paused') return;
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  customStartMs = nowMs;

  if (rawBookPayload && rawBookPayload.active === true && currentPrefs.enabled) {
    rawBookPayload = { ...rawBookPayload, startTimestamp: nowMs };
    pushCurrentEffectiveState();
    void companionRequest('/v1/presence/reset-timer', 'POST', {
      protocol: COMPANION_PROTOCOL_VERSION,
      sessionId: tabSessionId,
      updatedAtUnix: nowSec,
    });
  }
}

export function publishReaderPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (payload.active !== true) {
    clearReaderPresence();
    return;
  }

  const normalizedPayload: PhiliaReaderPresencePayload = {
    ...payload,
    appMode: 'reader',
  };

  const titleChanged = rawBookPayload?.title !== normalizedPayload.title;
  if (titleChanged) {
    customStartMs = null;
    effectivePausedState = normalizedPayload.state === 'paused';
    stopPauseDebounce();
  }
  rawBookPayload = normalizedPayload;

  if (!currentPrefs.enabled) {
    writePresenceSnapshot({ active: false });
    emitState({ status: 'disabled', isSharing: false });
    return;
  }

  const wantsPaused = normalizedPayload.state === 'paused';
  if (wantsPaused && !effectivePausedState) {
    // Anti-kedip: tunda perubahan ke Paused selama 5 detik
    if (pauseDebounceTimer === null) {
      pauseDebounceTimer = window.setTimeout(() => {
        pauseDebounceTimer = null;
        if (rawBookPayload && rawBookPayload.state === 'paused') {
          effectivePausedState = true;
          pushCurrentEffectiveState();
        }
      }, PAUSE_DEBOUNCE_MS);
    }
    return;
  }

  if (!wantsPaused) {
    stopPauseDebounce();
    effectivePausedState = false;
  }

  pushCurrentEffectiveState();
}

export function clearReaderPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  rawBookPayload = null;
  customStartMs = null;
  effectivePausedState = false;
  stopPauseDebounce();

  if (getEffectivePayload() && currentPrefs.enabled) {
    // Seamless fallback back to Watch / Audio / Philia Tracker when Reader closes
    sendClearRequest(false, 'reader');
    pushCurrentEffectiveState();
    return;
  }

  latestBridgeActivity = null;
  stopHeartbeat();
  writePresenceSnapshot({ active: false });
  sendClearRequest(false, 'reader');
}

export function publishWatchPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (payload.active !== true) {
    clearWatchPresence();
    return;
  }

  rawWatchPayload = {
    ...payload,
    appMode: 'tracker',
    activityType: payload.activityType ?? 3,
  };

  if (!currentPrefs.enabled) return;
  if (rawBookPayload && rawBookPayload.active === true) return;

  pushCurrentEffectiveState();
}

export function clearWatchPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!rawWatchPayload) return;

  rawWatchPayload = null;
  if (rawBookPayload && rawBookPayload.active === true) return;

  if (getEffectivePayload() && currentPrefs.enabled) {
    sendClearRequest(false, 'watch');
    pushCurrentEffectiveState();
    return;
  }

  latestBridgeActivity = null;
  stopHeartbeat();
  writePresenceSnapshot({ active: false });
  sendClearRequest(false, 'watch');
}

export function publishAudioPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (payload.active !== true) {
    clearAudioPresence();
    return;
  }

  rawAudioPayload = {
    ...payload,
    appMode: 'tracker',
    activityType: payload.activityType ?? 2,
  };

  if (!currentPrefs.enabled) return;
  if (
    (rawBookPayload && rawBookPayload.active === true) ||
    (rawWatchPayload && rawWatchPayload.active === true)
  ) {
    return;
  }

  pushCurrentEffectiveState();
}

export function clearAudioPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!rawAudioPayload) return;

  rawAudioPayload = null;
  if (
    (rawBookPayload && rawBookPayload.active === true) ||
    (rawWatchPayload && rawWatchPayload.active === true)
  ) {
    return;
  }

  if (getEffectivePayload() && currentPrefs.enabled) {
    sendClearRequest(false, 'audio');
    pushCurrentEffectiveState();
    return;
  }

  latestBridgeActivity = null;
  stopHeartbeat();
  writePresenceSnapshot({ active: false });
  sendClearRequest(false, 'audio');
}

export function publishTrackerPresence(
  payload: PhiliaReaderPresencePayload
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (payload.active !== true) {
    clearTrackerPresence();
    return;
  }

  rawTrackerPayload = {
    ...payload,
    appMode: 'tracker',
    activityType: payload.activityType ?? 0,
  };

  if (!currentPrefs.enabled) {
    return;
  }

  // Reader, Watch, and Audio always take priority over generic Dashboard tracker
  if (
    (rawBookPayload && rawBookPayload.active === true) ||
    (rawWatchPayload && rawWatchPayload.active === true) ||
    (rawAudioPayload && rawAudioPayload.active === true)
  ) {
    return;
  }

  pushCurrentEffectiveState();
}

export function clearTrackerPresence(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  rawTrackerPayload = null;

  if (getEffectivePayload() && currentPrefs.enabled) {
    sendClearRequest(false, 'tracker');
    return;
  }

  latestBridgeActivity = null;
  stopHeartbeat();
  writePresenceSnapshot({ active: false });
  sendClearRequest(false, 'tracker');
}

if (typeof window !== 'undefined') {
  const handlePageExit = () => {
    if (!latestBridgeActivity) return;
    latestBridgeActivity = null;
    stopPauseDebounce();
    stopHeartbeat();
    sendClearRequest(true);
  };
  window.addEventListener('pagehide', handlePageExit);
  window.addEventListener('beforeunload', handlePageExit);
  document.addEventListener('visibilitychange', () => {
    if (!currentPrefs.enabled || !latestBridgeActivity) return;
    if (document.visibilityState === 'visible') {
      sendHeartbeatTick(true);
    } else if (
      document.visibilityState === 'hidden' &&
      Date.now() - lastPresenceSentAt >= 5000
    ) {
      sendHeartbeatTick(true);
    }
  });
  window.addEventListener('focus', () => {
    if (
      currentPrefs.enabled &&
      latestBridgeActivity &&
      Date.now() - lastPresenceSentAt >= 5000
    ) {
      sendHeartbeatTick(true);
    }
  });
  window.addEventListener('storage', (ev) => {
    if (ev.key === DISCORD_PREFS_STORAGE_KEY) {
      currentPrefs = loadDiscordPresencePrefs();
      emitState({
        status: currentPrefs.enabled ? runtimeState.status : 'disabled',
      });
    }
  });
}
