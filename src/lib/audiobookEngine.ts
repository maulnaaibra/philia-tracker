import { loadCompanionSettings } from './companionClient';
import { bridgeFetch } from './localBridge';
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from './supabase';

export type AiTtsProvider = 'browser' | 'gemini' | 'openai' | 'voicevox';
export type AiTextProvider = 'gemini' | 'openai';

export interface AiTtsSettings {
  provider: AiTtsProvider;
  aiTextProvider: AiTextProvider;
  rate: number;
  volume: number;
  autoAdvance: boolean;
  browserVoiceURI: string;
  geminiApiKey: string;
  geminiModel: 'gemini-2.5-flash-preview-tts' | 'gemini-2.5-pro-preview-tts';
  geminiTextModel: string;
  geminiVoice: string;
  geminiStylePrompt: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  openaiChatModel: string;
  openaiVoice: string;
  voicevoxUrl: string;
  voicevoxSpeakerId: number;
}

export const PHILIA_AI_SETTINGS_UPDATED_EVENT = 'philia:ai-settings-updated';

export const GEMINI_TEXT_MODEL_OPTIONS = [
  { id: 'auto', label: 'Otomatis (Pilih Model Gemini Aktif Terbaru)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (Terbaru)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-flash-latest', label: 'Gemini Flash Latest' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Legacy)' },
] as const;

export const OPENCODE_GO_LOCAL_PROXY_ORIGIN = 'http://127.0.0.1:41938';
export const READER_AI_RELAY_URL = `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/reader-ai`;

export const OPENAI_COMPAT_PRESETS = [
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.0-flash-001',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-4',
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-small-latest',
  },
  {
    id: 'together',
    label: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
  },
  {
    id: 'fireworks',
    label: 'Fireworks AI',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    model: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
  },
  {
    id: 'perplexity',
    label: 'Perplexity',
    baseUrl: 'https://api.perplexity.ai',
    model: 'sonar',
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    model: 'llama-3.3-70b',
  },
  {
    id: 'sambanova',
    label: 'SambaNova',
    baseUrl: 'https://api.sambanova.ai/v1',
    model: 'Meta-Llama-3.3-70B-Instruct',
  },
  {
    id: 'github-models',
    label: 'GitHub Models',
    baseUrl: 'https://models.inference.ai.azure.com',
    model: 'gpt-4o-mini',
  },
  {
    id: 'gemini-openai',
    label: 'Gemini (OpenAI-compat)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
  },
  {
    id: 'qwen',
    label: 'Qwen (DashScope)',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  {
    id: 'moonshot',
    label: 'Moonshot Kimi',
    baseUrl: 'https://api.moonshot.ai/v1',
    model: 'moonshot-v1-8k',
  },
  {
    id: 'zhipu',
    label: 'Zhipu GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
  },
  {
    id: 'siliconflow',
    label: 'SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
  },
  {
    id: 'novita',
    label: 'Novita AI',
    baseUrl: 'https://api.novita.ai/v3/openai',
    model: 'meta-llama/llama-3.1-70b-instruct',
  },
  {
    id: 'hyperbolic',
    label: 'Hyperbolic',
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    model: 'meta-llama/Meta-Llama-3.1-70B-Instruct',
  },
  {
    id: 'cohere',
    label: 'Cohere Compat',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    model: 'command-r-plus',
  },
  {
    id: 'ollama',
    label: 'Ollama Lokal',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio Lokal',
    baseUrl: 'http://localhost:1234/v1',
    model: 'local-model',
  },
  {
    id: 'opencode-go',
    label: 'OpenCode Go (Gratis)',
    baseUrl: READER_AI_RELAY_URL,
    model: 'deepseek-v4.1-flash',
  },
] as const;

export const GEMINI_TTS_VOICES = [
  'Kore',
  'Aoede',
  'Puck',
  'Charon',
  'Fenrir',
  'Leda',
  'Zephyr',
  'Orus',
] as const;

export const OPENAI_TTS_VOICES = [
  'nova',
  'alloy',
  'ash',
  'coral',
  'echo',
  'fable',
  'onyx',
  'sage',
  'shimmer',
] as const;

export interface StoredAudiobookTrack {
  id: string;
  storageKey: string;
  name: string;
  kind: 'blob' | 'url';
  blob?: Blob;
  url?: string;
  mimeType?: string;
  sizeBytes?: number;
  order: number;
  addedAt: number;
}

export interface AudiobookPlaybackState {
  trackId: string;
  currentTimeSec: number;
  playbackRate: number;
  volume: number;
  updatedAt: number;
}

const AI_TTS_SETTINGS_KEY = 'immersiontrack_ai_tts_settings_v1';
const AUDIOBOOK_STATE_KEY = 'immersiontrack_audiobook_state_v1';
const AUDIOBOOK_DB_NAME = 'immersiontrack-novel-audiobooks';
const AUDIOBOOK_DB_VERSION = 2;
const AUDIOBOOK_STORE_NAME = 'audiobook_tracks';
const AUDIOBOOK_SUBTITLE_STORE_NAME = 'audiobook_subtitles';

export const DEFAULT_AI_TTS_SETTINGS: AiTtsSettings = {
  provider: 'browser',
  aiTextProvider: 'openai',
  rate: 1.0,
  volume: 1.0,
  autoAdvance: true,
  browserVoiceURI: '',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-flash-preview-tts',
  geminiTextModel: 'auto',
  geminiVoice: 'Kore',
  geminiStylePrompt: '自然に感情を込めて日本語の小説を朗読してください',
  openaiApiKey: '',
  openaiBaseUrl: READER_AI_RELAY_URL,
  openaiModel: 'gpt-4o-mini-tts',
  openaiChatModel: 'deepseek-v4.1-flash',
  openaiVoice: 'nova',
  voicevoxUrl: 'http://127.0.0.1:50021',
  voicevoxSpeakerId: 3,
};

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function loadAiTtsSettings(): AiTtsSettings {
  try {
    const raw = localStorage.getItem(AI_TTS_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_AI_TTS_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AiTtsSettings>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_AI_TTS_SETTINGS };
    }
    const provider: AiTtsProvider =
      parsed.provider === 'gemini' ||
      parsed.provider === 'openai' ||
      parsed.provider === 'voicevox'
        ? parsed.provider
        : 'browser';
    const geminiModel =
      parsed.geminiModel === 'gemini-2.5-pro-preview-tts'
        ? 'gemini-2.5-pro-preview-tts'
        : 'gemini-2.5-flash-preview-tts';
    const parsedGeminiKey =
      typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '';
    const parsedOpenAiKey =
      typeof parsed.openaiApiKey === 'string' ? parsed.openaiApiKey : '';
    const parsedBaseUrl =
      typeof parsed.openaiBaseUrl === 'string' ? parsed.openaiBaseUrl.trim() : '';
    // Settings lama yang belum pernah diisi key/base URL diarahkan otomatis
    // ke mode AI Gratis (relay OpenCode Go, model step-5) tanpa API key.
    const isUnconfiguredLegacy =
      !parsedGeminiKey.trim() &&
      !parsedOpenAiKey.trim() &&
      (!parsedBaseUrl ||
        parsedBaseUrl.replace(/\/+$/, '') === 'https://api.openai.com/v1');
    const aiTextProvider: AiTextProvider = isUnconfiguredLegacy
      ? 'openai'
      : parsed.aiTextProvider === 'openai'
        ? 'openai'
        : parsed.aiTextProvider === 'gemini'
          ? 'gemini'
          : provider === 'openai' &&
              parsedOpenAiKey.trim() &&
              !parsedGeminiKey.trim()
            ? 'openai'
            : 'gemini';
    return {
      provider,
      aiTextProvider,
      rate: clampNum(parsed.rate, DEFAULT_AI_TTS_SETTINGS.rate, 0.6, 2.0),
      volume: clampNum(parsed.volume, DEFAULT_AI_TTS_SETTINGS.volume, 0, 1),
      autoAdvance:
        typeof parsed.autoAdvance === 'boolean'
          ? parsed.autoAdvance
          : DEFAULT_AI_TTS_SETTINGS.autoAdvance,
      browserVoiceURI:
        typeof parsed.browserVoiceURI === 'string' ? parsed.browserVoiceURI : '',
      geminiApiKey: parsedGeminiKey,
      geminiModel,
      geminiTextModel:
        typeof parsed.geminiTextModel === 'string' &&
        parsed.geminiTextModel.trim()
          ? parsed.geminiTextModel.trim()
          : DEFAULT_AI_TTS_SETTINGS.geminiTextModel,
      geminiVoice:
        typeof parsed.geminiVoice === 'string' && parsed.geminiVoice.trim()
          ? parsed.geminiVoice.trim()
          : DEFAULT_AI_TTS_SETTINGS.geminiVoice,
      geminiStylePrompt:
        typeof parsed.geminiStylePrompt === 'string'
          ? parsed.geminiStylePrompt
          : DEFAULT_AI_TTS_SETTINGS.geminiStylePrompt,
      openaiApiKey: parsedOpenAiKey,
      openaiBaseUrl:
        isUnconfiguredLegacy ||
        isLegacySupabaseRelayUrl(parsedBaseUrl)
          ? READER_AI_RELAY_URL
          : parsedBaseUrl || DEFAULT_AI_TTS_SETTINGS.openaiBaseUrl,
      openaiModel:
        typeof parsed.openaiModel === 'string' && parsed.openaiModel.trim()
          ? parsed.openaiModel.trim()
          : DEFAULT_AI_TTS_SETTINGS.openaiModel,
      openaiChatModel: isUnconfiguredLegacy
        ? 'deepseek-v4.1-flash'
        : isPhiliaAiRelayBaseUrl(parsedBaseUrl) &&
            !parsedOpenAiKey.trim() &&
            (!parsed.openaiChatModel ||
              (parsed.openaiChatModel === 'step-5' ||
              parsed.openaiChatModel === 'subq-savant-1.4-free' ||
              parsed.openaiChatModel === 'deepseek-v4.1-flash'))
          ? 'deepseek-v4.1-flash'
          : typeof parsed.openaiChatModel === 'string' &&
            parsed.openaiChatModel.trim()
          ? parsed.openaiChatModel.trim()
          : DEFAULT_AI_TTS_SETTINGS.openaiChatModel,
      openaiVoice:
        typeof parsed.openaiVoice === 'string' && parsed.openaiVoice.trim()
          ? parsed.openaiVoice.trim()
          : DEFAULT_AI_TTS_SETTINGS.openaiVoice,
      voicevoxUrl:
        typeof parsed.voicevoxUrl === 'string' && parsed.voicevoxUrl.trim()
          ? parsed.voicevoxUrl.trim()
          : DEFAULT_AI_TTS_SETTINGS.voicevoxUrl,
      voicevoxSpeakerId: Math.max(
        0,
        Math.round(
          clampNum(
            parsed.voicevoxSpeakerId,
            DEFAULT_AI_TTS_SETTINGS.voicevoxSpeakerId,
            0,
            9999
          )
        )
      ),
    };
  } catch {
    return { ...DEFAULT_AI_TTS_SETTINGS };
  }
}

export function saveAiTtsSettings(settings: AiTtsSettings): void {
  try {
    const sanitized: AiTtsSettings = {
      ...settings,
      aiTextProvider: settings.aiTextProvider === 'openai' ? 'openai' : 'gemini',
      rate: clampNum(settings.rate, 1.0, 0.6, 2.0),
      volume: clampNum(settings.volume, 1.0, 0, 1),
      geminiApiKey: settings.geminiApiKey.trim(),
      geminiTextModel:
        settings.geminiTextModel.trim() || DEFAULT_AI_TTS_SETTINGS.geminiTextModel,
      openaiApiKey: settings.openaiApiKey.trim(),
      openaiBaseUrl:
        settings.openaiBaseUrl.trim() || DEFAULT_AI_TTS_SETTINGS.openaiBaseUrl,
      openaiModel:
        settings.openaiModel.trim() || DEFAULT_AI_TTS_SETTINGS.openaiModel,
      openaiChatModel:
        settings.openaiChatModel.trim() || DEFAULT_AI_TTS_SETTINGS.openaiChatModel,
      voicevoxUrl:
        settings.voicevoxUrl.trim() || DEFAULT_AI_TTS_SETTINGS.voicevoxUrl,
      voicevoxSpeakerId: Math.max(0, Math.round(settings.voicevoxSpeakerId || 0)),
    };
    localStorage.setItem(AI_TTS_SETTINGS_KEY, JSON.stringify(sanitized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent(PHILIA_AI_SETTINGS_UPDATED_EVENT, { detail: sanitized })
      );
    }
  } catch {
    // ignore storage quota errors
  }
}

function openAudiobookDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser ini tidak mendukung IndexedDB.'));
      return;
    }
    const req = indexedDB.open(AUDIOBOOK_DB_NAME, AUDIOBOOK_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUDIOBOOK_STORE_NAME)) {
        const store = db.createObjectStore(AUDIOBOOK_STORE_NAME, {
          keyPath: 'id',
        });
        store.createIndex('by_storageKey', 'storageKey', { unique: false });
      }
      if (!db.objectStoreNames.contains(AUDIOBOOK_SUBTITLE_STORE_NAME)) {
        db.createObjectStore(AUDIOBOOK_SUBTITLE_STORE_NAME, {
          keyPath: 'key',
        });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Gagal membuka database audiobook.'));
  });
}

export async function listNovelAudiobookTracks(
  storageKey: string
): Promise<StoredAudiobookTrack[]> {
  if (!storageKey) return [];
  try {
    const db = await openAudiobookDb();
    const list = await new Promise<StoredAudiobookTrack[]>((resolve, reject) => {
      const tx = db.transaction(AUDIOBOOK_STORE_NAME, 'readonly');
      const idx = tx.objectStore(AUDIOBOOK_STORE_NAME).index('by_storageKey');
      const req = idx.getAll(IDBKeyRange.only(storageKey));
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredAudiobookTrack[]) ?? []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Gagal memuat daftar audiobook.'));
      };
    });
    return list.sort((a, b) => a.order - b.order || a.addedAt - b.addedAt);
  } catch {
    return [];
  }
}

function isSupportedAudioFile(file: File): boolean {
  if (file.type && file.type.startsWith('audio/')) return true;
  return /\.(mp3|m4b|m4a|wav|ogg|opus|aac|webm)$/i.test(file.name);
}

export async function addNovelAudiobookFiles(
  storageKey: string,
  files: FileList | File[]
): Promise<StoredAudiobookTrack[]> {
  const incoming = Array.from(files).filter(isSupportedAudioFile);
  if (incoming.length === 0) {
    throw new Error(
      'Pilih file audio yang valid (.mp3, .m4b, .m4a, .wav, .ogg, .opus, .aac, .webm).'
    );
  }
  incoming.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  );

  const existing = await listNovelAudiobookTracks(storageKey);
  const maxOrder = existing.reduce((m, t) => Math.max(m, t.order), -1);
  const now = Date.now();

  const db = await openAudiobookDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUDIOBOOK_STORE_NAME, 'readwrite');
    const store = tx.objectStore(AUDIOBOOK_STORE_NAME);
    incoming.forEach((file, i) => {
      const track: StoredAudiobookTrack = {
        id: `ab-${now}-${i}-${Math.random().toString(36).slice(2, 7)}`,
        storageKey,
        name: file.name,
        kind: 'blob',
        blob: file,
        mimeType: file.type || 'audio/mpeg',
        sizeBytes: file.size,
        order: maxOrder + 1 + i,
        addedAt: now + i,
      };
      store.put(track);
    });
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan file audiobook.'));
    };
  });

  return listNovelAudiobookTracks(storageKey);
}

export async function addNovelAudiobookUrl(
  storageKey: string,
  url: string,
  title?: string
): Promise<StoredAudiobookTrack[]> {
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Masukkan URL audio yang diawali http:// atau https://');
  }
  const existing = await listNovelAudiobookTracks(storageKey);
  const maxOrder = existing.reduce((m, t) => Math.max(m, t.order), -1);
  const now = Date.now();

  let derivedName = title?.trim() || '';
  if (!derivedName) {
    try {
      const u = new URL(trimmed);
      const lastSeg = decodeURIComponent(
        u.pathname.split('/').filter(Boolean).pop() || ''
      );
      derivedName = lastSeg || u.hostname;
    } catch {
      derivedName = 'Audio URL';
    }
  }

  const db = await openAudiobookDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUDIOBOOK_STORE_NAME, 'readwrite');
    const track: StoredAudiobookTrack = {
      id: `ab-url-${now}-${Math.random().toString(36).slice(2, 7)}`,
      storageKey,
      name: derivedName,
      kind: 'url',
      url: trimmed,
      order: maxOrder + 1,
      addedAt: now,
    };
    tx.objectStore(AUDIOBOOK_STORE_NAME).put(track);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Gagal menyimpan URL audiobook.'));
    };
  });

  return listNovelAudiobookTracks(storageKey);
}

export async function deleteNovelAudiobookTrack(
  storageKey: string,
  trackId: string
): Promise<StoredAudiobookTrack[]> {
  try {
    const db = await openAudiobookDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIOBOOK_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIOBOOK_STORE_NAME).delete(trackId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Gagal menghapus track audiobook.'));
      };
    });
  } catch {
    // ignore delete error
  }
  void deleteTrackSubtitlesIdb(storageKey, trackId);
  return listNovelAudiobookTracks(storageKey);
}

export async function saveTrackSubtitlesIdb<T>(
  storageKey: string,
  trackId: string,
  cues: T[]
): Promise<void> {
  if (!storageKey || !trackId) return;
  try {
    const db = await openAudiobookDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIOBOOK_SUBTITLE_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIOBOOK_SUBTITLE_STORE_NAME).put({
        key: `${storageKey}::${trackId}`,
        storageKey,
        trackId,
        cues,
        updatedAt: Date.now(),
      });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Gagal menyimpan subtitle audiobook.'));
      };
    });
  } catch {
    // ignore IDB write error
  }
}

export async function loadTrackSubtitlesIdb<T>(
  storageKey: string,
  trackId: string
): Promise<T[]> {
  if (!storageKey || !trackId) return [];
  try {
    const db = await openAudiobookDb();
    const cues = await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(AUDIOBOOK_SUBTITLE_STORE_NAME, 'readonly');
      const req = tx
        .objectStore(AUDIOBOOK_SUBTITLE_STORE_NAME)
        .get(`${storageKey}::${trackId}`);
      req.onsuccess = () => {
        db.close();
        const row = req.result as { cues?: T[] } | undefined;
        resolve(Array.isArray(row?.cues) ? row.cues : []);
      };
      req.onerror = () => {
        db.close();
        reject(req.error ?? new Error('Gagal memuat subtitle audiobook.'));
      };
    });
    return cues;
  } catch {
    return [];
  }
}

export async function deleteTrackSubtitlesIdb(
  storageKey: string,
  trackId: string
): Promise<void> {
  if (!storageKey || !trackId) return;
  try {
    const db = await openAudiobookDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIOBOOK_SUBTITLE_STORE_NAME, 'readwrite');
      tx.objectStore(AUDIOBOOK_SUBTITLE_STORE_NAME).delete(
        `${storageKey}::${trackId}`
      );
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Gagal menghapus subtitle audiobook.'));
      };
    });
  } catch {
    // ignore IDB delete error
  }
}

export function loadAudiobookPlaybackState(
  storageKey: string
): AudiobookPlaybackState | null {
  if (!storageKey) return null;
  try {
    const raw = localStorage.getItem(AUDIOBOOK_STATE_KEY);
    if (!raw) return null;
    const all = JSON.parse(raw) as Record<string, Partial<AudiobookPlaybackState>>;
    const entry = all?.[storageKey];
    if (!entry || typeof entry.trackId !== 'string') return null;
    return {
      trackId: entry.trackId,
      currentTimeSec: clampNum(entry.currentTimeSec, 0, 0, 864000),
      playbackRate: clampNum(entry.playbackRate, 1.0, 0.5, 3.0),
      volume: clampNum(entry.volume, 1.0, 0, 1),
      updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function saveAudiobookPlaybackState(
  storageKey: string,
  state: AudiobookPlaybackState
): void {
  if (!storageKey) return;
  try {
    const raw = localStorage.getItem(AUDIOBOOK_STATE_KEY);
    const all: Record<string, AudiobookPlaybackState> = raw
      ? (JSON.parse(raw) as Record<string, AudiobookPlaybackState>)
      : {};
    all[storageKey] = {
      ...state,
      currentTimeSec: Math.max(0, state.currentTimeSec || 0),
      playbackRate: clampNum(state.playbackRate, 1.0, 0.5, 3.0),
      volume: clampNum(state.volume, 1.0, 0, 1),
      updatedAt: state.updatedAt || Date.now(),
    };
    localStorage.setItem(AUDIOBOOK_STATE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export function extractSpeakableJapaneseText(html: string): string {
  if (!html || !html.trim()) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.body;
  if (!root) return '';
  root.querySelectorAll('rt, rp, script, style').forEach((n) => n.remove());
  return (root.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function splitLongJapaneseTextForTts(
  text: string,
  maxLen = 220
): string[] {
  const clean = text.replace(/\r/g, '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const segments = clean
    .split(/(?<=[。！？!?」』\n])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buf = '';
  for (const seg of segments) {
    if (seg.length > maxLen) {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      // Hard-slice abnormally long clause without sentence punctuation
      for (let i = 0; i < seg.length; i += maxLen) {
        chunks.push(seg.slice(i, i + maxLen));
      }
      continue;
    }
    if (!buf) {
      buf = seg;
    } else if (buf.length + seg.length <= maxLen) {
      buf += seg;
    } else {
      chunks.push(buf);
      buf = seg;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

export function listJapaneseBrowserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  const voices = window.speechSynthesis.getVoices() ?? [];
  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const lang = v.lang.toLowerCase();
    const name = v.name.toLowerCase();
    let score = 0;
    if (lang.startsWith('ja')) score += 100;
    if (name.includes('natural')) score += 50;
    if (name.includes('online')) score += 40;
    if (name.includes('google')) score += 30;
    if (
      name.includes('nanami') ||
      name.includes('keita') ||
      name.includes('kyoko') ||
      name.includes('otoya') ||
      name.includes('haruka') ||
      name.includes('ayumi')
    ) {
      score += 20;
    }
    if (v.localService) score += 5;
    return score;
  };
  const jaVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('ja'));
  const pool = jaVoices.length > 0 ? jaVoices : voices;
  return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a));
}

export function pcm16MonoToWavBlob(
  pcmBytes: Uint8Array,
  sampleRate = 24000
): Blob {
  const byteLength = pcmBytes.byteLength;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + byteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate = sampleRate * channels * bytesPerSample
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, byteLength, true);

  const safePcm = new Uint8Array(pcmBytes.byteLength);
  safePcm.set(pcmBytes);
  return new Blob([header, safePcm], { type: 'audio/wav' });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

type VoicevoxAgentResult = {
  ok?: boolean;
  audioBase64?: string;
  error?: string;
  speakers?: Array<{ name: string; styles?: Array<{ id: number; name: string }> }>;
} | null;

async function synthesizeVoicevoxViaAgent(
  text: string,
  speaker: number,
  speedScale: number
): Promise<Blob> {
  const base = (loadCompanionSettings().url || 'http://127.0.0.1:41937').replace(
    /\/+$/,
    ''
  );
  const endpoint = `${base}/voicevox-tts`;
  const body = JSON.stringify({ text, speaker, speedScale });
  const headers = { 'Content-Type': 'application/json' };

  let payload: VoicevoxAgentResult = null;
  try {
    const res = await fetch(endpoint, { method: 'POST', headers, body });
    payload = (await res.json()) as VoicevoxAgentResult;
  } catch {
    const bridged = await bridgeFetch(
      endpoint,
      { method: 'POST', headers, body },
      30000
    );
    if (!bridged || !bridged.ok) {
      throw new Error(
        'VOICEVOX tidak bisa dihubungi dari browser. Pastikan aplikasi VOICEVOX terbuka dan agent Philia berjalan.'
      );
    }
    try {
      payload = JSON.parse(bridged.text ?? '{}') as VoicevoxAgentResult;
    } catch {
      payload = null;
    }
  }

  if (!payload?.ok || !payload.audioBase64) {
    throw new Error(
      payload?.error ||
        'VOICEVOX gagal membuat suara. Pastikan aplikasi VOICEVOX terbuka.'
    );
  }

  const binary = atob(payload.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: 'audio/wav' });
}

export async function synthesizeAiSpeechBlob(
  text: string,
  settings: AiTtsSettings,
  signal?: AbortSignal
): Promise<Blob> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('Teks kosong untuk dibacakan.');
  }

  if (settings.provider === 'gemini') {
    const apiKey = settings.geminiApiKey.trim();
    if (!apiKey) {
      throw new Error(
        'API Key Gemini belum diisi. Masukkan API Key di pengaturan AI Narator.'
      );
    }
    const promptPrefix = settings.geminiStylePrompt.trim();
    const spokenInput = promptPrefix
      ? `${promptPrefix}:\n\n${cleanText}`
      : cleanText;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${settings.geminiModel}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: spokenInput }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: settings.geminiVoice || 'Kore',
              },
            },
          },
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (res.status === 401 || res.status === 403) {
        throw new Error('API Key Gemini tidak valid atau akses ditolak.');
      }
      if (res.status === 429) {
        throw new Error(
          'Kuota / rate limit Gemini TTS habis sementara. Coba jeda sebentar atau pakai Browser TTS.'
        );
      }
      throw new Error(
        `Gagal memanggil Gemini TTS (HTTP ${res.status}): ${errBody.slice(0, 120)}`
      );
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{
            inlineData?: { mimeType?: string; data?: string };
          }>;
        };
      }>;
    };

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const inline = parts.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      throw new Error('Gemini TTS tidak mengembalikan data audio.');
    }

    const bytes = base64ToUint8Array(inline.data);
    const mime = (inline.mimeType ?? '').toLowerCase();
    if (
      mime.includes('audio/mpeg') ||
      mime.includes('audio/mp3') ||
      mime.includes('audio/wav') ||
      mime.includes('audio/ogg') ||
      mime.includes('audio/webm')
    ) {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      return new Blob([copy], { type: inline.mimeType || 'audio/wav' });
    }
    const rateMatch = mime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
    return pcm16MonoToWavBlob(bytes, sampleRate);
  }

  if (settings.provider === 'openai') {
    const baseUrl = (
      settings.openaiBaseUrl.trim() || 'https://api.openai.com/v1'
    ).replace(/\/+$/, '');
    const apiKey = settings.openaiApiKey.trim();
    const isOfficialOpenAi = baseUrl.includes('api.openai.com');
    if (isOfficialOpenAi && !apiKey) {
      throw new Error(
        'API Key OpenAI belum diisi. Masukkan API Key atau gunakan endpoint lokal (seperti Kokoro-FastAPI).'
      );
    }
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetch(`${baseUrl}/audio/speech`, {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify({
        model: settings.openaiModel || 'gpt-4o-mini-tts',
        voice: settings.openaiVoice || 'nova',
        input: cleanText,
        speed: clampNum(settings.rate, 1.0, 0.25, 4.0),
        response_format: 'mp3',
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (res.status === 401 || res.status === 403) {
        throw new Error('API Key OpenAI TTS tidak valid.');
      }
      if (res.status === 429) {
        throw new Error('Rate limit / saldo OpenAI TTS tidak mencukupi.');
      }
      throw new Error(
        `Gagal memanggil OpenAI TTS (HTTP ${res.status}): ${errBody.slice(0, 120)}`
      );
    }

    return res.blob();
  }

  if (settings.provider === 'voicevox') {
    const baseUrl = (
      settings.voicevoxUrl.trim() || 'http://127.0.0.1:50021'
    ).replace(/\/+$/, '');
    const speaker = Math.max(0, Math.round(settings.voicevoxSpeakerId || 0));
    const speedScale = clampNum(settings.rate, 1.0, 0.5, 2.0);

    try {
      const queryRes = await fetch(
        `${baseUrl}/audio_query?text=${encodeURIComponent(cleanText)}&speaker=${speaker}`,
        { method: 'POST', signal }
      );
      if (!queryRes.ok) {
        throw new Error(`VOICEVOX audio_query gagal (HTTP ${queryRes.status}).`);
      }
      const queryJson = (await queryRes.json()) as Record<string, unknown>;
      queryJson.speedScale = speedScale;

      const synthRes = await fetch(`${baseUrl}/synthesis?speaker=${speaker}`, {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(queryJson),
      });
      if (!synthRes.ok) {
        throw new Error(`VOICEVOX synthesis gagal (HTTP ${synthRes.status}).`);
      }
      return synthRes.blob();
    } catch {
      // Browser bisa memblokir akses langsung (CORS / Local Network Access).
      // Fallback: minta agent lokal yang mem-proxy ke VOICEVOX.
      return synthesizeVoicevoxViaAgent(cleanText, speaker, speedScale);
    }
  }

  throw new Error('Provider TTS ini menggunakan SpeechSynthesis bawaan browser.');
}

async function fetchVoicevoxSpeakersViaAgent(cleanUrl: string): Promise<
  Array<{ name: string; styles?: Array<{ id: number; name: string }> }> | null
> {
  const base = (loadCompanionSettings().url || 'http://127.0.0.1:41937').replace(
    /\/+$/,
    ''
  );
  const endpoint = `${base}/voicevox-speakers?baseUrl=${encodeURIComponent(cleanUrl)}`;
  let payload: VoicevoxAgentResult = null;
  try {
    const res = await fetch(endpoint);
    payload = (await res.json()) as VoicevoxAgentResult;
  } catch {
    const bridged = await bridgeFetch(endpoint, undefined, 20000);
    if (!bridged || !bridged.ok) return null;
    try {
      payload = JSON.parse(bridged.text ?? '{}') as VoicevoxAgentResult;
    } catch {
      return null;
    }
  }
  return payload?.ok && Array.isArray(payload.speakers)
    ? payload.speakers
    : null;
}

export async function fetchVoicevoxSpeakers(
  baseUrl: string
): Promise<Array<{ id: number; label: string }>> {
  const cleanUrl = (baseUrl.trim() || 'http://127.0.0.1:50021').replace(
    /\/+$/,
    ''
  );
  let speakers: Array<{
    name: string;
    styles?: Array<{ id: number; name: string }>;
  }> | null = null;

  try {
    const res = await fetch(`${cleanUrl}/speakers`);
    if (!res.ok) {
      throw new Error(`Gagal memuat speaker VOICEVOX (HTTP ${res.status}).`);
    }
    speakers = (await res.json()) as typeof speakers;
  } catch {
    speakers = await fetchVoicevoxSpeakersViaAgent(cleanUrl);
  }

  if (!speakers) {
    throw new Error(
      'Gagal memuat speaker VOICEVOX. Pastikan aplikasi VOICEVOX terbuka.'
    );
  }
  const flattened: Array<{ id: number; label: string }> = [];
  for (const sp of speakers) {
    for (const st of sp.styles ?? []) {
      flattened.push({
        id: st.id,
        label: `${sp.name} (${st.name})`,
      });
    }
  }
  return flattened;
}

export interface AiTutorMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type AiTutorQuickMode =
  | 'explain'
  | 'vocab'
  | 'grammar'
  | 'examples'
  | 'followup';

export interface AiTutorRequestParams {
  sentence: string;
  contextParagraph?: string;
  bookTitle?: string;
  mode?: AiTutorQuickMode;
  userQuestion?: string;
  history?: AiTutorMessage[];
  settings: AiTtsSettings;
  signal?: AbortSignal;
  onChunk?: (accumulatedText: string, modelUsed: string) => void;
}

export interface AiTutorResult {
  reply: string;
  provider: AiTextProvider;
  providerLabel: string;
  modelUsed: string;
}

export class AiTutorError extends Error {
  status?: number;
  isAuthError: boolean;
  isQuotaError: boolean;

  constructor(
    message: string,
    opts?: { status?: number; isAuthError?: boolean; isQuotaError?: boolean }
  ) {
    super(message);
    this.name = 'AiTutorError';
    this.status = opts?.status;
    this.isAuthError = Boolean(opts?.isAuthError);
    this.isQuotaError = Boolean(opts?.isQuotaError);
  }
}

export function isLocalOpenAiEndpoint(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl.trim());
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1' ||
      parsed.hostname.endsWith('.local')
    );
  } catch {
    return false;
  }
}

/** Base URL OpenCode (opencode.ai/zen/...) yang belum diarahkan ke relay/proxy. */
export function isDirectOpenCodeBaseUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl.trim());
    return (
      /(^|\.)opencode\.ai$/i.test(parsed.hostname) &&
      /^\/zen(\/|$)/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

function isLegacySupabaseRelayUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl.trim());
    return (
      /(^|\.)supabase\.co$/i.test(parsed.hostname) &&
      parsed.pathname.replace(/\/+$/, '') === '/functions/v1/reader-ai'
    );
  } catch {
    return false;
  }
}

/** Relay Supabase Edge Function milik Philia (self-hosted maupun legacy supabase.co). */
export function isPhiliaAiRelayBaseUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl.trim());
    if (parsed.pathname.replace(/\/+$/, '') !== '/functions/v1/reader-ai') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    let supabaseHost = '';
    try {
      supabaseHost = new URL(SUPABASE_URL).hostname.toLowerCase();
    } catch {
      supabaseHost = '';
    }
    return (
      (Boolean(supabaseHost) && host === supabaseHost) ||
      /(^|\.)philiatracker\.my\.id$/i.test(host) ||
      /(^|\.)supabase\.co$/i.test(host)
    );
  } catch {
    return false;
  }
}

/** Ambil access token Supabase aktif; refresh otomatis bila hampir kedaluwarsa atau forceRefresh. */
export async function getFreshPhiliaAccessToken(
  forceRefresh = false
): Promise<string> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData.session;
    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = typeof session?.expires_at === 'number' ? session.expires_at : 0;
    const expiringSoon = Boolean(expiresAt && expiresAt - nowSec <= 60);
    const shouldRefresh =
      forceRefresh ||
      (!session?.access_token && Boolean(session?.refresh_token)) ||
      (expiringSoon && Boolean(session?.refresh_token));
    if (shouldRefresh) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed.session?.access_token) {
        return refreshed.session.access_token;
      }
    }
    return session?.access_token ?? '';
  } catch {
    return '';
  }
}

/** Proxy lokal lama OpenCode Go di 127.0.0.1:41938. */
export function isLocalOpenCodeProxyUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl.trim());
    return (
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') &&
      parsed.port === '41938' &&
      /^\/zen\/go(\/|$)/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

/** Mode OpenCode Go: URL langsung, relay Supabase, atau proxy lokal lama. */
export function isOpenCodeGoBaseUrl(baseUrl: string): boolean {
  if (isPhiliaAiRelayBaseUrl(baseUrl) || isLocalOpenCodeProxyUrl(baseUrl)) {
    return true;
  }
  try {
    const parsed = new URL(baseUrl.trim());
    const isOpencode = /(^|\.)opencode\.ai$/i.test(parsed.hostname);
    return isOpencode && /^\/zen\/go(\/|$)/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function hasAiTextKey(settings: AiTtsSettings): boolean {
  return Boolean(
    settings.geminiApiKey.trim() ||
      settings.openaiApiKey.trim() ||
      isLocalOpenAiEndpoint(settings.openaiBaseUrl) ||
      isDirectOpenCodeBaseUrl(settings.openaiBaseUrl) ||
      isPhiliaAiRelayBaseUrl(settings.openaiBaseUrl)
  );
}

export function resolveActiveAiTextProvider(
  settings: AiTtsSettings
): AiTextProvider | null {
  const hasGemini = Boolean(settings.geminiApiKey.trim());
  const hasOpenAi = Boolean(
    settings.openaiApiKey.trim() ||
      isLocalOpenAiEndpoint(settings.openaiBaseUrl) ||
      isDirectOpenCodeBaseUrl(settings.openaiBaseUrl) ||
      isPhiliaAiRelayBaseUrl(settings.openaiBaseUrl)
  );
  if (!hasGemini && !hasOpenAi) return null;
  if (settings.aiTextProvider === 'openai' && hasOpenAi) return 'openai';
  if (settings.aiTextProvider === 'gemini' && hasGemini) return 'gemini';
  return hasGemini ? 'gemini' : 'openai';
}

function buildAiTutorSystemPrompt(bookTitle?: string): string {
  const titleHint = bookTitle?.trim()
    ? `Novel: "${bookTitle.trim()}". `
    : '';
  return `${titleHint}Kamu tutor bahasa Jepang ahli untuk pembaca light novel (semua level N5–N1). Jelaskan secara LENGKAP, jelas, dan mendalam dalam Bahasa Indonesia langsung ke inti tanpa basa-basi pembuka/penutup. Gunakan Markdown rapi (\`##\` untuk judul bagian, **tebal**, \`kata\`, bullet) agar nyaman dibaca di panel samping. WAJIB: setiap kali menulis kata/kanji Jepang penting di penjelasan, sertakan cara baca hiragana dalam tanda kurung agar mudah dibaca (contoh: 初対面（しょたいめん）, 何だろう（なんだろう）).`;
}

function buildAiTutorUserPrompt(params: {
  sentence: string;
  contextParagraph?: string;
  mode?: AiTutorQuickMode;
  userQuestion?: string;
}): string {
  const clean = params.sentence.trim();
  const contextClean = (params.contextParagraph ?? '').trim();
  const contextBlock =
    contextClean && contextClean !== clean && contextClean.length > clean.length
      ? `\nKonteks paragraf: 「${contextClean.slice(0, 420)}」`
      : '';

  if (params.userQuestion?.trim()) {
    return `Kutipan novel: 「${clean}」${contextBlock}\n\nPertanyaan: ${params.userQuestion.trim()}\nJawab lengkap, jelas, dan akurat dalam Bahasa Indonesia (sertakan bacaan hiragana untuk kanji sulit).`;
  }

  return `Jelaskan kutipan novel Jepang ini secara **LENGKAP** dalam satu jawaban utuh: 「${clean}」${contextBlock}

Susun dengan bagian berikut (gunakan heading \`##\` dan jangan ada yang dipotong atau dilewati):
## 1. Cara Baca & Arti Natural
- **Bacaan:** tulis seluruh kalimat ini dengan hiragana + spasi antar frasa agar kanji mudah dibaca
- **Arti:** terjemahan Bahasa Indonesia yang luwes sesuai konteks cerita
## 2. Nuansa & Nada Bicara
- Emosi, sikap pembicara, tingkat kesopanan/gaya bahasa, dan maksud tersirat kalimat (sertakan hiragana untuk kanji yang dikutip)
## 3. Bedah Kosakata & Kanji
Daftar kata, kanji, dan ungkapan penting yang muncul:
- **Kata（hiragana）** [jenis kata] — arti pas di kalimat ini + catatan nuansa bila perlu
## 4. Tata Bahasa & Struktur Kalimat
- Bedah partikel, perubahan bentuk kata kerja/sifat, dan pola tata bahasa (sebut level JLPT N5–N1 bila relevan)
- Jelaskan singkat bagaimana bagian-bagian kalimat tersambung jadi satu makna utuh
## 5. Contoh Kalimat Serupa
Buat 2–3 contoh kalimat Jepang baru yang memakai pola/ungkapan kunci dari kutipan ini (sertakan bacaan hiragana lengkap dan arti Bahasa Indonesia natural).`;
}

async function aiFetchWithNetworkError(
  url: string,
  init: RequestInit,
  providerLabel: string
): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    if (err instanceof AiTutorError) throw err;
    const raw = err instanceof Error ? err.message : String(err ?? '');
    if (
      !/failed to fetch|networkerror|load failed|network request failed|fetch failed/i.test(
        raw
      )
    ) {
      throw err;
    }

    let host = '';
    let pathname = '';
    let protocol = '';
    try {
      const parsed = new URL(url);
      host = parsed.hostname;
      pathname = parsed.pathname;
      protocol = parsed.protocol;
    } catch {
      // URL tidak valid ditangani saat validasi Base URL.
    }

    const isOpenCodeZen =
      /(^|\.)opencode\.ai$/i.test(host) && /^\/zen(\/|$)/i.test(pathname);
    if (isOpenCodeZen) {
      throw new AiTutorError(
        'Endpoint OpenCode (opencode.ai/zen) tidak bisa dipanggil langsung dari browser: preflight CORS-nya ditolak dan server mewajibkan sesi OpenCode. Jalankan proxy lokal OpenCode Go di PC ini ("systemctl --user start opencode-go-proxy" atau "node scripts/opencode-go-proxy.mjs"), lalu klik "Coba Lagi".',
        { isAuthError: true }
      );
    }

    const isLocalOpenCodeProxy =
      (host === '127.0.0.1' || host === 'localhost') &&
      url.includes(':41938/');
    if (isLocalOpenCodeProxy) {
      throw new AiTutorError(
        'Proxy lokal OpenCode Go (127.0.0.1:41938) tidak bisa dihubungi. Pastikan service-nya jalan ("systemctl --user status opencode-go-proxy") DAN izinkan akses jaringan lokal/loopback untuk situs ini saat Brave menampilkan prompt izin (klik "Izinkan"/Allow; cek juga ikon situs di address bar), lalu klik "Coba Lagi".'
      );
    }

    const isMixedContent =
      typeof window !== 'undefined' &&
      window.location.protocol === 'https:' &&
      protocol === 'http:';
    if (isMixedContent) {
      throw new AiTutorError(
        `Base URL ${host || url} memakai http:// padahal halaman ini https://. Browser memblokir mixed content (Failed to fetch). Gunakan https:// atau endpoint lokal dari perangkat yang sama.`
      );
    }

    throw new AiTutorError(
      `Gagal terhubung ke ${providerLabel}${host ? ` (${host})` : ''}: "${raw}". Penyebab umum: tidak ada koneksi internet, Base URL salah, atau endpoint menolak CORS dari browser. Buka "Ubah / Cek API Key" lalu gunakan Google Gemini (API Key gratis) atau endpoint OpenAI/Groq/DeepSeek.`
    );
  }
}

async function readApiErrorMessage(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: { message?: string; status?: string; code?: string | number };
      message?: string;
    };
    const msg = data?.error?.message || data?.message || '';
    return typeof msg === 'string' ? msg.trim() : '';
  } catch {
    return '';
  }
}

function looksLikeInvalidApiKey(status: number, detail: string): boolean {
  if (status === 401 || status === 403) return true;
  return /api[_\s-]?key.*(invalid|not valid|expired|missing|incorrect|denied)|invalid[_\s-]?api[_\s-]?key|incorrect api key|unauthorized/i.test(
    detail
  );
}

const GEMINI_FALLBACK_SEED_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.5-flash',
  'gemini-flash-latest',
  'gemini-2.5-flash',
] as const;

const GEMINI_EXCLUDED_MODEL_RE =
  /(embedding|imagen|veo|tts|audio|aqa|robotics|computer-use|deep-research|nano-banana|learnlm|vision|bisection|tuning)/i;

const discoveredGeminiModelsCache = new Map<
  string,
  { models: string[]; fetchedAt: number }
>();

function scoreGeminiModelId(id: string): number {
  const lower = id.toLowerCase();
  if (!lower.includes('gemini')) return 10;
  let score = 100;

  // Prefer higher semantic version (e.g., gemini-3.8-flash > gemini-3.5-flash > gemini-2.5-flash)
  const verMatch = /gemini-(\d+)(?:\.(\d+))?/i.exec(lower);
  if (verMatch) {
    const major = Number(verMatch[1]) || 0;
    const minor = Number(verMatch[2] ?? '0') || 0;
    score += major * 100 + minor * 10;
  } else if (lower.includes('flash-latest')) {
    score += 360;
  } else if (lower.includes('pro-latest')) {
    score += 320;
  }

  // Prefer fast Flash models for snappy interactive novel reading
  if (lower.includes('flash') && !lower.includes('lite')) {
    score += 60;
  } else if (lower.includes('flash-lite')) {
    score += 45;
  } else if (lower.includes('pro')) {
    score += 30;
  }

  if (lower.includes('latest')) score += 15;
  if (lower.includes('preview')) score -= 8;
  if (lower.includes('exp') || lower.includes('experimental')) score -= 18;
  if (lower.includes('thinking')) score -= 12;
  if (lower.includes('image')) score -= 90;

  return score;
}

function extractSuggestedGeminiModels(
  detail: string,
  failedModelId: string
): string[] {
  const found: string[] = [];
  const re = /models\/([a-z0-9._-]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(detail)) !== null) {
    const candidate = m[1].replace(/[.,;:!?)]+$/, '');
    if (
      candidate &&
      candidate.toLowerCase() !== failedModelId.toLowerCase() &&
      !GEMINI_EXCLUDED_MODEL_RE.test(candidate) &&
      !found.includes(candidate)
    ) {
      found.push(candidate);
    }
  }
  return found;
}

export async function discoverAvailableGeminiModels(
  apiKey: string,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<string[]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return [];

  const cached = discoveredGeminiModelsCache.get(cleanKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < 10 * 60_000) {
    return cached.models;
  }

  const res = await aiFetchWithNetworkError(
    'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
    {
      method: 'GET',
      signal,
      headers: {
        'x-goog-api-key': cleanKey,
      },
    },
    'Gemini AI'
  );

  if (!res.ok) {
    const detail = await readApiErrorMessage(res);
    if (looksLikeInvalidApiKey(res.status, detail)) {
      throw new AiTutorError(
        'API Key Gemini tidak valid atau ditolak. Cek lagi kunci dari Google AI Studio.',
        { status: res.status, isAuthError: true }
      );
    }
    return [];
  }

  const json = (await res.json()) as {
    models?: Array<{
      name?: string;
      supportedGenerationMethods?: string[];
    }>;
  };

  const rawModels = (json.models ?? [])
    .filter((m) =>
      Array.isArray(m.supportedGenerationMethods)
        ? m.supportedGenerationMethods.includes('generateContent')
        : false
    )
    .map((m) => (m.name ?? '').replace(/^models\//i, '').trim())
    .filter(
      (id) =>
        Boolean(id) &&
        id.toLowerCase().includes('gemini') &&
        !GEMINI_EXCLUDED_MODEL_RE.test(id)
    );

  const uniqueSorted = Array.from(new Set(rawModels)).sort(
    (a, b) => scoreGeminiModelId(b) - scoreGeminiModelId(a)
  );

  discoveredGeminiModelsCache.set(cleanKey, {
    models: uniqueSorted,
    fetchedAt: Date.now(),
  });
  return uniqueSorted;
}

const modelsWithoutThinkingBudget = new Set<string>();

function extractGeminiCandidateText(json: {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
  }>;
}): string {
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text ?? '')
    .join('');
}

async function readGeminiResponseText(
  res: Response,
  modelId: string,
  onChunk?: (accumulatedText: string, modelUsed: string) => void
): Promise<string> {
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.body || ctype.includes('application/json')) {
    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    };
    const text = extractGeminiCandidateText(json).trim();
    if (text && onChunk) onChunk(text, modelId);
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const json = JSON.parse(payload) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const piece = extractGeminiCandidateText(json);
      if (piece) {
        accumulated += piece;
        if (onChunk) onChunk(accumulated, modelId);
      }
    } catch {
      // ignore partial SSE json frame
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      processLine(buffer.slice(0, nlIdx));
      buffer = buffer.slice(nlIdx + 1);
      nlIdx = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const tail of buffer.split('\n')) {
      processLine(tail);
    }
  }
  return accumulated.trim();
}

async function readOpenAiResponseText(
  res: Response,
  modelId: string,
  onChunk?: (accumulatedText: string, modelUsed: string) => void
): Promise<string> {
  const ctype = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.body || ctype.includes('application/json')) {
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json.choices?.[0]?.message?.content?.trim() ?? '';
    if (text && onChunk) onChunk(text, modelId);
    return text;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return;
    try {
      const json = JSON.parse(payload) as {
        choices?: Array<{
          delta?: { content?: string };
          message?: { content?: string };
        }>;
      };
      const piece =
        json.choices?.[0]?.delta?.content ??
        json.choices?.[0]?.message?.content ??
        '';
      if (piece) {
        accumulated += piece;
        if (onChunk) onChunk(accumulated, modelId);
      }
    } catch {
      // ignore partial SSE json frame
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nlIdx = buffer.indexOf('\n');
    while (nlIdx !== -1) {
      processLine(buffer.slice(0, nlIdx));
      buffer = buffer.slice(nlIdx + 1);
      nlIdx = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) {
    for (const tail of buffer.split('\n')) {
      processLine(tail);
    }
  }
  return accumulated.trim();
}

export async function askJapaneseAiTutor(
  params: AiTutorRequestParams
): Promise<AiTutorResult> {
  const clean = params.sentence.trim();
  if (!clean && !params.userQuestion?.trim()) {
    throw new AiTutorError('Tidak ada kalimat atau pertanyaan untuk dikirim ke AI.');
  }

  // Tanya AI selalu memakai relay OpenCode Go milik owner (tanpa API key user).
  const freeSettings: AiTtsSettings = {
    ...params.settings,
    aiTextProvider: 'openai',
    geminiApiKey: '',
    openaiApiKey: '',
    openaiBaseUrl: READER_AI_RELAY_URL,
    openaiChatModel: 'deepseek-v4.1-flash',
  };
  const activeProvider = resolveActiveAiTextProvider(freeSettings);
  if (!activeProvider) {
    throw new AiTutorError(
      'Masukkan API Key Google Gemini (gratis) atau OpenAI terlebih dahulu.',
      { isAuthError: true }
    );
  }

  const systemPrompt = buildAiTutorSystemPrompt(params.bookTitle);
  const currentPrompt = buildAiTutorUserPrompt({
    sentence: clean || params.userQuestion?.trim() || '',
    contextParagraph: params.contextParagraph,
    mode: params.mode,
    userQuestion: params.userQuestion,
  });

  const rawHistory = (params.history ?? []).filter(
    (m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim()
  );

  // Normalize multi-turn history so Gemini's strict alternating user/model rule
  // (starting with 'user') is always satisfied even when UI omits the initial user prompt bubble.
  const normalizedHistory: AiTutorMessage[] = [];
  if (rawHistory.length > 0 && rawHistory[0].role === 'assistant') {
    normalizedHistory.push({
      role: 'user',
      content: buildAiTutorUserPrompt({
        sentence: clean || params.userQuestion?.trim() || '',
        contextParagraph: params.contextParagraph,
        mode: 'explain',
      }),
    });
  }
  for (const m of rawHistory) {
    const prev = normalizedHistory[normalizedHistory.length - 1];
    if (prev && prev.role === m.role) {
      prev.content = `${prev.content}\n\n${m.content}`;
    } else {
      normalizedHistory.push({ role: m.role, content: m.content });
    }
  }

  if (activeProvider === 'gemini') {
    const geminiKey = freeSettings.geminiApiKey.trim();
    const rawPreferred = (freeSettings.geminiTextModel || 'auto').trim();
    const isAutoMode =
      !rawPreferred ||
      rawPreferred === 'auto' ||
      rawPreferred === 'gemini-2.0-flash';

    const queue: string[] = [];
    const tried = new Set<string>();
    const enqueue = (id: string) => {
      const cleanId = id.replace(/^models\//i, '').trim();
      if (!cleanId || tried.has(cleanId) || queue.includes(cleanId)) return;
      queue.push(cleanId);
    };

    let discoveredFetched = false;
    if (isAutoMode) {
      discoveredFetched = true;
      const discovered = await discoverAvailableGeminiModels(
        geminiKey,
        params.signal
      );
      discovered.forEach(enqueue);
      GEMINI_FALLBACK_SEED_MODELS.forEach(enqueue);
    } else {
      enqueue(rawPreferred);
    }

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> =
      normalizedHistory.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));
    if (contents.length > 0 && contents[contents.length - 1].role === 'user') {
      contents[contents.length - 1].parts[0].text += `\n\n${currentPrompt}`;
    } else {
      contents.push({ role: 'user', parts: [{ text: currentPrompt }] });
    }

    let lastErr: AiTutorError | null = null;
    let attempts = 0;

    while (queue.length > 0 && attempts < 6) {
      const modelId = queue.shift()!;
      if (tried.has(modelId)) continue;
      tried.add(modelId);
      attempts += 1;

      const useStreaming = Boolean(params.onChunk);
      const endpoint = useStreaming
        ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            modelId
          )}:streamGenerateContent?alt=sse`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            modelId
          )}:generateContent`;

      const sendGeminiFetch = (includeZeroThinking: boolean) =>
        aiFetchWithNetworkError(
          endpoint,
          {
            method: 'POST',
            signal: params.signal,
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: {
                temperature: 0.3,
                maxOutputTokens: 2048,
                ...(includeZeroThinking
                  ? { thinkingConfig: { thinkingBudget: 0 } }
                  : {}),
              },
            }),
          },
          'Gemini AI'
        );

      const tryZeroThinking = !modelsWithoutThinkingBudget.has(modelId);
      let res = await sendGeminiFetch(tryZeroThinking);

      // If a model rejects `thinkingConfig` with HTTP 400 (and not an API key error),
      // remember it and retry cleanly without `thinkingConfig`.
      if (!res.ok && res.status === 400 && tryZeroThinking) {
        const errDetail = await readApiErrorMessage(res.clone());
        if (!looksLikeInvalidApiKey(400, errDetail)) {
          modelsWithoutThinkingBudget.add(modelId);
          res = await sendGeminiFetch(false);
        }
      }

      if (!res.ok) {
        const detail = await readApiErrorMessage(res);
        if (looksLikeInvalidApiKey(res.status, detail)) {
          throw new AiTutorError(
            'API Key Gemini tidak valid atau ditolak. Cek lagi kunci dari Google AI Studio.',
            { status: res.status, isAuthError: true }
          );
        }
        if (res.status === 429) {
          throw new AiTutorError(
            'Kuota / rate limit Gemini API sementara penuh. Tunggu sebentar atau ganti model Gemini lain.',
            { status: 429, isQuotaError: true }
          );
        }

        const isModelUnavailable =
          res.status === 404 ||
          /model.*not found|is no longer available|is not supported for generateContent|deprecated/i.test(
            detail
          );
        if (isModelUnavailable) {
          lastErr = new AiTutorError(
            detail || `Model ${modelId} tidak tersedia (HTTP ${res.status}).`,
            { status: res.status }
          );
          const suggested = extractSuggestedGeminiModels(detail, modelId);
          for (let s = suggested.length - 1; s >= 0; s -= 1) {
            if (!tried.has(suggested[s])) {
              queue.unshift(suggested[s]);
            }
          }
          if (!discoveredFetched) {
            discoveredFetched = true;
            try {
              const discovered = await discoverAvailableGeminiModels(
                geminiKey,
                params.signal,
                true
              );
              discovered.forEach(enqueue);
            } catch (discErr) {
              if (discErr instanceof AiTutorError && discErr.isAuthError) {
                throw discErr;
              }
            }
            GEMINI_FALLBACK_SEED_MODELS.forEach(enqueue);
          }
          continue;
        }

        throw new AiTutorError(
          detail
            ? `Gemini AI error (HTTP ${res.status}): ${detail}`
            : `Gagal memanggil Gemini AI (HTTP ${res.status}).`,
          { status: res.status }
        );
      }

      const reply = await readGeminiResponseText(res, modelId, params.onChunk);
      if (!reply) {
        throw new AiTutorError('Gemini AI tidak mengembalikan jawaban teks.');
      }

      // Auto-upgrade legacy retired model choice in storage so next calls succeed on first try
      if (!isAutoMode && modelId !== rawPreferred) {
        saveAiTtsSettings({
          ...freeSettings,
          geminiTextModel: modelId,
        });
      }

      return {
        reply,
        provider: 'gemini',
        providerLabel: 'Google Gemini',
        modelUsed: modelId,
      };
    }

    throw lastErr ?? new AiTutorError('Gagal menemukan model Gemini aktif untuk API Key ini.');
  }

  // OpenAI / OpenAI-compatible provider (OpenAI, Groq, DeepSeek, OpenCode Go, etc.)
  const openaiKey = freeSettings.openaiApiKey.trim();
  const configuredBaseUrl = (
    freeSettings.openaiBaseUrl.trim() || 'https://api.openai.com/v1'
  ).replace(/\/+$/, '');
  // OpenCode (opencode.ai/zen/...) diblokir CORS di browser, proxy lokal lama cuma
  // jalan di PC owner, dan relay legacy *.supabase.co diarahkan ke endpoint aktif.
  const baseUrl =
    isDirectOpenCodeBaseUrl(configuredBaseUrl) ||
    isLocalOpenCodeProxyUrl(configuredBaseUrl) ||
    isLegacySupabaseRelayUrl(configuredBaseUrl)
      ? READER_AI_RELAY_URL
      : configuredBaseUrl;
  const isRelay = isPhiliaAiRelayBaseUrl(baseUrl);
  const chatModel =
    freeSettings.openaiChatModel.trim() || DEFAULT_AI_TTS_SETTINGS.openaiChatModel;

  try {
    const parsedBase = new URL(baseUrl);
    if (parsedBase.protocol !== 'http:' && parsedBase.protocol !== 'https:') {
      throw new Error('protocol');
    }
  } catch {
    throw new AiTutorError(
      `Base URL "${baseUrl}" tidak valid. Contoh yang benar: https://api.openai.com/v1 (harus diawali http:// atau https://).`,
      { isAuthError: true }
    );
  }

  let providerLabel = 'OpenAI-compatible API';
  try {
    const host = new URL(baseUrl).hostname.replace(/^api\./, '');
    if (isOpenCodeGoBaseUrl(baseUrl)) providerLabel = 'OpenCode Go';
    else if (host.includes('openai.com')) providerLabel = 'OpenAI';
    else if (host.includes('openrouter.ai')) providerLabel = 'OpenRouter';
    else if (host.includes('groq.com')) providerLabel = 'Groq';
    else if (host.includes('deepseek.com')) providerLabel = 'DeepSeek';
    else providerLabel = host;
  } catch {
    // sudah divalidasi di atas
  }

  const isOpenCodeGo = isOpenCodeGoBaseUrl(baseUrl);
  const useOpenAiStream = Boolean(params.onChunk);
  // Model reasoning di OpenCode Go (deepseek-v4.1-flash, step-5) menghabiskan
  // seluruh max_tokens untuk reasoning sebelum menulis jawaban kalau effort-nya
  // default. Turunkan effort sesuai model + beri ruang token cukup.
  const reasoningEffort = isOpenCodeGo
    ? (() => {
        const m = chatModel.toLowerCase();
        if (m.startsWith('step-')) return 'low';
        if (m.includes('deepseek')) return 'none';
        return '';
      })()
    : '';
  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  let endpointUrl = `${baseUrl}/chat/completions`;
  if (isRelay) {
    endpointUrl = baseUrl;
    const accessToken = await getFreshPhiliaAccessToken(false);
    if (!accessToken) {
      throw new AiTutorError(
        'Login akun Philia dulu untuk memakai Tanya AI gratis (atau isi API key OpenCode sendiri).',
        { isAuthError: true }
      );
    }
    requestHeaders.apikey = SUPABASE_ANON_KEY;
    requestHeaders.Authorization = `Bearer ${accessToken}`;
    // Kalau user sudah punya API key OpenCode Go sendiri, pakai key dia
    // (tidak memotong kuota gratis server).
    if (openaiKey.startsWith('oc_sk_')) {
      requestHeaders['x-opencode-user-key'] = openaiKey;
    }
  } else if (openaiKey) {
    requestHeaders.Authorization = `Bearer ${openaiKey}`;
  }

  const sendRequest = () =>
    aiFetchWithNetworkError(
      endpointUrl,
      {
        method: 'POST',
        signal: params.signal,
        headers: requestHeaders,
        body: JSON.stringify({
          model: chatModel,
          messages: [
            { role: 'system', content: systemPrompt },
            ...normalizedHistory.map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: currentPrompt },
          ],
          temperature: 0.3,
          max_tokens: isOpenCodeGo ? 4096 : 2048,
          ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
          ...(useOpenAiStream ? { stream: true } : {}),
        }),
      },
      providerLabel
    );

  let res = await sendRequest();
  if (isRelay && res.status === 401) {
    const refreshedToken = await getFreshPhiliaAccessToken(true);
    if (refreshedToken) {
      requestHeaders.Authorization = `Bearer ${refreshedToken}`;
      res = await sendRequest();
    }
  }

  if (!res.ok) {
    const detail = await readApiErrorMessage(res);
    if (isRelay) {
      throw new AiTutorError(
        detail || `Gagal memanggil AI (HTTP ${res.status}).`,
        {
          status: res.status,
          isAuthError: res.status === 401 || res.status === 403,
          isQuotaError: res.status === 429,
        }
      );
    }
    if (looksLikeInvalidApiKey(res.status, detail)) {
      throw new AiTutorError(
        'API Key tidak valid atau ditolak server. Periksa kembali API Key & Base URL kamu.',
        { status: res.status, isAuthError: true }
      );
    }
    if (res.status === 429) {
      throw new AiTutorError(
        'Batas pemakaian / saldo API tercapai (HTTP 429). Cek kuota akun API kamu.',
        { status: 429, isQuotaError: true }
      );
    }
    throw new AiTutorError(
      detail
        ? `Gagal memanggil AI (HTTP ${res.status}): ${detail}`
        : `Gagal memanggil OpenAI-compatible API (HTTP ${res.status}).`,
      { status: res.status }
    );
  }

  const reply = await readOpenAiResponseText(res, chatModel, params.onChunk);
  if (!reply) {
    throw new AiTutorError('API AI tidak mengembalikan jawaban.');
  }

  const hostLabel = (() => {
    if (isOpenCodeGoBaseUrl(baseUrl)) return 'OpenCode Go';
    try {
      const host = new URL(baseUrl).hostname.replace(/^api\./, '');
      if (host.includes('openai.com')) return 'OpenAI';
      if (host.includes('openrouter.ai')) return 'OpenRouter';
      if (host.includes('groq.com')) return 'Groq';
      if (host.includes('deepseek.com')) return 'DeepSeek';
      return host;
    } catch {
      return 'OpenAI Compatible';
    }
  })();

  return {
    reply,
    provider: 'openai',
    providerLabel: hostLabel,
    modelUsed: chatModel,
  };
}

export async function explainJapaneseSentenceWithAi(
  sentence: string,
  settings: AiTtsSettings,
  signal?: AbortSignal
): Promise<string> {
  const result = await askJapaneseAiTutor({
    sentence,
    mode: 'explain',
    settings,
    signal,
  });
  return result.reply;
}
