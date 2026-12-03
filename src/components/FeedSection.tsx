import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Loader2,
  Send,
  Sparkles,
  Video,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { ImmersionLog } from '../types';
import { getCategoryMeta } from '../types';
import {
  createFeedPost,
  deleteFeedPost,
  fetchFeedPosts,
  fetchFeedReactions,
  setFeedLike,
  setFeedReaction,
  uploadFeedMedia,
  type FeedPost,
  type FeedReactionMap,
} from '../lib/feedPosts';
import { FeedPostCard, FeedMediaModal } from './FeedPostCard';
import { UserAvatar } from './UserAvatar';

interface FeedSectionProps {
  userId: string;
  userName?: string;
  avatarUrl?: string | null;
  avatarFrame?: string | null;
  recentLogs: ImmersionLog[];
  presetContext?: {
    logId: string;
    title: string;
    category: string;
    minutes: number;
  } | null;
  onClearContext?: () => void;
  onOpenLogSession?: () => void;
  onPosted?: () => void;
}

interface PendingMedia {
  url: string;
  path: string;
  type: 'image' | 'video';
}

export const FeedSection: React.FC<FeedSectionProps> = ({
  userId,
  userName = 'Kamu',
  avatarUrl,
  avatarFrame,
  recentLogs,
  presetContext = null,
  onClearContext,
  onOpenLogSession,
  onPosted,
}) => {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [reactions, setReactions] = useState<FeedReactionMap>({});
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [body, setBody] = useState('');
  const [media, setMedia] = useState<PendingMedia | null>(null);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [contextKey, setContextKey] = useState('');
  const [viewer, setViewer] = useState<FeedPost | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchFeedPosts(24);
      setPosts(rows);
      setHasMore(rows.length >= 24);
      setReactions(await fetchFeedReactions(rows.map((row) => row.id), userId));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    const last = posts[posts.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    try {
      const rows = await fetchFeedPosts(24, last.createdAt);
      setPosts((prev) => [...prev, ...rows]);
      setHasMore(rows.length >= 24);
      const nextReactions = await fetchFeedReactions(
        rows.map((row) => row.id),
        userId
      );
      setReactions((prev) => ({ ...prev, ...nextReactions }));
    } finally {
      setLoadingMore(false);
    }
  };

  const contextOptions = (() => {
    const seen = new Set<string>();
    const out: ImmersionLog[] = [];
    for (const log of recentLogs) {
      const key = `${log.title}::${log.category}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(log);
      if (out.length >= 25) break;
    }
    return out;
  })();

  const selectedContext = contextOptions.find(
    (log) => log.id === contextKey
  );

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadFeedMedia(userId, file);
      setMedia(uploaded);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengunggah media.'
      );
    } finally {
      setUploading(false);
    }
  };

  const handlePost = async () => {
    if (!media || posting) return;
    setPosting(true);
    try {
      const activeContext = presetContext
        ? presetContext
        : selectedContext
          ? {
              logId: selectedContext.id,
              title: selectedContext.title,
              category: selectedContext.category,
              minutes: selectedContext.duration_minutes,
            }
          : null;
      await createFeedPost({
        userId,
        body,
        mediaUrl: media.url,
        mediaPath: media.path,
        mediaType: media.type,
        context: activeContext,
      });
      setBody('');
      setMedia(null);
      setContextKey('');
      onClearContext?.();
      const rows = await fetchFeedPosts(24);
      setPosts(rows);
      setHasMore(rows.length >= 24);
      setReactions(
        await fetchFeedReactions(rows.map((row) => row.id), userId)
      );
      toast.success('Jejak berhasil diposting!');
      onPosted?.();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memposting jejak.'
      );
    } finally {
      setPosting(false);
    }
  };

  const handleToggleLike = async (post: FeedPost) => {
    const nextLiked = !post.likedByMe;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              likedByMe: nextLiked,
              likeCount: Math.max(0, p.likeCount + (nextLiked ? 1 : -1)),
            }
          : p
      )
    );
    try {
      await setFeedLike(post.id, userId, nextLiked);
    } catch {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                likedByMe: !nextLiked,
                likeCount: Math.max(0, p.likeCount + (nextLiked ? -1 : 1)),
              }
            : p
        )
      );
      toast.error('Gagal menyimpan suka.');
    }
  };

  const handleReact = async (post: FeedPost, emoji: string) => {
    const current = reactions[post.id] ?? [];
    const chip = current.find((item) => item.emoji === emoji);
    const active = !chip?.mine;
    setReactions((prev) => {
      const list = [...(prev[post.id] ?? [])];
      const idx = list.findIndex((item) => item.emoji === emoji);
      if (idx >= 0) {
        const next = {
          ...list[idx],
          mine: active,
          count: Math.max(0, list[idx].count + (active ? 1 : -1)),
        };
        if (next.count === 0) list.splice(idx, 1);
        else list[idx] = next;
      } else if (active) {
        list.push({ emoji, count: 1, mine: true });
      }
      return {
        ...prev,
        [post.id]: list.sort((a, b) => b.count - a.count),
      };
    });
    try {
      await setFeedReaction(post.id, userId, emoji, active);
    } catch {
      setReactions((prev) => ({ ...prev, [post.id]: current }));
      toast.error('Gagal menyimpan reaksi.');
    }
  };

  const handleDelete = async (post: FeedPost) => {
    if (!window.confirm('Hapus jejak ini? Media ikut terhapus.')) return;
    try {
      await deleteFeedPost(post);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      toast.success('Jejak dihapus.');
    } catch {
      toast.error('Gagal menghapus jejak.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 app-canvas-title">
          Jejak Immersion
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 app-canvas-subtitle">
          Upload screenshot / clip proses immersion kamu. Jejak ini tampil di
          feed dan di profilmu, bisa dilihat anggota lain.
        </p>
      </div>

      <div className="card-pro p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <UserAvatar
            name={userName}
            avatarUrl={avatarUrl}
            frame={avatarFrame}
            sizeClass="w-10 h-10"
            textSizeClass="text-sm"
          />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={3}
            placeholder="Ceritakan sesi immersion kamu… (mis. nonton 1 episode, mining 30 kartu)"
            className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-rose-500 focus:bg-white resize-y min-h-[76px]"
          />
        </div>

        {media && (
          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50">
            {media.type === 'video' ? (
              <video
                src={media.url}
                controls
                className="w-full max-h-72 bg-black"
              />
            ) : (
              <img
                src={media.url}
                alt="Pratinjau"
                className="w-full max-h-72 object-contain bg-black"
              />
            )}
            <button
              type="button"
              onClick={() => setMedia(null)}
              title="Hapus lampiran"
              className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-900/80 text-white hover:bg-red-600 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {presetContext && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] text-emerald-900 min-w-0">
              <span className="font-bold">Sesi tercatat:</span>{' '}
              <span className="font-semibold">{presetContext.title}</span>{' '}
              <span className="text-emerald-700">
                • {presetContext.minutes} menit
              </span>
            </div>
            {onClearContext && (
              <button
                type="button"
                onClick={onClearContext}
                title="Lepas sesi"
                className="p-1 rounded-lg text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => void handlePick(e)}
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => void handlePick(e)}
          />
          {onOpenLogSession && (
            <button
              type="button"
              onClick={onOpenLogSession}
              className="px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 text-xs font-bold text-emerald-800 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Catat Sesi
            </button>
          )}
          <button
            type="button"
            disabled={uploading}
            onClick={() => imageInputRef.current?.click()}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5 text-rose-600" />
            )}
            Gambar
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => videoInputRef.current?.click()}
            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Video className="w-3.5 h-3.5 text-rose-600" />
            )}
            Video
          </button>

          {!presetContext && contextOptions.length > 0 && (
            <select
              value={contextKey}
              onChange={(e) => setContextKey(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-700 focus:outline-none focus:border-rose-500 max-w-[220px]"
            >
              <option value="">Tanpa sesi</option>
              {contextOptions.map((log) => {
                const meta = getCategoryMeta(log.category);
                return (
                  <option key={log.id} value={log.id}>
                    {meta.shortLabel} • {log.title} ({log.duration_minutes}m)
                  </option>
                );
              })}
            </select>
          )}

          <button
            type="button"
            disabled={!media || posting || uploading}
            onClick={() => void handlePost()}
            className="ml-auto btn-crimson px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            {posting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            Posting Jejak
          </button>
        </div>
        <p className="text-[11px] text-slate-400">
          Wajib ada media. Gambar maks 12 MB (otomatis dikompres), video maks
          40 MB.
        </p>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="card-pro h-64 animate-pulse" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <div className="card-pro p-10 text-center space-y-2">
          <Sparkles className="w-7 h-7 text-rose-500 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            Belum ada jejak dari komunitas.
          </p>
          <p className="text-xs text-slate-500">
            Jadilah yang pertama upload screenshot sesi immersion!
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <FeedPostCard
              key={post.id}
              post={post}
              currentUserId={userId}
              reactions={reactions[post.id] ?? []}
              onReact={(p, emoji) => void handleReact(p, emoji)}
              onDelete={(p) => void handleDelete(p)}
              onToggleLike={(p) => void handleToggleLike(p)}
              onOpenMedia={setViewer}
            />
          ))}
          {hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="w-full py-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:border-rose-300 disabled:opacity-60 cursor-pointer"
            >
              {loadingMore ? 'Memuat…' : 'Muat lebih banyak'}
            </button>
          )}
        </div>
      )}

      <FeedMediaModal post={viewer} onClose={() => setViewer(null)} />
    </div>
  );
};
