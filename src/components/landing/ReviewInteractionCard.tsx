import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCw, Smartphone, Sparkles } from 'lucide-react';

export interface RubySegment {
  text: string;
  rt?: string;
}

export type ReviewJlptCode = 'N1' | 'N2' | 'N3' | 'N4' | 'N5';

export interface ReviewVocabEntry {
  id: string;
  kanji: string;
  furigana: string;
  arti: string;
  level: string;
  jlptCode: ReviewJlptCode;
  kalimatContoh: string;
  furiganaKalimat: string;
  rubySegments: RubySegment[];
  terjemahan: string;
  actionOutcome: 'again' | 'good';
}

// Strict N1 -> N2 -> N3 -> N4 -> N5 order (2 full passes = 10 entries)
const REVIEW_VOCAB_DECK: ReadonlyArray<ReviewVocabEntry> = [
  {
    id: 'aimai',
    kanji: '曖昧',
    furigana: 'あいまい',
    arti: 'ambigu / tidak jelas',
    level: 'N1 · Tango N1',
    jlptCode: 'N1',
    kalimatContoh: '彼の返事は少し曖昧だった。',
    furiganaKalimat: 'かれのへんじはすこしあいまいだった。',
    rubySegments: [
      { text: '彼', rt: 'かれ' },
      { text: 'の' },
      { text: '返', rt: 'へん' },
      { text: '事', rt: 'じ' },
      { text: 'は' },
      { text: '少', rt: 'すこ' },
      { text: 'し' },
      { text: '曖', rt: 'あい' },
      { text: '昧', rt: 'まい' },
      { text: 'だった。' },
    ],
    terjemahan: 'Jawabannya terdengar sedikit ambigu.',
    actionOutcome: 'again',
  },
  {
    id: 'funiki',
    kanji: '雰囲気',
    furigana: 'ふんいき',
    arti: 'suasana',
    level: 'N2 · Tango N2',
    jlptCode: 'N2',
    kalimatContoh: 'この店の落ち着いた雰囲気が好き。',
    furiganaKalimat: 'このみせのおちついたふんいきがすき。',
    rubySegments: [
      { text: 'この' },
      { text: '店', rt: 'みせ' },
      { text: 'の' },
      { text: '落', rt: 'お' },
      { text: 'ち' },
      { text: '着', rt: 'つ' },
      { text: 'いた' },
      { text: '雰囲', rt: 'ふんい' },
      { text: '気', rt: 'き' },
      { text: 'が' },
      { text: '好', rt: 'す' },
      { text: 'き。' },
    ],
    terjemahan: 'Suka suasana tenang di kafe ini.',
    actionOutcome: 'good',
  },
  {
    id: 'shuukan',
    kanji: '習慣',
    furigana: 'しゅうかん',
    arti: 'kebiasaan',
    level: 'N3 · Tango N3',
    jlptCode: 'N3',
    kalimatContoh: '毎朝読む習慣を身につけた。',
    furiganaKalimat: 'まいあさよむしゅうかんをみにつけた。',
    rubySegments: [
      { text: '毎', rt: 'まい' },
      { text: '朝', rt: 'あさ' },
      { text: '読', rt: 'よ' },
      { text: 'む' },
      { text: '習', rt: 'しゅう' },
      { text: '慣', rt: 'かん' },
      { text: 'を' },
      { text: '身', rt: 'み' },
      { text: 'につけた。' },
    ],
    terjemahan: 'Membiasakan diri membaca setiap pagi.',
    actionOutcome: 'good',
  },
  {
    id: 'yakusoku',
    kanji: '約束',
    furigana: 'やくそく',
    arti: 'janji',
    level: 'N4 · Tango N4',
    jlptCode: 'N4',
    kalimatContoh: '友達と約束を守った。',
    furiganaKalimat: 'ともだちとやくそくをまもった。',
    rubySegments: [
      { text: '友', rt: 'とも' },
      { text: '達', rt: 'だち' },
      { text: 'と' },
      { text: '約', rt: 'やく' },
      { text: '束', rt: 'そく' },
      { text: 'を' },
      { text: '守', rt: 'まも' },
      { text: 'った。' },
    ],
    terjemahan: 'Menepati janji dengan teman.',
    actionOutcome: 'good',
  },
  {
    id: 'sensei',
    kanji: '先生',
    furigana: 'せんせい',
    arti: 'guru',
    level: 'N5 · Tango N5',
    jlptCode: 'N5',
    kalimatContoh: '先生に日本語を教えてもらう。',
    furiganaKalimat: 'せんせいににほんごをおしえてもらう。',
    rubySegments: [
      { text: '先', rt: 'せん' },
      { text: '生', rt: 'せい' },
      { text: 'に' },
      { text: '日', rt: 'に' },
      { text: '本', rt: 'ほん' },
      { text: '語', rt: 'ご' },
      { text: 'を' },
      { text: '教', rt: 'おし' },
      { text: 'えてもらう。' },
    ],
    terjemahan: 'Belajar bahasa Jepang bersama guru.',
    actionOutcome: 'good',
  },
  {
    id: 'kencho',
    kanji: '顕著',
    furigana: 'けんちょ',
    arti: 'mencolok / nyata',
    level: 'N1 · Tango N1',
    jlptCode: 'N1',
    kalimatContoh: '努力の成果が顕著に表れた。',
    furiganaKalimat: 'どりょくのせいかがけんちょにあらわれた。',
    rubySegments: [
      { text: '努', rt: 'ど' },
      { text: '力', rt: 'りょく' },
      { text: 'の' },
      { text: '成', rt: 'せい' },
      { text: '果', rt: 'か' },
      { text: 'が' },
      { text: '顕', rt: 'けん' },
      { text: '著', rt: 'ちょ' },
      { text: 'に' },
      { text: '表', rt: 'あらわ' },
      { text: 'れた。' },
    ],
    terjemahan: 'Hasil kerja keras terlihat sangat nyata.',
    actionOutcome: 'again',
  },
  {
    id: 'ketsudan',
    kanji: '決断',
    furigana: 'けつだん',
    arti: 'keputusan',
    level: 'N2 · Tango N2',
    jlptCode: 'N2',
    kalimatContoh: '留学する大きな決断をした。',
    furiganaKalimat: 'りゅうがくするおおきなけつだんをした。',
    rubySegments: [
      { text: '留', rt: 'りゅう' },
      { text: '学', rt: 'がく' },
      { text: 'する' },
      { text: '大', rt: 'おお' },
      { text: 'きな' },
      { text: '決', rt: 'けつ' },
      { text: '断', rt: 'だん' },
      { text: 'をした。' },
    ],
    terjemahan: 'Mengambil keputusan besar untuk kuliah di luar negeri.',
    actionOutcome: 'good',
  },
  {
    id: 'kioku',
    kanji: '記憶',
    furigana: 'きおく',
    arti: 'ingatan',
    level: 'N3 · Tango N3',
    jlptCode: 'N3',
    kalimatContoh: '子供の頃の記憶が蘇る。',
    furiganaKalimat: 'こどものころのきおくがよみがえる。',
    rubySegments: [
      { text: '子', rt: 'こ' },
      { text: '供', rt: 'ども' },
      { text: 'の' },
      { text: '頃', rt: 'ころ' },
      { text: 'の' },
      { text: '記', rt: 'き' },
      { text: '憶', rt: 'おく' },
      { text: 'が' },
      { text: '蘇', rt: 'よみがえ' },
      { text: 'る。' },
    ],
    terjemahan: 'Ingatan masa kecil kembali muncul.',
    actionOutcome: 'again',
  },
  {
    id: 'tsuzukeru',
    kanji: '続ける',
    furigana: 'つづける',
    arti: 'melanjutkan',
    level: 'N4 · Tango N4',
    jlptCode: 'N4',
    kalimatContoh: '毎日少しずつ続けることが大切。',
    furiganaKalimat: 'まいにちすこしずつつづけることがたいせつ。',
    rubySegments: [
      { text: '毎', rt: 'まい' },
      { text: '日', rt: 'にち' },
      { text: '少', rt: 'すこ' },
      { text: 'しずつ' },
      { text: '続', rt: 'つづ' },
      { text: 'けることが' },
      { text: '大', rt: 'たい' },
      { text: '切', rt: 'せつ' },
      { text: '。' },
    ],
    terjemahan: 'Penting untuk terus melanjutkan sedikit demi sedikit.',
    actionOutcome: 'good',
  },
  {
    id: 'mainichi',
    kanji: '毎日',
    furigana: 'まいにち',
    arti: 'setiap hari',
    level: 'N5 · Tango N5',
    jlptCode: 'N5',
    kalimatContoh: '毎日アニメを見て勉強する。',
    furiganaKalimat: 'まいにちあにめをみてべんきょうする。',
    rubySegments: [
      { text: '毎', rt: 'まい' },
      { text: '日', rt: 'にち' },
      { text: 'アニメを' },
      { text: '見', rt: 'み' },
      { text: 'て' },
      { text: '勉', rt: 'べん' },
      { text: '強', rt: 'きょう' },
      { text: 'する。' },
    ],
    terjemahan: 'Belajar setiap hari dengan menonton anime.',
    actionOutcome: 'good',
  },
];

const WAVE_BAR_DELAYS = [0, 140, 260, 90, 320, 190, 410] as const;

// Tight 3.6s per-card motion graphic timeline (zero dead gap)
const PHASE_PRESS_MS = 2380; // ~66%
const PHASE_EXIT_MS = 3040; // ~84%
const PHASE_SWAP_MS = 3600; // 100%
const MANUAL_PAUSE_MS = 9000; // Pause auto-loop ~9s after user clicks

type CardMotionPhase = 'active' | 'pressing' | 'exiting';

export interface ReviewInteractionCardProps {
  visible?: boolean;
  playingOverride?: boolean;
  reducedMotionOverride?: boolean;
  activeIndexOverride?: number;
  onStepNext?: () => void;
  className?: string;
}

export function ReviewInteractionCard({
  visible = true,
  playingOverride,
  reducedMotionOverride,
  activeIndexOverride,
  onStepNext,
  className = '',
}: ReviewInteractionCardProps) {
  const cardRef = useRef<HTMLElement>(null);
  const manualActionTimerRef = useRef(0);
  const manualPauseTimerRef = useRef(0);

  const [inView, setInView] = useState(false);
  const [hasEntered, setHasEntered] = useState(false);
  const [internalIndex, setInternalIndex] = useState(0);
  const [phase, setPhase] = useState<CardMotionPhase>('active');
  const [pressingAction, setPressingAction] = useState<'again' | 'good' | null>(
    null
  );
  const [manualPaused, setManualPaused] = useState(false);
  const [systemReducedMotion, setSystemReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = () => setSystemReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        const isVis = Boolean(entry?.isIntersecting);
        setInView(isVis);
        if (isVis) setHasEntered(true);
      },
      { threshold: 0.15 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const isPlaying = playingOverride ?? true;
  const effectiveReducedMotion = reducedMotionOverride ?? systemReducedMotion;
  const isControlledIndex = activeIndexOverride !== undefined;
  const activeIndex =
    (((activeIndexOverride ?? internalIndex) % REVIEW_VOCAB_DECK.length) +
      REVIEW_VOCAB_DECK.length) %
    REVIEW_VOCAB_DECK.length;
  const activeItem = REVIEW_VOCAB_DECK[activeIndex];
  const nextItem =
    REVIEW_VOCAB_DECK[(activeIndex + 1) % REVIEW_VOCAB_DECK.length];

  const activeMotion = inView && isPlaying && !effectiveReducedMotion;
  const autoLoopRunning = activeMotion && !manualPaused && !isControlledIndex;

  const clearManualTimers = useCallback(() => {
    if (manualActionTimerRef.current) {
      window.clearTimeout(manualActionTimerRef.current);
      manualActionTimerRef.current = 0;
    }
    if (manualPauseTimerRef.current) {
      window.clearTimeout(manualPauseTimerRef.current);
      manualPauseTimerRef.current = 0;
    }
  }, []);

  useEffect(() => {
    return () => clearManualTimers();
  }, [clearManualTimers]);

  const scheduleManualResume = useCallback(() => {
    if (manualPauseTimerRef.current) {
      window.clearTimeout(manualPauseTimerRef.current);
    }
    setManualPaused(true);
    manualPauseTimerRef.current = window.setTimeout(() => {
      manualPauseTimerRef.current = 0;
      setManualPaused(false);
    }, MANUAL_PAUSE_MS);
  }, []);

  // 5.4s continuous auto-loop: active -> simulated rating press + card toss -> exit -> swap
  useEffect(() => {
    if (!autoLoopRunning) return;

    const pressTimer = window.setTimeout(() => {
      setPhase('pressing');
      setPressingAction(activeItem.actionOutcome);
    }, PHASE_PRESS_MS);

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, PHASE_EXIT_MS);

    const swapTimer = window.setTimeout(() => {
      setPressingAction(null);
      setPhase('active');
      setInternalIndex((prev) => (prev + 1) % REVIEW_VOCAB_DECK.length);
    }, PHASE_SWAP_MS);

    return () => {
      window.clearTimeout(pressTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(swapTimer);
    };
  }, [autoLoopRunning, activeIndex, activeItem.actionOutcome]);

  const handleManualAction = (action: 'again' | 'good') => {
    if (manualActionTimerRef.current) {
      window.clearTimeout(manualActionTimerRef.current);
      manualActionTimerRef.current = 0;
    }
    scheduleManualResume();

    if (effectiveReducedMotion) {
      setPressingAction(null);
      setPhase('active');
      if (onStepNext) {
        onStepNext();
      } else {
        setInternalIndex((prev) => (prev + 1) % REVIEW_VOCAB_DECK.length);
      }
      return;
    }

    setPressingAction(action);
    setPhase('pressing');
    manualActionTimerRef.current = window.setTimeout(() => {
      setPhase('exiting');
      manualActionTimerRef.current = window.setTimeout(() => {
        manualActionTimerRef.current = 0;
        setPressingAction(null);
        setPhase('active');
        if (onStepNext) {
          onStepNext();
        } else {
          setInternalIndex((prev) => (prev + 1) % REVIEW_VOCAB_DECK.length);
        }
      }, 220);
    }, 340);
  };

  const handleSelectDot = (targetIdx: number) => {
    if (targetIdx === activeIndex) return;
    if (manualActionTimerRef.current) {
      window.clearTimeout(manualActionTimerRef.current);
      manualActionTimerRef.current = 0;
    }
    scheduleManualResume();
    setPressingAction(null);

    if (effectiveReducedMotion) {
      setPhase('active');
      setInternalIndex(targetIdx);
      return;
    }

    setPhase('exiting');
    manualActionTimerRef.current = window.setTimeout(() => {
      manualActionTimerRef.current = 0;
      setPhase('active');
      setInternalIndex(targetIdx);
    }, 200);
  };

  const isTossing = phase === 'pressing' || phase === 'exiting';
  const tossClass =
    !effectiveReducedMotion && isTossing && pressingAction === 'good'
      ? 'editorial-review-toss-good'
      : !effectiveReducedMotion && isTossing && pressingAction === 'again'
        ? 'editorial-review-toss-again'
        : '';

  const animState = activeMotion ? 'running' : 'paused';
  const stageRevealed = hasEntered || effectiveReducedMotion;

  return (
    <article
      ref={cardRef}
      style={{ transitionDelay: '220ms' }}
      className={`lg:col-span-7 rounded-3xl bg-[#0e1c2e] border border-sky-400/15 hover:border-sky-400/35 text-white min-h-[245px] p-6 sm:p-7 flex flex-col justify-between gap-5 overflow-hidden transition-[opacity,transform,border-color] duration-500 ease-out motion-reduce:transition-none ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'
      } ${className}`}
    >
      {/* Interactive 3-part stage: FSRS Stack -> Sync Bridge -> Tango/Reader Stage */}
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.88fr)_auto_minmax(0,1.32fr)] gap-3 sm:gap-2.5 items-center min-w-0">
        {/* 1. Left: FSRS Card Stack (stagger 0ms) */}
        <div
          style={{ transitionDelay: '0ms' }}
          className={`relative pt-1 pb-2.5 min-w-0 transition-[transform,opacity] duration-[520ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none will-change-[transform,opacity] ${
            stageRevealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
          }`}
        >
          {/* Deepest backing silhouette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 bottom-0 top-3 rounded-2xl bg-[#081320] border border-sky-400/12 scale-[0.94] translate-y-1.5"
          />
          {/* Next-up card behind active card (rises smoothly during toss) */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-1.5 bottom-1 top-2 rounded-2xl bg-[#091525] border border-sky-400/20 flex flex-col items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none will-change-transform ${
              isTossing ? 'scale-100 translate-y-0 opacity-95' : 'scale-[0.97] translate-y-1 opacity-75'
            }`}
          >
            <span className="text-[10px] font-semibold text-sky-300/60">
              FSRS · {nextItem.jlptCode}
            </span>
            <span
              lang="ja"
              className="text-base font-bold text-slate-300/75 mt-1 [font-family:'Noto_Sans_JP',sans-serif]"
            >
              {nextItem.kanji}
            </span>
          </div>

          {/* Active synced FSRS review card */}
          <div
            key={`fsrs-${activeItem.id}`}
            className={`relative z-10 rounded-2xl bg-[#0b1623] border border-sky-400/25 p-3.5 space-y-3 will-change-[transform,opacity] ${tossClass}`}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
              <span className="text-sky-300/90 uppercase tracking-wider truncate">
                FSRS · {activeItem.jlptCode}
              </span>
              <span className="text-slate-400 tabular-nums shrink-0">
                {activeIndex + 1}/{REVIEW_VOCAB_DECK.length}
              </span>
            </div>

            <div className="min-h-[54px] flex flex-col items-center justify-center text-center">
              <span
                lang="ja"
                className="h-3.5 text-[10px] font-medium text-sky-300/80 leading-none [font-family:'Noto_Sans_JP',sans-serif]"
              >
                {activeItem.furigana}
              </span>
              <span
                key={`fsrs-kanji-${activeItem.id}`}
                lang="ja"
                className="editorial-kanji-carve text-xl font-bold text-white leading-tight mt-0.5 [font-family:'Noto_Sans_JP',sans-serif] will-change-[clip-path,transform,opacity]"
              >
                {activeItem.kanji}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleManualAction('again')}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-[transform,background-color,border-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
                  pressingAction === 'again'
                    ? 'scale-[0.94] bg-amber-500/25 border-amber-400/70 text-amber-100 ring-2 ring-amber-400/45 shadow-[0_0_12px_rgba(251,191,36,0.28)]'
                    : 'bg-amber-500/12 border-amber-400/30 text-amber-200 hover:bg-amber-500/20 hover:border-amber-400/45'
                }`}
              >
                Again
              </button>
              <button
                type="button"
                onClick={() => handleManualAction('good')}
                className={`py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-[transform,background-color,border-color,box-shadow] duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300 ${
                  pressingAction === 'good'
                    ? 'scale-[0.94] bg-sky-500/30 border-sky-400/75 text-white ring-2 ring-sky-400/50 shadow-[0_0_12px_rgba(56,189,248,0.32)]'
                    : 'bg-sky-500/15 border-sky-400/35 text-sky-200 hover:bg-sky-500/25 hover:border-sky-400/55'
                }`}
              >
                Good
              </button>
            </div>
          </div>
        </div>

        {/* 2. Middle: Sync Bridge Connector (stagger 80ms) */}
        <div
          aria-hidden="true"
          style={{ transitionDelay: '80ms' }}
          className={`hidden sm:flex items-center justify-center shrink-0 transition-[transform,opacity] duration-[520ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
            stageRevealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
          }`}
        >
          <div className="relative w-9 h-px bg-gradient-to-r from-sky-400/20 via-sky-400/55 to-sky-400/20">
            <span
              style={{ animationPlayState: animState }}
              className="editorial-anim-bridge-x absolute left-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)] will-change-[transform,opacity]"
            />
          </div>
        </div>
        <div
          aria-hidden="true"
          style={{ transitionDelay: '80ms' }}
          className={`flex sm:hidden items-center justify-center transition-[transform,opacity] duration-[520ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
            stageRevealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
          }`}
        >
          <div className="relative h-6 w-px bg-gradient-to-b from-sky-400/20 via-sky-400/55 to-sky-400/20">
            <span
              style={{ animationPlayState: animState }}
              className="editorial-anim-bridge-y absolute top-0 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.85)] will-change-[transform,opacity]"
            />
          </div>
        </div>

        {/* 3. Right: Tango / Reader Stage (stagger 160ms) */}
        <div
          style={{ transitionDelay: '160ms' }}
          className={`rounded-2xl bg-[#0b1623] border border-sky-400/20 p-3.5 sm:p-4 space-y-2.5 min-w-0 overflow-hidden transition-[transform,opacity] duration-[520ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none will-change-[transform,opacity] ${
            stageRevealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3.5'
          }`}
        >
          {/* Header level pill + 10 clickable dot indicators */}
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 bg-sky-500/12 border border-sky-400/25 text-sky-300 text-[10px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
              {activeItem.level}
            </span>
            <div
              role="tablist"
              aria-label="Pilih kosakata N1 sampai N5"
              className="flex items-center gap-1 shrink-0"
            >
              {REVIEW_VOCAB_DECK.map((entry, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`${entry.jlptCode} ${entry.kanji}`}
                    onClick={() => handleSelectDot(idx)}
                    className="p-0.5 rounded-full cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-300"
                  >
                    <span
                      className={`block w-1.5 h-1.5 rounded-full transition-colors duration-200 ${
                        isActive ? 'bg-sky-400' : 'bg-slate-600/60 hover:bg-slate-400'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Animated stage content wrapper (exits smoothly on swap) */}
          <div
            className={`space-y-2.5 will-change-[transform,opacity] ${
              !effectiveReducedMotion && phase === 'exiting'
                ? 'editorial-review-stage-out'
                : ''
            }`}
          >
            {/* Center Furigana + Kanji/Kana + Short Meaning */}
            <div
              key={`word-${activeItem.id}`}
              className={`min-h-[72px] flex flex-col items-center justify-center text-center will-change-[transform,opacity] ${
                effectiveReducedMotion ? '' : 'editorial-review-word-in'
              }`}
            >
              <span
                lang="ja"
                className="h-4 text-[11px] font-medium text-sky-300/90 leading-none [font-family:'Noto_Sans_JP',sans-serif]"
              >
                {activeItem.furigana}
              </span>
              <div
                lang="ja"
                className="editorial-kanji-carve text-2xl sm:text-[1.7rem] font-bold text-white leading-tight [font-family:'Noto_Sans_JP',sans-serif] will-change-[clip-path,transform,opacity]"
              >
                {activeItem.kanji}
              </div>
              <div className="text-xs font-semibold text-sky-300 mt-0.5">
                {activeItem.arti}
              </div>
            </div>

            {/* Mini pulsing waveform */}
            <div
              aria-hidden="true"
              className="flex items-center justify-center gap-1 h-4"
            >
              {WAVE_BAR_DELAYS.map((delay, idx) => (
                <span
                  key={idx}
                  style={{
                    animationDelay: `${delay}ms`,
                    animationPlayState: animState,
                  }}
                  className="editorial-anim-wave-bar w-[2.5px] h-full rounded-full bg-sky-400/75 origin-center will-change-[transform,opacity]"
                />
              ))}
            </div>

            {/* Example sentence box with tidy centered ruby furigana + Indonesian translation */}
            <div
              key={`sentence-${activeItem.id}`}
              className={`rounded-xl bg-[#07111c]/90 border border-sky-400/15 px-3 py-2 min-h-[88px] flex flex-col justify-center will-change-[transform,opacity] ${
                effectiveReducedMotion ? '' : 'editorial-review-sentence-in'
              }`}
            >
              <p
                lang="ja"
                className="review-ruby text-[12px] text-slate-100 [font-family:'Noto_Sans_JP',sans-serif]"
              >
                {activeItem.rubySegments.map((seg, i) =>
                  seg.rt ? (
                    <ruby key={i}>
                      {seg.text}
                      <rt className="select-none">{seg.rt}</rt>
                    </ruby>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  )
                )}
              </p>
              <p className="text-[11px] font-medium text-slate-400 leading-snug mt-0.5 line-clamp-2">
                {activeItem.terjemahan}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom card heading & description */}
      <div className="space-y-1 pt-1">
        <h3 className="text-2xl font-bold tracking-tight text-white">
          Review &amp; Interaksi
        </h3>
        <p className="text-sm text-slate-300 leading-relaxed max-w-[46ch]">
          Kartu kosakata FSRS, integrasi AnkiConnect, dan reader novel interaktif di satu tempat.
        </p>
      </div>
    </article>
  );
}

/** Standalone test harness with lightweight external controls (not mounted on landing page). */
export function ReviewInteractionPreview() {
  const [playing, setPlaying] = useState(true);
  const [reduced, setReduced] = useState(false);
  const [narrow390, setNarrow390] = useState(false);
  const [manualIdx, setManualIdx] = useState(0);
  const [useManualIdx, setUseManualIdx] = useState(false);

  const handleNext = () => {
    setUseManualIdx(true);
    setManualIdx((prev) => (prev + 1) % REVIEW_VOCAB_DECK.length);
  };

  const handleTogglePlay = () => {
    setPlaying((prev) => {
      const next = !prev;
      if (next) setUseManualIdx(false);
      return next;
    });
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-4 sm:p-6 space-y-4 bg-[#07111c] text-white">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={handleTogglePlay}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0e1c2e] border border-sky-400/25 text-sky-200 hover:bg-sky-500/15 cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          <span>{playing ? 'Pause' : 'Play'}</span>
        </button>
        <button
          type="button"
          onClick={handleNext}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0e1c2e] border border-sky-400/25 text-slate-200 hover:bg-sky-500/15 cursor-pointer"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Next</span>
        </button>
        <button
          type="button"
          onClick={() => setNarrow390((v) => !v)}
          aria-pressed={narrow390}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border cursor-pointer ${
            narrow390
              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
              : 'bg-[#0e1c2e] border-sky-400/20 text-slate-300'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>390px</span>
        </button>
        <button
          type="button"
          onClick={() => setReduced((v) => !v)}
          aria-pressed={reduced}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border cursor-pointer ${
            reduced
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
              : 'bg-[#0e1c2e] border-sky-400/20 text-slate-300'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>prefers-reduced-motion</span>
        </button>
      </div>

      <div className={narrow390 ? 'w-[390px] max-w-full mx-auto' : 'w-full'}>
        <ReviewInteractionCard
          visible
          playingOverride={playing}
          reducedMotionOverride={reduced}
          activeIndexOverride={useManualIdx ? manualIdx : undefined}
          onStepNext={useManualIdx ? handleNext : undefined}
        />
      </div>
    </div>
  );
}
