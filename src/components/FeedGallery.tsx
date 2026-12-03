import React, { useCallback, useEffect, useState } from 'react';
import { Images, Sparkles, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import {
  deleteFeedPost,
  fetchFeedReactions,
  fetchFeedReplyCounts,
  fetchUserFeedPosts,
  setFeedLike,
  setFeedReaction,
  type FeedPost,
  type FeedReactionMap,
} from '../lib/feedPosts';
import { FeedPostTile } from './FeedPostTile';
import { FeedThread } from './FeedThread';
import { ProfilePreviewProvider } from './ProfilePreviewProvider';

interface FeedGalleryProps {
  userId: string;
  isOwn?: boolean;
  limit?: number;
  title?: string;
  onOpenFeed?: () => void;
  onUpload?: () => void;
}

/**
 * Jejak immersion di halaman profil. Tampil sebagai kartu (ada border), dan
 * klik kartu langsung membuka thread balasan seperti di tab Feed.
 */
export const FeedGallery: React.FC<FeedGalleryProps> = ({
  userId,
  isOwn = false,
  limit = 18,
  title = 'Jejak Immersion',
  onOpenFeed,
  onUpload,
}) => {
  const { user } = useAuth();
  const currentUserId = user?.id;
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [reactions, setReactions] = useState<FeedReactionMap>({});
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const navigate = useNavigate();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await fetchUserFeedPosts(userId, limit);
      const counts = await fetchFeedReplyCounts(rows.map((row) => row.id));
      const withCounts = rows.map((row) => ({
        ...row,
        replyCount: counts[row.id] ?? row.replyCount,
      }));
      setPosts(withCounts);
      setReactions(
        await fetchFeedReactions(
          withCounts.map((row) => row.id),
          currentUserId
        )
      );
    } finally {
      setLoading(false);
    }
  }, [userId, limit, currentUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleLike = async (post: FeedPost) => {
    if (!currentUserId) {
      toast.error('Masuk dulu untuk menyukai jejak.');
      return;
    }
    const nextLiked = !post.likedByMe;
    setPosts((prev) =>
      prev.map((item) =>
        item.id === post.id
          ? {
              ...item,
              likedByMe: nextLiked,
              likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
            }
          : item
      )
    );
    try {
      await setFeedLike(post.id, currentUserId, nextLiked);
    } catch {
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? {
                ...item,
                likedByMe: !nextLiked,
                likeCount: Math.max(0, item.likeCount + (nextLiked ? -1 : 1)),
              }
            : item
        )
      );
      toast.error('Gagal menyimpan suka.');
    }
  };

  const handleReact = async (post: FeedPost, emoji: string) => {
    if (!currentUserId) {
      toast.error('Masuk dulu untuk memberi reaksi.');
      return;
    }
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
      return { ...prev, [post.id]: list.sort((a, b) => b.count - a.count) };
    });
    try {
      await setFeedReaction(post.id, currentUserId, emoji, active);
    } catch {
      setReactions((prev) => ({ ...prev, [post.id]: current }));
      toast.error('Gagal menyimpan reaksi.');
    }
  };

  const handleDelete = async (post: FeedPost) => {
    if (!window.confirm('Hapus jejak ini? Media ikut terhapus.')) return;
    try {
      await deleteFeedPost(post);
      setPosts((prev) => prev.filter((item) => item.id !== post.id));
      setActiveId(null);
      toast.success('Jejak dihapus.');
    } catch {
      toast.error('Gagal menghapus jejak.');
    }
  };

  if (loading) {
    return (
      <div className="card-pro p-5 space-y-3">
        <div className="h-4 w-32 rounded bg-slate-100 animate-pulse" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-56 rounded-xl bg-slate-100 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (posts.length === 0 && !isOwn) return null;

  const activePost = posts.find((post) => post.id === activeId) ?? null;

  return (
    <ProfilePreviewProvider>
      <div className="card-pro p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-600">
              <Images className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">
                {posts.length > 0
                  ? `${posts.length} jejak — klik untuk buka thread balasan`
                  : 'Belum ada media'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isOwn && onUpload && (
              <button
                type="button"
                onClick={() => {
                  if (onUpload) onUpload();
                  else navigate('/dashboard?tab=feed');
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition cursor-pointer"
              >
                + Upload Jejak
              </button>
            )}
            {onOpenFeed && (
              <button
                type="button"
                onClick={onOpenFeed}
                className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:border-rose-300 transition cursor-pointer"
              >
                Lihat Feed
              </button>
            )}
          </div>
        </div>

        {posts.length === 0 ? (
          <div className="rounded-xl bg-slate-50 border border-dashed border-slate-200 p-6 text-center space-y-1.5">
            <Sparkles className="w-6 h-6 text-rose-500 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">
              Belum ada jejak yang di-upload.
            </p>
            <p className="text-[11px] text-slate-500">
              Upload screenshot sesi di tab <b>Feed</b> supaya muncul di sini.
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <FeedPostTile
                key={post.id}
                post={post}
                reactions={reactions[post.id] ?? []}
                active={post.id === activeId}
                onOpen={(next) => setActiveId(next.id)}
              />
            ))}
          </div>
        )}
      </div>

      {activePost && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setActiveId(null)}
        >
          <div
            className="w-full max-w-2xl h-[85vh] bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200 lg:hidden">
              <span className="text-xs font-extrabold text-slate-700">
                Thread jejak
              </span>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <FeedThread
                post={activePost}
                currentUserId={currentUserId}
                reactions={reactions[activePost.id] ?? []}
                onToggleLike={(post) => void handleToggleLike(post)}
                onReact={(post, emoji) => void handleReact(post, emoji)}
                onDelete={
                  isOwn ? (post) => void handleDelete(post) : undefined
                }
                onClose={() => setActiveId(null)}
                onReplyCountChange={(postId, delta) =>
                  setPosts((prev) =>
                    prev.map((item) =>
                      item.id === postId
                        ? {
                            ...item,
                            replyCount: Math.max(0, item.replyCount + delta),
                          }
                        : item
                    )
                  )
                }
              />
            </div>
          </div>
        </div>
      )}
    </ProfilePreviewProvider>
  );
};
