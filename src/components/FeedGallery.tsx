import React, { useCallback, useEffect, useState } from 'react';
import { Images, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  fetchFeedReactions,
  fetchFeedReplyCounts,
  fetchUserFeedPosts,
  type FeedPost,
  type FeedReactionMap,
} from '../lib/feedPosts';
import { FeedPostTile } from './FeedPostTile';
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
 * klik kartu pindah ke tab Feed dengan thread itu langsung terbuka.
 */
export const FeedGallery: React.FC<FeedGalleryProps> = ({
  userId,
  isOwn = false,
  limit = 18,
  title = 'Jejak Immersion',
  onOpenFeed,
  onUpload,
}) => {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [reactions, setReactions] = useState<FeedReactionMap>({});
  const [loading, setLoading] = useState(true);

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
        await fetchFeedReactions(withCounts.map((row) => row.id))
      );
    } finally {
      setLoading(false);
    }
  }, [userId, limit]);

  useEffect(() => {
    void load();
  }, [load]);

  const openInFeed = (post: FeedPost) => {
    onOpenFeed?.();
    navigate(
      `/dashboard?tab=feed&post=${encodeURIComponent(post.id)}&u=${encodeURIComponent(post.userId)}`
    );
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
                  ? `${posts.length} jejak — klik untuk buka thread di Feed`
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
                onOpen={openInFeed}
              />
            ))}
          </div>
        )}
      </div>
    </ProfilePreviewProvider>
  );
};
