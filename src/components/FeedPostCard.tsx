import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Clock,
  Heart,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { FeedPost, FeedReactionChip } from '../lib/feedPosts';
import { formatFeedDateTime, formatFeedTime } from '../lib/feedPosts';
import { EmojiPicker } from './EmojiPicker';
import { getCategoryMeta } from '../types';
import { UserAvatar } from './UserAvatar';

interface FeedPostCardProps {
  post: FeedPost;
  currentUserId?: string;
  reactions?: FeedReactionChip[];
  onReact?: (post: FeedPost, emoji: string) => void;
  onDelete?: (post: FeedPost) => void;
  onToggleLike?: (post: FeedPost) => void;
  onOpenMedia?: (post: FeedPost) => void;
}

const MediaBlock: React.FC<{
  post: FeedPost;
  onClick?: () => void;
  compact?: boolean;
}> = ({ post, onClick, compact }) => {
  if (post.mediaType === 'video') {
    return (
      <video
        src={post.mediaUrl}
        controls={!compact}
        muted={compact}
        playsInline
        preload="metadata"
        onClick={onClick}
        className={`w-full rounded-xl bg-black ${
          compact ? 'object-cover cursor-pointer' : 'max-h-[520px]'
        }`}
      />
    );
  }
  return (
    <img
      src={post.mediaUrl}
      alt={post.body || 'Jejak immersion'}
      loading="lazy"
      onClick={onClick}
      className={`w-full rounded-xl bg-slate-100 object-cover ${
        compact ? 'cursor-pointer' : 'max-h-[560px] cursor-zoom-in'
      }`}
    />
  );
};

export const FeedPostCard: React.FC<FeedPostCardProps> = ({
  post,
  currentUserId,
  reactions = [],
  onReact,
  onDelete,
  onToggleLike,
  onOpenMedia,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  // Segarkan label waktu ("baru saja diupload" -> "1 menit lalu") tiap menit.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const meta = post.contextCategory
    ? getCategoryMeta(post.contextCategory)
    : null;
  const isOwn = currentUserId === post.userId;

  return (
    <article className="card-pro p-4 sm:p-5 space-y-3">
      <header className="flex items-start gap-3">
        <UserAvatar
          name={post.userName}
          avatarUrl={post.avatarUrl}
          frame={post.avatarFrame}
          sizeClass="w-10 h-10"
          textSizeClass="text-sm"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-bold text-sm text-slate-900 truncate">
              {post.userName}
            </span>
            {post.username && (
              <span className="text-[11px] font-mono text-slate-400 truncate">
                @{post.username}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
            <Clock className="w-3 h-3" />
            <span title={new Date(post.createdAt).toLocaleString('id-ID')}>
              {formatFeedTime(post.createdAt)}
            </span>
            <span className="text-slate-300">•</span>
            <span className="font-mono text-[10px] text-slate-400">
              {formatFeedDateTime(post.createdAt)}
            </span>
            {meta && (
              <>
                <span className="text-slate-300">•</span>
                <span
                  className="inline-flex items-center gap-1 font-semibold"
                  style={{ color: meta.color }}
                >
                  <BookOpen className="w-3 h-3" />
                  {meta.shortLabel}
                </span>
              </>
            )}
          </div>
        </div>
        {isOwn && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(post)}
            title="Hapus jejak"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </header>

      {post.contextTitle && (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 max-w-full">
          <span className="truncate">
            Sesi: <b className="text-slate-800">{post.contextTitle}</b>
          </span>
          {post.contextMinutes ? (
            <span className="text-slate-400 shrink-0">
              • {post.contextMinutes} mnt
            </span>
          ) : null}
        </div>
      )}

      <MediaBlock post={post} onClick={() => onOpenMedia?.(post)} />

      {post.body && (
        <p className="text-sm text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
          {post.body}
        </p>
      )}

      <footer className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={() => onToggleLike?.(post)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
            post.likedByMe
              ? 'bg-rose-50 text-rose-600 border border-rose-200'
              : 'text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-transparent'
          }`}
        >
          <Heart
            className={`w-4 h-4 ${post.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`}
          />
          {post.likeCount > 0 ? post.likeCount : 'Suka'}
        </button>

        {reactions.map((chip) => (
          <button
            key={chip.emoji}
            type="button"
            onClick={() => onReact?.(post, chip.emoji)}
            title={chip.mine ? 'Hapus reaksi' : 'Beri reaksi'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold transition cursor-pointer border ${
              chip.mine
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <span className="text-sm leading-none">{chip.emoji}</span>
            <span className="tabular-nums">{chip.count}</span>
          </button>
        ))}

        {onReact && (
          <div className="relative">
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              title="Tambah reaksi"
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-slate-50 border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            {pickerOpen && (
              <EmojiPicker
                title="Pilih reaksi"
                onClose={() => setPickerOpen(false)}
                onPick={(emoji) => {
                  onReact(post, emoji);
                  setPickerOpen(false);
                }}
              />
            )}
          </div>
        )}
      </footer>
    </article>
  );
};

export const FeedMediaModal: React.FC<{
  post: FeedPost | null;
  onClose: () => void;
}> = ({ post, onClose }) => {
  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, onClose]);

  if (!post) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="text-white text-sm font-bold truncate">
            {post.userName}
            {post.contextTitle ? ` • ${post.contextTitle}` : ''}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 sm:p-4 space-y-3">
          {post.mediaType === 'video' ? (
            <video
              src={post.mediaUrl}
              controls
              autoPlay
              playsInline
              className="w-full rounded-xl bg-black max-h-[70vh]"
            />
          ) : (
            <img
              src={post.mediaUrl}
              alt={post.body || 'Jejak immersion'}
              className="w-full rounded-xl object-contain max-h-[70vh] bg-black"
            />
          )}
          {post.body && (
            <p className="text-sm text-slate-200 whitespace-pre-wrap break-words">
              {post.body}
            </p>
          )}
          <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap">
            <span>{formatFeedTime(post.createdAt)}</span>
            <span>•</span>
            <span className="font-mono">{formatFeedDateTime(post.createdAt)}</span>
            {post.contextMinutes ? (
              <span>• {post.contextMinutes} menit</span>
            ) : null}
            {post.likeCount > 0 ? <span>• {post.likeCount} suka</span> : null}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export { MediaBlock };
