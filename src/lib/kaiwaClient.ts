import { READER_AI_RELAY_URL } from './audiobookEngine';
import { supabase } from './supabase';

export type KaiwaJlptLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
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
  context: string;
  starters: readonly string[];
}

export interface KaiwaProviderPreset {
  id: KaiwaProviderMode;
  label: string;
  badge: string;
  defaultModel: string;
  baseUrl?: string;
  hint: string;
}

export const KAIWA_LEVELS: readonly KaiwaJlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

export const KAIWA_SCENARIOS: ReadonlyArray<KaiwaScenario> = [
  {
    id: 'free',
    label: 'Ngobrol Bebas',
    jpLabel: 'フリートーク',
    context: 'Ngobrol santai sehari-hari seperti teman belajar bahasa Jepang yang hangat dan suportif.',
    starters: ['こんにちは！今日は何してる？', '最近、どんな日本語を勉強してる？', '日本の食べ物で一番好きなのは何？'],
  },
  {
    id: 'cafe',
    label: 'Pesan Kafe',
    jpLabel: 'カフェ',
    context: 'Roleplay di kafe Tokyo. Kamu adalah barista ramah yang menerima pesanan minuman & kue.',
    starters: ['すみません、注文いいですか？', 'おすすめの飲み物はありますか？', 'ホットコーヒーを一つお願いします。'],
  },
  {
    id: 'konbini',
    label: 'Belanja Konbini',
    jpLabel: 'コンビニ',
    context: 'Roleplay kasir minimarket Jepang (konbini). Tanyakan hangat/tidak, kantong plastik, pembayaran.',
    starters: ['これ、温めてもらえますか？', '袋は大丈夫です。', 'カードで払います。'],
  },
  {
    id: 'anime',
    label: 'Bahasa Anime',
    jpLabel: 'アニメ話',
    context: 'Bahas anime, manga, atau light novel favorit dengan antusias dan kosakata santai.',
    starters: ['最近見たおすすめのアニメある？', 'フリーレンってすごくいいよね！', '好きなキャラクターは誰？'],
  },
  {
    id: 'intro',
    label: 'Perkenalan',
    jpLabel: '自己紹介',
    context: 'Latihan jikoshoukai saat pertama bertemu teman Jepang baru. Tanyakan hobi, asal, dan tujuan belajar.',
    starters: ['はじめまして！インドネシアから来ました。', '趣味はアニメを見ることです。', 'よろしくお願いします！'],
  },
  {
    id: 'interview',
    label: 'Wawancara',
    jpLabel: '面接練習',
    context: 'Latihan wawancara kerja/magang Jepang menggunakan keigo yang sopan namun tetap ramah.',
    starters: ['失礼いたします。よろしくお願いします。', '日本語を勉強して一年になります。', '長所は毎日コツコツ続けられることです。'],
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
const HISTORY_PREFIX = 'philia_kaiwa_history_v1_';
const MAX_HISTORY_TURNS = 40;
const VALID_MOODS = new Set<KaiwaMood>(['happy', 'curious', 'excited', 'thinking', 'shy', 'calm']);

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

export function loadKaiwaHistory(userId: string): KaiwaTurn[] {
  const key = `${HISTORY_PREFIX}${userId || 'guest'}`;
  try {
    const raw = localStorage.getItem(key);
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

export function saveKaiwaHistory(userId: string, turns: KaiwaTurn[]): void {
  const key = `${HISTORY_PREFIX}${userId || 'guest'}`;
  try {
    localStorage.setItem(key, JSON.stringify(turns.slice(-MAX_HISTORY_TURNS)));
  } catch {
    // ignore storage errors
  }
}

export function clearKaiwaHistory(userId: string): void {
  const key = `${HISTORY_PREFIX}${userId || 'guest'}`;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function buildKaiwaSystemPrompt(
  level: KaiwaJlptLevel,
  scenario: KaiwaScenario,
  includeTip: boolean
): string {
  const levelGuide: Record<KaiwaJlptLevel, string> = {
    N5: 'JLPT N5: kosakata sangat dasar, kalimat pendek & sopan (です/ます), tata bahasa sederhana.',
    N4: 'JLPT N4: kalimat sederhana sehari-hari, sopan/semi-santai, boleh bentuk て・たい・と思う.',
    N3: 'JLPT N3: bahasa Jepang natural sehari-hari, campur bentuk sopan atau kasual sesuai skenario.',
    N2: 'JLPT N2: percakapan lancar dan ekspresif, idiom umum diperbolehkan.',
    N1: 'JLPT N1: bahasa Jepang alami tingkat penutur asli, nuansa halus & kosakata kaya.',
  };

  return [
    'Kamu adalah Philia (フィリア), teman ngobrol bahasa Jepang yang hangat, ekspresif, dan suportif.',
    `Skenario: ${scenario.label} (${scenario.jpLabel}) — ${scenario.context}`,
    `Level target pengguna: ${levelGuide[level]}`,
    'Aturan balasan:',
    '1. Jawab HANYA dalam format JSON valid (tanpa markdown code fence, tanpa teks lain di luar JSON).',
    '2. Kolom JSON wajib:',
    '   - "jp": 1–3 kalimat percakapan bahasa Jepang alami yang diucapkan langsung (cocok dibacakan TTS, jangan pakai emoji di sini).',
    '   - "reading": bacaan hiragana lengkap dari kolom "jp" (gunakan spasi antar frasa agar mudah dibaca).',
    '   - "id": terjemahan bahasa Indonesia yang natural untuk kolom "jp".',
    '   - "mood": salah satu dari "happy", "curious", "excited", "thinking", "shy", "calm".',
    includeTip
      ? '   - "tip": 1 tips singkat dalam bahasa Indonesia (maksimal 18 kata) — koreksi halus jika ada kesalahan pengguna, atau 1 kosakata menarik dari jawabanmu.'
      : '   - "tip": "" (kosongkan).',
    '3. Akhiri jawaban dengan pertanyaan lanjutan yang ringan supaya percakapan mengalir terus.',
  ].join('\n');
}

interface ParsedKaiwaJson {
  jp: string;
  reading?: string;
  idText?: string;
  tip?: string;
  mood: KaiwaMood;
}

function parseKaiwaReply(raw: string): ParsedKaiwaJson {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (str: string): ParsedKaiwaJson | null => {
    try {
      const obj = JSON.parse(str) as Record<string, unknown>;
      const jp = typeof obj.jp === 'string' ? obj.jp.trim() : '';
      if (!jp) return null;
      const moodRaw = typeof obj.mood === 'string' ? obj.mood.trim().toLowerCase() : 'calm';
      const mood: KaiwaMood = VALID_MOODS.has(moodRaw as KaiwaMood)
        ? (moodRaw as KaiwaMood)
        : 'calm';
      return {
        jp,
        reading: typeof obj.reading === 'string' ? obj.reading.trim() : undefined,
        idText: typeof obj.id === 'string' ? obj.id.trim() : undefined,
        tip: typeof obj.tip === 'string' && obj.tip.trim() ? obj.tip.trim() : undefined,
        mood,
      };
    } catch {
      return null;
    }
  };

  const direct = tryParse(cleaned);
  if (direct) return direct;

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    const sliced = tryParse(cleaned.slice(firstBrace, lastBrace + 1));
    if (sliced) return sliced;
  }

  return { jp: cleaned, mood: 'calm' };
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
    const data = (await res.json()) as { error?: { message?: string }; message?: string };
    return data?.error?.message || data?.message || '';
  } catch {
    return '';
  }
}

export interface SendKaiwaTurnParams {
  history: KaiwaTurn[];
  userText: string;
  level: KaiwaJlptLevel;
  scenarioId: KaiwaScenarioId;
  includeTip: boolean;
  byok: KaiwaByokConfig;
  signal?: AbortSignal;
}

export async function sendKaiwaTurn(params: SendKaiwaTurnParams): Promise<KaiwaTurn> {
  const scenario = KAIWA_SCENARIOS.find((s) => s.id === params.scenarioId) ?? KAIWA_SCENARIOS[0];
  const systemPrompt = buildKaiwaSystemPrompt(params.level, scenario, params.includeTip);
  const recent = params.history.slice(-12).map((t) => ({
    role: t.role,
    content: t.jp,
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
            maxOutputTokens: 600,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    if (!res.ok) {
      const detail = await readErrorText(res);
      throw new KaiwaApiError(detail || `Gemini error (HTTP ${res.status}).`, res.status);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    rawReply = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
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

    const res = await fetch(endpoint, {
      method: 'POST',
      signal: params.signal,
      headers,
      body: JSON.stringify({
        model: chosenModel,
        messages,
        temperature: 0.7,
        max_tokens: 700,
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

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    rawReply = data.choices?.[0]?.message?.content ?? '';
  }

  if (!rawReply.trim()) {
    throw new KaiwaApiError('AI tidak mengembalikan jawaban. Coba kirim ulang.');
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
