import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';

interface RawEmojiGroup {
  name: string;
  slug: string;
  emojis: Array<[string, string]>;
}

let cachedEmojiGroups: RawEmojiGroup[] | null = null;

const CATEGORY_LABELS: Record<string, string> = {
  smileys_emotion: 'Senyum',
  people_body: 'Orang',
  animals_nature: 'Hewan',
  food_drink: 'Makanan',
  activities: 'Aktivitas',
  travel_places: 'Jalan',
  objects: 'Benda',
  symbols: 'Simbol',
  flags: 'Bendera',
};

export const QUICK_REACTIONS = ['❤️', '🔥', '😂', '👏', '😮', '🥹', '💀', '🎉'];

interface EmojiPickerProps {
  onPick: (emoji: string) => void;
  onClose: () => void;
  title?: string;
}

export const EmojiPicker: React.FC<EmojiPickerProps> = ({
  onPick,
  onClose,
  title = 'Pilih reaksi',
}) => {
  const [groups, setGroups] = useState<RawEmojiGroup[]>(
    () => cachedEmojiGroups ?? []
  );
  const [query, setQuery] = useState('');
  const [activeSlug, setActiveSlug] = useState<string>(
    cachedEmojiGroups?.[0]?.slug ?? 'smileys_emotion'
  );

  useEffect(() => {
    if (cachedEmojiGroups) return;
    let active = true;
    void import('../data/emojiGroups.json').then((mod) => {
      const loaded = (mod.default ?? mod) as RawEmojiGroup[];
      cachedEmojiGroups = loaded;
      if (!active) return;
      setGroups(loaded);
      setActiveSlug((prev) => prev || loaded[0]?.slug || 'smileys_emotion');
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const out: Array<[string, string]> = [];
    for (const group of groups) {
      for (const item of group.emojis) {
        if (item[0] === q || item[1].toLowerCase().includes(q)) {
          out.push(item);
          if (out.length >= 160) break;
        }
      }
      if (out.length >= 160) break;
    }
    return out;
  }, [query, groups]);

  const activeGroup =
    groups.find((group) => group.slug === activeSlug) ?? groups[0];

  const grid = searchResults ?? activeGroup?.emojis ?? [];

  return createPortal(
    <div
      className="fixed inset-0 z-[95] bg-[var(--bg-page,#131314)]/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[82vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <div className="font-bold text-sm text-slate-900">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 pt-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari emoji…"
              autoFocus
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white text-ellipsis"
            />
          </div>
        </div>

        {!query && (
          <>
            <div className="px-3 pt-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Sering dipakai
            </div>
            <div className="px-3 pt-1 flex flex-wrap gap-1">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => onPick(emoji)}
                  className="w-9 h-9 rounded-xl text-xl leading-none hover:bg-slate-100 hover:scale-110 transition cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>

            <div className="px-3 pt-2 flex gap-1 overflow-x-auto pb-1">
              {groups.map((group) => (
                <button
                  key={group.slug}
                  type="button"
                  onClick={() => setActiveSlug(group.slug)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                    activeSlug === group.slug
                      ? 'bg-rose-600 text-white'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {CATEGORY_LABELS[group.slug] ?? group.name}
                </button>
              ))}
            </div>
          </>
        )}

        <div className="flex-1 overflow-y-auto px-3 pb-4 pt-2">
          {query && (
            <div className="text-[11px] text-slate-500 pb-1.5">
              {grid.length} hasil untuk “{query}”
            </div>
          )}
          {grid.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Emoji tidak ditemukan.
            </div>
          ) : (
            <div className="grid grid-cols-8 gap-0.5">
              {grid.map(([emoji, name]) => (
                <button
                  key={`${emoji}-${name}`}
                  type="button"
                  title={name}
                  onClick={() => onPick(emoji)}
                  className="aspect-square rounded-lg text-xl leading-none hover:bg-slate-100 transition cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
