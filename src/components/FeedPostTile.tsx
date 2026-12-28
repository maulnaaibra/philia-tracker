import React, { useEffect, useState } from 'react';
import { Heart, MessageCircle, Play } from 'lucide-react';
import type { FeedPost, FeedReactionChip } from '../lib/feedPosts';
import {
  deriveThreadTitle,
  formatFeedTime,
  getThreadPreview,
} from '../lib/feedPosts';
import { getCategoryMeta } from '../types';
import { useProfilePreview } from '../lib/profilePreview';
import { UserAvatar } from './UserAvatar';

interface FeedPostTileProps {
  post: FeedPost;
  reactions?: FeedReactionChip[];
  active?: boolean;
  variant?: 'list' | 'gallery';
  onOpen: (post: FeedPost) => void;
}

/**
 * Kartu thread ala Discord Forum Channel.
 * - variant="list" (default forum): baris horizontal, judul + snippet di kiri, thumbnail persegi rapi di kanan.
 * - variant="gallery" (dipakai di Gallery & Profile): kartu vertikal ringkas.
 * Anti-pecah: alt="" + onError otomatis menyembunyikan thumbnail yang gagal dimuat.
 */
export const FeedPostTile: React.FC<FeedPostTileProps> = ({
  post,
  reactions = [],
  active = false,
  variant = 'gallery',
  onOpen,
}) => {
  const [, setTick] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [post.mediaUrl]);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const title = deriveThreadTitle(post);
  const preview = getThreadPreview(post);
  const hasMedia =
    Boolean(post.mediaUrl) && post.mediaType !== 'none' && !imgFailed;
  const categoryLabel = post.contextCategory
    ? getCategoryMeta(post.contextCategory).shortLabel
    : null;
  const activityIso = post.lastActivityAt || post.createdAt;
  const topReactions = reactions.slice(0, 3);

  const previewCtx = useProfilePreview();
  const openAuthor = (event: React.MouseEvent) => {
    event.stopPropagation();
    previewCtx?.openProfile({
      handle: post.username || post.userName,
      name: post.userName,
      avatarUrl: post.avatarUrl,
      frame: post.avatarFrame,
    });
  };

  if (variant === 'list') {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(post)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onOpen(post);
          }
        }}
        className={`group text-left w-full rounded-xl border px-3.5 py-3 flex items-start gap-3.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--db-ink-muted)] ${
          active
            ? 'bg-[var(--db-surface-subtle)] border-[var(--db-ink-faint)]/60'
            : 'bg-[var(--db-surface)] border-[var(--db-border)] hover:bg-[var(--db-surface-subtle)]/65 hover:border-[var(--db-ink-faint)]/40'
        }`}
      >
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-[14.5px] font-semibold text-[var(--db-ink)] leading-snug truncate">
              {title}
            </h3>
            {categoryLabel && (
              <span className="shrink-0 px-1.5 py-0.5 rounded bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-[10.5px] font-medium text-[var(--db-ink-muted)]">
                {categoryLabel}
              </span>
            )}
          </div>

          <p className="text-[13px] leading-snug truncate">
            <span className="font-medium text-[var(--db-ink)]/90">
              {preview.author}:
            </span>{' '}
            <span className="text-[var(--db-ink-muted)]">{preview.text}</span>
          </p>

          <div className="flex items-center gap-2.5 flex-wrap pt-1 text-[11.5px] text-[var(--db-ink-muted)]">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <MessageCircle className="w-3.5 h-3.5 text-[var(--db-ink-faint)]" />
              {post.replyCount}
            </span>
            <span className="text-[var(--db-ink-faint)]">•</span>
            <span
              className="truncate"
              title={new Date(activityIso).toLocaleString('id-ID')}
            >
              {formatFeedTime(activityIso)}
            </span>
            {post.likeCount > 0 && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Heart
                  className={`w-3 h-3 ${
                    post.likedByMe
                      ? 'fill-[var(--db-ink)] text-[var(--db-ink)]'
                      : 'text-[var(--db-ink-faint)]'
                  }`}
                />
                {post.likeCount}
              </span>
            )}
            {topReactions.length > 0 && (
              <div className="flex items-center gap-1">
                {topReactions.map((chip) => (
                  <span
                    key={chip.emoji}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10.5px] leading-none tabular-nums ${
                      chip.mine
                        ? 'bg-[var(--db-surface-subtle)] border-[var(--db-ink-faint)]/60 text-[var(--db-ink)] font-semibold'
                        : 'bg-[var(--db-bg)] border-[var(--db-border)] text-[var(--db-ink-muted)]'
                    }`}
                  >
                    <span>{chip.emoji}</span>
                    <span>{chip.count}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {hasMedia && (
          <div className="relative w-[68px] h-[68px] shrink-0 rounded-lg overflow-hidden border border-[var(--db-border)] bg-black/25">
            {post.mediaType === 'video' ? (
              <>
                <video
                  src={post.mediaUrl}
                  muted
                  playsInline
                  preload="metadata"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
                <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                  <span className="w-6 h-6 rounded-full bg-black/70 text-white flex items-center justify-center">
                    <Play className="w-3 h-3 fill-white ml-0.5" />
                  </span>
                </span>
              </>
            ) : (
              <img
                src={post.mediaUrl}
                alt=""
                loading="lazy"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(post)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(post);
        }
      }}
      className={`group text-left w-full rounded-xl border p-3 flex flex-col gap-2.5 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--db-ink-muted)] ${
        active
          ? 'bg-[var(--db-surface-subtle)] border-[var(--db-ink-faint)]/60'
          : 'bg-[var(--db-surface)] border-[var(--db-border)] hover:bg-[var(--db-surface-subtle)]/65 hover:border-[var(--db-ink-faint)]/40'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={openAuthor}
          title="Lihat profil"
          className="shrink-0 rounded-full cursor-pointer"
        >
          <UserAvatar
            name={post.userName}
            avatarUrl={post.avatarUrl}
            frame={post.avatarFrame}
            sizeClass="w-5 h-5"
            textSizeClass="text-[9px]"
            ringClass=""
          />
        </button>
        <button
          type="button"
          onClick={openAuthor}
          className="text-[11.5px] font-medium text-[var(--db-ink-muted)] truncate hover:text-[var(--db-ink)] hover:underline cursor-pointer"
        >
          {post.userName}
        </button>
        <span className="text-[10.5px] text-[var(--db-ink-faint)] ml-auto shrink-0">
          {formatFeedTime(activityIso)}
        </span>
      </div>

      <div className="space-y-1 min-w-0">
        <h3 className="text-[14px] font-semibold text-[var(--db-ink)] leading-snug line-clamp-2">
          {title}
        </h3>
        <p className="text-[12px] text-[var(--db-ink-muted)] line-clamp-1">
          {preview.author}: {preview.text}
        </p>
      </div>

      {hasMedia && (
        <div className="relative rounded-lg overflow-hidden border border-[var(--db-border)] bg-black/25 aspect-[16/10]">
          {post.mediaType === 'video' ? (
            <>
              <video
                src={post.mediaUrl}
                muted
                playsInline
                preload="metadata"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                <span className="w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center">
                  <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                </span>
              </span>
            </>
          ) : (
            <img
              src={post.mediaUrl}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          )}
        </div>
      )}

      <div className="flex items-center gap-2.5 flex-wrap pt-0.5 text-[11px] text-[var(--db-ink-muted)]">
        <span className="inline-flex items-center gap-1 tabular-nums">
          <MessageCircle className="w-3.5 h-3.5 text-[var(--db-ink-faint)]" />
          {post.replyCount}
        </span>
        {post.likeCount > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Heart
              className={`w-3.5 h-3.5 ${
                post.likedByMe
                  ? 'fill-[var(--db-ink)] text-[var(--db-ink)]'
                  : 'text-[var(--db-ink-faint)]'
              }`}
            />
            {post.likeCount}
          </span>
        )}
        {topReactions.map((chip) => (
          <span
            key={chip.emoji}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border border-[var(--db-border)] bg-[var(--db-bg)] text-[10.5px] leading-none tabular-nums"
          >
            <span>{chip.emoji}</span>
            <span>{chip.count}</span>
          </span>
        ))}
        {categoryLabel && (
          <span className="ml-auto px-1.5 py-0.5 rounded bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-[10px] font-medium text-[var(--db-ink-muted)]">
            {categoryLabel}
          </span>
        )}
      </div>
    </div>
  );
};
