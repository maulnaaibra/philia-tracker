import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, MoreVertical, Search, X } from 'lucide-react';
import type { ExerciseCard } from '../lib/exerciseDeck';
import { plainQuestion, SECTION_LABELS } from '../lib/exerciseDeck';
import type { DeckSettings } from '../lib/deckPrefs';
import { DEFAULT_DECK_SETTINGS } from '../lib/deckPrefs';
import type { ReviewState } from '../lib/exerciseSrs';

export type DeckMenuAction =
  | 'details'
  | 'custom'
  | 'browse'
  | 'newSubdeck'
  | 'rename'
  | 'moveTo'
  | 'moveUp'
  | 'settings'
  | 'fillAudio'
  | 'export'
  | 'delete';

const ITEMS: Array<{ id: DeckMenuAction; label: string; disabled?: boolean }> = [
  { id: 'details', label: 'Deck details' },
  { id: 'custom', label: 'Custom study' },
  { id: 'browse', label: 'Browse cards in this deck' },
  { id: 'newSubdeck', label: 'New subdeck' },
  { id: 'rename', label: 'Rename deck' },
  { id: 'moveTo', label: 'Move to...' },
  { id: 'moveUp', label: 'Move up' },
  { id: 'settings', label: 'Deck settings' },
  { id: 'fillAudio', label: 'Fill missing word audio', disabled: true },
  { id: 'export', label: 'Export this deck (CSV)' },
  { id: 'delete', label: 'Delete deck' },
];

export const DeckMenuButton: React.FC<{
  onAction: (action: DeckMenuAction) => void;
}> = ({ onAction }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 236;
    const top = Math.min(rect.bottom + 6, window.innerHeight - 360);
    const left = Math.min(
      Math.max(8, rect.right - width),
      window.innerWidth - width - 8
    );
    setPos({ top: Math.max(8, top), left });
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
        aria-label="Menu deck"
      >
        <MoreVertical className="w-4 h-4" />
      </button>
      {open &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[70]"
              onClick={() => setOpen(false)}
            />
            <div
              className="fixed z-[71] w-[236px] rounded-xl bg-white border border-slate-200 shadow-2xl py-1 overflow-hidden"
              style={{ top: pos.top, left: pos.left }}
            >
              {ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  title={item.disabled ? 'Butuh TTS (belum tersedia)' : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    if (!item.disabled) onAction(item.id);
                  }}
                  className={`w-full text-left px-3.5 py-2 text-[12px] font-medium transition ${
                    item.disabled
                      ? 'text-slate-300 cursor-not-allowed'
                      : 'text-slate-700 hover:bg-slate-50 cursor-pointer'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </>,
          document.body
        )}
    </>
  );
};

const Modal: React.FC<{
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}> = ({ title, onClose, children, wide }) => (
  <div
    className="fixed inset-0 z-[90] bg-[var(--bg-page,#131314)]/60 backdrop-blur-sm flex items-center justify-center p-3"
    onClick={onClose}
  >
    <div
      className={`bg-white rounded-2xl shadow-2xl w-full ${
        wide ? 'max-w-2xl' : 'max-w-md'
      } max-h-[86vh] flex flex-col overflow-hidden`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <div className="font-bold text-sm text-slate-900">{title}</div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-4 overflow-y-auto">{children}</div>
    </div>
  </div>
);

export const DeckDetailsModal: React.FC<{
  onClose: () => void;
  label: string;
  total: number;
  fresh: number;
  due: number;
  learned: number;
  retention: number | null;
  description: string;
  onSaveDescription: (text: string) => void;
}> = ({
  onClose,
  label,
  total,
  fresh,
  due,
  learned,
  retention,
  description,
  onSaveDescription,
}) => {
  const [text, setText] = useState(description);
  return (
    <Modal title={`Deck details · ${label}`} onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs">
          {[
            ['Total kartu', total],
            ['Baru', fresh],
            ['Jatuh tempo', due],
            ['Dipelajari', learned],
          ].map(([k, v]) => (
            <div
              key={String(k)}
              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200"
            >
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {k}
              </div>
              <div className="font-mono font-extrabold text-slate-800">{v}</div>
            </div>
          ))}
        </div>
        <div className="text-xs text-slate-600">
          Retensi 30 hari:{' '}
          <b>{retention === null ? 'belum ada data' : `${retention}%`}</b>
        </div>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600">
            Deskripsi deck
          </span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            placeholder="Catatan pribadi untuk deck ini…"
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            onSaveDescription(text);
            onClose();
          }}
          className="btn-crimson w-full py-2 rounded-xl text-xs font-bold cursor-pointer"
        >
          Simpan
        </button>
      </div>
    </Modal>
  );
};

export const CustomStudyModal: React.FC<{
  onClose: () => void;
  sections: string[];
  onStart: (mode: 'extra' | 'ahead' | 'cram', count: number, section: string) => void;
}> = ({ onClose, sections, onStart }) => {
  const [mode, setMode] = useState<'extra' | 'ahead' | 'cram'>('extra');
  const [count, setCount] = useState(20);
  const [section, setSection] = useState('');
  return (
    <Modal title="Custom study" onClose={onClose}>
      <div className="space-y-3 text-xs">
        <div className="space-y-1.5">
          {[
            ['extra', 'Tambah kartu baru', 'Belajar kartu baru di luar batas harian'],
            ['ahead', 'Ulangi kartu lebih awal', 'Review kartu yang belum jatuh tempo'],
            ['cram', 'Cram semua kartu', 'Acak semua kartu deck ini (tanpa mengubah jadwal)'],
          ].map(([id, title, desc]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id as typeof mode)}
              className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer ${
                mode === id
                  ? 'bg-rose-50 border-rose-300'
                  : 'bg-white border-slate-200 hover:border-rose-200'
              }`}
            >
              <div className="font-bold text-slate-800">{title}</div>
              <div className="text-[10px] text-slate-500">{desc}</div>
            </button>
          ))}
        </div>
        {mode !== 'cram' && (
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-600">
              Jumlah kartu: {count}
            </span>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full accent-rose-600"
            />
          </label>
        )}
        {sections.length > 1 && (
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-600">Bagian</span>
            <select
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
            >
              <option value="">Semua bagian</option>
              {sections.map((s) => (
                <option key={s} value={s}>
                  {SECTION_LABELS[s] ?? s}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          onClick={() => onStart(mode, count, section)}
          className="btn-crimson w-full py-2 rounded-xl text-xs font-bold cursor-pointer"
        >
          Mulai custom study
        </button>
      </div>
    </Modal>
  );
};

export const BrowseModal: React.FC<{
  onClose: () => void;
  label: string;
  cards: ExerciseCard[];
  states: Record<string, ReviewState>;
}> = ({ onClose, label, cards, states }) => {
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards.slice(0, 200);
    return cards
      .filter(
        (card) =>
          plainQuestion(card.q).toLowerCase().includes(q) ||
          card.o.some((o) => o.toLowerCase().includes(q)) ||
          card.label.toLowerCase().includes(q)
      )
      .slice(0, 200);
  }, [cards, query]);

  return (
    <Modal title={`Browse · ${label} (${cards.length})`} onClose={onClose} wide>
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari teks soal / pilihan…"
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500"
          />
        </div>
        <div className="divide-y divide-slate-100">
          {filtered.map((card) => {
            const state = states[card.id];
            const due = state ? new Date(state.due) : null;
            const isOpen = openId === card.id;
            return (
              <div key={card.id} className="py-2">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : card.id)}
                  className="w-full text-left flex items-start gap-2 cursor-pointer"
                >
                  <span className="text-[10px] font-mono text-slate-400 mt-0.5 shrink-0">
                    {card.label} #{card.no}
                  </span>
                  <span className="text-xs text-slate-800 flex-1 line-clamp-2">
                    {plainQuestion(card.q)}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      state
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-[var(--db-accent-soft,var(--accent-soft,rgba(168,199,250,0.12)))] text-[var(--db-accent,var(--accent,#a8c7fa))]'
                    }`}
                  >
                    {state && due
                      ? `due ${due.toLocaleDateString('id-ID')}`
                      : 'baru'}
                  </span>
                </button>
                {isOpen && (
                  <div className="mt-2 pl-2 space-y-1 text-[11px] text-slate-600">
                    <div className="whitespace-pre-wrap">{plainQuestion(card.q)}</div>
                    <div className="grid sm:grid-cols-2 gap-1 pt-1">
                      {card.o.map((o, i) => (
                        <div
                          key={`${card.id}-o-${i}`}
                          className={
                            i + 1 === card.k
                              ? 'font-bold text-[var(--db-accent,var(--accent,#a8c7fa))]'
                              : ''
                          }
                        >
                          {i + 1}. {o}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
};

export const DeckSettingsModal: React.FC<{
  onClose: () => void;
  label: string;
  settings: DeckSettings;
  onSave: (settings: DeckSettings) => void;
}> = ({ onClose, label, settings, onSave }) => {
  const [draft, setDraft] = useState<DeckSettings>({
    ...DEFAULT_DECK_SETTINGS,
    ...settings,
  });
  return (
    <Modal title={`Deck settings · ${label}`} onClose={onClose}>
      <div className="space-y-3 text-xs">
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600">
            Target retensi: {Math.round(draft.desiredRetention * 100)}%
          </span>
          <input
            type="range"
            min={70}
            max={97}
            value={Math.round(draft.desiredRetention * 100)}
            onChange={(e) =>
              setDraft({
                ...draft,
                desiredRetention: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-rose-600"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600">
            Kartu baru / hari
          </span>
          <input
            type="number"
            min={0}
            max={200}
            value={draft.newPerDay}
            onChange={(e) =>
              setDraft({ ...draft, newPerDay: Number(e.target.value) })
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600">
            Review maks / hari
          </span>
          <input
            type="number"
            min={10}
            max={2000}
            value={draft.maxReviewsPerDay}
            onChange={(e) =>
              setDraft({ ...draft, maxReviewsPerDay: Number(e.target.value) })
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600">
            Learning steps
          </span>
          <input
            value={draft.learningSteps}
            onChange={(e) =>
              setDraft({ ...draft, learningSteps: e.target.value })
            }
            className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px]"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            onSave(draft);
            onClose();
          }}
          className="btn-crimson w-full py-2 rounded-xl text-xs font-bold cursor-pointer"
        >
          Simpan pengaturan
        </button>
      </div>
    </Modal>
  );
};

export const PromptModal: React.FC<{
  title: string;
  label: string;
  initial?: string;
  placeholder?: string;
  onClose: () => void;
  onSubmit: (value: string) => void;
}> = ({ title, label, initial = '', placeholder, onClose, onSubmit }) => {
  const [value, setValue] = useState(initial);
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600">{label}</span>
          <input
            autoFocus
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:border-rose-500"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            onSubmit(value.trim());
            onClose();
          }}
          className="btn-crimson w-full py-2 rounded-xl text-xs font-bold cursor-pointer"
        >
          Simpan
        </button>
      </div>
    </Modal>
  );
};

export const LoadingModal: React.FC<{ label: string }> = ({ label }) => (
  <div className="fixed inset-0 z-[95] bg-[var(--bg-page,#131314)]/50 backdrop-blur-sm flex items-center justify-center">
    <div className="bg-white rounded-xl px-4 py-3 text-xs font-bold text-slate-700 inline-flex items-center gap-2">
      <Loader2 className="w-4 h-4 animate-spin" />
      {label}
    </div>
  </div>
);
