import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  PlugZap,
  RefreshCw,
  Send,
  Settings2,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { listJapaneseBrowserVoices } from '../../lib/audiobookEngine';
import {
  clearKaiwaHistory,
  getMicSilenceMs,
  getProviderPreset,
  isValidGroqKey,
  isValidOpenAIKey,
  KaiwaApiError,
  KAIWA_MIC_SILENCE_OPTIONS,
  KAIWA_PROVIDER_PRESETS,
  KAIWA_SCENARIOS,
  loadKaiwaByokConfig,
  loadKaiwaHistory,
  loadKaiwaLanguage,
  loadKaiwaUiPrefs,
  resolveWhisperCredentials,
  saveKaiwaByokConfig,
  saveKaiwaHistory,
  saveKaiwaLanguage,
  saveKaiwaUiPrefs,
  sendKaiwaTurn,
  splitSentences,
  transcribeKaiwaAudioWithWhisper,
  type KaiwaByokConfig,
  type KaiwaLanguage,
  type KaiwaMicSilencePreset,
  type KaiwaMood,
  type KaiwaProviderMode,
  type KaiwaScenarioId,
  type KaiwaTurn,
} from '../../lib/kaiwaClient';
import {
  DEFAULT_VOICEVOX_URL,
  fetchVoicevoxSpeakers,
  loadVoicevoxConfig,
  saveVoicevoxConfig,
  synthesizeVoicevoxWav,
  type KaiwaTtsEngine,
  type VoicevoxConfig,
} from '../../services/voicevox';
import { PhiliaAvatarCanvas, type KaiwaVisualState } from './PhiliaAvatarCanvas';
import {
  clearAudioPresence,
  publishAudioPresence,
} from '../../lib/readerPresenceBridge';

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

function listEnglishBrowserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis
    .getVoices()
    .filter((v) => /^en([-_]|$)/i.test(v.lang));
}

const SAMPLE_VOICE_JP = 'こんにちは！今日も一緒に日本語を話しましょう。';
const SAMPLE_VOICE_EN = "Hi! Let's practice speaking English together today.";

interface KaiwaChatBubbleProps {
  turn: KaiwaTurn;
  language: KaiwaLanguage;
  showReading: boolean;
  showTranslation: boolean;
  showTip: boolean;
  onSpeak: (text: string) => void;
}

const KaiwaChatBubble = React.memo<KaiwaChatBubbleProps>(
  ({ turn, language, showReading, showTranslation, showTip, onSpeak }) => {
    const isUser = turn.role === 'user';
    return (
      <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
        <div
          style={
            isUser
              ? {
                  backgroundColor: 'var(--accent, #a8c7fa)',
                  color: 'var(--accent-on, #062e6f)',
                }
              : {
                  backgroundColor: 'var(--bg-elevated, #282a2c)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }
          }
          className={`max-w-[90%] sm:max-w-[82%] rounded-2xl px-3.5 py-2.5 space-y-1 ${
            isUser ? 'font-medium' : 'border'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm sm:text-[15px] leading-relaxed font-medium">
              {turn.jp}
            </p>
            {!isUser && (
              <button
                type="button"
                onClick={() => onSpeak(turn.jp)}
                aria-label="Putar ulang suara"
                style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                className="p-1 rounded-lg hover:bg-current/[0.08] shrink-0 cursor-pointer transition"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            )}
          </div>
          {!isUser && language === 'jp' && showReading && turn.reading && (
            <p
              className="text-[11px] leading-snug"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              {turn.reading}
            </p>
          )}
          {!isUser && showTranslation && turn.idText && (
            <p
              className="text-xs leading-snug pt-0.5"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              {turn.idText}
            </p>
          )}
          {!isUser && showTip && turn.tip && (
            <p
              className="text-[11px] pt-1.5 border-t"
              style={{
                color: 'var(--text-secondary, #c4c7c5)',
                borderColor: 'var(--border-subtle, #333537)',
              }}
            >
              {turn.tip}
            </p>
          )}
        </div>
      </div>
    );
  }
);
KaiwaChatBubble.displayName = 'KaiwaChatBubble';

interface KaiwaSectionProps {
  userId: string;
}

export const KaiwaSection: React.FC<KaiwaSectionProps> = ({ userId }) => {
  const initialPrefs = useMemo(() => loadKaiwaUiPrefs(), []);
  const [language, setLanguage] = useState<KaiwaLanguage>(loadKaiwaLanguage);
  const [turns, setTurns] = useState<KaiwaTurn[]>(() =>
    loadKaiwaHistory(userId, loadKaiwaLanguage())
  );
  const [scenarioId, setScenarioId] = useState<KaiwaScenarioId>('free');
  const [showReading, setShowReading] = useState(initialPrefs.showReading);
  const [showTranslation, setShowTranslation] = useState(initialPrefs.showTranslation);
  const [showTip, setShowTip] = useState(initialPrefs.showTip);
  const [autoSpeak, setAutoSpeak] = useState(initialPrefs.autoSpeak);
  const [speechRate, setSpeechRate] = useState(initialPrefs.speechRate);
  const [micSilencePreset, setMicSilencePreset] = useState<KaiwaMicSilencePreset>(
    initialPrefs.micSilencePreset
  );
  const [selectedVoiceUri, setSelectedVoiceUri] = useState('');
  const [jpVoices, setJpVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [enVoices, setEnVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [showSettings, setShowSettings] = useState(false);

  const [byok, setByok] = useState<KaiwaByokConfig>(loadKaiwaByokConfig);
  const [voicevox, setVoicevox] = useState<VoicevoxConfig>(loadVoicevoxConfig);
  const [vvLoading, setVvLoading] = useState(false);
  const [vvError, setVvError] = useState('');
  const [testingVoice, setTestingVoice] = useState(false);
  const [voiceTestError, setVoiceTestError] = useState('');

  const [inputText, setInputText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [whisperRecording, setWhisperRecording] = useState(false);
  const [whisperTranscribing, setWhisperTranscribing] = useState(false);
  const [whisperDisabledByAuth, setWhisperDisabledByAuth] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [parseWarnMsg, setParseWarnMsg] = useState('');
  const [lastFailedText, setLastFailedText] = useState('');

  const [callActive, setCallActive] = useState(false);
  const [visualState, setVisualState] = useState<KaiwaVisualState>('idle');
  const [mood, setMood] = useState<KaiwaMood>('happy');
  const [energy, setEnergy] = useState(0);

  const callActiveRef = useRef(false);
  const languageRef = useRef<KaiwaLanguage>(language);
  const micSilenceMsRef = useRef<number>(getMicSilenceMs(initialPrefs.micSilencePreset));
  const byokRef = useRef<KaiwaByokConfig>(byok);
  const toastCooldownRef = useRef<Map<string, number>>(new Map());
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const vadHasSpeechRef = useRef(false);
  const vadLastVoiceAtRef = useRef(0);
  const whisperShouldSendRef = useRef(false);
  const whisperAbortRef = useRef<AbortController | null>(null);
  const whisperDisabledByAuthRef = useRef(false);
  const silenceTimerRef = useRef<number | null>(null);
  const sttRestartTimerRef = useRef<number | null>(null);
  const sttFinalRef = useRef('');
  const sttInterimRef = useRef('');
  const sttListeningRef = useRef(false);
  const sttDispatchedRef = useRef(false);
  const isSendingRef = useRef(false);
  const requestIdRef = useRef(0);
  const abortReasonRef = useRef<'none' | 'user'>('none');
  const abortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const mouthTimerRef = useRef<number>(0);
  const vvWarnedAtRef = useRef(0);
  const lastSpeechAtRef = useRef(0);
  const chatListRef = useRef<HTMLDivElement>(null);
  const turnsRef = useRef<KaiwaTurn[]>(turns);

  const showDedupToast = useCallback(
    (id: string, message: string, kind: 'error' | 'info' = 'info', cooldownMs = 8000) => {
      const now = Date.now();
      const prev = toastCooldownRef.current.get(id) ?? 0;
      if (now - prev < cooldownMs) return;
      toastCooldownRef.current.set(id, now);
      if (kind === 'error') {
        toast.error(message, { id, duration: 4000 });
      } else {
        toast(message, { id, icon: 'ℹ️', duration: 4000 });
      }
    },
    []
  );

  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);

  useEffect(() => {
    byokRef.current = byok;
  }, [byok]);

  useEffect(() => {
    languageRef.current = language;
    saveKaiwaLanguage(language);
  }, [language]);

  useEffect(() => {
    micSilenceMsRef.current = getMicSilenceMs(micSilencePreset);
    saveKaiwaUiPrefs({
      showReading,
      showTranslation,
      showTip,
      autoSpeak,
      speechRate,
      micSilencePreset,
    });
  }, [showReading, showTranslation, showTip, autoSpeak, speechRate, micSilencePreset]);

  useEffect(() => {
    saveKaiwaHistory(userId, language, turns);
    const list = chatListRef.current;
    if (list) {
      list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' });
    }
  }, [userId, language, turns]);

  useEffect(() => {
    saveKaiwaByokConfig(byok);
    whisperDisabledByAuthRef.current = false;
    setWhisperDisabledByAuth(false);
  }, [byok]);

  useEffect(() => {
    saveVoicevoxConfig(voicevox);
  }, [voicevox]);

  useEffect(() => {
    callActiveRef.current = callActive;
  }, [callActive]);

  const kaiwaPresenceStartRef = useRef<number>(Date.now());
  useEffect(() => {
    const active =
      callActive || visualState === 'listening' || visualState === 'speaking';
    if (!active) {
      clearAudioPresence();
      return;
    }
    if (!callActive && visualState === 'listening') {
      kaiwaPresenceStartRef.current = Date.now();
    }
    publishAudioPresence({
      active: true,
      appMode: 'tracker',
      activityType: 2,
      title: language === 'en' ? 'Kaiwa AI (English)' : 'Kaiwa AI (日本語)',
      statusText: callActive
        ? visualState === 'speaking'
          ? 'Voice Call · Philia berbicara'
          : 'Voice Call · Listening'
        : visualState === 'speaking'
          ? 'Mendengarkan Philia'
          : 'Berbicara dengan Philia',
      state: 'reading',
      startTimestamp: kaiwaPresenceStartRef.current,
      smallText: 'Philia Tracker',
    });
  }, [callActive, visualState, language]);

  useEffect(() => () => {
    clearAudioPresence();
  }, []);

  const sttSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const whisperCreds = useMemo(() => resolveWhisperCredentials(byok), [byok]);
  const hasValidOpenAIWhisper = useMemo(
    () => Boolean(whisperCreds?.provider === 'openai' && isValidOpenAIKey(whisperCreds.apiKey)),
    [whisperCreds]
  );
  const hasValidGroqWhisper = useMemo(
    () => Boolean(whisperCreds?.provider === 'groq' && isValidGroqKey(whisperCreds.apiKey)),
    [whisperCreds]
  );
  const whisperReady = useMemo(
    () =>
      !whisperDisabledByAuth &&
      (hasValidOpenAIWhisper || hasValidGroqWhisper) &&
      typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia),
    [whisperDisabledByAuth, hasValidOpenAIWhisper, hasValidGroqWhisper]
  );
  const activeScenario = useMemo(
    () => KAIWA_SCENARIOS.find((s) => s.id === scenarioId) ?? KAIWA_SCENARIOS[0],
    [scenarioId]
  );
  const activePreset = useMemo(() => getProviderPreset(byok.provider), [byok.provider]);
  const activeVoices = language === 'en' ? enVoices : jpVoices;
  const activeStarters =
    language === 'en' ? activeScenario.enStarters : activeScenario.jpStarters;

  // Warm up browser TTS voices immediately on mount so first reply speaks with zero lag
  useEffect(() => {
    const refresh = () => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const ja = listJapaneseBrowserVoices();
      const en = listEnglishBrowserVoices();
      setJpVoices(ja);
      setEnVoices(en);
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

  // Keep selectedVoiceUri synced to active language's voice list
  useEffect(() => {
    const list = language === 'en' ? enVoices : jpVoices;
    if (list.length === 0) {
      setSelectedVoiceUri('');
      return;
    }
    if (!list.some((v) => v.voiceURI === selectedVoiceUri)) {
      setSelectedVoiceUri(list[0].voiceURI);
    }
  }, [language, jpVoices, enVoices, selectedVoiceUri]);

  const stopMouthMeter = useCallback(() => {
    if (mouthTimerRef.current) {
      window.clearInterval(mouthTimerRef.current);
      mouthTimerRef.current = 0;
    }
    setEnergy(0);
  }, []);

  const stopSpeaking = useCallback(() => {
    stopMouthMeter();
    setTestingVoice(false);
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, [stopMouthMeter]);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearSttRestartTimer = useCallback(() => {
    if (sttRestartTimerRef.current !== null) {
      window.clearTimeout(sttRestartTimerRef.current);
      sttRestartTimerRef.current = null;
    }
  }, []);

  const cleanupWhisperMedia = useCallback(() => {
    if (vadTimerRef.current !== null) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore track stop error
        }
      });
      mediaStreamRef.current = null;
    }
  }, []);

  const stopWhisperRecording = useCallback(
    (shouldSend = false) => {
      whisperShouldSendRef.current = shouldSend;
      if (!shouldSend && whisperAbortRef.current) {
        whisperAbortRef.current.abort();
        whisperAbortRef.current = null;
        setWhisperTranscribing(false);
      }
      if (vadTimerRef.current !== null) {
        window.clearInterval(vadTimerRef.current);
        vadTimerRef.current = null;
      }
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          cleanupWhisperMedia();
          mediaRecorderRef.current = null;
          setWhisperRecording(false);
        }
      } else {
        cleanupWhisperMedia();
        mediaRecorderRef.current = null;
        setWhisperRecording(false);
      }
    },
    [cleanupWhisperMedia]
  );

  const stopListening = useCallback(() => {
    sttListeningRef.current = false;
    sttDispatchedRef.current = true;
    clearSilenceTimer();
    clearSttRestartTimer();
    stopWhisperRecording(false);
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
    sttFinalRef.current = '';
    sttInterimRef.current = '';
    setInterimText('');
  }, [clearSilenceTimer, clearSttRestartTimer, stopWhisperRecording]);

  const startListeningRef = useRef<(preserveBuffer?: boolean) => void>(() => {});

  const speakBrowserSentences = useCallback(
    (
      sentences: string[],
      lang: KaiwaLanguage,
      onDone?: () => void,
      onError?: (msg: string) => void
    ) => {
      const queue = sentences.map((s) => s.trim()).filter(Boolean);
      if (
        typeof window === 'undefined' ||
        !('speechSynthesis' in window) ||
        queue.length === 0
      ) {
        if (queue.length > 0) {
          onError?.('Browser ini tidak mendukung Web SpeechSynthesis.');
        }
        setVisualState(callActiveRef.current ? 'listening' : 'idle');
        onDone?.();
        return;
      }

      window.speechSynthesis.cancel();
      const list = lang === 'en' ? enVoices : jpVoices;
      const chosen =
        list.find((v) => v.voiceURI === selectedVoiceUri) ?? list[0] ?? null;

      setVisualState('speaking');
      mouthTimerRef.current = window.setInterval(() => {
        setEnergy(0.25 + Math.random() * 0.7);
      }, 95);

      let idx = 0;
      const playNext = () => {
        if (idx >= queue.length) {
          stopMouthMeter();
          setVisualState(callActiveRef.current ? 'listening' : 'idle');
          onDone?.();
          return;
        }
        const utter = new SpeechSynthesisUtterance(queue[idx]);
        idx += 1;
        utter.lang = lang === 'en' ? 'en-US' : 'ja-JP';
        utter.rate = speechRate;
        if (chosen) utter.voice = chosen;
        utter.onboundary = () => {
          setEnergy(0.95);
        };
        utter.onend = () => {
          playNext();
        };
        utter.onerror = (ev) => {
          stopMouthMeter();
          if (ev.error !== 'interrupted' && ev.error !== 'canceled') {
            onError?.('Gagal memutar suara browser TTS.');
          }
          setVisualState(callActiveRef.current ? 'listening' : 'idle');
          onDone?.();
        };
        window.speechSynthesis.speak(utter);
      };

      playNext();
    },
    [speechRate, enVoices, jpVoices, selectedVoiceUri, stopMouthMeter]
  );

  const speakSentences = useCallback(
    (
      sentences: string[],
      onDone?: () => void,
      options?: {
        skipFallbackToast?: boolean;
        onError?: (msg: string) => void;
        onFirstAudioStart?: () => void;
      }
    ) => {
      const queue = sentences.map((s) => s.trim()).filter(Boolean);
      if (queue.length === 0) {
        onDone?.();
        return;
      }
      stopSpeaking();
      const lang = languageRef.current;

      if (lang === 'jp' && voicevox.engine === 'voicevox') {
        const controller = new AbortController();
        ttsAbortRef.current = controller;
        setVisualState('speaking');
        mouthTimerRef.current = window.setInterval(() => {
          setEnergy(0.2 + Math.random() * 0.45);
        }, 120);

        const prefetchCache = new Map<number, Promise<Blob>>();
        const fetchIdx = (i: number): Promise<Blob> => {
          const cached = prefetchCache.get(i);
          if (cached) return cached;
          const p = synthesizeVoicevoxWav(queue[i], {
            baseUrl: voicevox.url,
            speakerId: voicevox.speakerId,
            speedScale: voicevox.speedScale,
            signal: controller.signal,
          });
          prefetchCache.set(i, p);
          return p;
        };

        let firstStarted = false;
        const playIndex = (i: number) => {
          if (controller.signal.aborted) return;
          if (i >= queue.length) {
            stopSpeaking();
            setVisualState(callActiveRef.current ? 'listening' : 'idle');
            onDone?.();
            return;
          }

          void fetchIdx(i)
            .then((blob) => {
              if (controller.signal.aborted) return;
              // Pre-fetch next sentence immediately in the background while current plays
              if (i + 1 < queue.length) {
                void fetchIdx(i + 1).catch(() => {});
              }
              const url = URL.createObjectURL(blob);
              const audio = new Audio(url);
              if (audioUrlRef.current) {
                URL.revokeObjectURL(audioUrlRef.current);
              }
              audioUrlRef.current = url;
              audioElRef.current = audio;

              if (!firstStarted) {
                firstStarted = true;
                options?.onFirstAudioStart?.();
              }

              stopMouthMeter();
              mouthTimerRef.current = window.setInterval(() => {
                setEnergy(0.28 + Math.random() * 0.7);
              }, 90);

              audio.onended = () => {
                if (audioUrlRef.current === url) {
                  URL.revokeObjectURL(url);
                  audioUrlRef.current = null;
                }
                playIndex(i + 1);
              };
              audio.onerror = () => {
                stopSpeaking();
                const remaining = queue.slice(i);
                options?.onError?.('Gagal memutar audio WAV dari VOICEVOX.');
                speakBrowserSentences(remaining, 'jp', onDone);
              };
              void audio.play().catch(() => {
                if (controller.signal.aborted) return;
                stopSpeaking();
                options?.onError?.('Browser memblokir pemutaran audio otomatis.');
                speakBrowserSentences(queue.slice(i), 'jp', onDone);
              });
            })
            .catch((err) => {
              if ((err as Error)?.name === 'AbortError' || controller.signal.aborted) {
                return;
              }
              stopSpeaking();
              const msg =
                err instanceof Error
                  ? err.message
                  : 'VOICEVOX tidak terjangkau.';
              options?.onError?.(msg);
              if (!options?.skipFallbackToast) {
                const now = Date.now();
                if (now - vvWarnedAtRef.current > 12000) {
                  vvWarnedAtRef.current = now;
                  toast('VOICEVOX tidak terjangkau — memakai suara browser sementara.', {
                    id: 'kaiwa-vv-fallback',
                    icon: '⚠️',
                    duration: 3500,
                  });
                }
              }
              speakBrowserSentences(queue.slice(i), 'jp', onDone);
            });
        };

        playIndex(0);
        return;
      }

      options?.onFirstAudioStart?.();
      speakBrowserSentences(queue, lang, onDone, options?.onError);
    },
    [stopSpeaking, stopMouthMeter, voicevox, speakBrowserSentences]
  );

  const speakUtterance = useCallback(
    (
      text: string,
      onDone?: () => void,
      options?: {
        skipFallbackToast?: boolean;
        onError?: (msg: string) => void;
        onFirstAudioStart?: () => void;
      }
    ) => {
      speakSentences(splitSentences(text), onDone, options);
    },
    [speakSentences]
  );

  const handleToggleVoiceTest = () => {
    setVoiceTestError('');
    if (testingVoice) {
      stopSpeaking();
      setVisualState('idle');
      return;
    }
    const sample = language === 'en' ? SAMPLE_VOICE_EN : SAMPLE_VOICE_JP;
    setTestingVoice(true);
    speakUtterance(
      sample,
      () => {
        setTestingVoice(false);
        setVisualState('idle');
      },
      {
        skipFallbackToast: true,
        onError: (msg) => {
          setVoiceTestError(msg);
          setTestingVoice(false);
        },
      }
    );
  };

  const handleSendText = useCallback(
    async (rawText: string, options?: { skipAppendUser?: boolean }) => {
      const text = rawText.trim();
      if (!text) return;

      // Guard against duplicate parallel sends instead of silently aborting the active request
      if (isSendingRef.current) {
        return;
      }

      isSendingRef.current = true;
      const reqId = ++requestIdRef.current;
      abortReasonRef.current = 'none';
      const wasAbortedByUser = (): boolean => abortReasonRef.current === 'user';

      setErrorMsg('');
      setParseWarnMsg('');
      setLastFailedText('');
      stopListening();
      stopSpeaking();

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
        const nextTurns = [...currentTurns, userTurn];
        turnsRef.current = nextTurns;
        setTurns(nextTurns);
        setInputText('');
      }

      setInterimText('');
      setVisualState('thinking');
      setMood('thinking');

      const controller = new AbortController();
      abortRef.current = controller;

      const tSendStart = performance.now();
      const sttSilenceMs =
        lastSpeechAtRef.current > 0
          ? Math.round(tSendStart - lastSpeechAtRef.current)
          : 0;
      lastSpeechAtRef.current = 0;

      let tFirstSentenceMs = 0;
      let tTtsStartMs = 0;
      let earlyStarted = false;
      let earlyFinished = false;
      let apiFinished = false;
      let earlySentence = '';
      let tailSentences: string[] = [];

      const finishTurnAudio = () => {
        if (callActiveRef.current) {
          startListeningRef.current(false);
        } else {
          setVisualState('idle');
        }
      };

      const logLatency = (aiTotalMs: number) => {
        if (import.meta.env.DEV) {
          console.debug('[Kaiwa Latency]', {
            sttSilenceMs,
            aiFirstSentenceMs: tFirstSentenceMs,
            aiTotalMs,
            ttsStartMs: tTtsStartMs,
            earlyStreamed: earlyStarted,
          });
        }
      };

      let succeeded = false;
      try {
        const replyTurn = await sendKaiwaTurn({
          history: historyForApi,
          userText: text,
          language: languageRef.current,
          scenarioId,
          includeTip: showTip,
          fastCallMode: callActiveRef.current,
          byok,
          signal: controller.signal,
          onEarlyFirstSentence: autoSpeak
            ? (firstSentence) => {
                if (controller.signal.aborted || earlyStarted) return;
                earlyStarted = true;
                earlySentence = firstSentence;
                tFirstSentenceMs = Math.round(performance.now() - tSendStart);
                speakSentences(
                  [firstSentence],
                  () => {
                    earlyFinished = true;
                    if (apiFinished) {
                      if (tailSentences.length > 0) {
                        const rest = tailSentences;
                        tailSentences = [];
                        speakSentences(rest, finishTurnAudio);
                      } else {
                        finishTurnAudio();
                      }
                    }
                  },
                  {
                    onFirstAudioStart: () => {
                      tTtsStartMs = Math.round(performance.now() - tSendStart);
                    },
                  }
                );
              }
            : undefined,
        });
        if (controller.signal.aborted && wasAbortedByUser()) {
          return;
        }

        succeeded = true;
        apiFinished = true;
        const aiTotalMs = Math.round(performance.now() - tSendStart);

        if (replyTurn.parseWarning) {
          setParseWarnMsg(replyTurn.parseWarning);
        }

        // Append reply immediately and keep turnsRef in sync
        const updatedTurns = [...turnsRef.current, replyTurn];
        turnsRef.current = updatedTurns;
        setTurns(updatedTurns);
        setMood(replyTurn.mood ?? 'happy');

        if (autoSpeak) {
          if (earlyStarted) {
            if (replyTurn.jp.startsWith(earlySentence)) {
              tailSentences = splitSentences(
                replyTurn.jp.slice(earlySentence.length)
              );
            } else {
              const all = splitSentences(replyTurn.jp);
              tailSentences = all.slice(1);
            }
            if (earlyFinished) {
              if (tailSentences.length > 0) {
                const rest = tailSentences;
                tailSentences = [];
                speakSentences(rest, finishTurnAudio);
              } else {
                finishTurnAudio();
              }
            }
          } else {
            speakUtterance(replyTurn.jp, finishTurnAudio, {
              onFirstAudioStart: () => {
                tTtsStartMs = Math.round(performance.now() - tSendStart);
                logLatency(aiTotalMs);
              },
            });
          }
        } else {
          finishTurnAudio();
        }

        if (earlyStarted || !autoSpeak) {
          logLatency(aiTotalMs);
        }
      } catch (err) {
        const isUserAbort =
          (err as Error)?.name === 'AbortError' && wasAbortedByUser();
        if (isUserAbort) {
          return;
        }
        console.error('[Kaiwa AI Send Error]', {
          provider: byok.provider,
          model: byok.model,
          error: err,
        });
        stopSpeaking();
        const rawMessage =
          err instanceof Error ? err.message : 'Gagal terhubung ke AI.';
        const safeMessage =
          (err as Error)?.name === 'AbortError'
            ? 'Permintaan ke AI dibatalkan atau timeout. Silakan klik Coba Lagi.'
            : /Unexpected|JSON/i.test(rawMessage)
              ? 'Respons AI sempat terpotong atau tidak sesuai format JSON. Silakan klik Coba Lagi.'
              : rawMessage;
        setLastFailedText(text);
        setErrorMsg(safeMessage);
        setVisualState('idle');
        setMood('calm');
        if (callActiveRef.current) {
          setCallActive(false);
          callActiveRef.current = false;
        }
      } finally {
        if (reqId === requestIdRef.current) {
          isSendingRef.current = false;
          abortRef.current = null;
          if (!succeeded) {
            setVisualState((prev) =>
              prev === 'thinking' ? (callActiveRef.current ? 'listening' : 'idle') : prev
            );
          }
        }
      }
    },
    [
      scenarioId,
      showTip,
      byok,
      autoSpeak,
      speakSentences,
      speakUtterance,
      stopListening,
      stopSpeaking,
    ]
  );

  const flushMicAndSend = useCallback(() => {
    if (sttDispatchedRef.current || isSendingRef.current) return;
    const sep = languageRef.current === 'en' ? ' ' : '';
    const utterance = [sttFinalRef.current, sttInterimRef.current]
      .filter((s) => s && s.trim())
      .join(sep)
      .trim();
    if (!utterance) return;

    sttDispatchedRef.current = true;
    sttListeningRef.current = false;
    clearSilenceTimer();
    clearSttRestartTimer();
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
    sttFinalRef.current = '';
    sttInterimRef.current = '';
    setInterimText('');
    void handleSendText(utterance);
  }, [clearSilenceTimer, clearSttRestartTimer, handleSendText]);

  const finishWhisperAndSend = useCallback(() => {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') return;
    stopWhisperRecording(true);
  }, [stopWhisperRecording]);

  const startWhisperRecording = useCallback(async () => {
    if (whisperDisabledByAuthRef.current) return false;
    const creds = resolveWhisperCredentials(byokRef.current);
    const isValidCred =
      creds &&
      (creds.provider === 'groq'
        ? isValidGroqKey(creds.apiKey)
        : isValidOpenAIKey(creds.apiKey));
    if (!isValidCred || typeof MediaRecorder === 'undefined') {
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!callActiveRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      whisperShouldSendRef.current = false;
      vadHasSpeechRef.current = false;
      vadLastVoiceAtRef.current = performance.now();

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const shouldSend = whisperShouldSendRef.current;
        whisperShouldSendRef.current = false;
        const blobType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: blobType });
        audioChunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupWhisperMedia();
        setWhisperRecording(false);

        if (!shouldSend || blob.size < 1200) {
          if (shouldSend && callActiveRef.current && !isSendingRef.current) {
            startListeningRef.current(false);
          } else if (!isSendingRef.current) {
            setVisualState('idle');
          }
          return;
        }

        setWhisperTranscribing(true);
        setVisualState('thinking');
        const ctrl = new AbortController();
        whisperAbortRef.current = ctrl;

        void transcribeKaiwaAudioWithWhisper(blob, byokRef.current, ctrl.signal)
          .then((transcript) => {
            whisperAbortRef.current = null;
            setWhisperTranscribing(false);
            if (!transcript.trim()) {
              if (callActiveRef.current && !isSendingRef.current) {
                startListeningRef.current(false);
              } else {
                setVisualState('idle');
              }
              return;
            }
            void handleSendText(transcript);
          })
          .catch((err) => {
            whisperAbortRef.current = null;
            setWhisperTranscribing(false);
            if ((err as Error)?.name === 'AbortError') return;
            const msg = err instanceof Error ? err.message : 'Gagal mentranskripsi audio.';
            const isAuthError =
              (err instanceof KaiwaApiError && err.status === 401) ||
              /401|tidak valid untuk Whisper|Incorrect API key/i.test(msg);
            if (isAuthError) {
              whisperDisabledByAuthRef.current = true;
              setWhisperDisabledByAuth(true);
              setErrorMsg('');
              toast('API key tidak valid untuk Whisper — beralih ke mikrofon browser.', {
                id: 'kaiwa-whisper-401',
                icon: '⚠️',
                duration: 4000,
              });
              if (callActiveRef.current && getSpeechRecognitionCtor()) {
                startListeningRef.current(false);
              } else {
                setVisualState('idle');
              }
              return;
            }
            console.error('[Kaiwa Whisper Error]', err);
            setErrorMsg(msg);
            setCallActive(false);
            callActiveRef.current = false;
            setVisualState('idle');
          });
      };

      recorder.start(250);
      setWhisperRecording(true);
      setVisualState('listening');
      setErrorMsg('');

      // Lightweight RMS silence monitor honoring micSilencePreset (Manual = wait for button)
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        try {
          const ctx = new AudioCtxCtor();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const data = new Uint8Array(analyser.fftSize);
          vadTimerRef.current = window.setInterval(() => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            const now = performance.now();
            if (rms > 0.025) {
              vadHasSpeechRef.current = true;
              vadLastVoiceAtRef.current = now;
              lastSpeechAtRef.current = now;
            }
            const limitMs = micSilenceMsRef.current;
            if (
              limitMs > 0 &&
              vadHasSpeechRef.current &&
              now - vadLastVoiceAtRef.current >= limitMs
            ) {
              stopWhisperRecording(true);
            }
          }, 120);
        } catch {
          // VAD optional; user can still click Kirim Sekarang
        }
      }
      return true;
    } catch (err) {
      cleanupWhisperMedia();
      setWhisperRecording(false);
      console.error('[Kaiwa Whisper Mic Error]', err);
      setErrorMsg('Izin mikrofon ditolak atau perangkat audio tidak tersedia.');
      setCallActive(false);
      callActiveRef.current = false;
      setVisualState('idle');
      return false;
    }
  }, [cleanupWhisperMedia, stopWhisperRecording, handleSendText]);

  const discardMicBuffer = useCallback(() => {
    clearSilenceTimer();
    if (whisperRecording) {
      stopWhisperRecording(false);
      if (callActiveRef.current) {
        window.setTimeout(() => {
          if (callActiveRef.current && !isSendingRef.current) {
            startListeningRef.current(false);
          }
        }, 120);
      }
      return;
    }
    sttFinalRef.current = '';
    sttInterimRef.current = '';
    setInterimText('');
  }, [clearSilenceTimer, whisperRecording, stopWhisperRecording]);

  const startListening = useCallback(
    (preserveBuffer = false) => {
      stopSpeaking();
      clearSttRestartTimer();

      // Mode otomatis tunggal: selalu prioritaskan Whisper API (Auto-Detect campuran bahasa)
      // hanya jika key OpenAI (`sk-`) atau Groq (`gsk_`) valid dan tidak dinonaktifkan karena 401.
      const activeWhisperCreds = !whisperDisabledByAuthRef.current
        ? resolveWhisperCredentials(byokRef.current)
        : null;
      const canStartWhisper = Boolean(
        activeWhisperCreds &&
          (activeWhisperCreds.provider === 'groq'
            ? isValidGroqKey(activeWhisperCreds.apiKey)
            : isValidOpenAIKey(activeWhisperCreds.apiKey)) &&
          typeof MediaRecorder !== 'undefined'
      );
      if (canStartWhisper) {
        if (recognitionRef.current) {
          const old = recognitionRef.current;
          recognitionRef.current = null;
          old.onresult = null;
          old.onerror = null;
          old.onend = null;
          try {
            old.abort();
          } catch {
            // ignore
          }
        }
        clearSilenceTimer();
        setInterimText('');
        void startWhisperRecording();
        return;
      }

      // Fallback hening ke SpeechRecognition browser tanpa spam toast
      stopWhisperRecording(false);

      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        showDedupToast(
          'kaiwa-stt-unsupported',
          'Browser ini belum mendukung SpeechRecognition. Gunakan Chrome/Edge atau input ketik.',
          'error'
        );
        return;
      }

      const existing = recognitionRef.current;
      if (existing) {
        recognitionRef.current = null;
        existing.onresult = null;
        existing.onerror = null;
        existing.onend = null;
        try {
          existing.abort();
        } catch {
          // ignore abort errors
        }
      }

      if (!preserveBuffer) {
        clearSilenceTimer();
        sttFinalRef.current = '';
        sttInterimRef.current = '';
        sttDispatchedRef.current = false;
        setInterimText('');
        setErrorMsg('');
      }

      const rec = new Ctor();
      rec.lang = languageRef.current === 'en' ? 'en-US' : 'ja-JP';
      rec.continuous = true;
      rec.interimResults = true;
      recognitionRef.current = rec;
      sttListeningRef.current = true;
      setVisualState('listening');

      const joinTranscript = (a: string, b: string) => {
        const sep = languageRef.current === 'en' ? ' ' : '';
        return [a.trim(), b.trim()].filter(Boolean).join(sep).trim();
      };

      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const res = ev.results[i];
          const part = res[0]?.transcript ?? '';
          if (res.isFinal) {
            sttFinalRef.current = joinTranscript(sttFinalRef.current, part);
          } else {
            interim += part;
          }
        }
        sttInterimRef.current = interim.trim();
        const combined = joinTranscript(sttFinalRef.current, sttInterimRef.current);
        setInterimText(combined);

        // Reset silence debounce on EVERY interim or final speech result so pauses mid-sentence never cut off
        clearSilenceTimer();
        if (combined) {
          lastSpeechAtRef.current = performance.now();
          const timeoutMs = micSilenceMsRef.current;
          if (timeoutMs > 0) {
            silenceTimerRef.current = window.setTimeout(() => {
              flushMicAndSend();
            }, timeoutMs);
          }
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'aborted') return;
        if (ev.error === 'not-allowed') {
          clearSilenceTimer();
          clearSttRestartTimer();
          sttListeningRef.current = false;
          setErrorMsg(
            'Izin mikrofon ditolak. Aktifkan izin mikrofon di browser lalu coba lagi.'
          );
          setCallActive(false);
          callActiveRef.current = false;
          setVisualState('idle');
        } else if (ev.error !== 'no-speech') {
          setErrorMsg(`Mikrofon error: ${ev.error}`);
        }
      };

      rec.onend = () => {
        recognitionRef.current = null;
        if (sttDispatchedRef.current) return;

        // Preserve any spoken interim text when Chrome stops recognition during a thinking pause
        if (sttInterimRef.current) {
          sttFinalRef.current = joinTranscript(sttFinalRef.current, sttInterimRef.current);
          sttInterimRef.current = '';
          setInterimText(sttFinalRef.current);
        }

        // Do NOT auto-send prematurely on onend; restart while call is active & wait for silence timeout or Manual send
        if (sttListeningRef.current && callActiveRef.current && !isSendingRef.current) {
          clearSttRestartTimer();
          sttRestartTimerRef.current = window.setTimeout(() => {
            if (
              sttListeningRef.current &&
              callActiveRef.current &&
              !sttDispatchedRef.current &&
              !recognitionRef.current &&
              !isSendingRef.current
            ) {
              startListeningRef.current(true);
            }
          }, 150);
        } else if (!isSendingRef.current) {
          setVisualState('idle');
        }
      };

      try {
        rec.start();
      } catch (err) {
        console.error('[Kaiwa STT Start Error]', err);
        sttListeningRef.current = false;
        setVisualState('idle');
      }
    },
    [
      stopSpeaking,
      clearSilenceTimer,
      clearSttRestartTimer,
      flushMicAndSend,
      startWhisperRecording,
      stopWhisperRecording,
      showDedupToast,
    ]
  );

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  // Clean teardown on unmount
  useEffect(() => {
    return () => {
      callActiveRef.current = false;
      abortReasonRef.current = 'user';
      abortRef.current?.abort();
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  const handleLanguageChange = (nextLang: KaiwaLanguage) => {
    if (nextLang === language) return;
    abortReasonRef.current = 'user';
    abortRef.current?.abort();
    isSendingRef.current = false;
    stopListening();
    stopSpeaking();
    setCallActive(false);
    callActiveRef.current = false;
    setErrorMsg('');
    setParseWarnMsg('');
    setLastFailedText('');
    setVoiceTestError('');
    setVisualState('idle');
    setMood('happy');
    setLanguage(nextLang);
    const nextHistory = loadKaiwaHistory(userId, nextLang);
    turnsRef.current = nextHistory;
    setTurns(nextHistory);
  };

  const toggleCall = () => {
    if (callActive) {
      setCallActive(false);
      callActiveRef.current = false;
      abortReasonRef.current = 'user';
      abortRef.current?.abort();
      isSendingRef.current = false;
      stopListening();
      stopSpeaking();
      setVisualState('idle');
      return;
    }
    if (!sttSupported && !whisperReady) {
      showDedupToast(
        'kaiwa-mic-unsupported',
        'Mikrofon otomatis butuh Chrome/Edge atau API Key OpenAI/Groq. Kamu tetap bisa ngobrol lewat ketik.',
        'error'
      );
      return;
    }
    setCallActive(true);
    callActiveRef.current = true;
    startListening(false);
  };

  const handleInterrupt = () => {
    abortReasonRef.current = 'user';
    abortRef.current?.abort();
    isSendingRef.current = false;
    stopSpeaking();
    if (callActiveRef.current && (sttSupported || whisperReady)) {
      startListening(false);
    } else {
      setVisualState('idle');
    }
  };

  const handleClear = () => {
    abortReasonRef.current = 'user';
    abortRef.current?.abort();
    isSendingRef.current = false;
    stopSpeaking();
    stopListening();
    setCallActive(false);
    callActiveRef.current = false;
    turnsRef.current = [];
    setTurns([]);
    clearKaiwaHistory(userId, language);
    setVisualState('idle');
    setMood('happy');
    setErrorMsg('');
    setParseWarnMsg('');
    setLastFailedText('');
    toast.success('Riwayat obrolan dibersihkan.');
  };

  const handleProviderChange = (nextProvider: KaiwaProviderMode) => {
    const preset = getProviderPreset(nextProvider);
    setByok((prev) => {
      const nextKeys = { ...(prev.keys ?? {}) };
      if (prev.provider !== 'relay' && prev.apiKey.trim()) {
        nextKeys[prev.provider] = prev.apiKey.trim();
      }
      const restoredKey =
        nextProvider === 'relay' ? '' : (nextKeys[nextProvider] ?? '');
      return {
        provider: nextProvider,
        apiKey: restoredKey,
        model: preset.defaultModel,
        keys: nextKeys,
      };
    });
  };

  const handleLoadVoicevoxSpeakers = async () => {
    setVvLoading(true);
    setVvError('');
    try {
      const styles = await fetchVoicevoxSpeakers(voicevox.url);
      const nextSpeaker = styles.some((s) => s.id === voicevox.speakerId)
        ? voicevox.speakerId
        : styles[0].id;
      setVoicevox((prev) => ({
        ...prev,
        speakerId: nextSpeaker,
        cachedStyles: styles,
      }));
      toast.success(`${styles.length} suara VOICEVOX dimuat`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Gagal terhubung ke VOICEVOX lokal.';
      setVvError(msg);
    } finally {
      setVvLoading(false);
    }
  };

  const handleSpeakBubble = useCallback(
    (text: string) => {
      speakUtterance(text);
    },
    [speakUtterance]
  );

  const activeMicLabel =
    whisperRecording || whisperReady
      ? `Auto · ${whisperCreds?.provider === 'groq' ? 'Groq Whisper' : 'Whisper'}`
      : language === 'en'
        ? 'en-US'
        : 'ja-JP';

  const statusText = whisperTranscribing
    ? 'Mentranskripsi (Whisper)...'
    : visualState === 'listening'
      ? `Mendengarkan (${activeMicLabel})...`
      : visualState === 'thinking'
        ? 'Berpikir...'
        : visualState === 'speaking'
          ? language === 'jp' && voicevox.engine === 'voicevox'
            ? 'Berbicara (VOICEVOX)...'
            : 'Philia berbicara...'
          : 'Siap mengobrol';

  return (
    <div className="space-y-3 pb-20 sm:pb-16">
      {/* Header directly on canvas (no wrapper card border) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <h2
          className="text-lg sm:text-xl font-bold flex items-center gap-2 min-w-0"
          style={{ color: 'var(--text-primary, #e3e3e3)' }}
        >
          <Mic
            className="w-5 h-5 shrink-0"
            style={{ color: 'var(--text-secondary, #c4c7c5)' }}
          />
          <span>Kaiwa AI</span>
        </h2>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* JP / EN Language Toggle */}
          <div
            style={{
              backgroundColor: 'var(--bg-surface, #1e1f20)',
              borderColor: 'var(--border-subtle, #333537)',
            }}
            className="inline-flex items-center p-0.5 rounded-xl border"
          >
            {(
              [
                { id: 'jp', label: 'JP' },
                { id: 'en', label: 'EN' },
              ] as const
            ).map((opt) => {
              const active = language === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleLanguageChange(opt.id)}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft, rgba(168,199,250,0.14))',
                          color: 'var(--accent, #a8c7fa)',
                        }
                      : { color: 'var(--text-secondary, #c4c7c5)' }
                  }
                  className="px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap"
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowSettings((prev) => !prev)}
            style={
              showSettings
                ? {
                    backgroundColor: 'var(--accent-soft, rgba(168,199,250,0.14))',
                    borderColor: 'var(--accent, #a8c7fa)',
                    color: 'var(--accent, #a8c7fa)',
                  }
                : {
                    backgroundColor: 'var(--bg-surface, #1e1f20)',
                    borderColor: 'var(--border-subtle, #333537)',
                    color: 'var(--text-primary, #e3e3e3)',
                  }
            }
            className="px-3 py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition"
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
            <h3
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Suara &amp; Tampilan
            </h3>

            {/* TTS Engine Toggle (JP supports Browser & VOICEVOX) */}
            {language === 'jp' && (
              <div className="space-y-1.5">
                <span
                  className="block text-xs font-medium"
                  style={{ color: 'var(--text-primary, #e3e3e3)' }}
                >
                  Mesin Suara (TTS)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'browser', label: 'Browser (Cepat)' },
                      { id: 'voicevox', label: 'VOICEVOX (Lokal PC)' },
                    ] as const
                  ).map((opt) => {
                    const active = voicevox.engine === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setVoicevox((prev) => ({
                            ...prev,
                            engine: opt.id as KaiwaTtsEngine,
                          }))
                        }
                        style={
                          active
                            ? {
                                backgroundColor: 'var(--accent-soft, rgba(168,199,250,0.14))',
                                borderColor: 'var(--accent, #a8c7fa)',
                                color: 'var(--accent, #a8c7fa)',
                              }
                            : {
                                backgroundColor: 'var(--bg-elevated, #282a2c)',
                                borderColor: 'var(--border-subtle, #333537)',
                                color: 'var(--text-primary, #e3e3e3)',
                              }
                        }
                        className="py-2 px-2.5 rounded-xl border text-xs font-medium transition cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VOICEVOX Settings */}
            {language === 'jp' && voicevox.engine === 'voicevox' ? (
              <div
                className="space-y-2.5 pt-2 border-t"
                style={{ borderColor: 'var(--border-subtle, #333537)' }}
              >
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voicevox.url}
                    onChange={(e) =>
                      setVoicevox((prev) => ({ ...prev, url: e.target.value }))
                    }
                    placeholder={DEFAULT_VOICEVOX_URL}
                    aria-label="URL Endpoint VOICEVOX"
                    style={{
                      backgroundColor: 'var(--bg-elevated, #282a2c)',
                      borderColor: 'var(--border-subtle, #333537)',
                      color: 'var(--text-primary, #e3e3e3)',
                    }}
                    className="flex-1 min-w-0 px-2.5 py-2 rounded-xl border text-xs"
                  />
                  <button
                    type="button"
                    disabled={vvLoading}
                    onClick={() => void handleLoadVoicevoxSpeakers()}
                    style={{
                      backgroundColor: 'var(--accent, #a8c7fa)',
                      color: 'var(--accent-on, #062e6f)',
                    }}
                    className="px-3 py-2 rounded-xl disabled:opacity-60 text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {vvLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <PlugZap className="w-3.5 h-3.5" />
                    )}
                    <span>Tes &amp; Muat</span>
                  </button>
                </div>

                {vvError && (
                  <div className="p-2 rounded-lg border border-red-400/35 bg-red-500/10 text-[10.5px] text-red-400 leading-snug">
                    {vvError}
                  </div>
                )}

                <div className="space-y-1">
                  <label
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                    htmlFor="kaiwa-vv-speaker"
                  >
                    Karakter / Style VOICEVOX
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      id="kaiwa-vv-speaker"
                      value={voicevox.speakerId}
                      onChange={(e) => {
                        if (testingVoice) stopSpeaking();
                        setVoiceTestError('');
                        setVoicevox((prev) => ({
                          ...prev,
                          speakerId: Number(e.target.value),
                        }));
                      }}
                      style={{
                        backgroundColor: 'var(--bg-elevated, #282a2c)',
                        borderColor: 'var(--border-subtle, #333537)',
                        color: 'var(--text-primary, #e3e3e3)',
                      }}
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs font-medium"
                    >
                      {voicevox.cachedStyles.length === 0 ? (
                        <option value={voicevox.speakerId}>
                          ID {voicevox.speakerId} (klik Tes &amp; Muat)
                        </option>
                      ) : (
                        voicevox.cachedStyles.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={handleToggleVoiceTest}
                      style={
                        testingVoice
                          ? undefined
                          : {
                              backgroundColor: 'var(--bg-elevated, #282a2c)',
                              borderColor: 'var(--border-subtle, #333537)',
                              color: 'var(--text-primary, #e3e3e3)',
                            }
                      }
                      className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer transition ${
                        testingVoice
                          ? 'bg-red-500/20 border-red-400/50 text-red-400'
                          : ''
                      }`}
                    >
                      {testingVoice ? (
                        <>
                          <Square className="w-3 h-3" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Tes Suara</span>
                        </>
                      )}
                    </button>
                  </div>
                  {voiceTestError && (
                    <p className="text-[10.5px] text-red-400 leading-snug pt-0.5">
                      {voiceTestError}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <div
                    className="flex items-center justify-between text-xs"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    <label htmlFor="kaiwa-vv-speed">Kecepatan</label>
                    <span
                      className="tabular-nums"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      {voicevox.speedScale.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    id="kaiwa-vv-speed"
                    type="range"
                    min={0.75}
                    max={1.4}
                    step={0.05}
                    value={voicevox.speedScale}
                    onChange={(e) =>
                      setVoicevox((prev) => ({
                        ...prev,
                        speedScale: Number(e.target.value),
                      }))
                    }
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full cursor-pointer"
                  />
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                    htmlFor="kaiwa-voice"
                  >
                    {language === 'en' ? 'Suara Inggris' : 'Suara Jepang'}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <select
                      id="kaiwa-voice"
                      value={selectedVoiceUri}
                      onChange={(e) => {
                        if (testingVoice) stopSpeaking();
                        setVoiceTestError('');
                        setSelectedVoiceUri(e.target.value);
                      }}
                      style={{
                        backgroundColor: 'var(--bg-elevated, #282a2c)',
                        borderColor: 'var(--border-subtle, #333537)',
                        color: 'var(--text-primary, #e3e3e3)',
                      }}
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl border text-xs font-medium"
                    >
                      {activeVoices.length === 0 ? (
                        <option value="">
                          {language === 'en'
                            ? 'Suara default en-US browser'
                            : 'Suara default ja-JP browser'}
                        </option>
                      ) : (
                        activeVoices.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI}>
                            {v.name} ({v.lang})
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={handleToggleVoiceTest}
                      style={
                        testingVoice
                          ? undefined
                          : {
                              backgroundColor: 'var(--bg-elevated, #282a2c)',
                              borderColor: 'var(--border-subtle, #333537)',
                              color: 'var(--text-primary, #e3e3e3)',
                            }
                      }
                      className={`px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer transition ${
                        testingVoice
                          ? 'bg-red-500/20 border-red-400/50 text-red-400'
                          : ''
                      }`}
                    >
                      {testingVoice ? (
                        <>
                          <Square className="w-3 h-3" />
                          <span>Stop</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>Tes Suara</span>
                        </>
                      )}
                    </button>
                  </div>
                  {voiceTestError && (
                    <p className="text-[10.5px] text-red-400 leading-snug pt-0.5">
                      {voiceTestError}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <div
                    className="flex items-center justify-between text-xs"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    <label htmlFor="kaiwa-rate">Kecepatan Bicara</label>
                    <span
                      className="tabular-nums"
                      style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                    >
                      {speechRate.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    id="kaiwa-rate"
                    type="range"
                    min={0.75}
                    max={1.3}
                    step={0.05}
                    value={speechRate}
                    onChange={(e) => setSpeechRate(Number(e.target.value))}
                    style={{ accentColor: 'var(--accent, #a8c7fa)' }}
                    className="w-full cursor-pointer"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5 pt-1">
              <div
                className="flex items-center justify-between text-xs"
                style={{ color: 'var(--text-primary, #e3e3e3)' }}
              >
                <span className="font-medium">Jeda Auto-Kirim Mic</span>
                <span
                  className="text-[11px] tabular-nums"
                  style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                >
                  {KAIWA_MIC_SILENCE_OPTIONS.find((o) => o.id === micSilencePreset)?.hint ?? '2.2 dtk'}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {KAIWA_MIC_SILENCE_OPTIONS.map((opt) => {
                  const active = micSilencePreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMicSilencePreset(opt.id)}
                      style={
                        active
                          ? {
                              backgroundColor: 'var(--accent-soft, rgba(168,199,250,0.14))',
                              borderColor: 'var(--accent, #a8c7fa)',
                              color: 'var(--accent, #a8c7fa)',
                            }
                          : {
                              backgroundColor: 'var(--bg-elevated, #282a2c)',
                              borderColor: 'var(--border-subtle, #333537)',
                              color: 'var(--text-secondary, #c4c7c5)',
                            }
                      }
                      className="py-1.5 px-2 rounded-xl border text-[11px] font-medium transition cursor-pointer flex flex-col items-center leading-tight"
                    >
                      <span>{opt.label}</span>
                      <span className="text-[9.5px] opacity-75">{opt.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                { label: 'Auto-Bicara', checked: autoSpeak, toggle: () => setAutoSpeak((v) => !v) },
                ...(language === 'jp'
                  ? [{ label: 'Hiragana', checked: showReading, toggle: () => setShowReading((v) => !v) }]
                  : []),
                { label: 'Terjemahan ID', checked: showTranslation, toggle: () => setShowTranslation((v) => !v) },
                { label: 'Tips Bahasa', checked: showTip, toggle: () => setShowTip((v) => !v) },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={opt.toggle}
                  style={
                    opt.checked
                      ? {
                          backgroundColor: 'var(--accent-soft, rgba(168,199,250,0.14))',
                          borderColor: 'var(--accent, #a8c7fa)',
                          color: 'var(--accent, #a8c7fa)',
                        }
                      : {
                          backgroundColor: 'var(--bg-elevated, #282a2c)',
                          borderColor: 'var(--border-subtle, #333537)',
                          color: 'var(--text-secondary, #c4c7c5)',
                        }
                  }
                  className="px-3 py-1.5 rounded-full text-[11px] font-medium border transition cursor-pointer"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h3
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Provider AI
            </h3>

            <div className="space-y-1">
              <label
                className="text-xs font-medium"
                style={{ color: 'var(--text-primary, #e3e3e3)' }}
                htmlFor="kaiwa-provider"
              >
                Pilih Provider
              </label>
              <select
                id="kaiwa-provider"
                value={byok.provider}
                onChange={(e) => handleProviderChange(e.target.value as KaiwaProviderMode)}
                style={{
                  backgroundColor: 'var(--bg-elevated, #282a2c)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
                className="w-full px-3 py-2 rounded-xl border text-xs font-medium"
              >
                {KAIWA_PROVIDER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} — {p.badge}
                  </option>
                ))}
              </select>
              <p
                className="text-[11px] leading-relaxed"
                style={{ color: 'var(--text-secondary, #c4c7c5)' }}
              >
                {activePreset.hint}
              </p>
            </div>

            {byok.provider !== 'relay' && (
              <div className="grid sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                    htmlFor="kaiwa-apikey"
                  >
                    API Key (Lokal Browser)
                  </label>
                  <input
                    id="kaiwa-apikey"
                    type="password"
                    value={byok.apiKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setByok((prev) => {
                        const nextKeys = { ...(prev.keys ?? {}) };
                        if (prev.provider !== 'relay') {
                          if (val.trim()) nextKeys[prev.provider] = val.trim();
                          else delete nextKeys[prev.provider];
                        }
                        return { ...prev, apiKey: val, keys: nextKeys };
                      });
                    }}
                    placeholder="Isi key pribadi kamu..."
                    autoComplete="off"
                    style={{
                      backgroundColor: 'var(--bg-elevated, #282a2c)',
                      borderColor: 'var(--border-subtle, #333537)',
                      color: 'var(--text-primary, #e3e3e3)',
                    }}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    className="text-xs font-medium"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                    htmlFor="kaiwa-model"
                  >
                    Model
                  </label>
                  <input
                    id="kaiwa-model"
                    type="text"
                    value={byok.model}
                    onChange={(e) => setByok((prev) => ({ ...prev, model: e.target.value }))}
                    placeholder={activePreset.defaultModel}
                    style={{
                      backgroundColor: 'var(--bg-elevated, #282a2c)',
                      borderColor: 'var(--border-subtle, #333537)',
                      color: 'var(--text-primary, #e3e3e3)',
                    }}
                    className="w-full px-3 py-2 rounded-xl border text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!sttSupported && (
        <div
          className="flex items-start gap-2 text-xs px-1"
          style={{ color: 'var(--text-secondary, #c4c7c5)' }}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 opacity-75" />
          <span>
            Browser ini tidak mendukung <strong>Web SpeechRecognition</strong>. Kamu tetap bisa mengetik balasan — gunakan Chrome / Edge untuk mode telepon suara penuh.
          </span>
        </div>
      )}

      {/* Main 2-column Viewport-Fit Kaiwa Studio */}
      <div className="grid lg:grid-cols-12 gap-4 items-stretch lg:h-[calc(100vh-165px)] lg:max-h-[700px] min-h-[520px]">
        {/* Left: Avatar & Call Controls */}
        <div className="lg:col-span-5 card-pro p-4 flex flex-col justify-between gap-3 lg:h-full lg:overflow-y-auto min-h-0">
          <div className="space-y-3">
            <PhiliaAvatarCanvas mood={mood} state={visualState} energy={energy} />

            <div className="flex items-center justify-center gap-1.5">
              {visualState === 'thinking' ? (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin"
                  style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                />
              ) : (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    visualState === 'listening' || visualState === 'speaking'
                      ? 'animate-pulse'
                      : ''
                  }`}
                  style={{ backgroundColor: 'var(--accent, #a8c7fa)' }}
                />
              )}
              <span
                className="text-xs font-medium"
                style={{ color: 'var(--text-secondary, #c4c7c5)' }}
              >
                {statusText}
              </span>
            </div>

            {(interimText || whisperRecording) && (
              <div
                style={{
                  backgroundColor: 'var(--bg-elevated, #282a2c)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-primary, #e3e3e3)',
                }}
                className="px-3 py-2 rounded-xl border text-xs space-y-2"
              >
                <p className="text-center break-words">
                  {whisperRecording
                    ? 'Merekam audio...'
                    : `“${interimText}”`}
                </p>
                {visualState === 'listening' && (
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={whisperRecording ? finishWhisperAndSend : flushMicAndSend}
                      style={{
                        backgroundColor: 'var(--accent, #a8c7fa)',
                        color: 'var(--accent-on, #062e6f)',
                      }}
                      className="px-3 py-1 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Send className="w-3 h-3" />
                      <span>Kirim Sekarang</span>
                    </button>
                    <button
                      type="button"
                      onClick={discardMicBuffer}
                      style={{
                        borderColor: 'var(--border-subtle, #333537)',
                        color: 'var(--text-secondary, #c4c7c5)',
                      }}
                      className="px-2.5 py-1 rounded-lg border text-[11px] font-medium hover:bg-current/[0.06] cursor-pointer transition"
                    >
                      Hapus
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Call & Interrupt Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={toggleCall}
                style={
                  callActive
                    ? undefined
                    : {
                        backgroundColor: 'var(--accent, #a8c7fa)',
                        color: 'var(--accent-on, #062e6f)',
                      }
                }
                className={`px-5 py-2.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition ${
                  callActive
                    ? 'bg-red-500 hover:bg-red-400 text-white'
                    : 'hover:brightness-105'
                }`}
              >
                {callActive ? (
                  <>
                    <PhoneOff className="w-4 h-4" />
                    <span>{language === 'en' ? 'End Call' : 'Selesai'}</span>
                  </>
                ) : (
                  <>
                    <Phone className="w-4 h-4" />
                    <span>{language === 'en' ? 'Start Call' : 'Mulai Ngobrol'}</span>
                  </>
                )}
              </button>

              {(visualState === 'speaking' || visualState === 'thinking') && (
                <button
                  type="button"
                  onClick={handleInterrupt}
                  style={{
                    backgroundColor: 'var(--bg-elevated, #282a2c)',
                    borderColor: 'var(--border-subtle, #333537)',
                    color: 'var(--text-primary, #e3e3e3)',
                  }}
                  className="px-3.5 py-2.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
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
          </div>

          {/* Scenario Selector */}
          <div
            className="space-y-2 pt-2.5 border-t shrink-0"
            style={{ borderColor: 'var(--border-subtle, #333537)' }}
          >
            <div
              className="text-[11px] font-medium uppercase tracking-wider"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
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
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent-soft, rgba(168,199,250,0.14))',
                            borderColor: 'var(--accent, #a8c7fa)',
                            color: 'var(--accent, #a8c7fa)',
                          }
                        : {
                            backgroundColor: 'var(--bg-elevated, #282a2c)',
                            borderColor: 'var(--border-subtle, #333537)',
                            color: 'var(--text-primary, #e3e3e3)',
                          }
                    }
                    className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition cursor-pointer hover:opacity-90"
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Viewport-Fit Chat Panel (internal scroll only) */}
        <div className="lg:col-span-7 card-pro p-4 sm:p-5 flex flex-col min-h-[460px] max-h-[70vh] lg:max-h-none lg:min-h-0 lg:h-full overflow-hidden">
          <div
            className="flex items-center justify-between gap-2 pb-3 border-b shrink-0"
            style={{ borderColor: 'var(--border-subtle, #333537)' }}
          >
            <div className="min-w-0">
              <div
                className="text-sm font-semibold truncate"
                style={{ color: 'var(--text-primary, #e3e3e3)' }}
              >
                {activeScenario.label}
              </div>
              <div
                className="text-[11px] tabular-nums truncate"
                style={{ color: 'var(--text-secondary, #c4c7c5)' }}
              >
                {turns.length} pesan
              </div>
            </div>
            {turns.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                style={{
                  backgroundColor: 'var(--bg-elevated, #282a2c)',
                  borderColor: 'var(--border-subtle, #333537)',
                  color: 'var(--text-secondary, #c4c7c5)',
                }}
                className="px-2.5 py-1.5 rounded-lg border hover:text-red-400 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus</span>
              </button>
            )}
          </div>

          <div
            ref={chatListRef}
            className="flex-1 min-h-0 overflow-y-auto py-3 space-y-2.5 pr-1"
          >
            {turns.length === 0 ? (
              <div className="py-8 text-center space-y-4">
                <p
                  className="text-xs sm:text-sm max-w-md mx-auto"
                  style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                >
                  {language === 'en'
                    ? 'Press Start Call or pick a starter phrase below to practice with Philia.'
                    : 'Tekan Mulai Ngobrol atau pilih kalimat pembuka di bawah.'}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {activeStarters.map((phrase) => (
                    <button
                      key={phrase}
                      type="button"
                      onClick={() => void handleSendText(phrase)}
                      style={{
                        backgroundColor: 'var(--bg-elevated, #282a2c)',
                        borderColor: 'var(--border-subtle, #333537)',
                        color: 'var(--text-primary, #e3e3e3)',
                      }}
                      className="px-3.5 py-2 rounded-2xl border hover:opacity-90 text-xs font-medium transition cursor-pointer"
                    >
                      {phrase}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((turn) => (
                <KaiwaChatBubble
                  key={turn.id}
                  turn={turn}
                  language={language}
                  showReading={showReading}
                  showTranslation={showTranslation}
                  showTip={showTip}
                  onSpeak={handleSpeakBubble}
                />
              ))
            )}
          </div>

          {/* Diagnostic Banners (always visible above chat input) */}
          {errorMsg && (
            <div className="mt-2 p-2.5 rounded-xl border border-red-400/40 bg-red-500/10 flex flex-wrap items-center justify-between gap-2 text-xs text-red-400 shrink-0">
              <div className="flex items-start gap-2 flex-1 min-w-[180px]">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1 leading-snug break-words">{errorMsg}</span>
              </div>
              {lastFailedText && (
                <button
                  type="button"
                  disabled={visualState === 'thinking'}
                  onClick={() => void handleSendText(lastFailedText, { skipAppendUser: true })}
                  className="px-2.5 py-1 rounded-lg border border-red-400/40 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 text-[11px] font-medium text-red-300 inline-flex items-center gap-1 shrink-0 cursor-pointer transition"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Coba Lagi</span>
                </button>
              )}
            </div>
          )}

          {parseWarnMsg && !errorMsg && (
            <div className="mt-2 px-2.5 py-2 rounded-xl border border-amber-400/35 bg-amber-500/10 flex items-center justify-between gap-2 text-[11px] text-amber-300 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{parseWarnMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setParseWarnMsg('')}
                className="text-[10.5px] font-medium underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* Text Input + Live Mic Send (safe bottom-right padding) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (inputText.trim()) {
                clearSilenceTimer();
                void handleSendText(inputText);
              } else if (whisperRecording) {
                finishWhisperAndSend();
              } else if (interimText.trim()) {
                flushMicAndSend();
              }
            }}
            style={{ borderColor: 'var(--border-subtle, #333537)' }}
            className="pt-3 pr-2 sm:pr-4 pb-1 border-t flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={inputText || (visualState === 'listening' ? interimText : '')}
              readOnly={!inputText && visualState === 'listening' && Boolean(interimText)}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                visualState === 'listening'
                  ? `Mendengarkan (${activeMicLabel})... ucapkan kalimat lengkapmu`
                  : language === 'en'
                    ? 'Ketik Inggris atau Indonesia...'
                    : 'Ketik Jepang atau Indonesia...'
              }
              style={{
                backgroundColor: 'var(--bg-elevated, #282a2c)',
                borderColor: 'var(--border-subtle, #333537)',
                color: 'var(--text-primary, #e3e3e3)',
              }}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium focus:outline-none"
            />
            <button
              type="submit"
              disabled={
                (!inputText.trim() && !interimText.trim() && !whisperRecording) ||
                visualState === 'thinking'
              }
              style={{
                backgroundColor: 'var(--accent, #a8c7fa)',
                color: 'var(--accent-on, #062e6f)',
              }}
              className="px-4 py-2.5 rounded-xl hover:brightness-105 disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {!inputText.trim() && (interimText.trim() || whisperRecording)
                  ? 'Kirim Sekarang'
                  : language === 'en'
                    ? 'Send'
                    : 'Kirim'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
