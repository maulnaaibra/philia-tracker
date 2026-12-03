import { supabase } from './supabase';
import {
  normalizeAvatarFrame,
  sanitizeSafeImageUrl,
} from './profileMeta';

export const FEED_MEDIA_BUCKET = 'feed-media';
export const FEED_MAX_IMAGE_BYTES = 12 * 1024 * 1024;
export const FEED_MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const FEED_MAX_AUDIO_BYTES = 20 * 1024 * 1024;

export interface FeedPost {
  id: string;
  userId: string;
  userName: string;
  username: string;
  avatarUrl: string | null;
  avatarFrame: string | null;
  body: string;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  contextTitle: string | null;
  contextCategory: string | null;
  contextMinutes: number | null;
  createdAt: string;
  likeCount: number;
  likedByMe: boolean;
  replyCount: number;
}

interface FeedPostRow {
  id: string;
  user_id: string;
  body: string | null;
  media_url: string;
  media_type: string;
  context_title: string | null;
  context_category: string | null;
  context_minutes: number | null;
  created_at: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  avatar_frame: string | null;
  like_count: number | null;
  liked_by_me: boolean | null;
  reply_count: number | null;
}

function mapRow(row: FeedPostRow): FeedPost {
  const name = row.full_name?.trim() || row.username?.trim() || 'Pelajar Immersion';
  return {
    id: row.id,
    userId: row.user_id,
    userName: name,
    username: row.username?.trim() || '',
    avatarUrl: sanitizeSafeImageUrl(row.avatar_url),
    avatarFrame: normalizeAvatarFrame(row.avatar_frame),
    body: (row.body ?? '').trim(),
    mediaUrl: row.media_url,
    mediaType: row.media_type === 'video' ? 'video' : 'image',
    contextTitle: row.context_title,
    contextCategory: row.context_category,
    contextMinutes:
      row.context_minutes === null || row.context_minutes === undefined
        ? null
        : Number(row.context_minutes),
    createdAt: row.created_at,
    likeCount: Math.max(0, Number(row.like_count) || 0),
    likedByMe: Boolean(row.liked_by_me),
    replyCount: Math.max(0, Number(row.reply_count) || 0),
  };
}

export function formatFeedTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diffSec = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (diffSec < 60) return 'baru saja diupload';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min} menit lalu`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} jam lalu`;
  const day = Math.floor(hour / 24);
  if (day < 7) return `${day} hari lalu`;
  if (day < 30) return `${Math.floor(day / 7)} minggu lalu`;
  if (day < 365) return `${Math.floor(day / 30)} bulan lalu`;
  return `${Math.floor(day / 365)} tahun lalu`;
}

/** Tanggal + jam lengkap, mis. "03 Des 2026 • 14:32". */
export function formatFeedDateTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return '';
  const datePart = date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart} • ${timePart.replace(/\./g, ':')}`;
}

export async function fetchFeedPosts(
  limit = 24,
  before?: string
): Promise<FeedPost[]> {
  const { data, error } = await supabase.rpc('get_feed_posts', {
    p_limit: limit,
    p_before: before ?? null,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as FeedPostRow[]).map(mapRow);
}

export async function fetchUserFeedPosts(
  userId: string,
  limit = 30
): Promise<FeedPost[]> {
  const { data, error } = await supabase.rpc('get_user_feed_posts', {
    p_user_id: userId,
    p_limit: limit,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as FeedPostRow[]).map(mapRow);
}

async function compressFeedImage(file: File): Promise<File> {
  // GIF/WebP animasi jangan dikompres ke WebP statis.
  if (file.type === 'image/gif' || file.type === 'image/webp') return file;
  if (file.size <= 900 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', 0.86)
    );
    if (!blob || blob.size >= file.size) return file;
    const base = file.name.replace(/\.[^.]+$/, '') || 'jejak';
    return new File([blob], `${base}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

export async function uploadFeedMedia(
  userId: string,
  file: File
): Promise<{ url: string; path: string; type: 'image' | 'video' }> {
  const uploaded = await uploadMediaFile(userId, file, false);
  return { ...uploaded, type: uploaded.type === 'video' ? 'video' : 'image' };
}

export async function uploadReplyMedia(
  userId: string,
  file: File
): Promise<{ url: string; path: string; type: 'image' | 'video' | 'audio' }> {
  return uploadMediaFile(userId, file, true);
}

async function uploadMediaFile(
  userId: string,
  file: File,
  allowAudio: boolean
): Promise<{ url: string; path: string; type: 'image' | 'video' | 'audio' }> {
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  const isAudio = file.type.startsWith('audio/');
  if (!isImage && !isVideo && !(allowAudio && isAudio)) {
    throw new Error(
      allowAudio
        ? 'Pilih file gambar, GIF, video, atau audio.'
        : 'Pilih file gambar atau video.'
    );
  }
  if (isImage && file.size > FEED_MAX_IMAGE_BYTES) {
    throw new Error('Ukuran gambar maksimal 12 MB.');
  }
  if (isVideo && file.size > FEED_MAX_VIDEO_BYTES) {
    throw new Error('Ukuran video maksimal 40 MB.');
  }
  if (isAudio && file.size > FEED_MAX_AUDIO_BYTES) {
    throw new Error('Ukuran audio maksimal 20 MB.');
  }

  const prepared = isImage ? await compressFeedImage(file) : file;
  const ext =
    (prepared.name.split('.').pop() || (isImage ? 'webp' : 'mp4'))
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '') || 'bin';
  const path = `${userId}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage
    .from(FEED_MEDIA_BUCKET)
    .upload(path, prepared, {
      cacheControl: '3600',
      upsert: false,
      contentType: prepared.type || undefined,
    });
  if (error) throw error;

  const { data } = supabase.storage.from(FEED_MEDIA_BUCKET).getPublicUrl(path);
  return {
    url: data.publicUrl,
    path,
    type: isImage ? 'image' : isVideo ? 'video' : 'audio',
  };
}

export interface CreateFeedPostInput {
  userId: string;
  body?: string;
  mediaUrl: string;
  mediaPath: string;
  mediaType: 'image' | 'video';
  context?: {
    logId?: string | null;
    title?: string | null;
    category?: string | null;
    minutes?: number | null;
  } | null;
}

export async function createFeedPost(
  input: CreateFeedPostInput
): Promise<FeedPost | null> {
  const { data, error } = await supabase
    .from('feed_posts')
    .insert({
      user_id: input.userId,
      body: (input.body ?? '').slice(0, 2000),
      media_url: input.mediaUrl,
      media_path: input.mediaPath,
      media_type: input.mediaType,
      log_id: input.context?.logId ?? null,
      context_title: input.context?.title?.slice(0, 300) ?? null,
      context_category: input.context?.category?.slice(0, 64) ?? null,
      context_minutes: input.context?.minutes ?? null,
    })
    .select('id')
    .single();
  if (error) throw error;
  const rows = await fetchUserFeedPosts(input.userId, 1);
  return rows.find((row) => row.id === data?.id) ?? rows[0] ?? null;
}

export async function deleteFeedPost(post: FeedPost): Promise<void> {
  const { error } = await supabase
    .from('feed_posts')
    .delete()
    .eq('id', post.id);
  if (error) throw error;
  const marker = `/storage/v1/object/public/${FEED_MEDIA_BUCKET}/`;
  const idx = post.mediaUrl.indexOf(marker);
  if (idx >= 0) {
    const path = decodeURIComponent(post.mediaUrl.slice(idx + marker.length));
    await supabase.storage.from(FEED_MEDIA_BUCKET).remove([path]);
  }
}

export async function setFeedLike(
  postId: string,
  userId: string,
  liked: boolean
): Promise<void> {
  if (liked) {
    const { error } = await supabase
      .from('feed_post_likes')
      .insert({ post_id: postId, user_id: userId });
    if (error && error.code !== '23505') throw error;
    return;
  }
  const { error } = await supabase
    .from('feed_post_likes')
    .delete()
    .eq('post_id', postId)
    .eq('user_id', userId);
  if (error) throw error;
}

export const FEED_QUICK_EMOJIS = [
  '❤️',
  '🔥',
  '😂',
  '👏',
  '😮',
  '🥹',
  '💀',
  '🎉',
];

export interface FeedReactionChip {
  emoji: string;
  count: number;
  mine: boolean;
}

export type FeedReactionMap = Record<string, FeedReactionChip[]>;

interface FeedReactionRow {
  post_id: string;
  user_id: string;
  emoji: string;
}

/** Ambil semua reaksi untuk daftar post, dikelompokkan per post & emoji. */
export async function fetchFeedReactions(
  postIds: string[],
  userId?: string
): Promise<FeedReactionMap> {
  if (postIds.length === 0) return {};
  const { data, error } = await supabase
    .from('feed_post_reactions')
    .select('post_id,user_id,emoji')
    .in('post_id', postIds);
  if (error || !Array.isArray(data)) return {};

  const map: FeedReactionMap = {};
  for (const row of data as FeedReactionRow[]) {
    const list = (map[row.post_id] ??= []);
    const found = list.find((item) => item.emoji === row.emoji);
    if (found) {
      found.count += 1;
      if (row.user_id === userId) found.mine = true;
    } else {
      list.push({
        emoji: row.emoji,
        count: 1,
        mine: row.user_id === userId,
      });
    }
  }
  for (const key of Object.keys(map)) {
    map[key].sort((a, b) => b.count - a.count);
  }
  return map;
}

export async function setFeedReaction(
  postId: string,
  userId: string,
  emoji: string,
  active: boolean
): Promise<void> {
  if (active) {
    const { error } = await supabase
      .from('feed_post_reactions')
      .insert({ post_id: postId, user_id: userId, emoji });
    if (error && error.code !== '23505') throw error;
    return;
  }
  const { error } = await supabase
    .from('feed_post_reactions')
    .delete()
    .eq('post_id', postId)
    .eq('user_id', userId)
    .eq('emoji', emoji);
  if (error) throw error;
}

export interface FeedReply {
  id: string;
  postId: string;
  userId: string;
  userName: string;
  username: string;
  avatarUrl: string | null;
  avatarFrame: string | null;
  body: string;
  mediaUrl: string | null;
  mediaType: 'image' | 'video' | 'audio' | null;
  mediaPath: string | null;
  replyToId: string | null;
  createdAt: string;
}

interface FeedReplyRow {
  id: string;
  post_id: string;
  user_id: string;
  body: string;
  created_at: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  avatar_frame: string | null;
  media_url?: string | null;
  media_type?: string | null;
  media_path?: string | null;
  reply_to_id?: string | null;
}

function mapReplyRow(row: FeedReplyRow): FeedReply {
  const mediaType =
    row.media_type === 'video'
      ? 'video'
      : row.media_type === 'audio'
        ? 'audio'
        : row.media_type === 'image'
          ? 'image'
          : null;
  return {
    id: row.id,
    postId: row.post_id,
    userId: row.user_id,
    userName:
      row.full_name?.trim() || row.username?.trim() || 'Pelajar Immersion',
    username: row.username?.trim() || '',
    avatarUrl: sanitizeSafeImageUrl(row.avatar_url),
    avatarFrame: normalizeAvatarFrame(row.avatar_frame),
    body: (row.body ?? '').trim(),
    mediaUrl: row.media_url ?? null,
    mediaType,
    mediaPath: row.media_path ?? null,
    replyToId: row.reply_to_id ?? null,
    createdAt: row.created_at,
  };
}

export async function fetchFeedReplies(
  postId: string,
  limit = 200
): Promise<FeedReply[]> {
  const { data, error } = await supabase.rpc('get_feed_post_replies', {
    p_post_id: postId,
    p_limit: limit,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as FeedReplyRow[]).map(mapReplyRow);
}

export async function createFeedReply(
  postId: string,
  userId: string,
  body: string,
  media?: { url: string; path: string; type: 'image' | 'video' | 'audio' } | null,
  replyToId?: string | null
): Promise<void> {
  const clean = body.trim().slice(0, 1000);
  if (!clean && !media) return;
  const payload: {
    post_id: string;
    user_id: string;
    body: string;
    media_url?: string;
    media_path?: string;
    media_type?: string;
    reply_to_id?: string;
  } = {
    post_id: postId,
    user_id: userId,
    body: clean,
  };
  if (media) {
    payload.media_url = media.url;
    payload.media_path = media.path;
    payload.media_type = media.type;
  }
  if (replyToId) payload.reply_to_id = replyToId;
  const { error } = await supabase.from('feed_post_replies').insert(payload);
  if (error) throw error;
}

export async function deleteFeedReply(reply: FeedReply): Promise<void> {
  const { error } = await supabase
    .from('feed_post_replies')
    .delete()
    .eq('id', reply.id);
  if (error) throw error;
  if (reply.mediaPath) {
    await supabase.storage.from(FEED_MEDIA_BUCKET).remove([reply.mediaPath]);
  }
}

/** Edit teks jejak (hanya pemilik, dijaga RLS). */
export async function updateFeedPostBody(
  postId: string,
  body: string
): Promise<void> {
  const clean = body.trim().slice(0, 2000);
  const { error } = await supabase
    .from('feed_posts')
    .update({ body: clean })
    .eq('id', postId);
  if (error) throw error;
}

/** Edit teks balasan (hanya pemilik, dijaga RLS). */
export async function updateFeedReplyBody(
  replyId: string,
  body: string
): Promise<void> {
  const clean = body.trim().slice(0, 1000);
  if (!clean) throw new Error('Teks balasan tidak boleh kosong.');
  const { error } = await supabase
    .from('feed_post_replies')
    .update({ body: clean })
    .eq('id', replyId);
  if (error) throw error;
}

/** Jumlah balasan per jejak (dipakai untuk badge di kartu feed). */
export async function fetchFeedReplyCounts(
  postIds: string[]
): Promise<Record<string, number>> {
  if (postIds.length === 0) return {};
  const { data, error } = await supabase.rpc('get_feed_reply_counts', {
    p_post_ids: postIds,
  });
  if (error || !Array.isArray(data)) return {};
  const map: Record<string, number> = {};
  for (const row of data as Array<{ post_id: string; reply_count: number }>) {
    map[row.post_id] = Math.max(0, Number(row.reply_count) || 0);
  }
  return map;
}
