import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Tag } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import {
  TAG_COLORS,
  cacheTagPalette,
  createUserTag,
  fetchUserTags,
  loadTagPalette,
  normalizeTagName,
  tagColorOf,
  type UserTag,
} from '../lib/tags';

interface TagSelectorProps {
  userId?: string;
  selected: string[];
  onChange: (tags: string[]) => void;
  max?: number;
  compact?: boolean;
}

export const TagSelector: React.FC<TagSelectorProps> = ({
  userId,
  selected,
  onChange,
  max = 6,
  compact = false,
}) => {
  const [resolvedUserId, setResolvedUserId] = useState(userId);
  const [palette, setPalette] = useState<UserTag[]>(() => loadTagPalette());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(TAG_COLORS[0]);

  useEffect(() => {
    if (userId) {
      setResolvedUserId(userId);
      return;
    }
    let alive = true;
    void supabase.auth
      .getUser()
      .then(({ data }) => {
        if (alive && data.user?.id) setResolvedUserId(data.user.id);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    let alive = true;
    void fetchUserTags(resolvedUserId).then((tags) => {
      if (alive) setPalette(tags);
    });
    return () => {
      alive = false;
    };
  }, [resolvedUserId]);

  // Tag yang sudah dipakai di log lama tetap tampil walau belum ada di palet.
  const chips = useMemo(() => {
    const list = [...palette];
    for (const name of selected) {
      if (!list.some((tag) => tag.name.toLowerCase() === name.toLowerCase())) {
        list.push({ name, color: tagColorOf(name, palette) });
      }
    }
    return list;
  }, [palette, selected]);

  const toggle = (name: string) => {
    const exists = selected.some((tag) => tag.toLowerCase() === name.toLowerCase());
    if (exists) {
      onChange(selected.filter((tag) => tag.toLowerCase() !== name.toLowerCase()));
      return;
    }
    if (selected.length >= max) {
      toast.error(`Maksimal ${max} tag per sesi`);
      return;
    }
    onChange([...selected, name]);
  };

  const handleCreate = async () => {
    const clean = normalizeTagName(newName);
    if (!clean) {
      setCreating(false);
      return;
    }
    const existing = chips.find(
      (tag) => tag.name.toLowerCase() === clean.toLowerCase()
    );
    if (existing) {
      if (!selected.some((tag) => tag.toLowerCase() === clean.toLowerCase())) {
        toggle(existing.name);
      }
      setCreating(false);
      setNewName('');
      return;
    }
    const tag = await createUserTag(resolvedUserId, clean, newColor);
    setPalette((prev) => {
      const next = [...prev.filter((item) => item.name.toLowerCase() !== tag.name.toLowerCase()), tag];
      cacheTagPalette(next);
      return next;
    });
    if (selected.length < max) onChange([...selected, tag.name]);
    setCreating(false);
    setNewName('');
    setNewColor(TAG_COLORS[0]);
  };

  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      <div className="flex flex-wrap items-center gap-1.5">
        {chips.length === 0 && !creating && (
          <span className="text-[11px] text-slate-400">
            Belum ada tag. Bikin tag sendiri (mis. {`"Listening N3"`}).
          </span>
        )}
        {chips.map((tag) => {
          const active = selected.some(
            (name) => name.toLowerCase() === tag.name.toLowerCase()
          );
          return (
            <button
              key={tag.name}
              type="button"
              onClick={() => toggle(tag.name)}
              className="px-2 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer"
              style={
                active
                  ? {
                      backgroundColor: tag.color,
                      borderColor: tag.color,
                      color: '#fff',
                    }
                  : {
                      backgroundColor: `${tag.color}18`,
                      borderColor: `${tag.color}66`,
                      color: tag.color,
                    }
              }
            >
              {tag.name}
            </button>
          );
        })}

        {creating ? (
          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full border border-slate-300 bg-white">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleCreate();
                }
                if (e.key === 'Escape') {
                  setCreating(false);
                  setNewName('');
                }
              }}
              placeholder="Nama tag"
              maxLength={24}
              className="w-24 bg-transparent text-[11px] font-semibold text-slate-800 focus:outline-none"
            />
            <span className="flex items-center gap-1">
              {TAG_COLORS.slice(0, 6).map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => setNewColor(color)}
                  aria-label={`Warna ${color}`}
                  className={`w-3 h-3 rounded-full cursor-pointer ${
                    newColor === color ? 'ring-2 ring-offset-1 ring-slate-500' : ''
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </span>
            <button
              type="button"
              onClick={() => void handleCreate()}
              className="text-[10px] font-extrabold text-rose-600 cursor-pointer"
            >
              OK
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="px-2 py-1 rounded-full text-[11px] font-bold border border-dashed border-slate-300 text-slate-500 hover:border-rose-400 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Tag
          </button>
        )}
      </div>

      {!compact && (
        <p className="text-[11px] text-slate-400 inline-flex items-center gap-1">
          <Tag className="w-3 h-3" />
          Tag dipakai buat filter & statistik materi nanti.
        </p>
      )}
    </div>
  );
};
