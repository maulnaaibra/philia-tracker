import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  MapPin,
  MessageSquare,
  Palette,
  Plus,
  Save,
  Share2,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Users,
  X,
  Ban,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useCatalog } from '../lib/catalogLoader';
import {
  compressImageToDataUrl,
  DEFAULT_APPEARANCE,
  loadAppearanceSettings,
  saveAppearanceSettings,
  subscribeAppearanceChanges,
  type AppearanceSettings,
} from '../lib/appearance';
import { getCatalogMediaDestinations, getPhiliaReaderUrl } from '../lib/mediaLinks';
import {
  formatSocialDisplayValue,
  getSocialPlatformMeta,
  sanitizeSocialLinks,
  SOCIAL_PLATFORMS,
  type ProfileSocialLink,
  type SocialPlatformId,
} from '../lib/socialPlatforms';
import {
  BANNER_IMAGE_PRESETS,
  saveBannerFile,
  saveAvatarFile,
  fetchCommunityLeaderboard,
  getPublicProfileShareUrl,
  joinBannerUrls,
  MAX_BANNER_SLIDES,
  PROFILE_BANNER_THEMES,
  splitBannerUrls,
  type ExtendedUserProfile,
  type ProfileBannerThemeId,
  type PublicProfileSnapshot,
  parseBannerMediaList,
} from '../lib/profileMeta';
import { useI18n } from '../lib/i18n';
import { supabase } from '../lib/supabase';
import type { CommunityLearner } from '../lib/publicShowcase';
import {
  extractSafeMediaSourceFromNotes,
  getLanguageLevels,
  getLevelLabel,
} from '../utils/stats';

const JLPT_TO_CEFR_MAP: Record<string, 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'> = {
  N5: 'A1',
  N4: 'A2',
  N3: 'B1',
  N2: 'B2',
  N1: 'C1',
  Native: 'C2',
  A1: 'A1',
  A2: 'A2',
  B1: 'B1',
  B2: 'B2',
  C1: 'C1',
  C2: 'C2',
};

const CEFR_DESC_MAP: Record<'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2', string> = {
  A1: 'Pemula',
  A2: 'Dasar',
  B1: 'Menengah',
  B2: 'Mahir',
  C1: 'Fasih',
  C2: 'Native',
};

const getReadableLanguageName = (raw?: string | null): string => {
  const val = (raw || '').trim();
  const key = val.toLowerCase();
  if (!key || /jepang|japanese|\bjp\b|\bja\b|日本/.test(key)) return 'Bahasa Jepang';
  if (/inggris|english|\ben\b/.test(key)) return 'Bahasa Inggris';
  if (/korea|korean|한국/.test(key)) return 'Bahasa Korea';
  if (/mandarin|chin|cina/.test(key)) return 'Bahasa Mandarin';
  if (/spanyol|spanish/.test(key)) return 'Bahasa Spanyol';
  if (/prancis|french/.test(key)) return 'Bahasa Prancis';
  if (/jerman|german/.test(key)) return 'Bahasa Jerman';
  if (/arab|arabic/.test(key)) return 'Bahasa Arab';
  if (/rusia|russian/.test(key)) return 'Bahasa Rusia';
  if (/portug/.test(key)) return 'Bahasa Portugis';
  if (/ital/.test(key)) return 'Bahasa Italia';
  return val;
};

const LEARNING_LANGUAGES = [
  'Japanese',
  'English',
  'Korean',
  'Mandarin',
  'Spanish',
  'French',
  'German',
  'Arabic',
  'Russian',
  'Portuguese',
  'Italian',
  'Other',
];
import {
  getCategoryMeta,
  PRIMARY_CATEGORIES,
  type ImmersionLog,
  type PrimaryMediaCategory,
} from '../types';
import { ActivityHeatmap } from './ActivityHeatmap';
import { MediaCover } from './MediaCover';
import { FeedGallery } from './FeedGallery';
import { JejakSettingsSection } from './JejakSettingsSection';
import {
  findLocalCatalogCategory,
  findLocalCatalogCover,
  toRomajiTitle,
} from '../lib/mediaCovers';
import { UserAvatar } from './UserAvatar';
import { AVATAR_FRAMES } from '../lib/avatarFrames';
import { fetchAvatarFrames } from '../lib/avatarFramesData';
import { levelFromXp } from '../utils/xp';

interface CatalogQuickItem {
  id: string;
  title: string;
  category: PrimaryMediaCategory;
  section: string;
}

const splitFavorites = (raw: string): string[] => {
  const t = (raw || '').trim();
  if (!t) return [];
  if (t.startsWith('[')) {
    try {
      const arr = JSON.parse(t) as unknown;
      return Array.isArray(arr)
        ? arr.map((x) => String(x).trim()).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  }
  return t
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean);
};

const joinFavorites = (list: string[]): string => {
  const out: string[] = [];
  for (const item of list) {
    if (JSON.stringify([...out, item]).length > 2000) break;
    out.push(item);
  }
  return JSON.stringify(out);
};

interface ProfileDashboardSectionProps {
  snapshot: PublicProfileSnapshot;
  logs?: ImmersionLog[];
  isOwnProfile: boolean;
  communityMembers?: CommunityLearner[];
  xpInfo?: {
    level: number;
    title: string;
    xp: number;
    progressPct: number;
    currentLevelXp: number;
    nextLevelXp: number;
  } | null;
  /** 'embedded' = tampilkan dashboard penuh di dalam kotak sempit (mis. panel chat). */
  layout?: 'full' | 'embedded';
  onSaveProfile?: (
    updated: ExtendedUserProfile
  ) => Promise<{ ok: boolean; error?: string }>;
  onInspectMember?: (memberId: string) => void;
}

interface AvatarFramePickerProps {
  name: string;
  avatarUrl?: string | null;
  selectedFrame?: string | null;
  onSelectFrame: (frameId: string | null) => void;
}

const AvatarFramePicker = React.memo(function AvatarFramePicker({
  name,
  avatarUrl,
  selectedFrame,
  onSelectFrame,
}: AvatarFramePickerProps) {
  return (
    <div
      data-avatar-frame-picker="true"
      className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-2"
    >
      <button
        type="button"
        onClick={() => onSelectFrame(null)}
        className="p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer"
        style={
          !selectedFrame
            ? {
                borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
              }
            : {
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
              }
        }
      >
        <UserAvatar
          name={name || 'User'}
          avatarUrl={avatarUrl}
          sizeClass="w-12 h-12"
          textSizeClass="text-xs"
          ringClass=""
          roundedClass="rounded-full"
        />
        <span
          className="text-[10px] font-medium"
          style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
        >
          Tanpa
        </span>
      </button>
      {AVATAR_FRAMES.map((frame) => {
        const isSelected = selectedFrame === frame.id;
        return (
        <button
          key={frame.id}
          type="button"
          onClick={() => onSelectFrame(frame.id)}
          title={frame.label}
          className="p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer"
          style={
            isSelected
              ? {
                  borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                  backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
                }
              : {
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                }
          }
        >
          <UserAvatar
            name={name || 'User'}
            avatarUrl={avatarUrl}
            frame={frame.id}
            sizeClass="w-12 h-12"
            textSizeClass="text-xs"
            ringClass=""
            roundedClass="rounded-full"
          />
          <span
            className="text-[10px] font-medium truncate max-w-full"
            style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
          >
            {frame.label}
          </span>
        </button>
        );
      })}
    </div>
  );
});

export const ProfileDashboardSection: React.FC<
  ProfileDashboardSectionProps
> = ({
  snapshot,
  logs,
  isOwnProfile,
  communityMembers,
  layout = 'full',
  xpInfo,
  onSaveProfile,
  onInspectMember,
}) => {
  const { t } = useI18n();
  const embedded = layout === 'embedded';
  const { profile, stats, topMedia, recentLogs, unlockedBadges } = snapshot;

  const [isEditing, setIsEditing] = useState(false);
  const [editTab, setEditTab] = useState<'profile' | 'media'>('profile');
  const [showQuickBgGallery, setShowQuickBgGallery] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<ExtendedUserProfile>(() => profile);
  const [fetchedMembers, setFetchedMembers] = useState<CommunityLearner[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  useEffect(() => {
    if (communityMembers !== undefined) return;
    let active = true;
    setLoadingMembers(true);
    void fetchCommunityLeaderboard(50)
      .then((rows) => {
        if (active) setFetchedMembers(rows);
      })
      .finally(() => {
        if (active) setLoadingMembers(false);
      });
    return () => {
      active = false;
    };
  }, [communityMembers]);

  const membersList = communityMembers ?? fetchedMembers;
  const [bannerUrlInput, setBannerUrlInput] = useState('');
  const [levelDisplayScale, setLevelDisplayScale] = useState<'jlpt' | 'cefr'>('jlpt');
  const [savedProfile, setSavedProfile] = useState<ExtendedUserProfile | null>(
    null
  );
  const [myId, setMyId] = useState<string | null>(null);
  const [blockedByMe, setBlockedByMe] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [favDraft, setFavDraft] = useState('');
  const [appearance, setAppearance] = useState<AppearanceSettings>(
    loadAppearanceSettings
  );

  useEffect(() => subscribeAppearanceChanges(setAppearance), []);
  const [bannerSlide, setBannerSlide] = useState(0);

  const currentBannerValue = (savedProfile ?? profile).banner_url;
  const bannerSlides = useMemo(
    () => parseBannerMediaList(currentBannerValue ?? undefined),
    [currentBannerValue]
  );

  // Reset ke slide pertama setiap kali daftar banner berubah
  useEffect(() => {
    setBannerSlide(0);
  }, [currentBannerValue]);

  // Slideshow otomatis (jeda saat modal Edit Profil terbuka agar ringan)
  useEffect(() => {
    if (bannerSlides.length < 2 || isEditing) return;
    const timer = window.setInterval(() => {
      setBannerSlide((prev) => (prev + 1) % bannerSlides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [bannerSlides.length, currentBannerValue, isEditing]);

  // Lock body scroll & Esc key while Edit Profil modal is open
  useEffect(() => {
    if (!isEditing) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsEditing(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isEditing]);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  const bannerTheme =
    PROFILE_BANNER_THEMES.find(
      (t) => t.id === (savedProfile ?? profile).banner_theme
    ) ?? PROFILE_BANNER_THEMES[0];

  const shareUrl = useMemo(
    () => getPublicProfileShareUrl(snapshot),
    [snapshot]
  );

  const { items: catalogQuickList } = useCatalog<CatalogQuickItem>(
    isOwnProfile && isEditing
  );

  const matchingCatalogSuggestions = useMemo(() => {
    const q = favDraft.trim().toLowerCase();
    if (!q) return [];
    const selected = new Set(splitFavorites(form.favorite_media).map((x) => x.toLowerCase()));
    return catalogQuickList
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) &&
          !selected.has(item.title.toLowerCase())
      )
      .slice(0, 6);
  }, [favDraft, catalogQuickList, form.favorite_media]);

  const showcaseMedia = useMemo(() => topMedia.slice(0, 5), [topMedia]);

  const mediaSourceByTitle = useMemo(() => {
    const map = new Map<string, string>();
    const addSource = (rawTitle: string, rawNotes?: string | null) => {
      const k = (rawTitle || '').trim().toLowerCase();
      if (!k) return;
      const safe = extractSafeMediaSourceFromNotes(rawNotes);
      if (!safe) return;
      const prev = map.get(k);
      if (!prev || (!prev.includes('[thumb:') && safe.includes('[thumb:'))) {
        map.set(k, safe);
      }
    };
    if (logs) {
      for (const l of logs) addSource(l.title, l.notes);
    }
    for (const l of recentLogs) addSource(l.title, l.notes);
    return map;
  }, [logs, recentLogs]);

  const handleSelectFrame = useCallback((frameId: string | null) => {
    setForm((prev) =>
      prev.avatar_frame === frameId ? prev : { ...prev, avatar_frame: frameId }
    );
  }, []);

  const handleOpenEditor = (initialTab: 'profile' | 'media' = 'profile') => {
    const existingSocials = sanitizeSocialLinks(profile.social_links);
    const seededSocials: ProfileSocialLink[] =
      existingSocials.length > 0
        ? existingSocials
        : profile.discord_handle.trim()
          ? [{ platform: 'discord', value: profile.discord_handle.trim() }]
          : [];
    setForm({ ...profile, social_links: seededSocials });
    const editorBannerList = splitBannerUrls(profile.banner_url);
    setBannerUrlInput(
      editorBannerList.length === 1 && !editorBannerList[0].startsWith('data:')
        ? editorBannerList[0]
        : ''
    );
    setFavDraft('');
    setEditTab(initialTab);
    setIsEditing(true);
  };

  const handleAvatarFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await saveAvatarFile(
        file,
        (isEditing ? form : profile).id
      );
      const updatedProfile: ExtendedUserProfile = {
        ...(isEditing ? form : profile),
        avatar_url: dataUrl,
      };
      setForm(updatedProfile);
      if (onSaveProfile) {
        const res = await onSaveProfile(updatedProfile);
        if (res.ok) {
          toast.success('Foto profil diperbarui');
        } else {
          toast.error(res.error || 'Gagal menyimpan foto profil');
        }
      } else {
        toast.success('Foto profil siap disimpan');
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memuat foto profil'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleBannerFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const base = isEditing ? form : profile;
      const dataUrl = await saveBannerFile(file, base.id);
      const existing = splitBannerUrls(base.banner_url);
      const merged = joinBannerUrls([...existing, dataUrl]);
      const isMulti = splitBannerUrls(merged).length > 1;
      const updatedProfile: ExtendedUserProfile = {
        ...base,
        banner_url: merged,
      };
      setForm(updatedProfile);
      if (onSaveProfile) {
        const res = await onSaveProfile(updatedProfile);
        if (res.ok) {
          toast.success(
            isMulti
              ? 'Gambar ditambahkan ke slideshow banner!'
              : 'Gambar sampul / banner dashboard berhasil dipasang!'
          );
        } else {
          toast.error(res.error || 'Gagal menyimpan gambar banner');
        }
      } else {
        toast.success('Banner dashboard siap disimpan');
      }
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal memuat gambar banner'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleWallpaperFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const next: AppearanceSettings = {
        ...appearance,
        preset: 'custom',
        customImageUrl: dataUrl,
      };
      setAppearance(next);
      saveAppearanceSettings(next);
      toast.success(
        'Gambar background seluruh halaman dashboard berhasil dipasang!'
      );
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Gagal memasang wallpaper dashboard'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleQuickSelectBanner = async (newBannerUrl: string | null) => {
    const storedVal = newBannerUrl === null ? 'none' : newBannerUrl;
    const updatedProfile: ExtendedUserProfile = {
      ...(isEditing ? form : profile),
      banner_url: storedVal,
    };
    setForm(updatedProfile);
    if (onSaveProfile) {
      const res = await onSaveProfile(updatedProfile);
      if (res.ok) {
        toast.success('Background profil diperbarui');
      } else {
        toast.error(res.error || 'Gagal memperbarui background profil');
      }
    }
  };

  /** Tambah/hapus satu gambar dari slideshow banner. */
  const handleToggleBannerPreset = async (url: string) => {
    const base = isEditing ? form : profile;
    const existing = splitBannerUrls(base.banner_url);
    const exists = existing.includes(url);
    const next = exists
      ? existing.filter((item) => item !== url)
      : [...existing, url];
    await handleQuickSelectBanner(next.length ? joinBannerUrls(next) : 'none');
  };

  const handleApplyBannerUrl = async () => {
    const raw = bannerUrlInput.trim();
    if (!raw) {
      toast.error('Tempel dulu link gambar / video / YouTube-nya.');
      return;
    }
    const candidates = raw
      .split(/[\n,|]+/)
      .map((part) => part.trim())
      .filter(Boolean);
    const valid: string[] = [];
    candidates.forEach((candidate) => {
      let clean = candidate;
      if (/^(www\.|youtu\.be\/|youtube\.com\/|m\.youtube\.com\/)/i.test(clean)) {
        clean = `https://${clean}`;
      }
      try {
        const parsed = new URL(clean);
        if (
          parsed.protocol === 'https:' &&
          Boolean(parsed.hostname) &&
          !parsed.username &&
          !parsed.password
        ) {
          valid.push(parsed.toString());
        }
      } catch {
        // bukan URL valid, lewati
      }
    });
    if (!valid.length) {
      toast.error('Masukkan URL gambar yang valid (https://...)');
      return;
    }
    const base = isEditing ? form : profile;
    const existing = splitBannerUrls(base.banner_url);
    await handleQuickSelectBanner(joinBannerUrls([...existing, ...valid]));
    setBannerUrlInput('');
  };


  const addFavorite = (title: string, category?: PrimaryMediaCategory) => {
    const t = (title || '').trim().slice(0, 120);
    if (!t) return;
    setForm((prev) => {
      const list = splitFavorites(prev.favorite_media);
      if (!list.includes(t)) list.push(t);
      return {
        ...prev,
        favorite_media: joinFavorites(list),
        favorite_category: category ?? prev.favorite_category,
      };
    });
    setFavDraft('');
  };

  const removeFavorite = (title: string) => {
    setForm((prev) => ({
      ...prev,
      favorite_media: joinFavorites(
        splitFavorites(prev.favorite_media).filter((x) => x !== title)
      ),
    }));
  };

  useEffect(() => {
    setSavedProfile(null);
  }, [profile]);


  useEffect(() => {
    if (isOwnProfile) return;
    let active = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      const id = data.user?.id ?? null;
      if (!active || !id) return;
      setMyId(id);
      const { data: row } = await supabase
        .from('user_blocks')
        .select('blocked_id')
        .eq('blocker_id', id)
        .eq('blocked_id', profile.id)
        .maybeSingle();
      if (active) setBlockedByMe(Boolean(row));
    });
    return () => {
      active = false;
    };
  }, [isOwnProfile, profile.id]);

  const handleToggleBlock = async () => {
    if (!myId || isOwnProfile) return;
    setBlockBusy(true);
    try {
      if (blockedByMe) {
        const { error } = await supabase
          .from('user_blocks')
          .delete()
          .eq('blocker_id', myId)
          .eq('blocked_id', profile.id);
        if (error) throw error;
        setBlockedByMe(false);
        toast.success('Blokir dibuka.');
      } else {
        const { error } = await supabase
          .from('user_blocks')
          .insert({ blocker_id: myId, blocked_id: profile.id });
        if (error) throw error;
        setBlockedByMe(true);
        toast.success('Pengguna diblokir. Chat dinonaktifkan.');
      }
    } catch {
      toast.error('Gagal mengubah status blokir.');
    } finally {
      setBlockBusy(false);
    }
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveProfile) return;
    setSaving(true);
    try {
      const cleanedSocials = sanitizeSocialLinks(form.social_links);
      const firstDiscord = cleanedSocials.find((s) => s.platform === 'discord');
      const payload: ExtendedUserProfile = {
        ...form,
        social_links: cleanedSocials,
        discord_handle: firstDiscord ? firstDiscord.value : '',
      };
      const res = await onSaveProfile(payload);
      if (!res.ok) {
        toast.error(res.error || 'Gagal menyimpan profil');
        return;
      }
      toast.success('Profil disimpan');
      setSavedProfile(null);
      setIsEditing(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success(
        'Link Profil & Dashboard Publik berhasil disalin! Bagikan ke teman-temanmu.'
      );
    } catch {
      toast.error('Gagal menyalin link profil');
    }
  };

  const activeProfile = savedProfile ?? profile;
  const [frameOverride, setFrameOverride] = useState<string | null>(null);

  useEffect(() => {
    if (isOwnProfile) {
      setFrameOverride(null);
      return;
    }
    const id = activeProfile?.id;
    if (!id) {
      setFrameOverride(null);
      return;
    }
    let alive = true;
    void fetchAvatarFrames([id]).then((frames) => {
      if (!alive) return;
      setFrameOverride(frames[id] ?? null);
    });
    return () => {
      alive = false;
    };
  }, [activeProfile?.id, isOwnProfile]);
  const shownXp =
    xpInfo ??
    levelFromXp(
      Math.floor(
        (snapshot.stats.totalHours || 0) * 60 +
          (snapshot.stats.totalCards || 0) * 3
      )
    );
  const joinedLabel = (() => {
    const raw = String(activeProfile.created_at ?? '').trim();
    if (!raw) return '';
    const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? `${raw}T00:00:00`
      : raw.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  })();
  const hasCustomBanner = bannerSlides.length > 0;
  const activeSlide = hasCustomBanner
    ? bannerSlides[bannerSlide % bannerSlides.length]
    : null;

  return (
    <div className="space-y-6">
      {/* Hidden file inputs for quick avatar, banner, and full-page wallpaper upload */}
      {isOwnProfile && (
        <>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*,video/mp4,video/webm"
            onChange={handleAvatarFileChange}
            className="hidden"
          />
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/*"
            onChange={handleBannerFileChange}
            className="hidden"
          />
          <input
            ref={wallpaperInputRef}
            type="file"
            accept="image/*"
            onChange={handleWallpaperFileChange}
            className="hidden"
          />
        </>
      )}

      {/* Profile Hero Banner & Identity — directly on canvas (no outer box) */}
      <div className="overflow-hidden border-b border-[var(--border-subtle,#333537)] pb-6">
        <div
          className={`relative w-full ${
            embedded ? 'h-44' : 'h-40 sm:h-56 lg:h-64'
          } overflow-hidden rounded-2xl flex flex-col justify-between p-3.5 sm:p-6`}
          style={
            !hasCustomBanner
              ? {
                  background: bannerTheme.backgroundStyle,
                }
              : undefined
          }
        >
          {hasCustomBanner && activeSlide && (
            <>
              <div
                key={`${bannerSlide}-${activeSlide.url}`}
                className="absolute inset-0 animate-fade-in"
              >
                {activeSlide.kind === 'video' ? (
                  <video
                    src={activeSlide.url}
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                ) : activeSlide.kind === 'youtube' ? (
                  <iframe
                    src={activeSlide.embedUrl}
                    title="Profile Banner Video"
                    allow="autoplay; encrypted-media; picture-in-picture"
                    className="absolute inset-0 w-[300%] h-[300%] -left-[100%] -top-[100%] pointer-events-none"
                  />
                ) : (
                  <img
                    src={activeSlide.url}
                    alt="Profile Banner"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover object-center"
                  />
                )}
              </div>
              <div className="absolute inset-0 bg-gradient-to-b from-[var(--bg-page,#131314)]/35 via-[var(--bg-page,#131314)]/15 to-[var(--bg-page,#131314)]/75" />

              {!embedded && bannerSlides.length > 1 && (
                <>
                  <div className="absolute top-9 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5">
                    {bannerSlides.map((slide, index) => {
                      const isActive =
                        index === bannerSlide % bannerSlides.length;
                      return (
                        <button
                          key={`${slide.url}-${index}`}
                          type="button"
                          aria-label={`Slide ${index + 1}`}
                          onClick={() => setBannerSlide(index)}
                          className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                            isActive
                              ? 'w-6 bg-white shadow'
                              : 'w-1.5 bg-white/50 hover:bg-white/80'
                          }`}
                        />
                      );
                    })}
                  </div>
                  <span className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-md border border-white/20 text-white text-[10px] font-bold">
                    {bannerSlide % bannerSlides.length + 1}/{bannerSlides.length}
                  </span>
                </>
              )}
            </>
          )}
          {!embedded && isOwnProfile && (
            <button
              type="button"
              onClick={() => setShowQuickBgGallery((prev) => !prev)}
              title="Ubah background banner"
              aria-label="Ubah background banner"
              className="absolute top-3 right-3 z-20 w-8 h-8 rounded-full bg-black/50 hover:bg-black/75 text-white backdrop-blur-sm border border-white/20 flex items-center justify-center transition cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          )}
          {!embedded && (
          <div className="mt-auto flex items-center justify-end gap-2 flex-wrap relative z-10 pl-32 sm:pl-40">
            <div className="flex items-center gap-2 text-white text-xs tabular-nums">
              <span className="px-2.5 py-0.5 rounded-md bg-black/50 backdrop-blur-xs border border-white/15 font-medium">
                Level {stats.stageCode}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-black/50 backdrop-blur-xs border border-white/15 font-medium">
                Target {activeProfile.jlpt_target}
              </span>
            </div>
          </div>
          )}
        </div>

        {/* 1-Click Quick Background Gallery Drawer */}
        {isOwnProfile && showQuickBgGallery && (
          <div className="p-5 bg-[var(--bg-surface,#1e1f20)] text-white border-b border-[var(--border-subtle,#333537)] space-y-4 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-rose-400" />
                  Galeri Background Profil & Anime HD (Klik untuk Menambah Slide)
                </h4>
                <p className="text-xs text-slate-400">
                  Klik beberapa artwork anime HD untuk dijadikan slideshow
                  otomatis, atau unggah gambar sendiri dari perangkat Anda.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  className="btn-crimson px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File Gambar
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuickBgGallery(false)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 font-bold">
                <Sparkles className="w-3 h-3 text-rose-400" />
                Slideshow: {splitBannerUrls(activeProfile.banner_url).length}/
                {MAX_BANNER_SLIDES} gambar
              </span>
              <span className="text-slate-400">
                Klik beberapa gambar untuk dijadikan slideshow otomatis.
              </span>
              {splitBannerUrls(activeProfile.banner_url).length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleQuickSelectBanner('none')}
                  className="ml-auto px-2.5 py-1 rounded-full bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-200 font-bold cursor-pointer"
                >
                  Hapus semua slide
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {BANNER_IMAGE_PRESETS.map((preset) => {
                const selected = splitBannerUrls(
                  activeProfile.banner_url
                ).includes(preset.url);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => void handleToggleBannerPreset(preset.url)}
                    className={`group rounded-xl overflow-hidden border text-left transition cursor-pointer ${
                      selected
                        ? 'border-rose-500 ring-2 ring-rose-500/40 bg-white/10'
                        : 'border-white/10 bg-white/5 hover:border-white/30'
                    }`}
                  >
                    <div
                      className="h-20 w-full bg-cover bg-center group-hover:scale-105 transition duration-500"
                      style={{ backgroundImage: `url("${preset.url}")` }}
                    />
                    <div className="p-2">
                      <div className="text-xs font-bold text-white truncate flex items-center justify-between gap-1">
                        <span className="truncate">{preset.label}</span>
                        {selected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        )}
                      </div>
                      {preset.subtitle && (
                        <div className="text-[10px] text-slate-400 truncate">
                          {preset.subtitle}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                id="banner-url-input"
                type="url"
                value={bannerUrlInput}
                onChange={(e) => setBannerUrlInput(e.target.value)}
                placeholder="https://gambar.jpg (boleh beberapa, pisahkan baris baru)"
                className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-400"
              />
              <button
                type="button"
                onClick={() => void handleApplyBannerUrl()}
                className="px-4 py-2 rounded-xl bg-white text-slate-950 hover:bg-slate-200 text-xs font-extrabold cursor-pointer"
              >
                Pasang Banner
              </button>
            </div>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Bisa gambar (.jpg/.png/.webp), video langsung (.mp4/.webm), atau
              link YouTube (youtube.com / youtu.be). Video otomatis autoplay,
              mute, dan loop.
            </p>
          </div>
        )}

        <div className={`${embedded ? 'px-2 pb-2 pt-3' : 'px-1 sm:px-2 pb-1 pt-3'}`}>
          <div
            className={`${
              embedded
                ? 'flex flex-col gap-3'
                : 'flex flex-col sm:flex-row sm:items-start justify-between gap-4'
            } relative z-10`}
          >
            <div
              className={`${
                embedded ? 'flex flex-col gap-2' : 'flex flex-col sm:flex-row sm:items-start gap-4'
              }`}
            >
              <div
                className={`relative group z-30 ${
                  embedded
                    ? 'w-20 h-20 -mt-12'
                    : 'w-24 h-24 sm:w-28 sm:h-28 -mt-12 sm:-mt-16 ml-3 sm:ml-4'
                } rounded-full bg-[var(--bg-page,#131314)] p-1 border border-[var(--border-subtle,#333537)] shrink-0`}
              >
                <UserAvatar
                  name={activeProfile.full_name}
                  avatarUrl={activeProfile.avatar_url}
                  frame={
                    isOwnProfile
                      ? activeProfile.avatar_frame
                      : (frameOverride ?? activeProfile.avatar_frame)
                  }
                  sizeClass="w-full h-full"
                  textSizeClass="text-3xl"
                  ringClass=""
                  roundedClass="rounded-full"
                />

                {isOwnProfile && (
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    title="Ganti foto profil"
                    className="absolute bottom-0.5 right-0.5 z-30 p-1.5 rounded-full bg-[var(--bg-surface,#1e1f20)]/90 hover:bg-rose-600 text-white shadow-md ring-2 ring-white transition cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="space-y-1.5 pt-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className={`${embedded ? 'text-lg' : 'text-xl sm:text-2xl'} font-semibold text-[var(--text-primary,#e3e3e3)]`}>
                    {activeProfile.full_name}
                  </h2>
                  <span className="text-xs font-medium text-[var(--text-muted,#9aa0a6)] tabular-nums">
                    @{activeProfile.username}
                  </span>
                  {embedded && (
                    <span className="text-xs text-[var(--text-muted,#9aa0a6)] tabular-nums">
                      · Level {stats.stageCode} · Target {activeProfile.jlpt_target}
                    </span>
                  )}
                </div>

                {shownXp && (
                  <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
                    <span className="text-xs font-medium text-[var(--accent,#a8c7fa)] tabular-nums">
                      Lv {shownXp.level} · {shownXp.title}
                    </span>
                    <span className="text-xs text-[var(--text-muted,#9aa0a6)] tabular-nums">
                      {shownXp.xp.toLocaleString('id-ID')} EXP
                    </span>
                    <div className="h-1.5 w-24 rounded-full bg-[var(--bg-elevated,#282a2c)] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[var(--accent,#a8c7fa)]"
                        style={{
                          width: `${shownXp.progressPct}%`,
                        }}
                      />
                    </div>
                    <span className="text-[11px] text-[var(--text-muted,#9aa0a6)] tabular-nums">
                      {shownXp.level >= 100
                        ? 'MAX'
                        : `${shownXp.currentLevelXp}/${shownXp.nextLevelXp}`}
                    </span>
                  </div>
                )}

                <p className="text-xs sm:text-sm text-[var(--text-secondary,#c4c7c5)] max-w-2xl leading-relaxed">
                  {activeProfile.bio ||
                    'Fokus membangun kebiasaan immersion bahasa Jepang setiap hari.'}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-xs text-[var(--text-muted,#9aa0a6)]">
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary,#c4c7c5)]">
                    <Globe className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.7} />
                    {activeProfile.target_language}
                  </span>
                  {activeProfile.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.7} />
                      {activeProfile.location}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Target className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.7} />
                    Target {activeProfile.daily_goal_minutes} mnt/hari
                  </span>
                  {joinedLabel && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 shrink-0 opacity-75" strokeWidth={1.7} />
                      Bergabung {joinedLabel}
                    </span>
                  )}
                </div>

                {(() => {
                  const rawSocials = sanitizeSocialLinks(
                    activeProfile.social_links
                  );
                  const hasDiscordInSocials = rawSocials.some(
                    (s) => s.platform === 'discord'
                  );
                  const displayedSocials: ProfileSocialLink[] =
                    !hasDiscordInSocials && activeProfile.discord_handle.trim()
                      ? [
                          {
                            platform: 'discord',
                            value: activeProfile.discord_handle.trim(),
                          },
                          ...rawSocials,
                        ]
                      : rawSocials;
                  if (displayedSocials.length === 0) return null;
                  return (
                    <div
                      data-testid="profile-social-links"
                      className="flex flex-wrap items-center gap-1.5 pt-0.5"
                    >
                      {displayedSocials.map((soc, idx) => {
                        const meta = getSocialPlatformMeta(soc.platform);
                        const href = meta.buildHref(soc.value);
                        const label = formatSocialDisplayValue(soc);
                        const inner = (
                          <>
                            <img
                              src={meta.icon}
                              alt={meta.label}
                              className={`w-3.5 h-3.5 object-contain shrink-0 ${
                                meta.darkInvert ? 'social-icon-invert-dark' : ''
                              }`}
                            />
                            <span className="truncate max-w-36">{label}</span>
                          </>
                        );
                        const chipClass =
                          'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200 hover:border-rose-300 text-[11px] font-semibold text-slate-700 transition cursor-pointer';
                        if (href) {
                          return (
                            <a
                              key={`${soc.platform}-${idx}`}
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={`${meta.label}: ${soc.value}`}
                              className={chipClass}
                            >
                              {inner}
                            </a>
                          );
                        }
                        return (
                          <button
                            key={`${soc.platform}-${idx}`}
                            type="button"
                            title={`Salin ${meta.label}: ${soc.value}`}
                            onClick={() => {
                              void navigator.clipboard
                                ?.writeText(soc.value)
                                .then(() =>
                                  toast.success(
                                    `${meta.label} "${soc.value}" disalin!`
                                  )
                                );
                            }}
                            className={chipClass}
                          >
                            {inner}
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}

                {!embedded && (
              <div className="flex flex-wrap items-center gap-2 pt-2 relative z-10">
                {!isOwnProfile && myId && (
                  <button
                    type="button"
                    disabled={blockBusy}
                    onClick={() => void handleToggleBlock()}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${
                      blockedByMe
                        ? 'bg-[var(--accent,#a8c7fa)] text-[var(--accent-on,#062e6f)] border-transparent'
                        : 'bg-transparent hover:bg-[var(--bg-elevated,#282a2c)] text-[var(--text-secondary,#c4c7c5)] border-[var(--border-subtle,#333537)]'
                    }`}
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {blockedByMe ? 'Buka Blokir' : 'Blokir'}
                  </button>
                )}

                {!isOwnProfile && !blockedByMe && (
                  <Link
                    to={`/dashboard?tab=messages&to=${activeProfile.id}`}
                    className="px-3 py-1.5 rounded-lg bg-[var(--bg-surface,#1e1f20)] hover:bg-[var(--bg-elevated,#282a2c)] text-[var(--text-primary,#e3e3e3)] border border-[var(--border-subtle,#333537)] text-xs font-medium inline-flex items-center gap-1.5 transition"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Kirim Pesan
                  </Link>
                )}

                {isOwnProfile && !isEditing && (
                  <button
                    type="button"
                    data-testid="edit-profile-btn"
                    onClick={() => handleOpenEditor('profile')}
                    className="px-3.5 py-1.5 rounded-lg bg-[var(--bg-surface,#1e1f20)] hover:bg-[var(--bg-elevated,#282a2c)] text-[var(--text-primary,#e3e3e3)] border border-[var(--border-subtle,#333537)] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    {t('profile.edit')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="px-3.5 py-1.5 rounded-lg bg-transparent hover:bg-[var(--bg-surface,#1e1f20)] text-[var(--text-secondary,#c4c7c5)] border border-[var(--border-subtle,#333537)] text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Bagikan
                </button>
              </div>
                )}
              </div>
            </div>

          </div>

          {splitFavorites(activeProfile.favorite_media).length > 0 && (
            <div className="mt-5 pt-4 border-t border-[var(--border-subtle,#333537)] space-y-2">
              <div className="text-xs font-medium text-[var(--text-muted,#9aa0a6)]">
                Media Favorit
              </div>
              <div className="flex flex-wrap gap-2">
                {splitFavorites(activeProfile.favorite_media).map((title) => (
                  <div
                    key={title}
                    className="flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-xl bg-[var(--bg-surface,#1e1f20)] border border-[var(--border-subtle,#333537)]"
                  >
                    <MediaCover
                      title={title}
                      category={
                        findLocalCatalogCategory(title) ??
                        activeProfile.favorite_category
                      }
                      coverImage={findLocalCatalogCover(title) ?? undefined}
                      className="w-8 h-11 rounded-md"
                    />
                    <span
                      className="text-xs font-medium text-[var(--text-primary,#e3e3e3)] truncate max-w-44"
                      title={title}
                    >
                      {toRomajiTitle(title)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <FeedGallery
            userId={activeProfile.id}
            isOwn={isOwnProfile}
            title="Jejak Immersion"
            logs={logs}
            topMedia={topMedia}
            recentLogs={recentLogs}
            onOpenDisplaySettings={
              isOwnProfile ? () => handleOpenEditor('media') : undefined
            }
          />
        </div>
      </div>

      {/* Solid Opaque Popup Modal for Edit Profil */}
      {isOwnProfile &&
        isEditing &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-app-surface="dashboard-portal"
            data-testid="edit-profile-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Profil"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setIsEditing(false);
            }}
            className="fixed inset-0 z-[260] bg-black/72 backdrop-blur-[4px] flex items-center justify-center p-3 sm:p-5 overscroll-contain"
          >
            <form
              onSubmit={handleSubmitEdit}
              className="w-full max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden rounded-2xl border animate-scale-in"
              style={{
                backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                boxShadow: '0 24px 64px rgba(0,0,0,0.55)',
              }}
            >
              {/* Sticky Header */}
              <div
                className="shrink-0"
                style={{
                  backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                }}
              >
                <div className="flex items-center justify-between gap-2 px-5 py-3.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Edit3
                      className="w-4 h-4 shrink-0"
                      style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                    />
                    <h3
                      className="font-semibold text-sm sm:text-base truncate"
                      style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                    >
                      Edit Profil &amp; Kustomisasi
                    </h3>
                  </div>
                  <button
                    type="button"
                    data-testid="edit-profile-close"
                    aria-label="Tutup Edit Profil"
                    onClick={() => setIsEditing(false)}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated,var(--db-surface-subtle,#282a2c))] cursor-pointer shrink-0 transition-colors"
                    style={{ color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))' }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div
                  className="flex items-center gap-6 px-5 border-b"
                  style={{
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  }}
                >
                  <button
                    type="button"
                    data-testid="edit-profile-tab-profile"
                    onClick={() => setEditTab('profile')}
                    className="py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer"
                    style={
                      editTab === 'profile'
                        ? {
                            borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                            color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                          }
                        : {
                            borderColor: 'transparent',
                            color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))',
                          }
                    }
                  >
                    Info Profil
                  </button>
                  <button
                    type="button"
                    data-testid="edit-profile-tab-media"
                    onClick={() => setEditTab('media')}
                    className="py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer"
                    style={
                      editTab === 'media'
                        ? {
                            borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                            color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                          }
                        : {
                            borderColor: 'transparent',
                            color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))',
                          }
                    }
                  >
                    Tampilan Media
                  </button>
                </div>
              </div>

              {/* Scrollable Body */}
              <div
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-6"
                style={{
                  backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                }}
              >
                {editTab === 'media' ? (
                  <JejakSettingsSection embedded />
                ) : (
                  <>

          {/* Basic Profile Fields */}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                Nama Tampilan
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, full_name: e.target.value }))
                }
                placeholder="Nama lengkap atau panggilan"
                className="w-full px-3.5 py-2 rounded-lg border text-sm font-medium focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                style={{
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              />
            </div>

            <div>
              <label
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                Username Publik (@handle)
              </label>
              <div className="relative">
                <span
                  className="absolute left-3.5 top-2 text-sm font-medium"
                  style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                >
                  @
                </span>
                <input
                  type="text"
                  required
                  value={form.username}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      username: e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9_.-]/g, ''),
                    }))
                  }
                  placeholder="username"
                  className="w-full pl-8 pr-3.5 py-2 rounded-lg border text-sm font-medium focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                  style={{
                    backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                />
              </div>
            </div>
          </div>

          <div>
            <label
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
            >
              Bio / Status Belajar
            </label>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, bio: e.target.value }))
              }
              placeholder="Target belajar bahasa, metode, atau media favorit..."
              className="w-full px-3.5 py-2 rounded-lg border text-xs sm:text-sm focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
              style={{
                backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
              }}
            />
          </div>

          {/* Bahasa Belajar, Level Saat Ini & Target Level */}
          {(() => {
            const isJapaneseLang =
              !form.target_language ||
              /jepang|japanese|\bjp\b|\bja\b|日本/i.test(form.target_language);
            const allLevels = getLanguageLevels(form.target_language);
            const jlptGroup = isJapaneseLang
              ? allLevels.filter((l) => /^N[1-5]$/.test(l.code))
              : [];
            const nonJlptGroup = isJapaneseLang
              ? allLevels.filter((l) => !/^N[1-5]$/.test(l.code))
              : allLevels;
            const currentLvl =
              form.jlpt_level && form.jlpt_level !== 'auto'
                ? form.jlpt_level
                : 'auto';

            return (
              <div
                className="pt-5 border-t space-y-4"
                style={{
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                }}
              >
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="target-language"
                      className="block text-xs font-medium mb-1.5"
                      style={{
                        color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                      }}
                    >
                      Bahasa Belajar
                    </label>
                    <select
                      id="target-language"
                      value={form.target_language}
                      onChange={(e) => {
                        const next = e.target.value;
                        const codes = getLanguageLevels(next).map((l) => l.code);
                        setForm((prev) => ({
                          ...prev,
                          target_language: next,
                          jlpt_level: codes.includes(prev.jlpt_level)
                            ? prev.jlpt_level
                            : ('auto' as typeof prev.jlpt_level),
                          jlpt_target: (codes.includes(prev.jlpt_target)
                            ? prev.jlpt_target
                            : codes[0]) as typeof prev.jlpt_target,
                        }));
                      }}
                      className="w-full px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                      style={{
                        backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                        borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                        color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                      }}
                    >
                      {LEARNING_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      className="block text-xs font-medium mb-1.5"
                      style={{
                        color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                      }}
                    >
                      Target Level
                    </label>
                    <select
                      value={form.jlpt_target}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          jlpt_target: e.target.value as typeof prev.jlpt_target,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border text-xs sm:text-sm font-medium focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                      style={{
                        backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                        borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                        color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                      }}
                    >
                      {allLevels.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label
                      className="text-xs font-medium"
                      style={{
                        color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                      }}
                    >
                      Level Saat Ini
                    </label>
                    {isJapaneseLang && (
                      <span
                        className="text-[11px] tabular-nums"
                        style={{
                          color: 'var(--text-muted, var(--db-ink-faint, #8e918f))',
                        }}
                      >
                        N5 ≈ A1 · N4 ≈ A2 · N3 ≈ B1 · N2 ≈ B2 · N1 ≈ C1 · Native ≈ C2
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          jlpt_level: 'auto' as ExtendedUserProfile['jlpt_level'],
                        }))
                      }
                      className="px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer"
                      style={
                        currentLvl === 'auto'
                          ? {
                              backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                              borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                              color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                            }
                          : {
                              backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                              color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                            }
                      }
                    >
                      Auto
                    </button>

                    {jlptGroup.length > 0 && (
                      <>
                        <span
                          className="text-[11px] px-1"
                          style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                        >
                          JLPT
                        </span>
                        {jlptGroup.map(({ code: lvl }) => {
                          const selected = currentLvl === lvl;
                          return (
                            <button
                              key={lvl}
                              type="button"
                              onClick={() =>
                                setForm((prev) => ({
                                  ...prev,
                                  jlpt_level: lvl as ExtendedUserProfile['jlpt_level'],
                                }))
                              }
                              className="px-2.5 py-1.5 rounded-lg border text-xs font-medium tabular-nums transition-colors cursor-pointer"
                              style={
                                selected
                                  ? {
                                      backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                                      borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                                      color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                                    }
                                  : {
                                      backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                                      borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                                      color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                                    }
                              }
                            >
                              {lvl}
                            </button>
                          );
                        })}
                        <span
                          className="text-[11px] px-1"
                          style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                        >
                          CEFR
                        </span>
                      </>
                    )}

                    {nonJlptGroup.map(({ code: lvl }) => {
                      const selected = currentLvl === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              jlpt_level: lvl as ExtendedUserProfile['jlpt_level'],
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg border text-xs font-medium tabular-nums transition-colors cursor-pointer"
                          style={
                            selected
                              ? {
                                  backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                                  borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                                  color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                                }
                              : {
                                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                                  color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                                }
                          }
                        >
                          {lvl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Media Favorit */}
          <div
            className="pt-5 border-t grid sm:grid-cols-3 gap-4"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            }}
          >
            <div className="sm:col-span-2 space-y-2.5">
              <label
                className="block text-xs font-medium"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                Media Favorit (Tampil di Header Profil)
              </label>
              <div className="relative">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={favDraft}
                    onChange={(e) => setFavDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addFavorite(favDraft);
                      }
                    }}
                    placeholder="Ketik judul media untuk mencari..."
                    className="flex-1 min-w-0 px-3.5 py-2 rounded-lg border text-xs sm:text-sm focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                    style={{
                      backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                      borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                      color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                    }}
                  />
                  <select
                    value={form.favorite_category}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        favorite_category: e.target.value as PrimaryMediaCategory,
                      }))
                    }
                    className="px-2.5 py-2 rounded-lg border text-xs font-medium shrink-0 focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                    style={{
                      backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                      borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                      color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                    }}
                  >
                    {PRIMARY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {getCategoryMeta(cat).shortLabel}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => addFavorite(favDraft)}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium cursor-pointer shrink-0 transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                      color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                    }}
                  >
                    Tambah
                  </button>
                </div>

                {favDraft.trim().length > 0 && matchingCatalogSuggestions.length > 0 && (
                  <div
                    className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border overflow-hidden z-20"
                    style={{
                      backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                      borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                      boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
                    }}
                  >
                    {matchingCatalogSuggestions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => addFavorite(item.title, item.category)}
                        className="w-full px-3.5 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-[var(--accent-soft,var(--db-accent-soft,rgba(168,199,250,0.12)))] transition-colors cursor-pointer"
                        style={{
                          color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                        }}
                      >
                        <span className="truncate font-medium">{item.title}</span>
                        <span
                          className="shrink-0 text-[11px]"
                          style={{
                            color: 'var(--text-muted, var(--db-ink-faint, #8e918f))',
                          }}
                        >
                          {getCategoryMeta(item.category).shortLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {splitFavorites(form.favorite_media).length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {splitFavorites(form.favorite_media).map((title) => (
                    <span
                      key={title}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium"
                      style={{
                        backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                        borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                        color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                      }}
                    >
                      <span className="truncate max-w-64">{title}</span>
                      <button
                        type="button"
                        onClick={() => removeFavorite(title)}
                        aria-label={`Hapus ${title}`}
                        className="hover:opacity-100 opacity-65 cursor-pointer"
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div>
                <label
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                >
                  Target Harian (menit/hari)
                </label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={form.daily_goal_minutes}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      daily_goal_minutes: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-medium tabular-nums focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                  style={{
                    backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                />
              </div>

              <label
                className="flex items-start gap-2 pt-1 text-xs cursor-pointer"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                <input
                  type="checkbox"
                  checked={form.is_public}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      is_public: e.target.checked,
                    }))
                  }
                  className="mt-0.5 rounded"
                  style={{ accentColor: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                />
                <span>Izinkan orang lain melihat profil saya</span>
              </label>
            </div>
          </div>

          {/* Bingkai Avatar */}
          <div
            className="pt-5 border-t space-y-2.5"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            }}
          >
            <div
              className="flex items-center gap-1.5 text-xs font-medium"
              style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
            >
              <Sparkles
                className="w-3.5 h-3.5"
                style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
              />
              Bingkai Avatar
            </div>
            <AvatarFramePicker
              name={form.full_name}
              avatarUrl={form.avatar_url}
              selectedFrame={form.avatar_frame}
              onSelectFrame={handleSelectFrame}
            />
          </div>

          {/* Lokasi & Media Sosial */}
          <div
            className="pt-5 border-t grid sm:grid-cols-3 gap-4"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            }}
          >
            <div className="sm:col-span-3">
              <label
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
              >
                Lokasi / Kota
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, location: e.target.value }))
                }
                placeholder="Contoh: Jakarta, Indonesia"
                className="w-full sm:max-w-xs px-3.5 py-2 rounded-lg border text-xs sm:text-sm focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                style={{
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              />
            </div>

            <div className="sm:col-span-3 space-y-2.5" data-testid="edit-profile-socials">
              <div className="flex items-center justify-between gap-2">
                <label
                  className="block text-xs font-medium"
                  style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                >
                  Media Sosial
                </label>
                <button
                  type="button"
                  data-testid="edit-profile-add-social"
                  onClick={() => {
                    setForm((prev) => {
                      const current = Array.isArray(prev.social_links)
                        ? prev.social_links
                        : [];
                      const used = new Set(current.map((s) => s.platform));
                      const nextPlat =
                        SOCIAL_PLATFORMS.find((p) => !used.has(p.id))?.id ??
                        'website';
                      return {
                        ...prev,
                        social_links: [
                          ...current,
                          { platform: nextPlat, value: '' },
                        ],
                      };
                    });
                  }}
                  className="px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>

              {(form.social_links ?? []).length === 0 ? (
                <p
                  className="text-xs py-1"
                  style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                >
                  Belum ada tautan media sosial.
                </p>
              ) : (
                <div className="space-y-2">
                  {(form.social_links ?? []).map((soc, idx) => {
                    const meta = getSocialPlatformMeta(soc.platform);
                    return (
                      <div
                        key={idx}
                        data-testid={`edit-social-row-${idx}`}
                        className="flex items-center gap-2"
                      >
                        <div
                          className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                          }}
                        >
                          <img
                            src={meta.icon}
                            alt={meta.label}
                            className={`w-5 h-5 object-contain ${
                              meta.darkInvert ? 'social-icon-invert-dark' : ''
                            }`}
                          />
                        </div>
                        <select
                          aria-label="Platform media sosial"
                          data-testid={`edit-social-platform-${idx}`}
                          value={soc.platform}
                          onChange={(e) => {
                            const nextPlatform = e.target
                              .value as SocialPlatformId;
                            setForm((prev) => {
                              const arr = [...(prev.social_links ?? [])];
                              arr[idx] = { ...arr[idx], platform: nextPlatform };
                              return { ...prev, social_links: arr };
                            });
                          }}
                          className="w-36 px-2.5 py-2 rounded-lg border text-xs font-medium shrink-0 focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                          style={{
                            backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                            color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                          }}
                        >
                          {SOCIAL_PLATFORMS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          data-testid={`edit-social-value-${idx}`}
                          value={soc.value}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setForm((prev) => {
                              const arr = [...(prev.social_links ?? [])];
                              arr[idx] = { ...arr[idx], value: nextVal };
                              return { ...prev, social_links: arr };
                            });
                          }}
                          placeholder={meta.placeholder}
                          className="flex-1 min-w-0 px-3 py-2 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                          style={{
                            backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                            color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                          }}
                        />
                        <button
                          type="button"
                          aria-label="Hapus media sosial"
                          data-testid={`edit-social-remove-${idx}`}
                          onClick={() => {
                            setForm((prev) => ({
                              ...prev,
                              social_links: (prev.social_links ?? []).filter(
                                (_, i) => i !== idx
                              ),
                            }));
                          }}
                          className="p-2 rounded-lg border hover:opacity-100 opacity-70 cursor-pointer shrink-0"
                          style={{
                            backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                            borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                            color: 'var(--text-muted, var(--db-ink-muted, #9aa0a6))',
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 1. GAMBAR SAMPUL / BANNER HEADER DASHBOARD PROFIL */}
          <div
            className="pt-5 border-t space-y-3.5"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                />
                <div>
                  <span
                    className="text-xs font-medium block"
                    style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                  >
                    Banner Profil
                  </span>
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                  >
                    Unggah gambar atau tempel URL gambar / video / YouTube
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                    color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                  }}
                >
                  <Upload className="w-3.5 h-3.5" />
                  Unggah Banner
                </button>

                {form.banner_url && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, banner_url: null }));
                      setBannerUrlInput('');
                    }}
                    className="px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                      borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                      color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={bannerUrlInput}
                onChange={(e) => setBannerUrlInput(e.target.value)}
                placeholder="https://gambar.jpg (boleh beberapa, pisahkan baris baru)"
                className="flex-1 px-3 py-2 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent,var(--db-accent,#a8c7fa))]"
                style={{
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              />
              <button
                type="button"
                onClick={handleApplyBannerUrl}
                className="px-3.5 py-2 rounded-lg border text-xs font-medium cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              >
                Pasang Banner
              </button>
            </div>

            {splitBannerUrls(form.banner_url).length > 0 && (
              <div className="space-y-1.5">
                <div
                  className="flex items-center justify-between gap-2 text-[11px] font-medium"
                  style={{ color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))' }}
                >
                  <span>
                    Slideshow banner aktif (
                    {splitBannerUrls(form.banner_url).length}/
                    {MAX_BANNER_SLIDES})
                  </span>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, banner_url: '' }))}
                    className="text-[11px] hover:underline cursor-pointer"
                    style={{ color: 'var(--db-danger, #f2b8b5)' }}
                  >
                    Hapus semua
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {splitBannerUrls(form.banner_url).map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className="relative w-20 h-12 rounded-lg overflow-hidden border"
                      style={{
                        borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                        backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                      }}
                    >
                      <div
                        className="w-full h-full bg-cover bg-center"
                        style={{ backgroundImage: `url("${url}")` }}
                      />
                      <span className="absolute bottom-0.5 left-1 px-1 rounded bg-black/60 text-white text-[9px] font-medium">
                        {index + 1}
                      </span>
                      <button
                        type="button"
                        title="Hapus slide ini"
                        onClick={() =>
                          setForm((prev) => {
                            const list = splitBannerUrls(prev.banner_url).filter(
                              (item) => item !== url
                            );
                            return {
                              ...prev,
                              banner_url: list.length ? joinBannerUrls(list) : '',
                            };
                          })
                        }
                        className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/65 hover:bg-red-600 text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div
                className="text-[11px] font-medium"
                style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
              >
                Preset Pemandangan (klik beberapa untuk slideshow)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {BANNER_IMAGE_PRESETS.map((preset) => {
                  const selected = splitBannerUrls(form.banner_url).includes(
                    preset.url
                  );
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        setForm((prev) => {
                          const list = splitBannerUrls(prev.banner_url);
                          const next = list.includes(preset.url)
                            ? list.filter((item) => item !== preset.url)
                            : [...list, preset.url];
                          return {
                            ...prev,
                            banner_url: next.length ? joinBannerUrls(next) : '',
                          };
                        })
                      }
                      className="p-1.5 rounded-xl border text-left transition-colors cursor-pointer"
                      style={
                        selected
                          ? {
                              borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                              backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
                            }
                          : {
                              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                              backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                            }
                      }
                    >
                      <div
                        className="h-12 rounded-lg bg-cover bg-center"
                        style={{ backgroundImage: `url("${preset.url}")` }}
                      />
                      <div
                        className="text-[11px] font-medium mt-1 flex items-center justify-between"
                        style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                      >
                        <span className="truncate">{preset.label}</span>
                        {selected && (
                          <CheckCircle2
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div
                className="flex items-center gap-1.5 text-[11px] font-medium"
                style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
              >
                <Palette
                  className="w-3.5 h-3.5"
                  style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                />
                Gradasi Warna Header
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {PROFILE_BANNER_THEMES.map((theme) => {
                  const active =
                    !form.banner_url && form.banner_theme === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          banner_url: null,
                          banner_theme: theme.id as ProfileBannerThemeId,
                        }))
                      }
                      className="p-2 rounded-xl border text-left transition-colors cursor-pointer"
                      style={
                        active
                          ? {
                              borderColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                              backgroundColor: 'var(--accent-soft, var(--db-accent-soft, rgba(168,199,250,0.12)))',
                            }
                          : {
                              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                              backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                            }
                      }
                    >
                      <div
                        className="h-7 rounded-lg"
                        style={{ background: theme.backgroundStyle }}
                      />
                      <div
                        className="text-[11px] font-medium mt-1.5 flex items-center justify-between"
                        style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
                      >
                        <span className="truncate">{theme.name}</span>
                        {active && (
                          <CheckCircle2
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--accent, var(--db-accent, #a8c7fa))' }}
                          />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. BACKGROUND / WALLPAPER SELURUH HALAMAN DASHBOARD */}
          <div
            className="pt-5 border-t flex flex-wrap items-center justify-between gap-3"
            style={{
              borderColor: 'var(--border-subtle, var(--db-border, #333537))',
            }}
          >
            <div>
              <div
                className="text-xs font-medium"
                style={{ color: 'var(--text-primary, var(--db-ink, #e3e3e3))' }}
              >
                Wallpaper Dashboard
              </div>
              <div
                className="text-[11px]"
                style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
              >
                Gambar latar belakang utama di seluruh halaman dashboard
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => wallpaperInputRef.current?.click()}
                className="px-3.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated, var(--db-surface-subtle, #282a2c))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                  color: 'var(--text-primary, var(--db-ink, #e3e3e3))',
                }}
              >
                <Upload className="w-3.5 h-3.5" />
                Unggah Wallpaper
              </button>
              {appearance.preset === 'custom' && (
                <button
                  type="button"
                  onClick={() => {
                    setAppearance(DEFAULT_APPEARANCE);
                    saveAppearanceSettings(DEFAULT_APPEARANCE);
                    toast.success('Wallpaper dashboard direset ke default.');
                  }}
                  className="px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'transparent',
                    borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                    color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          </div>

                  </>
                )}
              </div>

              {/* Sticky Footer */}
              <div
                className="shrink-0 flex items-center justify-between gap-2 px-5 py-3 border-t"
                style={{
                  backgroundColor: 'var(--bg-surface, var(--db-surface, #1e1f20))',
                  borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                }}
              >
                {editTab === 'media' ? (
                  <>
                    <span
                      className="text-xs"
                      style={{ color: 'var(--text-muted, var(--db-ink-faint, #8e918f))' }}
                    >
                      Pilihan media langsung tersimpan otomatis.
                    </span>
                    <button
                      type="button"
                      data-testid="edit-profile-media-done"
                      onClick={() => setIsEditing(false)}
                      className="px-5 py-2 rounded-lg text-xs font-medium cursor-pointer ml-auto transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                        color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                      }}
                    >
                      Selesai
                    </button>
                  </>
                ) : (
                  <div className="flex items-center justify-end gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-4 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors"
                      style={{
                        backgroundColor: 'transparent',
                        borderColor: 'var(--border-subtle, var(--db-border, #333537))',
                        color: 'var(--text-secondary, var(--db-ink-muted, #c4c7c5))',
                      }}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      data-testid="edit-profile-save"
                      disabled={saving}
                      className="px-5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--accent, var(--db-accent, #a8c7fa))',
                        color: 'var(--accent-on, var(--db-accent-contrast, #062e6f))',
                      }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                    </button>
                  </div>
                )}
              </div>
            </form>
          </div>,
          document.getElementById('root') ?? document.body
        )}

      {/* Flat Stats Overview directly on canvas (no stacked card borders) */}
      <div>
        {/* Row 1: Total Immersion & Streak */}
        <div
          className="grid grid-cols-2 gap-6 py-5 border-b"
          style={{ borderColor: 'var(--border-subtle, #333537)' }}
        >
          <div className="space-y-1 min-w-0">
            <div
              className="text-xs font-medium"
              style={{ color: 'var(--text-muted, #9aa0a6)' }}
            >
              Total Immersion
            </div>
            <div
              className="text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {stats.totalHours.toFixed(1)} Jam
            </div>
            <div
              className="text-xs tabular-nums"
              style={{ color: 'var(--text-muted, #9aa0a6)' }}
            >
              {stats.totalSessions} sesi · Hari ini {stats.todayMinutes}m
            </div>
          </div>

          <div className="space-y-1 min-w-0">
            <div
              className="text-xs font-medium"
              style={{ color: 'var(--text-muted, #9aa0a6)' }}
            >
              {t('profile.streakConsistency')}
            </div>
            <div
              className="text-2xl sm:text-3xl font-semibold tabular-nums tracking-tight"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              {stats.streak} Hari
            </div>
            <div
              className="text-xs tabular-nums"
              style={{ color: 'var(--text-muted, #9aa0a6)' }}
            >
              {t('profile.bestStreakLine', { days: stats.longestStreak })}
            </div>
          </div>
        </div>

        {/* Row 2: Level Bahasa (flat, language label + JLPT | CEFR switcher + equivalence) */}
        {(() => {
          const isJapaneseTarget =
            !activeProfile.target_language ||
            /jepang|japanese|\bjp\b|\bja\b|日本/i.test(activeProfile.target_language);
          const targetLangLabel = getReadableLanguageName(activeProfile.target_language);
          const cefrCode = JLPT_TO_CEFR_MAP[stats.stageCode] ?? 'A1';
          const effectiveScale: 'jlpt' | 'cefr' = isJapaneseTarget
            ? levelDisplayScale
            : 'cefr';
          const scaleLevels =
            effectiveScale === 'jlpt'
              ? (['N5', 'N4', 'N3', 'N2', 'N1'] as const)
              : (['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const);
          const activeLvl =
            effectiveScale === 'jlpt' ? stats.stageCode : cefrCode;
          const manualCode =
            activeProfile.jlpt_level && activeProfile.jlpt_level !== 'auto'
              ? activeProfile.jlpt_level
              : null;
          const isNonCefrManual =
            !isJapaneseTarget &&
            Boolean(manualCode && !/^[ABC][12]$/.test(manualCode));

          const primaryLevelText = isJapaneseTarget
            ? effectiveScale === 'jlpt'
              ? stats.stageLabel
              : `CEFR ${cefrCode} · ${CEFR_DESC_MAP[cefrCode]}`
            : isNonCefrManual && manualCode
              ? `${getLevelLabel(manualCode)} · ${CEFR_DESC_MAP[cefrCode]}`
              : `CEFR ${cefrCode} · ${CEFR_DESC_MAP[cefrCode]}`;

          const equivSublabel = isJapaneseTarget
            ? effectiveScale === 'jlpt'
              ? `Setara CEFR ${cefrCode}`
              : `Setara ${stats.stageCode === 'Native' ? 'Native' : `JLPT ${stats.stageCode}`}`
            : isNonCefrManual
              ? `Setara CEFR ${cefrCode}`
              : null;

          return (
            <div
              className="py-5 border-b space-y-2.5"
              style={{ borderColor: 'var(--border-subtle, #333537)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className="text-xs font-medium"
                  style={{ color: 'var(--text-muted, #9aa0a6)' }}
                >
                  Level Bahasa · {targetLangLabel}
                </div>
                {isJapaneseTarget && (
                  <div
                    className="inline-flex items-center gap-1.5 text-xs"
                    role="group"
                    aria-label="Skala tampilan level bahasa"
                  >
                    <button
                      type="button"
                      onClick={() => setLevelDisplayScale('jlpt')}
                      className={`cursor-pointer transition-colors ${
                        levelDisplayScale === 'jlpt'
                          ? 'font-semibold'
                          : 'hover:text-[var(--text-primary,#e3e3e3)]'
                      }`}
                      style={{
                        color:
                          levelDisplayScale === 'jlpt'
                            ? 'var(--accent, #a8c7fa)'
                            : 'var(--text-muted, #9aa0a6)',
                      }}
                    >
                      JLPT
                    </button>
                    <span
                      aria-hidden="true"
                      style={{ color: 'var(--border-subtle, #333537)' }}
                    >
                      |
                    </span>
                    <button
                      type="button"
                      onClick={() => setLevelDisplayScale('cefr')}
                      className={`cursor-pointer transition-colors ${
                        levelDisplayScale === 'cefr'
                          ? 'font-semibold'
                          : 'hover:text-[var(--text-primary,#e3e3e3)]'
                      }`}
                      style={{
                        color:
                          levelDisplayScale === 'cefr'
                            ? 'var(--accent, #a8c7fa)'
                            : 'var(--text-muted, #9aa0a6)',
                      }}
                    >
                      CEFR
                    </button>
                  </div>
                )}
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                  <span
                    className="text-base sm:text-lg font-semibold"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    {primaryLevelText}
                  </span>
                  {equivSublabel && (
                    <span
                      className="text-xs"
                      style={{ color: 'var(--text-muted, #9aa0a6)' }}
                    >
                      {equivSublabel}
                    </span>
                  )}
                </div>
                <span
                  className="text-xs font-medium tabular-nums shrink-0"
                  style={{ color: 'var(--accent, #a8c7fa)' }}
                >
                  {stats.stageProgressPct}%
                </span>
              </div>
              <div
                className="h-1 rounded-full overflow-hidden"
                style={{ backgroundColor: 'var(--bg-elevated, #282a2c)' }}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${stats.stageProgressPct}%`,
                    backgroundColor: 'var(--accent, #a8c7fa)',
                  }}
                />
              </div>
              <div
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums"
                style={{ color: 'var(--text-muted, #9aa0a6)' }}
              >
                {scaleLevels.map((lvl, idx) => {
                  const selected = activeLvl === lvl;
                  const canEdit = Boolean(isOwnProfile && onSaveProfile);
                  return (
                    <React.Fragment key={lvl}>
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const updated = {
                              ...activeProfile,
                              jlpt_level: lvl as ExtendedUserProfile['jlpt_level'],
                            };
                            setForm(updated);
                            const res = await onSaveProfile!(updated);
                            if (res.ok) {
                              toast.success(`Level diubah ke ${lvl}`);
                            }
                          }}
                          className={`cursor-pointer transition-colors ${
                            selected
                              ? 'font-semibold'
                              : 'hover:text-[var(--text-primary,#e3e3e3)]'
                          }`}
                          style={
                            selected
                              ? { color: 'var(--accent, #a8c7fa)' }
                              : undefined
                          }
                        >
                          {lvl}
                        </button>
                      ) : (
                        <span
                          className={selected ? 'font-semibold' : undefined}
                          style={
                            selected
                              ? { color: 'var(--accent, #a8c7fa)' }
                              : undefined
                          }
                        >
                          {lvl}
                        </span>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Row 3: Distribusi Input (flat directly on canvas) */}
        {(() => {
          const splitSum = Math.max(
            0.01,
            stats.listeningHours + stats.readingHours + stats.studyHours
          );
          const lPct =
            stats.listeningPct ??
            Math.round((stats.listeningHours / splitSum) * 100);
          const rPct =
            stats.readingPct ??
            Math.round((stats.readingHours / splitSum) * 100);
          const sPct = stats.studyPct ?? Math.max(0, 100 - lPct - rPct);
          const inputSum = stats.listeningHours + stats.readingHours;
          const inLPct =
            stats.inputListeningPct ??
            (inputSum > 0
              ? Math.round((stats.listeningHours / inputSum) * 100)
              : 0);
          const inRPct =
            stats.inputReadingPct ??
            (inputSum > 0 ? Math.max(0, 100 - inLPct) : 0);

          return (
            <div
              className="py-5 border-b space-y-2.5"
              style={{ borderColor: 'var(--border-subtle, #333537)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-medium"
                  style={{ color: 'var(--text-muted, #9aa0a6)' }}
                >
                  Distribusi Input
                </span>
                <span
                  className="text-xs font-medium tabular-nums"
                  style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                >
                  L/R {inLPct}%/{inRPct}%
                </span>
              </div>

              <div
                className="h-1 rounded-full overflow-hidden flex"
                style={{ backgroundColor: 'var(--bg-elevated, #282a2c)' }}
              >
                {lPct > 0 && (
                  <div
                    className="h-full"
                    style={{
                      width: `${lPct}%`,
                      backgroundColor: 'var(--accent, #a8c7fa)',
                    }}
                  />
                )}
                {rPct > 0 && (
                  <div
                    className="h-full bg-[#9aa0a6]"
                    style={{ width: `${rPct}%` }}
                  />
                )}
                {sPct > 0 && (
                  <div
                    className="h-full bg-[#5f6368]"
                    style={{ width: `${sPct}%` }}
                  />
                )}
              </div>

              <div className="space-y-1.5 text-xs pt-0.5">
                <div className="flex items-center justify-between">
                  <span
                    className="inline-flex items-center gap-2"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: 'var(--accent, #a8c7fa)' }}
                    />
                    Listening
                  </span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    {stats.listeningHours}j{' '}
                    <span
                      className="font-normal"
                      style={{ color: 'var(--text-muted, #9aa0a6)' }}
                    >
                      ({lPct}%)
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span
                    className="inline-flex items-center gap-2"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#9aa0a6]" />
                    Reading
                  </span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    {stats.readingHours}j{' '}
                    <span
                      className="font-normal"
                      style={{ color: 'var(--text-muted, #9aa0a6)' }}
                    >
                      ({rPct}%)
                    </span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span
                    className="inline-flex items-center gap-2"
                    style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                  >
                    <span className="w-2 h-2 rounded-full bg-[#5f6368]" />
                    Anki / Study
                  </span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    {stats.studyHours}j{' '}
                    <span
                      className="font-normal"
                      style={{ color: 'var(--text-muted, #9aa0a6)' }}
                    >
                      ({sPct}%)
                    </span>
                  </span>
                </div>
                <div
                  className="pt-2 flex items-center justify-between border-t"
                  style={{
                    borderColor: 'var(--border-subtle, #333537)',
                    color: 'var(--text-muted, #9aa0a6)',
                  }}
                >
                  <span>Kartu Anki</span>
                  <span
                    className="font-medium tabular-nums"
                    style={{ color: 'var(--text-primary, #e3e3e3)' }}
                  >
                    +{stats.totalCards.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Media Showcase & Unlocked Achievements — flat directly on canvas */}
      <div className={`grid gap-6 ${embedded ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
        <section
          className={`${
            embedded ? '' : 'lg:col-span-7'
          } py-5 space-y-3 min-w-0 overflow-hidden`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3
              className="font-semibold text-sm truncate"
              style={{ color: 'var(--text-primary, #e3e3e3)' }}
            >
              Media Dipelajari
            </h3>
            <span
              className="text-xs tabular-nums font-medium shrink-0"
              style={{ color: 'var(--text-muted, #9aa0a6)' }}
            >
              {showcaseMedia.length} / {topMedia.length}
            </span>
          </div>

          {topMedia.length === 0 ? (
            <div
              className="py-6 text-xs"
              style={{ color: 'var(--text-muted, #9aa0a6)' }}
            >
              Belum ada media tercatat. Mulai catat sesi dari Katalog Media!
            </div>
          ) : (
            <div
              className="divide-y"
              style={{ borderColor: 'var(--border-subtle, #333537)' }}
            >
              {showcaseMedia.map((media) => {
                const meta = getCategoryMeta(media.category);
                const resolvedSrc =
                  media.source ||
                  mediaSourceByTitle.get(media.title.trim().toLowerCase()) ||
                  '';
                const dest =
                  media.category !== 'study'
                    ? getCatalogMediaDestinations({
                        title: media.title,
                        category: media.category,
                      })
                    : null;
                const readerUrl = getPhiliaReaderUrl(
                  media.title,
                  media.category
                );
                const linkLabel =
                  media.category === 'video' ? 'Buka Video' : dest?.primary.shortLabel;
                const coverClass =
                  media.category === 'video'
                    ? 'w-20 h-12 rounded-md shrink-0'
                    : media.category === 'study'
                      ? 'w-12 h-12 rounded-md shrink-0'
                      : 'w-11 h-16 rounded-md shrink-0';
                return (
                  <div
                    key={`${media.title}-${media.category}`}
                    className="flex items-center gap-3 py-3 min-w-0 overflow-hidden"
                    style={{ borderColor: 'var(--border-subtle, #333537)' }}
                  >
                    <MediaCover
                      title={media.title}
                      category={media.category}
                      source={resolvedSrc}
                      className={coverClass}
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span
                        className="text-[10.5px] font-medium uppercase tracking-wider"
                        style={{ color: 'var(--text-muted, #9aa0a6)' }}
                      >
                        {meta.shortLabel}
                      </span>
                      <div
                        className="text-xs sm:text-sm font-medium truncate"
                        style={{ color: 'var(--text-primary, #e3e3e3)' }}
                      >
                        {toRomajiTitle(media.title)}
                      </div>
                      <div
                        className="text-xs tabular-nums"
                        style={{ color: 'var(--text-muted, #9aa0a6)' }}
                      >
                        {(media.totalMinutes / 60).toFixed(1)} jam · {media.sessions} sesi
                      </div>
                      {readerUrl ? (
                        <Link
                          to={readerUrl}
                          className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                          style={{ color: 'var(--accent, #a8c7fa)' }}
                        >
                          <BookOpen className="w-3 h-3" />
                          Baca di Philia
                        </Link>
                      ) : (
                        dest && (
                          <a
                            href={dest.primary.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium hover:underline"
                            style={{ color: 'var(--accent, #a8c7fa)' }}
                          >
                            <ExternalLink className="w-3 h-3" />
                            {linkLabel}
                          </a>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          className={`${embedded ? '' : 'lg:col-span-5'} db-section space-y-3`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="db-section-title">{t('profile.badges')}</h3>
            <span className="db-muted tabular-nums">
              {unlockedBadges.length} badge
            </span>
          </div>

          {unlockedBadges.length === 0 ? (
            <div className="db-ledger-list py-8 text-center">
              <p className="db-muted">{t('profile.noBadges')}</p>
            </div>
          ) : (
            <div className="db-ledger-list">
              {unlockedBadges.map((badge) => {
                const tierLabel = badge.rarity
                  ? badge.rarity.charAt(0).toUpperCase() +
                    badge.rarity.slice(1).toLowerCase()
                  : '';
                return (
                  <div key={badge.id} className="db-ledger-item">
                    <div className="db-ledger-row items-start">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <CheckCircle2
                          className="w-4 h-4 shrink-0 mt-0.5"
                          strokeWidth={1.5}
                          style={{ color: 'var(--db-status-ok)' }}
                        />
                        <div className="min-w-0 space-y-0.5">
                          <div
                            className="text-xs sm:text-sm font-semibold"
                            style={{ color: 'var(--db-ink)' }}
                          >
                            {badge.title}
                          </div>
                          <p className="db-muted leading-snug">
                            {badge.description}
                          </p>
                        </div>
                      </div>
                      <span className="db-faint shrink-0 pt-0.5">
                        {tierLabel}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Annual Activity Heatmap if full logs available */}
      {logs && logs.length > 0 && (
        <ActivityHeatmap
          logs={logs}
          dailyGoal={activeProfile.daily_goal_minutes}
        />
      )}

      {/* Recent Immersion Activity Log on Profile — flat list on canvas */}
      {recentLogs.length > 0 && (
        <section className="pt-5 border-t border-[var(--border-subtle,#333537)] space-y-2.5">
          <h3 className="font-semibold text-sm text-[var(--text-primary,#e3e3e3)]">
            Riwayat Sesi Terbaru
          </h3>
          <div className="divide-y divide-[var(--border-subtle,#333537)]">
            {recentLogs.map((log) => {
              const meta = getCategoryMeta(log.category);
              return (
                <div
                  key={log.id}
                  className="py-2.5 flex items-center justify-between gap-3 min-w-0"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <MediaCover
                      title={log.title}
                      category={log.category}
                      source={log.notes ?? ''}
                      className={
                        log.category === 'video'
                          ? 'w-20 h-11 rounded-md shrink-0'
                          : log.category === 'study'
                            ? 'w-11 h-11 rounded-md shrink-0'
                            : 'w-10 h-14 rounded-md shrink-0'
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-medium text-[var(--text-primary,#e3e3e3)] truncate">
                        {log.title}
                      </div>
                      <div className="text-xs text-[var(--text-muted,#9aa0a6)] tabular-nums truncate">
                        {meta.shortLabel} · {log.logged_date}
                        {log.cards_mined > 0
                          ? ` · +${log.cards_mined} kartu`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-medium tabular-nums text-[var(--text-secondary,#c4c7c5)] shrink-0">
                    {log.duration_minutes} mnt
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Community Directory — clean flat list on canvas */}
      <section className="pt-5 border-t border-[var(--border-subtle,#333537)] space-y-3">
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-[var(--text-muted,#9aa0a6)] shrink-0" />
            <h3 className="font-semibold text-sm text-[var(--text-primary,#e3e3e3)] truncate">
              Komunitas Pelajar
            </h3>
          </div>
          <span className="text-xs text-[var(--text-muted,#9aa0a6)] tabular-nums shrink-0">
            {membersList.length} pelajar
          </span>
        </div>

        {loadingMembers && membersList.length === 0 ? (
          <div className="divide-y divide-[var(--border-subtle,#333537)]">
            {[1, 2, 3].map((i) => (
              <div key={i} className="py-3">
                <div className="h-10 rounded-lg bg-[var(--bg-surface,#1e1f20)] animate-pulse" />
              </div>
            ))}
          </div>
        ) : membersList.length === 0 ? (
          <p className="py-4 text-xs text-[var(--text-muted,#9aa0a6)]">
            Belum ada profil publik lainnya yang terdaftar.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle,#333537)]">
            {membersList.map((member) => {
              const targetHandle = member.username || member.id;
              const rowContent = (
                <>
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <UserAvatar
                      name={member.name}
                      avatarUrl={member.avatarUrl}
                      sizeClass="w-10 h-10 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-[var(--text-primary,#e3e3e3)] truncate">
                        {member.name}
                        {member.stageCode && (
                          <span className="ml-1.5 text-xs font-normal text-[var(--text-muted,#9aa0a6)]">
                            · {member.stageCode}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[var(--text-muted,#9aa0a6)] truncate">
                        @{member.username || 'learner'} · {member.favoriteMedia}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 tabular-nums">
                    <div className="text-xs font-medium text-[var(--text-primary,#e3e3e3)]">
                      {member.totalHours.toLocaleString('id-ID')}j
                    </div>
                    <div className="text-[11px] text-[var(--text-muted,#9aa0a6)]">
                      {member.streak}h · {member.totalSessions ?? 0} sesi
                    </div>
                  </div>
                </>
              );

              return onInspectMember ? (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => onInspectMember(member.id)}
                  className="w-full py-3 px-1 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-surface,#1e1f20)]/60 rounded-lg transition cursor-pointer"
                >
                  {rowContent}
                </button>
              ) : (
                <Link
                  key={member.id}
                  to={`/u/${encodeURIComponent(targetHandle)}`}
                  className="w-full py-3 px-1 flex items-center justify-between gap-3 text-left hover:bg-[var(--bg-surface,#1e1f20)]/60 rounded-lg transition"
                >
                  {rowContent}
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
