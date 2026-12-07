import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, MessageSquare, ArrowLeft, Search, Trash2, ImagePlus, X, Reply } from 'lucide-react';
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
  attachment_url?: string | null;
  attachment_type?: string | null;
  reply_to_id?: string | null;
}

interface PeerProfile {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
}

interface Conversation {
  peerId: string;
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
  initialPeerId,
}) => {
  const [rows, setRows] = useState<MessageRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, PeerProfile>>({});
  const [activePeer, setActivePeer] = useState<string | null>(() => {
    if (initialPeerId) return initialPeerId;
    try {
      return localStorage.getItem('philia_last_peer_v1') || null;
    } catch {
      return null;
    }
  });
  const [thread, setThread] = useState<MessageRow[]>([]);

  useEffect(() => {
    try {
      if (activePeer) {
        localStorage.setItem('philia_last_peer_v1', activePeer);
      } else {
        localStorage.removeItem('philia_last_peer_v1');
      }
    } catch {
      // abaikan
    }
  }, [activePeer]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [attachment, setAttachment] = useState<{
    url: string;
    type: 'image' | 'video';
    name: string;
  } | null>(null);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [replyTo, setReplyTo] = useState<MessageRow | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PeerProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const [previewPeer, setPreviewPeer] = useState<PeerProfile | null>(null);
  const [previewSnapshot, setPreviewSnapshot] =
    useState<PublicProfileSnapshot | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [peerSnapshot, setPeerSnapshot] =
    useState<PublicProfileSnapshot | null>(null);
  const [peerSnapshotLoading, setPeerSnapshotLoading] = useState(false);
  const [blockedPair, setBlockedPair] = useState(false);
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

  // Fallback polling: realtime bisa tertunda saat tab/HP di-background.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadAll();
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 12000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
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

  useEffect(() => {
    const missing = conversations
      .map((c) => c.peerId)
      .filter((id) => !profiles[id]);
    if (!missing.length) return;
    let active = true;
    void supabase.rpc('get_chat_profiles', { p_ids: missing }).then(({ data }) => {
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

  // Pencarian username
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
    void loadThread();
  }, [loadThread, rows]);

  // Status blokir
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

  // Ambil dashboard profil lawan bicara
  useEffect(() => {
    if (!activePeer) {
      setPeerSnapshot(null);
      return;
    }
    const username = profiles[activePeer]?.username;
    if (!username) return;
    let active = true;
    setPeerSnapshotLoading(true);
    void supabase
      .rpc('get_public_profile_showcase', { p_handle: username })
      .then(({ data }) => {
        if (!active) return;
        const row = Array.isArray(data) ? data[0] : data;
        setPeerSnapshot(row ? buildPublicShowcaseFromRpc(row as never) : null);
        setPeerSnapshotLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activePeer, profiles]);

  // Preview dashboard saat memilih nama (sebelum chat)
  useEffect(() => {
    if (!previewPeer?.username) {
      setPreviewSnapshot(null);
      return;
    }
    let active = true;
    setPreviewLoading(true);
    void supabase
      .rpc('get_public_profile_showcase', { p_handle: previewPeer.username })
      .then(({ data }) => {
        if (!active) return;
        const row = Array.isArray(data) ? data[0] : data;
        setPreviewSnapshot(row ? buildPublicShowcaseFromRpc(row as never) : null);
        setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [previewPeer]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [thread]);


  const handleDeleteConversation = async (peerId: string) => {
    if (
      !window.confirm(
        'Hapus seluruh riwayat chat ini? Tidak bisa dibatalkan.'
      )
    ) {
      return;
    }
    const mine = await supabase
      .from('messages')
      .delete()
      .eq('sender_id', currentUserId)
      .eq('recipient_id', peerId);
    const theirs = await supabase
      .from('messages')
      .delete()
      .eq('sender_id', peerId)
      .eq('recipient_id', currentUserId);
    if (mine.error || theirs.error) {
      toast.error((mine.error ?? theirs.error)?.message || 'Gagal menghapus.');
      return;
    }
    toast.success('Riwayat chat dihapus.');
    if (activePeer === peerId) setActivePeer(null);
    if (previewPeer?.id === peerId) setPreviewPeer(null);
    await loadAll();
  };

  const uploadAttachmentFile = async (file: File) => {
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) {
      toast.error('Pilih file gambar atau video.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Ukuran media maksimal 15 MB.');
      return;
    }
    setUploadingAttachment(true);
    try {
      const rawExt =
        file.name.split('.').pop() ||
        (isImage ? 'png' : 'mp4');
      const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
      const path = `${currentUserId}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;
      const { error } = await supabase.storage
        .from('chat-media')
        .upload(path, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type || undefined,
        });
      if (error) throw error;
      const { data } = supabase.storage
        .from('chat-media')
        .getPublicUrl(path);
      setAttachment({
        url: data.publicUrl,
        type: isImage ? 'image' : 'video',
        name: file.name || (isImage ? 'tempelan.png' : 'video.mp4'),
      });
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengunggah media.'
      );
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handlePickAttachment = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await uploadAttachmentFile(file);
  };

  const handlePasteAttachment = (
    e: React.ClipboardEvent<HTMLTextAreaElement>
  ) => {
    const items = e.clipboardData?.items;
    if (!items || !items.length) return;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          void uploadAttachmentFile(file);
          return;
        }
      }
    }
  };

  const handleSend = async () => {
    const body = draft.trim();
    if ((!body && !attachment) || !activePeer) return;
    setSending(true);
    const { error } = await supabase.from('messages').insert({
      sender_id: currentUserId,
      recipient_id: activePeer,
      body: body.slice(0, 2000),
      attachment_url: attachment?.url ?? null,
      attachment_type: attachment?.type ?? null,
      reply_to_id: replyTo?.id ?? null,
    });
    setSending(false);
    if (error) {
      toast.error(error.message || 'Pesan gagal dikirim.');
      return;
    }
    setDraft('');
    setAttachment(null);
    setReplyTo(null);
    await loadThread();
    await loadAll();
  };

  if (!currentUserId) {
    return (
      <div className="card-pro p-6 text-sm text-slate-500">
        Sesi belum siap. Muat ulang halaman sebentar lagi.
      </div>
    );
  }

  const selectPeer = (peer: PeerProfile) => {
    setReplyTo(null);
    if (activePeer) {
      // Sedang di tampilan chat 3 kolom: klik langsung pindah percakapan.
      setProfiles((prev) => ({ ...prev, [peer.id]: peer }));
      setActivePeer(peer.id);
      setSearchQuery('');
      setSearchResults([]);
      return;
    }
    // Tampilan awal: tampilkan dashboard di panel kanan dulu.
    setPreviewPeer(peer);
  };

  const listContent = (
    <>
      <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
        <MessageSquare className="w-3.5 h-3.5 text-rose-600" />
        Percakapan
      </div>

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari username / nama…"
          className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500 focus:bg-white"
        />
      </div>

      {searchQuery.trim().replace(/^@+/, '').trim().length >= 2 && (
        <div className="space-y-1">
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
              onClick={() => selectPeer(result)}
              className="w-full text-left px-2 py-1.5 rounded-lg flex items-center gap-2 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer"
            >
              <UserAvatar
                name={result.full_name || result.username || 'User'}
                avatarUrl={result.avatar_url || undefined}
                sizeClass="w-8 h-8"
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

      {loading ? (
        <p className="px-2 text-xs text-slate-500">Memuat pesan…</p>
      ) : conversations.length === 0 ? (
        <p className="px-2 text-xs text-slate-500">
          Belum ada pesan. Cari username di atas untuk mulai chat.
        </p>
      ) : (
        conversations.map((conversation) => {
          const peer = profiles[conversation.peerId];
          const isActive = activePeer === conversation.peerId;
          return (
            <button
              key={conversation.peerId}
              type="button"
              onClick={() =>
                selectPeer(
                  peer ?? {
                    id: conversation.peerId,
                    full_name: null,
                    username: null,
                    avatar_url: null,
                  }
                )
              }
              className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center gap-2.5 transition-all duration-200 hover:-translate-y-0.5 cursor-pointer border ${
                isActive
                  ? 'bg-rose-50 border-rose-200'
                  : 'hover:bg-rose-50 border-transparent hover:border-rose-200'
              }`}
            >
              <UserAvatar
                name={peer?.full_name || 'User'}
                avatarUrl={peer?.avatar_url || undefined}
                sizeClass="w-9 h-9"
                textSizeClass="text-xs"
                ringClass=""
                roundedClass="rounded-lg"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {peer?.full_name || peer?.username || 'Pengguna'}
                </div>
                <div className="text-[11px] text-slate-500 truncate">
                  {conversation.last.body ||
                    (conversation.last.attachment_type === 'video'
                      ? '🎬 Video'
                      : conversation.last.attachment_url
                        ? '📷 Foto'
                        : '')}
                </div>
              </div>
              {conversation.unread > 0 && (
                <span className="shrink-0 min-w-5 h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {conversation.unread}
                </span>
              )}
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDeleteConversation(conversation.peerId);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.stopPropagation();
                    void handleDeleteConversation(conversation.peerId);
                  }
                }}
                title="Hapus riwayat chat"
                className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </span>
            </button>
          );
        })
      )}
    </>
  );

  // Tanpa peer: hanya daftar percakapan
  if (!activePeer) {
    return (
      <div className="grid sm:grid-cols-[minmax(0,330px)_minmax(0,1fr)] gap-4 items-start">
        <div className="card-pro p-4 space-y-3 animate-fade-up">{listContent}</div>

        <div className="card-pro p-4 min-h-[420px] animate-fade-up delay-1">
          {!previewPeer ? (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-slate-400 py-16">
              <Search className="w-8 h-8" />
              <p className="text-xs font-semibold">
                Cari atau pilih nama di kiri untuk melihat dashboard-nya di sini.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <UserAvatar
                    name={previewPeer.full_name || previewPeer.username || 'User'}
                    avatarUrl={previewPeer.avatar_url || undefined}
                    sizeClass="w-9 h-9"
                    textSizeClass="text-xs"
                    ringClass=""
                    roundedClass="rounded-xl"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-slate-900 truncate">
                      {previewPeer.full_name || previewPeer.username || 'Pengguna'}
                    </div>
                    {previewPeer.username && (
                      <div className="text-[11px] text-slate-500 truncate">
                        @{previewPeer.username}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePeer(previewPeer.id)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Buka Chat
                </button>
              </div>

              <div className="pt-2 border-t border-slate-100 max-h-[70vh] overflow-y-auto">
                {previewLoading ? (
                  <div className="p-6 text-sm text-slate-500">
                    Memuat dashboard…
                  </div>
                ) : previewSnapshot ? (
                  <ProfileDashboardSection
                    snapshot={previewSnapshot}
                    isOwnProfile={false}
                    layout="embedded"
                  />
                ) : (
                  <div className="p-6 text-sm text-slate-500">
                    Dashboard profil ini tidak publik atau belum dibagikan.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activePeerProfile = profiles[activePeer] ?? null;

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px] gap-4 xl:h-[78vh]">
      {/* KIRI: dashboard profil */}
      <div className="card-pro p-3 min-w-0 xl:h-full flex flex-col animate-tab-in">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setActivePeer(null)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Daftar chat
          </button>
          {activePeerProfile?.username && (
            <Link
              to={`/u/${activePeerProfile.username}`}
              className="text-[11px] font-semibold text-rose-600 hover:underline truncate"
            >
              @{activePeerProfile.username}
            </Link>
          )}
        </div>

        <div className="pt-2 overflow-y-auto max-h-[calc(78vh-3rem)]">
          {peerSnapshotLoading ? (
            <div className="p-6 text-sm text-slate-500">Memuat dashboard…</div>
          ) : peerSnapshot ? (
            <ProfileDashboardSection
              snapshot={peerSnapshot}
              isOwnProfile={false}
              layout="embedded"
            />
          ) : (
            <div className="p-6 text-sm text-slate-500">
              Dashboard profil ini tidak publik atau belum dibagikan.
            </div>
          )}
        </div>
      </div>

      {/* TENGAH: chat */}
      <div className="card-pro p-4 flex flex-col min-h-[520px] xl:min-h-0 xl:h-full min-w-0 animate-tab-in">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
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
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900 truncate">
              {activePeerProfile?.full_name ||
                activePeerProfile?.username ||
                'Pengguna'}
            </div>
            {activePeerProfile?.username && (
              <div className="text-[11px] text-slate-500 truncate">
                @{activePeerProfile.username}
              </div>
            )}
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto py-3 space-y-2">
          {thread.map((message) => {
            const mine = message.sender_id === currentUserId;
            const quoted = message.reply_to_id
              ? (thread.find((item) => item.id === message.reply_to_id) ??
                rows.find((item) => item.id === message.reply_to_id) ??
                null)
              : null;
            const quotedMine = quoted
              ? quoted.sender_id === currentUserId
              : false;
            return (
              <div
                key={message.id}
                className={`flex items-end gap-1 group animate-fade-in ${mine ? 'justify-end' : 'justify-start'}`}
              >
                {!mine && (
                  <button
                    type="button"
                    onClick={() => setReplyTo(message)}
                    title="Balas pesan ini"
                    className="p-1 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                  >
                    <Reply className="w-3.5 h-3.5" />
                  </button>
                )}
                <div
                  className={`max-w-[80%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                    mine
                      ? 'bg-rose-600 text-white rounded-br-sm'
                      : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                  }`}
                >
                  {quoted && (
                    <div
                      className={`mb-1 px-2 py-1 rounded-lg border-l-2 ${
                        mine
                          ? 'bg-white/15 border-white/60 text-white/85'
                          : 'bg-white/80 border-rose-400 text-slate-600'
                      }`}
                    >
                      <div className="text-[10px] font-extrabold truncate">
                        {quotedMine
                          ? 'Kamu'
                          : activePeerProfile?.full_name ||
                            activePeerProfile?.username ||
                            'Lawan bicara'}
                      </div>
                      <div className="text-[10px] truncate opacity-90">
                        {quoted.body ||
                          (quoted.attachment_url ? '📷 Media' : 'Pesan')}
                      </div>
                    </div>
                  )}
                  {message.attachment_url &&
                    (message.attachment_type === 'video' ? (
                      <video
                        src={message.attachment_url}
                        controls
                        className="w-full max-w-[260px] rounded-xl mb-1 bg-black/20"
                      />
                    ) : (
                      <a
                        href={message.attachment_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block"
                      >
                        <img
                          src={message.attachment_url}
                          alt="Lampiran chat"
                          loading="lazy"
                          className="w-full max-w-[260px] rounded-xl mb-1 object-cover"
                        />
                      </a>
                    ))}
                  {message.body && (
                    <span className="whitespace-pre-wrap break-words">
                      {message.body}
                    </span>
                  )}
                </div>
                {mine && (
                  <button
                    type="button"
                    onClick={() => setReplyTo(message)}
                    title="Balas pesan ini"
                    className="p-1 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                  >
                    <Reply className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        {blockedPair ? (
          <div className="pt-3 border-t border-slate-100 text-xs font-semibold text-red-600">
            Chat dinonaktifkan: salah satu pihak memblokir.
          </div>
        ) : (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            {replyTo && (
              <div className="flex items-center gap-2 p-2 rounded-xl bg-rose-50 border border-rose-200">
                <Reply className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-extrabold text-rose-700 truncate">
                    Membalas{' '}
                    {replyTo.sender_id === currentUserId
                      ? 'diri sendiri'
                      : activePeerProfile?.full_name ||
                        activePeerProfile?.username ||
                        'pesan'}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">
                    {replyTo.body ||
                      (replyTo.attachment_url ? '📷 Media' : 'Pesan')}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  title="Batalkan balasan"
                  className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {attachment && (
              <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200">
                {attachment.type === 'image' ? (
                  <img
                    src={attachment.url}
                    alt="Lampiran"
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <video
                    src={attachment.url}
                    className="w-10 h-10 rounded-lg object-cover shrink-0"
                  />
                )}
                <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-600">
                  {attachment.name}
                </span>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  title="Batalkan lampiran"
                  className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={attachmentInputRef}
                type="file"
                accept="image/*,video/*"
                onChange={(e) => void handlePickAttachment(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => attachmentInputRef.current?.click()}
                disabled={uploadingAttachment || sending}
                title="Kirim foto / video"
                className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 disabled:opacity-60 cursor-pointer shrink-0"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onPaste={handlePasteAttachment}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder={
                  uploadingAttachment ? 'Mengunggah media…' : 'Tulis pesan…'
                }
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:border-rose-500 focus:bg-white resize-none"
              />
              <button
                type="button"
                disabled={
                  sending ||
                  uploadingAttachment ||
                  (!draft.trim() && !attachment)
                }
                onClick={() => void handleSend()}
                className="px-3.5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Kirim
              </button>
            </div>
          </div>
        )}
      </div>

      {/* KANAN: riwayat percakapan */}
      <div className="card-pro p-3 space-y-2 max-h-[calc(78vh-0.5rem)] xl:h-full overflow-y-auto min-w-0 animate-tab-in">
        {listContent}
      </div>
    </div>
  );
};
