import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import {
  Camera,
  ImagePlus,
  LayoutGrid,
  List,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Video,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import type { ImmersionLog } from '../types';
import { getCategoryMeta } from '../types';
import {
  createFeedPost,
  deleteFeedPost,
  deriveThreadTitle,
  fetchFeedPosts,
  fetchFeedReactions,
  fetchUserFeedPosts,
  setFeedLike,
  setFeedReaction,
  subscribeFeedRealtime,
  uploadFeedMedia,
  type FeedPost,
  type FeedReactionMap,
} from '../lib/feedPosts';
import { FeedMediaModal } from './FeedPostCard';
import { FeedPostTile } from './FeedPostTile';
import { FeedThread } from './FeedThread';
import { ProfilePreviewProvider } from './ProfilePreviewProvider';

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

type SortMode = 'activity' | 'newest';
type ViewMode = 'list' | 'gallery';

const FOLLOW_STORAGE_KEY = 'philia_followed_threads_v1';

function readFollowedIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(FOLLOW_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveFollowedIds(ids: Set<string>): void {
  try {
    window.localStorage.setItem(FOLLOW_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // ignore storage quota errors
  }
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
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('activity');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [media, setMedia] = useState<PendingMedia | null>(null);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [contextKey, setContextKey] = useState('');
  const [viewer, setViewer] = useState<FeedPost | null>(null);
  const [followedIds, setFollowedIds] = useState<Set<string>>(() =>
    typeof window !== 'undefined' ? readFollowedIds() : new Set()
  );
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const [searchParams] = useSearchParams();
  const deepPostId = searchParams.get('post');

  // Auto-open composer when redirected from "Catat Sesi" with a preset context
  useEffect(() => {
    if (presetContext) {
      setComposerOpen(true);
      setTitle((prev) => prev || presetContext.title);
    }
  }, [presetContext]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const deepId = searchParams.get('post');
      const deepUser = searchParams.get('u');
      let rows = await fetchFeedPosts(30);
      if (deepId && !rows.some((row) => row.id === deepId) && deepUser) {
        const extra = await fetchUserFeedPosts(deepUser, 30);
        const seen = new Set(rows.map((row) => row.id));
        rows = [...rows, ...extra.filter((row) => !seen.has(row.id))];
      }
      setPosts(rows);
      setHasMore(rows.length >= 30);
      setReactions(
        await fetchFeedReactions(
          rows.map((row) => row.id),
          userId
        )
      );
      setSelectedId((current) => {
        if (current && rows.some((row) => row.id === current)) return current;
        if (deepId && rows.some((row) => row.id === deepId)) return deepId;
        const desktop =
          typeof window !== 'undefined' &&
          window.matchMedia('(min-width: 1024px)').matches;
        return desktop ? (rows[0]?.id ?? null) : null;
      });
    } finally {
      setLoading(false);
    }
  }, [userId, searchParams]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (deepPostId && posts.some((post) => post.id === deepPostId)) {
      setSelectedId(deepPostId);
    }
  }, [deepPostId, posts]);

  const silentRefresh = useCallback(async () => {
    const rows = await fetchFeedPosts(30);
    setPosts(rows);
    setHasMore(rows.length >= 30);
    setReactions(
      await fetchFeedReactions(
        rows.map((row) => row.id),
        userId
      )
    );
  }, [userId]);

  // Realtime subscription across feed tables (debounced lightly)
  useEffect(() => {
    let timer: number | null = null;
    const unsubscribe = subscribeFeedRealtime(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void silentRefresh();
      }, 350);
    });
    return () => {
      if (timer) window.clearTimeout(timer);
      unsubscribe();
    };
  }, [silentRefresh]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await silentRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const loadMore = async () => {
    const last = posts[posts.length - 1];
    if (!last || loadingMore) return;
    setLoadingMore(true);
    try {
      const cursor =
        sortMode === 'activity' ? last.lastActivityAt : last.createdAt;
      const rows = await fetchFeedPosts(30, cursor);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...rows.filter((p) => !seen.has(p.id))];
      });
      setHasMore(rows.length >= 30);
      const nextReactions = await fetchFeedReactions(
        rows.map((row) => row.id),
        userId
      );
      setReactions((prev) => ({ ...prev, ...nextReactions }));
    } finally {
      setLoadingMore(false);
    }
  };

  const contextOptions = useMemo(() => {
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
  }, [recentLogs]);

  const selectedContext = contextOptions.find((log) => log.id === contextKey);

  const categoryTags = useMemo(() => {
    const set = new Set<string>();
    for (const post of posts) {
      if (post.contextCategory) set.add(post.contextCategory);
    }
    return [...set];
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = posts.filter((post) => {
      if (activeFilter === 'media') {
        if (!post.mediaUrl || post.mediaType === 'none') return false;
      } else if (activeFilter === 'text') {
        if (post.mediaUrl && post.mediaType !== 'none') return false;
      } else if (activeFilter === 'following') {
        if (!followedIds.has(post.id)) return false;
      } else if (activeFilter !== 'all') {
        if (post.contextCategory !== activeFilter) return false;
      }

      if (!q) return true;
      const hay = [
        deriveThreadTitle(post),
        post.body,
        post.userName,
        post.username,
        post.contextTitle ?? '',
        post.lastReplyBody ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });

    return [...list].sort((a, b) => {
      const aTime = new Date(
        sortMode === 'activity' ? a.lastActivityAt || a.createdAt : a.createdAt
      ).getTime();
      const bTime = new Date(
        sortMode === 'activity' ? b.lastActivityAt || b.createdAt : b.createdAt
      ).getTime();
      return bTime - aTime;
    });
  }, [posts, activeFilter, searchQuery, sortMode, followedIds]);

  const openNewThreadComposer = () => {
    setComposerOpen((open) => {
      const next = !open;
      if (next) {
        if (!title.trim() && searchQuery.trim()) {
          setTitle(searchQuery.trim().slice(0, 160));
        }
        window.setTimeout(() => titleInputRef.current?.focus(), 40);
      }
      return next;
    });
  };

  const resetComposer = () => {
    setTitle('');
    setBody('');
    setMedia(null);
    setContextKey('');
    onClearContext?.();
    setComposerOpen(false);
  };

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
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      toast.error('Judul thread wajib diisi.');
      titleInputRef.current?.focus();
      return;
    }
    if (posting || uploading) return;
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
      const created = await createFeedPost({
        userId,
        title: cleanTitle,
        body,
        mediaUrl: media?.url,
        mediaPath: media?.path ?? null,
        mediaType: media?.type ?? 'none',
        context: activeContext,
      });
      resetComposer();
      setSearchQuery('');
      await silentRefresh();
      if (created) {
        setSelectedId(created.id);
      }
      toast.success('Thread dibuat');
      onPosted?.();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal membuat thread.'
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
    if (!window.confirm('Hapus thread ini beserta balasannya?')) return;
    try {
      await deleteFeedPost(post);
      setPosts((prev) => {
        const next = prev.filter((p) => p.id !== post.id);
        setSelectedId((current) =>
          current === post.id ? (next[0]?.id ?? null) : current
        );
        return next;
      });
      toast.success('Thread dihapus.');
    } catch {
      toast.error('Gagal menghapus thread.');
    }
  };

  const handleToggleFollow = (postId: string) => {
    setFollowedIds((prev) => {
      const next = new Set(prev);
      if (next.has(postId)) {
        next.delete(postId);
        toast.success('Berhenti mengikuti thread');
      } else {
        next.add(postId);
        toast.success('Mengikuti thread');
      }
      saveFollowedIds(next);
      return next;
    });
  };

  const handleCopyLink = (post: FeedPost) => {
    const url = `${window.location.origin}/dashboard?tab=feed&post=${post.id}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard
        .writeText(url)
        .then(() => toast.success('Link thread disalin'))
        .catch(() => toast.error('Gagal menyalin link.'));
    } else {
      toast.error('Browser tidak mendukung salin otomatis.');
    }
  };

  const handleReplyActivity = (
    postId: string,
    info: {
      delta: number;
      lastActivityAt?: string;
      lastReplyAuthor?: string;
      lastReplyBody?: string;
    }
  ) => {
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? {
              ...post,
              replyCount: Math.max(0, post.replyCount + info.delta),
              lastActivityAt: info.lastActivityAt || post.lastActivityAt,
              lastReplyAuthor:
                info.lastReplyAuthor !== undefined
                  ? info.lastReplyAuthor
                  : post.lastReplyAuthor,
              lastReplyBody:
                info.lastReplyBody !== undefined
                  ? info.lastReplyBody
                  : post.lastReplyBody,
            }
          : post
      )
    );
  };

  const selectedPost = posts.find((post) => post.id === selectedId) ?? null;

  const renderThread = (
    post: FeedPost,
    opts?: { onClose?: () => void; showBackButton?: boolean }
  ) => (
    <FeedThread
      post={post}
      currentUserId={userId}
      currentUserName={userName}
      currentUserAvatar={avatarUrl}
      currentUserFrame={avatarFrame}
      reactions={reactions[post.id] ?? []}
      isFollowing={followedIds.has(post.id)}
      showBackButton={opts?.showBackButton}
      onToggleFollow={handleToggleFollow}
      onCopyLink={handleCopyLink}
      onToggleLike={(p) => void handleToggleLike(p)}
      onReact={(p, emoji) => void handleReact(p, emoji)}
      onDelete={(p) => void handleDelete(p)}
      onOpenMedia={setViewer}
      onClose={opts?.onClose}
      onReplyActivity={handleReplyActivity}
      onPostUpdated={(postId, patch) =>
        setPosts((prev) =>
          prev.map((item) =>
            item.id === postId
              ? {
                  ...item,
                  title: patch.title !== undefined ? patch.title : item.title,
                  body: patch.body !== undefined ? patch.body : item.body,
                }
              : item
          )
        )
      }
    />
  );

  return (
    <ProfilePreviewProvider>
      <div className="flex flex-col gap-3">
        {/* Compact Discord Forum Header + Search + "+ Post Baru" */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[var(--db-ink-faint)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari atau buat thread..."
              className="w-full h-10 pl-9 pr-8 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-[13.5px] text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-ink-muted)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Hapus pencarian"
                className="p-1 rounded text-[var(--db-ink-faint)] hover:text-[var(--db-ink)] absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={openNewThreadComposer}
            className="h-10 px-3.5 rounded-lg bg-[var(--db-accent)] text-[var(--db-accent-contrast)] text-[13px] font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            Post Baru
          </button>

          {onOpenLogSession && (
            <button
              type="button"
              onClick={onOpenLogSession}
              title="Catat sesi immersion lalu bagikan"
              className="h-10 px-3 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-[12.5px] font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Catat Sesi</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            title="Segarkan forum"
            aria-label="Segarkan forum"
            className="h-10 w-10 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] inline-flex items-center justify-center disabled:opacity-50 transition cursor-pointer shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
            />
          </button>
        </div>

        {/* Sort, View & Filter Tag Bar */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-lg border border-[var(--db-border)] bg-[var(--db-surface)] p-0.5 text-[11.5px]">
            <button
              type="button"
              onClick={() => setSortMode('activity')}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                sortMode === 'activity'
                  ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)]'
                  : 'text-[var(--db-ink-muted)] hover:text-[var(--db-ink)]'
              }`}
            >
              Aktivitas Terbaru
            </button>
            <button
              type="button"
              onClick={() => setSortMode('newest')}
              className={`px-2.5 py-1 rounded-md font-medium transition cursor-pointer ${
                sortMode === 'newest'
                  ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)]'
                  : 'text-[var(--db-ink-muted)] hover:text-[var(--db-ink)]'
              }`}
            >
              Terbaru Dibuat
            </button>
          </div>

          <div className="inline-flex items-center rounded-lg border border-[var(--db-border)] bg-[var(--db-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              title="Tampilan daftar"
              aria-label="Tampilan daftar"
              className={`p-1.5 rounded-md transition cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)]'
                  : 'text-[var(--db-ink-muted)] hover:text-[var(--db-ink)]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('gallery')}
              title="Tampilan galeri"
              aria-label="Tampilan galeri"
              className={`p-1.5 rounded-md transition cursor-pointer ${
                viewMode === 'gallery'
                  ? 'bg-[var(--db-surface-subtle)] text-[var(--db-ink)]'
                  : 'text-[var(--db-ink-muted)] hover:text-[var(--db-ink)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-4 w-px bg-[var(--db-border)] hidden sm:block" />

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
            {[
              { id: 'all', label: 'Semua' },
              { id: 'text', label: 'Diskusi' },
              { id: 'media', label: 'Media' },
              ...(followedIds.size > 0
                ? [{ id: 'following', label: 'Diikuti' }]
                : []),
              ...categoryTags.map((cat) => ({
                id: cat,
                label: getCategoryMeta(cat).shortLabel,
              })),
            ].map((tag) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => setActiveFilter(tag.id)}
                className={`px-2.5 py-1 rounded-md border text-[11.5px] font-medium whitespace-nowrap transition cursor-pointer ${
                  activeFilter === tag.id
                    ? 'bg-[var(--db-surface-subtle)] border-[var(--db-ink-faint)]/60 text-[var(--db-ink)]'
                    : 'bg-transparent border-[var(--db-border)] text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface)]'
                }`}
              >
                {tag.label}
              </button>
            ))}
          </div>
        </div>

        {/* Expandable New Thread Composer (hidden by default) */}
        {composerOpen && (
          <div className="rounded-xl border border-[var(--db-border)] bg-[var(--db-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--db-ink)]">
                Buat Thread Baru
              </h3>
              <button
                type="button"
                onClick={resetComposer}
                aria-label="Tutup form"
                className="p-1 rounded-md text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <input
              ref={titleInputRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder="Judul thread (contoh: IBRA ROAD TO N2)"
              className="w-full h-10 px-3 rounded-lg bg-[var(--db-bg)] border border-[var(--db-border)] text-[14px] font-semibold text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] placeholder:font-normal focus:outline-none focus:border-[var(--db-ink-muted)]"
            />

            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={2000}
              rows={3}
              placeholder="Tulis pesan pembuka thread..."
              className="w-full px-3 py-2 rounded-lg bg-[var(--db-bg)] border border-[var(--db-border)] text-[13.5px] text-[var(--db-ink)] placeholder:text-[var(--db-ink-faint)] focus:outline-none focus:border-[var(--db-ink-muted)] resize-y min-h-[76px]"
            />

            {media && (
              <div className="relative inline-block rounded-lg overflow-hidden border border-[var(--db-border)] bg-black/20 max-w-sm">
                {media.type === 'video' ? (
                  <video
                    src={media.url}
                    controls
                    className="max-h-48 w-full bg-black"
                  />
                ) : (
                  <img
                    src={media.url}
                    alt=""
                    className="max-h-48 w-auto object-contain bg-black"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setMedia(null)}
                  title="Hapus lampiran"
                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white hover:bg-red-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {presetContext && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--db-surface-subtle)] border border-[var(--db-border)]">
                <div className="text-[12px] text-[var(--db-ink)] min-w-0 truncate">
                  <span className="text-[var(--db-ink-muted)]">Sesi: </span>
                  <span className="font-semibold">{presetContext.title}</span>
                  <span className="text-[var(--db-ink-muted)]">
                    {' '}
                    • {presetContext.minutes} menit
                  </span>
                </div>
                {onClearContext && (
                  <button
                    type="button"
                    onClick={onClearContext}
                    title="Lepas sesi"
                    className="p-1 rounded text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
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
              <button
                type="button"
                disabled={uploading}
                onClick={() => imageInputRef.current?.click()}
                className="h-8 px-2.5 rounded-md bg-[var(--db-bg)] border border-[var(--db-border)] text-[12px] font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="w-3.5 h-3.5" />
                )}
                Gambar
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => videoInputRef.current?.click()}
                className="h-8 px-2.5 rounded-md bg-[var(--db-bg)] border border-[var(--db-border)] text-[12px] font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Video className="w-3.5 h-3.5" />
                )}
                Video
              </button>

              {!presetContext && contextOptions.length > 0 && (
                <select
                  value={contextKey}
                  onChange={(e) => setContextKey(e.target.value)}
                  className="h-8 px-2.5 rounded-md bg-[var(--db-bg)] border border-[var(--db-border)] text-[12px] text-[var(--db-ink-muted)] focus:outline-none focus:border-[var(--db-ink-muted)] max-w-[210px]"
                >
                  <option value="">Tautkan sesi (opsional)</option>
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

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetComposer}
                  className="h-8 px-3 rounded-md border border-[var(--db-border)] bg-transparent text-[12px] font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={!title.trim() || posting || uploading}
                  onClick={() => void handlePost()}
                  className="h-8 px-3.5 rounded-md bg-[var(--db-accent)] text-[var(--db-accent-contrast)] text-[12px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  {posting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Buat Thread
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Split-pane desktop layout / full-width mobile list */}
        <div
          className={
            selectedPost
              ? 'lg:grid lg:grid-cols-[minmax(320px,40%)_minmax(0,60%)] lg:gap-3 lg:h-[calc(100vh-11.5rem)] lg:min-h-[540px]'
              : ''
          }
        >
          {/* Left: Thread list (independent scroll on desktop) */}
          <div className="min-h-0 flex flex-col gap-2 lg:overflow-y-auto lg:pr-1">
            {loading ? (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 rounded-xl border border-[var(--db-border)] bg-[var(--db-surface)] animate-pulse"
                  />
                ))}
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="rounded-xl border border-[var(--db-border)] bg-[var(--db-surface)] px-6 py-12 text-center space-y-2">
                <MessageSquare className="w-6 h-6 text-[var(--db-ink-faint)] mx-auto" />
                <p className="text-sm font-medium text-[var(--db-ink)]">
                  {posts.length === 0
                    ? 'Belum ada thread di forum ini.'
                    : 'Tidak ada thread yang cocok.'}
                </p>
                <p className="text-xs text-[var(--db-ink-muted)]">
                  {posts.length === 0
                    ? 'Klik Post Baru untuk memulai diskusi atau membagikan sesi.'
                    : 'Coba ubah kata kunci atau filter.'}
                </p>
              </div>
            ) : (
              <>
                <div
                  className={
                    viewMode === 'gallery'
                      ? selectedPost
                        ? 'grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2'
                        : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'
                      : 'flex flex-col gap-2'
                  }
                >
                  {filteredPosts.map((post) => (
                    <FeedPostTile
                      key={post.id}
                      post={post}
                      reactions={reactions[post.id] ?? []}
                      active={post.id === selectedId}
                      variant={viewMode}
                      onOpen={(p) => setSelectedId(p.id)}
                    />
                  ))}
                </div>
                {hasMore && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadMore()}
                    className="w-full py-2.5 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-xs font-medium text-[var(--db-ink-muted)] hover:text-[var(--db-ink)] hover:bg-[var(--db-surface-subtle)] disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
                  </button>
                )}
              </>
            )}
          </div>

          {/* Right: Sticky independent-scroll thread pane on desktop */}
          {selectedPost && (
            <aside className="hidden lg:flex min-h-0 flex-col rounded-xl border border-[var(--db-border)] overflow-hidden bg-[var(--db-bg)]">
              {renderThread(selectedPost, {
                onClose: () => setSelectedId(null),
              })}
            </aside>
          )}
        </div>

        {/* Mobile full-screen thread modal with Back button */}
        {selectedPost &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              data-app-surface="dashboard-portal"
              className="lg:hidden fixed inset-0 z-[70] bg-[var(--db-bg)] flex flex-col"
            >
              <div className="flex-1 min-h-0">
                {renderThread(selectedPost, {
                  showBackButton: true,
                  onClose: () => setSelectedId(null),
                })}
              </div>
            </div>,
            document.body
          )}

        <FeedMediaModal post={viewer} onClose={() => setViewer(null)} />
      </div>
    </ProfilePreviewProvider>
  );
};
