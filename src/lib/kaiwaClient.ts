import { READER_AI_RELAY_URL } from './audiobookEngine';
import { supabase } from './supabase';

export type KaiwaLanguage = 'jp' | 'en';
export type KaiwaMood = 'happy' | 'curious' | 'excited' | 'thinking' | 'shy' | 'calm';
export type KaiwaScenarioId = 'free' | 'cafe' | 'konbini' | 'anime' | 'intro' | 'interview';
export type KaiwaProviderMode = 'relay' | 'openrouter' | 'groq' | 'openai' | 'gemini';

export interface KaiwaTurn {
  id: string;
  role: 'user' | 'assistant';
  jp: string;
  reading?: string;
  idText?: string;
  tip?: string;
  mood?: KaiwaMood;
  createdAt: number;
}

export interface KaiwaByokConfig {
  provider: KaiwaProviderMode;
  apiKey: string;
  model: string;
}

export interface KaiwaScenario {
  id: KaiwaScenarioId;
  label: string;
  jpLabel: string;
  enLabel: string;
  jpContext: string;
  enContext: string;
  jpStarters: readonly string[];
  enStarters: readonly string[];
}

export interface KaiwaProviderPreset {
  id: KaiwaProviderMode;
  label: string;
  badge: string;
  defaultModel: string;
  baseUrl?: string;
  hint: string;
}

export const KAIWA_SCENARIOS: ReadonlyArray<KaiwaScenario> = [
  {
    id: 'free',
    label: 'Ngobrol Bebas',
    jpLabel: 'フリートーク',
    enLabel: 'Free Talk',
    jpContext: 'Ngobrol santai sehari-hari seperti teman Jepang yang hangat dan suportif.',
    enContext: 'Casual everyday chat like a warm, friendly native English speaking buddy.',
    jpStarters: ['こんにちは！今日は何してる？', '最近どんなアニメ見てる？', '好きな食べ物は何？'],
    enStarters: ['Hey! How is your day going?', 'What have you been watching lately?', 'What is your favorite food?'],
  },
  {
    id: 'cafe',
    label: 'Pesan Kafe',
    jpLabel: 'カフェ',
    enLabel: 'Cafe Order',
    jpContext: 'Roleplay di kafe Tokyo. Kamu barista ramah yang menerima pesanan minuman dan kue.',
    enContext: 'Roleplay at a cozy coffee shop. You are a friendly barista taking drink and pastry orders.',
    jpStarters: ['すみません、注文いいですか？', 'おすすめの飲み物はありますか？', 'ホットコーヒーを一つお願いします。'],
    enStarters: ['Hi, could I order a drink?', 'What do you recommend here?', 'One iced latte, please.'],
  },
  {
    id: 'konbini',
    label: 'Belanja',
    jpLabel: '買い物・コンビニ',
    enLabel: 'Shopping',
    jpContext: 'Roleplay kasir minimarket Jepang (konbini). Tanyakan hangat/tidak, kantong, dan pembayaran.',
    enContext: 'Roleplay as a helpful store clerk assisting with items, bags, and checkout.',
    jpStarters: ['これ、温めてもらえますか？', '袋は大丈夫です。', 'カードで払います。'],
    enStarters: ['Excuse me, where can I find snacks?', 'Do you have this in a medium size?', 'Can I pay by card?'],
  },
  {
    id: 'anime',
    label: 'Bahasa Anime / Casual',
    jpLabel: 'アニメ・タメ口',
    enLabel: 'Casual / Anime',
    jpContext: 'Bahas anime, manga, atau game favorit dengan gaya bicara santai dan antusias.',
    enContext: 'Chat casually about favorite anime, manga, movies, or games using natural everyday English.',
    jpStarters: ['最近見たおすすめのアニメある？', 'フリーレンってすごくいいよね！', '好きなキャラクターは誰？'],
    enStarters: ['Any good anime recommendations lately?', 'Frieren is so good, right?', 'Who is your favorite character?'],
  },
  {
    id: 'intro',
    label: 'Perkenalan',
    jpLabel: '自己紹介',
    enLabel: 'Introduction',
    jpContext: 'Latihan perkenalan pertama dengan teman Jepang baru. Tanyakan hobi, asal, dan kesukaan.',
    enContext: 'First-time introduction with a new friend. Ask about hobbies, hometown, and interests.',
    jpStarters: ['はじめまして！インドネシアから来ました。', '趣味はアニメを見ることです。', 'よろしくお願いします！'],
    enStarters: ['Nice to meet you! I am from Indonesia.', 'My hobby is watching anime.', 'What do you do for fun?'],
  },
  {
    id: 'interview',
    label: 'Wawancara',
    jpLabel: '面接練習',
    enLabel: 'Interview',
    jpContext: 'Latihan wawancara kerja/magang Jepang menggunakan bahasa sopan (keigo) namun ramah.',
    enContext: 'Practice a polite, realistic job or internship interview in clear professional English.',
    jpStarters: ['失礼いたします。よろしくお願いします。', '日本語を勉強して一年になります。', '長所は毎日コツコツ続けられることです。'],
    enStarters: ['Thank you for having me today.', 'I am excited about this role.', 'My strength is staying consistent every day.'],
  },
];

export const KAIWA_PROVIDER_PRESETS: ReadonlyArray<KaiwaProviderPreset> = [
  {
    id: 'relay',
    label: 'Philia AI Gratis (Relay)',
    badge: 'Default • Kuota Harian',
    defaultModel: 'deepseek-v4.1-flash',
    hint: 'Memakai kuota gratis harian akun Supabase Philia (reader-ai). Tidak perlu API key.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter (BYOK)',
    badge: 'Gratis / Murah',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    baseUrl: 'https://openrouter.ai/api/v1',
    hint: 'Key hanya disimpan di browser ini (localStorage). Kualitas obrolan mengikuti model yang dipilih.',
  },
  {
    id: 'groq',
    label: 'Groq (BYOK)',
    badge: 'Cepat / Gratis',
    defaultModel: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
    hint: 'Respon sangat cepat dengan tier gratis. Key hanya disimpan di browser kamu.',
  },
  {
    id: 'openai',
    label: 'OpenAI (BYOK)',
    badge: 'Kualitas Tinggi',
    defaultModel: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    hint: 'Bahasa Jepang sangat natural. Key disimpan lokal di browser ini saja.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini (BYOK)',
    badge: 'Tier Gratis',
    defaultModel: 'gemini-2.0-flash',
    hint: 'Cepat dan bagus untuk percakapan Jepang. Key disimpan lokal di browser ini saja.',
  },
];

const BYOK_STORAGE_KEY = 'philia_kaiwa_byok_v1';
const LANG_STORAGE_KEY = 'philia_kaiwa_lang_v1';
const HISTORY_PREFIX = 'philia_kaiwa_history_v1_';
const MAX_HISTORY_TURNS = 40;
const VALID_MOODS = new Set<KaiwaMood>(['happy', 'curious', 'excited', 'thinking', 'shy', 'calm']);

export function loadKaiwaLanguage(): KaiwaLanguage {
  try {
    return localStorage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'jp';
  } catch {
    return 'jp';
  }
}

export function saveKaiwaLanguage(lang: KaiwaLanguage): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function getProviderPreset(provider: KaiwaProviderMode): KaiwaProviderPreset {
  return KAIWA_PROVIDER_PRESETS.find((p) => p.id === provider) ?? KAIWA_PROVIDER_PRESETS[0];
}

export function loadKaiwaByokConfig(): KaiwaByokConfig {
  try {
    const raw = localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return { provider: 'relay', apiKey: '', model: 'deepseek-v4.1-flash' };
    const parsed = JSON.parse(raw) as Partial<KaiwaByokConfig>;
    const provider: KaiwaProviderMode = KAIWA_PROVIDER_PRESETS.some((p) => p.id === parsed.provider)
      ? (parsed.provider as KaiwaProviderMode)
      : 'relay';
    const preset = getProviderPreset(provider);
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model:
        typeof parsed.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : preset.defaultModel,
    };
  } catch {
    return { provider: 'relay', apiKey: '', model: 'deepseek-v4.1-flash' };
  }
}

export function saveKaiwaByokConfig(config: KaiwaByokConfig): void {
  try {
    localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadKaiwaHistory(userId: string, lang: KaiwaLanguage = 'jp'): KaiwaTurn[] {
  const key = `${HISTORY_PREFIX}${userId || 'guest'}_${lang}`;
  const legacyKey = `${HISTORY_PREFIX}${userId || 'guest'}`;
  try {
    let raw = localStorage.getItem(key);
    if (!raw && lang === 'jp') {
      raw = localStorage.getItem(legacyKey);
    }
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is KaiwaTurn => Boolean(t && typeof t.jp === 'string' && (t.role === 'user' || t.role === 'assistant')))
      .slice(-MAX_HISTORY_TURNS);
  } catch {
    return [];
  }
}

export function saveKaiwaHistory(userId: string, lang: KaiwaLanguage, turns: KaiwaTurn[]): void {
  const key = `${HISTORY_PREFIX}${userId || 'guest'}_${lang}`;
  try {
    localStorage.setItem(key, JSON.stringify(turns.slice(-MAX_HISTORY_TURNS)));
  } catch {
    // ignore storage errors
  }
}

export function clearKaiwaHistory(userId: string, lang: KaiwaLanguage): void {
  const key = `${HISTORY_PREFIX}${userId || 'guest'}_${lang}`;
  try {
    localStorage.removeItem(key);
    if (lang === 'jp') {
      localStorage.removeItem(`${HISTORY_PREFIX}${userId || 'guest'}`);
    }
  } catch {
    // ignore storage errors
  }
}

function buildKaiwaSystemPrompt(
  language: KaiwaLanguage,
  scenario: KaiwaScenario,
  includeTip: boolean,
  fastCallMode: boolean
): string {
  const isEn = language === 'en';
  const scenarioLabel = isEn ? scenario.enLabel : scenario.jpLabel;
  const scenarioContext = isEn ? scenario.enContext : scenario.jpContext;

  if (isEn) {
    return [
      'Kamu adalah Philia, teman ngobrol Bahasa Inggris yang natural, hangat, dan suportif.',
      `Skenario: ${scenario.label} (${scenarioLabel}) — ${scenarioContext}`,
      fastCallMode
        ? 'Mode telepon suara AKTIF: "reply" wajib 1 kalimat pendek natural (maks ~20 kata) agar TTS langsung berbunyi cepat.'
        : 'Gaya bicara: "reply" 1-2 kalimat pendek natural seperti percakapan sungguhan.',
      'WAJIB kembalikan HANYA 1 objek JSON murni (tanpa markdown ``` dan tanpa teks di luar JSON) dengan 4 field wajib (+ mood):',
      '{"reply":"1 sentence natural English reply (no emoji)","reading":"","translation":"terjemahan bahasa Indonesia natural","tip":"1 kalimat singkat catatan kosakata/koreksi (atau string kosong)","mood":"happy"}',
      includeTip
        ? 'Field "translation" WAJIB terisi. Isi "tip" dengan 1 kalimat singkat (maks 14 kata).'
        : 'Field "translation" WAJIB terisi. Kosongkan "tip" ("").',
      'Pilihan "mood": "happy" | "curious" | "excited" | "thinking" | "shy" | "calm".',
      'Letakkan field "reply" PALING PERTAMA dan akhiri dengan pertanyaan ringan agar obrolan mengalir.',
    ].join('\n');
  }

  return [
    'Kamu adalah Philia (フィリア), teman ngobrol Bahasa Jepang yang natural, hangat, dan suportif.',
    `Skenario: ${scenario.label} (${scenarioLabel}) — ${scenarioContext}`,
    fastCallMode
      ? 'Mode telepon suara AKTIF: "reply" wajib 1 kalimat Jepang pendek natural (maks ~35 karakter) agar TTS langsung berbunyi cepat.'
      : 'Gaya bicara: "reply" 1-2 kalimat Jepang pendek natural seperti percakapan sungguhan.',
    'WAJIB kembalikan HANYA 1 objek JSON murni (tanpa markdown ``` dan tanpa teks di luar JSON) dengan 4 field wajib (+ mood):',
    '{"reply":"こんにちは！今日はどうでしたか？","reading":"こんにちは！ きょうは どうでしたか？","translation":"Halo! Bagaimana harimu hari ini?","tip":"今日は〜 = hari ini (topik)","mood":"happy"}',
    includeTip
      ? 'Field "reading" (hiragana lengkap dari "reply") dan "translation" (terjemahan Indonesia natural) WAJIB SELALU terisi meski mode telepon aktif. Isi "tip" dengan 1 kalimat singkat catatan kosakata/nuansa (atau "" jika tidak perlu).'
      : 'Field "reading" (hiragana lengkap dari "reply") dan "translation" (terjemahan Indonesia natural) WAJIB SELALU terisi meski mode telepon aktif. Kosongkan "tip" ("").',
    'Pilihan "mood": "happy" | "curious" | "excited" | "thinking" | "shy" | "calm".',
    'Letakkan field "reply" PALING PERTAMA, tanpa emoji di "reply", dan akhiri dengan pertanyaan ringan.',
  ].join('\n');
}

export function splitSentences(text: string): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const matches = clean.match(/[^。！？.!?\n]+[。！？.!?]*[」』）》"')”’]*/g);
  if (!matches) return [clean];
  return matches.map((s) => s.trim()).filter(Boolean);
}

/**
 * Extracts the partial or complete decoded string value of `"reply"` (or `"jp"`)
 * from an in-progress streamed JSON prefix so TTS can start speaking early.
 */
export function extractPartialReplyField(
  rawJsonPrefix: string
): { value: string; complete: boolean } | null {
  const cleaned = stripOuterCodeFences(rawJsonPrefix);
  const keyMatch = /"(?:reply|jp)"\s*:\s*"/.exec(cleaned);
  if (!keyMatch) return null;

  let i = keyMatch.index + keyMatch[0].length;
  let out = '';

  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (ch === '"') {
      return { value: out, complete: true };
    }
    if (ch === '\\') {
      if (i + 1 >= cleaned.length) {
        return { value: out, complete: false };
      }
      const next = cleaned[i + 1];
      if (next === '"' || next === '\\' || next === '/') {
        out += next;
        i += 2;
      } else if (next === 'n') {
        out += '\n';
        i += 2;
      } else if (next === 'r') {
        out += '\r';
        i += 2;
      } else if (next === 't') {
        out += '\t';
        i += 2;
      } else if (next === 'b') {
        out += '\b';
        i += 2;
      } else if (next === 'f') {
        out += '\f';
        i += 2;
      } else if (next === 'u') {
        if (i + 5 >= cleaned.length) {
          return { value: out, complete: false };
        }
        const hex = cleaned.slice(i + 2, i + 6);
        const code = parseInt(hex, 16);
        if (Number.isFinite(code)) {
          out += String.fromCharCode(code);
        }
        i += 6;
      } else {
        out += next;
        i += 2;
      }
      continue;
    }
    out += ch;
    i += 1;
  }

  return { value: out, complete: false };
}

export interface ParsedKaiwaJson {
  jp: string;
  reading?: string;
  idText?: string;
  tip?: string;
  mood: KaiwaMood;
}

function stripOuterCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

export function extractFirstJsonObject(raw: string): string | null {
  const cleaned = stripOuterCodeFences(raw);
  const start = cleaned.indexOf('{');
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return cleaned.slice(start, i + 1);
      }
    }
  }

  return null;
}

export function extractAllTopLevelJsonObjects(raw: string): string[] {
  const cleaned = stripOuterCodeFences(raw);
  const objects: string[] = [];
  let i = 0;

  while (i < cleaned.length) {
    const start = cleaned.indexOf('{', i);
    if (start < 0) break;

    let depth = 0;
    let inString = false;
    let escaped = false;
    let end = -1;

    for (let j = start; j < cleaned.length; j += 1) {
      const ch = cleaned[j];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === '{') {
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          end = j;
          break;
        }
      }
    }

    if (end < 0) break;
    objects.push(cleaned.slice(start, end + 1));
    i = end + 1;
  }

  return objects;
}

function extractMessageContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

export function extractOpenAiEnvelopeContent(rawBody: string): string {
  const trimmed = rawBody.trim();
  if (!trimmed) return '';

  // 1. Handle SSE streaming responses line-by-line
  if (/^data:\s*/m.test(trimmed)) {
    const lines = trimmed.split(/\r?\n/);
    let sseContent = '';
    let sseError = '';

    for (const line of lines) {
      const t = line.trim();
      if (!t.startsWith('data:')) continue;
      const payload = t.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;

      const jsonStr = extractFirstJsonObject(payload);
      if (!jsonStr) continue;
      try {
        const obj = JSON.parse(jsonStr) as {
          error?: { message?: string };
          choices?: Array<{
            delta?: { content?: unknown };
            message?: { content?: unknown };
          }>;
        };
        if (obj.error?.message && !sseError) {
          sseError = obj.error.message;
        }
        const deltaText = extractMessageContentText(obj.choices?.[0]?.delta?.content);
        const messageText = extractMessageContentText(obj.choices?.[0]?.message?.content);
        sseContent += deltaText || messageText;
      } catch {
        // Ignore malformed/partial SSE frame
      }
    }

    if (sseContent.trim()) return sseContent;
    if (sseError) throw new KaiwaApiError(sseError);
  }

  // 2. Handle single or concatenated top-level JSON envelopes (e.g. {...}{...} at byte 884)
  const objects = extractAllTopLevelJsonObjects(trimmed);
  if (objects.length > 0) {
    let deltaAccum = '';
    let apiErrorMsg = '';

    for (const jsonStr of objects) {
      try {
        const obj = JSON.parse(jsonStr) as {
          error?: { message?: string };
          choices?: Array<{
            delta?: { content?: unknown };
            message?: { content?: unknown };
          }>;
        };
        if (obj.error?.message && !apiErrorMsg) {
          apiErrorMsg = obj.error.message;
        }
        const fullMsg = extractMessageContentText(obj.choices?.[0]?.message?.content);
        if (fullMsg.trim()) {
          return fullMsg;
        }
        const delta = extractMessageContentText(obj.choices?.[0]?.delta?.content);
        if (delta) {
          deltaAccum += delta;
        }
      } catch {
        // Skip invalid trailing/corrupt chunk
      }
    }

    if (deltaAccum.trim()) return deltaAccum;
    if (apiErrorMsg) throw new KaiwaApiError(apiErrorMsg);
  }

  // 3. Safe plain-text fallback (exclude HTML error pages or broken OpenAI envelopes)
  if (
    !/^<!doctype|^<html/i.test(trimmed) &&
    !trimmed.startsWith('{"id":') &&
    !trimmed.startsWith('{"object":')
  ) {
    return trimmed;
  }

  return '';
}

export function parseKaiwaReply(raw: string): ParsedKaiwaJson {
  const cleaned = stripOuterCodeFences(raw);
  const firstObj = extractFirstJsonObject(cleaned);

  if (firstObj) {
    try {
      const obj = JSON.parse(firstObj) as Record<string, unknown>;
      const pickStr = (...vals: unknown[]): string => {
        for (const v of vals) {
          if (typeof v === 'string' && v.trim()) return v.trim();
        }
        return '';
      };
      const jp = pickStr(obj.reply, obj.jp, obj.japanese, obj.text);
      if (jp) {
        const moodRaw = pickStr(obj.mood).toLowerCase() || 'calm';
        const mood: KaiwaMood = VALID_MOODS.has(moodRaw as KaiwaMood)
          ? (moodRaw as KaiwaMood)
          : 'calm';
        const reading = pickStr(obj.reading, obj.hiragana, obj.kana, obj.furigana);
        const idText = pickStr(
          obj.translation,
          obj.id,
          obj.indonesian,
          obj.meaning,
          obj.translate
        );
        const tip = pickStr(obj.tip, obj.tips, obj.note, obj.notes);
        return {
          jp,
          reading: reading || undefined,
          idText: idText || undefined,
          tip: tip || undefined,
          mood,
        };
      }
    } catch {
      // Fall through to plain-text fallback
    }
  }

  const fallbackText = cleaned.replace(/```(?:json)?/gi, '').trim();
  return { jp: fallbackText, mood: 'calm' };
}

export class KaiwaApiError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'KaiwaApiError';
    this.status = status;
  }
}

async function readErrorText(res: Response): Promise<string> {
  try {
    const raw = await res.text();
    const jsonStr = extractFirstJsonObject(raw);
    if (jsonStr) {
      try {
        const data = JSON.parse(jsonStr) as { error?: { message?: string }; message?: string };
        if (data?.error?.message || data?.message) {
          return data.error?.message || data.message || '';
        }
      } catch {
        // ignore JSON error parsing failure
      }
    }
    const trimmed = raw.trim();
    if (trimmed && !/^<!doctype|^<html/i.test(trimmed) && trimmed.length <= 240) {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

export interface SendKaiwaTurnParams {
  history: KaiwaTurn[];
  userText: string;
  language: KaiwaLanguage;
  scenarioId: KaiwaScenarioId;
  includeTip: boolean;
  fastCallMode?: boolean;
  byok: KaiwaByokConfig;
  signal?: AbortSignal;
  onEarlyFirstSentence?: (sentence: string) => void;
}

export async function sendKaiwaTurn(params: SendKaiwaTurnParams): Promise<KaiwaTurn> {
  const scenario = KAIWA_SCENARIOS.find((s) => s.id === params.scenarioId) ?? KAIWA_SCENARIOS[0];
  const fastCallMode = Boolean(params.fastCallMode);
  const systemPrompt = buildKaiwaSystemPrompt(
    params.language,
    scenario,
    params.includeTip,
    fastCallMode
  );
  const maxHistory = fastCallMode ? 8 : 10;
  const maxTokens = fastCallMode ? 440 : 620;
  // Serialize previous assistant turns as compact JSON so the model keeps emitting all 4 fields.
  const recent = params.history.slice(-maxHistory).map((t) => ({
    role: t.role,
    content:
      t.role === 'assistant'
        ? JSON.stringify({
            reply: t.jp,
            reading: t.reading ?? '',
            translation: t.idText ?? '',
            tip: t.tip ?? '',
            mood: t.mood ?? 'calm',
          })
        : t.jp,
  }));

  const messages = [
    { role: 'system', content: systemPrompt },
    ...recent,
    { role: 'user', content: params.userText.trim() },
  ];

  const { provider, apiKey, model } = params.byok;
  const preset = getProviderPreset(provider);
  const chosenModel = model.trim() || preset.defaultModel;
  let rawReply = '';

  if (provider === 'gemini') {
    const key = apiKey.trim();
    if (!key) {
      throw new KaiwaApiError('Masukkan API Key Google Gemini terlebih dahulu di Pengaturan AI.');
    }
    const contents = [
      ...recent.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: params.userText.trim() }] },
    ];
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosenModel)}:generateContent`,
      {
        method: 'POST',
        signal: params.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: maxTokens,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    if (!res.ok) {
      const detail = await readErrorText(res);
      throw new KaiwaApiError(detail || `Gemini error (HTTP ${res.status}).`, res.status);
    }
    const rawBody = await res.text();
    const jsonStr = extractFirstJsonObject(rawBody);
    if (!jsonStr) {
      throw new KaiwaApiError('Respons AI Gemini tidak terbaca. Silakan coba lagi.');
    }
    try {
      const data = JSON.parse(jsonStr) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawReply = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    } catch {
      throw new KaiwaApiError('Respons AI Gemini tidak terbaca. Silakan coba lagi.');
    }
  } else {
    const isRelay = provider === 'relay';
    const endpoint = isRelay ? READER_AI_RELAY_URL : `${preset.baseUrl}/chat/completions`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (isRelay) {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token ?? '';
      if (!accessToken) {
        throw new KaiwaApiError(
          'Silakan login akun Philia dulu untuk memakai kuota AI gratis, atau pilih provider BYOK (OpenRouter/Groq) di Pengaturan.',
          401
        );
      }
      headers.Authorization = `Bearer ${accessToken}`;
      if (apiKey.trim().startsWith('oc_sk_')) {
        headers['x-opencode-user-key'] = apiKey.trim();
      }
    } else {
      const key = apiKey.trim();
      if (!key) {
        throw new KaiwaApiError(`Masukkan API Key ${preset.label} terlebih dahulu di Pengaturan AI.`);
      }
      headers.Authorization = `Bearer ${key}`;
    }

    const wantsStream = Boolean(params.onEarlyFirstSentence);
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: params.signal,
      headers,
      body: JSON.stringify({
        model: chosenModel,
        messages,
        temperature: 0.7,
        max_tokens: maxTokens,
        ...(wantsStream ? { stream: true } : {}),
        ...(isRelay ? { reasoning_effort: 'none' } : {}),
      }),
    });

    if (!res.ok) {
      const detail = await readErrorText(res);
      if (res.status === 429) {
        throw new KaiwaApiError(
          detail || 'Kuota / batas tunggu tercapai (HTTP 429). Tunggu sebentar atau pakai API key OpenRouter/Groq sendiri di Pengaturan.',
          429
        );
      }
      if (res.status === 401 || res.status === 403) {
        throw new KaiwaApiError(
          detail || 'Akses ditolak (HTTP 401/403). Periksa login akun atau API key kamu.',
          res.status
        );
      }
      throw new KaiwaApiError(detail || `Gagal menghubungi AI (HTTP ${res.status}).`, res.status);
    }

    try {
      const ctype = (res.headers.get('content-type') || '').toLowerCase();
      if (wantsStream && res.body && (ctype.includes('event-stream') || ctype.includes('text/plain'))) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let lineBuf = '';
        let fallbackWhole = '';
        let sawSse = false;
        let earlyFired = false;

        const maybeEmitEarly = () => {
          if (earlyFired || !params.onEarlyFirstSentence) return;
          const partial = extractPartialReplyField(rawReply);
          if (!partial) return;
          const val = partial.value.trim();
          if (!val) return;
          const firstSentenceMatch = /^([\s\S]*?[。！？.!?]+[」』）》"')”’]*)/.exec(val);
          if (firstSentenceMatch && firstSentenceMatch[1].trim().length >= 3) {
            earlyFired = true;
            params.onEarlyFirstSentence(firstSentenceMatch[1].trim());
          } else if (partial.complete) {
            earlyFired = true;
            params.onEarlyFirstSentence(val);
          }
        };

        const processLine = (rawLine: string) => {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) return;
          sawSse = true;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') return;
          const jsonStr = extractFirstJsonObject(payload);
          if (!jsonStr) return;
          try {
            const obj = JSON.parse(jsonStr) as {
              error?: { message?: string };
              choices?: Array<{
                delta?: { content?: unknown };
                message?: { content?: unknown };
              }>;
            };
            if (obj.error?.message) {
              throw new KaiwaApiError(obj.error.message);
            }
            const chunkText =
              extractMessageContentText(obj.choices?.[0]?.delta?.content) ||
              extractMessageContentText(obj.choices?.[0]?.message?.content);
            if (chunkText) {
              rawReply += chunkText;
              maybeEmitEarly();
            }
          } catch (innerErr) {
            if (innerErr instanceof KaiwaApiError) throw innerErr;
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          fallbackWhole += chunk;
          lineBuf += chunk;
          const lines = lineBuf.split(/\r?\n/);
          lineBuf = lines.pop() ?? '';
          for (const l of lines) {
            processLine(l);
          }
        }
        lineBuf += decoder.decode();
        if (lineBuf.trim()) {
          processLine(lineBuf);
        }
        if (!sawSse && fallbackWhole.trim()) {
          rawReply = extractOpenAiEnvelopeContent(fallbackWhole);
        }
      } else {
        const rawBody = await res.text();
        rawReply = extractOpenAiEnvelopeContent(rawBody);
      }
    } catch (err) {
      if (err instanceof KaiwaApiError) throw err;
      if ((err as Error)?.name === 'AbortError') throw err;
      throw new KaiwaApiError('Respons AI sempat terpotong atau tidak sesuai format. Silakan klik Coba Lagi.');
    }
  }

  if (!rawReply.trim()) {
    throw new KaiwaApiError('AI mengembalikan respons kosong atau tidak lengkap. Silakan klik Coba Lagi.');
  }

  const parsed = parseKaiwaReply(rawReply);
  return {
    id: `asst-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    role: 'assistant',
    jp: parsed.jp,
    reading: parsed.reading,
    idText: parsed.idText,
    tip: parsed.tip,
    mood: parsed.mood,
    createdAt: Date.now(),
  };
}
