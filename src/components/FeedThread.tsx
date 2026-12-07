import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Heart,
  Loader2,
  MessageCircle,
  Paperclip,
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
  fetchFeedReplies,
  formatFeedDateTime,
  formatFeedTime,
  updateFeedPostBody,
  updateFeedReplyBody,
  uploadReplyMedia,
  type FeedPost,
  type FeedReactionChip,
  type FeedReply,
} from '../lib/feedPosts';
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
  reactions?: FeedReactionChip[];
  onToggleLike?: (post: FeedPost) => void;
  onReact?: (post: FeedPost, emoji: string) => void;
  onDelete?: (post: FeedPost) => void;
  onOpenMedia?: (post: FeedPost) => void;
  onClose?: () => void;
  onReplyCountChange?: (postId: string, delta: number) => void;
  onPostUpdated?: (postId: string, body: string) => void;
}

/** Panel thread ala Discord: postingan induk + balasan + kolom balas. */
export const FeedThread: React.FC<FeedThreadProps> = ({
  post,
  currentUserId,
  reactions = [],
  onToggleLike,
  onReact,
  onDelete,
  onOpenMedia,
  onClose,
  onReplyCountChange,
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
  const [bodyOverride, setBodyOverride] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState(false);
  const [postDraft, setPostDraft] = useState('');
  const [savingPost, setSavingPost] = useState(false);
  const [editingReplyId, setEditingReplyId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [savingReply, setSavingReply] = useState(false);
  const [replyTarget, setReplyTarget] = useState<FeedReply | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    setBodyOverride(null);
    setEditingPost(false);
    setEditingReplyId(null);
    setReplyTarget(null);
    void load().then(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    });
  }, [load]);

  // Polling ringan supaya balasan orang lain muncul tanpa refresh.
  useEffect(() => {
    const id = window.setInterval(() => {
      void fetchFeedReplies(postId).then(setReplies);
    }, 20_000);
    return () => window.clearInterval(id);
  }, [postId]);

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUserId) return;
    setUploading(true);
    try {
      const uploaded = await uploadReplyMedia(currentUserId, file);
      setPendingMedia(uploaded);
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
    setSending(true);
    try {
      await createFeedReply(postId, currentUserId, body, pendingMedia, replyTarget?.id ?? null);
      setDraft('');
      setPendingMedia(null);
      setReplyTarget(null);
      await load();
      onReplyCountChange?.(postId, 1);
      requestAnimationFrame(() => {
        if (scrollRef.current) {
          scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
      });
    } catch (err: unknown) {
      console.error('[feed] gagal mengirim balasan', err);
      toast.error('Gagal mengirim balasan. Coba lagi sebentar.');
    } finally {
      setSending(false);
    }
  };

  const removeReply = async (reply: FeedReply) => {
    try {
      await deleteFeedReply(reply);
      setReplies((prev) => prev.filter((item) => item.id !== reply.id));
      onReplyCountChange?.(postId, -1);
    } catch {
      toast.error('Gagal menghapus balasan.');
    }
  };

  const canDeleteReply = (reply: FeedReply) =>
    reply.userId === currentUserId || post.userId === currentUserId;

  const displayBody = bodyOverride ?? post.body;

  const startEditPost = () => {
    setPostDraft(displayBody);
    setEditingPost(true);
  };

  const savePost = async () => {
    if (savingPost) return;
    setSavingPost(true);
    try {
      await updateFeedPostBody(post.id, postDraft);
      const clean = postDraft.trim();
      setBodyOverride(clean);
      setEditingPost(false);
      onPostUpdated?.(post.id, clean);
    } catch {
      toast.error('Gagal menyimpan perubahan jejak.');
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
      toast.error('Gagal menyimpan perubahan balasan.');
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
    <div className="flex flex-col min-h-0 h-full">
      <header className="flex items-start gap-2.5 px-4 py-3 border-b border-slate-200/70">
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
          className="shrink-0 rounded-full cursor-pointer"
        >
          <UserAvatar
            name={post.userName}
            avatarUrl={post.avatarUrl}
            frame={post.avatarFrame}
            sizeClass="w-9 h-9"
            textSizeClass="text-xs"
          />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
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
              className="text-sm font-extrabold text-slate-900 truncate hover:text-rose-600 hover:underline cursor-pointer"
            >
              {post.userName}
            </button>
            {post.username && (
              <span className="text-[11px] font-mono text-slate-400 truncate">
                @{post.username}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500">
            {formatFeedTime(post.createdAt)} ·{' '}
            <span className="font-mono text-[10px]">
              {formatFeedDateTime(post.createdAt)}
            </span>
          </div>
        </div>
        {post.userId === currentUserId && (
          <button
            type="button"
            onClick={startEditPost}
            title="Edit teks jejak"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <Pencil className="w-4 h-4" />
          </button>
        )}
        {post.userId === currentUserId && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(post)}
            title="Hapus jejak"
            className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            title="Tutup thread"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </header>

      <div
        ref={scrollRef}
        className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3"
      >
        <div className="space-y-2">
          {editingPost ? (
            <div className="space-y-1.5">
              <textarea
                value={postDraft}
                onChange={(event) => setPostDraft(event.target.value)}
                rows={3}
                maxLength={2000}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-rose-500 focus:bg-white resize-y"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={savingPost}
                  onClick={() => void savePost()}
                  className="btn-crimson px-3 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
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
                  className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-bold text-slate-600 hover:border-slate-300 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </div>
          ) : (
            <h3 className="text-base font-extrabold text-slate-900 leading-snug whitespace-pre-wrap break-words">
              {displayBody || post.contextTitle || 'Jejak immersion'}
            </h3>
          )}
          {post.contextTitle && (
            <div className="flex items-center gap-1.5">
              <AppIcon
                processName={post.contextCategory || ''}
                title={post.contextTitle}
                sizeClass="w-5 h-5"
                roundedClass="rounded-md"
              />
              <p className="text-[11px] text-slate-500 min-w-0 truncate">
                Sesi: <b className="text-slate-700">{post.contextTitle}</b>
                {post.contextMinutes ? ` • ${post.contextMinutes} menit` : ''}
              </p>
            </div>
          )}
          {post.mediaType === 'video' ? (
            <video
              src={post.mediaUrl}
              controls
              playsInline
              className="w-full rounded-xl bg-black max-h-72"
            />
          ) : (
            <img
              src={post.mediaUrl}
              alt={post.body || 'Jejak immersion'}
              onClick={() => onOpenMedia?.(post)}
              className="w-full rounded-xl object-cover max-h-72 cursor-zoom-in bg-slate-100"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500 pt-1">
          <MessageCircle className="w-3.5 h-3.5" />
          {replies.length > 0
            ? `${replies.length} balasan`
            : 'Belum ada balasan'}
        </div>

        {loading ? (
          <div className="space-y-2">
            <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
            <div className="h-10 rounded-lg bg-slate-100 animate-pulse" />
          </div>
        ) : (
          <div className="space-y-2.5">
            {replies.map((reply) => (
              <div key={reply.id} className="flex items-start gap-2 group">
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
                  className="shrink-0 rounded-full cursor-pointer"
                >
                  <UserAvatar
                    name={reply.userName}
                    avatarUrl={reply.avatarUrl}
                    frame={reply.avatarFrame}
                    sizeClass="w-7 h-7"
                    textSizeClass="text-[10px]"
                    ringClass=""
                  />
                </button>
                <div className="min-w-0 flex-1 rounded-xl bg-slate-50/80 border border-slate-200/70 px-3 py-2 space-y-1.5">
                  <div className="flex items-baseline gap-1.5 flex-wrap">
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
                      className="text-[11px] font-extrabold text-slate-800 truncate hover:text-rose-600 hover:underline cursor-pointer"
                    >
                      {reply.userName}
                    </button>
                    <span className="text-[10px] text-slate-400">
                      {formatFeedTime(reply.createdAt)}
                    </span>
                    {reply.userId === post.userId && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-white">
                        OP
                      </span>
                    )}
                  </div>

                  {(() => {
                    const quoted = reply.replyToId
                      ? replies.find((item) => item.id === reply.replyToId)
                      : null;
                    if (!quoted) return null;
                    return (
                      <div className="rounded-lg bg-white/70 border-l-2 border-rose-400 px-2 py-1">
                        <div className="text-[10px] font-extrabold text-rose-600 truncate">
                          {quoted.userName}
                          {quoted.userId === post.userId ? ' (OP)' : ''}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {quoted.body ||
                            (quoted.mediaUrl ? '📷 Media' : 'Balasan')}
                        </div>
                      </div>
                    );
                  })()}

                  {editingReplyId === reply.id ? (
                    <div className="space-y-1.5">
                      <textarea
                        value={replyDraft}
                        onChange={(event) => setReplyDraft(event.target.value)}
                        rows={2}
                        maxLength={1000}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-800 focus:outline-none focus:border-rose-500 resize-y"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={savingReply || !replyDraft.trim()}
                          onClick={() => void saveReply(reply)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-extrabold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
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
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  ) : (
                    reply.body && (
                      <p className="text-xs text-slate-700 whitespace-pre-wrap break-words leading-relaxed">
                        {reply.body}
                      </p>
                    )
                  )}

                  {reply.mediaUrl && reply.mediaType === 'image' && (
                    <img
                      src={reply.mediaUrl}
                      alt="Lampiran balasan"
                      loading="lazy"
                      onClick={() => setLightbox(reply.mediaUrl)}
                      className="rounded-lg max-h-60 w-auto cursor-zoom-in bg-slate-100"
                    />
                  )}
                  {reply.mediaUrl && reply.mediaType === 'video' && (
                    <video
                      src={reply.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="rounded-lg max-h-60 w-full bg-black"
                    />
                  )}
                  {reply.mediaUrl && reply.mediaType === 'audio' && (
                    <audio
                      src={reply.mediaUrl}
                      controls
                      className="w-full max-w-xs"
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTarget(reply)}
                  title="Balas balasan ini"
                  className="p-1 rounded text-slate-300 hover:text-rose-600 cursor-pointer opacity-0 group-hover:opacity-100 transition"
                >
                  <ReplyIcon className="w-3.5 h-3.5" />
                </button>
                {reply.userId === currentUserId && (
                  <button
                    type="button"
                    onClick={() => startEditReply(reply)}
                    title="Edit balasan"
                    className="p-1 rounded text-slate-300 hover:text-slate-900 cursor-pointer opacity-0 group-hover:opacity-100 transition"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
                {canDeleteReply(reply) && (
                  <button
                    type="button"
                    onClick={() => void removeReply(reply)}
                    title="Hapus balasan"
                    className="p-1 rounded text-slate-300 hover:text-red-500 cursor-pointer opacity-0 group-hover:opacity-100 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-slate-200/70 space-y-2">
        {replyTarget && (
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200">
            <ReplyIcon className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold text-rose-700 truncate">
                Membalas {replyTarget.userName}
              </div>
              <div className="text-[10px] text-slate-500 truncate">
                {replyTarget.body ||
                  (replyTarget.mediaUrl ? '📷 Media' : 'Balasan')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyTarget(null)}
              title="Batalkan balasan"
              className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {pendingMedia && (
          <div className="relative rounded-lg overflow-hidden border border-slate-200 bg-slate-50 max-w-xs">
            {pendingMedia.type === 'video' ? (
              <video src={pendingMedia.url} muted className="max-h-32 w-full" />
            ) : pendingMedia.type === 'audio' ? (
              <audio src={pendingMedia.url} controls className="w-full p-2" />
            ) : (
              <img
                src={pendingMedia.url}
                alt="Lampiran"
                className="max-h-32 w-auto"
              />
            )}
            <button
              type="button"
              onClick={() => setPendingMedia(null)}
              title="Hapus lampiran"
              className="absolute top-1 right-1 p-1 rounded-full bg-slate-900/80 text-white hover:bg-red-600 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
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
            title="Lampirkan gambar / GIF / video / audio"
            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-300 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Paperclip className="w-4 h-4" />
            )}
          </button>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={2}
            maxLength={1000}
            placeholder="Balas jejak ini… (Enter kirim, Shift+Enter baris baru)"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white resize-none"
          />
          <button
            type="button"
            disabled={sending || uploading || (!draft.trim() && !pendingMedia)}
            onClick={() => void send()}
            className="btn-crimson p-2.5 rounded-xl disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            title="Kirim balasan"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {lightbox &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightbox(null)}
          >
            <img
              src={lightbox}
              alt="Lampiran balasan"
              className="max-h-[90vh] max-w-full rounded-xl object-contain"
            />
          </div>,
          document.body
        )}
    </div>
  );
};
