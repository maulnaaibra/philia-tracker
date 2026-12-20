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
  Loader2,
  MessageSquareText,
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
  AiTutorError,
  askJapaneseAiTutor,
  GEMINI_TEXT_MODEL_OPTIONS,
  hasAiTextKey,
  loadAiTtsSettings,
  OPENAI_COMPAT_PRESETS,
  resolveActiveAiTextProvider,
  saveAiTtsSettings,
  type AiTextProvider,
  type AiTtsSettings,
  type AiTutorMessage,
  type AiTutorQuickMode,
} from '../lib/audiobookEngine';

interface ReaderAiTutorModalProps {
  open: boolean;
  sentence: string;
  contextParagraph?: string;
  bookTitle?: string;
  onClose: () => void;
  onSpeakSentence?: (text: string) => void;
}

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modeLabel?: string;
  providerLabel?: string;
  modelUsed?: string;
}

const QUICK_MODE_OPTIONS: Array<{
  id: Exclude<AiTutorQuickMode, 'followup'>;
  label: string;
  shortLabel: string;
}> = [
  { id: 'explain', label: 'Arti & Tata Bahasa', shortLabel: 'Arti & Grammar' },
  { id: 'vocab', label: 'Bedah Kanji & Kosakata', shortLabel: 'Bedah Kanji' },
  { id: 'examples', label: '3 Contoh Kalimat', shortLabel: 'Contoh Kalimat' },
  { id: 'simple', label: 'Versi Simpel (N5–N4)', shortLabel: 'Lebih Simpel' },
];

function renderInlineMarkdown(text: string): React.ReactNode[] {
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
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-bold text-white">
          {token.slice(2, -2)}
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
      <ul
        key={`list-${blockKey++}`}
        className="space-y-1.5 my-1.5 pl-1"
      >
        {listItems.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2 leading-relaxed">
            <span className="shrink-0 mt-[0.15rem] text-violet-300 font-bold text-xs min-w-[1rem]">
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
          className="text-[13px] font-extrabold text-violet-200 pt-1.5 pb-0.5 tracking-tight"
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

  return <div className="space-y-1.5 text-[13px]">{blocks}</div>;
}

export const ReaderAiTutorModal: React.FC<ReaderAiTutorModalProps> = ({
  open,
  sentence,
  contextParagraph,
  bookTitle,
  onClose,
  onSpeakSentence,
}) => {
  const [settings, setSettings] = useState<AiTtsSettings>(() =>
    loadAiTtsSettings()
  );
  const [view, setView] = useState<'setup' | 'chat'>(() =>
    hasAiTextKey(loadAiTtsSettings()) ? 'chat' : 'setup'
  );

  // Setup form draft state
  const [draftProvider, setDraftProvider] = useState<AiTextProvider>('gemini');
  const [draftGeminiKey, setDraftGeminiKey] = useState('');
  const [draftGeminiModel, setDraftGeminiModel] = useState('gemini-2.5-flash');
  const [draftOpenAiKey, setDraftOpenAiKey] = useState('');
  const [draftOpenAiBaseUrl, setDraftOpenAiBaseUrl] = useState(
    'https://api.openai.com/v1'
  );
  const [draftOpenAiModel, setDraftOpenAiModel] = useState('gpt-4o-mini');
  const [showKeyText, setShowKeyText] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Editable target sentence (populated from highlighted text, or user can type manually)
  const [activeSentence, setActiveSentence] = useState(sentence.trim());

  // Chat state
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [activeMode, setActiveMode] = useState<AiTutorQuickMode>('explain');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorIsAuth, setErrorIsAuth] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const messagesRef = useRef<ChatEntry[]>([]);
  messagesRef.current = messages;
  const lastRequestRef = useRef<{
    mode: AiTutorQuickMode;
    userQuestion?: string;
    targetSentence: string;
    resetHistory: boolean;
  } | null>(null);

  const syncDraftFromSettings = useCallback((st: AiTtsSettings) => {
    const resolved = resolveActiveAiTextProvider(st);
    setDraftProvider(resolved ?? st.aiTextProvider ?? 'gemini');
    setDraftGeminiKey(st.geminiApiKey);
    setDraftGeminiModel(st.geminiTextModel || 'gemini-2.5-flash');
    setDraftOpenAiKey(st.openaiApiKey);
    setDraftOpenAiBaseUrl(st.openaiBaseUrl || 'https://api.openai.com/v1');
    setDraftOpenAiModel(st.openaiChatModel || 'gpt-4o-mini');
    setSetupError('');
  }, []);

  const runAiRequest = useCallback(
    async (opts: {
      targetSentence: string;
      mode: AiTutorQuickMode;
      userQuestion?: string;
      settingsOverride?: AiTtsSettings;
      resetHistory?: boolean;
    }) => {
      const st = opts.settingsOverride ?? loadAiTtsSettings();
      if (!hasAiTextKey(st)) {
        syncDraftFromSettings(st);
        setView('setup');
        return;
      }

      const cleanTarget = opts.targetSentence.trim();
      const cleanQuestion = opts.userQuestion?.trim() ?? '';
      if (!cleanTarget && !cleanQuestion) {
        setErrorMsg('Pilih atau ketik kalimat Jepang dulu untuk dianalisis AI.');
        setErrorIsAuth(false);
        return;
      }

      if (abortRef.current) {
        abortRef.current.abort();
      }
      const ac = new AbortController();
      abortRef.current = ac;

      const shouldReset = Boolean(opts.resetHistory);
      lastRequestRef.current = {
        mode: opts.mode,
        userQuestion: cleanQuestion || undefined,
        targetSentence: cleanTarget,
        resetHistory: shouldReset,
      };

      const prevHistoryEntries = shouldReset ? [] : messagesRef.current;
      const historyForApi: AiTutorMessage[] = prevHistoryEntries.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setActiveMode(opts.mode);
      setErrorMsg('');
      setErrorIsAuth(false);
      setLoading(true);

      const userEntryId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (shouldReset) {
        setMessages([]);
      } else if (cleanQuestion) {
        setMessages((prev) => [
          ...prev,
          { id: userEntryId, role: 'user', content: cleanQuestion },
        ]);
      } else if (prevHistoryEntries.length > 0) {
        const modeMeta = QUICK_MODE_OPTIONS.find((m) => m.id === opts.mode);
        if (modeMeta) {
          setMessages((prev) => [
            ...prev,
            { id: userEntryId, role: 'user', content: modeMeta.label },
          ]);
        }
      }

      try {
        const result = await askJapaneseAiTutor({
          sentence: cleanTarget,
          contextParagraph:
            cleanTarget === sentence.trim() ? contextParagraph : undefined,
          bookTitle,
          mode: opts.mode,
          userQuestion: cleanQuestion || undefined,
          history: historyForApi,
          settings: st,
          signal: ac.signal,
        });

        const modeMeta = QUICK_MODE_OPTIONS.find((m) => m.id === opts.mode);
        const aiEntry: ChatEntry = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          content: result.reply,
          modeLabel: cleanQuestion
            ? 'Jawaban Lanjutan'
            : modeMeta?.shortLabel ?? 'Penjelasan AI',
          providerLabel: result.providerLabel,
          modelUsed: result.modelUsed,
        };
        setMessages((prev) => (shouldReset ? [aiEntry] : [...prev, aiEntry]));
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

  // Initialize / reset whenever modal opens or target sentence changes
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
    setMessages([]);

    const cleanSentence = sentence.trim();
    setActiveSentence(cleanSentence);

    if (!hasAiTextKey(freshSettings)) {
      setView('setup');
      return;
    }

    setView('chat');
    if (cleanSentence) {
      void runAiRequest({
        targetSentence: cleanSentence,
        mode: 'explain',
        settingsOverride: freshSettings,
        resetHistory: true,
      });
    }
  }, [open, sentence, runAiRequest, syncDraftFromSettings]);

  // Auto-scroll chat to latest answer
  useEffect(() => {
    if (!open || view !== 'chat') return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, errorMsg, open, view]);

  // Cleanup abort controller on unmount
  useEffect(() => {
    return () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  // Close on Escape even when focus is inside an input inside this modal
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        abortRef.current?.abort();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const activeProviderSummary = useMemo(() => {
    const activeProv = resolveActiveAiTextProvider(settings);
    if (!activeProv) return null;
    if (activeProv === 'gemini') {
      return `Gemini · ${settings.geminiTextModel || 'gemini-2.5-flash'}`;
    }
    return `OpenAI · ${settings.openaiChatModel || 'gpt-4o-mini'}`;
  }, [settings]);

  const handleSaveApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');

    const cleanGemini = draftGeminiKey.trim();
    const cleanOpenAi = draftOpenAiKey.trim();

    if (draftProvider === 'gemini' && !cleanGemini) {
      setSetupError(
        'Masukkan API Key Google Gemini terlebih dahulu (dimulai dengan AIza...).'
      );
      return;
    }
    if (draftProvider === 'openai' && !cleanOpenAi) {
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
      geminiTextModel: draftGeminiModel.trim() || 'gemini-2.5-flash',
      openaiApiKey: cleanOpenAi,
      openaiBaseUrl: draftOpenAiBaseUrl.trim() || 'https://api.openai.com/v1',
      openaiChatModel: draftOpenAiModel.trim() || 'gpt-4o-mini',
    };
    saveAiTtsSettings(nextSettings);
    const reloaded = loadAiTtsSettings();
    setSettings(reloaded);
    setView('chat');
    toast.success(
      draftProvider === 'gemini'
        ? 'API Key Gemini tersimpan! AI langsung siap dipakai.'
        : 'API Key tersimpan! AI langsung siap dipakai.'
    );

    if (activeSentence.trim()) {
      void runAiRequest({
        targetSentence: activeSentence.trim(),
        mode: 'explain',
        settingsOverride: reloaded,
        resetHistory: true,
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
    syncDraftFromSettings(reloaded);
    toast.success('API Key dihapus dari browser ini.');
  };

  const handleSendFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    const q = followUpInput.trim();
    if (!q || loading) return;
    setFollowUpInput('');
    // If user opened Tanya AI without a selected sentence, use their first input as sentence/question
    const target = activeSentence.trim();
    void runAiRequest({
      targetSentence: target,
      mode: 'followup',
      userQuestion: q,
      resetHistory: false,
    });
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

  return (
    <div
      className="fixed inset-0 z-[125] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-sm animate-fade-in"
      onClick={() => {
        abortRef.current?.abort();
        onClose();
      }}
      onWheel={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tanya AI Novel Reader"
        data-testid="reader-ai-popup"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[38rem] max-h-[88dvh] sm:max-h-[84dvh] rounded-t-3xl sm:rounded-2xl bg-[#0d111c]/98 border border-violet-400/30 text-slate-100 shadow-[0_24px_80px_rgba(0,0,0,0.7)] flex flex-col overflow-hidden animate-scale-in"
      >
        {/* TOP HEADER */}
        <div className="px-4 py-3 border-b border-white/10 bg-gradient-to-r from-violet-950/55 via-[#111727]/90 to-sky-950/40 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-200 shrink-0 shadow-inner">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-extrabold text-white tracking-tight">
                  Tanya AI
                </h3>
                {activeProviderSummary ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-[10px] font-bold truncate max-w-[13rem]">
                    {activeProviderSummary}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[10px] font-bold">
                    Perlu API Key
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {view === 'setup'
                  ? 'Masukkan API Key sekali, langsung aktif untuk baca novel'
                  : 'Tutor Bahasa Jepang kontekstual untuk kalimat novelmu'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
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
              title="Atur atau ganti API Key AI"
              className={`h-8 px-2.5 rounded-xl border text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                view === 'setup'
                  ? 'bg-violet-500/25 border-violet-400/50 text-violet-100'
                  : 'bg-white/5 border-white/15 hover:bg-white/10 text-slate-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-violet-300" />
              <span>API Key</span>
              {keyConfigured && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
            </button>
            <button
              type="button"
              data-testid="reader-ai-close"
              onClick={() => {
                abortRef.current?.abort();
                onClose();
              }}
              aria-label="Tutup popup Tanya AI"
              className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 flex items-center justify-center text-slate-300 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TARGET SENTENCE STRIP */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-[#0a0e17]/90 shrink-0">
          {sentence.trim() ? (
            <div className="flex items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-violet-300/80 mb-0.5">
                  Kalimat yang Dipilih
                </div>
                <div
                  data-testid="reader-ai-selected-sentence"
                  className="text-sm font-medium text-white leading-relaxed break-words select-text"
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
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyText('sentence', activeSentence)}
                  title="Salin kalimat"
                  className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 border border-white/10 text-slate-200 transition cursor-pointer"
                >
                  {copiedId === 'sentence' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
                <a
                  href={`https://jisho.org/search/${encodeURIComponent(activeSentence)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Cari di Jisho"
                  className="p-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-sky-200 transition"
                >
                  <Search className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="reader-ai-manual-sentence"
                className="text-[10px] font-bold uppercase tracking-wider text-violet-300/80 block"
              >
                Kalimat Jepang yang Ingin Ditanyakan
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="reader-ai-manual-sentence"
                  type="text"
                  value={activeSentence}
                  onChange={(e) => setActiveSentence(e.target.value)}
                  placeholder="Tempel atau ketik kalimat Jepang di sini..."
                  className="flex-1 h-9 px-3 rounded-xl bg-white/5 border border-white/15 focus:border-violet-400/60 focus:outline-none text-xs text-white placeholder:text-slate-500"
                />
                {view === 'chat' && keyConfigured && (
                  <button
                    type="button"
                    disabled={!activeSentence.trim() || loading}
                    onClick={() =>
                      void runAiRequest({
                        targetSentence: activeSentence.trim(),
                        mode: 'explain',
                        resetHistory: true,
                      })
                    }
                    className="h-9 px-3 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-45 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Analisis
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* BODY: VIEW A (API KEY SETUP) OR VIEW B (INTERACTIVE CHAT) */}
        {view === 'setup' ? (
          <form
            onSubmit={handleSaveApiKey}
            data-testid="reader-ai-apikey-form"
            className="flex-1 overflow-y-auto p-4 space-y-4"
          >
            <div className="rounded-2xl bg-violet-500/10 border border-violet-400/25 p-3.5 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/35 flex items-center justify-center text-violet-200 shrink-0 mt-0.5">
                <KeyRound className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-extrabold text-white">
                  Masukkan API Key AI Terlebih Dahulu
                </div>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  Pilih penyedia AI di bawah lalu tempel API Key kamu. Setelah
                  disimpan, kalimat yang kamu blok akan{' '}
                  <strong className="text-violet-200">
                    langsung dijelaskan otomatis
                  </strong>
                  !
                </p>
              </div>
            </div>

            {/* PROVIDER SELECTOR */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="reader-ai-provider-gemini"
                onClick={() => {
                  setDraftProvider('gemini');
                  setSetupError('');
                }}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                  draftProvider === 'gemini'
                    ? 'bg-violet-500/20 border-violet-400/60 ring-1 ring-violet-400/30'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <span className="text-xs font-extrabold text-white">
                    Google Gemini
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-extrabold">
                    GRATIS
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-400 leading-snug">
                  Gratis dari Google AI Studio, cepat & sangat paham bahasa Jepang.
                </p>
              </button>

              <button
                type="button"
                data-testid="reader-ai-provider-openai"
                onClick={() => {
                  setDraftProvider('openai');
                  setSetupError('');
                }}
                className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                  draftProvider === 'openai'
                    ? 'bg-sky-500/20 border-sky-400/60 ring-1 ring-sky-400/30'
                    : 'bg-white/[0.03] border-white/10 hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 mb-1">
                  <span className="text-xs font-extrabold text-white">
                    OpenAI / Lainnya
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[9px] font-bold">
                    CUSTOM
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-400 leading-snug">
                  Dukung OpenAI, OpenRouter, Groq, atau DeepSeek.
                </p>
              </button>
            </div>

            {draftProvider === 'gemini' ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="reader-ai-gemini-key"
                      className="text-xs font-bold text-slate-200"
                    >
                      Google Gemini API Key
                    </label>
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-violet-300 hover:text-violet-200 inline-flex items-center gap-1 underline underline-offset-2"
                    >
                      Ambil API Key Gratis
                      <ExternalLink className="w-3 h-3" />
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
                      placeholder="Tempel API Key (contoh: AIzaSy...)"
                      autoComplete="off"
                      spellCheck={false}
                      autoFocus
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#070a12] border border-white/15 focus:border-violet-400 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((p) => !p)}
                      aria-label={
                        showKeyText ? 'Sembunyikan API Key' : 'Tampilkan API Key'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showKeyText ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  <p className="text-[10.5px] text-slate-400">
                    Cara dapat gratis: buka Google AI Studio → login Google → klik{' '}
                    <span className="text-slate-200 font-semibold">
                      Create API key
                    </span>{' '}
                    → salin & tempel di atas.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reader-ai-gemini-model"
                    className="text-xs font-bold text-slate-200 block"
                  >
                    Model Gemini
                  </label>
                  <select
                    id="reader-ai-gemini-model"
                    data-testid="reader-ai-gemini-model-select"
                    value={draftGeminiModel}
                    onChange={(e) => setDraftGeminiModel(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-[#070a12] border border-white/15 focus:border-violet-400 focus:outline-none text-xs text-white cursor-pointer"
                  >
                    {GEMINI_TEXT_MODEL_OPTIONS.map((opt) => (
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
              <div className="space-y-3">
                {/* Quick Presets */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-300">
                    Preset Cepat Provider
                  </div>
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
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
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
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reader-ai-openai-key"
                    className="text-xs font-bold text-slate-200 block"
                  >
                    API Key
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
                      placeholder="Tempel API Key (contoh: sk-... / gsk_...)"
                      autoComplete="off"
                      spellCheck={false}
                      autoFocus
                      className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#070a12] border border-white/15 focus:border-sky-400 focus:outline-none text-xs font-mono text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKeyText((p) => !p)}
                      aria-label={
                        showKeyText ? 'Sembunyikan API Key' : 'Tampilkan API Key'
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showKeyText ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="reader-ai-openai-baseurl"
                      className="text-[11px] font-bold text-slate-300 block"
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
                      className="w-full h-9 px-3 rounded-xl bg-[#070a12] border border-white/15 focus:border-sky-400 focus:outline-none text-xs font-mono text-white"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="reader-ai-openai-model"
                      className="text-[11px] font-bold text-slate-300 block"
                    >
                      Nama Model Chat
                    </label>
                    <input
                      id="reader-ai-openai-model"
                      data-testid="reader-ai-openai-model-input"
                      type="text"
                      value={draftOpenAiModel}
                      onChange={(e) => setDraftOpenAiModel(e.target.value)}
                      placeholder="gpt-4o-mini"
                      className="w-full h-9 px-3 rounded-xl bg-[#070a12] border border-white/15 focus:border-sky-400 focus:outline-none text-xs font-mono text-white"
                    />
                  </div>
                </div>
              </div>
            )}

            {setupError && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{setupError}</span>
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px] text-slate-400 bg-white/[0.03] border border-white/8 rounded-xl px-3 py-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                API Key disimpan lokal hanya di browser perangkat ini dan
                langsung dikirim ke server resmi AI pilihanmu.
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <div className="flex items-center gap-2">
                {keyConfigured && (
                  <button
                    type="button"
                    onClick={() => setView('chat')}
                    className="h-10 px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-200 transition cursor-pointer"
                  >
                    Kembali
                  </button>
                )}
                {((draftProvider === 'gemini' && settings.geminiApiKey) ||
                  (draftProvider === 'openai' && settings.openaiApiKey)) && (
                  <button
                    type="button"
                    onClick={handleClearApiKey}
                    className="h-10 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-xs font-bold text-rose-300 inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Key
                  </button>
                )}
              </div>

              <button
                type="submit"
                data-testid="reader-ai-save-key-btn"
                className="h-10 px-5 rounded-xl bg-gradient-to-r from-violet-500 to-sky-500 hover:from-violet-400 hover:to-sky-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-2 shadow-lg shadow-violet-500/20 transition cursor-pointer ml-auto"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {activeSentence.trim()
                    ? 'Simpan API Key & Tanya AI'
                    : 'Simpan API Key'}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <>
            {/* QUICK MODE PILLS */}
            {activeSentence.trim() && (
              <div className="px-4 py-2 border-b border-white/10 bg-white/[0.02] flex items-center gap-1.5 overflow-x-auto shrink-0">
                {QUICK_MODE_OPTIONS.map((opt) => {
                  const isCurrent = activeMode === opt.id && messages.length > 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={loading}
                      data-testid={`reader-ai-mode-${opt.id}`}
                      onClick={() =>
                        void runAiRequest({
                          targetSentence: activeSentence.trim(),
                          mode: opt.id,
                          resetHistory: opt.id === 'explain',
                        })
                      }
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap transition cursor-pointer disabled:opacity-50 ${
                        isCurrent
                          ? 'bg-violet-500/25 border-violet-400/50 text-violet-100'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* CONVERSATION BODY */}
            <div
              data-testid="reader-ai-messages"
              className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 select-text"
            >
              {messages.length === 0 && !loading && !errorMsg && (
                <div className="py-8 text-center space-y-2 text-slate-400">
                  <BookOpen className="w-7 h-7 mx-auto text-violet-300/70" />
                  <p className="text-xs font-semibold text-slate-200">
                    Siap membantu memahami kalimat novel Jepangmu
                  </p>
                  <p className="text-[11px] max-w-xs mx-auto">
                    Ketik kalimat Jepang di atas atau tulis pertanyaanmu di kolom
                    bawah.
                  </p>
                </div>
              )}

              {messages.map((entry) =>
                entry.role === 'user' ? (
                  <div key={entry.id} className="flex justify-end">
                    <div className="max-w-[85%] px-3.5 py-2 rounded-2xl rounded-br-md bg-violet-500/25 border border-violet-400/40 text-xs text-violet-50 font-medium leading-relaxed">
                      {entry.content}
                    </div>
                  </div>
                ) : (
                  <div
                    key={entry.id}
                    data-testid="reader-ai-assistant-reply"
                    className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-300 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {entry.modeLabel || 'Penjelasan AI'}
                        </span>
                        {entry.modelUsed && (
                          <span className="text-[10px] font-normal text-slate-400 truncate">
                            · {entry.modelUsed}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyText(entry.id, entry.content)}
                        className="px-2 py-0.5 rounded-lg bg-white/5 hover:bg-white/15 text-[10.5px] font-semibold text-slate-300 inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedId === entry.id ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" />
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
                    <FormattedAiMarkdown text={entry.content} />
                  </div>
                )
              )}

              {loading && (
                <div
                  data-testid="reader-ai-loading"
                  className="rounded-2xl bg-violet-500/10 border border-violet-400/25 px-4 py-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-xs text-violet-200 font-semibold">
                    <Loader2 className="w-4 h-4 animate-spin text-violet-300 shrink-0" />
                    <span>AI sedang menganalisis kalimat Jepang...</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      abortRef.current?.abort();
                      setLoading(false);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-200 cursor-pointer shrink-0"
                  >
                    Batal
                  </button>
                </div>
              )}

              {errorMsg && !loading && (
                <div
                  data-testid="reader-ai-error"
                  className="rounded-2xl bg-rose-500/12 border border-rose-400/35 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5 text-xs text-rose-200 leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap pl-6">
                    <button
                      type="button"
                      onClick={() => {
                        syncDraftFromSettings(loadAiTtsSettings());
                        setView('setup');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                        errorIsAuth
                          ? 'bg-violet-500 hover:bg-violet-400 text-slate-950'
                          : 'bg-white/10 hover:bg-white/20 text-white'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      Ubah / Cek API Key
                    </button>
                    {lastRequestRef.current && (
                      <button
                        type="button"
                        onClick={() => {
                          const last = lastRequestRef.current;
                          if (!last) return;
                          void runAiRequest({
                            targetSentence: last.targetSentence,
                            mode: last.mode,
                            userQuestion: last.userQuestion,
                            resetHistory: last.resetHistory,
                          });
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-100 inline-flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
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
              className="px-3.5 py-3 border-t border-white/10 bg-[#0a0e17]/95 flex items-center gap-2 shrink-0"
            >
              <div className="relative flex-1 min-w-0">
                <MessageSquareText className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-testid="reader-ai-followup-input"
                  value={followUpInput}
                  onChange={(e) => setFollowUpInput(e.target.value)}
                  placeholder="Tanya lanjutan... (mis. kenapa pakai partikel のは?)"
                  disabled={loading}
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/[0.05] border border-white/15 focus:border-violet-400/60 focus:outline-none text-xs text-white placeholder:text-slate-500 disabled:opacity-50"
                />
              </div>
              <button
                type="submit"
                data-testid="reader-ai-send-btn"
                disabled={loading || !followUpInput.trim()}
                className="h-10 px-3.5 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-45 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Kirim</span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
