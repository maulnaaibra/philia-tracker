import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flame,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  appendReviewLog,
  applyRating,
  cardMeta,
  getScheduler,
  loadExerciseBank,
  loadReviewLog,
  loadReviewStates,
  previewIntervals,
  saveReviewStates,
  type ExerciseBank,
  type ExerciseCard,
  type ExerciseDeck,
  type Rating,
  type ReviewState,
  type Scheduler,
} from '../lib/exerciseSrs';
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

interface ExerciseSectionProps {
  userId: string;
}

const DECKS: Array<{ id: ExerciseDeck; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'mojigoi', label: 'Mojigoi' },
  { id: 'bunpou', label: 'Bunpou' },
  { id: 'dokkai', label: 'Dokkai' },
];

const RATINGS: Array<{
  rating: Rating;
  label: string;
  hint: string;
  className: string;
}> = [
  {
    rating: 1,
    label: 'Lagi',
    hint: 'lupa',
    className: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  {
    rating: 2,
    label: 'Sulit',
    hint: 'susah',
    className: 'bg-amber-500 hover:bg-amber-600 text-white',
  },
  {
    rating: 3,
    label: 'Bagus',
    hint: 'ok',
    className: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  {
    rating: 4,
    label: 'Mudah',
    hint: 'gampang',
    className: 'bg-sky-600 hover:bg-sky-700 text-white',
  },
];

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

const NEW_PER_SESSION = 20;
const MAX_SESSION = 60;

export const ExerciseSection: React.FC<ExerciseSectionProps> = ({ userId }) => {
  const [bank, setBank] = useState<ExerciseBank | null>(null);
  const [scheduler, setScheduler] = useState<Scheduler | null>(null);
  const [states, setStates] = useState<Record<string, ReviewState>>({});
  const [deck, setDeck] = useState<ExerciseDeck>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<ExerciseCard[] | null>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [showNote, setShowNote] = useState(false);
  const [showPassage, setShowPassage] = useState(true);
  const [session, setSession] = useState({
    again: 0,
    hard: 0,
    good: 0,
    easy: 0,
    correct: 0,
    answered: 0,
  });
  const [rwkv, setRwkv] = useState(() => loadRwkvSettings());
  const [rwkvStatus, setRwkvStatus] = useState<
    'off' | 'checking' | 'on' | 'error'
  >('off');
  const [rwkvError, setRwkvError] = useState<string | null>(null);
  const [rwkvScores, setRwkvScores] = useState<Record<string, number>>({});
  const cardShownAtRef = useRef<number>(Date.now());
  const statesRef = useRef(states);
  statesRef.current = states;

  useEffect(() => {
    let alive = true;
    void Promise.all([loadExerciseBank(), getScheduler()])
      .then(([data, engine]) => {
        if (!alive) return;
        setBank(data);
        setScheduler(engine);
        setStates(loadReviewStates(userId));
      })
      .catch((err: unknown) => {
        if (alive) {
          setError(err instanceof Error ? err.message : 'Gagal memuat soal.');
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const pool = useMemo(() => {
    if (!bank) return [] as ExerciseCard[];
    return deck === 'all'
      ? bank.cards
      : bank.cards.filter((card) => card.b === deck);
  }, [bank, deck]);

  const counts = useMemo(() => {
    const now = Date.now();
    let due = 0;
    let learned = 0;
    for (const card of pool) {
      const state = states[card.id];
      if (!state) continue;
      learned += 1;
      if (new Date(state.due).getTime() <= now) due += 1;
    }
    return { due, learned, fresh: pool.length - learned, total: pool.length };
  }, [pool, states]);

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

  const applyRwkvOrder = useCallback(
    async (cards: ExerciseCard[]) => {
      if (!rwkv.enabled || cards.length === 0) return;
      const byId = new Map((bank?.cards ?? []).map((c) => [c.id, c]));
      const events = loadReviewLog(userId);
      const history = buildHistoryRows(events, byId);
      const first =
        events.length > 0
          ? Math.min(...events.map((e) => new Date(e.at).getTime()))
          : null;
      try {
        await syncRwkvHistory(rwkv.url, userId || 'guest', history);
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
        const scores = await queryRwkvScores(
          rwkv.url,
          userId || 'guest',
          query
        );
        const map: Record<string, number> = {};
        cards.forEach((card, i) => {
          if (typeof scores[i] === 'number') map[card.id] = scores[i];
        });
        setRwkvScores(map);
        setRwkvStatus('on');
        setRwkvError(null);
        setQueue((prev) =>
          prev
            ? [...prev].sort(
                (a, b) => (map[a.id] ?? 1) - (map[b.id] ?? 1)
              )
            : prev
        );
      } catch (err: unknown) {
        setRwkvStatus('error');
        setRwkvError(
          err instanceof Error ? err.message : 'gagal memanggil RWKV'
        );
      }
    },
    [bank, rwkv.enabled, rwkv.url, userId]
  );

  const startSession = useCallback(() => {
    const now = Date.now();
    const dueCards = pool.filter((card) => {
      const state = statesRef.current[card.id];
      return state && new Date(state.due).getTime() <= now;
    });
    const newCards = pool.filter((card) => !statesRef.current[card.id]);
    const pick = [
      ...shuffle(dueCards),
      ...shuffle(newCards).slice(0, NEW_PER_SESSION),
    ].slice(0, MAX_SESSION);
    setQueue(pick);
    setIndex(0);
    setSelected(null);
    setShowNote(false);
    setShowPassage(true);
    setSession({
      again: 0,
      hard: 0,
      good: 0,
      easy: 0,
      correct: 0,
      answered: 0,
    });
    setRwkvScores({});
    cardShownAtRef.current = Date.now();
    void applyRwkvOrder(pick);
  }, [pool, applyRwkvOrder]);

  const card = queue?.[index] ?? null;
  const revealed = selected !== null;

  const handleAnswer = (optionIndex: number) => {
    if (!card || selected !== null) return;
    setSelected(optionIndex);
    setSession((prev) => ({
      ...prev,
      answered: prev.answered + 1,
      correct: prev.correct + (optionIndex + 1 === card.k ? 1 : 0),
    }));
  };

  const handleRate = (rating: Rating) => {
    if (!card || !scheduler) return;
    const prevState = statesRef.current[card.id];
    const meta = cardMeta(prevState);
    const now = new Date();
    const lastReview = meta.lastReviewAt?.getTime() ?? null;
    appendReviewLog(userId || 'guest', {
      cardId: card.id,
      deck: card.b,
      rating,
      at: now.toISOString(),
      state: meta.state,
      elapsedDays: lastReview ? (now.getTime() - lastReview) / 86_400_000 : 0,
      elapsedSeconds: lastReview ? (now.getTime() - lastReview) / 1000 : 0,
      durationSeconds: Math.max(
        1,
        (Date.now() - cardShownAtRef.current) / 1000
      ),
    });
    const nextState = applyRating(
      scheduler,
      statesRef.current[card.id],
      card.id,
      card.b,
      rating
    );
    const nextStates = { ...statesRef.current, [card.id]: nextState };
    statesRef.current = nextStates;
    setStates(nextStates);
    saveReviewStates(userId, nextStates);
    setSession((prev) => ({
      ...prev,
      again: prev.again + (rating === 1 ? 1 : 0),
      hard: prev.hard + (rating === 2 ? 1 : 0),
      good: prev.good + (rating === 3 ? 1 : 0),
      easy: prev.easy + (rating === 4 ? 1 : 0),
    }));
    setSelected(null);
    setShowNote(false);
    setIndex((prev) => prev + 1);
    cardShownAtRef.current = Date.now();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!card) return;
      if (!revealed) {
        if (['1', '2', '3', '4'].includes(e.key)) {
          e.preventDefault();
          handleAnswer(Number(e.key) - 1);
        }
        return;
      }
      if (['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        handleRate(Number(e.key) as Rating);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (loading) {
    return (
      <div className="card-pro p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin" />
        Memuat bank soal…
      </div>
    );
  }

  if (error || !bank) {
    return (
      <div className="card-pro p-8 text-center space-y-2">
        <p className="text-sm font-bold text-slate-800">Bank soal belum siap.</p>
        <p className="text-xs text-slate-500">{error}</p>
      </div>
    );
  }

  if (queue && index >= queue.length) {
    const accuracy =
      session.answered > 0
        ? Math.round((session.correct / session.answered) * 100)
        : 0;
    return (
      <div className="space-y-4">
        <div className="card-pro p-8 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>
          <h2 className="text-lg font-extrabold text-slate-900">
            Sesi latihan selesai!
          </h2>
          <p className="text-xs text-slate-500">
            {session.answered} soal dikerjakan · akurasi {accuracy}%
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700">
              Lagi {session.again}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700">
              Sulit {session.hard}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">
              Bagus {session.good}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700">
              Mudah {session.easy}
            </span>
          </div>
          <div className="flex justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={startSession}
              className="btn-crimson px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Sesi Baru
            </button>
            <button
              type="button"
              onClick={() => setQueue(null)}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-rose-300 cursor-pointer"
            >
              Kembali
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (queue && card && scheduler) {
    const preview = previewIntervals(scheduler, states[card.id]);
    const nextLabels = [1, 2, 3, 4].map(
      (rating) => preview[rating as Rating] ?? '—'
    );
    const isCorrect = selected !== null && selected + 1 === card.k;

    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
            <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700">
              {index + 1} / {queue.length}
            </span>
            <span className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700">
              {card.l}
            </span>
            <span className="px-2 py-1 rounded-lg bg-slate-50 text-slate-600">
              {card.t} · No {card.n}
            </span>
            {typeof rwkvScores[card.id] === 'number' && (
              <span
                className="px-2 py-1 rounded-lg bg-violet-50 text-violet-700 font-mono"
                title="Prediksi peluang ingat (model RWKV)"
              >
                R {Math.round(rwkvScores[card.id] * 100)}%
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setQueue(null)}
            className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-600 hover:border-rose-300 cursor-pointer"
          >
            Akhiri sesi
          </button>
        </div>

        <div className="card-pro p-5 sm:p-6 space-y-4">
          {card.p && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowPassage((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-bold text-slate-600 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <BookOpenCheck className="w-3.5 h-3.5 text-rose-600" />
                  Bacaan
                </span>
                {showPassage ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {showPassage && (
                <div
                  className="px-3 pb-3 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap"
                  dangerouslySetInnerHTML={{ __html: card.p }}
                />
              )}
            </div>
          )}

          <div className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed whitespace-pre-wrap">
            <span
              dangerouslySetInnerHTML={{ __html: card.q }}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            {card.o.map((option, i) => {
              const isPicked = selected === i;
              const isRight = i + 1 === card.k;
              const stateClass = !revealed
                ? 'bg-white border-slate-200 hover:border-rose-400 hover:bg-rose-50/40'
                : isRight
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                  : isPicked
                    ? 'bg-rose-50 border-rose-400 text-rose-900'
                    : 'bg-white border-slate-200 opacity-60';
              return (
                <button
                  key={`${card.id}-opt-${i}`}
                  type="button"
                  onClick={() => handleAnswer(i)}
                  disabled={revealed}
                  className={`text-left px-3.5 py-3 rounded-xl border-2 text-sm font-medium transition cursor-pointer disabled:cursor-default ${stateClass}`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span dangerouslySetInnerHTML={{ __html: option }} />
                    {revealed && isRight && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    {revealed && isPicked && !isRight && (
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
                className={`rounded-xl border p-3 text-xs leading-relaxed ${
                  isCorrect
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                <div className="font-bold mb-1">
                  {isCorrect ? 'Benar!' : 'Belum tepat.'} Jawaban:{' '}
                  {card.k}.{' '}
                  <span
                    dangerouslySetInnerHTML={{ __html: card.o[card.k - 1] }}
                  />
                </div>
                {showNote ? (
                  <div
                    className="prose-sm text-[11px] leading-relaxed opacity-90"
                    dangerouslySetInnerHTML={{ __html: card.x }}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowNote(true)}
                    className="text-[11px] font-bold underline underline-offset-2 cursor-pointer"
                  >
                    Lihat pembahasan
                  </button>
                )}
              </div>

              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  Seberapa mudah? (rating menentukan jadwal ulang)
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {RATINGS.map((item, i) => (
                    <button
                      key={item.rating}
                      type="button"
                      onClick={() => handleRate(item.rating)}
                      className={`px-2 py-2 rounded-xl text-[11px] font-extrabold flex flex-col items-center gap-0.5 transition cursor-pointer ${item.className}`}
                    >
                      <span>{item.label}</span>
                      <span className="text-[10px] font-semibold opacity-80">
                        {nextLabels[i]}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-400 mt-1.5">
                  Pintasan: 1–4 pilih jawaban, setelah muncul pembahasan 1–4
                  untuk rating.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 app-canvas-title">
          Latihan Soal
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 app-canvas-subtitle">
          Bank soal JLPT N4 (1990–2026) dengan penjadwalan <b>FSRS-7</b> — mesin
          jadwal yang dipakai Fushi/Anki modern: tiap kartu punya stability &amp;
          difficulty sendiri, dan interval dihitung dari rating-mu.
        </p>
      </div>

      <div className="card-pro p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {DECKS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setDeck(item.id);
                setQueue(null);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                deck === item.id
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-50 border border-slate-200 text-slate-600 hover:border-rose-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Baru
            </div>
            <div className="text-xl font-extrabold font-mono text-emerald-800">
              {counts.fresh.toLocaleString('id-ID')}
            </div>
          </div>
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
              Jatuh tempo
            </div>
            <div className="text-xl font-extrabold font-mono text-rose-800">
              {counts.due.toLocaleString('id-ID')}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Dipelajari
            </div>
            <div className="text-xl font-extrabold font-mono text-slate-800">
              {counts.learned.toLocaleString('id-ID')}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-800">
                Antrean RWKV (opsional)
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                Urutkan kartu dari prediksi peluang-ingat model RWKV (sama
                seperti RWKV-Instant di Fushi). Default lewat server rumah;
                bisa diganti ke service lokal PC.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={rwkv.enabled}
              onClick={() => {
                const next = { ...rwkv, enabled: !rwkv.enabled };
                setRwkv(next);
                saveRwkvSettings(next.enabled, next.url);
              }}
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
                      ? 'Cek service…'
                      : 'RWKV tidak aktif'}
                </span>
                <span className="text-[10px] text-slate-500 font-mono truncate">
                  {rwkv.url}
                </span>
              </div>
              <input
                value={rwkv.url}
                onChange={(e) => {
                  const next = { ...rwkv, url: e.target.value };
                  setRwkv(next);
                  saveRwkvSettings(next.enabled, next.url);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-mono text-slate-700 focus:outline-none focus:border-rose-500"
                aria-label="URL service RWKV"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...rwkv, url: RWKV_DEFAULT_URL };
                    setRwkv(next);
                    saveRwkvSettings(next.enabled, next.url);
                  }}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:border-rose-300 cursor-pointer"
                >
                  Server rumah
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...rwkv, url: RWKV_LOCAL_URL };
                    setRwkv(next);
                    saveRwkvSettings(next.enabled, next.url);
                  }}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 hover:border-rose-300 cursor-pointer"
                >
                  Lokal PC
                </button>
              </div>
              {rwkvStatus === 'error' && rwkvError && (
                <p className="text-[10px] text-rose-700 break-words">
                  {rwkvError} — jalankan{' '}
                  <span className="font-mono">
                    companion/rwkv-service/server.py
                  </span>
                </p>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={startSession}
          disabled={counts.due + Math.min(counts.fresh, NEW_PER_SESSION) === 0}
          className="btn-crimson w-full py-3 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
        >
          <Flame className="w-4 h-4" />
          Mulai Latihan ({counts.due + Math.min(counts.fresh, NEW_PER_SESSION)}{' '}
          soal)
        </button>

        <div className="grid sm:grid-cols-3 gap-3 pt-1">
          {[
            { icon: Layers, title: 'Mojigoi', desc: 'Kanji, ejaan, kosakata' },
            { icon: Sparkles, title: 'Bunpou', desc: 'Tata bahasa & susun kalimat' },
            { icon: BookOpenCheck, title: 'Dokkai', desc: 'Pemahaman bacaan' },
          ].map((item) => (
            <div
              key={item.title}
              className="p-3 rounded-xl bg-slate-50 border border-slate-200/80"
            >
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <item.icon className="w-3.5 h-3.5 text-rose-600" />
                {item.title}
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>
            </div>
          ))}
        </div>

        <p className="text-[10px] text-slate-400 leading-relaxed">
          Progres latihan disimpan di perangkat ini (per akun). 20 kartu baru
          per sesi, maksimal 60 soal per sesi. Jadwal memakai FSRS-7; mode RWKV
          (prediksi retensi pakai model neural seperti di Fushi) butuh model
          native ~11 MB yang dijalankan di server — belum diaktifkan di web.
        </p>
      </div>
    </div>
  );
};
