import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  Maximize2,
  MessageSquareText,
  Minimize2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlink,
  Volume2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  AiTutorError,
  askJapaneseAiTutor,
  discoverAvailableGeminiModels,
  GEMINI_TEXT_MODEL_OPTIONS,
  hasAiTextKey,
  isLocalOpenAiEndpoint,
  loadAiTtsSettings,
  OPENAI_COMPAT_PRESETS,
  resolveActiveAiTextProvider,
  saveAiTtsSettings,
  type AiTextProvider,
  type AiTtsSettings,
  type AiTutorMessage,
  type AiTutorQuickMode,
} from '../lib/audiobookEngine';
import {
  OPENROUTER_MODEL_OPTIONS,
  startOpenRouterOAuth,
} from '../lib/openRouterOAuth';

interface ReaderAiTutorModalProps {
  open: boolean;
  sentence: string;
  contextParagraph?: string;
  bookTitle?: string;
  requestToken?: number;
  onClose: () => void;
  onSpeakSentence?: (text: string) => void;
}

type AiModeTab = Exclude<AiTutorQuickMode, 'followup'>;

interface TabResultEntry {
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

const MODE_TABS: Array<{
  id: AiModeTab;
  label: string;
  heading: string;
}> = [
  { id: 'explain', label: 'Arti & Nuansa', heading: 'Arti & Nuansa' },
  { id: 'vocab', label: 'Kosakata & Kanji', heading: 'Bedah Kosakata & Kanji' },
  { id: 'grammar', label: 'Tata Bahasa', heading: 'Bedah Tata Bahasa' },
  { id: 'examples', label: 'Contoh Kalimat', heading: '3 Contoh Kalimat' },
];

function renderInlineMarkdown(text: string, depth = 0): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-bold text-white">
          {depth < 2 && inner.includes('`')
            ? renderInlineMarkdown(inner, depth + 1)
            : inner}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`c-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/25 text-violet-100 text-[0.92em] font-mono"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic text-violet-100/95">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function FormattedAiMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: Array<{ ordered: boolean; text: string; num?: string }> = [];
  let blockKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    blocks.push(
      <ul key={`list-${blockKey++}`} className="space-y-1.5 my-1.5 pl-0.5">
        {listItems.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2 leading-relaxed">
            <span className="shrink-0 mt-[0.15rem] text-violet-300 font-bold text-xs min-w-[0.95rem]">
              {isOrdered ? `${item.num ?? idx + 1}.` : '•'}
            </span>
            <span className="flex-1 min-w-0">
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

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      flushList();
      blocks.push(
        <div
          key={`h-${blockKey++}`}
          className="text-[12.5px] font-extrabold text-violet-200 pt-1.5 pb-0.5 tracking-tight"
        >
          {renderInlineMarkdown(headingMatch[2])}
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
      <p key={`p-${blockKey++}`} className="leading-relaxed text-slate-100/95">
        {renderInlineMarkdown(line)}
      </p>
    );
  }
  flushList();

  return <div className="space-y-1.5 text-[12.5px]">{blocks}</div>;
}

/**
 * Non-blocking Google Drive-style Gemini Side Panel:
 * - Real-time SSE streaming (tokens start rendering in < 1s, zero-thinking fast config).
 * - 4 distinct cached mode tabs (Arti & Nuansa | Kosakata & Kanji | Tata Bahasa | Contoh Kalimat)
 *   where clicking any tab immediately switches the displayed breakdown cleanly.
 */
export const ReaderAiTutorModal: React.FC<ReaderAiTutorModalProps> = ({
  open,
  sentence,
  contextParagraph,
  bookTitle,
  requestToken = 0,
  onClose,
  onSpeakSentence,
}) => {
  const [settings, setSettings] = useState<AiTtsSettings>(() =>
    loadAiTtsSettings()
  );
  const [view, setView] = useState<'setup' | 'chat'>(() =>
    hasAiTextKey(loadAiTtsSettings()) ? 'chat' : 'setup'
  );
  const [expandedPanel, setExpandedPanel] = useState(false);

  // Setup form draft state
  const [draftProvider, setDraftProvider] =
    useState<AiTextProvider>('openrouter');
  const [draftOpenRouterModel, setDraftOpenRouterModel] =
    useState('openrouter/free');
  const [connectingOpenRouter, setConnectingOpenRouter] = useState(false);
  const [draftGeminiKey, setDraftGeminiKey] = useState('');
  const [draftGeminiModel, setDraftGeminiModel] = useState('auto');
  const [liveGeminiModels, setLiveGeminiModels] = useState<string[]>([]);
  const [checkingModels, setCheckingModels] = useState(false);
  const [draftOpenAiKey, setDraftOpenAiKey] = useState('');
  const [draftOpenAiBaseUrl, setDraftOpenAiBaseUrl] = useState(
    'https://api.openai.com/v1'
  );
  const [draftOpenAiModel, setDraftOpenAiModel] = useState('gpt-4o-mini');
  const [showKeyText, setShowKeyText] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Active Japanese sentence
  const [activeSentence, setActiveSentence] = useState(sentence.trim());

  // Distinct per-tab results (cached per sentence for 0ms instant tab switching!)
  const [activeTab, setActiveTab] = useState<AiModeTab>('explain');
  const [tabResults, setTabResults] = useState<
    Partial<Record<AiModeTab, TabResultEntry>>
  >({});
  const tabResultsRef = useRef(tabResults);
  tabResultsRef.current = tabResults;

  // Follow-up conversation below the active tab card
  const [followUps, setFollowUps] = useState<ChatEntry[]>([]);
  const followUpsRef = useRef<ChatEntry[]>([]);
  followUpsRef.current = followUps;

  const [lastResolvedModel, setLastResolvedModel] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingLabel, setLoadingLabel] = useState('Menganalisis kalimat...');
  const [errorMsg, setErrorMsg] = useState('');
  const [errorIsAuth, setErrorIsAuth] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastRetryRef = useRef<(() => void) | null>(null);

  const syncDraftFromSettings = useCallback((st: AiTtsSettings) => {
    const resolved = resolveActiveAiTextProvider(st);
    setDraftProvider(resolved ?? st.aiTextProvider ?? 'openrouter');
    setDraftOpenRouterModel(st.openrouterModel || 'openrouter/free');
    setDraftGeminiKey(st.geminiApiKey);
    setDraftGeminiModel(st.geminiTextModel || 'auto');
    setDraftOpenAiKey(st.openaiApiKey);
    setDraftOpenAiBaseUrl(st.openaiBaseUrl || 'https://api.openai.com/v1');
    setDraftOpenAiModel(st.openaiChatModel || 'gpt-4o-mini');
    setSetupError('');
  }, []);

  const runTabRequest = useCallback(
    async (opts: {
      targetSentence: string;
      tab: AiModeTab;
      settingsOverride?: AiTtsSettings;
      forceRefresh?: boolean;
    }) => {
      const st = opts.settingsOverride ?? loadAiTtsSettings();
      if (!hasAiTextKey(st)) {
        syncDraftFromSettings(st);
        setView('setup');
        return;
      }

      const cleanTarget = opts.targetSentence.trim();
      setActiveTab(opts.tab);
      setErrorMsg('');
      setErrorIsAuth(false);

      if (!cleanTarget) return;

      // Instant 0ms cache hit when switching back to a tab we already loaded!
      const cached = tabResultsRef.current[opts.tab];
      if (!opts.forceRefresh && cached && !cached.streaming && cached.content) {
        if (abortRef.current) {
          abortRef.current.abort();
          abortRef.current = null;
        }
        setLoading(false);
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
        // Drop any incomplete mid-stream tab entries so revisiting them fetches cleanly
        setTabResults((prev) => {
          let changed = false;
          const next: Partial<Record<AiModeTab, TabResultEntry>> = {};
          for (const key of Object.keys(prev) as AiModeTab[]) {
            const entry = prev[key];
            if (entry && !entry.streaming) {
              next[key] = entry;
            } else if (entry) {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
      const ac = new AbortController();
      abortRef.current = ac;

      const tabMeta = MODE_TABS.find((t) => t.id === opts.tab);
      setLoading(true);
      setLoadingLabel(`Menyiapkan ${tabMeta?.label ?? 'penjelasan'}...`);
      lastRetryRef.current = () => {
        void runTabRequest({ ...opts, forceRefresh: true });
      };

      // Clear stale result on force refresh so user immediately sees fresh streaming
      if (opts.forceRefresh) {
        setTabResults((prev) => {
          const next = { ...prev };
          delete next[opts.tab];
          return next;
        });
      }

      try {
        const result = await askJapaneseAiTutor({
          sentence: cleanTarget,
          contextParagraph:
            cleanTarget === sentence.trim() ? contextParagraph : undefined,
          bookTitle,
          mode: opts.tab,
          history: [], // Always fresh independent prompt so each tab stays 100% distinct!
          settings: st,
          signal: ac.signal,
          onChunk: (accumulated, modelUsed) => {
            setLastResolvedModel(modelUsed);
            setTabResults((prev) => ({
              ...prev,
              [opts.tab]: {
                content: accumulated,
                modelUsed,
                streaming: true,
              },
            }));
          },
        });

        setLastResolvedModel(result.modelUsed);
        setSettings(loadAiTtsSettings());
        setTabResults((prev) => ({
          ...prev,
          [opts.tab]: {
            content: result.reply,
            modelUsed: result.modelUsed,
            streaming: false,
          },
        }));
        setLoading(false);
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi AI. Coba periksa koneksi atau API Key.';
        const authErr = err instanceof AiTutorError ? err.isAuthError : false;
        setErrorMsg(msg);
        setErrorIsAuth(authErr);
        setLoading(false);
      }
    },
    [bookTitle, contextParagraph, sentence, syncDraftFromSettings]
  );

  const runFollowUpRequest = useCallback(
    async (question: string, targetSentence: string) => {
      const st = loadAiTtsSettings();
      if (!hasAiTextKey(st)) {
        syncDraftFromSettings(st);
        setView('setup');
        return;
      }

      const cleanQ = question.trim();
      if (!cleanQ) return;

      if (abortRef.current) {
        abortRef.current.abort();
        // Drop any incomplete mid-stream tab entries so revisiting them fetches cleanly
        setTabResults((prev) => {
          let changed = false;
          const next: Partial<Record<AiModeTab, TabResultEntry>> = {};
          for (const key of Object.keys(prev) as AiModeTab[]) {
            const entry = prev[key];
            if (entry && !entry.streaming) {
              next[key] = entry;
            } else if (entry) {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
      const ac = new AbortController();
      abortRef.current = ac;

      setErrorMsg('');
      setErrorIsAuth(false);
      setLoading(true);
      setLoadingLabel('Menjawab pertanyaanmu...');
      lastRetryRef.current = () => {
        void runFollowUpRequest(cleanQ, targetSentence);
      };

      // Build concise multi-turn context from active tab answer + prior follow-ups
      const historyForApi: AiTutorMessage[] = [];
      const curTabEntry = tabResultsRef.current[activeTab];
      if (curTabEntry?.content) {
        historyForApi.push({ role: 'assistant', content: curTabEntry.content });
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
            setLastResolvedModel(modelUsed);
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
          },
        });

        setLastResolvedModel(result.modelUsed);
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
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menghubungi AI. Coba periksa koneksi atau API Key.';
        const authErr = err instanceof AiTutorError ? err.isAuthError : false;
        setErrorMsg(msg);
        setErrorIsAuth(authErr);
        setLoading(false);
      }
    },
    [activeTab, bookTitle, contextParagraph, sentence, syncDraftFromSettings]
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
    setErrorMsg('');
    setErrorIsAuth(false);
    setFollowUpInput('');
    setTabResults({});
    tabResultsRef.current = {};
    setFollowUps([]);
    followUpsRef.current = [];
    setActiveTab('explain');

    const cleanSentence = sentence.trim();
    setActiveSentence(cleanSentence);

    if (!hasAiTextKey(freshSettings)) {
      setView('setup');
      return;
    }

    setView('chat');
    if (cleanSentence) {
      void runTabRequest({
        targetSentence: cleanSentence,
        tab: 'explain',
        settingsOverride: freshSettings,
        forceRefresh: true,
      });
    }
  }, [open, sentence, requestToken, runTabRequest, syncDraftFromSettings]);

  // Auto-scroll only when follow-ups update
  useEffect(() => {
    if (!open || view !== 'chat' || followUps.length === 0) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [followUps, open, view]);

  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  const activeProviderSummary = useMemo(() => {
    const activeProv = resolveActiveAiTextProvider(settings);
    if (!activeProv) return null;
    if (activeProv === 'openrouter') {
      const rawModel = lastResolvedModel || settings.openrouterModel || 'openrouter/free';
      const shortModel = rawModel.includes('/') ? rawModel.split('/').slice(1).join('/') : rawModel;
      return `OpenRouter · ${shortModel}`;
    }
    if (activeProv === 'gemini') {
      const displayModel =
        lastResolvedModel ||
        (settings.geminiTextModel === 'auto'
          ? 'Auto Terbaru'
          : settings.geminiTextModel || 'Auto Terbaru');
      return `Gemini · ${displayModel}`;
    }
    if (isLocalOpenAiEndpoint(settings.openaiBaseUrl)) {
      return `Lokal · ${settings.openaiChatModel || 'qwen2.5:7b'}`;
    }
    return `OpenAI · ${settings.openaiChatModel || 'gpt-4o-mini'}`;
  }, [settings, lastResolvedModel]);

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

  const handleStartOpenRouterConnect = async () => {
    setConnectingOpenRouter(true);
    setSetupError('');
    try {
      await startOpenRouterOAuth('/dashboard?tab=library');
    } catch (err: unknown) {
      setConnectingOpenRouter(false);
      setSetupError(
        err instanceof Error
          ? err.message
          : 'Gagal memulai koneksi akun OpenRouter.'
      );
    }
  };

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');

    const latest = loadAiTtsSettings();
    const cleanGemini = draftGeminiKey.trim();
    const cleanOpenAi = draftOpenAiKey.trim();
    const cleanBaseUrl =
      draftOpenAiBaseUrl.trim() || 'https://api.openai.com/v1';
    const isLocalEndpoint = isLocalOpenAiEndpoint(cleanBaseUrl);

    if (draftProvider === 'openrouter' && !latest.openrouterApiKey.trim()) {
      setSetupError(
        'Klik tombol "Hubungkan Akun OpenRouter" dulu untuk login sekali klik tanpa API key.'
      );
      return;
    }
    if (draftProvider === 'gemini' && !cleanGemini) {
      setSetupError(
        'Masukkan API Key Google Gemini terlebih dahulu (dimulai dengan AIza...).'
      );
      return;
    }
    if (draftProvider === 'openai' && !cleanOpenAi && !isLocalEndpoint) {
      setSetupError(
        'Masukkan API Key OpenAI / Groq / DeepSeek terlebih dahulu (atau pilih preset Ollama Lokal).'
      );
      return;
    }

    const nextSettings: AiTtsSettings = {
      ...latest,
      aiTextProvider: draftProvider,
      openrouterModel: draftOpenRouterModel.trim() || 'openrouter/free',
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
    setTabResults({});
    tabResultsRef.current = {};
    setFollowUps([]);
    followUpsRef.current = [];
    setView('chat');
    toast.success(
      draftProvider === 'openrouter'
        ? 'Akun OpenRouter aktif! AI langsung siap dipakai di panel samping.'
        : draftProvider === 'gemini'
          ? 'API Key Gemini tersimpan! AI langsung siap dipakai.'
          : isLocalEndpoint
            ? 'AI Lokal siap dipakai tanpa API Key!'
            : 'API Key tersimpan! AI langsung siap dipakai.'
    );

    if (activeSentence.trim()) {
      void runTabRequest({
        targetSentence: activeSentence.trim(),
        tab: activeTab,
        settingsOverride: reloaded,
        forceRefresh: true,
      });
    }
  };

  const handleClearApiKey = () => {
    const latest = loadAiTtsSettings();
    const nextSettings: AiTtsSettings = {
      ...latest,
      openrouterApiKey:
        draftProvider === 'openrouter' ? '' : latest.openrouterApiKey,
      openrouterAccountLabel:
        draftProvider === 'openrouter' ? '' : latest.openrouterAccountLabel,
      openrouterConnectedAt:
        draftProvider === 'openrouter' ? null : latest.openrouterConnectedAt,
      geminiApiKey: draftProvider === 'gemini' ? '' : latest.geminiApiKey,
      openaiApiKey: draftProvider === 'openai' ? '' : latest.openaiApiKey,
    };
    saveAiTtsSettings(nextSettings);
    const reloaded = loadAiTtsSettings();
    setSettings(reloaded);
    setLastResolvedModel('');
    syncDraftFromSettings(reloaded);
    toast.success(
      draftProvider === 'openrouter'
        ? 'Koneksi akun OpenRouter dilepas.'
        : 'API Key dihapus dari browser ini.'
    );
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
  const currentTabMeta =
    MODE_TABS.find((t) => t.id === activeTab) ?? MODE_TABS[0];
  const currentTabResult = tabResults[activeTab];

  return (
    <aside
      role="complementary"
      aria-label="Panel Samping Tanya AI"
      data-testid="reader-ai-popup"
      data-panel-layout="side-dock"
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className={`shrink-0 z-30 flex flex-col transition-[width,height] duration-200 ${
        expandedPanel
          ? 'w-full h-[80%] md:h-full md:w-[30rem] lg:w-[33rem]'
          : 'w-full h-[52%] md:h-full md:w-[22.5rem] lg:w-[25rem]'
      } p-2 pt-0 md:p-2.5 md:pl-1.5`}
    >
      <div className="flex-1 min-h-0 rounded-2xl bg-[#111520] border border-white/15 text-slate-100 shadow-[0_14px_45px_rgba(0,0,0,0.5)] flex flex-col overflow-hidden">
        {/* TOP HEADER (Google Drive Gemini Side-Panel style) */}
        <div className="px-3.5 py-2.5 border-b border-white/10 bg-gradient-to-r from-[#171c2d] via-[#131826] to-[#151b2c] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-violet-500/30 to-sky-500/25 border border-violet-400/40 flex items-center justify-center text-violet-200 shrink-0">
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[13px] font-extrabold text-white tracking-tight leading-tight">
                Tanya AI
              </h3>
              {activeProviderSummary ? (
                <div
                  data-testid="reader-ai-provider-badge"
                  className="text-[10px] font-semibold text-emerald-300/90 truncate leading-tight mt-0.5"
                >
                  {activeProviderSummary}
                </div>
              ) : (
                <div className="text-[10px] font-semibold text-amber-300/90 leading-tight mt-0.5">
                  Hubungkan Akun / API Key
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="reader-ai-apikey-toggle"
              onClick={() => {
                if (view === 'setup') {
                  if (keyConfigured) setView('chat');
                } else {
                  syncDraftFromSettings(loadAiTtsSettings());
                  setView('setup');
                }
              }}
              title="Hubungkan Akun AI atau ganti API Key"
              className={`h-7 px-2 rounded-lg border text-[10.5px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                view === 'setup'
                  ? 'bg-violet-500/25 border-violet-400/50 text-violet-100'
                  : 'bg-white/5 border-white/12 hover:bg-white/10 text-slate-200'
              }`}
            >
              <KeyRound className="w-3 h-3 text-violet-300" />
              <span>Akun/Key</span>
              {keyConfigured && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
            </button>
            <button
              type="button"
              data-testid="reader-ai-resize-toggle"
              onClick={() => setExpandedPanel((p) => !p)}
              title={expandedPanel ? 'Ukuran standar' : 'Perlebar panel AI'}
              aria-label={expandedPanel ? 'Perkecil panel AI' : 'Perlebar panel AI'}
              className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
            >
              {expandedPanel ? (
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
              className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* TARGET SENTENCE STRIP */}
        <div className="px-3.5 py-2 border-b border-white/10 bg-[#0d111b] shrink-0">
          {activeSentence && sentence.trim() ? (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[9.5px] font-bold uppercase tracking-wider text-violet-300/80 mb-0.5">
                  Kalimat Novel yang Dipilih
                </div>
                <div
                  data-testid="reader-ai-selected-sentence"
                  className="text-[13px] font-medium text-white leading-snug break-words select-text"
                  style={{
                    fontFamily:
                      "'Noto Serif JP', 'Yu Mincho', 'Hiragino Mincho ProN', serif",
                  }}
                >
                  「{activeSentence}」
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                {onSpeakSentence && (
                  <button
                    type="button"
                    onClick={() => onSpeakSentence(activeSentence)}
                    title="Bacakan kalimat ini"
                    className="p-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/30 hover:bg-emerald-500/25 text-emerald-200 transition cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyText('sentence', activeSentence)}
                  title="Salin kalimat"
                  className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-slate-200 transition cursor-pointer"
                >
                  {copiedId === 'sentence' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
                <a
                  href={`https://jisho.org/search/${encodeURIComponent(activeSentence)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Cari di Jisho"
                  className="p-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 transition"
                >
                  <Search className="w-3 h-3" />
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="reader-ai-manual-sentence"
                className="text-[9.5px] font-bold uppercase tracking-wider text-violet-300/80 block"
              >
                Blok kalimat di novel atau tempel di sini
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="reader-ai-manual-sentence"
                  type="text"
                  value={activeSentence}
                  onChange={(e) => setActiveSentence(e.target.value)}
                  placeholder="Tempel kalimat Jepang..."
                  className="flex-1 h-8 px-2.5 rounded-lg bg-white/5 border border-white/15 focus:border-violet-400/60 focus:outline-none text-xs text-white placeholder:text-slate-500"
                />
                {view === 'chat' && keyConfigured && (
                  <button
                    type="button"
                    disabled={!activeSentence.trim() || loading}
                    onClick={() => {
                      setTabResults({});
                      tabResultsRef.current = {};
                      void runTabRequest({
                        targetSentence: activeSentence.trim(),
                        tab: activeTab,
                        forceRefresh: true,
                      });
                    }}
                    className="h-8 px-2.5 rounded-lg bg-violet-500 hover:bg-violet-400 disabled:opacity-45 text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3 h-3" />
                    Cek
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* BODY: VIEW A (API KEY SETUP) OR VIEW B (TABBED LIVE STREAMING TUTOR) */}
        {view === 'setup' ? (
          <form
            onSubmit={handleSaveApiKey}
            data-testid="reader-ai-apikey-form"
            className="flex-1 overflow-y-auto p-3.5 space-y-3.5"
          >
            <div className="rounded-xl bg-violet-500/10 border border-violet-400/25 p-3 flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-violet-500/20 border border-violet-400/35 flex items-center justify-center text-violet-200 shrink-0 mt-0.5">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-xs font-extrabold text-white">
                  Pilih Koneksi AI Novel
                </div>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  Bisa login 1-klik lewat <strong>Akun OpenRouter</strong> tanpa
                  copy-paste key, atau tetap pakai <strong>API Key manual</strong>{' '}
                  — semua jawaban langsung muncul di panel samping ini.
                </p>
              </div>
            </div>

            {/* 3-MODE PROVIDER SELECTOR */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="reader-ai-provider-openrouter"
                onClick={() => {
                  setDraftProvider('openrouter');
                  setSetupError('');
                }}
                className={`p-2 rounded-xl border text-left cursor-pointer ${
                  draftProvider === 'openrouter'
                    ? 'bg-emerald-500/20 border-emerald-400/60 ring-1 ring-emerald-400/30'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[11px] font-extrabold text-white truncate">
                    Akun AI
                  </span>
                  {settings.openrouterApiKey.trim() ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  ) : (
                    <span className="px-1 py-0.2 rounded bg-emerald-500/25 text-emerald-200 text-[8px] font-extrabold">
                      1-KLIK
                    </span>
                  )}
                </div>
                <p className="text-[9.5px] text-slate-400 leading-tight">
                  OpenRouter OAuth
                </p>
              </button>

              <button
                type="button"
                data-testid="reader-ai-provider-gemini"
                onClick={() => {
                  setDraftProvider('gemini');
                  setSetupError('');
                }}
                className={`p-2 rounded-xl border text-left cursor-pointer ${
                  draftProvider === 'gemini'
                    ? 'bg-violet-500/20 border-violet-400/60 ring-1 ring-violet-400/30'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[11px] font-extrabold text-white truncate">
                    Gemini
                  </span>
                  {settings.geminiApiKey.trim() && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  )}
                </div>
                <p className="text-[9.5px] text-slate-400 leading-tight">
                  API Key Gratis
                </p>
              </button>

              <button
                type="button"
                data-testid="reader-ai-provider-openai"
                onClick={() => {
                  setDraftProvider('openai');
                  setSetupError('');
                }}
                className={`p-2 rounded-xl border text-left cursor-pointer ${
                  draftProvider === 'openai'
                    ? 'bg-sky-500/20 border-sky-400/60 ring-1 ring-sky-400/30'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <span className="text-[11px] font-extrabold text-white truncate">
                    API / Lokal
                  </span>
                  {(settings.openaiApiKey.trim() ||
                    isLocalOpenAiEndpoint(settings.openaiBaseUrl)) && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  )}
                </div>
                <p className="text-[9.5px] text-slate-400 leading-tight">
                  Groq, GPT, Ollama
                </p>
              </button>
            </div>

            {draftProvider === 'openrouter' ? (
              <div className="space-y-3">
                {settings.openrouterApiKey.trim() ? (
                  <>
                    <div
                      data-testid="reader-ai-openrouter-connected"
                      className="rounded-xl bg-emerald-500/12 border border-emerald-400/35 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-emerald-200 flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          <span>Akun OpenRouter Terhubung</span>
                        </div>
                        <div className="text-[10.5px] text-slate-300 truncate mt-0.5">
                          {settings.openrouterAccountLabel || 'Akun OpenRouter'}{' '}
                          ·{' '}
                          {settings.openrouterIsFreeTier
                            ? 'Tier Gratis aktif'
                            : 'Saldo / Pro aktif'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearApiKey}
                        className="px-2 py-1 rounded-lg bg-white/8 hover:bg-rose-500/25 border border-white/12 text-[10.5px] font-bold text-slate-200 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Unlink className="w-3 h-3" />
                        Lepas
                      </button>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="reader-ai-openrouter-model"
                        className="text-[11px] font-bold text-slate-200 block"
                      >
                        Pilih Model AI (Claude, Gemini, GPT, Gratis)
                      </label>
                      <select
                        id="reader-ai-openrouter-model"
                        data-testid="reader-ai-openrouter-model-select"
                        value={draftOpenRouterModel}
                        onChange={(e) => setDraftOpenRouterModel(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-xl bg-[#080b13] border border-white/15 focus:border-emerald-400 focus:outline-none text-xs text-white cursor-pointer"
                      >
                        {OPENROUTER_MODEL_OPTIONS.map((opt) => (
                          <option
                            key={opt.id}
                            value={opt.id}
                            className="bg-[#0d111c] text-white"
                          >
                            {opt.label}
                          </option>
                        ))}
                        {!OPENROUTER_MODEL_OPTIONS.some(
                          (o) => o.id === draftOpenRouterModel
                        ) && (
                          <option
                            value={draftOpenRouterModel}
                            className="bg-[#0d111c] text-white"
                          >
                            {draftOpenRouterModel}
                          </option>
                        )}
                      </select>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl bg-white/[0.03] border border-white/12 p-3.5 space-y-3">
                    <div className="space-y-1">
                      <div className="text-xs font-extrabold text-white">
                        Login Akun OpenRouter (Tanpa Salin API Key)
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        Cukup klik tombol di bawah sekali untuk menautkan akun
                        OpenRouter-mu (mendukung <strong>Claude</strong>,{' '}
                        <strong>Gemini</strong>, <strong>GPT</strong>,{' '}
                        <strong>DeepSeek</strong> &amp; model gratis). Setelah
                        terhubung, semua jawaban tampil langsung di panel ini!
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="reader-ai-openrouter-connect-btn"
                      disabled={connectingOpenRouter}
                      onClick={() => void handleStartOpenRouterConnect()}
                      className="w-full h-10 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-sky-500 hover:from-emerald-400 hover:to-sky-400 disabled:opacity-60 text-slate-950 text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
                    >
                      {connectingOpenRouter ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Link2 className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {connectingOpenRouter
                          ? 'Mengarahkan ke OpenRouter…'
                          : 'Hubungkan Akun OpenRouter (1-Klik)'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            ) : draftProvider === 'gemini' ? (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="reader-ai-gemini-key"
                      className="text-[11px] font-bold text-slate-200"
                    >
                      Gemini API Key
                    </label>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10.5px] font-bold text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 underline underline-offset-2"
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
                      className="w-full h-10 pl-3 pr-10 rounded-xl bg-[#080b13] border border-white/15 focus:border-violet-400 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((p) => !p)}
                      aria-label={
                        showKeyText ? 'Sembunyikan API Key' : 'Tampilkan API Key'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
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
                      className="text-[11px] font-bold text-slate-200"
                    >
                      Model Gemini
                    </label>
                    <button
                      type="button"
                      disabled={checkingModels || !draftGeminiKey.trim()}
                      onClick={() => void handleCheckLiveGeminiModels()}
                      className="text-[10.5px] font-bold text-sky-300 hover:text-sky-200 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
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
                    className="w-full h-9 px-2.5 rounded-xl bg-[#080b13] border border-white/15 focus:border-violet-400 focus:outline-none text-xs text-white cursor-pointer"
                  >
                    {geminiModelSelectOptions.map((opt) => (
                      <option
                        key={opt.id}
                        value={opt.id}
                        className="bg-[#0d111c] text-white"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {OPENAI_COMPAT_PRESETS.map((preset) => {
                    const active =
                      draftOpenAiBaseUrl.replace(/\/+$/, '') === preset.baseUrl;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setDraftOpenAiBaseUrl(preset.baseUrl);
                          setDraftOpenAiModel(preset.model);
                        }}
                        className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold transition cursor-pointer ${
                          active
                            ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="reader-ai-openai-key"
                    className="text-[11px] font-bold text-slate-200 block"
                  >
                    API Key{' '}
                    {isLocalOpenAiEndpoint(draftOpenAiBaseUrl) && (
                      <span className="text-emerald-300 font-normal">
                        (Opsional untuk Ollama Lokal)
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
                        isLocalOpenAiEndpoint(draftOpenAiBaseUrl)
                          ? 'Kosongkan saja untuk Ollama lokal'
                          : 'sk-... / gsk_...'
                      }
                      autoComplete="off"
                      spellCheck={false}
                      autoFocus
                      className="w-full h-10 pl-3 pr-10 rounded-xl bg-[#080b13] border border-white/15 focus:border-sky-400 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((p) => !p)}
                      aria-label={
                        showKeyText ? 'Sembunyikan API Key' : 'Tampilkan API Key'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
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
                      className="text-[10.5px] font-bold text-slate-300 block"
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
                      className="w-full h-9 px-2.5 rounded-lg bg-[#080b13] border border-white/15 focus:border-sky-400 focus:outline-none text-[11.5px] font-mono text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="reader-ai-openai-model"
                      className="text-[10.5px] font-bold text-slate-300 block"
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
                      className="w-full h-9 px-2.5 rounded-lg bg-[#080b13] border border-white/15 focus:border-sky-400 focus:outline-none text-[11.5px] font-mono text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {setupError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-[11px] flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{setupError}</span>
              </div>
            )}

            <div className="flex items-center gap-2 text-[10.5px] text-slate-400 bg-white/[0.03] border border-white/8 rounded-xl px-2.5 py-2">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Koneksi akun &amp; API Key disimpan hanya di browser perangkat ini.</span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
              <div className="flex items-center gap-1.5">
                {keyConfigured && (
                  <button
                    type="button"
                    onClick={() => setView('chat')}
                    className="h-9 px-3 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-slate-200 transition cursor-pointer"
                  >
                    Kembali
                  </button>
                )}
                {((draftProvider === 'gemini' && settings.geminiApiKey) ||
                  (draftProvider === 'openai' && settings.openaiApiKey)) && (
                  <button
                    type="button"
                    onClick={handleClearApiKey}
                    className="h-9 px-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-[11px] font-bold text-rose-300 inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus
                  </button>
                )}
              </div>

              {!(
                draftProvider === 'openrouter' &&
                !settings.openrouterApiKey.trim()
              ) && (
                <button
                  type="submit"
                  data-testid="reader-ai-save-key-btn"
                  className="h-9 px-4 rounded-xl bg-gradient-to-r from-violet-500 to-sky-500 hover:from-violet-400 hover:to-sky-400 text-slate-950 text-[11.5px] font-extrabold inline-flex items-center gap-1.5 shadow-lg shadow-violet-500/20 transition cursor-pointer ml-auto"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    {draftProvider === 'openrouter'
                      ? activeSentence.trim()
                        ? 'Pakai & Tanya AI'
                        : 'Aktifkan OpenRouter'
                      : activeSentence.trim()
                        ? 'Simpan & Tanya AI'
                        : 'Simpan Pengaturan'}
                  </span>
                </button>
              )}
            </div>
          </form>
        ) : (
          <>
            {/* 4 DISTINCT MODE TABS (switching immediately swaps the breakdown + 0ms cache!) */}
            {activeSentence.trim() && (
              <div
                role="tablist"
                aria-label="Mode Pembahasan AI"
                className="px-3 py-1.5 border-b border-white/10 bg-white/[0.02] grid grid-cols-2 gap-1.5 shrink-0"
              >
                {MODE_TABS.map((tab) => {
                  const isCurrent = activeTab === tab.id;
                  const isCached = Boolean(
                    tabResults[tab.id] && !tabResults[tab.id]?.streaming
                  );
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isCurrent}
                      data-testid={`reader-ai-mode-${tab.id}`}
                      onClick={() =>
                        void runTabRequest({
                          targetSentence: activeSentence.trim(),
                          tab: tab.id,
                          forceRefresh: false,
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                        isCurrent
                          ? 'bg-violet-500/30 border-violet-400/70 text-white shadow-sm'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="truncate">{tab.label}</span>
                      {isCached && !isCurrent && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/80 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {/* ACTIVE TAB CONTENT + FOLLOW-UP CHAT THREAD */}
            <div
              data-testid="reader-ai-messages"
              className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3 select-text"
            >
              {!activeSentence.trim() &&
                followUps.length === 0 &&
                !loading &&
                !errorMsg && (
                  <div className="py-5 space-y-3">
                    <div className="space-y-1">
                      <div className="text-base font-extrabold bg-gradient-to-r from-sky-300 via-violet-300 to-fuchsia-300 bg-clip-text text-transparent">
                        Tanyakan tentang novel ini
                      </div>
                      <p className="text-[11.5px] text-slate-400 leading-relaxed">
                        Blok kalimat Jepang di novel sebelah kiri lalu klik{' '}
                        <strong className="text-violet-200">Tanya AI</strong>,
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
                          className="w-full px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/8 text-left text-[11.5px] text-slate-200 flex items-center gap-2 transition cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                          <span className="leading-snug">{presetQ}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

              {/* ACTIVE TAB RESULT CARD */}
              {activeSentence.trim() && currentTabResult && (
                <div
                  data-testid="reader-ai-assistant-reply"
                  data-active-tab={activeTab}
                  className="rounded-2xl bg-white/[0.045] border border-violet-400/25 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-200 min-w-0">
                      <Sparkles className="w-3 h-3 text-violet-300 shrink-0" />
                      <span className="truncate">{currentTabMeta.heading}</span>
                      {currentTabResult.streaming && (
                        <Loader2 className="w-3 h-3 animate-spin text-sky-300 shrink-0" />
                      )}
                      {currentTabResult.modelUsed && (
                        <span className="text-[9.5px] font-normal text-slate-400 truncate">
                          · {currentTabResult.modelUsed}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={loading}
                        title="Buat ulang pembahasan tab ini"
                        onClick={() =>
                          void runTabRequest({
                            targetSentence: activeSentence.trim(),
                            tab: activeTab,
                            forceRefresh: true,
                          })
                        }
                        className="p-1 rounded-md bg-white/5 hover:bg-white/15 disabled:opacity-40 text-slate-300 cursor-pointer"
                      >
                        <RefreshCw className="w-2.5 h-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(`tab-${activeTab}`, currentTabResult.content)
                        }
                        className="px-1.5 py-0.5 rounded-md bg-white/5 hover:bg-white/15 text-[10px] font-semibold text-slate-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === `tab-${activeTab}` ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-emerald-400" />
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
                  </div>
                  <FormattedAiMarkdown text={currentTabResult.content} />
                </div>
              )}

              {/* FOLLOW-UP Q&A THREAD */}
              {followUps.map((entry) =>
                entry.role === 'user' ? (
                  <div key={entry.id} className="flex justify-end">
                    <div className="max-w-[88%] px-3 py-1.5 rounded-2xl rounded-br-md bg-violet-500/25 border border-violet-400/40 text-xs text-violet-50 font-medium leading-relaxed">
                      {entry.content}
                    </div>
                  </div>
                ) : (
                  <div
                    key={entry.id}
                    data-testid="reader-ai-followup-reply"
                    className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
                      <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-sky-300 min-w-0">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        <span>Jawaban Lanjutan</span>
                        {entry.streaming && (
                          <Loader2 className="w-3 h-3 animate-spin text-sky-300 shrink-0" />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyText(entry.id, entry.content)}
                        className="px-1.5 py-0.5 rounded-md bg-white/5 hover:bg-white/15 text-[10px] font-semibold text-slate-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedId === entry.id ? (
                          <>
                            <Check className="w-2.5 h-2.5 text-emerald-400" />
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
                !currentTabResult?.streaming &&
                !followUps[followUps.length - 1]?.streaming && (
                  <div
                    data-testid="reader-ai-loading"
                    className="rounded-2xl bg-violet-500/10 border border-violet-400/25 px-3.5 py-3 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2 text-xs text-violet-200 font-semibold">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-300 shrink-0" />
                      <span>{loadingLabel}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        abortRef.current?.abort();
                        setTabResults((prev) => {
                          const next = { ...prev };
                          for (const key of Object.keys(next) as AiModeTab[]) {
                            if (next[key]?.streaming) delete next[key];
                          }
                          return next;
                        });
                        setLoading(false);
                      }}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10.5px] font-bold text-slate-200 cursor-pointer shrink-0"
                    >
                      Batal
                    </button>
                  </div>
                )}

              {errorMsg && !loading && (
                <div
                  data-testid="reader-ai-error"
                  className="rounded-2xl bg-rose-500/12 border border-rose-400/35 p-3 space-y-2"
                >
                  <div className="flex items-start gap-2 text-[11.5px] text-rose-200 leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap pl-6">
                    <button
                      type="button"
                      onClick={() => {
                        syncDraftFromSettings(loadAiTtsSettings());
                        setView('setup');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer ${
                        errorIsAuth
                          ? 'bg-violet-500 hover:bg-violet-400 text-slate-950'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <KeyRound className="w-3 h-3" />
                      Ubah / Cek API Key
                    </button>
                    {lastRetryRef.current && (
                      <button
                        type="button"
                        onClick={() => lastRetryRef.current?.()}
                        className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Coba Lagi
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* FOLLOW-UP QUESTION BAR */}
            <form
              onSubmit={handleSendFollowUp}
              className="px-3 py-2.5 border-t border-white/10 bg-[#0d111b] flex items-center gap-1.5 shrink-0"
            >
              <div className="relative flex-1 min-w-0">
                <MessageSquareText className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-testid="reader-ai-followup-input"
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  placeholder="Tanyakan lanjutan ke AI..."
                  disabled={loading}
                  className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-white/[0.06] border border-white/15 focus:border-violet-400/60 focus:outline-none text-xs text-white placeholder:text-slate-500 disabled:opacity-50"
                />
              </div>
              <button
                type="submit"
                data-testid="reader-ai-send-btn"
                disabled={loading || !followUpInput.trim()}
                className="h-9 px-3 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-45 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1 transition cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </>
        )}
      </div>
    </aside>
  );
};
