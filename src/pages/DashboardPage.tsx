import React, { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  ChevronDown,
  Clapperboard,
  Compass,
  ExternalLink,
  Home,
  LayoutDashboard,
  Library,
  Link2,
  LogOut,
  Menu,
  MonitorSmartphone,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  Trophy,
  User,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  loadAppearanceSettings,
  subscribeAppearanceChanges,
  toggleDarkThemeMode,
} from '../lib/appearance';
import { supabase } from '../lib/supabase';
import { notifyDiscordSession } from '../lib/discordNotify';
import { sanitizeLogTags } from '../lib/tags';
import {
  fetchCloudPendingSessions,
  markCloudSessionImported,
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
  ackExtensionEpisodes,
  ackExtensionLogs,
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
  extractSourceUrlFromNotes,
  extractThumbUrlFromNotes,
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
import {
  clearTrackerPresence,
  publishTrackerPresence,
  sanitizeHttpsCoverUrl,
} from '../lib/readerPresenceBridge';
import { MediaCover } from '../components/MediaCover';
import { WallpaperCustomizerDialog } from '../components/WallpaperCustomizerPopover';
import '../styles/dashboard.css';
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
import { CATALOG_TOTAL } from '../lib/mediaCovers';
import { levelFromXp, logXp, isDeveloper } from '../utils/xp';
import { fetchXpClaims } from '../lib/xpClaims';
const ExpClaimModal = lazy(() =>
  import('../components/ExpClaimModal').then((m) => ({
    default: m.ExpClaimModal,
  }))
);
import { LANGUAGES, useI18n, type Language } from '../lib/i18n';
import {
  DASHBOARD_NAV_GROUPS,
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
      <div className="w-4 h-4 rounded-full border-2 border-[var(--db-border,var(--border-subtle,#333537))] border-t-sky-400 animate-spin" />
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
  const { t, lang, setLang } = useI18n();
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
  const [catalogDetailOpen, setCatalogDetailOpen] = useState(false);
  useEffect(() => {
    if (activeTab !== 'catalog') setCatalogDetailOpen(false);
  }, [activeTab]);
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

  const [extensionState, setExtensionState] =
    useState<ExtensionLiveState | null>(null);
  const importedExtIdsRef = useRef<Set<string>>(new Set());
  const importedEpisodeMarkIdsRef = useRef<Set<string>>(new Set());
  const isSyncingExtensionRef = useRef(false);
  const isSyncingEpisodesRef = useRef(false);
  const logsLoadedRef = useRef(false);
  const ankiSyncInFlightRef = useRef(false);

  const [resumeRequest, setResumeRequest] = useState<{
    title: string;
    category: ImmersionCategory;
    nonce: number;
  } | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const drawerScrollYRef = useRef(0);
  const drawerTouchRef = useRef<{ x: number; y: number } | null>(null);

  const handleMobileSelectTab = useCallback((tab: DashboardTab) => {
    // Close drawer synchronously FIRST so touch close animation runs instantly at 60fps
    setMobileNavOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0 });
    startTransition(() => {
      setActiveTab(tab);
    });
  }, []);

  // Strict iOS Safari / WebKit background scroll lock while mobile drawer is open
  useEffect(() => {
    if (!mobileNavOpen || typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const mainEl = mainScrollRef.current;
    const isMobileShell = window.innerWidth < 1024;

    if (isMobileShell) {
      const prevMainOverflowY = mainEl ? mainEl.style.overflowY : '';
      const prevMainTouchAction = mainEl ? mainEl.style.touchAction : '';
      if (mainEl) {
        mainEl.style.overflowY = 'hidden';
        mainEl.style.touchAction = 'none';
      }

      let lastTouchY = 0;
      const onTouchStart = (e: TouchEvent) => {
        if (e.touches.length > 0) lastTouchY = e.touches[0].clientY;
      };
      const onTouchMove = (e: TouchEvent) => {
        const target = e.target as HTMLElement | null;
        const scroller = target?.closest?.('[data-mobile-drawer-scroll="true"]') as HTMLElement | null;
        if (!scroller) {
          e.preventDefault();
          return;
        }
        const curY = e.touches.length > 0 ? e.touches[0].clientY : lastTouchY;
        const dy = curY - lastTouchY;
        lastTouchY = curY;
        const atTop = scroller.scrollTop <= 0 && dy > 0;
        const atBottom =
          scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 &&
          dy < 0;
        if (scroller.scrollHeight <= scroller.clientHeight || atTop || atBottom) {
          e.preventDefault();
        }
      };

      document.addEventListener('touchstart', onTouchStart, { passive: true });
      document.addEventListener('touchmove', onTouchMove, { passive: false });

      return () => {
        document.removeEventListener('touchstart', onTouchStart);
        document.removeEventListener('touchmove', onTouchMove);
        if (mainEl) {
          mainEl.style.overflowY = prevMainOverflowY;
          mainEl.style.touchAction = prevMainTouchAction;
        }
      };
    }

    const scrollY = window.scrollY || html.scrollTop || 0;
    drawerScrollYRef.current = scrollY;

    const prevBody = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      overflow: body.style.overflow,
      touchAction: body.style.touchAction,
    };
    const prevHtml = {
      overflow: html.style.overflow,
      overscrollBehavior: html.style.overscrollBehavior,
    };
    const prevMainOverflow = mainEl ? mainEl.style.overflow : '';

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    body.style.touchAction = 'none';
    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    if (mainEl) mainEl.style.overflow = 'hidden';

    let lastTouchY = 0;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 0) lastTouchY = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      const target = e.target as HTMLElement | null;
      const scroller = target?.closest?.('[data-mobile-drawer-scroll="true"]') as HTMLElement | null;
      if (!scroller) {
        e.preventDefault();
        return;
      }
      const curY = e.touches.length > 0 ? e.touches[0].clientY : lastTouchY;
      const dy = curY - lastTouchY;
      lastTouchY = curY;
      const atTop = scroller.scrollTop <= 0 && dy > 0;
      const atBottom =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1 &&
        dy < 0;
      if (scroller.scrollHeight <= scroller.clientHeight || atTop || atBottom) {
        e.preventDefault();
      }
    };

    document.addEventListener('touchstart', onTouchStart, { passive: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false });

    return () => {
      document.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      body.style.position = prevBody.position;
      body.style.top = prevBody.top;
      body.style.left = prevBody.left;
      body.style.right = prevBody.right;
      body.style.width = prevBody.width;
      body.style.overflow = prevBody.overflow;
      body.style.touchAction = prevBody.touchAction;
      html.style.overflow = prevHtml.overflow;
      html.style.overscrollBehavior = prevHtml.overscrollBehavior;
      if (mainEl) mainEl.style.overflow = prevMainOverflow;
      window.scrollTo({
        top: drawerScrollYRef.current,
        behavior: 'instant' as ScrollBehavior,
      });
    };
  }, [mobileNavOpen]);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [wallpaperDialogOpen, setWallpaperDialogOpen] = useState(false);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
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

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        profileMenuRef.current?.contains(target) ||
        profileTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setProfileMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileMenuOpen(false);
        profileTriggerRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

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

  // === Sinkron sesi cloud lewat Supabase (jalan di HP juga) ===
  const importedCloudIdsRef = useRef<Set<string>>(new Set());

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

  // Tarik sesi pending dari Supabase.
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

  // === Sinkronisasi langsung Ekstensi Browser v2.0 (standalone video/manga/reading) ===
  const syncExtensionLogs = useCallback(async () => {
    if (!user || !logsLoadedRef.current || isSyncingExtensionRef.current) return;
    isSyncingExtensionRef.current = true;
    try {
      const claimed = await claimExtensionLogs();
      const isBlockedExtensionItem = (item: ExtensionPendingLog): boolean => {
        const title = String(item.title || '').trim();
        if (
          /(^\(\d+\)\s*Discord\b|\bDiscord\s*\||\|\s*Discord$|\bPhilia Tracker\b|\bSupabase\b|\bCloudflare\b|\bWhatsApp\b|\bGoogle Meet\b|\bChatGPT\b|\bClaude\b)/i.test(
            title
          )
        ) {
          return true;
        }
        if (item.url) {
          try {
            const host = new URL(item.url).hostname.toLowerCase();
            if (
              host === 'localhost' ||
              host === '127.0.0.1' ||
              /^(www\.)?google\.(com|co\.id|co\.jp)$/i.test(host) ||
              /(^|\.)(discord\.com|discordapp\.com|whatsapp\.com|telegram\.org|slack\.com|teams\.microsoft\.com|meet\.google\.com|zoom\.us|messenger\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|tiktok\.com|reddit\.com|github\.com|gitlab\.com|cloudflare\.com|supabase\.com|supabase\.co|vercel\.com|netlify\.com|mail\.google\.com|docs\.google\.com|drive\.google\.com|chatgpt\.com|openai\.com|claude\.ai|notion\.so|figma\.com|canva\.com|philiatracker\.my\.id)$/i.test(
                host
              )
            ) {
              return true;
            }
          } catch {
            // ignore invalid url
          }
        }
        return false;
      };

      const blockedIds: string[] = [];
      const fresh: ExtensionPendingLog[] = [];
      for (const item of claimed) {
        if (!item || !item.id || importedExtIdsRef.current.has(item.id)) continue;
        if (isBlockedExtensionItem(item)) {
          blockedIds.push(item.id);
          importedExtIdsRef.current.add(item.id);
          continue;
        }
        if (item.duration_minutes >= 1 || item.chars >= 50) {
          fresh.push(item);
        }
      }
      if (blockedIds.length > 0) {
        void ackExtensionLogs(blockedIds);
      }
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

        const existingAutoLog = logsRef.current.find(
          (l) =>
            l.logged_date === item.logged_date &&
            l.category === category &&
            l.title === item.title &&
            (l.notes ?? '').startsWith('Auto-tracked')
        );

        const prevThumb = extractThumbUrlFromNotes(existingAutoLog?.notes);
        const prevUrl = extractSourceUrlFromNotes(existingAutoLog?.notes);

        const notes = composeLogNotesWithMeta('Auto-tracked ekstensi browser', {
          appId: item.appId || 'browser',
          siteId: item.siteId || undefined,
          wordsRead: wordsRead > 0 ? wordsRead : undefined,
          pagesRead: pagesRead > 0 ? pagesRead : undefined,
          thumbUrl: item.thumbnailUrl || prevThumb || undefined,
          sourceUrl: item.url || prevUrl || undefined,
        });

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
      toast.success('Sesi tersimpan');
    }
  }, [syncExtensionLogs]);

  const handleResumeSession = useCallback((log: ImmersionLog) => {
    setResumeRequest({
      title: log.title,
      category: log.category,
      nonce: Date.now(),
    });
    setActiveTab('overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Discord Rich Presence fallback: Philia Tracker (auto-switches back when Reader closes)
  const trackerPresenceStartRef = useRef<number>(Date.now());
  useEffect(() => {
    if (!user) {
      clearTrackerPresence();
      return;
    }
    const live = extensionState?.liveSession;
    if (live && live.active && live.title?.trim()) {
      const site = (live.site || live.category || 'Immersion').trim();
      const catSite = `${live.category || ''} ${live.site || ''}`;
      const extActivityType =
        /anime|video|movie|youtube|netflix|twitch|bettermelon|samehadaku|bilibili/i.test(
          catSite
        )
          ? 3
          : /audio|spotify|podcast/i.test(catSite)
            ? 2
            : 0;
      const statusLabel = live.playing ? 'Playing' : 'Tracking';
      const coverUrl = sanitizeHttpsCoverUrl(live.thumbnailUrl || null);
      const cleanTitle = live.title.trim();
      publishTrackerPresence({
        active: true,
        appMode: 'tracker',
        activityType: extActivityType,
        title: cleanTitle,
        statusText: `Tracking ${site} · ${statusLabel}`,
        state: live.playing ? 'reading' : 'paused',
        startTimestamp: live.startedAt || trackerPresenceStartRef.current,
        largeText: cleanTitle,
        smallText: 'Philia Tracker',
        ...(coverUrl ? { coverUrl } : {}),
      });
      return;
    }

    const tabLabels: Record<DashboardTab, string> = {
      overview: 'Dashboard Overview',
      wrapped: 'Philia Wrapped',
      leaderboard: 'Leaderboard Komunitas',
      community: 'Log Komunitas',
      feed: 'Feed Komunitas',
      exercise: 'Latihan Bahasa',
      kaiwa: 'Kaiwa AI',
      profile: 'Profil Pelajar',
      library: 'Perpustakaan Novel',
      catalog: 'Katalog Media',
      stats: 'Statistik Immersion',
      goals: 'Target Immersion',
      achievements: 'Achievements',
      activity: 'Riwayat Aktivitas',
      messages: 'Pesan',
      devices: 'Devices & Integrasi',
      texthooker: 'Texthooker',
      watch: 'Video Immersion',
    };
    publishTrackerPresence({
      active: true,
      appMode: 'tracker',
      activityType: activeTab === 'kaiwa' ? 2 : 0,
      title: 'Philia Tracker',
      statusText: tabLabels[activeTab] || 'Tracking Immersion',
      state: 'reading',
      startTimestamp: trackerPresenceStartRef.current,
      smallText: 'Philia Tracker',
    });
  }, [user, activeTab, extensionState?.liveSession]);

  useEffect(() => () => {
    clearTrackerPresence();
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
      toast.success('Sesi tersimpan');
      const savedLog = data as ImmersionLog;
      void notifyDiscordSession({
        title: savedLog.title,
        category: savedLog.category,
        duration_minutes: savedLog.duration_minutes,
        cards_mined: savedLog.cards_mined,
        characters_read: savedLog.characters_read,
        notes: savedLog.notes,
        logged_date: savedLog.logged_date,
      });
      if (logForFeedRef.current) {
        logForFeedRef.current = false;
        setFeedSession({
          logId: savedLog.id,
          title: savedLog.title,
          category: savedLog.category,
          minutes: savedLog.duration_minutes,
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
        if (!silent) toast.success('Log Anki diperbarui');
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
        if (!silent) toast.success('Statistik Anki tersimpan');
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
        const ankiStats = await fetchAnkiTodayStats(
          settings.url,
          settings,
          settings.secondsPerReview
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
  }, [user, handleSyncAnkiToday]);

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

  const companionConnected = Boolean(extensionState?.ok);

  const renderDeltaBadge = (pct: number | null) => {
    if (pct === null) {
      return <span className="db-faint">Baru bulan ini</span>;
    }
    const positive = pct >= 0;
    return (
      <span className={positive ? 'db-delta-pos' : 'db-delta-neg'}>
        {positive ? '+' : '−'}
        {Math.abs(pct)}%{' '}
        <span className="font-normal" style={{ color: 'var(--db-ink-muted)' }}>
          vs bulan lalu
        </span>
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
    'leaderboard',
    'messages',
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
    <div
      data-dashboard-shell="true"
      data-app-surface="dashboard"
      className="philia-dashboard-shell min-h-screen app-bg-canvas"
    >
      <header className="db-header sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
        <div className="px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden db-icon-btn shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>

            <Link to="/" className="flex items-center gap-2.5 min-w-0 overflow-hidden">
              <PhiliaLogo className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" withShadow={false} />
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="db-brand-title font-extrabold text-base sm:text-lg tracking-tight leading-none whitespace-nowrap truncate">
                  <span style={{ color: 'var(--text-primary, var(--db-ink))' }}>Philia</span>{' '}
                  <span style={{ color: 'var(--accent, var(--db-accent))' }}>Tracker</span>
                </h1>
                <span className="hidden sm:inline db-brand-meta shrink-0">
                  · {profile?.target_language ?? 'Japanese'} {stats.stage.code}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openNewLogModal()}
              className="db-btn-primary"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{t('header.logSession')}</span>
              <span className="sm:hidden">{t('header.logShort')}</span>
            </button>

            <button
              ref={profileTriggerRef}
              type="button"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label="Menu profil dan pengaturan"
              className="db-profile-trigger shrink-0"
            >
              <UserAvatar
                name={ownExtProfile.full_name}
                avatarUrl={ownExtProfile.avatar_url}
                frame={ownExtProfile.avatar_frame}
                sizeClass="w-7 h-7"
                ringClass="border border-slate-300/60 dark:border-white/15"
              />
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  profileMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      {profileMenuOpen &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[65]"
              onClick={() => setProfileMenuOpen(false)}
              aria-hidden="true"
            />
            <div
              ref={profileMenuRef}
              role="menu"
              aria-label="Menu profil"
              data-app-surface="dashboard-portal"
              className="db-profile-menu fixed top-[calc(3.75rem+env(safe-area-inset-top))] right-3 sm:right-6 z-[70] w-[min(18.5rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-4.75rem)] overflow-y-auto p-1.5"
            >
              <div className="px-2.5 py-2 space-y-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    name={ownExtProfile.full_name}
                    avatarUrl={ownExtProfile.avatar_url}
                    frame={ownExtProfile.avatar_frame}
                    sizeClass="w-9 h-9"
                    textSizeClass="text-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      className="text-[13px] font-semibold truncate"
                      style={{ color: 'var(--db-ink)' }}
                    >
                      {ownExtProfile.full_name}
                    </div>
                    <div
                      className="text-[12px] truncate"
                      style={{ color: 'var(--db-ink-muted)' }}
                    >
                      {profile?.target_language ?? 'Japanese'} · {stats.stage.label}
                    </div>
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-2 text-[12px]"
                  style={{ color: 'var(--db-ink-muted)' }}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className="db-status-dot" />
                    <span>{t('header.cloudSynced')}</span>
                  </span>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setActiveTab('leaderboard');
                    }}
                    className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                    style={{ color: 'var(--db-ink)' }}
                  >
                    <Trophy className="w-3 h-3" style={{ color: 'var(--db-accent)' }} />
                    <span>#{myLeaderboardRank}</span>
                  </button>
                </div>
              </div>

              <div className="db-nav-divider my-1" />

              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setInspectedMemberId(null);
                    setActiveTab('profile');
                  }}
                  className="db-menu-row"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <User className="w-4 h-4" style={{ color: 'var(--db-ink-muted)' }} />
                    <span>Profil Saya</span>
                  </span>
                </button>
                <Link
                  to="/settings"
                  role="menuitem"
                  onClick={() => setProfileMenuOpen(false)}
                  className="db-menu-row"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Settings className="w-4 h-4" style={{ color: 'var(--db-ink-muted)' }} />
                    <span>Pengaturan</span>
                  </span>
                </Link>
              </div>

              <div className="db-nav-divider my-1" />

              <div className="space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleToggleDarkGlassTheme()}
                  className="db-menu-row"
                >
                  <span className="inline-flex items-center gap-2.5">
                    {isDarkTheme ? (
                      <Moon className="w-4 h-4" style={{ color: 'var(--db-ink-muted)' }} />
                    ) : (
                      <Sun className="w-4 h-4" style={{ color: 'var(--db-ink-muted)' }} />
                    )}
                    <span>
                      {isDarkTheme ? t('header.darkTheme') : t('header.lightTheme')}
                    </span>
                  </span>
                  <span className="text-[12px]" style={{ color: 'var(--db-ink-muted)' }}>
                    Ubah
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setWallpaperDialogOpen(true);
                  }}
                  className="db-menu-row"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Palette className="w-4 h-4" style={{ color: 'var(--db-ink-muted)' }} />
                    <span>Tema &amp; Wallpaper</span>
                  </span>
                </button>

                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                  <span
                    className="text-[13px] font-medium"
                    style={{ color: 'var(--db-ink)' }}
                  >
                    Bahasa
                  </span>
                  <div className="inline-flex items-center gap-0.5" role="group" aria-label="Bahasa">
                    {LANGUAGES.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={lang === item.id}
                        onClick={() => setLang(item.id as Language)}
                        className="db-lang-btn"
                      >
                        {item.short}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="db-nav-divider my-1" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileMenuOpen(false);
                  void signOut();
                }}
                className="db-menu-row db-menu-row-danger"
              >
                <span className="inline-flex items-center gap-2.5">
                  <LogOut className="w-4 h-4" />
                  <span>Keluar</span>
                </span>
              </button>
            </div>
          </>,
          document.body
        )}

      <WallpaperCustomizerDialog
        open={wallpaperDialogOpen}
        onClose={() => setWallpaperDialogOpen(false)}
      />

      <div className="db-shell-body flex items-start">
        <LeftSidebarNavigation
          activeTab={activeTab}
          onSelectTab={(t) => setActiveTab(t)}
          companionConnected={companionConnected}
          unreadMessages={unreadMessages}
          onOpenCommandPalette={() => setShortcutsModalOpen(true)}
          onQuickLog={() => openNewLogModal()}
          onOpenGuide={() => setGuideOpen(true)}
        />

        <main ref={mainScrollRef} className="db-shell-main flex-1 min-w-0 overflow-x-hidden max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-7 pb-6 lg:pb-10 space-y-5 sm:space-y-6">
        <Suspense fallback={<TabLoadingFallback />}>
        {loadingLogs ? (
          <div className="grid sm:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="card-pro h-40 animate-pulse" />
            ))}
          </div>
        ) : activeTab === 'overview' ? (
          <div key="tab-overview" className="db-page animate-tab-in">
            {/* Clean page header (no duplicate primary button — + Catat Sesi lives in header) */}
            <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <div className="db-label">{t('dashboard.summary')}</div>
                <h2 className="db-page-title mt-0.5">
                  {profile?.full_name || user?.email || 'Learner'}
                </h2>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="db-btn-secondary hidden md:inline-flex"
                >
                  <Library className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Library
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('catalog')}
                  className="db-btn-secondary hidden md:inline-flex"
                >
                  <Compass className="w-3.5 h-3.5" strokeWidth={1.5} />
                  Katalog
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('devices')}
                  className="db-btn-secondary"
                >
                  <span
                    className="db-status-dot"
                    style={
                      !companionConnected
                        ? { backgroundColor: 'var(--db-ink-faint)' }
                        : undefined
                    }
                  />
                  {companionConnected ? 'PC terhubung' : 'Perangkat'}
                </button>
              </div>
            </section>

            {/* Slim flat Wrapped strip (no outer box card, no truncated text) */}
            <section
              data-testid="overview-wrapped-banner"
              className="py-3 border-y flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--border-subtle, #333537)' }}
            >
              <div className="min-w-0">
                <div
                  className="text-sm font-medium"
                  style={{ color: 'var(--text-primary, #e3e3e3)' }}
                >
                  Philia Wrapped {new Date().getFullYear()}
                </div>
                <div
                  className="text-xs"
                  style={{ color: 'var(--text-muted, #9aa0a6)' }}
                >
                  Kilas balik immersion tahun ini.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('wrapped')}
                style={{ color: 'var(--accent, #a8c7fa)' }}
                className="text-xs font-medium px-3 py-1.5 rounded-lg hover:bg-[var(--bg-elevated,#282a2c)] transition shrink-0 cursor-pointer"
              >
                Buka
              </button>
            </section>

            {/* Live Session */}
            <LiveSessionCard
              logs={logs}
              userId={user?.id ?? ''}
              onSaved={() => setLogsVersion((v) => v + 1)}
              extensionLive={
                extensionState?.ok ? extensionState.liveSession : null
              }
              companionStatus={null}
              onFlushExtension={handleFlushExtension}
              onOpenTexthooker={() => setActiveTab('texthooker')}
              onOpenDevices={() => setActiveTab('devices')}
              resumeRequest={resumeRequest}
            />

            {/* Flat EXP progress row (zero gradient L{level} box) */}
            <section className="flex flex-col sm:flex-row sm:items-center gap-3 pb-1">
              <div className="flex items-baseline gap-2 shrink-0 flex-wrap">
                <span
                  className="text-sm font-semibold tabular-nums"
                  style={{ color: 'var(--db-ink)' }}
                >
                  Level {levelInfo.level}
                </span>
                <span className="db-muted">{displayXpInfo.title}</span>
                {developerAccount && <span className="db-faint">· DEV</span>}
                <span className="db-faint tabular-nums">
                  · {levelInfo.xp.toLocaleString('id-ID')} EXP
                </span>
              </div>
              <div className="flex-1 min-w-0 flex items-center gap-3">
                <div className="db-progress-track flex-1" style={{ height: '4px' }}>
                  <div
                    className="db-progress-fill"
                    style={{ width: `${levelInfo.progressPct}%` }}
                  />
                </div>
                <span className="db-faint tabular-nums shrink-0">
                  {levelInfo.level >= 100
                    ? 'Maks'
                    : `${levelInfo.currentLevelXp}/${levelInfo.nextLevelXp}`}
                </span>
              </div>
              <button
                type="button"
                disabled={unclaimedLogs.length === 0}
                onClick={() => setClaimModalOpen(true)}
                className="db-btn-secondary shrink-0 self-start sm:self-center"
              >
                {unclaimedLogs.length > 0
                  ? `Klaim EXP (${unclaimedLogs.length})`
                  : 'EXP diklaim'}
              </button>
            </section>

            {/* Unified Stripe/Linear KPI Strip + Distribusi Input */}
            <section className="space-y-4">
              <div className="db-stat-strip db-stat-strip-cols-3">
                <div className="db-stat-cell space-y-2">
                  <div className="db-label">{t('dashboard.targetToday')}</div>
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <div className="db-metric-lg">
                      {stats.todayMinutes}{' '}
                      <span
                        className="text-sm font-normal"
                        style={{ color: 'var(--db-ink-muted)' }}
                      >
                        / {stats.dailyGoal} mnt
                      </span>
                    </div>
                    <span className="db-muted tabular-nums">
                      {stats.dailyProgress}%
                    </span>
                  </div>
                  <div className="db-progress-track" style={{ height: '4px' }}>
                    <div
                      className="db-progress-fill"
                      style={{ width: `${stats.dailyProgress}%` }}
                    />
                  </div>
                  <div className="db-muted tabular-nums">
                    Milestone {stats.milestone.nextMilestone}j ·{' '}
                    {Math.round(stats.milestone.progress)}%
                  </div>
                </div>

                <div className="db-stat-cell space-y-2">
                  <div className="db-label">{t('dashboard.streakAccum')}</div>
                  <div className="db-metric-lg">
                    {stats.streak}{' '}
                    <span
                      className="text-sm font-normal"
                      style={{ color: 'var(--db-ink-muted)' }}
                    >
                      hari
                    </span>
                  </div>
                  <div className="db-muted tabular-nums">
                    {t('dashboard.bestStreak', { days: stats.longestStreak })} ·{' '}
                    {stats.totalHours.toFixed(1)} jam · {stats.totalCards} kartu
                  </div>
                </div>

                <div className="db-stat-cell space-y-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="db-label">Level bahasa</span>
                    <span className="db-muted tabular-nums">
                      {stats.totalHours.toFixed(1)} / {stats.stage.nextTargetHours}j
                    </span>
                  </div>
                  <div className="db-metric-md">{stats.stage.label}</div>
                  <div className="db-progress-track" style={{ height: '4px' }}>
                    <div
                      className="db-progress-fill"
                      style={{ width: `${stats.stage.progressPct}%` }}
                    />
                  </div>
                  <div className="db-segmented flex-wrap">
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
                            data-active={selected ? 'true' : 'false'}
                            onClick={() => void handleQuickChangeJlptLevel(lvl)}
                            className="db-segmented-item tabular-nums"
                          >
                            {lvl}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>

              {/* Clean 1-line Distribusi Input bar (zero sub-cards) */}
              <div className="space-y-2">
                <div className="db-progress-track flex" style={{ height: '4px' }}>
                  {stats.balance.listeningPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${stats.balance.listeningPct}%`,
                        backgroundColor: 'var(--db-accent)',
                      }}
                    />
                  )}
                  {stats.balance.readingPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${stats.balance.readingPct}%`,
                        backgroundColor: '#71717a',
                      }}
                    />
                  )}
                  {stats.balance.studyPct > 0 && (
                    <div
                      className="h-full"
                      style={{
                        width: `${stats.balance.studyPct}%`,
                        backgroundColor: '#a1a1aa',
                      }}
                    />
                  )}
                </div>
                <div className="db-muted tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span>
                    Listening {formatCompactHours(stats.balance.listeningMin)} ({stats.balance.listeningPct}%)
                  </span>
                  <span>·</span>
                  <span>
                    Reading {formatCompactHours(stats.balance.readingMin)} ({stats.balance.readingPct}%)
                  </span>
                  <span>·</span>
                  <span>
                    Anki/Study {formatCompactHours(stats.balance.studyMin)} ({stats.balance.studyPct}%)
                  </span>
                  <span>·</span>
                  <span>
                    Rasio L/R {stats.balance.inputListeningPct}% / {stats.balance.inputReadingPct}%
                  </span>
                </div>
              </div>
            </section>

            {/* Ringkasan bulan ini — flat 3-col strip */}
            <section className="db-section space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                <h3 className="db-section-title">Ringkasan bulan ini</h3>
                <span className="db-muted tabular-nums">
                  Rasio input L : R ={' '}
                  <strong style={{ color: 'var(--db-ink)' }}>
                    {stats.balance.ratioLabel}
                  </strong>
                </span>
              </div>

              <div className="db-stat-strip db-stat-strip-cols-3">
                <div className="db-stat-cell space-y-1">
                  <div className="db-label">Reading</div>
                  <div className="db-metric-md">
                    {(stats.monthly.thisMonth.readingMin / 60).toFixed(1)} jam
                  </div>
                  <div>{renderDeltaBadge(stats.monthly.deltas.readingPct)}</div>
                </div>

                <div className="db-stat-cell space-y-1">
                  <div className="db-label">Listening</div>
                  <div className="db-metric-md">
                    {(stats.monthly.thisMonth.listeningMin / 60).toFixed(1)} jam
                  </div>
                  <div>{renderDeltaBadge(stats.monthly.deltas.listeningPct)}</div>
                </div>

                <div className="db-stat-cell space-y-1">
                  <div className="db-label">{t('dashboard.totalMonth')}</div>
                  <div className="db-metric-md">
                    {(stats.monthly.thisMonth.totalMin / 60).toFixed(1)} jam
                  </div>
                  <div>{renderDeltaBadge(stats.monthly.deltas.totalPct)}</div>
                </div>
              </div>
            </section>

            <AniListSyncCard
              logs={logs}
              userId={user?.id ?? ''}
              onSaved={() => setLogsVersion((v) => v + 1)}
            />

            {stats.recentMedia.length > 0 && (
              <section className="db-section space-y-3">
                <div>
                  <h3 className="db-section-title">Media yang sedang diikuti</h3>
                  <p className="db-muted mt-0.5">
                    Pilih media terakhir untuk langsung mencatat sesi lanjutan.
                  </p>
                </div>

                <div className="db-ledger-list">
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
                        className="db-ledger-item"
                      >
                        <div className="db-ledger-row flex-wrap sm:flex-nowrap">
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <MediaCover
                              title={media.title}
                              category={media.category}
                              className="w-9 h-12 rounded-[6px] shrink-0"
                            />
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div
                                className="text-sm font-semibold truncate"
                                style={{ color: 'var(--db-ink)' }}
                              >
                                {media.title}
                              </div>
                              <div className="db-muted tabular-nums truncate">
                                {meta.shortLabel} · {(media.totalMinutes / 60).toFixed(1)} jam · {media.sessions} sesi
                                {media.totalCards > 0
                                  ? ` · +${media.totalCards} kartu`
                                  : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 pl-12 sm:pl-0">
                            {mediaDest && (
                              <button
                                type="button"
                                onClick={() => {
                                  setInitialCatalogTitle(media.title);
                                  setActiveTab('catalog');
                                }}
                                title="Buka detail & timeline"
                                className="db-btn-text"
                              >
                                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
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
                              className="db-btn-secondary"
                            >
                              + Log
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <ActivityHeatmap logs={logs} dailyGoal={stats.dailyGoal} />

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
          <div key="tab-leaderboard" className="db-page animate-tab-in">
            {/* Clean Page Header (no card, no blue trophy icon box) */}
            <section className="space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div>
                  <h2 className="db-page-title">{t('leaderboard.title')}</h2>
                  <p className="db-muted mt-1 tabular-nums">
                    Posisi Anda{' '}
                    <strong style={{ color: 'var(--db-ink)' }}>
                      #{myLeaderboardRank}
                    </strong>{' '}
                    dari {rankedLeaderboard.length} ·{' '}
                    {t('leaderboard.subtitle', { count: rankedLeaderboard.length })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedMemberId(null);
                      setActiveTab('profile');
                    }}
                    className="db-btn-outline"
                  >
                    {t('leaderboard.editProfile')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('community')}
                    className="db-btn-outline"
                  >
                    Log Komunitas
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshLeaderboard()}
                    disabled={loadingLeaderboard}
                    title="Muat ulang peringkat terbaru dari database"
                    className="db-btn-outline"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingLeaderboard ? 'animate-spin' : ''}`}
                    />
                    <span>Refresh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAstraModalOpen(true)}
                    className="db-btn-text pl-1"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{t('leaderboard.connect')}</span>
                  </button>
                </div>
              </div>

              {/* Clean Underline Platform Tabs */}
              <div className="db-tabs">
                {(
                  [
                    { id: 'immersion', label: 'Philia Tracker' },
                    { id: 'reading', label: 'Reading' },
                    { id: 'anki', label: 'Anki' },
                    { id: 'astra', label: 'astraJLPT · Philia Space' },
                    { id: 'combined', label: 'Gabungan' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    data-active={leaderboardView === item.id ? 'true' : 'false'}
                    onClick={() => setLeaderboardView(item.id)}
                    className="db-tab"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>

            {leaderboardView === 'astra' && <AstraLiveLeaderboard />}

            {leaderboardView === 'reading' && (
              <section className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="db-section-title">Leaderboard Reading</h3>
                    <p className="db-muted mt-0.5">
                      Diurutkan dari total waktu baca (novel, light novel, manga).
                    </p>
                  </div>
                  <span className="db-muted tabular-nums">
                    {readingLeaderboard.length} pembaca
                  </span>
                </div>

                {readingLeaderboard.length === 0 ? (
                  <div className="db-ledger-list py-10 text-center">
                    <p className="db-muted">
                      Belum ada data membaca. Catat sesi reading atau impor progress
                      Yatsu untuk masuk peringkat.
                    </p>
                  </div>
                ) : (
                  <div className="db-ledger-list">
                    {readingLeaderboard.map((entry, idx) => {
                      const isSelf = entry.id === user?.id;
                      const minutes = entry.readingMinutes;
                      const timeLabel =
                        minutes >= 60
                          ? `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} mnt` : ''}`
                          : `${Math.round(minutes)} mnt`;
                      return (
                        <div key={entry.id} className="db-ledger-item">
                          <div
                            className="db-ledger-row"
                            data-self={isSelf ? 'true' : undefined}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span
                                className="w-7 text-xs font-semibold tabular-nums shrink-0"
                                style={{
                                  color:
                                    idx === 0
                                      ? 'var(--db-accent)'
                                      : 'var(--db-ink-muted)',
                                }}
                              >
                                #{idx + 1}
                              </span>
                              <UserAvatar
                                name={entry.full_name || entry.username || 'Pembaca'}
                                avatarUrl={entry.avatar_url || undefined}
                                sizeClass="w-9 h-9"
                                textSizeClass="text-xs"
                                ringClass=""
                                roundedClass="rounded-lg"
                              />
                              <div className="min-w-0 flex-1">
                                <div
                                  className="text-sm font-semibold truncate"
                                  style={{ color: 'var(--db-ink)' }}
                                >
                                  {entry.full_name || entry.username || 'Pengguna'}
                                  {isSelf && (
                                    <span
                                      className="font-normal text-xs ml-1.5"
                                      style={{ color: 'var(--db-ink-muted)' }}
                                    >
                                      · Anda
                                    </span>
                                  )}
                                </div>
                                <div className="db-muted truncate tabular-nums">
                                  @{entry.username || 'learner'} · {entry.readingDays}{' '}
                                  hari · {entry.readingSessions} sesi
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className="text-sm font-semibold"
                                style={{ color: 'var(--db-ink)' }}
                              >
                                {timeLabel}
                              </div>
                              <div className="db-muted">
                                {entry.readingChars.toLocaleString('id-ID')} kar
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {leaderboardView === 'anki' && (
              <section className="space-y-4">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="db-section-title">Leaderboard Anki</h3>
                    <p className="db-muted mt-0.5">
                      Diurutkan dari jumlah kartu yang ditambang atau direview.
                    </p>
                  </div>
                  <span className="db-muted tabular-nums">
                    {ankiLeaderboard.length} pengguna
                  </span>
                </div>

                {ankiLeaderboard.length === 0 ? (
                  <div className="db-ledger-list py-10 text-center">
                    <p className="db-muted">
                      Belum ada data Anki. Catat sesi Study dengan kartu atau aktifkan
                      sinkronisasi AnkiConnect.
                    </p>
                  </div>
                ) : (
                  <div className="db-ledger-list">
                    {ankiLeaderboard.map((entry, idx) => {
                      const isSelf = entry.id === user?.id;
                      return (
                        <div key={entry.id} className="db-ledger-item">
                          <div
                            className="db-ledger-row"
                            data-self={isSelf ? 'true' : undefined}
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span
                                className="w-7 text-xs font-semibold tabular-nums shrink-0"
                                style={{
                                  color:
                                    idx === 0
                                      ? 'var(--db-accent)'
                                      : 'var(--db-ink-muted)',
                                }}
                              >
                                #{idx + 1}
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
                                <div
                                  className="text-sm font-semibold truncate"
                                  style={{ color: 'var(--db-ink)' }}
                                >
                                  {entry.full_name || entry.username || 'Pengguna'}
                                  {isSelf && (
                                    <span
                                      className="font-normal text-xs ml-1.5"
                                      style={{ color: 'var(--db-ink-muted)' }}
                                    >
                                      · Anda
                                    </span>
                                  )}
                                </div>
                                <div className="db-muted truncate tabular-nums">
                                  @{entry.username || 'learner'} · {entry.ankiSessions}{' '}
                                  sesi · {entry.ankiDays} hari
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className="text-sm font-semibold"
                                style={{ color: 'var(--db-ink)' }}
                              >
                                +{entry.ankiCards.toLocaleString('id-ID')} kartu
                              </div>
                              <div className="db-muted">
                                {Math.round(entry.ankiMinutes / 60)} jam
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Philia Tracker native leaderboard */}
            {leaderboardView === 'immersion' ||
            leaderboardView === 'combined' ? (
              <>
                {/* Top 3 Editorial Strip (click directly to open profile) */}
                {rankedLeaderboard.length > 0 && (
                  <section className="db-stat-strip db-stat-strip-cols-3">
                    {rankedLeaderboard.slice(0, 3).map((member, idx) => (
                      <button
                        key={`podium-${member.id}`}
                        type="button"
                        onClick={() => {
                          setInspectedMemberId(member.isSelf ? null : member.id);
                          setActiveTab('profile');
                        }}
                        className="db-stat-cell text-left flex flex-col justify-between gap-3 cursor-pointer hover:opacity-80 transition-opacity"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="text-xs font-semibold tabular-nums shrink-0 w-5"
                            style={{
                              color:
                                idx === 0
                                  ? 'var(--db-accent)'
                                  : 'var(--db-ink-muted)',
                            }}
                          >
                            0{idx + 1}
                          </span>
                          <UserAvatar
                            name={member.name}
                            avatarUrl={member.avatarUrl}
                            frame={memberFrames[member.id] ?? null}
                            sizeClass="w-10 h-10"
                            textSizeClass="text-sm"
                            ringClass="border border-slate-300/60 dark:border-white/15"
                          />
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-sm font-semibold truncate"
                              style={{ color: 'var(--db-ink)' }}
                            >
                              {member.name}
                              {member.isSelf && (
                                <span
                                  className="font-normal text-xs ml-1.5"
                                  style={{ color: 'var(--db-ink-muted)' }}
                                >
                                  · Anda
                                </span>
                              )}
                            </div>
                            <div className="db-muted truncate">
                              @{member.username || 'learner'} ·{' '}
                              {member.stageCode || 'N5'}
                            </div>
                          </div>
                        </div>

                        <div className="pl-8 space-y-0.5 tabular-nums">
                          <div className="db-metric-md">
                            {member.totalHours.toLocaleString('id-ID')}{' '}
                            <span
                              className="text-xs font-normal"
                              style={{ color: 'var(--db-ink-muted)' }}
                            >
                              jam
                            </span>
                          </div>
                          <div className="db-muted truncate">
                            {member.totalSessions ?? 0} sesi · {member.streak} hari
                            streak
                          </div>
                        </div>
                      </button>
                    ))}
                  </section>
                )}

                {/* Full Ranked Ledger Table */}
                <section className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <h3 className="db-section-title">
                      {t('leaderboard.allRanks', {
                        count: rankedLeaderboard.length,
                      })}
                    </h3>
                    <span className="db-muted">{t('leaderboard.sortBy')}</span>
                  </div>

                  {loadingLeaderboard && communityMembers.length === 0 ? (
                    <div className="db-ledger-list">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="db-ledger-item py-4 animate-pulse"
                        >
                          <div
                            className="h-9 rounded-[6px]"
                            style={{ backgroundColor: 'var(--db-surface-subtle)' }}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="db-ledger-list">
                      {rankedLeaderboard.map((member, idx) => (
                        <div key={member.id} className="db-ledger-item">
                          <button
                            type="button"
                            onClick={() => {
                              setInspectedMemberId(
                                member.isSelf ? null : member.id
                              );
                              setActiveTab('profile');
                            }}
                            data-self={member.isSelf ? 'true' : undefined}
                            className="db-ledger-row w-full text-left cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <span
                                className="w-8 text-xs font-semibold tabular-nums shrink-0"
                                style={{
                                  color:
                                    idx === 0 || member.isSelf
                                      ? 'var(--db-accent)'
                                      : 'var(--db-ink-muted)',
                                }}
                              >
                                #{idx + 1}
                              </span>
                              <UserAvatar
                                name={member.name}
                                avatarUrl={member.avatarUrl}
                                frame={memberFrames[member.id] ?? null}
                                sizeClass="w-9 h-9"
                                textSizeClass="text-xs"
                              />
                              <div className="min-w-0 flex-1">
                                <div
                                  className="text-sm font-semibold truncate"
                                  style={{ color: 'var(--db-ink)' }}
                                >
                                  {member.name}
                                  {member.isSelf && (
                                    <span
                                      className="font-normal text-xs ml-1.5"
                                      style={{ color: 'var(--db-ink-muted)' }}
                                    >
                                      · Anda
                                    </span>
                                  )}
                                  <span
                                    className="font-normal text-xs ml-1.5"
                                    style={{ color: 'var(--db-ink-muted)' }}
                                  >
                                    · {member.stageCode || 'N5'}
                                  </span>
                                </div>
                                <div className="db-muted truncate tabular-nums">
                                  {member.rankTitle} · {member.favoriteMedia} ·{' '}
                                  {member.totalSessions ?? 0} sesi
                                </div>
                              </div>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className="text-sm font-semibold"
                                style={{ color: 'var(--db-ink)' }}
                              >
                                {member.totalHours.toLocaleString('id-ID')} jam
                              </div>
                              <div className="db-muted">{member.streak}h</div>
                            </div>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : null}

            {leaderboardView === 'combined' && <AstraLiveLeaderboard />}
          </div>
        ) : activeTab === 'community' ? (
          <div key="tab-community" className="db-page animate-tab-in">
            <section className="flex items-baseline justify-between gap-3 flex-wrap">
              <div>
                <h2 className="db-page-title">Log komunitas</h2>
                <p className="db-muted mt-0.5">
                  Sesi immersion terbaru dari semua pelajar Philia.
                </p>
              </div>
              <span className="db-muted tabular-nums">
                {communityFeed.length} sesi
              </span>
            </section>

            {communityFeed.length === 0 ? (
              <div className="db-ledger-list py-10 text-center">
                <p className="db-muted">
                  Belum ada sesi komunitas. Catat sesi pertamamu di Overview — nanti muncul di sini.
                </p>
              </div>
            ) : (
              <section className="space-y-2">
                <div className="db-ledger-list">
                  {communityFeed.map((item) => (
                    <div key={item.id} className="db-ledger-item">
                      <div className="db-community-row">
                        <MediaCover
                          title={item.title}
                          category={item.category}
                          source={
                            ownLogNotesById.get(item.id) ||
                            ownLogSourceById.get(item.id)
                          }
                          className="w-12 h-12 rounded-md shrink-0 object-cover"
                        />
                        <div className="flex-1 min-w-0 text-left space-y-1">
                          <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 min-w-0">
                            <UserAvatar
                              name={item.userName}
                              avatarUrl={item.avatarUrl}
                              sizeClass="w-5 h-5 shrink-0"
                              textSizeClass="text-[9px]"
                            />
                            <span
                              className="text-xs font-semibold truncate"
                              style={{ color: 'var(--db-ink)' }}
                            >
                              {item.userName}
                            </span>
                            {item.username && (
                              <span className="db-faint truncate">
                                @{item.username}
                              </span>
                            )}
                            <span className="db-faint" aria-hidden="true">·</span>
                            <span className="db-faint tabular-nums shrink-0">
                              {item.timeAgo}
                            </span>
                          </div>
                          <div
                            className="text-xs sm:text-sm leading-snug text-left break-words"
                            style={{ color: 'var(--db-ink-muted)' }}
                          >
                            {item.action}{' '}
                            <span className="font-semibold" style={{ color: 'var(--db-ink)' }}>
                              {item.title}
                            </span>
                          </div>
                          <FeedEngagement
                            logId={item.id}
                            currentUserId={user?.id}
                            durationLabel={`+${item.minutes} mnt`}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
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
            {!catalogDetailOpen && !searchParams.get('media') && (
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-[var(--db-ink)] app-canvas-title">
                    Katalog {CATALOG_TOTAL.toLocaleString('id-ID')}+ Media
                  </h2>
                  <p className="text-xs text-[var(--db-ink-muted)] app-canvas-subtitle mt-0.5">
                    Anime, novel, manga, visual novel, game, drama, YouTube, dan podcast Jepang.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className="lg:hidden px-3 py-1.5 rounded-lg bg-[var(--db-surface)] border border-[var(--db-border)] text-xs font-medium text-[var(--db-ink)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  ← Overview
                </button>
              </div>
            )}
            <MediaCatalogBrowser
              defaultSection="Semua"
              pageSize={12}
              initialSelectedTitle={initialCatalogTitle}
              onClearInitialSelected={() => setInitialCatalogTitle(null)}
              onBackToOverview={() => setActiveTab('overview')}
              onOpenLibrary={() => setActiveTab('library')}
              onDetailChange={setCatalogDetailOpen}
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
            <DevicesSection onSyncAnkiToday={handleSyncAnkiToday} />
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

      {/* MOBILE BOTTOM NAVIGATION BAR (flex sibling locked at bottom on <1024px) */}
      <nav
        data-mobile-bottom-nav="true"
        aria-label="Navigasi Cepat HP"
        className="db-mobile-bottom-nav lg:hidden shrink-0 z-30 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14 px-1">
          {(
            [
              { id: 'overview', label: t('nav.overview'), icon: LayoutDashboard },
              { id: 'watch', label: 'Video', icon: Clapperboard },
              { id: 'library', label: t('nav.library'), icon: Library },
              { id: 'catalog', label: t('nav.catalog'), icon: Compass },
            ] as const
          ).map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-active={active ? 'true' : 'false'}
                onClick={() => handleMobileSelectTab(item.id)}
                className="db-mobile-tab"
              >
                <item.icon className="w-4 h-4" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            data-active={mobileNavOpen || isMoreTabActive ? 'true' : 'false'}
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="db-mobile-tab"
          >
            <span className="relative inline-flex">
              <Menu className="w-4 h-4" />
              {unreadMessages > 0 && (
                <span
                  className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full"
                  style={{ backgroundColor: 'var(--db-accent)' }}
                />
              )}
            </span>
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {/* MOBILE SLIDE-OVER NAVIGATION DRAWER (GPU-only transform + strict iOS scroll lock) */}
      {createPortal(
        <div
          data-open={mobileNavOpen ? 'true' : 'false'}
          aria-hidden={!mobileNavOpen}
          className="db-mobile-drawer-root lg:hidden fixed inset-0 z-[120] flex"
        >
          <div
            className="db-mobile-drawer-backdrop fixed inset-0 bg-[var(--bg-page,#131314)]/60"
            onClick={() => setMobileNavOpen(false)}
            onTouchMove={(e) => e.preventDefault()}
          />
          <div
            data-mobile-drawer="true"
            data-app-surface="dashboard-portal"
            onTouchStart={(e) => {
              if (e.touches.length > 0) {
                drawerTouchRef.current = {
                  x: e.touches[0].clientX,
                  y: e.touches[0].clientY,
                };
              }
            }}
            onTouchEnd={(e) => {
              const start = drawerTouchRef.current;
              drawerTouchRef.current = null;
              if (!start || !e.changedTouches.length) return;
              const dx = e.changedTouches[0].clientX - start.x;
              const dy = e.changedTouches[0].clientY - start.y;
              if (dx < -55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                setMobileNavOpen(false);
              }
            }}
            className="db-mobile-drawer relative z-10 w-[280px] max-w-[85vw] h-[100dvh] flex flex-col justify-between pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
          >
            <div className="flex flex-col min-h-0 flex-1">
              {/* User Header */}
              <div
                className="px-4 py-3 flex items-center justify-between gap-2"
                style={{ borderBottom: '1px solid var(--db-border)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setInspectedMemberId(null);
                    handleMobileSelectTab('profile');
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                >
                  <UserAvatar
                    name={ownExtProfile.full_name}
                    avatarUrl={ownExtProfile.avatar_url}
                    frame={ownExtProfile.avatar_frame}
                    sizeClass="w-9 h-9"
                    textSizeClass="text-xs"
                  />
                  <div className="min-w-0">
                    <div
                      className="text-[13px] font-semibold truncate"
                      style={{ color: 'var(--db-ink)' }}
                    >
                      {ownExtProfile.full_name}
                    </div>
                    <div
                      className="flex items-center gap-1.5 text-[12px]"
                      style={{ color: 'var(--db-ink-muted)' }}
                    >
                      <span>{stats.stage.code}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <span className="db-status-dot" />
                        <span>Cloud</span>
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Tutup menu"
                  className="db-icon-btn shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 4 Ordered Groups (matches Desktop Sidebar) */}
              <div
                data-mobile-drawer-scroll="true"
                className="db-mobile-drawer-scroll px-2.5 py-3 overflow-y-auto flex-1 space-y-4"
              >
                {DASHBOARD_NAV_GROUPS.map((group) => (
                  <div key={group.id}>
                    <div className="db-nav-group-label">{group.label}</div>
                    <div className="space-y-0.5">
                      {group.items.map((item) => {
                        const active = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            data-active={active ? 'true' : 'false'}
                            aria-current={active ? 'page' : undefined}
                            onClick={() => handleMobileSelectTab(item.id)}
                            className="db-nav-item"
                          >
                            <span className="inline-flex items-center gap-2.5 min-w-0">
                              <item.icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.id === 'messages' && unreadMessages > 0 && (
                              <span className="db-nav-badge shrink-0">
                                {unreadMessages > 99 ? '99+' : unreadMessages}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Drawer Footer Utilities */}
            <div
              className="px-2.5 py-2.5 space-y-0.5 shrink-0"
              style={{ borderTop: '1px solid var(--db-border)' }}
            >
              <button
                type="button"
                data-active={activeTab === 'devices' ? 'true' : 'false'}
                onClick={() => handleMobileSelectTab('devices')}
                className="db-nav-item"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MonitorSmartphone className="w-4 h-4 shrink-0" />
                  <span>Devices</span>
                </span>
                {companionConnected && <span className="db-status-dot" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setGuideOpen(true);
                }}
                className="db-nav-item"
              >
                <span className="inline-flex items-center gap-2.5">
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>Panduan Web</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setShortcutsModalOpen(true);
                }}
                className="db-nav-item"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Search className="w-4 h-4 shrink-0" />
                  <span>Cari cepat</span>
                </span>
                <span className="db-kbd">Ctrl K</span>
              </button>
              <div className="db-nav-divider my-1.5" />
              <div className="flex items-center gap-1">
                <Link
                  to="/"
                  onClick={() => setMobileNavOpen(false)}
                  className="db-nav-item flex-1 !justify-center"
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
                  className="db-nav-item flex-1 !justify-center"
                  style={{ color: 'var(--db-danger)' }}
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
