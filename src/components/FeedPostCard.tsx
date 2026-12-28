import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Clock,
  Heart,
  ImageOff,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { FeedPost, FeedReactionChip } from '../lib/feedPosts';
import {
  deriveThreadTitle,
  formatFeedDateTime,
  formatFeedTime,
} from '../lib/feedPosts';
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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [post.mediaUrl]);

  if (!post.mediaUrl || post.mediaType === 'none') {
    return null;
  }

  if (failed) {
    return (
      <div className="w-full rounded-xl border border-[var(--db-border)] bg-[var(--db-surface-subtle)] px-4 py-6 flex items-center justify-center gap-2 text-xs text-[var(--db-ink-muted)]">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>Media tidak tersedia</span>
      </div>
    );
  }

  if (post.mediaType === 'video') {
    return (
      <video
        src={post.mediaUrl}
        controls={!compact}
        muted={compact}
        playsInline
        preload="metadata"
        onClick={onClick}
        onError={() => setFailed(true)}
        className={`w-full rounded-xl bg-black ${
          compact ? 'object-cover cursor-pointer' : 'max-h-[520px]'
        }`}
      />
    );
  }

  return (
    <img
      src={post.mediaUrl}
      alt=""
      loading="lazy"
      onClick={onClick}
      onError={() => setFailed(true)}
      className={`w-full rounded-xl bg-[var(--db-surface-subtle)] object-cover ${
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
    <article className="rounded-xl border border-[var(--db-border)] bg-[var(--db-surface)] p-4 sm:p-5 space-y-3">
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
            <span className="font-semibold text-sm text-[var(--db-ink)] truncate">
              {post.userName}
            </span>
            {post.username && (
              <span className="text-[11px] font-mono text-[var(--db-ink-faint)] truncate">
                @{post.username}
              </span>
            )}
          </div>
          <div className="text-[11px] text-[var(--db-ink-muted)] flex items-center gap-1.5 flex-wrap">
            <Clock className="w-3 h-3" />
            <span title={new Date(post.createdAt).toLocaleString('id-ID')}>
              {formatFeedTime(post.createdAt)}
            </span>
            <span className="text-[var(--db-ink-faint)]">•</span>
            <span className="font-mono text-[10px] text-[var(--db-ink-faint)]">
              {formatFeedDateTime(post.createdAt)}
            </span>
            {meta && (
              <>
                <span className="text-[var(--db-ink-faint)]">•</span>
                <span className="inline-flex items-center gap-1 font-medium text-[var(--db-ink-muted)]">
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
            title="Hapus thread"
            className="p-1.5 rounded-lg text-[var(--db-ink-faint)] hover:text-red-500 hover:bg-red-500/10 transition cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </header>

      {post.contextTitle && (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-[11px] text-[var(--db-ink-muted)] max-w-full">
          <span className="truncate">
            Sesi: <b className="text-[var(--db-ink)]">{post.contextTitle}</b>
          </span>
          {post.contextMinutes ? (
            <span className="text-[var(--db-ink-faint)] shrink-0">
              • {post.contextMinutes} mnt
            </span>
          ) : null}
        </div>
      )}

      <MediaBlock post={post} onClick={() => onOpenMedia?.(post)} />

      {post.body && (
        <p className="text-sm text-[var(--db-ink)] whitespace-pre-wrap break-words leading-relaxed">
          {post.body}
        </p>
      )}

      <footer className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={() => onToggleLike?.(post)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer border ${
            post.likedByMe
              ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)] border-[var(--db-ink-faint)]/60'
              : 'text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] border-transparent'
          }`}
        >
          <Heart
            className={`w-3.5 h-3.5 ${
              post.likedByMe ? 'fill-[var(--db-ink)] text-[var(--db-ink)]' : ''
            }`}
          />
          {post.likeCount > 0 ? post.likeCount : 'Suka'}
        </button>

        {reactions.map((chip) => (
          <button
            key={chip.emoji}
            type="button"
            onClick={() => onReact?.(post, chip.emoji)}
            title={chip.mine ? 'Hapus reaksi' : 'Beri reaksi'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium transition cursor-pointer border ${
              chip.mine
                ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)] border-[var(--db-ink-faint)]/60'
                : 'bg-[var(--db-bg)] text-[var(--db-ink-muted)] border-[var(--db-border)] hover:bg-[var(--db-surface-subtle)]'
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
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[var(--db-bg)] border border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer"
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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [post?.mediaUrl]);

  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, onClose]);

  if (!post || !post.mediaUrl || post.mediaType === 'none') return null;

  return createPortal(
    <div
      data-app-surface="dashboard-portal"
      className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="rounded-xl border border-white/[0.08] bg-[#13151a] text-[#f3f4f6] shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08]">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">
              {deriveThreadTitle(post)}
            </div>
            <div className="text-[11px] text-neutral-400 truncate">
              {post.userName}
              {post.contextTitle ? ` • ${post.contextTitle}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 sm:p-4 space-y-3">
          {failed ? (
            <div className="w-full rounded-lg border border-white/[0.08] bg-black/30 py-14 flex items-center justify-center gap-2 text-xs text-neutral-400">
              <ImageOff className="w-4 h-4" />
              <span>Media tidak tersedia</span>
            </div>
          ) : post.mediaType === 'video' ? (
            <video
              src={post.mediaUrl}
              controls
              autoPlay
              playsInline
              onError={() => setFailed(true)}
              className="w-full rounded-lg bg-black max-h-[70vh]"
            />
          ) : (
            <img
              src={post.mediaUrl}
              alt=""
              onError={() => setFailed(true)}
              className="w-full rounded-lg object-contain max-h-[70vh] bg-black"
            />
          )}
          {post.body && (
            <p className="text-sm text-neutral-200 whitespace-pre-wrap break-words leading-relaxed">
              {post.body}
            </p>
          )}
          <div className="text-[11px] text-neutral-400 flex items-center gap-2 flex-wrap">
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
