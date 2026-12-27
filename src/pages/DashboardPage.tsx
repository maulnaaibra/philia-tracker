import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Award,
  BarChart3,
  BookOpen,
  Clapperboard,
  Clock,
  Cloud,
  Compass,
  ExternalLink,
  Flame,
  GraduationCap,
  History,
  Keyboard,
  Home,
  Images,
  LayoutDashboard,
  Library,
  Link2,
  LogOut,
  Menu,
  Mic,
  MonitorSmartphone,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  Sparkles,
  Target,
  Trophy,
  MessageSquare,
  User,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  loadAppearanceSettings,
  subscribeAppearanceChanges,
  toggleDarkThemeMode,
} from '../lib/appearance';
import { supabase, SUPABASE_ANON_KEY, SUPABASE_URL } from '../lib/supabase';
import { sanitizeLogTags } from '../lib/tags';
import {
  ensureTrackerDevice,
  fetchCloudPendingSessions,
  markCloudSessionImported,
  pushCloudConfigToAgent,
  savePairedConfig,
  type CloudTrackerSession,
} from '../lib/trackerCloud';
import { getCatalogMediaDestinations } from '../lib/mediaLinks';
import {
  buildPublicProfileSnapshot,
  buildPublicShowcaseFromRpc,
  fetchCommunityActivityFeed,
  fetchCommunityLeaderboard,
  fetchAnkiLeaderboard,
  fetchReadingLeaderboard,
  loadExtendedProfileMeta,
  saveExtendedProfileMeta,
  type AnkiLeaderboardEntry,
  type ExtendedUserProfile,
  type PublicProfileSnapshot,
  type ReadingLeaderboardEntry,
  type RpcPublicProfileShowcase,
} from '../lib/profileMeta';
const ProfileDashboardSection = lazy(() =>
  import('../components/ProfileDashboardSection').then((m) => ({
    default: m.ProfileDashboardSection,
  }))
);
import { AstraLiveLeaderboard } from '../components/AstraLiveLeaderboard';
const WebGuideModal = lazy(() =>
  import('../components/WebGuideModal').then((m) => ({
    default: m.WebGuideModal,
  }))
);
const AstraConnectModal = lazy(() =>
  import('../components/AstraConnectModal').then((m) => ({
    default: m.AstraConnectModal,
  }))
);
import {
  loadAstraSyncStore,
  type AstraSyncStore,
} from '../lib/astraLeaderboard';
import type { CommunityFeedItem, CommunityLearner } from '../lib/publicShowcase';
import {
  loadUserGoals,
  saveUserGoals,
  subscribeUserGoalsChanges,
} from '../lib/demoData';
import { UserAvatar } from '../components/UserAvatar';
import {
  ackCompanionSessions,
  claimCompanionSessions,
  fetchCompanionStatus,
  flushCompanionSession,
  loadCompanionSettings,
  releaseCompanionClaim,
  saveCompanionSettings,
  type CompanionSettings,
  type CompanionStatus,
  type PendingTrackedSession,
} from '../lib/companionClient';
import {
  ackExtensionEpisodes,
  ackExtensionLogs,
  bridgeFetch,
  claimExtensionEpisodes,
  claimExtensionLogs,
  flushExtensionLiveSession,
  getExtensionLiveState,
  type ExtensionLiveState,
  type ExtensionPendingLog,
} from '../lib/localBridge';
import { markWatchedEpisode } from '../lib/mediaCinematicDetails';
import {
  buildPhiliaReaderAutoNotes,
  composeLogNotesWithMeta,
  extractCharsFromNotes,
  parseLogSourceAndMeta,
} from '../lib/mediaLogos';
import {
  ackReaderTrackerOutboxItem,
  backfillUnsyncedReaderSessionsToOutbox,
  loadReaderTrackerOutbox,
  PHILIA_READER_TRACKER_SYNC_EVENT,
} from '../lib/readerStatsStore';
import {
  fetchAnkiTodayStats,
  loadAnkiSettings,
} from '../lib/ankiConnect';
import { MediaCover } from '../components/MediaCover';
import { WallpaperNavbarButton } from '../components/WallpaperCustomizerPopover';
import { useAuth } from '../context/AuthContext';
import {
  getCategoryMeta,
  type CustomGoal,
  type ImmersionCategory,
  type ImmersionLog,
} from '../types';
import {
  calculateLongestStreak,
  calculateStreak,
  getImmersionStage,
  getLocalDateString,
  getMilestoneProgress,
  getMonthlyComparison,
  getReadingListeningBalance,
  getRecentMediaCards,
  getLanguageLevels,
  type JlptLevelSetting,
} from '../utils/stats';
import { LiveStopwatch } from '../components/LiveStopwatch';
import { LiveSessionCard } from '../components/LiveSessionCard';
const PhiliaWrappedSection = lazy(() =>
  import('../components/PhiliaWrappedSection').then((m) => ({
    default: m.PhiliaWrappedSection,
  }))
);
import { AniListSyncCard } from '../components/AniListSyncCard';
const LogModal = lazy(() =>
  import('../components/LogModal').then((m) => ({ default: m.LogModal }))
);
import { ActivityHeatmap } from '../components/ActivityHeatmap';
const ChartsSection = lazy(() =>
  import('../components/ChartsSection').then((m) => ({
    default: m.ChartsSection,
  }))
);
const GoalsSection = lazy(() =>
  import('../components/GoalsSection').then((m) => ({
    default: m.GoalsSection,
  }))
);
const AchievementsSection = lazy(() =>
  import('../components/AchievementsSection').then((m) => ({
    default: m.AchievementsSection,
  }))
);
const ActivityLogList = lazy(() =>
  import('../components/ActivityLogList').then((m) => ({
    default: m.ActivityLogList,
  }))
);
const DevicesSection = lazy(() =>
  import('../components/DevicesSection').then((m) => ({
    default: m.DevicesSection,
  }))
);
const LibrarySection = lazy(() =>
  import('../components/LibrarySection').then((m) => ({
    default: m.LibrarySection,
  }))
);
const MessagesPanel = lazy(() =>
  import('../components/MessagesPanel').then((m) => ({
    default: m.MessagesPanel,
  }))
);
const TexthookerSection = lazy(() =>
  import('../components/TexthookerSection').then((m) => ({
    default: m.TexthookerSection,
  }))
);
const WatchLearnSection = lazy(() =>
  import('../components/WatchLearnSection').then((m) => ({
    default: m.WatchLearnSection,
  }))
);
import { FeedEngagement } from '../components/FeedEngagement';
const FeedSection = lazy(() =>
  import('../components/FeedSection').then((m) => ({ default: m.FeedSection }))
);
import { ProfilePreviewProvider } from '../components/ProfilePreviewProvider';
import { fetchAvatarFrames } from '../lib/avatarFramesData';
const ExerciseSection = lazy(() =>
  import('../components/ExerciseSection').then((m) => ({
    default: m.ExerciseSection,
  }))
);
const KaiwaSection = lazy(() =>
  import('../components/kaiwa/KaiwaSection').then((m) => ({
    default: m.KaiwaSection,
  }))
);
const MediaCatalogBrowser = lazy(() =>
  import('../components/MediaCatalogBrowser').then((m) => ({
    default: m.MediaCatalogBrowser,
  }))
);
import { pullCloudLibraryState, scheduleCloudLibraryPush, startLibraryCloudAutoSync } from '../lib/libraryCloudSync';
import { syncNovelsWithCloud } from '../lib/novelCloudSync';
import { PhiliaLogo } from '../components/PhiliaLogo';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { CATALOG_TOTAL } from '../lib/mediaCovers';
import { levelFromXp, logXp, isDeveloper } from '../utils/xp';
import { fetchXpClaims } from '../lib/xpClaims';
const ExpClaimModal = lazy(() =>
  import('../components/ExpClaimModal').then((m) => ({
    default: m.ExpClaimModal,
  }))
);
import { useI18n } from '../lib/i18n';
import {
  LeftSidebarNavigation,
  ShortcutsHubModal,
} from '../components/ShortcutsHubModal';

type DashboardTab =
  | 'overview'
  | 'wrapped'
  | 'leaderboard'
  | 'community'
  | 'feed'
  | 'exercise'
  | 'kaiwa'
  | 'profile'
  | 'library'
  | 'catalog'
  | 'stats'
  | 'goals'
  | 'achievements'
  | 'activity'
  | 'messages'
  | 'devices'
  | 'texthooker'
  | 'watch';

const VALID_DASHBOARD_TABS: DashboardTab[] = [
  'overview',
  'wrapped',
  'leaderboard',
  'community',
  'feed',
  'exercise',
  'kaiwa',
  'profile',
  'library',
  'catalog',
  'stats',
  'goals',
  'achievements',
  'activity',
  'messages',
  'devices',
  'texthooker',
  'watch',
];
const ACTIVE_TAB_STORAGE_KEY = 'Philia Tracker_active_tab_v1';

function formatCompactHours(min: number): string {
  if (min > 0 && min < 6) {
    return `${Math.round(min)}m`;
  }
  return `${(min / 60).toFixed(1)}j`;
}

const TabLoadingFallback: React.FC = () => (
  <div className="space-y-4 animate-fade-in">
    <div className="card-pro h-28 flex items-center justify-center gap-2.5 text-xs font-semibold text-slate-500">
      <div className="w-4 h-4 rounded-full border-2 border-sky-400/30 border-t-sky-400 animate-spin" />
      <span>Memuat halaman...</span>
    </div>
  </div>
);

function isValidDashboardTab(val: string | null): val is DashboardTab {
  return Boolean(val && VALID_DASHBOARD_TABS.includes(val as DashboardTab));
}

function isSameSnapshot<T>(prev: T, next: T): boolean {
  if (Object.is(prev, next)) return true;
  if (!prev || !next || typeof prev !== 'object' || typeof next !== 'object') {
    return false;
  }
  try {
    return JSON.stringify(prev) === JSON.stringify(next);
  } catch {
    return false;
  }
}

export const DashboardPage: React.FC = () => {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTabParam = searchParams.get('tab');

  const activeTab: DashboardTab = isValidDashboardTab(urlTabParam)
    ? urlTabParam
    : (() => {
        try {
          const fromStorage = localStorage.getItem(ACTIVE_TAB_STORAGE_KEY);
          if (isValidDashboardTab(fromStorage)) return fromStorage;
        } catch {
          // ignore storage errors
        }
        return 'overview';
      })();

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);

  useEffect(() => {
    if (!urlTabParam || !isValidDashboardTab(urlTabParam)) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', activeTab);
          return next;
        },
        { replace: true }
      );
    }
  }, [urlTabParam, activeTab, setSearchParams]);

  const setActiveTab = useCallback(
    (nextTab: DashboardTab) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', nextTab);
        next.delete('media');
        return next;
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [setSearchParams]
  );
  const [initialCatalogTitle, setInitialCatalogTitle] = useState<string | null>(
    null
  );
  const [inspectedMemberId, setInspectedMemberId] = useState<string | null>(
    null
  );

  const [communityMembers, setCommunityMembers] = useState<CommunityLearner[]>([]);
  const [memberFrames, setMemberFrames] = useState<Record<string, string | null>>(
    {}
  );

  useEffect(() => {
    const ids = communityMembers.map((member) => member.id);
    if (ids.length === 0) return;
    void fetchAvatarFrames(ids).then(setMemberFrames);
  }, [communityMembers]);
  const [readingLeaderboard, setReadingLeaderboard] = useState<
    ReadingLeaderboardEntry[]
  >([]);
  const [communityFeed, setCommunityFeed] = useState<CommunityFeedItem[]>([]);
  const [ankiLeaderboard, setAnkiLeaderboard] = useState<
    AnkiLeaderboardEntry[]
  >([]);
  const [ankiLive, setAnkiLive] = useState<{
    ok: boolean;
    available: boolean;
    active: boolean;
    reviewsToday: number;
    activeMinutes: number;
    lastAnswerAt: string | null;
  } | null>(null);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(true);
  const [leaderboardView, setLeaderboardView] = useState<
    'immersion' | 'astra' | 'combined' | 'reading' | 'anki'
  >('immersion');
  const [, setAstraStore] = useState<AstraSyncStore>(() =>
    loadAstraSyncStore()
  );
  const [astraModalOpen, setAstraModalOpen] = useState(false);
  const [inspectedRemoteSnapshot, setInspectedRemoteSnapshot] =
    useState<PublicProfileSnapshot | null>(null);
  const [extProfileOverride, setExtProfileOverride] =
    useState<ExtendedUserProfile | null>(null);

  useEffect(() => {
    setExtProfileOverride(null);
  }, [profile, user?.id]);

  const [logs, setLogs] = useState<ImmersionLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logsVersion, setLogsVersion] = useState(0);

  // Sumber app dari log milik sendiri (notes menyimpan "Aplikasi: YouTube" dsb),
  // dipakai supaya kartu Log Komunitas menampilkan logo sumber aslinya.
  const ownLogSourceById = useMemo(() => {
    const BROWSER_APPS = new Set([
      'brave',
      'chrome',
      'browser',
      'edge',
      'firefox',
      'safari',
      'opera',
      'vivaldi',
      'microsoft-edge',
    ]);
    const map = new Map<string, string>();
    for (const log of logs) {
      const parsed = parseLogSourceAndMeta(log);
      const app = (parsed?.appId || '').toLowerCase();
      // Browser cuma perantara — biarkan judul yang menentukan logonya.
      if (app && !BROWSER_APPS.has(app)) {
        map.set(log.id, app);
        continue;
      }
      const site = (parsed?.siteId || '').toLowerCase();
      if (site) map.set(log.id, site);
    }
    return map;
  }, [logs]);
  // Simpan notes asli (berisi URL YouTube / thumbnail bila ada) supaya MediaCover
  // bisa menampilkan thumbnail video asli di Log Komunitas.
  const ownLogNotesById = useMemo(() => {
    const map = new Map<string, string>();
    for (const log of logs) {
      if (log.notes && /https?:\/\/|youtu\.be|youtube\.com|\[thumb:/i.test(log.notes)) {
        map.set(log.id, log.notes);
      }
    }
    return map;
  }, [logs]);
  const [goals, setGoals] = useState<CustomGoal[]>(() =>
    loadUserGoals(user?.id ?? 'default')
  );

  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;
    setGoals(loadUserGoals(uid));
    return subscribeUserGoalsChanges(uid, setGoals);
  }, [user?.id, user?.user_metadata]);

  const refreshLeaderboard = useCallback(async () => {
    setLoadingLeaderboard(true);
    try {
      const [rows, feed, readers, ankiRows] = await Promise.all([
        fetchCommunityLeaderboard(50),
        fetchCommunityActivityFeed(12),
        fetchReadingLeaderboard(50),
        fetchAnkiLeaderboard(50),
      ]);
      setCommunityMembers(rows);
      setCommunityFeed(feed);
      setReadingLeaderboard(readers);
      setAnkiLeaderboard(ankiRows);
    } finally {
      setLoadingLeaderboard(false);
    }
  }, []);

  useEffect(() => {
    void refreshLeaderboard();
  }, [refreshLeaderboard]);

  useEffect(() => {
    if (!inspectedMemberId || inspectedMemberId === user?.id) {
      setInspectedRemoteSnapshot(null);
      return;
    }
    const existing = communityMembers.find((m) => m.id === inspectedMemberId);
    if (existing?.snapshot) {
      setInspectedRemoteSnapshot(existing.snapshot);
      return;
    }
    let active = true;
    void supabase
      .rpc('get_public_profile_showcase', { p_handle: inspectedMemberId })
      .then(({ data }) => {
        if (!active) return;
        const row = Array.isArray(data)
          ? (data[0] as RpcPublicProfileShowcase | undefined)
          : (data as RpcPublicProfileShowcase | null);
        if (row && row.id) {
          const snapshot = buildPublicShowcaseFromRpc(row);
          setInspectedRemoteSnapshot(snapshot);
          void fetchAvatarFrames([row.id]).then((frames) => {
            const frame = frames[row.id];
            if (!active || !frame) return;
            setInspectedRemoteSnapshot((prev) =>
              prev && prev.profile.id === row.id
                ? { ...prev, profile: { ...prev.profile, avatar_frame: frame } }
                : prev
            );
          });
        }
      });
    return () => {
      active = false;
    };
  }, [inspectedMemberId, user?.id, communityMembers]);

  const [companionSettings, setCompanionSettings] = useState<CompanionSettings>(
    loadCompanionSettings
  );
  const [companionStatus, setCompanionStatus] = useState<CompanionStatus | null>(
    null
  );
  const [companionChecking, setCompanionChecking] = useState(false);
  const [extensionState, setExtensionState] =
    useState<ExtensionLiveState | null>(null);
  const importedPendingIdsRef = useRef<Set<string>>(new Set());
  const importedExtIdsRef = useRef<Set<string>>(new Set());
  const importedEpisodeMarkIdsRef = useRef<Set<string>>(new Set());
  const isSyncingExtensionRef = useRef(false);
  const isSyncingEpisodesRef = useRef(false);
  const logsLoadedRef = useRef(false);
  const isPollingCompanionRef = useRef(false);
  const ankiSyncInFlightRef = useRef(false);

  const [resumeRequest, setResumeRequest] = useState<{
    title: string;
    category: ImmersionCategory;
    nonce: number;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [feedSession, setFeedSession] = useState<{
    logId: string;
    title: string;
    category: string;
    minutes: number;
  } | null>(null);
  const logForFeedRef = useRef(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [xpClaims, setXpClaims] = useState<Record<string, number>>({});
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(
    () => loadAppearanceSettings().darkMode
  );
  const [modalKey, setModalKey] = useState(0);

  useEffect(() => {
    return subscribeAppearanceChanges((next) => {
      setIsDarkTheme(next.darkMode);
    });
  }, []);

  // Notifikasi & badge pesan masuk
  useEffect(() => {
    const uid = user?.id;
    if (!uid) {
      setUnreadMessages(0);
      return;
    }
    let active = true;
    const recount = async () => {
      const { count } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', uid)
        .is('read_at', null);
      if (active) setUnreadMessages(count ?? 0);
    };
    void recount();

    const channel = supabase
      .channel(`dashboard-unread-${uid}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        (payload) => {
          const row = payload.new as
            | {
                recipient_id?: string;
                sender_id?: string;
                body?: string;
                attachment_url?: string | null;
                attachment_type?: string | null;
              }
            | null;
          if (
            payload.eventType === 'INSERT' &&
            row?.recipient_id === uid &&
            row.sender_id
          ) {
            const preview =
              String(row.body ?? '').slice(0, 80) ||
              (row.attachment_type === 'video' ? '🎬 Video' : '📷 Foto');
            const senderId = row.sender_id;
            void supabase
              .rpc('get_chat_profiles', { p_ids: [senderId] })
              .then(({ data }) => {
                const found = Array.isArray(data) ? data[0] : null;
                const senderName = found
                  ? found.full_name || found.username
                  : '';
                toast(
                  senderName
                    ? `Pesan baru dari ${senderName}: ${preview}`
                    : `Pesan baru masuk: ${preview}`,
                  { icon: '💬' }
                );
              });
          }
          void recount();
        }
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [user?.id]);

  const handleToggleDarkGlassTheme = () => {
    const next = toggleDarkThemeMode();
    setIsDarkTheme(next.darkMode);
    toast.success(
      next.darkMode
        ? 'Tema Gelap • Blur Transparan diaktifkan!'
        : 'Tema Terang • Blur Transparan diaktifkan!'
    );
  };
  const [editingLog, setEditingLog] = useState<ImmersionLog | null>(null);
  const [prefillDuration, setPrefillDuration] = useState<number | undefined>(
    undefined
  );
  const [prefillTitle, setPrefillTitle] = useState<string | undefined>(
    undefined
  );
  const [prefillCategory, setPrefillCategory] = useState<
    ImmersionCategory | undefined
  >(undefined);
  const [prefillCharacters, setPrefillCharacters] = useState<
    number | undefined
  >(undefined);

  useEffect(() => {
    if (!user) return;
    let active = true;

    const load = async () => {
      const { data, error } = await supabase
        .from('immersion_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('logged_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (!active) return;
      if (error) {
        toast.error('Gagal memuat riwayat belajar');
        logsLoadedRef.current = true;
      } else {
        const loaded = ((data as ImmersionLog[]) ?? []).map((row) => {
          if (row.characters_read && row.characters_read > 0) return row;
          const fromNotes = extractCharsFromNotes(row.notes);
          return fromNotes > 0 ? { ...row, characters_read: fromNotes } : row;
        });
        logsRef.current = loaded;
        setLogs(loaded);
        logsLoadedRef.current = true;
        backfillUnsyncedReaderSessionsToOutbox(loaded);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent(PHILIA_READER_TRACKER_SYNC_EVENT));
        }
      }
      setGoals(loadUserGoals(user.id));
      setLoadingLogs(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [user, logsVersion]);

  const lastTabCloudSyncRef = useRef<number>(Date.now());

  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;
    void pullCloudLibraryState(uid).then(() => {
      void syncNovelsWithCloud(uid);
    });
    const stop = startLibraryCloudAutoSync(uid);

    const onVisibilityRefresh = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastTabCloudSyncRef.current < 15_000) return;
      lastTabCloudSyncRef.current = now;
      setLogsVersion((v) => v + 1);
      void pullCloudLibraryState(uid).then(() => {
        void syncNovelsWithCloud(uid);
      });
    };
    document.addEventListener('visibilitychange', onVisibilityRefresh);

    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisibilityRefresh);
    };
  }, [user?.id]);

  const logsRef = useRef<ImmersionLog[]>([]);
  useEffect(() => {
    logsRef.current = logs;
  }, [logs]);

  const readerOutboxSyncingRef = useRef(false);
  const syncPhiliaReaderOutbox = useCallback(async () => {
    if (!user || !logsLoadedRef.current || readerOutboxSyncingRef.current) {
      return;
    }
    const pending = loadReaderTrackerOutbox();
    if (pending.length === 0) return;

    readerOutboxSyncingRef.current = true;
    const normTitle = (s: string) =>
      s
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[\s\p{P}\p{S}]+/gu, '');

    let anySaved = false;
    try {
      for (const item of pending) {
        const addMins = Math.max(0, Math.round(item.addMinutes || 0));
        const addChars = Math.max(0, Math.round(item.addChars || 0));
        if (addMins <= 0 && addChars <= 0) {
          ackReaderTrackerOutboxItem(item.id, item.addMinutes, item.addChars);
          continue;
        }

        const targetNorm = normTitle(item.title);
        const existingReaderLog = logsRef.current.find(
          (l) =>
            l.logged_date === item.dateStr &&
            l.category === 'light_novel' &&
            normTitle(l.title) === targetNorm &&
            (/philia\s*reader|\[app:reader\]/i.test(l.notes ?? '') ||
              (l.notes ?? '').startsWith('Auto-tracked'))
        );

        if (existingReaderLog) {
          const nextDuration = Math.min(
            1440,
            Math.max(1, (existingReaderLog.duration_minutes || 0) + addMins)
          );
          const prevChars = Math.max(
            0,
            Number(existingReaderLog.characters_read) ||
              extractCharsFromNotes(existingReaderLog.notes) ||
              0
          );
          const nextChars = prevChars + addChars;
          const nextNotes = buildPhiliaReaderAutoNotes(nextChars);
          const updatePayload: {
            duration_minutes: number;
            notes: string;
            characters_read?: number;
          } = {
            duration_minutes: nextDuration,
            notes: nextNotes,
          };
          if (nextChars > 0) {
            updatePayload.characters_read = nextChars;
          }

          let { data, error } = await supabase
            .from('immersion_logs')
            .update(updatePayload)
            .eq('id', existingReaderLog.id)
            .select()
            .single();

          if (error && error.message.toLowerCase().includes('characters_read')) {
            const retry = await supabase
              .from('immersion_logs')
              .update({ duration_minutes: nextDuration, notes: nextNotes })
              .eq('id', existingReaderLog.id)
              .select()
              .single();
            data = retry.data;
            error = retry.error;
          }

          if (error) continue;
          ackReaderTrackerOutboxItem(item.id, addMins, addChars);
          if (data) {
            const rawRow = data as ImmersionLog;
            const updatedRow: ImmersionLog =
              rawRow.characters_read && rawRow.characters_read > 0
                ? rawRow
                : { ...rawRow, characters_read: nextChars || null };
            logsRef.current = logsRef.current.map((l) =>
              l.id === updatedRow.id ? updatedRow : l
            );
            setLogs((prev) =>
              prev.map((l) => (l.id === updatedRow.id ? updatedRow : l))
            );
            anySaved = true;
          }
        } else {
          const safeDuration = Math.min(1440, Math.max(1, addMins));
          const notes = buildPhiliaReaderAutoNotes(addChars);
          const baseInsert = {
            user_id: user.id,
            title: item.title,
            category: 'light_novel' as const,
            duration_minutes: safeDuration,
            cards_mined: 0,
            notes,
            logged_date: item.dateStr,
          };
          const fullInsert: typeof baseInsert & { characters_read?: number } =
            addChars > 0
              ? { ...baseInsert, characters_read: addChars }
              : baseInsert;

          let { data, error } = await supabase
            .from('immersion_logs')
            .insert([fullInsert])
            .select()
            .single();

          if (error && error.message.toLowerCase().includes('characters_read')) {
            const retry = await supabase
              .from('immersion_logs')
              .insert([baseInsert])
              .select()
              .single();
            data = retry.data;
            error = retry.error;
          }

          if (error) continue;
          ackReaderTrackerOutboxItem(item.id, addMins, addChars);
          if (data) {
            const rawRow = data as ImmersionLog;
            const insertedRow: ImmersionLog =
              rawRow.characters_read && rawRow.characters_read > 0
                ? rawRow
                : { ...rawRow, characters_read: addChars || null };
            logsRef.current = [insertedRow, ...logsRef.current];
            setLogs((prev) => [insertedRow, ...prev]);
            anySaved = true;
          }
        }
      }
    } finally {
      readerOutboxSyncingRef.current = false;
      if (anySaved && loadReaderTrackerOutbox().length > 0) {
        window.setTimeout(() => void syncPhiliaReaderOutbox(), 400);
      }
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const onReaderSync = () => {
      void syncPhiliaReaderOutbox();
    };
    window.addEventListener(PHILIA_READER_TRACKER_SYNC_EVENT, onReaderSync);
    void syncPhiliaReaderOutbox();
    return () =>
      window.removeEventListener(
        PHILIA_READER_TRACKER_SYNC_EVENT,
        onReaderSync
      );
  }, [user, syncPhiliaReaderOutbox]);

  const importPendingSessions = useCallback(
    async (
      sessions: PendingTrackedSession[],
      notify = false,
      claimId?: string | null
    ) => {
      if (!user || sessions.length === 0) {
        if (claimId) {
          void releaseCompanionClaim(companionSettings.url, claimId).catch(() => {});
        }
        return;
      }

      const JUNK_TITLE =
        /^(profiles?|anki\s*-?\s*profiles?|anki\s*settings|settings|preferences)$/i;

      const freshSessions = sessions.filter(
        (s) =>
          !importedPendingIdsRef.current.has(s.id) &&
          !JUNK_TITLE.test((s.title || '').trim()) &&
          (s.duration_minutes ?? 0) >= 1
      );
      if (freshSessions.length === 0) {
        if (claimId) {
          void releaseCompanionClaim(companionSettings.url, claimId).catch(() => {});
        }
        return;
      }

      freshSessions.forEach((s) => importedPendingIdsRef.current.add(s.id));

      const ackedIds: string[] = [];
      let anyInsertedOrUpdated = false;

      for (const s of freshSessions) {
        const isAnkiAutoTrack =
          s.category === 'study' && s.title.toLowerCase().includes('anki');
        const hasTodayAnkiConnectSync = logsRef.current.some(
          (l) =>
            l.logged_date === s.logged_date &&
            l.category === 'study' &&
            (l.notes ?? '').startsWith('AnkiConnect sync')
        );

        // If today's Anki is already synced accurately via AnkiConnect, ack & skip auto-tracked Anki chunks
        if (isAnkiAutoTrack && hasTodayAnkiConnectSync) {
          ackedIds.push(s.id);
          continue;
        }

        const safeDuration = Math.min(
          60,
          Math.max(1, Math.round(Number(s.duration_minutes || 0)))
        );

        const existingAutoLog = logsRef.current.find(
          (l) =>
            l.logged_date === s.logged_date &&
            l.category === s.category &&
            l.title === s.title &&
            (l.notes ?? '').startsWith('Auto-tracked')
        );

        if (existingAutoLog) {
          const nextDuration = existingAutoLog.duration_minutes + safeDuration;
          const addedChars = Math.max(
            0,
            Math.round(Number(s.characters_read ?? 0))
          );
          const updatePayload: {
            duration_minutes: number;
            characters_read?: number;
          } = { duration_minutes: nextDuration };
          if (addedChars > 0) {
            updatePayload.characters_read =
              (existingAutoLog.characters_read ?? 0) + addedChars;
          }

          let { data, error } = await supabase
            .from('immersion_logs')
            .update(updatePayload)
            .eq('id', existingAutoLog.id)
            .select()
            .single();

          if (error && error.message.toLowerCase().includes('characters_read')) {
            const retry = await supabase
              .from('immersion_logs')
              .update({ duration_minutes: nextDuration })
              .eq('id', existingAutoLog.id)
              .select()
              .single();
            data = retry.data;
            error = retry.error;
          }

          if (error) {
            importedPendingIdsRef.current.delete(s.id);
            continue;
          }
          ackedIds.push(s.id);
          if (data) {
            const updatedRow = data as ImmersionLog;
            logsRef.current = logsRef.current.map((l) =>
              l.id === updatedRow.id ? updatedRow : l
            );
            setLogs((prev) =>
              prev.map((l) => (l.id === updatedRow.id ? updatedRow : l))
            );
            anyInsertedOrUpdated = true;
          }
        } else {
          const addedChars = Math.max(
            0,
            Math.round(Number(s.characters_read ?? 0))
          );
          const baseInsert = {
            user_id: user.id,
            title: s.title,
            category: s.category,
            duration_minutes: safeDuration,
            cards_mined: s.cards_mined,
            notes: s.notes,
            logged_date: s.logged_date,
          };
          const fullInsert: typeof baseInsert & { characters_read?: number } =
            addedChars > 0
              ? { ...baseInsert, characters_read: addedChars }
              : baseInsert;

          let { data, error } = await supabase
            .from('immersion_logs')
            .insert([fullInsert])
            .select()
            .single();

          if (error && error.message.toLowerCase().includes('characters_read')) {
            const retry = await supabase
              .from('immersion_logs')
              .insert(baseInsert)
              .select()
              .single();
            data = retry.data;
            error = retry.error;
          }

          if (error) {
            importedPendingIdsRef.current.delete(s.id);
            continue;
          }
          ackedIds.push(s.id);
          if (data) {
            const insertedRow = data as ImmersionLog;
            logsRef.current = [insertedRow, ...logsRef.current];
            setLogs((prev) => [insertedRow, ...prev]);
            anyInsertedOrUpdated = true;
          }
        }
      }

      if (ackedIds.length > 0) {
        try {
          await ackCompanionSessions(
            companionSettings.url,
            ackedIds,
            claimId
          );
        } catch {
          // ignore ack failure
        }
      } else if (claimId) {
        try {
          await releaseCompanionClaim(companionSettings.url, claimId);
        } catch {
          // ignore release failure
        }
      }

      if (!anyInsertedOrUpdated) return;

      if (notify) {
        if (freshSessions.length === 1) {
          toast.success(
            `Auto-logged dari PC: ${freshSessions[0].title} (+${freshSessions[0].duration_minutes}m)`
          );
        } else {
          toast.success(
            `${freshSessions.length} sesi dari PC berhasil disinkronkan!`
          );
        }
      }
    },
    [user, companionSettings.url]
  );

  const companionOnlineRef = useRef(false);
  const activeTabRef = useRef<DashboardTab>(activeTab);
  activeTabRef.current = activeTab;

  // Live stats Anki langsung dari AnkiConnect via agent (poll 5 detik).
  useEffect(() => {
    if (activeTab !== 'leaderboard' || leaderboardView !== 'anki') return;
    if (!companionStatus?.ok) return;
    const base = companionSettings.url.trim().replace(/\/+$/, '');
    if (!base) return;
    let alive = true;
    const load = async () => {
      try {
        let json: {
          ok: boolean;
          available: boolean;
          active: boolean;
          reviewsToday: number;
          activeMinutes: number;
          lastAnswerAt: string | null;
        } | null = null;

        try {
          const res = await fetch(`${base}/anki-live`, { cache: 'no-store' });
          if (res.ok) {
            json = (await res.json()) as typeof json;
          }
        } catch {
          // fallback via extension bridge for Chrome local network restrictions
        }

        if (!json) {
          const bridged = await bridgeFetch(`${base}/anki-live`, undefined, 4000);
          if (bridged?.ok && bridged.text) {
            json = JSON.parse(bridged.text) as typeof json;
          }
        }

        if (alive && json) {
          setAnkiLive((prev) => (isSameSnapshot(prev, json) ? prev : json));
        }
      } catch {
        // agent offline
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === 'hidden' ||
        document.documentElement.dataset.readerOpen === 'true'
      ) {
        return;
      }
      void load();
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [activeTab, leaderboardView, companionStatus?.ok, companionSettings.url]);

  const pollCompanion = useCallback(async () => {
    if (isPollingCompanionRef.current) return;
    isPollingCompanionRef.current = true;
    try {
      const status = await fetchCompanionStatus(companionSettings.url);
      companionOnlineRef.current = Boolean(status?.ok);
      setCompanionStatus((prev) =>
        isSameSnapshot(prev, status) ? prev : status
      );
      if (
        status?.ok &&
        companionSettings.autoSync &&
        logsLoadedRef.current &&
        status.pendingCount > 0
      ) {
        const claimed = await claimCompanionSessions(companionSettings.url);
        if (claimed && claimed.ok && claimed.sessions.length > 0) {
          await importPendingSessions(
            claimed.sessions,
            false,
            claimed.claimId
          );
        } else if (claimed === null && status.pending.length > 0) {
          // Legacy v2.0 fallback when /claim is unavailable
          await importPendingSessions(status.pending, false, null);
        }
        const updated = await fetchCompanionStatus(companionSettings.url);
        if (updated) {
          companionOnlineRef.current = Boolean(updated.ok);
          setCompanionStatus((prev) =>
            isSameSnapshot(prev, updated) ? prev : updated
          );
        }
      }
    } finally {
      isPollingCompanionRef.current = false;
    }
  }, [companionSettings.url, companionSettings.autoSync, importPendingSessions]);

  // === Sinkron sesi dari PC lewat Supabase (jalan di HP juga) ===
  const importedCloudIdsRef = useRef<Set<string>>(new Set());
  const cloudPairedRef = useRef(false);

  const importCloudSessions = useCallback(
    async (rows: CloudTrackerSession[]) => {
      if (!user || rows.length === 0) return;
      const fresh = rows.filter(
        (row) =>
          !importedCloudIdsRef.current.has(row.id) &&
          (row.duration_minutes ?? 0) >= 1 &&
          !/^(profiles?|anki\s*-?\s*profiles?|settings|preferences)$/i.test(
            (row.title || '').trim()
          )
      );
      if (fresh.length === 0) return;
      fresh.forEach((row) => importedCloudIdsRef.current.add(row.id));

      let changed = 0;
      for (const row of fresh) {
        const safeDuration = Math.min(
          60,
          Math.max(1, Math.round(Number(row.duration_minutes || 0)))
        );
        const existing = logsRef.current.find(
          (log) =>
            log.logged_date === row.logged_date &&
            log.category === row.category &&
            log.title === row.title &&
            (log.notes ?? '').startsWith('Auto-tracked')
        );

        if (existing) {
          const nextDuration = Math.min(
            1440,
            existing.duration_minutes + safeDuration
          );
          const { data, error } = await supabase
            .from('immersion_logs')
            .update({ duration_minutes: nextDuration })
            .eq('id', existing.id)
            .select()
            .single();
          if (error) {
            importedCloudIdsRef.current.delete(row.id);
            continue;
          }
          if (data) {
            const updatedRow = data as ImmersionLog;
            logsRef.current = logsRef.current.map((log) =>
              log.id === updatedRow.id ? updatedRow : log
            );
            setLogs((prev) =>
              prev.map((log) => (log.id === updatedRow.id ? updatedRow : log))
            );
          }
          await markCloudSessionImported(row.id, existing.id);
          changed += 1;
        } else {
          const { data, error } = await supabase
            .from('immersion_logs')
            .insert({
              user_id: user.id,
              title: row.title,
              category: row.category,
              duration_minutes: safeDuration,
              cards_mined: row.cards_mined ?? 0,
              notes: `Auto-tracked dari PC (${row.notes ?? 'tracker'})`,
              logged_date: row.logged_date,
            })
            .select()
            .single();
          if (error) {
            importedCloudIdsRef.current.delete(row.id);
            continue;
          }
          if (data) {
            const insertedRow = data as ImmersionLog;
            logsRef.current = [insertedRow, ...logsRef.current];
            setLogs((prev) => [insertedRow, ...prev]);
          }
          await markCloudSessionImported(row.id, (data as ImmersionLog)?.id ?? null);
          changed += 1;
        }
      }

      if (changed > 0) {
        toast.success(
          changed === 1
            ? 'Sesi dari PC tersimpan otomatis'
            : `${changed} sesi dari PC tersimpan otomatis`
        );
      }
    },
    [user]
  );

  // Pasangkan agent PC ke cloud sekali, lalu agent kirim sesi langsung ke Supabase.
  useEffect(() => {
    if (!user || !companionStatus?.ok) return;
    if (cloudPairedRef.current) return;
    cloudPairedRef.current = true;
    void (async () => {
      try {
        const deviceName = companionStatus.deviceName || 'PC';
        const device = await ensureTrackerDevice(deviceName);
        if (!device) {
          cloudPairedRef.current = false;
          return;
        }
        const config = {
          url: SUPABASE_URL,
          anonKey: SUPABASE_ANON_KEY,
          token: device.token,
        };
        const ok = await pushCloudConfigToAgent(companionSettings.url, config);
        if (ok) savePairedConfig(config);
        else cloudPairedRef.current = false;
      } catch {
        cloudPairedRef.current = false;
      }
    })();
  }, [
    user,
    companionStatus?.ok,
    companionStatus?.deviceName,
    companionSettings.url,
  ]);

  // Tarik sesi pending dari Supabase (tetap jalan walau agent di PC lain).
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const run = async () => {
      if (!logsLoadedRef.current) return;
      const rows = await fetchCloudPendingSessions();
      if (!alive || rows.length === 0) return;
      await importCloudSessions(rows);
    };
    void run();
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === 'hidden' ||
        document.documentElement.dataset.readerOpen === 'true'
      ) {
        return;
      }
      void run();
    }, 10000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [user, importCloudSessions]);


  useEffect(() => {
    if (!user) return;
    let active = true;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const getPollIntervalMs = () => {
      if (companionOnlineRef.current) return 2500;
      return activeTabRef.current === 'devices'
        ? 4000
        : activeTabRef.current === 'leaderboard'
          ? 5000
          : 8000;
    };

    const scheduleNext = () => {
      if (!active) return;
      timerId = setTimeout(async () => {
        if (!active) return;
        const hidden =
          typeof document !== 'undefined' &&
          document.visibilityState !== 'visible';
        if (!hidden) {
          await pollCompanion();
        }
        scheduleNext();
      }, getPollIntervalMs());
    };

    void pollCompanion().finally(() => {
      scheduleNext();
    });

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void pollCompanion();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      if (timerId !== null) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user, pollCompanion]);

  // === Sinkronisasi langsung Ekstensi Browser v2.0 (standalone video/manga/reading) ===
  const syncExtensionLogs = useCallback(async () => {
    if (!user || !logsLoadedRef.current || isSyncingExtensionRef.current) return;
    isSyncingExtensionRef.current = true;
    try {
      const claimed = await claimExtensionLogs();
      const fresh: ExtensionPendingLog[] = claimed.filter(
        (item) =>
          item &&
          item.id &&
          !importedExtIdsRef.current.has(item.id) &&
          (item.duration_minutes >= 1 || item.chars >= 50)
      );
      if (fresh.length === 0) return;

      fresh.forEach((item) => importedExtIdsRef.current.add(item.id));
      const ackedIds: string[] = [];
      let changedCount = 0;

      for (const item of fresh) {
        const safeDuration = Math.min(
          240,
          Math.max(1, Math.round(Number(item.duration_minutes || 1)))
        );
        const category = (item.category || 'reading') as ImmersionCategory;
        const addedChars = Math.max(0, Math.round(Number(item.chars || 0)));
        const wordsRead = Math.max(0, Math.round(Number(item.words || 0)));
        const pagesRead = Math.max(0, Math.round(Number(item.pages || 0)));

        const notes = composeLogNotesWithMeta('Auto-tracked ekstensi browser', {
          appId: item.appId || 'browser',
          siteId: item.siteId || undefined,
          wordsRead: wordsRead > 0 ? wordsRead : undefined,
          pagesRead: pagesRead > 0 ? pagesRead : undefined,
          thumbUrl: item.thumbnailUrl || undefined,
          sourceUrl: item.url || undefined,
        });

        const existingAutoLog = logsRef.current.find(
          (l) =>
            l.logged_date === item.logged_date &&
            l.category === category &&
            l.title === item.title &&
            (l.notes ?? '').startsWith('Auto-tracked')
        );

        if (existingAutoLog) {
          const nextDuration = Math.min(
            1440,
            existingAutoLog.duration_minutes + safeDuration
          );
          const updatePayload: {
            duration_minutes: number;
            characters_read?: number;
            notes?: string;
          } = { duration_minutes: nextDuration, notes };
          if (addedChars > 0) {
            updatePayload.characters_read =
              (existingAutoLog.characters_read ?? 0) + addedChars;
          }

          let { data, error } = await supabase
            .from('immersion_logs')
            .update(updatePayload)
            .eq('id', existingAutoLog.id)
            .select()
            .single();

          if (error && error.message.toLowerCase().includes('characters_read')) {
            const retry = await supabase
              .from('immersion_logs')
              .update({ duration_minutes: nextDuration, notes })
              .eq('id', existingAutoLog.id)
              .select()
              .single();
            data = retry.data;
            error = retry.error;
          }

          if (error) {
            importedExtIdsRef.current.delete(item.id);
            continue;
          }
          ackedIds.push(item.id);
          if (data) {
            const updatedRow = data as ImmersionLog;
            logsRef.current = logsRef.current.map((l) =>
              l.id === updatedRow.id ? updatedRow : l
            );
            setLogs((prev) =>
              prev.map((l) => (l.id === updatedRow.id ? updatedRow : l))
            );
            changedCount += 1;
          }
        } else {
          const baseInsert = {
            user_id: user.id,
            title: item.title,
            category,
            duration_minutes: safeDuration,
            cards_mined: 0,
            notes,
            logged_date: item.logged_date,
          };
          const fullInsert: typeof baseInsert & { characters_read?: number } =
            addedChars > 0
              ? { ...baseInsert, characters_read: addedChars }
              : baseInsert;

          let { data, error } = await supabase
            .from('immersion_logs')
            .insert([fullInsert])
            .select()
            .single();

          if (error && error.message.toLowerCase().includes('characters_read')) {
            const retry = await supabase
              .from('immersion_logs')
              .insert(baseInsert)
              .select()
              .single();
            data = retry.data;
            error = retry.error;
          }

          if (error) {
            importedExtIdsRef.current.delete(item.id);
            continue;
          }
          ackedIds.push(item.id);
          if (data) {
            const insertedRow = data as ImmersionLog;
            logsRef.current = [insertedRow, ...logsRef.current];
            setLogs((prev) => [insertedRow, ...prev]);
            changedCount += 1;
          }
        }
      }

      if (ackedIds.length > 0) {
        await ackExtensionLogs(ackedIds);
      }
      if (changedCount > 0) {
        toast.success(
          changedCount === 1
            ? 'Sesi dari ekstensi browser tersimpan otomatis!'
            : `${changedCount} sesi dari ekstensi browser tersimpan!`
        );
        void refreshLeaderboard();
      }
    } finally {
      isSyncingExtensionRef.current = false;
    }
  }, [user, refreshLeaderboard]);

  // === Auto-sinkron episode selesai dari Bettermelon (ekstensi browser) ===
  const syncExtensionEpisodes = useCallback(async () => {
    if (!user || isSyncingEpisodesRef.current) return;
    isSyncingEpisodesRef.current = true;
    try {
      const marks = await claimExtensionEpisodes();
      const fresh = marks.filter(
        (mark) =>
          mark &&
          mark.id &&
          mark.mediaId &&
          Number.isFinite(Number(mark.episode)) &&
          !importedEpisodeMarkIdsRef.current.has(mark.id)
      );
      if (fresh.length === 0) return;

      const ackIds: string[] = [];
      let addedCount = 0;
      let lastName = '';
      let lastEpisode = 0;
      for (const mark of fresh) {
        importedEpisodeMarkIdsRef.current.add(mark.id);
        const res = markWatchedEpisode(
          String(mark.mediaId),
          Number(mark.episode)
        );
        if (res.added) {
          addedCount += 1;
          lastName = mark.title || mark.mediaId;
          lastEpisode = Number(mark.episode);
        }
        ackIds.push(mark.id);
      }

      if (addedCount > 0) {
        scheduleCloudLibraryPush(user.id);
        toast.success(
          addedCount === 1
            ? `${lastName} Episode ${lastEpisode} ditandai selesai dari Bettermelon!`
            : `${addedCount} episode Bettermelon ditandai selesai!`
        );
      }
      if (ackIds.length > 0) {
        await ackExtensionEpisodes(ackIds);
      }
    } finally {
      isSyncingEpisodesRef.current = false;
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    const pollExtension = async () => {
      try {
        const state = await getExtensionLiveState();
        if (!alive) return;
        setExtensionState((prev) =>
          isSameSnapshot(prev, state) ? prev : state
        );
        if (
          state?.ok &&
          (state.pendingCount ?? 0) > 0 &&
          logsLoadedRef.current
        ) {
          await syncExtensionLogs();
          const refreshed = await getExtensionLiveState();
          if (alive) {
            setExtensionState((prev) =>
              isSameSnapshot(prev, refreshed) ? prev : refreshed
            );
          }
        }
        if (state?.ok && (state.pendingEpisodeCount ?? 0) > 0) {
          await syncExtensionEpisodes();
          const refreshed = await getExtensionLiveState();
          if (alive) {
            setExtensionState((prev) =>
              isSameSnapshot(prev, refreshed) ? prev : refreshed
            );
          }
        }
      } catch {
        // extension unavailable
      }
    };
    void pollExtension();
    const timer = window.setInterval(() => {
      if (
        document.visibilityState !== 'hidden' &&
        document.documentElement.dataset.readerOpen !== 'true'
      ) {
        void pollExtension();
      }
    }, 5000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pollExtension();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [user, syncExtensionLogs, syncExtensionEpisodes]);

  const handleFlushExtension = useCallback(async () => {
    const flushed = await flushExtensionLiveSession();
    await syncExtensionLogs();
    const refreshed = await getExtensionLiveState();
    setExtensionState(refreshed);
    if (flushed.ok) {
      toast.success('Sesi live browser berhasil disimpan!');
    }
  }, [syncExtensionLogs]);

  const handleFlushCompanion = useCallback(async () => {
    await flushCompanionSession(companionSettings.url);
    await pollCompanion();
  }, [companionSettings.url, pollCompanion]);

  const handleResumeSession = useCallback((log: ImmersionLog) => {
    setResumeRequest({
      title: log.title,
      category: log.category,
      nonce: Date.now(),
    });
    setActiveTab('overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Global keyboard shortcuts (Ctrl+K, /, ?, N, 1..8, Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const isTyping =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (e.target as HTMLElement | null)?.isContentEditable;
      if (isTyping) return;

      if (e.key === '/' || e.key === '?') {
        e.preventDefault();
        setShortcutsModalOpen(true);
      } else if (
        (e.key === 'n' || e.key === 'N') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setEditingLog(null);
        setPrefillDuration(undefined);
        setPrefillTitle(undefined);
        setPrefillCategory(undefined);
        setModalKey((k) => k + 1);
        setModalOpen(true);
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const tabMap: Record<string, DashboardTab> = {
          '1': 'overview',
          '0': 'leaderboard',
          '2': 'profile',
          '3': 'library',
          '4': 'catalog',
          '5': 'stats',
          '6': 'goals',
          '7': 'achievements',
          '8': 'activity',
          '9': 'devices',
        };
        if (tabMap[e.key]) {
          e.preventDefault();
          setActiveTab(tabMap[e.key]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTab]);

  useEffect(() => {
    if (!user) return;
    const goalParam = searchParams.get('goal');
    const logTitleParam = searchParams.get('logTitle');
    const logCatParam = searchParams.get('logCategory') as
      | ImmersionCategory
      | null;
    const logDurationParam = searchParams.get('logDuration');

    if (!goalParam && !logTitleParam) return;

    const timer = setTimeout(() => {
      if (goalParam) {
        const parsedGoal = Number(goalParam);
        if (Number.isFinite(parsedGoal) && parsedGoal >= 5 && parsedGoal <= 1440) {
          void supabase
            .from('profiles')
            .update({ daily_goal_minutes: parsedGoal })
            .eq('id', user.id)
            .then(() => refreshProfile());
        }
      }

      if (logTitleParam) {
        const parsedDuration = Number(logDurationParam);
        setEditingLog(null);
        setPrefillTitle(logTitleParam);
        setPrefillCategory(logCatParam ?? 'anime');
        setPrefillDuration(
          Number.isFinite(parsedDuration) && parsedDuration > 0
            ? parsedDuration
            : 30
        );
        setModalKey((k) => k + 1);
        setModalOpen(true);
      }

      setSearchParams({ tab: activeTab }, { replace: true });
    }, 0);

    return () => clearTimeout(timer);
  }, [user, searchParams, setSearchParams, refreshProfile, activeTab]);

  const handleManualRefreshCompanion = async () => {
    setCompanionChecking(true);
    try {
      await pollCompanion();
    } finally {
      setCompanionChecking(false);
    }
  };

  const updateCompanionSettings = (patch: Partial<CompanionSettings>) => {
    setCompanionSettings((prev) => {
      const next = { ...prev, ...patch };
      saveCompanionSettings(next);
      return next;
    });
  };

  const openNewLogModal = (opts?: {
    duration?: number;
    title?: string;
    category?: ImmersionCategory;
    characters?: number;
  }) => {
    setEditingLog(null);
    setPrefillDuration(opts?.duration);
    setPrefillTitle(opts?.title);
    setPrefillCategory(opts?.category);
    setPrefillCharacters(opts?.characters);
    setModalKey((k) => k + 1);
    setModalOpen(true);
  };

  /** Buka modal catat sesi, lalu hasilnya dipakai sebagai konteks jejak di tab Feed. */
  const openFeedLogModal = () => {
    logForFeedRef.current = true;
    openNewLogModal();
  };

  const openEditLogModal = (log: ImmersionLog) => {    setEditingLog(log);
    setPrefillDuration(undefined);
    setPrefillTitle(undefined);
    setPrefillCategory(undefined);
    setModalKey((k) => k + 1);
    setModalOpen(true);
  };

  const ownExtProfile = useMemo(() => {
    const base = loadExtendedProfileMeta(
      user?.id ?? 'default',
      profile,
      user?.email,
      user?.user_metadata
    );
    return extProfileOverride ?? base;
  }, [user, profile, extProfileOverride]);

  const stats = useMemo(() => {
    const totalMinutes = logs.reduce((sum, l) => sum + l.duration_minutes, 0);
    const totalHours = totalMinutes / 60;
    const totalCards = logs.reduce((sum, l) => sum + l.cards_mined, 0);
    const todayStr = getLocalDateString();
    const todayMinutes = logs
      .filter((l) => l.logged_date === todayStr)
      .reduce((sum, l) => sum + l.duration_minutes, 0);

    const streak = calculateStreak(logs);
    const longestStreak = calculateLongestStreak(logs);
    const milestone = getMilestoneProgress(totalHours);
    const dailyGoal = profile?.daily_goal_minutes ?? 90;
    const dailyProgress = Math.min(
      100,
      Math.round((todayMinutes / Math.max(1, dailyGoal)) * 100)
    );
    const stage = getImmersionStage(totalHours, ownExtProfile.jlpt_level);
    const monthly = getMonthlyComparison(logs);
    const balance = getReadingListeningBalance(logs);
    const recentMedia = getRecentMediaCards(logs, 6);

    return {
      totalHours,
      totalCards,
      todayMinutes,
      dailyGoal,
      dailyProgress,
      streak,
      longestStreak,
      milestone,
      stage,
      monthly,
      balance,
      recentMedia,
    };
  }, [logs, profile, ownExtProfile.jlpt_level]);

  const rankedLeaderboard = useMemo(() => {
    const totalMinutes = logs.reduce((sum, l) => sum + l.duration_minutes, 0);
    const ownSnapshot = buildPublicProfileSnapshot(ownExtProfile, logs);
    const selfEntry: CommunityLearner = {
      id: user?.id ?? 'self',
      name: ownExtProfile.full_name,
      username: ownExtProfile.username,
      avatarUrl: ownExtProfile.avatar_url,
      bannerUrl: ownExtProfile.banner_url,
      bannerTheme: ownExtProfile.banner_theme,
      bio: ownExtProfile.bio,
      jlptLevel: ownExtProfile.jlpt_level,
      jlptTarget: ownExtProfile.jlpt_target,
      targetLanguage: ownExtProfile.target_language,
      rankTitle: stats.stage.label,
      stageCode: stats.stage.code,
      streak: stats.streak,
      longestStreak: stats.longestStreak,
      totalHours: Number(stats.totalHours.toFixed(1)),
      totalMinutes,
      totalSessions: logs.length,
      totalCards: stats.totalCards,
      favoriteMedia:
        ownExtProfile.favorite_media ||
        stats.recentMedia[0]?.title ||
        'Belum ada media',
      discordHandle: ownExtProfile.discord_handle || null,
      astraDisplayName: ownExtProfile.astra_display_name || null,
      astraExam: ownExtProfile.astra_exam ?? null,
      isSelf: true,
      snapshot: ownSnapshot,
    };

    const others = communityMembers
      .filter((item) => item.id !== user?.id)
      .map((item) => ({ ...item, isSelf: false }));

    return [...others, selfEntry].sort(
      (a, b) =>
        b.totalHours - a.totalHours ||
        (b.totalMinutes ?? 0) - (a.totalMinutes ?? 0) ||
        (b.totalSessions ?? 0) - (a.totalSessions ?? 0)
    );
  }, [user, ownExtProfile, logs, stats, communityMembers]);

  const claimedXp = useMemo(
    () => Object.values(xpClaims).reduce((sum, value) => sum + value, 0),
    [xpClaims]
  );
  const levelInfo = useMemo(() => levelFromXp(claimedXp), [claimedXp]);
  const developerAccount = isDeveloper(user?.id, ownExtProfile?.username);
  const displayXpInfo = useMemo(
    () => ({
      ...levelInfo,
      title: developerAccount ? 'Developer' : levelInfo.title,
    }),
    [levelInfo, developerAccount]
  );
  const unclaimedLogs = useMemo(
    () => logs.filter((log) => !xpClaims[log.id] && logXp(log) > 0),
    [logs, xpClaims]
  );

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    void fetchXpClaims(user.id).then((map) => {
      if (active) setXpClaims(map);
    });
    return () => {
      active = false;
    };
  }, [user?.id, logsVersion]);

  const handleSaveLog = async (payload: {
    title: string;
    category: ImmersionCategory;
    duration_minutes: number;
    cards_mined: number;
    characters_read?: number | null;
    notes: string;
    logged_date: string;
    tags?: string[];
  }) => {
    if (!user) return;

    const normalizedPayload = {
      ...payload,
      tags: sanitizeLogTags(payload.tags),
    };

    const stripCharsPayload = (
      src: typeof normalizedPayload
    ): Omit<typeof normalizedPayload, 'characters_read'> => {
      const { characters_read: _omit, ...rest } = src;
      return rest;
    };

    if (editingLog) {
      let { data, error } = await supabase
        .from('immersion_logs')
        .update(normalizedPayload)
        .eq('id', editingLog.id)
        .select()
        .single();

      if (error && error.message.toLowerCase().includes('characters_read')) {
        const stripped = stripCharsPayload(normalizedPayload);
        const charsVal = Math.max(0, Math.round(Number(normalizedPayload.characters_read) || 0));
        const notesWithChars =
          charsVal > 0 && !/\[chars:\d+\]/i.test(stripped.notes)
            ? `${stripped.notes ? `${stripped.notes} ` : ''}[chars:${charsVal}]`
            : stripped.notes;
        const retry = await supabase
          .from('immersion_logs')
          .update({ ...stripped, notes: notesWithChars })
          .eq('id', editingLog.id)
          .select()
          .single();
        data = retry.data
          ? { ...(retry.data as ImmersionLog), characters_read: charsVal || null }
          : retry.data;
        error = retry.error;
      }

      if (error) {
        toast.error('Gagal memperbarui log');
        return;
      }
      setLogs((prev) =>
        prev.map((l) => (l.id === editingLog.id ? (data as ImmersionLog) : l))
      );
      toast.success('Sesi berhasil diperbarui');
    } else {
      let { data, error } = await supabase
        .from('immersion_logs')
        .insert([{ ...normalizedPayload, user_id: user.id }])
        .select()
        .single();

      if (error && error.message.toLowerCase().includes('characters_read')) {
        const stripped = stripCharsPayload(normalizedPayload);
        const charsVal = Math.max(0, Math.round(Number(normalizedPayload.characters_read) || 0));
        const notesWithChars =
          charsVal > 0 && !/\[chars:\d+\]/i.test(stripped.notes)
            ? `${stripped.notes ? `${stripped.notes} ` : ''}[chars:${charsVal}]`
            : stripped.notes;
        const retry = await supabase
          .from('immersion_logs')
          .insert([{ ...stripped, notes: notesWithChars, user_id: user.id }])
          .select()
          .single();
        data = retry.data
          ? { ...(retry.data as ImmersionLog), characters_read: charsVal || null }
          : retry.data;
        error = retry.error;
      }

      if (error) {
        toast.error('Gagal menyimpan log');
        return;
      }
      setLogs((prev) => [data as ImmersionLog, ...prev]);
      toast.success('Sesi immersion berhasil dicatat!');
      if (logForFeedRef.current) {
        logForFeedRef.current = false;
        const saved = data as ImmersionLog;
        setFeedSession({
          logId: saved.id,
          title: saved.title,
          category: saved.category,
          minutes: saved.duration_minutes,
        });
      }
    }

    setEditingLog(null);
    void refreshLeaderboard();
  };

  const handleSyncAnkiToday = useCallback(
    async ({
      deckLabel,
      durationMinutes,
      cardsMined,
      reviewsToday,
      notesAdded = 0,
      cardsIntroduced = 0,
      usedExactTimer = false,
      silent = false,
    }: {
      deckLabel: string;
      durationMinutes: number;
      cardsMined: number;
      reviewsToday: number;
      notesAdded?: number;
      cardsIntroduced?: number;
      usedExactTimer?: boolean;
      silent?: boolean;
    }) => {
      if (!user) return;
      const todayStr = getLocalDateString();
      const title =
        deckLabel === 'Semua Deck' ? 'Anki Review' : `Anki — ${deckLabel}`;
      const methodLabel = usedExactTimer ? 'Revlog Asli' : 'Estimasi';
      const notes = `AnkiConnect sync (${methodLabel}): ${reviewsToday.toLocaleString('id-ID')} review, +${notesAdded} ditambang, +${cardsIntroduced} baru (${deckLabel})`;

      const matchingTodayAnkiLogs = logsRef.current.filter(
        (l) =>
          l.logged_date === todayStr &&
          l.category === 'study' &&
          ((l.notes ?? '').startsWith('AnkiConnect sync') ||
            l.title.toLowerCase().startsWith('anki'))
      );

      const primaryLog =
        matchingTodayAnkiLogs.find((l) =>
          (l.notes ?? '').startsWith('AnkiConnect sync')
        ) ?? matchingTodayAnkiLogs[0];
      const duplicateIds = matchingTodayAnkiLogs
        .filter((l) => primaryLog && l.id !== primaryLog.id)
        .map((l) => l.id);

      if (primaryLog) {
        if (
          primaryLog.title === title &&
          primaryLog.duration_minutes === durationMinutes &&
          primaryLog.cards_mined === cardsMined &&
          primaryLog.notes === notes &&
          duplicateIds.length === 0
        ) {
          if (!silent) {
            toast.success('Statistik Anki hari ini sudah paling mutakhir.');
          }
          return;
        }

        const { data, error } = await supabase
          .from('immersion_logs')
          .update({
            title,
            duration_minutes: durationMinutes,
            cards_mined: cardsMined,
            notes,
          })
          .eq('id', primaryLog.id)
          .select()
          .single();

        if (error) {
          if (!silent) toast.error('Gagal memperbarui log Anki');
          return;
        }

        if (duplicateIds.length > 0) {
          await supabase.from('immersion_logs').delete().in('id', duplicateIds);
        }

        const dupSet = new Set(duplicateIds);
        const updated = data as ImmersionLog;
        logsRef.current = logsRef.current
          .filter((l) => !dupSet.has(l.id))
          .map((l) => (l.id === primaryLog.id ? updated : l));
        setLogs((prev) =>
          prev
            .filter((l) => !dupSet.has(l.id))
            .map((l) => (l.id === primaryLog.id ? updated : l))
        );
        if (!silent) toast.success('Log Anki hari ini diperbarui dengan data akurat!');
      } else {
        const { data, error } = await supabase
          .from('immersion_logs')
          .insert([
            {
              user_id: user.id,
              title,
              category: 'study',
              duration_minutes: durationMinutes,
              cards_mined: cardsMined,
              notes,
              logged_date: todayStr,
            },
          ])
          .select()
          .single();

        if (error) {
          if (!silent) toast.error('Gagal menyimpan log Anki');
          return;
        }
        const inserted = data as ImmersionLog;
        logsRef.current = [inserted, ...logsRef.current];
        setLogs((prev) => [inserted, ...prev]);
        if (!silent) toast.success('Statistik Anki hari ini tersimpan ke log!');
      }
    },
    [user]
  );

  // Anki auto-sync loop (runs every 5 minutes when enabled)
  useEffect(() => {
    if (!user) return;

    const runAutoAnkiSync = async () => {
      if (!logsLoadedRef.current || ankiSyncInFlightRef.current) return;
      const settings = loadAnkiSettings();
      if (!settings.autoSync) return;

      ankiSyncInFlightRef.current = true;
      try {
        const proxyUrl = companionStatus?.ok ? companionSettings.url : undefined;
        const ankiStats = await fetchAnkiTodayStats(
          settings.url,
          settings,
          settings.secondsPerReview,
          proxyUrl
        );
        if (ankiStats.reviewsToday > 0 || ankiStats.newCardsToday > 0) {
          await handleSyncAnkiToday({
            deckLabel: ankiStats.selectedDeckLabel,
            durationMinutes: Math.max(1, ankiStats.actualMinutes),
            cardsMined: ankiStats.newCardsToday,
            reviewsToday: ankiStats.reviewsToday,
            notesAdded: ankiStats.notesAddedToday,
            cardsIntroduced: ankiStats.cardsIntroducedToday,
            usedExactTimer: ankiStats.usedExactTimer,
            silent: true,
          });
        }
      } catch {
        // Silent in background if Anki is closed
      } finally {
        ankiSyncInFlightRef.current = false;
      }
    };

    const timer = setInterval(() => {
      void runAutoAnkiSync();
    }, 5 * 60 * 1000);

    const onSettingsChanged = () => {
      const s = loadAnkiSettings();
      if (s.autoSync) {
        void runAutoAnkiSync();
      }
    };
    window.addEventListener('Philia Tracker:anki-settings', onSettingsChanged);

    return () => {
      clearInterval(timer);
      window.removeEventListener('Philia Tracker:anki-settings', onSettingsChanged);
    };
  }, [user, companionStatus?.ok, companionSettings.url, handleSyncAnkiToday]);

  const handleDeleteLog = async (id: string) => {
    const { error } = await supabase
      .from('immersion_logs')
      .delete()
      .eq('id', id);
    if (error) {
      toast.error('Gagal menghapus sesi');
    } else {
      toast.success('Sesi dihapus');
      logsRef.current = logsRef.current.filter((l) => l.id !== id);
      setLogs((prev) => prev.filter((l) => l.id !== id));
      void refreshLeaderboard();
    }
  };

  const handleDeleteMultipleLogs = async (ids: string[]) => {
    if (ids.length === 0) return;
    const { error } = await supabase
      .from('immersion_logs')
      .delete()
      .in('id', ids);
    if (error) {
      toast.error('Gagal menghapus sesi terpilih');
    } else {
      const idSet = new Set(ids);
      toast.success(`${ids.length} sesi berhasil dihapus`);
      logsRef.current = logsRef.current.filter((l) => !idSet.has(l.id));
      setLogs((prev) => prev.filter((l) => !idSet.has(l.id)));
      void refreshLeaderboard();
    }
  };

  const handleAddGoal = (goalInput: Omit<CustomGoal, 'id'>) => {
    if (!user) return;
    const next = [...goals, { ...goalInput, id: `goal-${Date.now()}` }];
    saveUserGoals(user.id, next);
    setGoals(next);
    toast.success('Target baru ditambahkan!');
  };

  const handleDeleteGoal = (id: string) => {
    if (!user) return;
    const next = goals.filter((g) => g.id !== id);
    saveUserGoals(user.id, next);
    setGoals(next);
    toast.success('Target dihapus');
  };

  const companionConnected = Boolean(companionStatus?.ok);

  const renderDeltaBadge = (pct: number | null) => {
    if (pct === null) {
      return <span className="text-[11px] text-slate-400">Baru bulan ini</span>;
    }
    const positive = pct >= 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
          positive ? 'text-emerald-600' : 'text-red-600'
        }`}
      >
        {positive ? '▲' : '▼'} {Math.abs(pct)}% vs bulan lalu
      </span>
    );
  };

  const activeProfileSnapshot = useMemo(() => {
    if (inspectedMemberId) {
      const match =
        rankedLeaderboard.find((m) => m.id === inspectedMemberId) ??
        communityMembers.find((m) => m.id === inspectedMemberId);
      if (match?.snapshot) return match.snapshot;
      if (inspectedRemoteSnapshot?.profile.id === inspectedMemberId) {
        return inspectedRemoteSnapshot;
      }
    }
    return buildPublicProfileSnapshot(ownExtProfile, logs);
  }, [
    inspectedMemberId,
    rankedLeaderboard,
    communityMembers,
    inspectedRemoteSnapshot,
    ownExtProfile,
    logs,
  ]);

  const handleSaveProfileMeta = async (updated: ExtendedUserProfile) => {
    if (!user) return { ok: false, error: 'Sesi tidak ditemukan' };
    const res = await saveExtendedProfileMeta(user.id, updated);
    if (res.ok) {
      setExtProfileOverride(updated);
      await refreshProfile();
      setExtProfileOverride(null);
      void refreshLeaderboard();
    }
    return res;
  };

  const handleQuickChangeJlptLevel = async (level: string) => {
    const updated: ExtendedUserProfile = {
      ...ownExtProfile,
      jlpt_level: level as JlptLevelSetting,
    };
    setExtProfileOverride(updated);
    const res = await saveExtendedProfileMeta(user?.id ?? 'default', updated);
    if (res.ok) {
      toast.success(`Level bahasa diubah ke ${level}`);
      await refreshProfile();
      setExtProfileOverride(null);
      void refreshLeaderboard();
    } else {
      setExtProfileOverride(null);
      toast.error(res.error || 'Gagal menyimpan level bahasa');
    }
  };

  const navTabs: Array<{
    id: DashboardTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    dot?: boolean;
  }> = [
    { id: 'wrapped', label: 'Wrapped', icon: Sparkles, dot: true },
    { id: 'profile', label: t('nav.profile'), icon: User },
    { id: 'overview', label: t('nav.overview'), icon: LayoutDashboard },
    { id: 'stats', label: t('nav.stats'), icon: BarChart3 },
    { id: 'goals', label: t('nav.goals'), icon: Target },
    { id: 'achievements', label: t('nav.achievements'), icon: Award },
    { id: 'feed', label: 'Feed', icon: Images },
    { id: 'exercise', label: 'Practice', icon: GraduationCap },
    { id: 'kaiwa', label: 'Kaiwa AI', icon: Mic },
    { id: 'library', label: t('nav.library'), icon: Library },
    { id: 'catalog', label: t('nav.catalog'), icon: Compass },
    { id: 'watch', label: 'Video Immersion', icon: Clapperboard },
    { id: 'community', label: 'Community', icon: Users },
    { id: 'activity', label: t('nav.activity'), icon: History },
    { id: 'leaderboard', label: t('nav.leaderboard'), icon: Trophy },
    { id: 'texthooker', label: 'Texthooker', icon: Keyboard },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    {
      id: 'devices',
      label: 'Devices',
      icon: MonitorSmartphone,
    },
  ];

  const moreMobileTabs = new Set<DashboardTab>([
    'wrapped',
    'community',
    'feed',
    'exercise',
    'kaiwa',
    'profile',
    'stats',
    'goals',
    'achievements',
    'activity',
    'devices',
    'texthooker',
  ]);
  const isMoreTabActive = moreMobileTabs.has(activeTab);
  const myLeaderboardRank = Math.max(
    1,
    rankedLeaderboard.findIndex((item) => item.isSelf) + 1
  );

  return (
    <ProfilePreviewProvider>
    <div data-dashboard-shell="true" className="min-h-screen app-bg-canvas text-slate-900">
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-2xs">
        <div className="px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 rounded-xl bg-slate-100 hover:bg-rose-50 border border-slate-200 text-slate-700 hover:text-rose-600 transition cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <Link to="/" className="flex items-center gap-2 sm:gap-3 min-w-0 overflow-hidden group">
              <PhiliaLogo className="w-8 h-8" />
              <div className="min-w-0 overflow-hidden">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <h1 className="font-extrabold text-sm sm:text-base leading-tight text-slate-900 group-hover:text-rose-600 transition-colors truncate">
                    Philia Tracker
                  </h1>
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-[10px] font-mono text-rose-700 shrink-0">
                    {stats.stage.code}
                  </span>
                </div>
                <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 truncate">
                  {profile?.target_language ?? 'Japanese'} •{' '}
                  {stats.stage.label}
                </p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher compact className="hidden sm:inline-block" />

            <button
              type="button"
              onClick={handleToggleDarkGlassTheme}
              title={
                isDarkTheme
                  ? 'Ganti ke Tema Terang (Glass)'
                  : 'Ganti ke Tema Gelap (Blur Transparan)'
              }
              className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-[11px] font-bold text-slate-700 hover:text-rose-700 transition cursor-pointer"
            >
              {isDarkTheme ? (
                <>
                  <Moon className="w-3.5 h-3.5 text-rose-400" />
                  <span className="hidden xl:inline">{t('header.darkTheme')}</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span className="hidden xl:inline">{t('header.lightTheme')}</span>
                </>
              )}
            </button>

            <div className="hidden xl:block">
              <WallpaperNavbarButton />
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('leaderboard')}
              title="Buka Leaderboard & Peringkat Komunitas (0)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                activeTab === 'leaderboard'
                  ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                  : 'bg-slate-100 hover:bg-rose-50 border-slate-200 hover:border-rose-300 text-slate-700 hover:text-rose-700'
              }`}
            >
              <Trophy
                className={`w-3.5 h-3.5 ${
                  activeTab === 'leaderboard' ? 'text-white' : 'text-rose-600'
                }`}
              />
              <span className="hidden lg:inline">{t('header.leaderboard')}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full font-mono text-[10px] ${
                  activeTab === 'leaderboard'
                    ? 'bg-white/20 text-white'
                    : 'bg-white border border-slate-200 text-rose-700'
                }`}
              >
                #{myLeaderboardRank}
              </span>
            </button>

            <span
              title="Data tersinkron dengan akun cloud Supabase"
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-700"
            >
              <Cloud className="w-3.5 h-3.5" />
              {t('header.cloudSynced')}
            </span>

            <button
              type="button"
              onClick={() => openNewLogModal()}
              className="btn-crimson px-3 sm:px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">{t('header.logSession')}</span>
              <span className="sm:hidden">{t('header.logShort')}</span>
            </button>

            <Link
              to="/settings"
              title="Pengaturan & Background"
              className="hidden sm:inline-flex p-2 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-slate-600 hover:text-rose-600 transition"
            >
              <Settings className="w-4 h-4" />
            </Link>

            <button
              type="button"
              onClick={() => {
                setInspectedMemberId(null);
                setActiveTab('profile');
              }}
              title="Buka & Edit Profil Publik Saya"
              className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 cursor-pointer group"
            >
              <UserAvatar
                name={ownExtProfile.full_name}
                avatarUrl={ownExtProfile.avatar_url}
                frame={ownExtProfile.avatar_frame}
                sizeClass="w-8 h-8"
                ringClass="border border-slate-200 group-hover:border-rose-500 transition"
              />
            </button>

            <button
              type="button"
              onClick={signOut}
              title="Keluar"
              className="hidden sm:inline-flex p-2 rounded-xl bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-300 text-slate-600 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <div className="flex items-start">
        <LeftSidebarNavigation
          activeTab={activeTab}
          onSelectTab={(t) => setActiveTab(t)}
          companionConnected={companionConnected}
          unreadMessages={unreadMessages}
          onOpenCommandPalette={() => setShortcutsModalOpen(true)}
          onQuickLog={() => openNewLogModal()}
          onOpenGuide={() => setGuideOpen(true)}
        />

        <main className="flex-1 min-w-0 overflow-x-hidden max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-7 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10 space-y-5 sm:space-y-6">
        <Suspense fallback={<TabLoadingFallback />}>
        {loadingLogs ? (
          <div className="grid sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-pro h-40 animate-pulse" />
            ))}
          </div>
        ) : activeTab === 'overview' ? (
          <div key="tab-overview" className="space-y-6 animate-tab-in">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 animate-fade-up">
              <div>
                <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500 app-canvas-subtitle">
                  {t('dashboard.summary')}
                </p>
                <h2 className="text-2xl font-extrabold text-slate-900 app-canvas-title mt-0.5">
                  {profile?.full_name || user?.email || 'Learner'}
                </h2>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => openNewLogModal()}
                  className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Catat Sesi
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                >
                  <Library className="w-3.5 h-3.5 text-rose-600" />
                  Library Saya
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('catalog')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                >
                  <Compass className="w-3.5 h-3.5 text-rose-600" />
                  Jelajahi Katalog
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                >
                  <MonitorSmartphone
                    className={`w-3.5 h-3.5 ${
                      companionConnected ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  />
                  {companionConnected ? 'PC Terhubung' : 'Hubungkan Perangkat'}
                </button>
              </div>
            </div>

            <div
              data-testid="overview-wrapped-banner"
              className="card-pro rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-up relative overflow-hidden"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-70"
                style={{
                  background:
                    'radial-gradient(circle at 12% 20%, var(--app-accent-soft, rgba(56, 189, 248, 0.16)), transparent 55%)',
                }}
              />
              <div className="relative z-10 flex items-center gap-3 min-w-0">
                <span
                  style={{
                    backgroundImage:
                      'linear-gradient(135deg, var(--app-accent-grad-from, #56ccf7), var(--app-accent-grad-to, #1d6ce0))',
                    color: 'var(--app-accent-contrast, #06131f)',
                  }}
                  className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
                >
                  <Sparkles className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    Philia Wrapped {new Date().getFullYear()} Siap Dibuka
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    Kilas balik immersion &amp; soundtrack dari riwayat dengarmu.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('wrapped')}
                style={{
                  backgroundColor: 'var(--app-accent-primary, #38bdf8)',
                  color: 'var(--app-accent-contrast, #06131f)',
                }}
                className="relative z-10 px-4 py-2 rounded-xl font-extrabold text-xs shrink-0 hover:brightness-110 transition cursor-pointer"
              >
                Buka Wrapped
              </button>
            </div>

            <div className="animate-fade-up delay-1">
              <LiveSessionCard
                logs={logs}
                userId={user?.id ?? ''}
                onSaved={() => setLogsVersion((v) => v + 1)}
                extensionLive={
                  extensionState?.ok ? extensionState.liveSession : null
                }
                companionStatus={companionStatus}
                onFlushExtension={handleFlushExtension}
                onFlushCompanion={handleFlushCompanion}
                onOpenTexthooker={() => setActiveTab('texthooker')}
                onOpenDevices={() => setActiveTab('devices')}
                resumeRequest={resumeRequest}
              />
            </div>

            <div className="card-pro p-4 flex flex-col sm:flex-row sm:items-center gap-3 animate-fade-up delay-1">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-11 h-11 rounded-xl text-white flex items-center justify-center text-sm font-extrabold shrink-0"
                  style={{
                    background:
                      'linear-gradient(135deg, var(--app-accent-grad-from, #f43f5e), var(--app-accent-grad-to, #be123c))',
                  }}
                >
                  L{levelInfo.level}
                </span>
                <div>
                  <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                    {displayXpInfo.title}
                    {developerAccount && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-mono font-bold">
                        DEV
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500">
                    {levelInfo.xp.toLocaleString('id-ID')} EXP • Level{' '}
                    {levelInfo.level}
                  </div>
                </div>
              </div>
              <div className="flex-1 min-w-0">
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${levelInfo.progressPct}%`,
                      background:
                        'linear-gradient(90deg, var(--app-accent-grad-from, #f43f5e), var(--app-accent-grad-to, #be123c))',
                    }}
                  />
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-1">
                  {levelInfo.level >= 100
                    ? 'Level maksimal — Legend'
                    : `${levelInfo.currentLevelXp}/${levelInfo.nextLevelXp} EXP menuju Level ${levelInfo.level + 1}`}
                </div>
              </div>
              <button
                type="button"
                disabled={unclaimedLogs.length === 0}
                onClick={() => setClaimModalOpen(true)}
                className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {unclaimedLogs.length > 0
                  ? `Klaim EXP (${unclaimedLogs.length})`
                  : 'EXP sudah diklaim'}
              </button>
            </div>

            <div className="grid lg:grid-cols-3 gap-4 animate-fade-up delay-1">
              <div className="card-pro p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Level Bahasa
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-rose-600">
                    <Award className="w-3.5 h-3.5" />
                    {stats.totalHours.toFixed(1)} jam
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline justify-between mb-1.5 gap-2">
                    <span className="text-lg sm:text-xl font-extrabold text-slate-900">
                      {stats.stage.label}
                    </span>
                    <span className="text-xs font-mono text-slate-500 shrink-0">
                      {stats.totalHours.toFixed(1)} / {stats.stage.nextTargetHours}j
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-rose-100 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-rose-600 to-rose-400 rounded-full animate-bar"
                      style={{ width: `${stats.stage.progressPct}%` }}
                    />
                  </div>
                </div>

                {/* 1-Click JLPT Stage Selector */}
                <div className="flex items-center gap-1 flex-wrap">
                  {getLanguageLevels(ownExtProfile.target_language).map(
                    ({ code: lvl }) => {
                      const activeLvl =
                        ownExtProfile.jlpt_level &&
                        ownExtProfile.jlpt_level !== 'auto'
                          ? ownExtProfile.jlpt_level
                          : stats.stage.code;
                      const selected = activeLvl === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => void handleQuickChangeJlptLevel(lvl)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border transition cursor-pointer ${
                            selected
                              ? 'bg-rose-600 border-rose-600 text-white shadow-2xs'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-600'
                          }`}
                        >
                          {lvl}
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Clean 3-Track Immersion Distribution */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold uppercase tracking-wider text-slate-500">
                      Distribusi Input
                    </span>
                    <span className="font-mono font-semibold text-slate-600">
                      L/R: {stats.balance.inputListeningPct}% /{' '}
                      {stats.balance.inputReadingPct}%
                    </span>
                  </div>

                  <div className="h-2 rounded-full bg-slate-200 overflow-hidden flex">
                    {stats.balance.listeningPct > 0 && (
                      <div
                        className="h-full bg-sky-400 transition-all duration-500"
                        style={{ width: `${stats.balance.listeningPct}%` }}
                        title={`Listening ${stats.balance.listeningPct}%`}
                      />
                    )}
                    {stats.balance.readingPct > 0 && (
                      <div
                        className="h-full bg-indigo-400 transition-all duration-500"
                        style={{ width: `${stats.balance.readingPct}%` }}
                        title={`Reading ${stats.balance.readingPct}%`}
                      />
                    )}
                    {stats.balance.studyPct > 0 && (
                      <div
                        className="h-full bg-emerald-400 transition-all duration-500"
                        style={{ width: `${stats.balance.studyPct}%` }}
                        title={`Anki / Study ${stats.balance.studyPct}%`}
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                        <span className="truncate">Listening</span>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1 font-mono">
                        <span className="text-xs font-bold text-slate-900">
                          {formatCompactHours(stats.balance.listeningMin)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {stats.balance.listeningPct}%
                        </span>
                      </div>
                    </div>

                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                        <span className="truncate">Reading</span>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1 font-mono">
                        <span className="text-xs font-bold text-slate-900">
                          {formatCompactHours(stats.balance.readingMin)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {stats.balance.readingPct}%
                        </span>
                      </div>
                    </div>

                    <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/80">
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        <span className="truncate">Anki/Study</span>
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-1 font-mono">
                        <span className="text-xs font-bold text-slate-900">
                          {formatCompactHours(stats.balance.studyMin)}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {stats.balance.studyPct}%
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card-pro p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {t('dashboard.streakAccum')}
                  </span>
                  <Flame className="w-4 h-4 text-rose-600" />
                </div>

                <div className="flex items-baseline gap-3">
                  <span className="text-3xl font-extrabold font-mono text-slate-900 tabular-nums">
                    {stats.streak} Hari
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {t('dashboard.bestStreak', { days: stats.longestStreak })}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 text-xs font-medium">
                  <div className="flex items-center gap-1.5 text-slate-900">
                    <Clock className="w-3.5 h-3.5 text-rose-600" />
                    <span className="font-mono">
                      {stats.totalHours.toFixed(1)}j
                    </span>
                    <span className="text-slate-500">total</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-900">
                    <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                    <span className="font-mono">
                      {stats.totalCards}
                    </span>
                    <span className="text-slate-500">kartu</span>
                  </div>
                </div>
              </div>

              <div className="card-pro p-5 flex flex-col justify-between gap-4">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {t('dashboard.targetToday')}
                  </span>
                  <Target className="w-4 h-4 text-rose-600" />
                </div>

                <div>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
                      {stats.todayMinutes}{' '}
                      <span className="text-sm font-semibold text-slate-500">
                        / {stats.dailyGoal} mnt
                      </span>
                    </span>
                    <span className="text-xs font-mono text-rose-600">
                      {stats.dailyProgress}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-rose-100 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-rose-600 to-rose-400 rounded-full animate-bar"
                      style={{ width: `${stats.dailyProgress}%` }}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Milestone {stats.milestone.nextMilestone}j</span>
                  <span className="font-mono text-slate-900">
                    {Math.round(stats.milestone.progress)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="card-pro p-5 space-y-4 animate-fade-up delay-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Ringkasan Bulan Ini
                </span>
                <span className="text-xs text-slate-500 font-mono">
                  Rasio Input Listening : Reading ={' '}
                  <strong className="text-slate-900">
                    {stats.balance.ratioLabel}
                  </strong>
                </span>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Reading
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                    {(stats.monthly.thisMonth.readingMin / 60).toFixed(1)} jam
                  </div>
                  <div>{renderDeltaBadge(stats.monthly.deltas.readingPct)}</div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Listening
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                    {(stats.monthly.thisMonth.listeningMin / 60).toFixed(1)} jam
                  </div>
                  <div>
                    {renderDeltaBadge(stats.monthly.deltas.listeningPct)}
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {t('dashboard.totalMonth')}
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums">
                    {(stats.monthly.thisMonth.totalMin / 60).toFixed(1)} jam
                  </div>
                  <div>{renderDeltaBadge(stats.monthly.deltas.totalPct)}</div>
                </div>
              </div>
            </div>

            <div className="animate-fade-up delay-3">
              <AniListSyncCard
                logs={logs}
                userId={user?.id ?? ''}
                onSaved={() => setLogsVersion((v) => v + 1)}
              />
            </div>

            <div className="animate-fade-up delay-3">
              <LiveStopwatch
                companionUrl={companionSettings.url}
                companionStatus={companionStatus}
                onRefreshCompanion={handleManualRefreshCompanion}
                onImportPending={(items, notify) =>
                  importPendingSessions(items, notify ?? true)
                }
                onOpenDevicesTab={() => setActiveTab('devices')}
              />
            </div>

            {stats.recentMedia.length > 0 && (
              <div className="space-y-3 animate-fade-up delay-4">
                <div>
                  <h3 className="font-extrabold text-slate-900 app-canvas-title">
                    Media yang Sedang Diikuti
                  </h3>
                  <p className="text-xs font-medium text-slate-500 app-canvas-subtitle">
                    Pilih media terakhir untuk langsung mencatat sesi lanjutan.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {stats.recentMedia.map((media) => {
                    const meta = getCategoryMeta(media.category);
                    const mediaDest =
                      media.category !== 'study'
                        ? getCatalogMediaDestinations({
                            title: media.title,
                            category: media.category,
                          })
                        : null;
                    return (
                      <div
                        key={`${media.title}-${media.category}`}
                        className="card-pro-interactive p-3.5 text-left flex items-center gap-3.5 group"
                      >
                        <MediaCover
                          title={media.title}
                          category={media.category}
                          className="w-14 h-20 rounded-xl"
                        />

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: meta.color }}
                            />
                            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                              {meta.shortLabel}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              • {media.sessions} sesi
                            </span>
                          </div>
                          <div className="font-bold text-sm text-slate-900 truncate">
                            {media.title}
                          </div>
                          <div className="text-xs font-mono text-slate-500">
                            {(media.totalMinutes / 60).toFixed(1)} jam •{' '}
                            {media.sessions} sesi
                            {media.totalCards > 0
                              ? ` • +${media.totalCards} kartu`
                              : ''}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          {mediaDest && (
                            <button
                              type="button"
                              onClick={() => {
                                setInitialCatalogTitle(media.title);
                                setActiveTab('catalog');
                              }}
                              title="Buka tampilan detail & timeline"
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-600 text-slate-700 hover:text-white text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Timeline
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              openNewLogModal({
                                title: media.title,
                                category: media.category,
                                duration: 30,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-600 hover:border-rose-600 hover:text-white text-xs font-bold text-rose-700 transition cursor-pointer"
                          >
                            + Log
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="animate-fade-up delay-5">
              <ActivityHeatmap logs={logs} dailyGoal={stats.dailyGoal} />
            </div>

            <ActivityLogList
              logs={logs}
              compact
              onEdit={openEditLogModal}
              onDelete={handleDeleteLog}
              onResumeSession={handleResumeSession}
              onViewAll={() => setActiveTab('activity')}
            />
          </div>
        ) : activeTab === 'leaderboard' ? (
          <div key="tab-leaderboard" className="space-y-5 animate-tab-in">
            {/* Leaderboard Header & Rank Summary Banner */}
            <div className="card-pro p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-rose-700 text-white flex items-center justify-center shadow-md shadow-rose-500/20 shrink-0">
                  <Trophy className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                    {t('leaderboard.title')}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {t('leaderboard.subtitle', { count: rankedLeaderboard.length })}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-mono font-bold text-rose-700">
                  {t('leaderboard.position', { rank: myLeaderboardRank, total: rankedLeaderboard.length })}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedMemberId(null);
                    setActiveTab('profile');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 hover:text-rose-700 transition cursor-pointer"
                >
                  {t('leaderboard.editProfile')}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('community')}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 hover:text-rose-700 transition cursor-pointer inline-flex items-center gap-1.5"
                >
                  <Users className="w-3.5 h-3.5" />
                  Log Komunitas
                </button>
                <button
                  type="button"
                  onClick={() => void refreshLeaderboard()}
                  disabled={loadingLeaderboard}
                  title="Muat ulang peringkat terbaru dari database"
                  className="btn-crimson px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingLeaderboard ? 'animate-spin' : ''}`}
                  />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Platform & astraJLPT Integration Bar */}
            <div className="card-pro p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200 overflow-x-auto">
                {(
                  [
                    { id: 'immersion', label: 'Philia Tracker' },
                    { id: 'reading', label: 'Reading' },
                    { id: 'anki', label: 'Anki' },
                    { id: 'astra', label: 'astraJLPT • Philia Space' },
                    { id: 'combined', label: 'Gabungan' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setLeaderboardView(item.id)}
                    className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                      leaderboardView === item.id
                        ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setAstraModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-[#5865F2]/10 hover:bg-[#5865F2] border border-[#5865F2]/30 text-[11px] font-bold text-[#4752C4] hover:text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <Link2 className="w-3.5 h-3.5" />
                {t('leaderboard.connect')}
              </button>
            </div>

            {leaderboardView === 'astra' && <AstraLiveLeaderboard />}

            {leaderboardView === 'reading' && (
              <div className="card-pro p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Leaderboard Reading
                    </h3>
                    <p className="text-xs text-slate-500">
                      Siapa yang paling banyak membaca (novel, light novel,
                      manga). Diurutkan dari total waktu baca.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    {readingLeaderboard.length} pembaca
                  </span>
                </div>

                {readingLeaderboard.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                    Belum ada data membaca. Catat sesi reading atau impor
                    progress Yatsu untuk masuk peringkat.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {readingLeaderboard.map((entry, idx) => {
                      const isSelf = entry.id === user?.id;
                      const minutes = entry.readingMinutes;
                      const timeLabel =
                        minutes >= 60
                          ? `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} mnt` : ''}`
                          : `${Math.round(minutes)} mnt`;
                      return (
                        <div
                          key={entry.id}
                          className={`p-3 rounded-xl border flex items-center gap-3 ${
                            isSelf
                              ? 'bg-rose-50 border-rose-200'
                              : 'bg-slate-50 border-slate-200/80'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                              idx === 0
                                ? 'bg-amber-400 text-slate-950'
                                : idx === 1
                                  ? 'bg-slate-300 text-slate-900'
                                  : idx === 2
                                    ? 'bg-orange-400 text-white'
                                    : 'bg-white text-slate-500 border border-slate-200'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <UserAvatar
                            name={
                              entry.full_name || entry.username || 'Pembaca'
                            }
                            avatarUrl={entry.avatar_url || undefined}
                            sizeClass="w-9 h-9"
                            textSizeClass="text-xs"
                            ringClass=""
                            roundedClass="rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {entry.full_name ||
                                entry.username ||
                                'Pengguna'}
                              {isSelf && (
                                <span className="text-rose-600"> (kamu)</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              @{entry.username || 'learner'} •{' '}
                              {entry.readingDays} hari •{' '}
                              {entry.readingSessions} sesi
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-extrabold font-mono text-rose-600">
                              {timeLabel}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {entry.readingChars.toLocaleString('id-ID')}{' '}
                              karakter
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {leaderboardView === 'anki' && (
              <div className="card-pro p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Leaderboard Anki
                    </h3>
                    <p className="text-xs text-slate-500">
                      Siapa paling rajin review Anki — diurutkan dari jumlah
                      kartu yang ditambang/direview.
                    </p>
                  </div>
                  <span className="text-[11px] font-mono font-bold text-slate-500">
                    {ankiLeaderboard.length} pengguna
                  </span>
                </div>

                {ankiLive && (
                  <div
                    className={`rounded-xl border p-3 flex items-center gap-3 flex-wrap ${
                      ankiLive.active
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span className="relative flex w-2.5 h-2.5">
                      {ankiLive.active && (
                        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
                      )}
                      <span
                        className={`relative inline-flex rounded-full w-2.5 h-2.5 ${
                          ankiLive.active ? 'bg-emerald-600' : 'bg-slate-400'
                        }`}
                      />
                    </span>
                    <span className="text-xs font-extrabold text-slate-900">
                      Live Anki (kamu)
                    </span>
                    <span className="text-xs text-slate-700">
                      {ankiLive.reviewsToday.toLocaleString('id-ID')} review hari
                      ini
                    </span>
                    <span className="text-xs text-slate-500">
                      · {ankiLive.activeMinutes} menit aktif
                    </span>
                    <span
                      className={`ml-auto text-[10px] font-bold px-2 py-0.5 rounded ${
                        ankiLive.active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {ankiLive.active ? 'sedang review' : 'idle'}
                    </span>
                  </div>
                )}

                {ankiLeaderboard.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                    Belum ada data Anki. Catat sesi Study dengan kartu atau
                    biarkan agent merekam Anki.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {ankiLeaderboard.map((entry, idx) => {
                      const isSelf = entry.id === user?.id;
                      return (
                        <div
                          key={entry.id}
                          className={`p-3 rounded-xl border flex items-center gap-3 ${
                            isSelf
                              ? 'bg-rose-50 border-rose-200'
                              : 'bg-slate-50 border-slate-200/80'
                          }`}
                        >
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-extrabold shrink-0 ${
                              idx === 0
                                ? 'bg-amber-400 text-slate-950'
                                : idx === 1
                                  ? 'bg-slate-300 text-slate-900'
                                  : idx === 2
                                    ? 'bg-orange-400 text-white'
                                    : 'bg-white text-slate-500 border border-slate-200'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <UserAvatar
                            name={entry.full_name || entry.username || 'User'}
                            avatarUrl={entry.avatar_url || undefined}
                            sizeClass="w-9 h-9"
                            textSizeClass="text-xs"
                            ringClass=""
                            roundedClass="rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 truncate">
                              {entry.full_name || entry.username || 'Pengguna'}
                              {isSelf && (
                                <span className="text-rose-600"> (kamu)</span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              @{entry.username || 'learner'} •{' '}
                              {entry.ankiSessions} sesi • {entry.ankiDays} hari
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xs font-extrabold font-mono text-rose-600">
                              +{entry.ankiCards.toLocaleString('id-ID')} kartu
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {Math.round(entry.ankiMinutes / 60)} jam
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Philia Tracker native leaderboard */}
            {leaderboardView === 'immersion' ||
            leaderboardView === 'combined' ? (
              <>
            {/* Top 3 Podium Cards */}
            {rankedLeaderboard.length > 0 && (
              <div className="grid md:grid-cols-3 gap-4">
                {rankedLeaderboard.slice(0, 3).map((member, idx) => {
                  const medalBg =
                    idx === 0
                      ? 'from-amber-400 to-amber-600 text-slate-950'
                      : idx === 1
                        ? 'from-slate-300 to-slate-500 text-slate-950'
                        : 'from-orange-400 to-rose-600 text-white';
                  return (
                    <div
                      key={`podium-${member.id}`}
                      className={`card-pro p-5 flex flex-col justify-between gap-4 ${
                        member.isSelf ? 'ring-2 ring-rose-500/40 border-rose-300' : ''
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <UserAvatar
                              name={member.name}
                              avatarUrl={member.avatarUrl}
                              frame={memberFrames[member.id] ?? null}
                              sizeClass="w-14 h-14"
                              textSizeClass="text-lg"
                              ringClass="border-2 border-white shadow-md"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="text-sm font-extrabold text-slate-900 truncate">
                                  {member.name}
                                </h3>
                                {member.isSelf && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold shrink-0">
                                    Anda
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-mono text-slate-500 truncate">
                                @{member.username || 'learner'}
                              </div>
                              <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10px] font-mono font-bold text-rose-700">
                                Level {member.stageCode || 'N5'}
                              </span>
                            </div>
                          </div>

                          <span
                            className={`px-2.5 py-1 rounded-xl bg-gradient-to-br ${medalBg} text-xs font-mono font-extrabold shadow-xs shrink-0`}
                          >
                            #{idx + 1}
                          </span>
                        </div>

                        {member.bio && (
                          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                            {member.bio}
                          </p>
                        )}
                      </div>

                      <div className="space-y-3 pt-2 border-t border-slate-100">
                        <div className="flex items-center justify-between text-xs">
                          <div>
                            <div className="font-mono font-extrabold text-base text-slate-900">
                              {member.totalHours.toLocaleString('id-ID')} Jam
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">
                              {member.totalSessions ?? 0} sesi • +
                              {(member.totalCards ?? 0).toLocaleString('id-ID')} kartu
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-mono font-bold text-rose-600 inline-flex items-center gap-1">
                              <Flame className="w-3.5 h-3.5" />
                              {member.streak} Hari
                            </div>
                            <div className="text-[10px] text-slate-500 truncate max-w-[130px]">
                              {member.favoriteMedia}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setInspectedMemberId(member.isSelf ? null : member.id);
                            setActiveTab('profile');
                          }}
                          className="w-full py-2 rounded-xl bg-slate-100 hover:bg-rose-600 hover:text-white border border-slate-200 hover:border-rose-600 text-xs font-bold text-slate-800 transition cursor-pointer"
                        >
                          {member.isSelf ? 'Buka Profil Saya' : 'Lihat Foto & Profil'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid gap-5">
              {/* Full Community Leaderboard List */}
              <div className="card-pro p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-sm text-slate-900">
                    {t('leaderboard.allRanks', { count: rankedLeaderboard.length })}
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500">
                    {t('leaderboard.sortBy')}
                  </span>
                </div>

                {loadingLeaderboard && communityMembers.length === 0 ? (
                  <div className="space-y-2 py-2">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-16 rounded-xl bg-slate-100/80 animate-pulse"
                      />
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {rankedLeaderboard.map((member, idx) => (
                      <div
                        key={member.id}
                        className={`py-3 px-3 rounded-xl flex items-center justify-between gap-3 overflow-hidden ${
                          member.isSelf
                            ? 'bg-rose-50/80 border border-rose-200 my-1'
                            : ''
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono shrink-0 ${
                              member.isSelf || idx === 0
                                ? 'bg-gradient-to-br from-rose-600 to-rose-500 text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            #{idx + 1}
                          </span>
                          <UserAvatar
                            name={member.name}
                            avatarUrl={member.avatarUrl}
                            frame={memberFrames[member.id] ?? null}
                            sizeClass="w-11 h-11"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5 flex-wrap">
                              <span className="truncate max-w-[55%]">{member.name}</span>
                              {member.isSelf && (
                                <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px] font-bold shrink-0">
                                  Anda
                                </span>
                              )}
                              <span className="text-[11px] font-mono font-normal text-slate-500 truncate hidden sm:inline">
                                @{member.username || 'learner'}
                              </span>
                              <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200 text-[10px] font-mono text-rose-700 shrink-0">
                                Level {member.stageCode || 'N5'}
                              </span>
                            </div>
                            <div className="text-[11px] font-medium text-slate-500 truncate">
                              {member.rankTitle} • {member.favoriteMedia}
                            </div>
                            {member.bio && (
                              <div className="text-[10px] text-slate-400 truncate max-w-md">
                                {member.bio}
                              </div>
                            )}
                            <div className="text-[10px] font-mono text-slate-400">
                              {member.totalSessions ?? 0} sesi • +
                              {(member.totalCards ?? 0).toLocaleString('id-ID')} kartu
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right hidden sm:block">
                            <div className="text-sm font-mono font-bold text-slate-900">
                              {member.totalHours.toLocaleString('id-ID')} j
                            </div>
                            <div className="text-[11px] font-mono text-rose-600 inline-flex items-center gap-1">
                              <Flame className="w-3 h-3" />
                              {member.streak}h
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setInspectedMemberId(
                                member.isSelf ? null : member.id
                              );
                              setActiveTab('profile');
                            }}
                            className="px-2 py-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-xs font-bold text-rose-600 transition cursor-pointer inline-flex items-center gap-1"
                          >
                            <User className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">
                              {member.isSelf ? 'Profil Saya' : 'Cek Profil'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
              </>
            ) : null}

            {leaderboardView === 'combined' && <AstraLiveLeaderboard />}

          </div>
        ) : activeTab === 'community' ? (
          <div key="tab-community" className="space-y-4 animate-tab-in">
            <div className="card-pro p-4 sm:p-5 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center">
                  <Users className="w-5 h-5 text-rose-600" />
                </div>
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Log Komunitas
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sesi immersion terbaru dari semua pelajar Philia.
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                {communityFeed.length} sesi
              </span>
            </div>

            {communityFeed.length === 0 ? (
              <div className="card-pro p-8 text-center text-xs text-slate-500 border border-dashed border-slate-200">
                Belum ada sesi komunitas. Catat sesi pertamamu di Overview —
                nanti muncul di sini.
              </div>
            ) : (
              <div className="card-pro p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-rose-600" />
                    <h3 className="font-extrabold text-sm text-slate-900">
                      {t('leaderboard.feed')}
                    </h3>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {communityFeed.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center gap-3"
                    >
                      <MediaCover
                        title={item.title}
                        category={item.category}
                        source={
                          ownLogNotesById.get(item.id) ||
                          ownLogSourceById.get(item.id)
                        }
                        className="w-11 h-12 rounded-lg"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <UserAvatar
                            name={item.userName}
                            avatarUrl={item.avatarUrl}
                            sizeClass="w-5 h-5"
                            textSizeClass="text-[9px]"
                          />
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {item.userName}
                          </span>
                          {item.username && (
                            <span className="text-[10px] font-mono text-slate-400 truncate">
                              @{item.username}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-700 leading-snug line-clamp-2">
                          {item.action}{' '}
                          <span className="font-bold text-rose-600">
                            {item.title}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          +{item.minutes} mnt • {item.timeAgo}
                        </div>
                      </div>
                      <div className="w-full">
                        <FeedEngagement
                          logId={item.id}
                          currentUserId={user?.id}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : activeTab === 'feed' ? (
          <div key="tab-feed" className="animate-tab-in">
            <FeedSection
              userId={user?.id ?? ''}
              userName={profile?.full_name || 'Kamu'}
              avatarUrl={profile?.avatar_url}
              avatarFrame={profile?.avatar_frame}
              recentLogs={logs}
              presetContext={feedSession}
              onClearContext={() => setFeedSession(null)}
              onOpenLogSession={openFeedLogModal}
            />
          </div>
        ) : activeTab === 'exercise' ? (
          <div key="tab-exercise" className="animate-tab-in">
            <ExerciseSection userId={user?.id ?? ''} />
          </div>
        ) : activeTab === 'profile' ? (
          <div key="tab-profile" className="space-y-4 animate-tab-in">
            {inspectedMemberId && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-rose-900">
                  Menampilkan Dashboard Profil Publik:{' '}
                  <strong>{activeProfileSnapshot.profile.full_name}</strong> (@
                  {activeProfileSnapshot.profile.username})
                </span>
                <button
                  type="button"
                  onClick={() => setInspectedMemberId(null)}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Kembali ke Profil Saya
                </button>
              </div>
            )}

            <ProfileDashboardSection
              snapshot={activeProfileSnapshot}
              logs={inspectedMemberId ? undefined : logs}
              isOwnProfile={!inspectedMemberId}
              xpInfo={inspectedMemberId ? undefined : displayXpInfo}
              communityMembers={rankedLeaderboard}
              onSaveProfile={handleSaveProfileMeta}
              onInspectMember={(memberId) => setInspectedMemberId(memberId)}
            />
          </div>
        ) : activeTab === 'library' ? (
          <div key="tab-library" className="animate-tab-in">
            <LibrarySection
              userId={user?.id}
              logs={logs}
              dailyGoal={stats.dailyGoal}
              onLogReadingSession={(title, mins, chars) =>
                openNewLogModal({
                  title,
                  category: 'light_novel',
                  duration: mins,
                  characters: chars,
                })
              }
              onOpenCatalogItem={(title) => {
                setInitialCatalogTitle(title);
                setActiveTab('catalog');
              }}
              onGoToCatalog={() => setActiveTab('catalog')}
              onImportedProgress={() => setLogsVersion((v) => v + 1)}
            />
          </div>
        ) : activeTab === 'catalog' ? (
          <div key="tab-catalog" className="space-y-4 animate-tab-in">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 app-canvas-title">
                  Katalog {CATALOG_TOTAL.toLocaleString('id-ID')}+ Media & Live Search Semua Judul
                </h2>
                <p className="text-xs font-medium text-slate-500 app-canvas-subtitle mt-0.5">
                  Anime Bettermelon lengkap dengan level bahasa JLPT, Novel Yatsu
                  Reader, Manga, Visual Novel, Game, Drama Cinejoy, YouTube, &
                  Podcast — ketik judul apa saja untuk langsung buka.
                </p>
              </div>
              {!searchParams.get('media') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="lg:hidden px-3 py-1.5 rounded-xl bg-white/80 border border-slate-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  ← Overview
                </button>
              )}
            </div>
            <MediaCatalogBrowser
              defaultSection="Semua"
              pageSize={12}
              initialSelectedTitle={initialCatalogTitle}
              onClearInitialSelected={() => setInitialCatalogTitle(null)}
              onBackToOverview={() => setActiveTab('overview')}
              onOpenLibrary={() => setActiveTab('library')}
              onStartMedia={(title, category, suggestedMinutes, characters) =>
                openNewLogModal({
                  title,
                  category,
                  duration: suggestedMinutes,
                  characters,
                })
              }
            />
          </div>
        ) : activeTab === 'wrapped' ? (
          <div key="tab-wrapped" className="animate-tab-in">
            <PhiliaWrappedSection
              logs={logs}
              userId={user?.id ?? ''}
              userName={ownExtProfile.full_name}
              username={ownExtProfile.username || 'learner'}
              avatarUrl={ownExtProfile.avatar_url}
              avatarFrame={ownExtProfile.avatar_frame}
              targetLanguage={ownExtProfile.target_language || 'Japanese'}
              jlptLevel={ownExtProfile.jlpt_level}
              jlptTarget={ownExtProfile.jlpt_target}
              communityMembers={rankedLeaderboard}
              onInspectMember={(memberId) => {
                setInspectedMemberId(memberId);
                setActiveTab('profile');
              }}
              onQuickLog={() => openNewLogModal()}
            />
          </div>
        ) : activeTab === 'stats' ? (
          <div key="tab-stats" className="animate-tab-in">
            <ChartsSection logs={logs} />
          </div>
        ) : activeTab === 'goals' ? (
          <div key="tab-goals" className="animate-tab-in">
            <GoalsSection
              logs={logs}
              dailyGoal={stats.dailyGoal}
              goals={goals}
              onAddGoal={handleAddGoal}
              onDeleteGoal={handleDeleteGoal}
            />
          </div>
        ) : activeTab === 'achievements' ? (
          <div key="tab-achievements" className="animate-tab-in">
            <AchievementsSection logs={logs} />
          </div>
        ) : activeTab === 'texthooker' ? (
          <div key="tab-texthooker" className="animate-tab-in">
            <TexthookerSection
              userId={user?.id}
              onSaved={() => setLogsVersion((v) => v + 1)}
            />
          </div>
        ) : activeTab === 'watch' ? (
          <div key="tab-watch" className="animate-tab-in">
            <WatchLearnSection />
          </div>
        ) : activeTab === 'kaiwa' ? (
          <div key="tab-kaiwa" className="animate-tab-in">
            <KaiwaSection userId={user?.id ?? ''} />
          </div>
        ) : activeTab === 'messages' ? (
          <div key="tab-messages" className="animate-tab-in">
            <MessagesPanel
              currentUserId={user?.id ?? ''}
              currentUserName={profile?.full_name || 'Kamu'}
              initialPeerId={
                new URLSearchParams(window.location.search).get('to') || null
              }
            />
          </div>
        ) : activeTab === 'devices' ? (
          <div key="tab-devices" className="animate-tab-in">
            <DevicesSection
              companionUrl={companionSettings.url}
              onChangeCompanionUrl={(url) => updateCompanionSettings({ url })}
              companionAutoSync={companionSettings.autoSync}
              onToggleCompanionAutoSync={(autoSync) =>
                updateCompanionSettings({ autoSync })
              }
              companionStatus={companionStatus}
              companionChecking={companionChecking}
              onRefreshCompanion={handleManualRefreshCompanion}
              onImportPending={(items) => importPendingSessions(items, false)}
              onSyncAnkiToday={handleSyncAnkiToday}
            />
          </div>
        ) : (
          <div key="tab-activity" className="animate-tab-in">
            <ActivityLogList
              logs={logs}
              onEdit={openEditLogModal}
              onDelete={handleDeleteLog}
              onDeleteMultiple={handleDeleteMultipleLogs}
              onResumeSession={handleResumeSession}
            />
          </div>
        )}
        </Suspense>
        </main>
      </div>

      {modalOpen && (
        <Suspense fallback={null}>
          <LogModal
            key={modalKey}
            isOpen={modalOpen}
            onClose={() => {
              logForFeedRef.current = false;
              setModalOpen(false);
              setEditingLog(null);
            }}
            onSubmit={handleSaveLog}
            editingLog={editingLog}
            initialDuration={prefillDuration}
            initialTitle={prefillTitle}
            initialCategory={prefillCategory}
            initialCharacters={prefillCharacters}
          />
        </Suspense>
      )}

      <ShortcutsHubModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
        onJumpTab={(t) => setActiveTab(t)}
        onQuickLog={() => openNewLogModal()}
        onSelectCatalogTitle={(title) => {
          setInitialCatalogTitle(title);
          setActiveTab('catalog');
        }}
      />

      {astraModalOpen && (
        <Suspense fallback={null}>
          <AstraConnectModal
            open={astraModalOpen}
            profile={ownExtProfile}
            onClose={() => setAstraModalOpen(false)}
            onSave={handleSaveProfileMeta}
            onStoreChange={setAstraStore}
          />
        </Suspense>
      )}

      {guideOpen && (
        <Suspense fallback={null}>
          <WebGuideModal
            open={guideOpen}
            onClose={() => setGuideOpen(false)}
            onGoTo={(tab) => {
              setInspectedMemberId(null);
              setActiveTab(tab as typeof activeTab);
            }}
          />
        </Suspense>
      )}

      {claimModalOpen && (
        <Suspense fallback={null}>
          <ExpClaimModal
            open={claimModalOpen}
            onClose={() => setClaimModalOpen(false)}
            userId={user?.id}
            logs={unclaimedLogs}
            onClaimed={() => setLogsVersion((v) => v + 1)}
          />
        </Suspense>
      )}

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      {createPortal(
        <nav
          data-mobile-bottom-nav="true"
          aria-label="Navigasi Cepat HP"
          className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200/85 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-8px_rgba(15,23,42,0.12)]"
        >
          <div className="grid grid-cols-5 h-16 px-1">
            {(
              [
                { id: 'overview', label: t('nav.overview'), icon: LayoutDashboard },
                { id: 'watch', label: 'Video Immersion', icon: Clapperboard },
                { id: 'library', label: t('nav.library'), icon: Library },
                { id: 'catalog', label: t('nav.catalog'), icon: Compass },
              ] as const
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${
                    active
                      ? 'text-rose-600'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <div
                    className={`px-3 py-1 rounded-full transition ${
                      active ? 'bg-rose-500/15' : ''
                    }`}
                  >
                    <item.icon className="w-4 h-4" />
                  </div>
                  <span
                    className={
                      item.id === 'watch'
                        ? 'whitespace-nowrap text-[9px] tracking-tight'
                        : undefined
                    }
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${
                mobileNavOpen || isMoreTabActive
                  ? 'text-rose-600'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <div
                className={`relative px-3 py-1 rounded-full transition ${
                  mobileNavOpen || isMoreTabActive ? 'bg-rose-500/15' : ''
                }`}
              >
                <Menu className="w-4 h-4" />
                {unreadMessages > 0 && (
                  <span className="absolute top-0 right-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadMessages > 9 ? '9+' : unreadMessages}
                  </span>
                )}
              </div>
              <span>Menu</span>
            </button>
          </div>
        </nav>,
        document.body
      )}

      {/* MOBILE SLIDE-OVER NAVIGATION DRAWER */}
      {mobileNavOpen &&
        createPortal(
          <div className="lg:hidden fixed inset-0 z-[80] flex">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs animate-fade-in"
              onClick={() => setMobileNavOpen(false)}
            />
            <div
              data-mobile-drawer="true"
              className="relative z-10 w-72 max-w-[84vw] h-[100dvh] bg-white border-r border-slate-200 flex flex-col justify-between shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            >
              <div className="flex flex-col min-h-0 flex-1">
                {/* User Header */}
                <div className="p-4 border-b border-slate-200/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedMemberId(null);
                      setActiveTab('profile');
                      setMobileNavOpen(false);
                    }}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <UserAvatar
                      name={ownExtProfile.full_name}
                      avatarUrl={ownExtProfile.avatar_url}
                      frame={ownExtProfile.avatar_frame}
                      sizeClass="w-10 h-10"
                      textSizeClass="text-sm"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-extrabold text-slate-900 truncate">
                        {ownExtProfile.full_name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-rose-600">
                        <span>{stats.stage.code}</span>
                        <span className="text-slate-400">•</span>
                        <span className="text-emerald-600 inline-flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Cloud
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMobileNavOpen(false)}
                    aria-label="Tutup menu"
                    className="p-2 rounded-xl bg-slate-100 text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* All 8 Navigation Tabs */}
                <div className="p-3 space-y-1 overflow-y-auto flex-1">
                  <div className="px-2 pb-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                    Semua Menu Dashboard
                  </div>
                  {navTabs.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(tab.id);
                          setMobileNavOpen(false);
                        }}
                        className={`w-full py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-between gap-2.5 transition cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-rose-600 to-rose-500 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <tab.icon className="w-4 h-4 shrink-0" />
                          <span>{tab.label}</span>
                          {tab.id === 'messages' && unreadMessages > 0 && (
                            <span
                              className={`min-w-5 h-5 px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                                active
                                  ? 'bg-white text-rose-600'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              {unreadMessages > 99 ? '99+' : unreadMessages}
                            </span>
                          )}
                        </span>
                        {tab.dot && (
                          <span
                            className={`w-2 h-2 rounded-full animate-pulse ${
                              active ? 'bg-white' : 'bg-emerald-500'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Drawer Footer Links */}
              <div className="p-3 border-t border-slate-200/80 space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setMobileNavOpen(false);
                    setGuideOpen(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Panduan Web</span>
                </button>
                <Link
                  to="/settings"
                  onClick={() => setMobileNavOpen(false)}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-2"
                >
                  <Settings className="w-4 h-4 text-rose-600" />
                  <span>Pengaturan &amp; Background</span>
                </Link>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <Link
                    to="/"
                    onClick={() => setMobileNavOpen(false)}
                    className="py-2 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5"
                  >
                    <Home className="w-3.5 h-3.5" />
                    <span>Beranda</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileNavOpen(false);
                      void signOut();
                    }}
                    className="py-2 px-3 rounded-xl bg-white border border-slate-200 text-xs font-bold text-rose-600 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
    </ProfilePreviewProvider>
  );
};
