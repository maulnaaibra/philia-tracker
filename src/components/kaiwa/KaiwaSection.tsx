import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { listJapaneseBrowserVoices } from '../../lib/audiobookEngine';
import {
  clearKaiwaHistory,
  getProviderPreset,
  KAIWA_LEVELS,
  KAIWA_PROVIDER_PRESETS,
  KAIWA_SCENARIOS,
  loadKaiwaByokConfig,
  loadKaiwaHistory,
  saveKaiwaByokConfig,
  saveKaiwaHistory,
  sendKaiwaTurn,
  type KaiwaByokConfig,
  type KaiwaJlptLevel,
  type KaiwaMood,
  type KaiwaProviderMode,
  type KaiwaScenarioId,
  type KaiwaTurn,
} from '../../lib/kaiwaClient';
import { PhiliaAvatarCanvas, type KaiwaVisualState } from './PhiliaAvatarCanvas';

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  0: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: ArrayLike<BrowserSpeechRecognitionResult>;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface KaiwaSectionProps {
  userId: string;
}

export const KaiwaSection: React.FC<KaiwaSectionProps> = ({ userId }) => {
  const [turns, setTurns] = useState<KaiwaTurn[]>(() => loadKaiwaHistory(userId));
  const [level, setLevel] = useState<KaiwaJlptLevel>('N4');
  const [scenarioId, setScenarioId] = useState<KaiwaScenarioId>('free');
  const [showReading, setShowReading] = useState(true);
  const [showTranslation, setShowTranslation] = useState(true);
  const [showTip, setShowTip] = useState(true);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speechRate, setSpeechRate] = useState(0.95);
  const [selectedVoiceUri, setSelectedVoiceUri] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showSettings, setShowSettings] = useState(false);

  const [byok, setByok] = useState<KaiwaByokConfig>(() => loadKaiwaByokConfig());
  const [inputText, setInputText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastFailedText, setLastFailedText] = useState('');

  const [callActive, setCallActive] = useState(false);
  const [visualState, setVisualState] = useState<KaiwaVisualState>('idle');
  const [mood, setMood] = useState<KaiwaMood>('happy');
  const [energy, setEnergy] = useState(0);

  const callActiveRef = useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mouthTimerRef = useRef<number>(0);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const turnsRef = useRef<KaiwaTurn[]>(turns);

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    setTurns(loadKaiwaHistory(userId));
  }, [userId]);

  useEffect(() => {
    saveKaiwaHistory(userId, turns);
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [userId, turns]);

  useEffect(() => {
    saveKaiwaByokConfig(byok);
  }, [byok]);

  useEffect(() => {
    callActiveRef.current = callActive;
  }, [callActive]);

  const sttSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const activeScenario = useMemo(
    () => KAIWA_SCENARIOS.find((s) => s.id === scenarioId) ?? KAIWA_SCENARIOS[0],
    [scenarioId]
  );
  const activePreset = useMemo(() => getProviderPreset(byok.provider), [byok.provider]);

  // Load browser Japanese TTS voices
  useEffect(() => {
    const refresh = () => {
      const list = listJapaneseBrowserVoices();
      setVoices(list);
      setSelectedVoiceUri((prev) => prev || list[0]?.voiceURI || '');
    };
    refresh();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refresh);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', refresh);
      };
    }
    return undefined;
  }, []);

  const stopMouthMeter = useCallback(() => {
    if (mouthTimerRef.current) {
      window.clearInterval(mouthTimerRef.current);
      mouthTimerRef.current = 0;
    }
    setEnergy(0);
  }, []);

  const stopSpeaking = useCallback(() => {
    stopMouthMeter();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [stopMouthMeter]);

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore abort errors
      }
    }
    setInterimText('');
  }, []);

  const startListeningRef = useRef<() => void>(() => {});

  const speakJapanese = useCallback(
    (text: string, onDone?: () => void) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
        onDone?.();
        return;
      }
      stopSpeaking();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      utter.rate = speechRate;
      const chosen =
        voices.find((v) => v.voiceURI === selectedVoiceUri) ??
        voices[0] ??
        null;
      if (chosen) utter.voice = chosen;

      setVisualState('speaking');
      // Smooth cadence meter while Web Speech API plays
      mouthTimerRef.current = window.setInterval(() => {
        setEnergy(0.25 + Math.random() * 0.7);
      }, 95);

      utter.onboundary = () => {
        setEnergy(0.95);
      };
      utter.onend = () => {
        stopMouthMeter();
        setVisualState(callActiveRef.current ? 'listening' : 'idle');
        onDone?.();
      };
      utter.onerror = () => {
        stopMouthMeter();
        setVisualState(callActiveRef.current ? 'listening' : 'idle');
        onDone?.();
      };
      window.speechSynthesis.speak(utter);
    },
    [speechRate, voices, selectedVoiceUri, stopSpeaking, stopMouthMeter]
  );

  const handleSendText = useCallback(
    async (rawText: string, options?: { skipAppendUser?: boolean }) => {
      const text = rawText.trim();
      if (!text) return;

      setErrorMsg('');
      setLastFailedText('');
      stopListening();
      stopSpeaking();
      abortRef.current?.abort();

      const skipAppendUser = Boolean(options?.skipAppendUser);
      const currentTurns = turnsRef.current;
      let historyForApi: KaiwaTurn[];

      if (skipAppendUser) {
        const lastTurn = currentTurns[currentTurns.length - 1];
        historyForApi =
          lastTurn && lastTurn.role === 'user' && lastTurn.jp === text
            ? currentTurns.slice(0, -1)
            : currentTurns;
      } else {
        historyForApi = currentTurns;
        const userTurn: KaiwaTurn = {
          id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'user',
          jp: text,
          createdAt: Date.now(),
        };
        setTurns((prev) => [...prev, userTurn]);
        setInputText('');
      }

      setInterimText('');
      setVisualState('thinking');
      setMood('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const replyTurn = await sendKaiwaTurn({
          history: historyForApi,
          userText: text,
          level,
          scenarioId,
          includeTip: showTip,
          byok,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        setTurns((prev) => [...prev, replyTurn]);
        setMood(replyTurn.mood ?? 'happy');

        if (autoSpeak) {
          speakJapanese(replyTurn.jp, () => {
            if (callActiveRef.current) {
              startListeningRef.current();
            }
          });
        } else {
          setVisualState(callActiveRef.current ? 'listening' : 'idle');
          if (callActiveRef.current) {
            startListeningRef.current();
          }
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        const rawMessage =
          err instanceof Error ? err.message : 'Gagal terhubung ke AI.';
        const safeMessage = /Unexpected|JSON/i.test(rawMessage)
          ? 'Respons AI sempat terpotong atau tidak sesuai format. Silakan klik Coba Lagi.'
          : rawMessage;
        setLastFailedText(text);
        setErrorMsg(safeMessage);
        setVisualState('idle');
        setMood('calm');
        if (callActiveRef.current) {
          setCallActive(false);
          callActiveRef.current = false;
        }
      }
    },
    [level, scenarioId, showTip, byok, autoSpeak, speakJapanese, stopListening, stopSpeaking]
  );

  const startListening = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast.error('Browser ini belum mendukung SpeechRecognition. Gunakan Chrome/Edge atau input ketik.');
      return;
    }
    stopSpeaking();
    stopListening();
    setErrorMsg('');

    const rec = new Ctor();
    rec.lang = 'ja-JP';
    rec.continuous = false;
    rec.interimResults = true;
    recognitionRef.current = rec;
    setVisualState('listening');

    let finalTranscript = '';

    rec.onresult = (ev) => {
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        const part = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalTranscript += part;
        } else {
          interim += part;
        }
      }
      setInterimText((finalTranscript + interim).trim());
    };

    rec.onerror = (ev) => {
      if (ev.error === 'aborted') return;
      if (ev.error === 'not-allowed') {
        setErrorMsg('Izin mikrofon ditolak. Aktifkan izin mikrofon di browser lalu coba lagi.');
        setCallActive(false);
        callActiveRef.current = false;
      } else if (ev.error !== 'no-speech') {
        setErrorMsg(`Mikrofon error: ${ev.error}`);
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      const utterance = finalTranscript.trim();
      if (utterance) {
        void handleSendText(utterance);
      } else if (callActiveRef.current) {
        // Silently re-arm microphone in call mode if no speech was captured
        window.setTimeout(() => {
          if (callActiveRef.current && !recognitionRef.current) {
            startListeningRef.current();
          }
        }, 250);
      } else {
        setVisualState('idle');
      }
    };

    try {
      rec.start();
    } catch {
      setVisualState('idle');
    }
  }, [stopSpeaking, stopListening, handleSendText]);

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Clean teardown on unmount
  useEffect(() => {
    return () => {
      callActiveRef.current = false;
      abortRef.current?.abort();
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  const toggleCall = () => {
    if (callActive) {
      setCallActive(false);
      callActiveRef.current = false;
      abortRef.current?.abort();
      stopListening();
      stopSpeaking();
      setVisualState('idle');
      return;
    }
    if (!sttSupported) {
      toast.error('Mikrofon otomatis butuh Chrome/Edge. Kamu tetap bisa ngobrol lewat ketik.');
      return;
    }
    setCallActive(true);
    callActiveRef.current = true;
    startListening();
  };

  const handleInterrupt = () => {
    abortRef.current?.abort();
    stopSpeaking();
    if (callActiveRef.current && sttSupported) {
      startListening();
    } else {
      setVisualState('idle');
    }
  };

  const handleClear = () => {
    abortRef.current?.abort();
    stopSpeaking();
    stopListening();
    setCallActive(false);
    callActiveRef.current = false;
    setTurns([]);
    clearKaiwaHistory(userId);
    setVisualState('idle');
    setMood('happy');
    setErrorMsg('');
    setLastFailedText('');
    toast.success('Riwayat obrolan dibersihkan.');
  };

  const handleProviderChange = (nextProvider: KaiwaProviderMode) => {
    const preset = getProviderPreset(nextProvider);
    setByok((prev) => ({
      ...prev,
      provider: nextProvider,
      model: preset.defaultModel,
    }));
  };

  const statusText =
    visualState === 'listening'
      ? 'Mendengarkan...'
      : visualState === 'thinking'
        ? 'Philia sedang berpikir...'
        : visualState === 'speaking'
          ? 'Philia sedang berbicara...'
          : 'Siap mengobrol';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="card-pro p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <Mic className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
              Kaiwa AI — Latihan Ngobrol Jepang
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-[10px] font-bold text-sky-700 dark:text-sky-300 whitespace-nowrap">
              {byok.provider === 'relay' ? 'Philia AI Gratis' : activePreset.label}
            </span>
          </div>
          <p className="text-xs font-medium text-slate-500">
            Ngobrol langsung dengan suara browser (ja-JP), tanpa model lokal &amp; aman multi-user.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* JLPT Level Pills */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/15">
            {KAIWA_LEVELS.map((lv) => {
              const active = level === lv;
              return (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevel(lv)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-sky-500 text-[#06131f]'
                      : 'text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {lv}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
              showSettings
                ? 'bg-sky-500/15 border-sky-400/40 text-sky-700 dark:text-sky-300'
                : 'bg-slate-100 dark:bg-white/[0.07] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/[0.14]'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Pengaturan</span>
          </button>
        </div>
      </div>

      {/* Collapsible Settings Panel */}
      {showSettings && (
        <div className="card-pro p-4 sm:p-5 grid md:grid-cols-2 gap-5 animate-fade-in">
          <div className="space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Suara &amp; Tampilan
            </h3>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700" htmlFor="kaiwa-voice">
                Suara Jepang (TTS Browser)
              </label>
              <select
                id="kaiwa-voice"
                value={selectedVoiceUri}
                onChange={(e) => setSelectedVoiceUri(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900"
              >
                {voices.length === 0 ? (
                  <option value="">Suara default ja-JP browser</option>
                ) : (
                  voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <label htmlFor="kaiwa-rate">Kecepatan Bicara</label>
                <span className="tabular-nums text-sky-600 dark:text-sky-400">{speechRate.toFixed(2)}x</span>
              </div>
              <input
                id="kaiwa-rate"
                type="range"
                min={0.75}
                max={1.25}
                step={0.05}
                value={speechRate}
                onChange={(e) => setSpeechRate(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {[
                { label: 'Auto-Bicara', checked: autoSpeak, toggle: () => setAutoSpeak((v) => !v) },
                { label: 'Hiragana', checked: showReading, toggle: () => setShowReading((v) => !v) },
                { label: 'Terjemahan ID', checked: showTranslation, toggle: () => setShowTranslation((v) => !v) },
                { label: 'Tips Bahasa', checked: showTip, toggle: () => setShowTip((v) => !v) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={opt.toggle}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                    opt.checked
                      ? 'bg-sky-500/20 border-sky-400/50 text-sky-700 dark:text-sky-300'
                      : 'bg-slate-100 border-slate-200 text-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Provider Otak AI (Relay / BYOK)
            </h3>

            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700" htmlFor="kaiwa-provider">
                Pilih Provider
              </label>
              <select
                id="kaiwa-provider"
                value={byok.provider}
                onChange={(e) => handleProviderChange(e.target.value as KaiwaProviderMode)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900"
              >
                {KAIWA_PROVIDER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.badge}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 leading-relaxed">{activePreset.hint}</p>
            </div>

            {byok.provider !== 'relay' && (
              <div className="grid sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700" htmlFor="kaiwa-apikey">
                    API Key (Lokal Browser)
                  </label>
                  <input
                    id="kaiwa-apikey"
                    type="password"
                    value={byok.apiKey}
                    onChange={(e) => setByok((prev) => ({ ...prev, apiKey: e.target.value }))}
                    placeholder="Isi key pribadi kamu..."
                    autoComplete="off"
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700" htmlFor="kaiwa-model">
                    Model
                  </label>
                  <input
                    id="kaiwa-model"
                    type="text"
                    value={byok.model}
                    onChange={(e) => setByok((prev) => ({ ...prev, model: e.target.value }))}
                    placeholder={activePreset.defaultModel}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!sttSupported && (
        <div className="card-pro p-3 flex items-start gap-2.5 text-xs text-slate-600">
          <AlertCircle className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>
            Browser ini tidak mendukung <strong>Web SpeechRecognition</strong>. Kamu tetap bisa
            mengetik balasan Jepang dan mendengarkan suara Philia — gunakan <strong>Chrome / Edge</strong> untuk mode telepon suara penuh.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="card-pro p-3 border border-red-400/40 bg-red-500/10 flex flex-wrap items-center justify-between gap-2.5 text-xs text-red-600 dark:text-red-300">
          <div className="flex items-start gap-2.5 flex-1 min-w-[200px]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{errorMsg}</span>
          </div>
          {lastFailedText && (
            <button
              type="button"
              disabled={visualState === 'thinking'}
              onClick={() => void handleSendText(lastFailedText, { skipAppendUser: true })}
              className="px-3 py-1.5 rounded-lg border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 text-xs font-bold text-red-700 dark:text-red-200 inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </button>
          )}
        </div>
      )}

      {/* Main 2-column Kaiwa Studio */}
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        {/* Left: Avatar & Call Controls */}
        <div className="lg:col-span-5 card-pro p-4 sm:p-5 space-y-4">
          <PhiliaAvatarCanvas mood={mood} state={visualState} energy={energy} />

          <div className="flex items-center justify-center">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/12 border border-sky-400/25 text-xs font-bold text-sky-700 dark:text-sky-300">
              {visualState === 'thinking' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : visualState === 'listening' ? (
                <Mic className="w-3.5 h-3.5" />
              ) : visualState === 'speaking' ? (
                <Volume2 className="w-3.5 h-3.5" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {statusText}
            </span>
          </div>

          {interimText && (
            <div className="px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-400/25 text-xs font-semibold text-sky-700 dark:text-sky-200 text-center">
              “{interimText}”
            </div>
          )}

          {/* Call & Interrupt Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={toggleCall}
              className={`px-5 py-2.5 rounded-full text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer transition ${
                callActive
                  ? 'bg-rose-500 hover:bg-rose-400 text-white'
                  : 'bg-sky-400 hover:bg-sky-300 text-[#06131f]'
              }`}
            >
              {callActive ? (
                <>
                  <PhoneOff className="w-4 h-4" />
                  <span>通話終了 / Selesai</span>
                </>
              ) : (
                <>
                  <Phone className="w-4 h-4" />
                  <span>電話する / Mulai Ngobrol</span>
                </>
              )}
            </button>

            {(visualState === 'speaking' || visualState === 'thinking') && (
              <button
                type="button"
                onClick={handleInterrupt}
                className="px-3.5 py-2.5 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {visualState === 'speaking' ? (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span>Potong</span>
                  </>
                ) : (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Batal</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Scenario Selector */}
          <div className="space-y-2 pt-2 border-t border-slate-200/20">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Skenario Obrolan
            </div>
            <div className="flex flex-wrap gap-1.5">
              {KAIWA_SCENARIOS.map((sc) => {
                const active = sc.id === scenarioId;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setScenarioId(sc.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 border-sky-400/50 text-sky-700 dark:text-sky-300'
                        : 'bg-slate-100/80 dark:bg-white/[0.07] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/80 dark:hover:bg-white/[0.14]'
                    }`}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Transcript & Chat Input */}
        <div className="lg:col-span-7 card-pro p-4 sm:p-5 flex flex-col min-h-[460px] max-h-[680px]">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/20">
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 truncate">
                {activeScenario.label}{' '}
                <span className="text-sky-600 dark:text-sky-400 font-semibold text-xs">
                  {activeScenario.jpLabel}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                Level {level} • {turns.length} pesan tersimpan lokal
              </div>
            </div>
            {turns.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-500/15 text-[11px] font-bold text-slate-600 hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-3 pr-1">
            {turns.length === 0 ? (
              <div className="py-8 text-center space-y-4">
                <p className="text-xs sm:text-sm font-medium text-slate-500 max-w-md mx-auto">
                  Tekan <strong>電話する / Mulai Ngobrol</strong> atau pilih kalimat pembuka di bawah untuk mulai berlatih bersama Philia.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {activeScenario.starters.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => void handleSendText(phrase)}
                      className="px-3.5 py-2 rounded-2xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/30 text-xs font-semibold text-sky-700 dark:text-sky-300 transition cursor-pointer"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) => {
                const isUser = turn.role === 'user';
                return (
                  <div
                    key={turn.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-3.5 py-2.5 space-y-1 ${
                        isUser
                          ? 'bg-sky-500 text-[#06131f] font-semibold'
                          : 'bg-slate-100/80 text-slate-900 border border-slate-200/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm sm:text-[15px] leading-relaxed font-semibold">
                          {turn.jp}
                        </p>
                        {!isUser && (
                          <button
                            type="button"
                            onClick={() => speakJapanese(turn.jp)}
                            aria-label="Putar ulang suara"
                            className="p-1 rounded-lg hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 shrink-0 cursor-pointer"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      {!isUser && showReading && turn.reading && (
                        <p className="text-[11px] text-sky-700 dark:text-sky-300 leading-snug">
                          {turn.reading}
                        </p>
                      )}
                      {!isUser && showTranslation && turn.idText && (
                        <p className="text-xs text-slate-500 leading-snug pt-0.5">
                          {turn.idText}
                        </p>
                      )}
                      {!isUser && showTip && turn.tip && (
                        <p className="text-[11px] text-slate-600 pt-1.5 border-t border-slate-200/40">
                          💡 {turn.tip}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Text Input Fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendText(inputText);
            }}
            className="pt-3 border-t border-slate-200/20 flex items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ketik balasan Jepang (atau pakai mikrofon)..."
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || visualState === 'thinking'}
              className="px-4 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-50 text-[#06131f] text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
