import React, { useEffect, useState } from 'react';
import { Images, Play, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { fetchUserFeedPosts, formatFeedDateTime, type FeedPost } from '../lib/feedPosts';
import { FeedMediaModal } from './FeedPostCard';

interface FeedGalleryProps {
  userId: string;
  isOwn?: boolean;
  limit?: number;
  title?: string;
  onOpenFeed?: () => void;
  onUpload?: () => void;
}

export const FeedGallery: React.FC<FeedGalleryProps> = ({
  userId,
  isOwn = false,
  limit = 18,
  title = 'Jejak Immersion',
  onOpenFeed,
  onUpload,
}) => {
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewer, setViewer] = useState<FeedPost | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void fetchUserFeedPosts(userId, limit)
      .then((rows) => {
        if (alive) setPosts(rows);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId, limit]);

  if (loading) {
    return (
      <div className="card-pro p-5 space-y-3">
        <div className="h-4 w-32 rounded bg-slate-100 animate-pulse" />
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="aspect-square rounded-xl bg-slate-100 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (posts.length === 0 && !isOwn) return null;

  return (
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
                ? `${posts.length} media dari proses immersion`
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
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {posts.map((post) => (
            <button
              key={post.id}
              type="button"
              onClick={() => setViewer(post)}
              className="group relative aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-200 cursor-pointer"
              title={`${formatFeedDateTime(post.createdAt)}${post.contextTitle ? ` • ${post.contextTitle}` : ''}`}
            >
              {post.mediaType === 'video' ? (
                <>
                  <video
                    src={post.mediaUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <Play className="w-7 h-7 text-white fill-white drop-shadow" />
                  </span>
                </>
              ) : (
                <img
                  src={post.mediaUrl}
                  alt={post.body || 'Jejak immersion'}
                  loading="lazy"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              )}
              {post.contextTitle && (
                <span className="absolute inset-x-0 bottom-0 px-1.5 py-1 bg-gradient-to-t from-black/75 to-transparent text-[9px] font-semibold text-white truncate text-left">
                  {post.contextTitle}
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <FeedMediaModal post={viewer} onClose={() => setViewer(null)} />
    </div>
  );
};
