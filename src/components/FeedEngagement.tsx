import React, { useCallback, useEffect, useState } from 'react';
import { Flame, Loader2, MessageCircle, Send, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { UserAvatar } from './UserAvatar';

interface LogComment {
  id: string;
  user_id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  body: string;
  created_at: string;
}

interface FeedEngagementProps {
  logId: string;
  currentUserId?: string;
}

export const FeedEngagement: React.FC<FeedEngagementProps> = ({
  logId,
  currentUserId,
}) => {
  const [reactions, setReactions] = useState<string[]>([]);
  const [comments, setComments] = useState<LogComment[]>([]);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadReactions = useCallback(async () => {
    const { data } = await supabase
      .from('log_reactions')
      .select('user_id')
      .eq('log_id', logId);
    setReactions(
      ((data ?? []) as Array<{ user_id: string }>).map((row) => row.user_id)
    );
  }, [logId]);

  const loadComments = useCallback(async () => {
    const { data } = await supabase.rpc('get_log_comments', {
      p_log_id: logId,
    });
    setComments(Array.isArray(data) ? (data as LogComment[]) : []);
  }, [logId]);

  useEffect(() => {
    void loadReactions();
  }, [loadReactions]);

  useEffect(() => {
    if (open) void loadComments();
  }, [open, loadComments]);

  const myReaction = Boolean(currentUserId && reactions.includes(currentUserId));
  const reactionCount = reactions.length;

  const toggleReaction = async () => {
    if (!currentUserId) return;
    setBusy(true);
    try {
      if (myReaction) {
        await supabase
          .from('log_reactions')
          .delete()
          .eq('log_id', logId)
          .eq('user_id', currentUserId);
      } else {
        const { error } = await supabase.from('log_reactions').insert({
          log_id: logId,
          user_id: currentUserId,
          emoji: '🔥',
        });
        if (error && error.code !== '23505') throw error;
      }
      await loadReactions();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal memberi reaksi.');
    } finally {
      setBusy(false);
    }
  };

  const submitComment = async () => {
    const body = draft.trim();
    if (!body || !currentUserId) return;
    setSending(true);
    try {
      const { error } = await supabase.from('log_comments').insert({
        log_id: logId,
        user_id: currentUserId,
        body: body.slice(0, 500),
      });
      if (error) throw error;
      setDraft('');
      await loadComments();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengirim komentar.');
    } finally {
      setSending(false);
    }
  };

  const deleteComment = async (id: string) => {
    const { error } = await supabase.from('log_comments').delete().eq('id', id);
    if (error) {
      toast.error(error.message);
      return;
    }
    setComments((prev) => prev.filter((comment) => comment.id !== id));
  };

  return (
    <div className="pt-2 mt-1 border-t border-slate-200/60 space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggleReaction()}
          className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${
            myReaction
              ? 'bg-rose-50 border border-rose-200 text-rose-600'
              : 'bg-white border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-300'
          }`}
        >
          <Flame className="w-3 h-3" />
          {reactionCount > 0 ? reactionCount : 'Reaksi'}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
            open
              ? 'bg-slate-900 text-white'
              : 'bg-white border border-slate-200 text-slate-500 hover:text-slate-900'
          }`}
        >
          <MessageCircle className="w-3 h-3" />
          {comments.length > 0 ? comments.length : 'Komentar'}
        </button>
      </div>

      {open && (
        <div className="space-y-2">
          {comments.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              Belum ada komentar. Jadilah yang pertama.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {comments.map((comment) => (
                <div
                  key={comment.id}
                  className="flex items-start gap-2 text-[11px]"
                >
                  <UserAvatar
                    name={comment.full_name || comment.username || 'User'}
                    avatarUrl={comment.avatar_url || undefined}
                    sizeClass="w-6 h-6"
                    textSizeClass="text-[9px]"
                    ringClass=""
                    roundedClass="rounded-md"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-slate-800">
                      {comment.full_name || comment.username || 'Pengguna'}
                    </span>{' '}
                    <span className="text-slate-600 break-words">
                      {comment.body}
                    </span>
                  </div>
                  {currentUserId === comment.user_id && (
                    <button
                      type="button"
                      onClick={() => void deleteComment(comment.id)}
                      title="Hapus komentar"
                      className="p-1 rounded text-slate-300 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submitComment();
                }
              }}
              maxLength={500}
              placeholder="Tulis komentar…"
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] focus:outline-none focus:border-rose-500 focus:bg-white"
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              onClick={() => void submitComment()}
              className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-60 cursor-pointer"
            >
              {sending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
