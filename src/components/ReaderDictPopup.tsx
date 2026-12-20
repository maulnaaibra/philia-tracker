import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Loader2,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { buildMoraPitchDiagram } from '../lib/japaneseTextAnalyzer';
import { resolvePhiliaWordAudioUrl } from '../lib/philiaAudio';
import type { VocabStatus } from '../lib/vocabTrackerStore';
import type { DictLookupResult } from '../lib/yomitanDictStore';

export interface ActiveDictLookup {
  result: DictLookupResult;
  anchorRect: { top: number; left: number; bottom: number; width: number };
  selectedStatus?: VocabStatus;
}

interface ReaderDictPopupProps {
  lookup: ActiveDictLookup;
  panelClassName: string;
  subtleBtnClass: string;
  mutedTextClass: string;
  onSetStatus: (lemma: string, status: VocabStatus) => void;
  onSpeakWord: (text: string) => void;
  onAskAi?: (sentence: string) => void;
  onOpenDictSettings: () => void;
  onClose: () => void;
}

const STATUS_ACTIONS: Array<{
  id: VocabStatus;
  label: string;
  activeClass: string;
}> = [
  {
    id: 'new',
    label: 'Baru',
    activeClass: 'bg-teal-400 text-slate-950 border-teal-300',
  },
  {
    id: 'learning',
    label: 'Belajar',
    activeClass: 'bg-indigo-400 text-slate-950 border-indigo-300',
  },
  {
    id: 'known',
    label: 'Hafal',
    activeClass: 'bg-emerald-400 text-slate-950 border-emerald-300',
  },
];

export const ReaderDictPopup: React.FC<ReaderDictPopupProps> = ({
  lookup,
  panelClassName,
  subtleBtnClass,
  mutedTextClass,
  onSetStatus,
  onSpeakWord,
  onAskAi,
  onOpenDictSettings,
  onClose,
}) => {
  const [audioLoading, setAudioLoading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const topEntry = lookup.result.entries[0];

  const handleSpeak = async () => {
    const wordText = topEntry?.expression || lookup.result.matchedText || lookup.result.queryText;
    const readingText = topEntry?.reading || wordText;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setAudioLoading(true);
    try {
      const url = await resolvePhiliaWordAudioUrl(wordText, readingText);
      if (url) {
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          if (audioRef.current === audio) audioRef.current = null;
        };
        await audio.play();
        setAudioLoading(false);
        return;
      }
    } catch {
      // fallback to TTS
    }
    setAudioLoading(false);
    onSpeakWord(wordText);
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
  const popWidth = Math.min(390, vw - 20);
  const popMaxHeight = Math.min(430, Math.max(240, vh - 80));
  const preferBelow = lookup.anchorRect.bottom + popMaxHeight + 16 < vh;
  const top = preferBelow
    ? Math.min(vh - popMaxHeight - 12, lookup.anchorRect.bottom + 8)
    : Math.max(12, lookup.anchorRect.top - popMaxHeight - 8);
  const left = Math.max(
    10,
    Math.min(
      vw - popWidth - 10,
      lookup.anchorRect.left + lookup.anchorRect.width / 2 - popWidth / 2
    )
  );

  const primaryWord = topEntry?.expression || lookup.result.queryText;

  return (
    <div
      data-testid="reader-dict-popup"
      data-reader-dict-popup="true"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{ top, left, width: popWidth, maxHeight: popMaxHeight }}
      className={`fixed z-[135] rounded-2xl border shadow-2xl flex flex-col overflow-hidden animate-scale-in ${panelClassName}`}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-current/12 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[12px] font-extrabold truncate">
              {lookup.result.matchedText || lookup.result.queryText}
            </div>
            <div className={`text-[10px] leading-none mt-0.5 ${mutedTextClass}`}>
              {lookup.result.entries.length > 0
                ? `${lookup.result.entries.length} entri · ${lookup.result.elapsedMs}ms`
                : 'Kamus Offline'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={audioLoading}
            onClick={() => void handleSpeak()}
            title="Dengarkan pelafalan"
            className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-60 ${subtleBtnClass}`}
          >
            {audioLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Volume2 className="w-3.5 h-3.5" />
            )}
          </button>
          {onAskAi && (
            <button
              type="button"
              onClick={() => {
                onAskAi(lookup.result.queryText);
                onClose();
              }}
              title="Tanya AI kata ini"
              className="p-1.5 rounded-lg bg-violet-500/20 border border-violet-400/35 text-violet-300 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup popup kamus"
            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable entries */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-3">
        {lookup.result.entries.length === 0 ? (
          <div className="py-5 text-center space-y-2.5">
            <div className={`text-xs ${mutedTextClass}`}>
              Tidak ditemukan entri untuk 「<strong>{lookup.result.queryText}</strong>」 di kamus yang terpasang.
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenDictSettings}
                className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer ${subtleBtnClass}`}
              >
                Kelola Kamus
              </button>
              <a
                href={`https://jisho.org/search/${encodeURIComponent(lookup.result.queryText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-xl bg-sky-500 text-slate-950 text-[11px] font-extrabold inline-flex items-center gap-1"
              >
                <Search className="w-3 h-3" />
                <span>Jisho</span>
              </a>
            </div>
          </div>
        ) : (
          lookup.result.entries.map((entry, idx) => {
            const pitchNum = entry.pitches[0];
            const diagram =
              typeof pitchNum === 'number'
                ? buildMoraPitchDiagram(entry.reading || entry.expression, pitchNum)
                : [];
            return (
              <div
                key={`${entry.dictId}-${entry.expression}-${entry.reading}-${idx}`}
                className="space-y-1.5 pb-3 border-b border-current/12 last:border-b-0 last:pb-0"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    {entry.reading && entry.reading !== entry.expression && (
                      <div className={`text-[11px] leading-tight font-medium ${mutedTextClass}`}>
                        {entry.reading}
                      </div>
                    )}
                    <div
                      className="text-[19px] font-black leading-snug tracking-tight"
                      style={{
                        fontFamily:
                          "'Noto Sans JP', 'BIZ UDPGothic', 'Hiragino Sans', 'Yu Gothic UI', sans-serif",
                      }}
                    >
                      {entry.expression}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0 pt-0.5">
                    <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/25 text-sky-300 text-[9.5px] font-extrabold max-w-[130px] truncate">
                      {entry.dictTitle}
                    </span>
                    {entry.deinflectNote && (
                      <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/25 text-amber-300 text-[9.5px] font-bold">
                        ← {entry.deinflectNote}
                      </span>
                    )}
                  </div>
                </div>

                {/* Tags, freq & pitch accent */}
                {(entry.tags.length > 0 || entry.freqs.length > 0 || entry.pitches.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1">
                    {entry.pitches.slice(0, 3).map((p) => (
                      <span
                        key={p}
                        className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-emerald-300 text-[10px] font-mono font-bold"
                      >
                        [{p}]
                      </span>
                    ))}
                    {entry.freqs.map((f) => (
                      <span
                        key={f}
                        className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-400/25 text-indigo-300 text-[10px] font-bold"
                      >
                        {f}
                      </span>
                    ))}
                    {entry.tags.slice(0, 4).map((t) => (
                      <span
                        key={t}
                        className="px-1.5 py-0.5 rounded-md bg-current/10 text-[9.5px] font-bold opacity-80"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}

                {diagram.length > 0 && (
                  <div className="flex items-end gap-0.5 overflow-x-auto py-0.5">
                    {diagram.map((step, sIdx) => (
                      <div
                        key={`${step.mora}-${sIdx}`}
                        className="flex flex-col items-center min-w-[1.1rem]"
                      >
                        <div
                          className={`w-full h-2.5 border-emerald-400 ${
                            step.high ? 'border-t-2' : 'border-b-2 opacity-60'
                          } ${step.dropAfter ? 'border-r-2' : ''}`}
                        />
                        <span className="text-[10px] font-bold leading-none mt-0.5">
                          {step.mora}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Glossary definitions */}
                <ul className="space-y-1 pl-4 list-disc text-[12.5px] leading-relaxed">
                  {entry.glossary.map((line, gIdx) => (
                    <li key={gIdx} className="opacity-95">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </div>

      {/* Footer actions */}
      {topEntry && (
        <div className="px-3.5 py-2 border-t border-current/12 flex items-center justify-between gap-2 shrink-0 bg-black/15">
          <div className="flex items-center gap-1">
            {STATUS_ACTIONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => onSetStatus(primaryWord, btn.id)}
                className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                  lookup.selectedStatus === btn.id
                    ? btn.activeClass
                    : subtleBtnClass
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
          <a
            href={`https://jisho.org/search/${encodeURIComponent(primaryWord)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 text-[10.5px] font-extrabold inline-flex items-center gap-1 shrink-0"
          >
            <Search className="w-3 h-3" />
            <span>Jisho</span>
          </a>
        </div>
      )}
    </div>
  );
};
