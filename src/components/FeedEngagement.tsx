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
  durationLabel?: string;
}

export const FeedEngagement: React.FC<FeedEngagementProps> = ({
  logId,
  currentUserId,
  durationLabel,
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
    <div className="space-y-2 text-left">
      <div className="flex items-center flex-wrap gap-x-2 gap-y-1 pt-0.5">
        {durationLabel && (
          <>
            <span className="db-faint tabular-nums">{durationLabel}</span>
            <span className="db-faint" aria-hidden="true">·</span>
          </>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void toggleReaction()}
          data-active={myReaction ? 'true' : undefined}
          className="db-ghost-action"
        >
          <Flame
            className="w-3.5 h-3.5"
            style={myReaction ? { color: 'var(--db-accent)' } : undefined}
          />
          {reactionCount > 0 ? reactionCount : 'Reaksi'}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-active={open ? 'true' : undefined}
          className="db-ghost-action"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          {comments.length > 0 ? comments.length : 'Komentar'}
        </button>
      </div>

      {open && (
        <div
          className="pt-2 mt-1 space-y-2"
          style={{ borderTop: '1px solid var(--db-border)' }}
        >
          {comments.length === 0 ? (
            <p className="db-faint">
              Belum ada komentar. Jadilah yang pertama.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {comments.map((comment) => (
                <div
                  key={comment.id}
                  className="flex items-start gap-2 text-xs text-left"
                >
                  <UserAvatar
                    name={comment.full_name || comment.username || 'User'}
                    avatarUrl={comment.avatar_url || undefined}
                    sizeClass="w-6 h-6 shrink-0"
                    textSizeClass="text-[9px]"
                    ringClass=""
                    roundedClass="rounded-md"
                  />
                  <div className="min-w-0 flex-1 leading-snug">
                    <span
                      className="font-semibold"
                      style={{ color: 'var(--db-ink)' }}
                    >
                      {comment.full_name || comment.username || 'Pengguna'}
                    </span>{' '}
                    <span
                      className="break-words"
                      style={{ color: 'var(--db-ink-muted)' }}
                    >
                      {comment.body}
                    </span>
                  </div>
                  {currentUserId === comment.user_id && (
                    <button
                      type="button"
                      onClick={() => void deleteComment(comment.id)}
                      title="Hapus komentar"
                      className="db-icon-btn w-6 h-6 shrink-0"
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
              className="db-input flex-1 !h-8 !text-xs"
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              onClick={() => void submitComment()}
              className="db-btn-secondary !h-8 !px-2.5 shrink-0"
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
