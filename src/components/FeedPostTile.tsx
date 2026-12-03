import React, { useEffect, useState } from 'react';
import { Heart, MessageCircle, Play } from 'lucide-react';
import type { FeedPost, FeedReactionChip } from '../lib/feedPosts';
import { formatFeedTime } from '../lib/feedPosts';
import { AppIcon } from './AppIcon';
import { useProfilePreview } from '../lib/profilePreview';
import { UserAvatar } from './UserAvatar';

interface FeedPostTileProps {
  post: FeedPost;
  reactions?: FeedReactionChip[];
  active?: boolean;
  onOpen: (post: FeedPost) => void;
}

function postTitle(post: FeedPost): string {
  const firstLine = post.body.split('\n').map((line) => line.trim()).find(Boolean);
  return firstLine || post.contextTitle || 'Jejak immersion';
}

/**
 * Kartu ringkas ala forum Discord: judul, thumbnail, lalu hitungan balasan
 * dan reaksi. Klik untuk membuka panel thread di kanan.
 */
export const FeedPostTile: React.FC<FeedPostTileProps> = ({
  post,
  reactions = [],
  active = false,
  onOpen,
}) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const reactionTotal = reactions.reduce((sum, chip) => sum + chip.count, 0);
  const preview = useProfilePreview();
  const openAuthor = (event: React.MouseEvent) => {
    event.stopPropagation();
    preview?.openProfile({
      handle: post.username || post.userName,
      name: post.userName,
      avatarUrl: post.avatarUrl,
      frame: post.avatarFrame,
    });
  };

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
      className={`card-pro group text-left p-3 flex flex-col gap-2.5 transition cursor-pointer w-full ${
        active
          ? 'ring-2 ring-rose-400 border-rose-300'
          : 'hover:-translate-y-0.5 hover:shadow-lg'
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
            sizeClass="w-6 h-6"
            textSizeClass="text-[10px]"
            ringClass=""
          />
        </button>
        <button
          type="button"
          onClick={openAuthor}
          className="text-[11px] font-bold text-slate-700 truncate hover:text-rose-600 hover:underline cursor-pointer"
        >
          {post.userName}
        </button>
        <span className="text-[10px] text-slate-400 ml-auto shrink-0">
          {formatFeedTime(post.createdAt)}
        </span>
      </div>

      <p className="text-sm font-bold text-slate-900 leading-snug line-clamp-2 min-h-[2.5rem]">
        {postTitle(post)}
      </p>

      <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-[16/10]">
        <AppIcon
          processName={post.contextCategory || ''}
          title={post.contextTitle || post.body}
          sizeClass="w-6 h-6 absolute top-1.5 left-1.5 z-10"
          roundedClass="rounded-md"
        />
        {post.mediaType === 'video' ? (
          <>
            <video
              src={post.mediaUrl}
              muted
              playsInline
              preload="metadata"
              className="w-full h-full object-cover opacity-90"
            />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="w-9 h-9 rounded-full bg-slate-950/70 text-white flex items-center justify-center">
                <Play className="w-4 h-4 fill-white" />
              </span>
            </span>
          </>
        ) : (
          <img
            src={post.mediaUrl}
            alt={postTitle(post)}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        )}
      </div>

      <div className="flex items-center gap-3 text-[11px] font-bold text-slate-500">
        <span className="inline-flex items-center gap-1">
          <MessageCircle className="w-3.5 h-3.5" />
          {post.replyCount}
          {post.replyCount > 0 && (
            <span className="text-rose-500 font-extrabold">balasan</span>
          )}
        </span>
        <span className="inline-flex items-center gap-1">
          <Heart
            className={`w-3.5 h-3.5 ${post.likedByMe ? 'fill-rose-500 text-rose-500' : ''}`}
          />
          {post.likeCount}
        </span>
        {reactionTotal > 0 && (
          <span className="inline-flex items-center gap-1">
            <span className="text-sm leading-none">🔥</span>
            {reactionTotal}
          </span>
        )}
      </div>
    </div>
  );
};
