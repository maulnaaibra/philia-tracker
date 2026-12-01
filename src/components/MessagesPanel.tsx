import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Send, MessageSquare, ArrowLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import { UserAvatar } from './UserAvatar';
import { ProfileDashboardSection } from './ProfileDashboardSection';
import {
  buildPublicShowcaseFromRpc,
  type PublicProfileSnapshot,
} from '../lib/profileMeta';

interface MessageRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

interface PeerProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
}

interface Conversation {
  peerId: string;
  peer?: PeerProfile;
  last: MessageRow;
  unread: number;
}

interface MessagesPanelProps {
  currentUserId: string;
  currentUserName: string;
  initialPeerId?: string | null;
}

export const MessagesPanel: React.FC<MessagesPanelProps> = ({
  currentUserId,
  currentUserName,
  initialPeerId,
}) => {
  const [rows, setRows] = useState<MessageRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, PeerProfile>>({});
  const [activePeer, setActivePeer] = useState<string | null>(
    initialPeerId ?? null
  );
  const [thread, setThread] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [blockedPair, setBlockedPair] = useState(false);
  const [peerSnapshot, setPeerSnapshot] = useState<PublicProfileSnapshot | null>(
    null
  );
  const [peerSnapshotLoading, setPeerSnapshotLoading] = useState(false);
  const [pane, setPane] = useState<'profile' | 'chat'>('profile');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PeerProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadAll = useCallback(async () => {
    if (!currentUserId) return;
    const [incoming, outgoing] = await Promise.all([
      supabase
        .from('messages')
        .select('*')
        .eq('recipient_id', currentUserId)
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('messages')
        .select('*')
        .eq('sender_id', currentUserId)
        .order('created_at', { ascending: false })
        .limit(200),
    ]);
    if (incoming.error || outgoing.error) {
      toast.error(
        (incoming.error ?? outgoing.error)?.message || 'Gagal memuat pesan.'
      );
      setLoading(false);
      return;
    }
    const merged = [
      ...((incoming.data ?? []) as MessageRow[]),
      ...((outgoing.data ?? []) as MessageRow[]),
    ].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    setRows(merged);
    setLoading(false);
  }, [currentUserId]);

  useEffect(() => {
    void loadAll();
    const channel = supabase
      .channel('messages-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => void loadAll()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadAll]);

  const conversations = useMemo<Conversation[]>(() => {
    const map = new Map<string, Conversation>();
    rows.forEach((row) => {
      const peerId =
        row.sender_id === currentUserId ? row.recipient_id : row.sender_id;
      const existing = map.get(peerId);
      const unreadDelta =
        row.recipient_id === currentUserId && !row.read_at ? 1 : 0;
      if (!existing) {
        map.set(peerId, { peerId, last: row, unread: unreadDelta });
      } else {
        existing.unread += unreadDelta;
      }
    });
    return Array.from(map.values());
  }, [rows, currentUserId]);

  // Ambil profil lawan bicara
  useEffect(() => {
    const missing = conversations
      .map((c) => c.peerId)
      .filter((id) => !profiles[id]);
    if (!missing.length) return;
    let active = true;
    void supabase
      .rpc('get_chat_profiles', { p_ids: missing })
      .then(({ data }) => {
        if (!active || !data) return;
        setProfiles((prev) => {
          const next = { ...prev };
          (data as PeerProfile[]).forEach((p) => {
            next[p.id] = p;
          });
          return next;
        });
      });
    return () => {
      active = false;
    };
  }, [conversations, profiles]);

  const loadThread = useCallback(async () => {
    if (!activePeer || !currentUserId) return;
    const [sent, received] = await Promise.all([
      supabase
        .from('messages')
        .select('*')
        .eq('sender_id', currentUserId)
        .eq('recipient_id', activePeer)
        .limit(200),
      supabase
        .from('messages')
        .select('*')
        .eq('sender_id', activePeer)
        .eq('recipient_id', currentUserId)
        .limit(200),
    ]);
    if (sent.error || received.error) {
      toast.error(
        (sent.error ?? received.error)?.message || 'Gagal memuat percakapan.'
      );
    }
    const merged = [
      ...((sent.data ?? []) as MessageRow[]),
      ...((received.data ?? []) as MessageRow[]),
    ].sort((a, b) => (a.created_at > b.created_at ? 1 : -1));
    setThread(merged);
    await supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_id', currentUserId)
      .eq('sender_id', activePeer)
      .is('read_at', null);
  }, [activePeer, currentUserId]);


  useEffect(() => {
    if (!activePeer) {
      setPeerSnapshot(null);
      return;
    }
    const username = profiles[activePeer]?.username;
    if (!username) return;
    let active = true;
    setPeerSnapshotLoading(true);
    setPane('profile');
    void supabase
      .rpc('get_public_profile_showcase', { p_handle: username })
      .then(({ data }) => {
        if (!active) return;
        const row = Array.isArray(data) ? data[0] : data;
        setPeerSnapshot(
          row ? buildPublicShowcaseFromRpc(row as never) : null
        );
        setPeerSnapshotLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activePeer, profiles]);

  useEffect(() => {
    void loadThread();
  }, [loadThread, rows]);

  useEffect(() => {
    if (!activePeer) {
      setBlockedPair(false);
      return;
    }
    let active = true;
    void supabase
      .rpc('is_blocked', { a: currentUserId, b: activePeer })
      .then(({ data }) => {
        if (active) setBlockedPair(Boolean(data));
      });
    return () => {
      active = false;
    };
  }, [activePeer, currentUserId, rows]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || !activePeer) return;
    setSending(true);
    const { error } = await supabase.from('messages').insert({
      sender_id: currentUserId,
      recipient_id: activePeer,
      body: text.slice(0, 2000),
    });
    setSending(false);
    if (error) {
      toast.error(error.message || 'Pesan gagal dikirim.');
      return;
    }
    setDraft('');
    await loadThread();
    await loadAll();
  };

  useEffect(() => {
    const q = searchQuery.trim().replace(/^@+/, '').trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void supabase
        .rpc('search_chat_profiles', { p_query: q })
        .then(({ data }) => {
          if (!active) return;
          const list = ((data ?? []) as PeerProfile[]).filter(
            (row) => row.id !== currentUserId
          );
          setSearchResults(list.slice(0, 8));
          setSearching(false);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery, currentUserId]);

  const activePeerProfile = activePeer ? profiles[activePeer] : null;

  if (!currentUserId) {
    return (
      <div className="card-pro p-6 text-sm text-slate-500">
        Sesi belum siap. Muat ulang halaman sebentar lagi.
      </div>
    );
  }

  if (loading) {
    return (
      <div className="card-pro p-6 text-sm text-slate-500">
        Memuat pesan…
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-[280px_1fr] gap-4">
      <div
        className={`card-pro p-3 space-y-1 ${activePeer ? 'hidden lg:block' : ''}`}
      >
        <div className="flex items-center gap-2 px-2 py-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
          <MessageSquare className="w-3.5 h-3.5 text-rose-600" />
          Percakapan
        </div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari username untuk chat…"
          className="w-full mb-1 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500 focus:bg-white"
        />
        {searchQuery.trim().replace(/^@+/, '').trim().length >= 2 && (
          <div className="mb-1 space-y-1">
            {searching && (
              <p className="px-2 text-[11px] text-slate-400">Mencari…</p>
            )}
            {!searching && searchResults.length === 0 && (
              <p className="px-2 text-[11px] text-slate-400">
                Tidak ada pengguna cocok.
              </p>
            )}
            {searchResults.map((result) => (
              <button
                key={result.id}
                type="button"
                onClick={() => {
                  setActivePeer(result.id);
                  setProfiles((prev) => ({ ...prev, [result.id]: result }));
                  setPane('profile');
                  setSearchQuery('');
                  setSearchResults([]);
                }}
                className="w-full text-left px-2 py-1.5 rounded-lg flex items-center gap-2 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer"
              >
                <UserAvatar
                  name={result.full_name || result.username || 'User'}
                  avatarUrl={result.avatar_url || undefined}
                  sizeClass="w-7 h-7"
                  textSizeClass="text-[10px]"
                  ringClass=""
                  roundedClass="rounded-lg"
                />
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold text-slate-800 truncate">
                    {result.full_name || result.username || 'Pengguna'}
                  </span>
                  {result.username && (
                    <span className="block text-[10px] text-slate-500 truncate">
                      @{result.username}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
        {conversations.length === 0 && (
          <p className="px-2 py-3 text-xs text-slate-500">
            Belum ada pesan. Buka profil pengguna lalu klik “Kirim Pesan”.
          </p>
        )}
        {conversations.map((conversation) => {
          const peer = profiles[conversation.peerId];
          return (
            <button
              key={conversation.peerId}
              type="button"
              onClick={() => {
                  setActivePeer(conversation.peerId);
                  setPane('profile');
                }}
              className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center gap-2.5 transition cursor-pointer ${
                activePeer === conversation.peerId
                  ? 'bg-rose-50 border border-rose-200'
                  : 'hover:bg-slate-50 border border-transparent'
              }`}
            >
              <UserAvatar
                name={peer?.full_name || 'User'}
                avatarUrl={peer?.avatar_url || undefined}
                sizeClass="w-8 h-8"
                textSizeClass="text-xs"
                ringClass=""
                roundedClass="rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {peer?.full_name || peer?.username || 'Pengguna'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {conversation.last.body}
                </div>
              </div>
              {conversation.unread > 0 && (
                <span className="shrink-0 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {conversation.unread}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className={`card-pro p-4 flex flex-col min-h-[420px] ${activePeer ? '' : 'hidden lg:flex'}`}>
        {!activePeer ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-2 text-slate-400">
            <MessageSquare className="w-10 h-10" />
            <p className="text-xs font-semibold">
              Pilih percakapan di kiri untuk mulai chat.
            </p>
          </div>
        ) : pane === 'profile' ? (
          <div className="flex flex-col min-h-[420px]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setPane('chat')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Buka Chat
              </button>
              {activePeerProfile?.username && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/u/${activePeerProfile.username}`)
                  }
                  className="text-[11px] font-semibold text-slate-500 hover:text-rose-600 cursor-pointer"
                >
                  Buka halaman profil
                </button>
              )}
            </div>
            <div className="pt-2 overflow-y-auto min-h-[520px]">
              {peerSnapshotLoading ? (
                <div className="card-pro p-6 text-sm text-slate-500">
                  Memuat dashboard…
                </div>
              ) : peerSnapshot ? (
                <ProfileDashboardSection
                  snapshot={peerSnapshot}
                  isOwnProfile={false}
                />
              ) : (
                <div className="card-pro p-6 text-sm text-slate-500">
                  Dashboard profil ini tidak publik atau belum dibagikan.
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setActivePeer(null)}
                className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Kembali"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <UserAvatar
                name={
                  activePeerProfile?.full_name ||
                  activePeerProfile?.username ||
                  'User'
                }
                avatarUrl={activePeerProfile?.avatar_url || undefined}
                sizeClass="w-9 h-9"
                textSizeClass="text-xs"
                ringClass=""
                roundedClass="rounded-xl"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-slate-900 truncate">
                  {activePeerProfile?.full_name ||
                    activePeerProfile?.username ||
                    'Pengguna'}
                </div>
                {activePeerProfile?.username && (
                  <Link
                    to={`/u/${activePeerProfile.username}`}
                    className="text-[11px] font-semibold text-rose-600 hover:underline"
                  >
                    @{activePeerProfile.username} · Lihat dashboard
                  </Link>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-3 space-y-2 max-h-[50vh]">
              {thread.map((message) => {
                const mine = message.sender_id === currentUserId;
                return (
                  <div
                    key={message.id}
                    className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[75%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                        mine
                          ? 'bg-rose-600 text-white rounded-br-sm'
                          : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                      }`}
                    >
                      {message.body}
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {blockedPair ? (
              <div className="pt-3 border-t border-slate-100 text-xs font-semibold text-red-600">
                Chat dinonaktifkan: salah satu pihak memblokir. Buka blokir dari
                profil untuk mengirim pesan lagi.
              </div>
            ) : (
            <div className="pt-3 border-t border-slate-100 flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder={`Tulis pesan untuk ${
                  activePeerProfile?.full_name || currentUserName
                }…`}
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500 focus:bg-white resize-none"
              />
              <button
                type="button"
                disabled={sending || !draft.trim()}
                onClick={() => void handleSend()}
                className="px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Kirim
              </button>
            </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
