import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  ImagePlus,
  Layers,
  Loader2,
  Palette,
  Play,
  RotateCcw,
  Settings2,
  X,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  JLPT_LEVELS,
  SECTION_LABELS,
  SECTION_NAMES,
  SECTION_ORDER,
  loadLevelBank,
  statCards,
  type ExerciseBank,
  type ExerciseCard,
  type JlptLevel,
} from '../lib/exerciseDeck';
import {
  appendReviewLog,
  applyRating,
  cardMeta,
  getScheduler,
  loadReviewLog,
  loadReviewStates,
  previewIntervals,
  saveReviewStates,
  type Rating,
  type ReviewState,
  type Scheduler,
} from '../lib/exerciseSrs';
import {
  DEFAULT_LOOK,
  FONT_OPTIONS,
  compressBackground,
  loadLook,
  saveLook,
  type ExerciseLook,
} from '../lib/exerciseLook';
import {
  buildHistoryRows,
  buildQueryRows,
  checkRwkvHealth,
  loadRwkvSettings,
  queryRwkvScores,
  RWKV_DEFAULT_URL,
  RWKV_LOCAL_URL,
  saveRwkvSettings,
  syncRwkvHistory,
} from '../lib/rwkvQueue';
import {
  DeckMenuButton,
  DeckDetailsModal,
  CustomStudyModal,
  BrowseModal,
  DeckSettingsModal,
  PromptModal,
  type DeckMenuAction,
} from './DeckMenu';
import {
  DEFAULT_DECK_SETTINGS,
  loadDeckPrefs,
  saveDeckPrefs,
  type DeckPrefs,
  type DeckSettings,
} from '../lib/deckPrefs';

interface ExerciseSectionProps {
  userId: string;
}

const NEW_PER_SESSION = 20;
const DAY_MS = 86_400_000;

type View =
  | { kind: 'home' }
  | { kind: 'level'; level: JlptLevel }
  | { kind: 'review' };

interface Session {
  queue: ExerciseCard[];
  index: number;
  selected: number | null;
  stats: { again: number; good: number; correct: number; answered: number };
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export const ExerciseSection: React.FC<ExerciseSectionProps> = ({ userId }) => {
  const [banks, setBanks] = useState<Partial<Record<JlptLevel, ExerciseBank>>>(
    {}
  );
  const [states, setStates] = useState<Record<string, ReviewState>>({});
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ kind: 'home' });
  const [session, setSession] = useState<Session | null>(null);
  const [look, setLook] = useState<ExerciseLook>(() => loadLook());
  const [lookOpen, setLookOpen] = useState(false);
  const [rwkv, setRwkv] = useState(() => loadRwkvSettings());
  const [rwkvStatus, setRwkvStatus] = useState<
    'off' | 'checking' | 'on' | 'error'
  >('off');
  const [rwkvError, setRwkvError] = useState<string | null>(null);
  const [rwkvScores, setRwkvScores] = useState<Record<string, number>>({});
  const [prefs, setPrefs] = useState<DeckPrefs>(() => loadDeckPrefs());
  const [dialog, setDialog] = useState<null | {
    action: DeckMenuAction;
    deckKey: string;
    level: JlptLevel;
    exam?: string;
    section?: string;
    label: string;
  }>(null);
  const cardShownAtRef = useRef(Date.now());
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const [bgBusy, setBgBusy] = useState(false);
  const statesRef = useRef(states);
  statesRef.current = states;

  useEffect(() => {
    let alive = true;
    void Promise.all([
      Promise.all(
        JLPT_LEVELS.map((level) =>
          loadLevelBank(level)
            .then((bank) => [level, bank] as const)
            .catch(() => null)
        )
      ),
      getScheduler(),
    ])
      .then(([bankList, engine]) => {
        if (!alive) return;
        const next: Partial<Record<JlptLevel, ExerciseBank>> = {};
        let loaded = 0;
        for (const entry of bankList) {
          if (!entry) continue;
          next[entry[0]] = entry[1];
          loaded += 1;
        }
        if (loaded === 0) {
          setLoadError('Bank soal tidak bisa dimuat.');
        }
        setBanks(next);
        setScheduler(engine);
        setStates(loadReviewStates(userId));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!rwkv.enabled) {
      setRwkvStatus('off');
      return;
    }
    let alive = true;
    setRwkvStatus('checking');
    void checkRwkvHealth(rwkv.url).then((res) => {
      if (!alive) return;
      setRwkvStatus(res.ok ? 'on' : 'error');
      setRwkvError(res.ok ? null : res.error ?? 'model belum siap');
    });
    return () => {
      alive = false;
    };
  }, [rwkv.enabled, rwkv.url]);

  const allCards = useMemo(
    () => JLPT_LEVELS.flatMap((level) => banks[level]?.cards ?? []),
    [banks]
  );

  const cardsById = useMemo(() => {
    const map = new Map<string, ExerciseCard>();
    for (const card of allCards) map.set(card.id, card);
    return map;
  }, [allCards]);

  const log = useMemo(() => loadReviewLog(userId), [userId, session]);

  const todayStats = useMemo(() => {
    const today = dayKey(new Date());
    let answers = 0;
    let seconds = 0;
    for (const event of log) {
      if (dayKey(new Date(event.at)) !== today) continue;
      answers += 1;
      seconds += event.durationSeconds;
    }
    return { answers, minutes: Math.round(seconds / 60) };
  }, [log]);

  const retention = useMemo(() => {
    const cutoff = Date.now() - 30 * DAY_MS;
    let good = 0;
    let again = 0;
    for (const event of log) {
      if (new Date(event.at).getTime() < cutoff) continue;
      if (event.rating === 2) good += 1;
      else again += 1;
    }
    const total = good + again;
    return total > 0 ? Math.round((good / total) * 100) : null;
  }, [log]);

  const streak = useMemo(() => {
    const days = new Set(log.map((e) => dayKey(new Date(e.at))));
    let count = 0;
    const cursor = new Date();
    for (let i = 0; i < 400; i += 1) {
      if (days.has(dayKey(cursor))) {
        count += 1;
      } else if (i > 0) {
        break;
      }
      cursor.setDate(cursor.getDate() - 1);
    }
    return count;
  }, [log]);

  const heatmap = useMemo(() => {
    const counts = new Map<string, number>();
    for (const event of log) {
      const key = dayKey(new Date(event.at));
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const days: Array<{ key: string; count: number }> = [];
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    for (let i = 55; i >= 0; i -= 1) {
      const d = new Date(cursor.getTime() - i * DAY_MS);
      const key = dayKey(d);
      days.push({ key, count: counts.get(key) ?? 0 });
    }
    return days;
  }, [log]);

  const levelRows = useMemo(() => {
    const rows = JLPT_LEVELS.map((level) => {
      const cards = banks[level]?.cards ?? [];
      const stat = statCards(cards, states);
      return {
        level,
        key: `level:${level}`,
        label: prefs.names[`level:${level}`] ?? `JLPT ${level}`,
        ...stat,
        total: cards.length,
      };
    }).filter((row) => !prefs.hidden.includes(row.key));
    const order = prefs.order.levels;
    if (order && order.length > 0) {
      rows.sort((a, b) => {
        const ia = order.indexOf(a.level);
        const ib = order.indexOf(b.level);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });
    }
    return rows;
  }, [banks, states, prefs]);

  const examRows = useMemo(() => {
    if (view.kind !== 'level') return [];
    const cards = banks[view.level]?.cards ?? [];
    const byExam = new Map<string, ExerciseCard[]>();
    for (const card of cards) {
      const list = byExam.get(card.exam) ?? [];
      list.push(card);
      byExam.set(card.exam, list);
    }
    return [...byExam.entries()]
      .map(([exam, list]) => {
        const stat = statCards(list, states);
        const sections = SECTION_ORDER.filter((section) =>
          list.some((card) => card.bucket === section)
        ).map((section) => {
          const sectionCards = list.filter((card) => card.bucket === section);
          const sectionStat = statCards(sectionCards, states);
          return { section, ...sectionStat, total: sectionCards.length };
        });
        return {
          exam,
          key: `exam:${exam}`,
          label:
            prefs.names[`exam:${exam}`] ??
            (list[0]?.label ?? exam),
          year: list[0]?.year ?? '',
          kind: list[0]?.kind ?? 'ujian',
          sections,
          ...stat,
          total: list.length,
        };
      })
      .filter((row) => !prefs.hidden.includes(row.key))
      .sort((a, b) => {
        const order = prefs.order[`level:${view.level}`];
        if (order && order.length > 0) {
          const ia = order.indexOf(a.exam);
          const ib = order.indexOf(b.exam);
          if (ia !== -1 || ib !== -1) {
            return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
          }
        }
        if (a.year !== b.year) return b.year.localeCompare(a.year);
        return b.label.localeCompare(a.label);
      });
  }, [banks, states, view, prefs]);

  const startSession = useCallback(
    (
      level: JlptLevel,
      exam?: string,
      opts?: {
        mode?: 'extra' | 'ahead' | 'cram';
        count?: number;
        section?: string;
        retention?: number;
        newPerDay?: number;
        maxReviews?: number;
      }
    ) => {
      const key = exam ? `exam:${exam}` : `level:${level}`;
      const settings: DeckSettings =
        prefs.settings[key] ??
        prefs.settings[`level:${level}`] ??
        DEFAULT_DECK_SETTINGS;
      const cards = (banks[level]?.cards ?? []).filter(
        (card) =>
          (!exam || card.exam === exam) &&
          (!opts?.section || card.bucket === opts.section)
      );
      if (cards.length === 0) return;
      const now = Date.now();
      const due = cards.filter((card) => {
        const state = statesRef.current[card.id];
        return state && new Date(state.due).getTime() <= now;
      });
      const fresh = cards.filter((card) => !statesRef.current[card.id]);
      const learned = cards.filter((card) => statesRef.current[card.id]);
      const newLimit = opts?.newPerDay ?? settings.newPerDay;
      const maxReviews = opts?.maxReviews ?? settings.maxReviewsPerDay;
      const mode = opts?.mode ?? 'extra';
      const count = opts?.count ?? 20;
      let pick: ExerciseCard[] = [];
      if (mode === 'cram') {
        pick = shuffle(cards).slice(0, Math.min(count, 100));
      } else if (mode === 'ahead') {
        pick = shuffle(learned).slice(0, count);
      } else {
        pick = [
          ...shuffle(due),
          ...shuffle(fresh).slice(0, newLimit),
        ].slice(0, maxReviews);
      }
      if (pick.length === 0) {
        toast.success('Tidak ada kartu jatuh tempo di deck ini.');
        return;
      }
      setSession({
        queue: pick,
        index: 0,
        selected: null,
        stats: { again: 0, good: 0, correct: 0, answered: 0 },
      });
      setView({ kind: 'review' });
      setRwkvScores({});
      cardShownAtRef.current = Date.now();
      const retention = opts?.retention ?? settings.desiredRetention;
      if (retention && Math.abs(retention - 0.9) > 0.001) {
        void getScheduler(retention).then(setScheduler);
      }
      void applyRwkvOrder(pick);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [banks, prefs]
  );

  const applyRwkvOrder = useCallback(
    async (cards: ExerciseCard[]) => {
      if (!rwkv.enabled || cards.length === 0) return;
      const events = loadReviewLog(userId);
      const first =
        events.length > 0
          ? Math.min(...events.map((e) => new Date(e.at).getTime()))
          : null;
      try {
        await syncRwkvHistory(rwkv.url, userId || 'guest', buildHistoryRows(events, cardsById));
        const query = buildQueryRows(
          cards.map((card) => {
            const meta = cardMeta(statesRef.current[card.id]);
            return {
              card,
              state: meta.state,
              lastReviewAt: meta.lastReviewAt
                ? meta.lastReviewAt.getTime()
                : null,
            };
          }),
          first
        );
        const scores = await queryRwkvScores(rwkv.url, userId || 'guest', query);
        const map: Record<string, number> = {};
        cards.forEach((card, i) => {
          if (typeof scores[i] === 'number') map[card.id] = scores[i];
        });
        setRwkvScores(map);
        setRwkvStatus('on');
        setRwkvError(null);
        setSession((prev) =>
          prev
            ? {
                ...prev,
                queue: [...prev.queue].sort(
                  (a, b) => (map[a.id] ?? 1) - (map[b.id] ?? 1)
                ),
              }
            : prev
        );
      } catch (err: unknown) {
        setRwkvStatus('error');
        setRwkvError(err instanceof Error ? err.message : 'gagal memanggil RWKV');
      }
    },
    [cardsById, rwkv.enabled, rwkv.url, userId]
  );

  const currentCard = session?.queue[session.index] ?? null;
  const revealed = session?.selected !== null && session?.selected !== undefined;

  const handleAnswer = (option: number) => {
    if (!session || !currentCard || session.selected !== null) return;
    setSession({
      ...session,
      selected: option,
      stats: {
        ...session.stats,
        answered: session.stats.answered + 1,
        correct: session.stats.correct + (option + 1 === currentCard.k ? 1 : 0),
      },
    });
  };

  const handleRate = (rating: Rating) => {
    if (!session || !currentCard || !scheduler) return;
    const prev = statesRef.current[currentCard.id];
    const meta = cardMeta(prev);
    const now = new Date();
    const last = meta.lastReviewAt?.getTime() ?? null;
    appendReviewLog(userId || 'guest', {
      cardId: currentCard.id,
      deck: `${currentCard.level}/${currentCard.exam}`,
      rating,
      at: now.toISOString(),
      state: meta.state,
      elapsedDays: last ? (now.getTime() - last) / DAY_MS : 0,
      elapsedSeconds: last ? (now.getTime() - last) / 1000 : 0,
      durationSeconds: Math.max(1, (Date.now() - cardShownAtRef.current) / 1000),
    });
    const next = applyRating(
      scheduler,
      prev,
      currentCard.id,
      `${currentCard.level}/${currentCard.exam}`,
      rating
    );
    const nextStates = { ...statesRef.current, [currentCard.id]: next };
    statesRef.current = nextStates;
    setStates(nextStates);
    saveReviewStates(userId, nextStates);
    setSession({
      ...session,
      selected: null,
      index: session.index + 1,
      stats: {
        ...session.stats,
        again: session.stats.again + (rating === 1 ? 1 : 0),
        good: session.stats.good + (rating === 2 ? 1 : 0),
      },
    });
    cardShownAtRef.current = Date.now();
  };

  useEffect(() => {
    if (!currentCard) return;
    const onKey = (e: KeyboardEvent) => {
      if (!revealed) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          handleAnswer(Number(e.key) - 1);
        }
        return;
      }
      if (e.key === '1') {
        e.preventDefault();
        handleRate(1);
      } else if (e.key === '2' || e.key === 'Enter') {
        e.preventDefault();
        handleRate(2);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const updateLook = (patch: Partial<ExerciseLook>) => {
    const next = { ...look, ...patch };
    setLook(next);
    const saved = saveLook(next);
    if (!saved) {
      toast.error(
        'Foto terlalu besar untuk disimpan. Coba gambar yang lebih kecil.'
      );
    }
  };

  const handleBgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Pilih file gambar (JPG/PNG/WebP).');
      return;
    }
    setBgBusy(true);
    try {
      const dataUrl = await compressBackground(file);
      updateLook({
        bgUrl: dataUrl,
        bgOpacity: Math.max(look.bgOpacity, 0.55),
      });
      toast.success('Background foto dipasang.');
    } catch {
      toast.error('Gagal memproses gambar.');
    } finally {
      setBgBusy(false);
    }
  };

  const fontStack =
    FONT_OPTIONS.find((f) => f.id === look.fontFamily)?.stack ?? 'inherit';

  const updatePrefs = (next: DeckPrefs) => {
    setPrefs(next);
    saveDeckPrefs(next);
  };

  const deckCardsFor = (
    level: JlptLevel,
    exam?: string,
    section?: string
  ) =>
    (banks[level]?.cards ?? []).filter(
      (card) =>
        (!exam || card.exam === exam) &&
        (!section || card.bucket === section)
    );

  const retentionForCards = (cards: ExerciseCard[]): number | null => {
    const ids = new Set(cards.map((card) => card.id));
    const cutoff = Date.now() - 30 * DAY_MS;
    let good = 0;
    let again = 0;
    for (const event of log) {
      if (!ids.has(event.cardId)) continue;
      if (new Date(event.at).getTime() < cutoff) continue;
      if (event.rating === 2) good += 1;
      else again += 1;
    }
    const total = good + again;
    return total > 0 ? Math.round((good / total) * 100) : null;
  };

  const exportDeck = (
    level: JlptLevel,
    exam: string | undefined,
    label: string,
    section?: string
  ) => {
    const cards = deckCardsFor(level, exam, section);
    const lines = cards.map((card) => {
      const front = `${card.q}\n\n${card.o
        .map((option, i) => `${i + 1}. ${option}`)
        .join('\n')}`;
      const back = card.o[card.k - 1] ?? '';
      const esc = (value: string) => `"${value.replace(/"/g, '""')}"`;
      return [esc(front), esc(back)].join('\t');
    });
    const blob = new Blob([lines.join('\n')], {
      type: 'text/tab-separated-values;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${label.replace(/[^\w\-]+/g, '_')}.tsv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Deck diekspor (format TSV, bisa diimpor Anki).');
  };

  const handleMenu = (
    action: DeckMenuAction,
    level: JlptLevel,
    exam: string | undefined,
    label: string,
    section?: string
  ) => {
    const key = `${exam ? `exam:${exam}` : `level:${level}`}${
      section ? `::${section}` : ''
    }`;
    if (action === 'moveUp') {
      if (exam) {
        const scope = `level:${level}`;
        const current = prefs.order[scope] ?? examRows.map((row) => row.exam);
        const index = current.indexOf(exam);
        if (index > 0) {
          const next = [...current];
          [next[index - 1], next[index]] = [next[index], next[index - 1]];
          updatePrefs({ ...prefs, order: { ...prefs.order, [scope]: next } });
        }
      } else {
        const current =
          prefs.order.levels ?? levelRows.map((row) => row.level);
        const index = current.indexOf(level);
        if (index > 0) {
          const next = [...current];
          [next[index - 1], next[index]] = [next[index], next[index - 1]];
          updatePrefs({ ...prefs, order: { ...prefs.order, levels: next } });
        }
      }
      return;
    }
    if (action === 'export') {
      exportDeck(level, exam, label, section);
      return;
    }
    if (action === 'delete') {
      if (!window.confirm(`Sembunyikan deck "${label}"?`)) return;
      updatePrefs({ ...prefs, hidden: [...prefs.hidden, key] });
      return;
    }
    if (action === 'moveTo') {
      toast(
        'Deck ini berasal dari bank PDF per level/tahun, jadi tidak bisa dipindah ke deck lain.'
      );
      return;
    }
    if (action === 'newSubdeck') {
      toast(
        'Subdeck kustom belum didukung â€” pakai "Custom study" untuk memfilter per bagian (æ–‡è„ˆ/æ–‡æ³•/èª­è§£).'
      );
      return;
    }
    setDialog({ action, deckKey: key, level, exam, section, label });
  };

  const dialogCards = dialog
    ? deckCardsFor(dialog.level, dialog.exam, dialog.section)
    : [];
  const dialogStats = statCards(dialogCards, states);

  if (loading) {
    return (
      <div className="card-pro p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Memuat bank soal (N5â€“N1)â€¦
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="card-pro p-8 text-center space-y-2">
        <p className="text-sm font-bold text-slate-800">Bank soal belum siap.</p>
        <p className="text-xs text-slate-500">{loadError}</p>
      </div>
    );
  }

  return (
    <div className="relative isolate space-y-4">
      {look.bgUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-cover bg-center rounded-2xl"
          style={{
            backgroundImage: `url(${look.bgUrl})`,
            opacity: look.bgOpacity,
            filter: look.blur > 0 ? `blur(${look.blur}px)` : undefined,
          }}
        />
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 app-canvas-title">
            Latihan
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 app-canvas-subtitle">
            Bank soal JLPT N5â€“N1 per tahun Â· penjadwalan FSRS-7 Â· dua tombol
            Again / Good
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLookOpen((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 hover:border-rose-300 cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-rose-600" />
            Tampilan
          </button>
        </div>
      </div>

      {lookOpen && (
        <div className="card-pro p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Settings2 className="w-4 h-4 text-rose-600" />
              Atur tampilan latihan
            </div>
            <button
              type="button"
              onClick={() => setLookOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1 sm:col-span-2">
              <span className="text-[11px] font-bold text-slate-600">
                Background (upload foto sendiri atau pakai link)
              </span>
              <div className="flex flex-wrap gap-1.5">
                <input
                  value={look.bgUrl.startsWith('data:') ? '' : look.bgUrl}
                  onChange={(e) => updateLook({ bgUrl: e.target.value })}
                  placeholder={look.bgUrl.startsWith('data:') ? 'Foto dari perangkat aktif' : 'https://...'}
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  disabled={bgBusy}
                  onClick={() => bgFileRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-700 inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                >
                  <ImagePlus className="w-3 h-3" />
                  {bgBusy ? 'Memproses...' : 'Upload foto'}
                </button>
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleBgFile(e)}
                />
                <button
                  type="button"
                  onClick={() => updateLook({ bgUrl: '' })}
                  className="px-2 py-1.5 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-600 cursor-pointer"
                >
                  Hapus
                </button>
              </div>
              {look.bgUrl && (
                <div className="flex items-center gap-2 pt-1">
                  <img
                    src={look.bgUrl}
                    alt="Background"
                    className="h-12 w-20 object-cover rounded-lg border border-slate-200"
                  />
                  <span className="text-[10px] text-slate-500">
                    {look.bgUrl.startsWith('data:')
                      ? 'Foto dari perangkat'
                      : 'Dari link'}
                  </span>
                </div>
              )}
            </div>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600">
                Font
              </span>
              <select
                value={look.fontFamily}
                onChange={(e) => updateLook({ fontFamily: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-semibold focus:outline-none focus:border-rose-500"
              >
                {FONT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600">
                Ukuran font: {look.fontSize}px
              </span>
              <input
                type="range"
                min={13}
                max={24}
                value={look.fontSize}
                onChange={(e) =>
                  updateLook({ fontSize: Number(e.target.value) })
                }
                className="w-full accent-rose-600"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600">
                Opasitas background: {Math.round(look.bgOpacity * 100)}%
              </span>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(look.bgOpacity * 100)}
                onChange={(e) =>
                  updateLook({ bgOpacity: Number(e.target.value) / 100 })
                }
                className="w-full accent-rose-600"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600">
                Blur background: {look.blur}px
              </span>
              <input
                type="range"
                min={0}
                max={12}
                value={look.blur}
                onChange={(e) => updateLook({ blur: Number(e.target.value) })}
                className="w-full accent-rose-600"
              />
            </label>

            <label className="space-y-1 block">
              <span className="text-[11px] font-bold text-slate-600">
                Warna aksen
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={look.accent}
                  onChange={(e) => updateLook({ accent: e.target.value })}
                  className="w-10 h-8 rounded-lg border border-slate-200 bg-white cursor-pointer"
                />
                <span className="text-[11px] font-mono text-slate-500">
                  {look.accent}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setLook({ ...DEFAULT_LOOK });
                    saveLook({ ...DEFAULT_LOOK });
                  }}
                  className="ml-auto px-2 py-1 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-600 cursor-pointer"
                >
                  Default
                </button>
              </div>
            </label>
          </div>
        </div>
      )}

      {view.kind === 'home' && (
        <HomeView
          levelRows={levelRows}
          today={todayStats}
          retention={retention}
          streak={streak}
          heatmap={heatmap}
          hiddenCount={prefs.hidden.length}
          onRestoreHidden={() => updatePrefs({ ...prefs, hidden: [] })}
          onMenu={(action, level, label) =>
            handleMenu(action, level, undefined, label)
          }
          onOpenLevel={(level) => setView({ kind: 'level', level })}
          rwkv={rwkv}
          rwkvStatus={rwkvStatus}
          rwkvError={rwkvError}
          onToggleRwkv={(enabled) => {
            const next = { ...rwkv, enabled };
            setRwkv(next);
            saveRwkvSettings(next.enabled, next.url);
          }}
          onSetRwkvUrl={(url) => {
            const next = { ...rwkv, url };
            setRwkv(next);
            saveRwkvSettings(next.enabled, next.url);
          }}
        />
      )}

      {view.kind === 'level' && (
        <LevelView
          level={view.level}
          rows={examRows}
          onBack={() => setView({ kind: 'home' })}
          onStart={(exam, section) =>
            startSession(view.level, exam, section ? { section } : undefined)
          }
          onMenu={(action, exam, label, section) =>
            handleMenu(action, view.level, exam, label, section)
          }
        />
      )}

      {view.kind === 'review' && session && currentCard && scheduler && (
        <ReviewView
          session={session}
          card={currentCard}
          scheduler={scheduler}
          states={states}
          rwkvScore={rwkvScores[currentCard.id]}
          accent={look.accent}
          fontStack={fontStack}
          fontSize={look.fontSize}
          onAnswer={handleAnswer}
          onRate={handleRate}
          onExit={() => {
            setView({ kind: 'home' });
            setSession(null);
          }}
        />
      )}

      {view.kind === 'review' && session && session.index >= session.queue.length && (
        <div className="card-pro p-8 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900">
            Sesi selesai!
          </h2>
          <p className="text-xs text-slate-500">
            {session.stats.answered} soal Â· Again {session.stats.again} Â· Good{' '}
            {session.stats.good}
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setSession(null);
                setView({ kind: 'home' });
              }}
              className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Kembali ke Deck
            </button>
          </div>
        </div>
      )}

      {dialog?.action === 'details' && (
        <DeckDetailsModal
          label={dialog.label}
          total={dialogCards.length}
          fresh={dialogStats.fresh}
          due={dialogStats.due}
          learned={dialogStats.learned}
          retention={retentionForCards(dialogCards)}
          description={prefs.descriptions[dialog.deckKey] ?? ''}
          onClose={() => setDialog(null)}
          onSaveDescription={(text) =>
            updatePrefs({
              ...prefs,
              descriptions: { ...prefs.descriptions, [dialog.deckKey]: text },
            })
          }
        />
      )}

      {dialog?.action === 'custom' && (
        <CustomStudyModal
          onClose={() => setDialog(null)}
          sections={[...new Set(dialogCards.map((card) => card.bucket))]}
          onStart={(mode, count, section) => {
            const target = dialog;
            setDialog(null);
            startSession(target.level, target.exam, {
              mode,
              count,
              section: section || undefined,
            });
          }}
        />
      )}

      {dialog?.action === 'browse' && (
        <BrowseModal
          onClose={() => setDialog(null)}
          label={dialog.label}
          cards={dialogCards}
          states={states}
        />
      )}

      {dialog?.action === 'settings' && (
        <DeckSettingsModal
          label={dialog.label}
          settings={
            prefs.settings[dialog.deckKey] ?? DEFAULT_DECK_SETTINGS
          }
          onClose={() => setDialog(null)}
          onSave={(settings) =>
            updatePrefs({
              ...prefs,
              settings: { ...prefs.settings, [dialog.deckKey]: settings },
            })
          }
        />
      )}

      {dialog?.action === 'rename' && (
        <PromptModal
          title="Rename deck"
          label="Nama deck"
          initial={prefs.names[dialog.deckKey] ?? dialog.label}
          onClose={() => setDialog(null)}
          onSubmit={(value) => {
            if (!value) return;
            updatePrefs({
              ...prefs,
              names: { ...prefs.names, [dialog.deckKey]: value },
            });
          }}
        />
      )}
    </div>
  );
};

const HomeView: React.FC<{
  levelRows: Array<{
    level: JlptLevel;
    key: string;
    label: string;
    total: number;
    fresh: number;
    due: number;
    learned: number;
  }>;
  today: { answers: number; minutes: number };
  retention: number | null;
  streak: number;
  heatmap: Array<{ key: string; count: number }>;
  hiddenCount: number;
  onRestoreHidden: () => void;
  onMenu: (action: DeckMenuAction, level: JlptLevel, label: string) => void;
  onOpenLevel: (level: JlptLevel) => void;
  rwkv: { enabled: boolean; url: string };
  rwkvStatus: 'off' | 'checking' | 'on' | 'error';
  rwkvError: string | null;
  onToggleRwkv: (enabled: boolean) => void;
  onSetRwkvUrl: (url: string) => void;
}> = ({
  levelRows,
  today,
  retention,
  streak,
  heatmap,
  onOpenLevel,
  hiddenCount,
  onRestoreHidden,
  onMenu,
  rwkv,
  rwkvStatus,
  rwkvError,
  onToggleRwkv,
  onSetRwkvUrl,
}) => {
  const max = Math.max(1, ...heatmap.map((d) => d.count));
  const [showAdvanced, setShowAdvanced] = useState(false);
  return (
    <div className="space-y-4">
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="card-pro p-4 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Hari ini
          </div>
          <div className="text-3xl font-extrabold font-mono text-slate-900">
            {today.answers}
          </div>
          <div className="text-[11px] text-slate-500">
            jawaban Â· {today.minutes} menit
          </div>
        </div>
        <div className="card-pro p-4 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Retensi 30 hari
          </div>
          <div className="text-3xl font-extrabold font-mono text-slate-900">
            {retention === null ? 'â€”' : `${retention}%`}
          </div>
          <div className="text-[11px] text-slate-500">Good / (Again+Good)</div>
        </div>
        <div className="card-pro p-4 space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1">
            <Flame className="w-3 h-3 text-orange-500" />
            Streak
          </div>
          <div className="text-3xl font-extrabold font-mono text-slate-900">
            {streak}
          </div>
          <div className="text-[11px] text-slate-500">hari berturut-turut</div>
        </div>
      </div>

      <div className="card-pro p-4 space-y-2">
        <div className="text-[11px] font-bold text-slate-600">
          8 minggu terakhir
        </div>
        <div className="grid grid-flow-col grid-rows-7 gap-1 w-fit">
          {heatmap.map((day) => {
            const intensity = day.count === 0 ? 0 : 0.2 + (day.count / max) * 0.8;
            return (
              <div
                key={day.key}
                title={`${day.key}: ${day.count} jawaban`}
                className="w-3 h-3 rounded-[3px] border border-black/5"
                style={{
                  backgroundColor:
                    day.count === 0
                      ? 'rgba(148,163,184,0.18)'
                      : `rgba(236,72,153,${intensity})`,
                }}
              />
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-extrabold text-slate-900">
            Deck Â· {levelRows.reduce((n, r) => n + r.total, 0)} kartu
          </h3>
          <span className="text-[11px] text-slate-500">N5 â†’ N1</span>
          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={onRestoreHidden}
              className="text-[10px] font-bold text-rose-600 underline underline-offset-2 cursor-pointer"
            >
              Pulihkan {hiddenCount} deck
            </button>
          )}
        </div>
        {levelRows.map((row) => {
          const pct = row.total > 0 ? (row.learned / row.total) * 100 : 0;
          const ready = row.due + Math.min(row.fresh, NEW_PER_SESSION);
          return (
            <div
              key={row.level}
              className="w-full card-pro p-3 flex items-center gap-2 hover:border-rose-300 transition"
            >
              <button
                type="button"
                onClick={() => onOpenLevel(row.level)}
                className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-extrabold flex items-center justify-center shrink-0">
                  {row.level}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {row.label}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {row.learned}/{row.total}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden mt-1.5">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-pink-500"
                      style={{ width: `${Math.max(2, pct)}%` }}
                    />
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 text-[10px] font-bold">
                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                      {row.fresh} baru
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                      {row.due} due
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {row.learned} dipelajari
                    </span>
                  </div>
                </div>
              </button>
              <span className="sr-only">{ready} siap</span>
              <DeckMenuButton
                onAction={(action) => onMenu(action, row.level, row.label)}
              />
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => setShowAdvanced((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-600 hover:border-rose-200 cursor-pointer"
      >
        Pengaturan lanjutan · Antrean RWKV
        {showAdvanced ? (
          <ChevronUp className="w-3.5 h-3.5" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5" />
        )}
      </button>

      {showAdvanced && (
        <div className="card-pro p-4 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800">
                Antrean RWKV (opsional)
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                Urutkan kartu dari prediksi peluang-ingat model RWKV. Default
                server rumah, bisa ganti ke lokal PC.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={rwkv.enabled}
              onClick={() => onToggleRwkv(!rwkv.enabled)}
              className={`relative w-11 h-6 rounded-full transition shrink-0 cursor-pointer ${
                rwkv.enabled ? 'bg-emerald-600' : 'bg-slate-300'
              }`}
            >
              <span
                className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${
                  rwkv.enabled ? 'left-[22px]' : 'left-0.5'
                }`}
              />
            </button>
          </div>
          {rwkv.enabled && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    rwkvStatus === 'on'
                      ? 'bg-emerald-100 text-emerald-800'
                      : rwkvStatus === 'checking'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {rwkvStatus === 'on'
                    ? 'RWKV siap'
                    : rwkvStatus === 'checking'
                      ? 'Cek service...'
                      : 'RWKV tidak aktif'}
                </span>
                <span className="text-[10px] text-slate-500 font-mono truncate">
                  {rwkv.url}
                </span>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onSetRwkvUrl(RWKV_DEFAULT_URL)}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:border-rose-300 cursor-pointer"
                >
                  Server rumah
                </button>
                <button
                  type="button"
                  onClick={() => onSetRwkvUrl(RWKV_LOCAL_URL)}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:border-rose-300 cursor-pointer"
                >
                  Lokal PC
                </button>
              </div>
              {rwkvStatus === 'error' && rwkvError && (
                <p className="text-[10px] text-rose-700 break-words">
                  {rwkvError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const LevelView: React.FC<{
  level: JlptLevel;
  rows: Array<{
    exam: string;
    key: string;
    label: string;
    year: string;
    kind: string;
    total: number;
    fresh: number;
    due: number;
    learned: number;
    sections: Array<{
      section: string;
      total: number;
      fresh: number;
      due: number;
      learned: number;
    }>;
  }>;
  onBack: () => void;
  onStart: (exam?: string, section?: string) => void;
  onMenu: (
    action: DeckMenuAction,
    exam: string,
    label: string,
    section?: string
  ) => void;
}> = ({ level, rows, onBack, onStart, onMenu }) => {
  const [openYear, setOpenYear] = useState<string | null>(
    rows[0]?.year ?? null
  );
  const [openPaper, setOpenPaper] = useState<string | null>(null);
  const years = [...new Set(rows.map((r) => r.year))];
  const totalDue = rows.reduce((n, r) => n + r.due, 0);
  const totalFresh = rows.reduce((n, r) => n + r.fresh, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:border-rose-300 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <div className="text-lg font-extrabold text-slate-900">
            JLPT {level}
          </div>
          <div className="text-[11px] text-slate-500">
            {rows.length} paper Â· {rows.reduce((n, r) => n + r.total, 0)} soal Â·
            per tahun & per bagian
          </div>
        </div>
        <button
          type="button"
          onClick={() => onStart()}
          className="ml-auto btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5" />
          Latih {level} ({totalDue + Math.min(totalFresh, NEW_PER_SESSION)})
        </button>
      </div>

      {years.map((year) => {
        const items = rows.filter((r) => r.year === year);
        const open = openYear === year;
        const due = items.reduce((n, r) => n + r.due, 0);
        const fresh = items.reduce((n, r) => n + r.fresh, 0);
        return (
          <div key={year} className="card-pro overflow-hidden">
            <button
              type="button"
              onClick={() => setOpenYear(open ? null : year)}
              className="w-full px-3.5 py-3 flex items-center gap-2 cursor-pointer hover:bg-slate-50"
            >
              <Layers className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="text-sm font-bold text-slate-900">
                {year || 'Lainnya'}
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700">
                {fresh} baru
              </span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                {due} due
              </span>
              <span className="ml-auto text-slate-400">
                {open ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </span>
            </button>
            {open && (
              <div className="border-t border-slate-100 divide-y divide-slate-100">
                {items.map((row) => {
                  const pct =
                    row.total > 0 ? (row.learned / row.total) * 100 : 0;
                  const paperOpen = openPaper === row.exam;
                  return (
                    <div key={row.exam} className="px-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenPaper(paperOpen ? null : row.exam)
                          }
                          className="flex-1 min-w-0 text-left py-2.5 px-1.5 cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <ChevronDown
                              className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                                paperOpen ? '' : '-rotate-90'
                              }`}
                            />
                            <span className="text-xs font-bold text-slate-800 truncate">
                              {row.label}
                            </span>
                            {row.kind !== 'ujian' && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">
                                {row.kind}
                              </span>
                            )}
                            <span className="text-[10px] font-mono text-slate-400">
                              {row.learned}/{row.total}
                            </span>
                          </div>
                          <div className="h-1 rounded-full bg-slate-100 mt-1.5 ml-5 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-rose-500"
                              style={{ width: `${Math.max(2, pct)}%` }}
                            />
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStart(row.exam)}
                          title="Latih semua bagian paper ini"
                          className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                        <DeckMenuButton
                          onAction={(action) =>
                            onMenu(action, row.exam, row.label)
                          }
                        />
                      </div>

                      {paperOpen && (
                        <div className="pb-2 pl-5 space-y-1">
                          {row.sections.map((sec) => {
                            const secPct =
                              sec.total > 0
                                ? (sec.learned / sec.total) * 100
                                : 0;
                            return (
                              <div
                                key={sec.section}
                                className="flex items-center gap-1 rounded-xl bg-slate-50/70 border border-slate-100 pr-1"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    onStart(row.exam, sec.section)
                                  }
                                  className="flex-1 min-w-0 text-left px-2.5 py-1.5 cursor-pointer"
                                >
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-bold text-slate-700">
                                      {SECTION_NAMES[sec.section] ??
                                        sec.section}
                                    </span>
                                    <span className="text-[9px] text-slate-400">
                                      {SECTION_LABELS[sec.section] ?? ''}
                                    </span>
                                    <span className="text-[10px] font-mono text-slate-400">
                                      {sec.learned}/{sec.total}
                                    </span>
                                    {sec.due > 0 && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-rose-50 text-rose-700">
                                        {sec.due} due
                                      </span>
                                    )}
                                  </div>
                                  <div className="h-1 rounded-full bg-slate-200/70 mt-1 overflow-hidden">
                                    <div
                                      className="h-full rounded-full bg-emerald-500"
                                      style={{
                                        width: `${Math.max(2, secPct)}%`,
                                      }}
                                    />
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onStart(row.exam, sec.section)
                                  }
                                  className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                  title={`Latih ${SECTION_NAMES[sec.section] ?? sec.section}`}
                                >
                                  <Play className="w-3 h-3" />
                                </button>
                                <DeckMenuButton
                                  onAction={(action) =>
                                    onMenu(
                                      action,
                                      row.exam,
                                      `${row.label} Â· ${
                                        SECTION_NAMES[sec.section] ??
                                        sec.section
                                      }`,
                                      sec.section
                                    )
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

const ReviewView: React.FC<{
  session: Session;
  card: ExerciseCard;
  scheduler: Scheduler;
  states: Record<string, ReviewState>;
  rwkvScore?: number;
  accent: string;
  fontStack: string;
  fontSize: number;
  onAnswer: (option: number) => void;
  onRate: (rating: Rating) => void;
  onExit: () => void;
}> = ({
  session,
  card,
  scheduler,
  states,
  rwkvScore,
  accent,
  fontStack,
  fontSize,
  onAnswer,
  onRate,
  onExit,
}) => {
  const revealed = session.selected !== null;
  const intervals = previewIntervals(scheduler, states[card.id]);
  const isCorrect = revealed && (session.selected ?? -1) + 1 === card.k;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="px-2 py-1 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-700">
          {session.index + 1}/{session.queue.length}
        </span>
        <span className="px-2 py-1 rounded-lg bg-rose-50 text-[11px] font-bold text-rose-700">
          {card.level} Â· {card.label}
        </span>
        <span className="px-2 py-1 rounded-lg bg-slate-50 text-[11px] font-bold text-slate-600">
          {SECTION_NAMES[card.bucket] ?? card.bucket} Â· No {card.no}
        </span>
        {typeof rwkvScore === 'number' && (
          <span className="px-2 py-1 rounded-lg bg-violet-50 text-[11px] font-bold text-violet-700 font-mono">
            R {Math.round(rwkvScore * 100)}%
          </span>
        )}
        <button
          type="button"
          onClick={onExit}
          className="ml-auto px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-600 hover:border-rose-300 cursor-pointer"
        >
          Akhiri
        </button>
      </div>

      <div className="card-pro p-5 sm:p-6 space-y-4">
        <div
          className="whitespace-pre-wrap text-slate-900 font-semibold leading-relaxed"
          style={{ fontFamily: fontStack, fontSize: `${fontSize}px` }}
        >
          {card.q}
        </div>

        <div className="grid sm:grid-cols-2 gap-2">
          {card.o.map((option, i) => {
            const picked = session.selected === i;
            const right = i + 1 === card.k;
            const cls = !revealed
              ? 'bg-white border-slate-200 hover:border-rose-400 hover:bg-rose-50/40'
              : right
                ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                : picked
                  ? 'bg-rose-50 border-rose-400 text-rose-900'
                  : 'bg-white border-slate-200 opacity-60';
            return (
              <button
                key={`${card.id}-${i}`}
                type="button"
                onClick={() => onAnswer(i)}
                disabled={revealed}
                className={`text-left px-3.5 py-3 rounded-xl border-2 text-sm font-medium transition cursor-pointer disabled:cursor-default ${cls}`}
                style={{ fontFamily: fontStack }}
              >
                <span className="inline-flex items-center gap-2">
                  <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <span>{option}</span>
                  {revealed && right && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  {revealed && picked && !right && (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {revealed && (
          <div className="space-y-3">
            <div
              className={`rounded-xl border p-3 text-xs font-bold ${
                isCorrect
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {isCorrect ? 'Benar!' : 'Belum tepat.'} Jawaban: {card.k}.{' '}
              {card.o[card.k - 1]}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onRate(1)}
                className="py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-extrabold flex flex-col items-center cursor-pointer"
              >
                Again
                <span className="text-[10px] font-semibold opacity-80">
                  {intervals[1]}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onRate(2)}
                className="py-3 rounded-xl text-white text-sm font-extrabold flex flex-col items-center cursor-pointer"
                style={{ backgroundColor: accent }}
              >
                Good
                <span className="text-[10px] font-semibold opacity-80">
                  {intervals[2]}
                </span>
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Pintasan: 1â€“4 pilih jawaban Â· 1 = Again, 2/Enter = Good
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

