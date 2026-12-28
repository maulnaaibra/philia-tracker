import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  Heart,
  ImageOff,
  Link2,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Reply as ReplyIcon,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  createFeedReply,
  deleteFeedReply,
  deriveThreadTitle,
  fetchFeedReplies,
  formatDiscordDateDivider,
  formatDiscordTimeOnly,
  formatDiscordTimestamp,
  isCompactReplyGroup,
  isSameCalendarDay,
  subscribeFeedRealtime,
  updateFeedPost,
  updateFeedReplyBody,
  uploadReplyMedia,
  type FeedPost,
  type FeedReactionChip,
  type FeedReply,
} from '../lib/feedPosts';
import { getCategoryMeta } from '../types';
import { EmojiPicker } from './EmojiPicker';
import { AppIcon } from './AppIcon';
import { useProfilePreview } from '../lib/profilePreview';
import { UserAvatar } from './UserAvatar';

interface PendingReplyMedia {
  url: string;
  path: string;
  type: 'image' | 'video' | 'audio';
}

interface FeedThreadProps {
  post: FeedPost;
  currentUserId?: string;
  currentUserName?: string;
  currentUserAvatar?: string | null;
  currentUserFrame?: string | null;
  reactions?: FeedReactionChip[];
  isFollowing?: boolean;
  showBackButton?: boolean;
  onToggleFollow?: (postId: string) => void;
  onCopyLink?: (post: FeedPost) => void;
  onToggleLike?: (post: FeedPost) => void;
  onReact?: (post: FeedPost, emoji: string) => void;
  onDelete?: (post: FeedPost) => void;
  onOpenMedia?: (post: FeedPost) => void;
  onClose?: () => void;
  onReplyActivity?: (
    postId: string,
    info: {
      delta: number;
      lastActivityAt?: string;
      lastReplyAuthor?: string;
      lastReplyBody?: string;
    }
  ) => void;
  onPostUpdated?: (
    postId: string,
    patch: { title?: string | null; body?: string }
  ) => void;
}

const URL_REGEX = /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?"'])/g;

function renderLinkedText(text: string): React.ReactNode {
  const parts = text.split(URL_REGEX);
  return parts.map((part, idx) => {
    if (part.startsWith('http://') || part.startsWith('https://')) {
      return (
        <a
          key={`${idx}-${part}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[var(--db-accent,var(--accent,#a8c7fa))] hover:underline break-all"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const SafeMediaImage: React.FC<{
  src: string;
  className?: string;
  onClick?: () => void;
}> = ({ src, className = '', onClick }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src) return null;
  if (failed) {
    return (
      <div className="rounded-lg border border-[var(--db-border)] bg-[var(--db-surface-subtle)] px-3 py-4 inline-flex items-center gap-2 text-xs text-[var(--db-ink-muted)] max-w-full">
        <ImageOff className="w-4 h-4 shrink-0" />
        <span>Media tidak tersedia</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onClick={onClick}
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

const DateDivider: React.FC<{ label: string }> = ({ label }) => (
  <div className="flex items-center gap-3 my-4 select-none">
    <div className="h-px flex-1 bg-[var(--db-border)]" />
    <span className="text-[11px] font-medium text-[var(--db-ink-faint)] whitespace-nowrap">
      {label}
    </span>
    <div className="h-px flex-1 bg-[var(--db-border)]" />
  </div>
);

/**
 * Panel thread gaya Discord Forum Channel:
 * Header sticky, timeline percakapan berurutan (OP + pembatas tanggal + badge OP + compact grouping),
 * dan composer sticky di bagian bawah.
 */
export const FeedThread: React.FC<FeedThreadProps> = ({
  post,
  currentUserId,
  currentUserName = 'Kamu',
  currentUserAvatar = null,
  currentUserFrame = null,
  reactions = [],
  isFollowing = false,
  showBackButton = false,
  onToggleFollow,
  onCopyLink,
  onToggleLike,
  onReact,
  onDelete,
  onOpenMedia,
  onClose,
  onReplyActivity,
  onPostUpdated,
}) => {
  const [replies, setReplies] = useState<FeedReply[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pendingMedia, setPendingMedia] = useState<PendingReplyMedia | null>(
    null
  );
  const [uploading, setUploading] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);
  const [lightboxFailed, setLightboxFailed] = useState(false);
  const [titleOverride, setTitleOverride] = useState<string | null | undefined>(
    undefined
  );
  const [bodyOverride, setBodyOverride] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [postDraft, setPostDraft] = useState('');
  const [savingPost, setSavingPost] = useState(false);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [savingReply, setSavingReply] = useState(false);
  const [replyTarget, setReplyTarget] = useState<FeedReply | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const postId = post.id;

  const load = useCallback(async () => {
    const rows = await fetchFeedReplies(postId);
    setReplies(rows);
    setLoading(false);
    return rows;
  }, [postId]);

  useEffect(() => {
    setLoading(true);
    setReplies([]);
    setPendingMedia(null);
    setDraft('');
    setTitleOverride(undefined);
    setBodyOverride(null);
    setEditingPost(false);
    setEditingReplyId(null);
    setReplyTarget(null);
    setLightbox(null);
    void load().then(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    });
  }, [load]);

  // Realtime subscription + polling ringan 25 detik sebagai cadangan.
  useEffect(() => {
    const unsubscribe = subscribeFeedRealtime((table) => {
      if (table === 'feed_post_replies') {
        void fetchFeedReplies(postId).then(setReplies);
      }
    });
    const id = window.setInterval(() => {
      void fetchFeedReplies(postId).then(setReplies);
    }, 25_000);
    return () => {
      unsubscribe();
      window.clearInterval(id);
    };
  }, [postId]);

  useEffect(() => {
    setLightboxFailed(false);
  }, [lightbox]);

  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox]);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      }
    });
  };

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUserId) return;
    setUploading(true);
    try {
      const uploaded = await uploadReplyMedia(currentUserId, file);
      setPendingMedia(uploaded);
      composerRef.current?.focus();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengunggah lampiran.'
      );
    } finally {
      setUploading(false);
    }
  };

  const send = async () => {
    const body = draft.trim();
    if ((!body && !pendingMedia) || sending || uploading || !currentUserId) {
      return;
    }
    const mediaToSend = pendingMedia;
    const targetToSend = replyTarget;
    const nowIso = new Date().toISOString();
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticReply: FeedReply = {
      id: tempId,
      postId,
      userId: currentUserId,
      userName: currentUserName,
      username: '',
      avatarUrl: currentUserAvatar,
      avatarFrame: currentUserFrame,
      body,
      mediaUrl: mediaToSend?.url ?? null,
      mediaType: mediaToSend?.type ?? null,
      mediaPath: mediaToSend?.path ?? null,
      replyToId: targetToSend?.id ?? null,
      createdAt: nowIso,
    };

    setSending(true);
    setDraft('');
    setPendingMedia(null);
    setReplyTarget(null);
    setReplies((prev) => [...prev, optimisticReply]);
    scrollToBottom();

    try {
      await createFeedReply(
        postId,
        currentUserId,
        body,
        mediaToSend,
        targetToSend?.id ?? null
      );
      await load();
      const snippet =
        body ||
        (mediaToSend?.type === 'video'
          ? 'Mengirim video'
          : mediaToSend?.type === 'audio'
            ? 'Mengirim audio'
            : mediaToSend?.type === 'image'
              ? 'Mengirim gambar'
              : '');
      onReplyActivity?.(postId, {
        delta: 1,
        lastActivityAt: nowIso,
        lastReplyAuthor: currentUserName,
        lastReplyBody: snippet,
      });
      scrollToBottom();
    } catch (err: unknown) {
      console.error('[feed] gagal mengirim balasan', err);
      setReplies((prev) => prev.filter((item) => item.id !== tempId));
      setDraft(body);
      setPendingMedia(mediaToSend);
      setReplyTarget(targetToSend);
      toast.error('Gagal mengirim pesan. Coba lagi.');
    } finally {
      setSending(false);
    }
  };

  const removeReply = async (reply: FeedReply) => {
    const isOptimistic = reply.id.startsWith('temp-');
    if (isOptimistic) return;
    try {
      await deleteFeedReply(reply);
      setReplies((prev) => prev.filter((item) => item.id !== reply.id));
      onReplyActivity?.(postId, { delta: -1 });
    } catch {
      toast.error('Gagal menghapus pesan.');
    }
  };

  const canDeleteReply = (reply: FeedReply) =>
    !reply.id.startsWith('temp-') &&
    (reply.userId === currentUserId || post.userId === currentUserId);

  const displayTitle =
    titleOverride !== undefined
      ? deriveThreadTitle({
          title: titleOverride,
          body: bodyOverride ?? post.body,
          contextTitle: post.contextTitle,
        })
      : deriveThreadTitle(post);
  const displayBody = bodyOverride ?? post.body;
  const hasPostMedia = Boolean(post.mediaUrl) && post.mediaType !== 'none';
  const categoryLabel = post.contextCategory
    ? getCategoryMeta(post.contextCategory).shortLabel
    : null;

  const startEditPost = () => {
    setTitleDraft(titleOverride !== undefined ? titleOverride ?? '' : post.title ?? '');
    setPostDraft(displayBody);
    setEditingPost(true);
  };

  const savePost = async () => {
    if (savingPost) return;
    setSavingPost(true);
    try {
      const nextTitle = titleDraft.trim() || null;
      const nextBody = postDraft.trim();
      await updateFeedPost(post.id, { title: nextTitle, body: nextBody });
      setTitleOverride(nextTitle);
      setBodyOverride(nextBody);
      setEditingPost(false);
      onPostUpdated?.(post.id, { title: nextTitle, body: nextBody });
    } catch {
      toast.error('Gagal menyimpan perubahan.');
    } finally {
      setSavingPost(false);
    }
  };

  const startEditReply = (reply: FeedReply) => {
    setEditingReplyId(reply.id);
    setReplyDraft(reply.body);
  };

  const saveReply = async (reply: FeedReply) => {
    if (savingReply || !replyDraft.trim()) return;
    setSavingReply(true);
    try {
      await updateFeedReplyBody(reply.id, replyDraft);
      const clean = replyDraft.trim();
      setReplies((prev) =>
        prev.map((item) =>
          item.id === reply.id ? { ...item, body: clean } : item
        )
      );
      setEditingReplyId(null);
    } catch {
      toast.error('Gagal menyimpan perubahan pesan.');
    } finally {
      setSavingReply(false);
    }
  };

  const preview = useProfilePreview();
  const openUser = (user: {
    username?: string;
    name: string;
    avatarUrl?: string | null;
    frame?: string | null;
  }) => {
    preview?.openProfile({
      handle: user.username || user.name,
      name: user.name,
      avatarUrl: user.avatarUrl,
      frame: user.frame,
    });
  };

  return (
    <div className="flex flex-col min-h-0 h-full bg-[var(--db-bg)]">
      {/* Sticky header */}
      <header className="shrink-0 flex items-center gap-2 px-3 sm:px-4 h-12 border-b border-[var(--db-border)] bg-[var(--db-surface)]">
        {showBackButton && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke daftar thread"
            className="p-1.5 -ml-1 rounded-lg text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}
        <MessageSquare className="w-4 h-4 text-[var(--db-ink-faint)] shrink-0" />
        <h2 className="text-[14px] font-semibold text-[var(--db-ink)] truncate flex-1 min-w-0">
          {displayTitle}
        </h2>
        <div className="flex items-center gap-1 shrink-0">
          {onToggleFollow && (
            <button
              type="button"
              onClick={() => onToggleFollow(post.id)}
              title={isFollowing ? 'Berhenti mengikuti thread' : 'Ikuti thread'}
              className={`h-7 px-2 rounded-md border text-[11.5px] font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                isFollowing
                  ? 'bg-[var(--db-surface-subtle)] border-[var(--db-ink-faint)]/60 text-[var(--db-ink)]'
                  : 'bg-transparent border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)]'
              }`}
            >
              {isFollowing ? (
                <>
                  <BellOff className="w-3 h-3" />
                  <span className="hidden sm:inline">Mengikuti</span>
                </>
              ) : (
                <>
                  <Bell className="w-3 h-3" />
                  <span className="hidden sm:inline">Ikuti</span>
                </>
              )}
            </button>
          )}
          {onCopyLink && (
            <button
              type="button"
              onClick={() => onCopyLink(post)}
              title="Salin link thread"
              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
          )}
          {post.userId === currentUserId && (
            <button
              type="button"
              onClick={startEditPost}
              title="Edit thread"
              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {post.userId === currentUserId && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(post)}
              title="Hapus thread"
              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--db-ink-muted)] hover:text-red-500 hover:bg-red-500/10 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          {onClose && !showBackButton && (
            <button
              type="button"
              onClick={onClose}
              title="Tutup thread"
              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* Scrollable Discord-style timeline */}
      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-4 py-4"
      >
        {/* OP message */}
        <article className="space-y-3 pb-4 border-b border-[var(--db-border)]">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() =>
                openUser({
                  username: post.username,
                  name: post.userName,
                  avatarUrl: post.avatarUrl,
                  frame: post.avatarFrame,
                })
              }
              title="Lihat profil"
              className="shrink-0 rounded-full cursor-pointer mt-0.5"
            >
              <UserAvatar
                name={post.userName}
                avatarUrl={post.avatarUrl}
                frame={post.avatarFrame}
                sizeClass="w-10 h-10"
                textSizeClass="text-sm"
                ringClass=""
              />
            </button>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    openUser({
                      username: post.username,
                      name: post.userName,
                      avatarUrl: post.avatarUrl,
                      frame: post.avatarFrame,
                    })
                  }
                  className="text-[14px] font-semibold text-[var(--db-ink)] hover:underline cursor-pointer truncate"
                >
                  {post.userName}
                </button>
                <span className="px-1.5 py-0.5 rounded bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-[9.5px] font-semibold uppercase tracking-wide text-[var(--db-ink)]">
                  OP
                </span>
                <span className="text-[11px] text-[var(--db-ink-faint)]">
                  {formatDiscordTimestamp(post.createdAt)}
                </span>
                {categoryLabel && (
                  <span className="px-1.5 py-0.5 rounded bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-[10px] font-medium text-[var(--db-ink-muted)]">
                    {categoryLabel}
                  </span>
                )}
              </div>

              {editingPost ? (
                <div className="space-y-2 pt-1">
                  <input
                    value={titleDraft}
                    onChange={(event) => setTitleDraft(event.target.value)}
                    maxLength={160}
                    placeholder="Judul thread (opsional)"
                    className="w-full px-3 py-1.5 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-sm font-semibold text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-ink-muted)]"
                  />
                  <textarea
                    value={postDraft}
                    onChange={(event) => setPostDraft(event.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder="Isi pesan..."
                    className="w-full px-3 py-2 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-[13.5px] text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-ink-muted)] resize-y"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingPost}
                      onClick={() => void savePost()}
                      className="px-3 py-1.5 rounded-md bg-[var(--db-accent)] text-[var(--db-accent-contrast)] text-xs font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      {savingPost ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingPost(false)}
                      className="px-3 py-1.5 rounded-md border border-[var(--db-border)] bg-[var(--db-surface)] text-xs font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h3 className="text-[17px] font-bold text-[var(--db-ink)] leading-snug break-words">
                    {displayTitle}
                  </h3>
                  {displayBody && (
                    <p className="text-[14px] text-[var(--db-ink)]/90 whitespace-pre-wrap break-words leading-relaxed">
                      {renderLinkedText(displayBody)}
                    </p>
                  )}
                </>
              )}

              {post.contextTitle && (
                <div className="mt-2 border-l-2 border-[var(--db-ink-muted)] bg-[var(--db-surface-subtle)] rounded-r-lg px-3 py-2 flex items-center gap-2.5 max-w-md">
                  <AppIcon
                    processName={post.contextCategory || ''}
                    title={post.contextTitle}
                    sizeClass="w-7 h-7 shrink-0"
                    roundedClass="rounded-md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10.5px] font-medium text-[var(--db-ink-muted)]">
                      Sesi immersion{categoryLabel ? ` • ${categoryLabel}` : ''}
                    </div>
                    <div className="text-[13px] font-semibold text-[var(--db-ink)] truncate">
                      {post.contextTitle}
                    </div>
                    {post.contextMinutes ? (
                      <div className="text-[11px] text-[var(--db-ink-muted)]">
                        {post.contextMinutes} menit
                      </div>
                    ) : null}
                  </div>
                </div>
              )}

              {hasPostMedia && (
                <div className="pt-1.5 max-w-lg">
                  {post.mediaType === 'video' ? (
                    <video
                      src={post.mediaUrl}
                      controls
                      playsInline
                      className="w-full rounded-lg bg-black max-h-80 border border-[var(--db-border)]"
                    />
                  ) : (
                    <SafeMediaImage
                      src={post.mediaUrl}
                      onClick={() => onOpenMedia?.(post)}
                      className="max-h-80 w-auto max-w-full rounded-lg object-cover cursor-zoom-in border border-[var(--db-border)] bg-[var(--db-surface-subtle)]"
                    />
                  )}
                </div>
              )}

              {/* Reaction row */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                <button
                  type="button"
                  onClick={() => onToggleLike?.(post)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer border ${
                    post.likedByMe
                      ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)] border-[var(--db-ink-faint)]/60'
                      : 'bg-[var(--db-surface)] text-[var(--db-ink-muted)] border-[var(--db-border)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)]'
                  }`}
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      post.likedByMe
                        ? 'fill-[var(--db-ink)] text-[var(--db-ink)]'
                        : ''
                    }`}
                  />
                  <span className="tabular-nums">
                    {post.likeCount > 0 ? post.likeCount : 'Suka'}
                  </span>
                </button>

                {reactions.map((chip) => (
                  <button
                    key={chip.emoji}
                    type="button"
                    onClick={() => onReact?.(post, chip.emoji)}
                    title={chip.mine ? 'Hapus reaksi' : 'Beri reaksi'}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition cursor-pointer border ${
                      chip.mine
                        ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)] border-[var(--db-ink-faint)]/60'
                        : 'bg-[var(--db-surface)] text-[var(--db-ink-muted)] border-[var(--db-border)] hover:bg-[var(--db-surface-subtle)]'
                    }`}
                  >
                    <span className="text-[13px] leading-none">{chip.emoji}</span>
                    <span className="tabular-nums">{chip.count}</span>
                  </button>
                ))}

                {onReact && (
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    title="Tambah reaksi"
                    className="inline-flex items-center justify-center w-7 h-7 rounded-md bg-[var(--db-surface)] border border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
                {pickerOpen && onReact && (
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
            </div>
          </div>
        </article>

        {/* Replies stream */}
        <div className="pt-2">
          {loading ? (
            <div className="space-y-3 py-4">
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-full bg-[var(--db-surface-subtle)] animate-pulse shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-32 rounded bg-[var(--db-surface-subtle)] animate-pulse" />
                  <div className="h-4 w-3/4 rounded bg-[var(--db-surface-subtle)] animate-pulse" />
                </div>
              </div>
              <div className="flex gap-3">
                <div className="w-9 h-9 rounded-full bg-[var(--db-surface-subtle)] animate-pulse shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-28 rounded bg-[var(--db-surface-subtle)] animate-pulse" />
                  <div className="h-4 w-2/3 rounded bg-[var(--db-surface-subtle)] animate-pulse" />
                </div>
              </div>
            </div>
          ) : replies.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-[var(--db-ink-faint)]">
              Belum ada balasan di thread ini. Mulai percakapan di bawah.
            </p>
          ) : (
            <div>
              {replies.map((reply, index) => {
                const prev = index > 0 ? replies[index - 1] : undefined;
                const showDivider =
                  index === 0
                    ? !isSameCalendarDay(post.createdAt, reply.createdAt)
                    : !isSameCalendarDay(prev!.createdAt, reply.createdAt);
                const grouped =
                  !showDivider && isCompactReplyGroup(prev, reply);
                const quoted = reply.replyToId
                  ? replies.find((item) => item.id === reply.replyToId)
                  : null;
                const isOp = reply.userId === post.userId;
                const isPending = reply.id.startsWith('temp-');

                return (
                  <React.Fragment key={reply.id}>
                    {showDivider && (
                      <DateDivider
                        label={formatDiscordDateDivider(reply.createdAt)}
                      />
                    )}
                    <div
                      className={`group relative rounded-md px-2 -mx-2 hover:bg-[var(--db-surface-subtle)]/55 transition-colors ${
                        grouped ? 'py-0.5' : 'pt-2.5 pb-0.5 mt-1'
                      } ${isPending ? 'opacity-65' : ''}`}
                    >
                      {quoted && (
                        <div className="flex items-center gap-1.5 pl-12 pb-1 text-[11.5px] text-[var(--db-ink-muted)] truncate">
                          <ReplyIcon className="w-3 h-3 shrink-0 rotate-180 text-[var(--db-ink-faint)]" />
                          <span className="font-semibold text-[var(--db-ink)]/85 shrink-0">
                            {quoted.userName}
                          </span>
                          <span className="truncate">
                            {quoted.body ||
                              (quoted.mediaUrl ? 'Lampiran media' : 'Pesan')}
                          </span>
                        </div>
                      )}

                      <div className="flex items-start gap-3">
                        {grouped ? (
                          <div className="w-9 shrink-0 pt-0.5 text-right select-none">
                            <span className="text-[10px] font-mono text-[var(--db-ink-faint)] opacity-0 group-hover:opacity-100 transition-opacity">
                              {formatDiscordTimeOnly(reply.createdAt)}
                            </span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openUser({
                                username: reply.username,
                                name: reply.userName,
                                avatarUrl: reply.avatarUrl,
                                frame: reply.avatarFrame,
                              })
                            }
                            title="Lihat profil"
                            className="shrink-0 rounded-full cursor-pointer mt-0.5"
                          >
                            <UserAvatar
                              name={reply.userName}
                              avatarUrl={reply.avatarUrl}
                              frame={reply.avatarFrame}
                              sizeClass="w-9 h-9"
                              textSizeClass="text-xs"
                              ringClass=""
                            />
                          </button>
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          {!grouped && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() =>
                                  openUser({
                                    username: reply.username,
                                    name: reply.userName,
                                    avatarUrl: reply.avatarUrl,
                                    frame: reply.avatarFrame,
                                  })
                                }
                                className="text-[13.5px] font-semibold text-[var(--db-ink)] hover:underline cursor-pointer truncate"
                              >
                                {reply.userName}
                              </button>
                              {isOp && (
                                <span className="px-1 py-px rounded bg-[var(--db-surface-subtle)] border border-[var(--db-border)] text-[9px] font-semibold uppercase tracking-wide text-[var(--db-ink)]">
                                  OP
                                </span>
                              )}
                              <span className="text-[11px] text-[var(--db-ink-faint)]">
                                {formatDiscordTimestamp(reply.createdAt)}
                              </span>
                            </div>
                          )}

                          {editingReplyId === reply.id ? (
                            <div className="space-y-1.5 pt-0.5">
                              <textarea
                                value={replyDraft}
                                onChange={(event) =>
                                  setReplyDraft(event.target.value)
                                }
                                rows={2}
                                maxLength={1000}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-[13px] text-[var(--db-ink)] focus:outline-none focus:border-[var(--db-ink-muted)] resize-y"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingReply || !replyDraft.trim()}
                                  onClick={() => void saveReply(reply)}
                                  className="px-2.5 py-1 rounded-md bg-[var(--db-accent)] text-[var(--db-accent-contrast)] text-[11px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                                >
                                  {savingReply ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Check className="w-3 h-3" />
                                  )}
                                  Simpan
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingReplyId(null)}
                                  className="px-2.5 py-1 rounded-md border border-[var(--db-border)] bg-[var(--db-surface)] text-[11px] font-medium text-[var(--db-ink-muted)] cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            </div>
                          ) : (
                            reply.body && (
                              <p className="text-[13.5px] text-[var(--db-ink)]/90 whitespace-pre-wrap break-words leading-relaxed">
                                {renderLinkedText(reply.body)}
                              </p>
                            )
                          )}

                          {reply.mediaUrl && reply.mediaType === 'image' && (
                            <div className="pt-1">
                              <SafeMediaImage
                                src={reply.mediaUrl}
                                onClick={() => setLightbox(reply.mediaUrl)}
                                className="rounded-lg max-h-64 w-auto max-w-full cursor-zoom-in border border-[var(--db-border)] bg-[var(--db-surface-subtle)]"
                              />
                            </div>
                          )}
                          {reply.mediaUrl && reply.mediaType === 'video' && (
                            <video
                              src={reply.mediaUrl}
                              controls
                              playsInline
                              preload="metadata"
                              className="rounded-lg max-h-64 w-full max-w-md bg-black border border-[var(--db-border)] mt-1"
                            />
                          )}
                          {reply.mediaUrl && reply.mediaType === 'audio' && (
                            <audio
                              src={reply.mediaUrl}
                              controls
                              className="w-full max-w-xs mt-1"
                            />
                          )}
                        </div>

                        {/* Floating action toolbar (hover on desktop, subtle on mobile) */}
                        {!isPending && (
                          <div className="shrink-0 flex items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity rounded-md border border-[var(--db-border)] bg-[var(--db-surface)] p-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTarget(reply);
                                composerRef.current?.focus();
                              }}
                              title="Balas pesan ini"
                              className="p-1 rounded text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] cursor-pointer"
                            >
                              <ReplyIcon className="w-3.5 h-3.5" />
                            </button>
                            {reply.userId === currentUserId && (
                              <button
                                type="button"
                                onClick={() => startEditReply(reply)}
                                title="Edit pesan"
                                className="p-1 rounded text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canDeleteReply(reply) && (
                              <button
                                type="button"
                                onClick={() => void removeReply(reply)}
                                title="Hapus pesan"
                                className="p-1 rounded text-[var(--db-ink-muted)] hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sticky bottom composer */}
      <div className="shrink-0 px-3 sm:px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-[var(--db-border)] bg-[var(--db-surface)] space-y-2">
        {replyTarget && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--db-surface-subtle)] border border-[var(--db-border)]">
            <ReplyIcon className="w-3.5 h-3.5 text-[var(--db-ink-muted)] shrink-0 rotate-180" />
            <div className="min-w-0 flex-1 text-[11.5px] truncate">
              <span className="text-[var(--db-ink-muted)]">Membalas </span>
              <span className="font-semibold text-[var(--db-ink)]">
                {replyTarget.userName}
              </span>
              {replyTarget.body && (
                <span className="text-[var(--db-ink-faint)]">
                  {' '}
                  — {replyTarget.body}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              title="Batalkan balasan"
              className="p-0.5 rounded text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {pendingMedia && (
          <div className="relative inline-block rounded-lg overflow-hidden border border-[var(--db-border)] bg-[var(--db-surface-subtle)] max-w-xs">
            {pendingMedia.type === 'video' ? (
              <video src={pendingMedia.url} muted className="max-h-28 w-full" />
            ) : pendingMedia.type === 'audio' ? (
              <audio src={pendingMedia.url} controls className="w-64 p-2" />
            ) : (
              <img
                src={pendingMedia.url}
                alt=""
                className="max-h-28 w-auto"
              />
            )}
            <button
              type="button"
              onClick={() => setPendingMedia(null)}
              title="Hapus lampiran"
              className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:bg-red-600 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2 rounded-xl border border-[var(--db-border)] bg-[var(--db-bg)] px-2 py-1.5 focus-within:border-[var(--db-ink-muted)]">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,audio/*"
            className="hidden"
            onChange={(e) => void handlePick(e)}
          />
          <button
            type="button"
            disabled={uploading || sending}
            onClick={() => fileInputRef.current?.click()}
            title="Lampirkan gambar, GIF, video, atau audio"
            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] disabled:opacity-50 cursor-pointer shrink-0"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
          </button>
          <textarea
            ref={composerRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={1000}
            placeholder={`Kirim pesan di "${displayTitle}"`}
            className="flex-1 bg-transparent py-1.5 text-[13.5px] text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none resize-none max-h-28 leading-snug"
          />
          <button
            type="button"
            disabled={sending || uploading || (!draft.trim() && !pendingMedia)}
            onClick={() => void send()}
            title="Kirim pesan"
            className="w-8 h-8 rounded-lg bg-[var(--db-accent)] text-[var(--db-accent-contrast)] inline-flex items-center justify-center disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed shrink-0 transition"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {lightbox &&
        createPortal(
          <div
            data-app-surface="dashboard-portal"
            className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightbox(null)}
          >
            {lightboxFailed ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#13151a] px-6 py-8 flex items-center gap-2 text-sm text-neutral-300">
                <ImageOff className="w-4 h-4" />
                <span>Media tidak tersedia</span>
              </div>
            ) : (
              <img
                src={lightbox}
                alt=""
                onError={() => setLightboxFailed(true)}
                className="max-h-[90vh] max-w-full rounded-lg object-contain"
              />
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
