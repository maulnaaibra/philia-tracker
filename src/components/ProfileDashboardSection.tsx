import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Flame,
  Globe,
  Image as ImageIcon,
  Link2,
  MessageSquare,
  Palette,
  Plus,
  Save,
  Share2,
  Sparkles,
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
  PROFILE_META_ICONS,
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
import { getLanguageLevels } from '../utils/stats';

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
        className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
          !selectedFrame
            ? 'border-rose-400 bg-rose-50'
            : 'border-slate-200 bg-white hover:border-rose-300'
        }`}
      >
        <UserAvatar
          name={name || 'User'}
          avatarUrl={avatarUrl}
          sizeClass="w-12 h-12"
          textSizeClass="text-xs"
          ringClass=""
          roundedClass="rounded-full"
        />
        <span className="text-[9px] font-bold text-slate-600">Tanpa</span>
      </button>
      {AVATAR_FRAMES.map((frame) => (
        <button
          key={frame.id}
          type="button"
          onClick={() => onSelectFrame(frame.id)}
          title={frame.label}
          className={`p-2 rounded-xl border flex flex-col items-center gap-1 transition-colors cursor-pointer ${
            selectedFrame === frame.id
              ? 'border-rose-400 bg-rose-50'
              : 'border-slate-200 bg-white hover:border-rose-300'
          }`}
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
          <span className="text-[9px] font-bold text-slate-600 truncate max-w-full">
            {frame.label}
          </span>
        </button>
      ))}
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
  const [catalogSearch, setCatalogSearch] = useState('');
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
    const q = catalogSearch.trim().toLowerCase();
    if (q) {
      return catalogQuickList.filter((item) =>
        item.title.toLowerCase().includes(q)
      );
    }
    // Campur semua kategori (round-robin) supaya tidak menumpuk di satu jenis.
    const byCat = new Map<string, CatalogQuickItem[]>();
    catalogQuickList.forEach((item) => {
      const list = byCat.get(item.category) ?? [];
      list.push(item);
      byCat.set(item.category, list);
    });
    const groups = [...byCat.values()];
    const out: CatalogQuickItem[] = [];
    for (let i = 0; out.length < catalogQuickList.length; i += 1) {
      let added = false;
      groups.forEach((list) => {
        const item = list[i];
        if (item) {
          out.push(item);
          added = true;
        }
      });
      if (!added) break;
    }
    return out;
  }, [catalogSearch, catalogQuickList]);

  const showcaseMedia = useMemo(() => topMedia.slice(0, 5), [topMedia]);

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
    setCatalogSearch('');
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
    setCatalogSearch('');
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
    const raw = activeProfile.created_at;
    if (!raw) return '';
    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('id-ID', {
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

      {/* Profile Hero Banner & Identity Card — Proportional Widescreen Banner (Never stretched/gepeng) */}
      <div className="card-pro overflow-hidden shadow-xl border border-slate-200/90">
        <div
          className={`relative w-full ${
            embedded ? 'h-44' : 'h-40 sm:h-56 lg:h-64'
          } overflow-hidden flex flex-col justify-between p-3.5 sm:p-6`}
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
          {!embedded && (
          <div className="mt-auto flex items-center justify-end gap-2 flex-wrap relative z-10 pl-32 sm:pl-40">
            <div className="flex items-center gap-2 text-white text-xs font-mono">
              <span className="px-2.5 py-0.5 rounded-md bg-black/55 backdrop-blur-xs border border-white/20 font-bold">
                Level {stats.stageCode}
              </span>
              <span className="px-2.5 py-0.5 rounded-md bg-black/55 backdrop-blur-xs border border-white/20 font-bold">
                Target JLPT {activeProfile.jlpt_target}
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

        <div className={`${embedded ? 'px-3 pb-4 pt-3' : 'px-5 sm:px-7 pb-6 pt-3'}`}>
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
                    : 'w-24 h-24 sm:w-28 sm:h-28 -mt-12 sm:-mt-16'
                } rounded-full bg-white p-1 shadow-xl border border-slate-200 shrink-0`}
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

              <div className="space-y-1 pt-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className={`${embedded ? 'text-lg' : 'text-xl sm:text-2xl'} font-extrabold text-slate-900`}>
                    {activeProfile.full_name}
                  </h2>
                  <span className="text-xs font-mono font-bold text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
                    @{activeProfile.username}
                  </span>
                  {embedded && (
                    <>
                      <span className="text-[10px] font-mono font-bold text-white bg-rose-600 px-2 py-0.5 rounded-md">
                        Level {stats.stageCode}
                      </span>
                      <span className="text-[10px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                        Target {activeProfile.jlpt_target}
                      </span>
                    </>
                  )}
                </div>

                {shownXp && (
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <span
                      className="px-2 py-0.5 rounded-md text-white text-[10px] font-extrabold"
                      style={{
                        background:
                          'linear-gradient(90deg, var(--app-accent-grad-from, #f43f5e), var(--app-accent-grad-to, #be123c))',
                      }}
                    >
                      Lv {shownXp.level} • {shownXp.title}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500">
                      {shownXp.xp.toLocaleString('id-ID')} EXP
                    </span>
                    <div className="h-1.5 w-28 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full"
                        style={{
                          width: `${shownXp.progressPct}%`,
                          background:
                            'linear-gradient(90deg, var(--app-accent-grad-from, #f43f5e), var(--app-accent-grad-to, #be123c))',
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-slate-400">
                      {shownXp.level >= 100
                        ? 'MAX'
                        : `${shownXp.currentLevelXp}/${shownXp.nextLevelXp}`}
                    </span>
                  </div>
                )}

                <p className="text-xs sm:text-sm text-slate-600 max-w-2xl leading-relaxed">
                  {activeProfile.bio ||
                    'Fokus membangun kebiasaan immersion bahasa Jepang setiap hari.'}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 font-semibold">
                    <img
                      src={PROFILE_META_ICONS.language}
                      alt="Bahasa"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                    Bahasa: {activeProfile.target_language}
                  </span>
                  {activeProfile.location && (
                    <span className="inline-flex items-center gap-1.5">
                      <img
                        src={PROFILE_META_ICONS.location}
                        alt="Lokasi"
                        className="w-4 h-4 object-contain shrink-0"
                      />
                      {activeProfile.location}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <img
                      src={PROFILE_META_ICONS.target}
                      alt="Target"
                      className="w-4 h-4 object-contain shrink-0"
                    />
                    Target: {activeProfile.daily_goal_minutes} mnt/hari
                  </span>
                  {joinedLabel && (
                    <span className="inline-flex items-center gap-1.5">
                      <img
                        src={PROFILE_META_ICONS.calendar}
                        alt="Bergabung"
                        className="w-4 h-4 object-contain shrink-0"
                      />
                      Bergabung sejak {joinedLabel}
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
              <div className="flex flex-wrap items-center gap-2 relative z-10">
                <div className="flex items-center gap-2 flex-wrap">
                  {isOwnProfile && (
                    <>
                      <button
                        type="button"
                        onClick={() => setShowQuickBgGallery((prev) => !prev)}
                        className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 backdrop-blur-md text-white border border-rose-400/40 text-xs font-bold inline-flex items-center gap-1.5 shadow-md transition cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Pilih Background Profil
                      </button>

                      <button
                        type="button"
                        onClick={() => bannerInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md text-white border border-white/25 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5 text-rose-400" />
                        Upload Gambar
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowQuickBgGallery(true);
                          window.setTimeout(() => {
                            const el = document.getElementById('banner-url-input');
                            el?.scrollIntoView({ block: 'center' });
                            (el as HTMLInputElement | null)?.focus();
                          }, 250);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md text-white border border-white/25 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5 text-rose-400" />
                        Pakai Link / Video
                      </button>
                    </>
                  )}

                  {!isOwnProfile && myId && (
                    <button
                      type="button"
                      disabled={blockBusy}
                      onClick={() => void handleToggleBlock()}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-60 ${
                        blockedByMe
                          ? 'bg-[#131314]/85 hover:bg-[var(--db-accent,var(--accent,#a8c7fa))] text-[var(--db-accent-contrast,var(--accent-on,#062e6f))] border-[var(--db-border,var(--border-subtle,#333537))]'
                          : 'bg-black/55 hover:bg-red-600/90 text-white border-white/25'
                      }`}
                    >
                      <Ban className="w-3.5 h-3.5" />
                      {blockedByMe ? 'Buka Blokir' : 'Blokir'}
                    </button>
                  )}

                  {!isOwnProfile && !blockedByMe && (
                    <Link
                      to={`/dashboard?tab=messages&to=${activeProfile.id}`}
                      className="px-3 py-1.5 rounded-xl bg-[var(--bg-surface,#1e1f20)]/85 hover:bg-rose-600 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Kirim Pesan
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="px-3 py-1.5 rounded-xl bg-white/95 hover:bg-white text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-rose-600" />
                    Bagikan Link Profil
                  </button>

                  {isOwnProfile && !isEditing && (
                    <button
                      type="button"
                      data-testid="edit-profile-btn"
                      onClick={() => handleOpenEditor('profile')}
                      className="px-3.5 py-1.5 rounded-xl bg-[var(--bg-surface,#1e1f20)]/85 hover:bg-[var(--bg-surface,#1e1f20)] text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      {t('profile.edit')}
                    </button>
                  )}
                </div>
              </div>
                )}
              </div>
            </div>

          </div>

          {splitFavorites(activeProfile.favorite_media).length > 0 && (
            <div className="mt-3 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600">
                Media Favorit
              </div>
              <div className="flex flex-wrap gap-2">
                {splitFavorites(activeProfile.favorite_media).map((title) => (
                  <div
                    key={title}
                    className="flex items-center gap-2 pl-1.5 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80"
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
                      className="text-[11px] font-bold text-slate-800 truncate max-w-44"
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

          {/* Public Share Link Bar */}
          {!embedded && (
          <div className="mt-5 p-3 rounded-xl bg-rose-50/70 border border-rose-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Globe className="w-4 h-4 text-rose-600 shrink-0" />
              <div className="text-xs text-slate-700 truncate">
                <span className="font-bold text-slate-900">
                  Link Dashboard Publik:
                </span>{' '}
                <span className="font-mono text-rose-700">
                  {window.location.origin}
                  {import.meta.env.BASE_URL}u/{activeProfile.username}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Salin Link
              </button>
              <a
                href={shareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka Tampilan Publik
              </a>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Lightweight Popup Modal for Edit Profil (no page scrolling, no heavy backdrop blur) */}
      {isOwnProfile &&
        isEditing &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="edit-profile-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Edit Profil"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setIsEditing(false);
            }}
            className="fixed inset-0 z-[80] bg-[var(--bg-page,#131314)]/75 flex items-center justify-center p-3 sm:p-5"
          >
            <form
              onSubmit={handleSubmitEdit}
              className="card-pro w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden rounded-2xl border border-rose-500/35 shadow-2xl animate-scale-in"
            >
              {/* Sticky Header */}
              <div className="shrink-0 border-b border-slate-100">
                <div className="flex items-center justify-between gap-2 px-5 py-3.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <Edit3 className="w-4 h-4 text-rose-600 shrink-0" />
                    <h3 className="font-extrabold text-sm sm:text-base text-slate-900 truncate">
                      Edit Profil & Kustomisasi
                    </h3>
                  </div>
                  <button
                    type="button"
                    data-testid="edit-profile-close"
                    aria-label="Tutup Edit Profil"
                    onClick={() => setIsEditing(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5 px-5 pb-3">
                  <button
                    type="button"
                    data-testid="edit-profile-tab-profile"
                    onClick={() => setEditTab('profile')}
                    className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      editTab === 'profile'
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                    }`}
                  >
                    Info Profil
                  </button>
                  <button
                    type="button"
                    data-testid="edit-profile-tab-media"
                    onClick={() => setEditTab('media')}
                    className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                      editTab === 'media'
                        ? 'bg-rose-600 border-rose-500 text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-rose-300'
                    }`}
                  >
                    Tampilan Media
                  </button>
                </div>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-5">
                {editTab === 'media' ? (
                  <JejakSettingsSection embedded />
                ) : (
                  <>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Sparkles className="w-3.5 h-3.5 text-rose-600" />
              Bingkai Avatar (gratis untuk member)
            </div>
            <AvatarFramePicker
              name={form.full_name}
              avatarUrl={form.avatar_url}
              selectedFrame={form.avatar_frame}
              onSelectFrame={handleSelectFrame}
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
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
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Username Publik (@handle)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-2.5 text-sm font-mono font-bold text-slate-400">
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
                  className="w-full pl-8 pr-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Bio / Status Belajar
            </label>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, bio: e.target.value }))
              }
              placeholder="Ceritakan target bahasa Jepang, metode belajar, atau media favoritmu..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
            />
          </div>

          {/* 1. GAMBAR SAMPUL / BANNER HEADER DASHBOARD PROFIL */}
          <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-200/80 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-rose-600" />
                <div>
                  <span className="text-xs font-extrabold text-slate-900 block">
                    Gambar Sampul / Banner Dashboard Profil
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Unggah gambar, atau tempel URL gambar / video (mp4/webm) / YouTube di bawah
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => bannerInputRef.current?.click()}
                  className="btn-crimson px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Unggah Gambar Banner dari Perangkat
                </button>

                {form.banner_url && (
                  <button
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, banner_url: null }));
                      setBannerUrlInput('');
                    }}
                    className="px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-600 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus Gambar
                  </button>
                )}
              </div>
            </div>

            {/* Paste Banner URL */}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={bannerUrlInput}
                onChange={(e) => setBannerUrlInput(e.target.value)}
                placeholder="https://gambar.jpg (boleh beberapa, pisahkan baris baru)"
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={handleApplyBannerUrl}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-rose-600 cursor-pointer"
              >
                Pasang Banner
              </button>
            </div>

            {/* Slideshow banner aktif */}
            {splitBannerUrls(form.banner_url).length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                  <span>
                    Slideshow banner aktif (
                    {splitBannerUrls(form.banner_url).length}/
                    {MAX_BANNER_SLIDES}):
                  </span>
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, banner_url: '' }))}
                    className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                  >
                    Hapus semua
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {splitBannerUrls(form.banner_url).map((url, index) => (
                    <div
                      key={`${url}-${index}`}
                      className="relative w-20 h-12 rounded-lg overflow-hidden border border-slate-200 bg-slate-100"
                    >
                      <div
                        className="w-full h-full bg-cover bg-center"
                        style={{ backgroundImage: `url("${url}")` }}
                      />
                      <span className="absolute bottom-0.5 left-1 px-1 rounded bg-black/55 text-white text-[9px] font-bold">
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
                        className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/60 hover:bg-red-600 text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Scenery Image Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-slate-600">
                Preset Gambar Pemandangan Jepang (klik beberapa untuk slideshow):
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
                      className={`p-1.5 rounded-xl border text-left transition cursor-pointer ${
                        selected
                          ? 'border-rose-600 bg-rose-50 ring-2 ring-rose-500/20'
                          : 'border-slate-200 bg-white hover:border-rose-300'
                      }`}
                    >
                      <div
                        className="h-12 rounded-lg bg-cover bg-center"
                        style={{ backgroundImage: `url("${preset.url}")` }}
                      />
                      <div className="text-[11px] font-bold text-slate-800 mt-1 flex items-center justify-between">
                        <span className="truncate">{preset.label}</span>
                        {selected && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Gradient Themes */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
                <Palette className="w-3.5 h-3.5 text-rose-600" />
                Atau Pilih Tema Gradasi Warna Header:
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
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        active
                          ? 'border-rose-600 bg-rose-50/70 ring-2 ring-rose-500/20'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div
                        className="h-7 rounded-lg"
                        style={{ background: theme.backgroundStyle }}
                      />
                      <div className="text-[11px] font-bold text-slate-800 mt-1.5 flex items-center justify-between">
                        <span className="truncate">{theme.name}</span>
                        {active && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. FOTO PROFIL / AVATAR */}

          {/* 3. BACKGROUND / WALLPAPER SELURUH HALAMAN DASHBOARD */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-800">
                Wallpaper / Background Seluruh Halaman Dashboard
              </div>
              <div className="text-[11px] text-slate-500">
                Ganti gambar latar belakang utama di seluruh halaman website
                Philia Tracker
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => wallpaperInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[var(--bg-surface,#1e1f20)] hover:bg-[var(--bg-elevated,#282a2c)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Unggah Wallpaper Seluruh Dashboard
              </button>
              {appearance.preset === 'custom' && (
                <button
                  type="button"
                  onClick={() => {
                    setAppearance(DEFAULT_APPEARANCE);
                    saveAppearanceSettings(DEFAULT_APPEARANCE);
                    toast.success('Wallpaper dashboard direset ke default.');
                  }}
                  className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:text-rose-600 cursor-pointer"
                >
                  Reset Wallpaper
                </button>
              )}
            </div>
          </div>

          {/* Target bahasa yang sedang dipelajari */}
          <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-200/80 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="target-language"
                className="text-xs font-bold text-slate-800"
              >
                Target Bahasa
              </label>
              <span className="text-[11px] text-slate-500">
                Level di bawah mengikuti bahasa ini
              </span>
            </div>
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
              className="w-full sm:max-w-xs px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-rose-500"
            >
              {LEARNING_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          {/* Current JLPT Level, JLPT Target, Location, Discord */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                Level Bahasa Saat Ini — JLPT / CEFR
              </label>
              <span className="text-[11px] text-slate-500">
                Pilih level JLPT atau CEFR (A1–C2)
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {getLanguageLevels(form.target_language).map(
                ({ code: lvl }) => {
                  const activeLvl =
                    form.jlpt_level && form.jlpt_level !== 'auto'
                      ? form.jlpt_level
                      : stats.stageCode;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, jlpt_level: lvl as ExtendedUserProfile['jlpt_level'] }))
                      }
                      className={`py-2 rounded-xl text-xs font-mono font-bold border transition cursor-pointer ${
                        activeLvl === lvl
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Target Level
              </label>
              <div className="flex gap-1.5">
                {getLanguageLevels(form.target_language).map(({ code: lvl }) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        jlpt_target: lvl as typeof prev.jlpt_target,
                      }))
                    }
                    className={`flex-1 py-2 rounded-xl text-xs font-mono font-bold border transition cursor-pointer ${
                      form.jlpt_target === lvl
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-rose-300'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Lokasi / Kota
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, location: e.target.value }))
                }
                placeholder="Contoh: Jakarta, Indonesia"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
              />
            </div>

            <div className="sm:col-span-3 space-y-2.5" data-testid="edit-profile-socials">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-bold text-slate-700">
                  Media Sosial (Bebas tambah berapa saja)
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
                  className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-600 hover:text-white text-[11px] font-bold text-rose-700 inline-flex items-center gap-1 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Media Sosial
                </button>
              </div>

              {(form.social_links ?? []).length === 0 ? (
                <p className="text-[11px] text-slate-500 rounded-xl bg-slate-50 border border-dashed border-slate-200 px-3 py-2.5">
                  Belum ada media sosial. Klik <b>+ Tambah Media Sosial</b> untuk
                  menambahkan Discord, Instagram, X, TikTok, YouTube, GitHub, dan
                  lainnya.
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
                        <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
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
                          className="w-36 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 shrink-0"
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
                          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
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
                          className="p-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-300 cursor-pointer shrink-0"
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

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Media Favorit (Tampil di Header Profil)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={favDraft}
                  onChange={(e) => {
                    setFavDraft(e.target.value);
                    setCatalogSearch(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addFavorite(favDraft);
                    }
                  }}
                  placeholder="Ketik judul lalu Enter, atau klik saran di bawah"
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                />
                <select
                  value={form.favorite_category}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      favorite_category: e.target.value as PrimaryMediaCategory,
                    }))
                  }
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-700"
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
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Tambah
                </button>
              </div>

              {splitFavorites(form.favorite_media).length > 0 && (
                <p className="text-[10px] font-semibold text-amber-600">
                  Jangan lupa klik “Simpan Perubahan” di bawah agar media
                  favorit tersimpan ke profil.
                </p>
              )}
              {splitFavorites(form.favorite_media).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {splitFavorites(form.favorite_media).map((title) => (
                    <span
                      key={title}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-semibold text-rose-700"
                    >
                      <span className="truncate max-w-64">{title}</span>
                      <button
                        type="button"
                        onClick={() => removeFavorite(title)}
                        aria-label={`Hapus ${title}`}
                        className="text-rose-500 hover:text-rose-800 cursor-pointer"
                      >
                        &times;
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {splitFavorites(form.favorite_media).length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Link dari katalog
                  </div>
                  {splitFavorites(form.favorite_media).map((title) => {
                    const dest = getCatalogMediaDestinations({
                      title,
                      category: form.favorite_category,
                    });
                    return (
                      <div
                        key={title}
                        className="flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="truncate text-slate-600">{title}</span>
                        {dest ? (
                          <a
                            href={dest.primary.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 font-bold text-rose-600 hover:underline"
                          >
                            Buka di {dest.primary.shortLabel}
                          </a>
                        ) : (
                          <span className="shrink-0 text-slate-400">
                            belum ada link
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pr-1">
                {matchingCatalogSuggestions.slice(0, 60).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addFavorite(item.title, item.category)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-[11px] font-semibold text-slate-700 hover:text-rose-700 inline-flex items-center gap-1.5 max-w-72 cursor-pointer"
                  >
                    <span className="truncate max-w-56">{item.title}</span>
                    <span className="shrink-0 px-1 rounded bg-white border border-slate-200 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                      {getCategoryMeta(item.category).shortLabel}
                    </span>
                  </button>
                ))}
              </div>
              {matchingCatalogSuggestions.length > 60 && (
                <p className="text-[10px] text-slate-400">
                  {matchingCatalogSuggestions.length} judul cocok — ketik untuk
                  mempersempit.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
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
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
              />

              <label className="flex items-center gap-2 pt-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_public}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      is_public: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                Izinkan orang lain melihat dashboard profil saya
              </label>
            </div>
          </div>

                  </>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="shrink-0 flex items-center justify-between gap-2 px-5 py-3 border-t border-slate-100 bg-white">
                {editTab === 'media' ? (
                  <>
                    <span className="text-[11px] text-slate-500">
                      Pilihan media langsung tersimpan otomatis.
                    </span>
                    <button
                      type="button"
                      data-testid="edit-profile-media-done"
                      onClick={() => setIsEditing(false)}
                      className="btn-crimson px-5 py-2 rounded-xl text-xs font-bold cursor-pointer ml-auto"
                    >
                      Selesai
                    </button>
                  </>
                ) : (
                  <div className="flex items-center justify-end gap-2 w-full">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      data-testid="edit-profile-save"
                      disabled={saving}
                      className="btn-crimson px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {saving ? 'Menyimpan...' : 'Simpan Perubahan Profil'}
                    </button>
                  </div>
                )}
              </div>
            </form>
          </div>,
          document.getElementById('root') ?? document.body
        )}

      {/* 4 Public Dashboard Stat Cards */}
      <div
        className={`grid ${
          embedded ? 'grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'
        } gap-3 sm:gap-4`}
      >
        <div className="card-pro p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Total Immersion
            </span>
            <Clock className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
            {stats.totalHours.toFixed(1)} Jam
          </div>
          <div className="text-xs font-medium text-slate-500">
            {stats.totalSessions} sesi tercatat • Hari ini {stats.todayMinutes}m
          </div>
        </div>

        <div className="card-pro p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t('profile.streakConsistency')}
            </span>
            <Flame className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums">
            {stats.streak} Hari
          </div>
          <div className="text-xs font-medium text-slate-500">
            {t('profile.bestStreakLine', { days: stats.longestStreak })}
          </div>
        </div>

        <div className="card-pro p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Level Bahasa
            </span>
            <Award className="w-4 h-4 text-rose-600" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-extrabold text-slate-900">
              {stats.stageLabel}
            </span>
            <span className="text-xs font-mono text-rose-600 font-bold shrink-0">
              {stats.stageProgressPct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-rose-100 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-rose-600 to-rose-400 rounded-full"
              style={{ width: `${stats.stageProgressPct}%` }}
            />
          </div>
          {isOwnProfile && onSaveProfile && (
            <div className="flex items-center gap-1 flex-wrap pt-0.5">
              {(['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'N5', 'N4', 'N3', 'N2', 'N1'] as const).map(
                (lvl) => {
                  const activeLvl =
                    activeProfile.jlpt_level &&
                    activeProfile.jlpt_level !== 'auto'
                      ? activeProfile.jlpt_level
                      : stats.stageCode;
                  const selected = activeLvl === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={async () => {
                        const updated = { ...activeProfile, jlpt_level: lvl as ExtendedUserProfile['jlpt_level'] };
                        setForm(updated);
                        const res = await onSaveProfile(updated);
                        if (res.ok) {
                          toast.success(`Level JLPT diubah ke ${lvl}`);
                        }
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition cursor-pointer ${
                        selected
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-rose-300'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                }
              )}
            </div>
          )}
        </div>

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
            <div className="card-pro p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Distribusi Input
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
                  L/R {inLPct}%/{inRPct}%
                </span>
              </div>

              <div className="h-2 rounded-full bg-slate-200 overflow-hidden flex">
                {lPct > 0 && (
                  <div
                    className="h-full bg-[var(--db-accent,var(--accent,#a8c7fa))]"
                    style={{ width: `${lPct}%` }}
                  />
                )}
                {rPct > 0 && (
                  <div
                    className="h-full bg-indigo-400"
                    style={{ width: `${rPct}%` }}
                  />
                )}
                {sPct > 0 && (
                  <div
                    className="h-full bg-[var(--db-accent,var(--accent,#a8c7fa))]"
                    style={{ width: `${sPct}%` }}
                  />
                )}
              </div>

              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                    <span className="w-2 h-2 rounded-full bg-[var(--db-accent,var(--accent,#a8c7fa))]" />
                    Listening
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {stats.listeningHours}j{' '}
                    <span className="text-slate-500 font-normal">({lPct}%)</span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                    <span className="w-2 h-2 rounded-full bg-indigo-400" />
                    Reading
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {stats.readingHours}j{' '}
                    <span className="text-slate-500 font-normal">({rPct}%)</span>
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                    <span className="w-2 h-2 rounded-full bg-[var(--db-accent,var(--accent,#a8c7fa))]" />
                    Anki / Study
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    {stats.studyHours}j{' '}
                    <span className="text-slate-500 font-normal">({sPct}%)</span>
                  </span>
                </div>
              </div>

              <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <BookOpen className="w-3 h-3 text-rose-600" />
                  Kartu Anki
                </span>
                <span className="font-mono font-bold text-slate-900">
                  +{stats.totalCards.toLocaleString('id-ID')}
                </span>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Media Showcase & Unlocked Achievements */}
      <div className={`grid gap-5 ${embedded ? 'grid-cols-1' : 'lg:grid-cols-12'}`}>
        <div
          className={`${
            embedded ? '' : 'lg:col-span-7'
          } card-pro p-5 space-y-4 min-w-0 overflow-hidden`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h3
                className="font-semibold text-sm truncate"
                style={{ color: 'var(--text-primary, #e3e3e3)' }}
              >
                {t('profile.mediaLearned', { name: activeProfile.full_name })}
              </h3>
              <p
                className="text-xs mt-0.5"
                style={{ color: 'var(--text-secondary, #c4c7c5)' }}
              >
                Daftar anime, novel, manga, dan media dengan akumulasi jam tertinggi.
              </p>
            </div>
            <span
              className="text-xs tabular-nums font-medium shrink-0"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              {showcaseMedia.length} / {topMedia.length} Judul
            </span>
          </div>

          {topMedia.length === 0 ? (
            <div
              className="py-8 text-center text-xs"
              style={{ color: 'var(--text-secondary, #c4c7c5)' }}
            >
              Belum ada media tercatat. Mulai catat sesi dari Katalog Media!
            </div>
          ) : (
            <div
              className={`grid ${embedded ? 'grid-cols-1' : 'sm:grid-cols-2'} gap-x-4 divide-y sm:divide-y-0`}
              style={{ borderColor: 'var(--border-subtle, #333537)' }}
            >
              {showcaseMedia.map((media) => {
                const meta = getCategoryMeta(media.category);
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
                return (
                  <div
                    key={`${media.title}-${media.category}`}
                    className="flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-lg transition min-w-0 overflow-hidden sm:border-b hover:bg-[var(--bg-elevated,rgba(255,255,255,0.04))]"
                    style={{ borderColor: 'var(--border-subtle, #333537)' }}
                  >
                    <MediaCover
                      title={media.title}
                      category={media.category}
                      className="w-11 h-16 rounded-md shrink-0"
                    />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <span
                        className="text-[10.5px] font-medium uppercase tracking-wider"
                        style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                      >
                        {meta.shortLabel}
                      </span>
                      <div
                        className="text-xs font-semibold truncate"
                        style={{ color: 'var(--text-primary, #e3e3e3)' }}
                      >
                        {toRomajiTitle(media.title)}
                      </div>
                      <div
                        className="text-[11px] tabular-nums"
                        style={{ color: 'var(--text-secondary, #c4c7c5)' }}
                      >
                        {(media.totalMinutes / 60).toFixed(1)} jam · {media.sessions} sesi
                      </div>
                      {readerUrl ? (
                        <Link
                          to={readerUrl}
                          className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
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
                            className="inline-flex items-center gap-1 text-[11px] font-medium hover:underline"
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
        </div>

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

      {/* Recent Immersion Activity Log on Profile */}
      {recentLogs.length > 0 && (
        <div className="card-pro p-5 space-y-3.5">
          <h3 className="font-extrabold text-slate-900 text-sm">
            Riwayat Sesi Terbaru ({activeProfile.full_name})
          </h3>
          <div className="divide-y divide-slate-100">
            {recentLogs.map((log) => {
              const meta = getCategoryMeta(log.category);
              return (
                <div
                  key={log.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MediaCover
                      title={log.title}
                      category={log.category}
                      source={log.notes ?? ''}
                      className="w-10 h-14 rounded-lg shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {log.title}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {meta.shortLabel} • {log.logged_date}
                        {log.cards_mined > 0
                          ? ` • +${log.cards_mined} kartu`
                          : ''}
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-mono font-bold text-rose-700 shrink-0">
                    {log.duration_minutes} mnt
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Community Directory: Inspect Other Learners' Real Profile Dashboards */}
      <div className="card-pro p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-rose-600" />
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm">
                Direktori Profil Pelajar Aktif (Cek Dashboard Komunitas)
              </h3>
              <p className="text-xs text-slate-500">
                Data asli pengguna yang terhubung di database — klik untuk melihat
                foto profil, streak, dan media favorit mereka.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-bold text-slate-500 shrink-0">
            {membersList.length} Pelajar
          </span>
        </div>

        {loadingMembers && membersList.length === 0 ? (
          <div
            className={`grid ${
              embedded ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'
            } gap-3`}
          >
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl bg-slate-100/80 animate-pulse border border-slate-200/70"
              />
            ))}
          </div>
        ) : membersList.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
            Belum ada profil publik lainnya yang terdaftar di database.
          </div>
        ) : (
          <div
            className={`grid ${
              embedded ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'
            } gap-3`}
          >
            {membersList.map((member) => {
              const targetHandle = member.username || member.id;
              return (
                <div
                  key={member.id}
                  className="p-3.5 rounded-xl bg-slate-50 hover:bg-rose-50/50 border border-slate-200/80 hover:border-rose-300 flex items-center justify-between gap-3 transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      name={member.name}
                      avatarUrl={member.avatarUrl}
                      sizeClass="w-12 h-12"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-extrabold text-slate-900 truncate flex items-center gap-1.5">
                        <span className="truncate">{member.name}</span>
                        {member.stageCode && (
                          <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200 text-[9px] font-mono text-rose-700 shrink-0">
                            {member.stageCode}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        @{member.username || 'learner'} • {member.favoriteMedia}
                      </div>
                      <div className="text-[11px] font-mono text-rose-600 font-bold">
                        {member.totalHours.toLocaleString('id-ID')}j • {member.streak}h streak •{' '}
                        {member.totalSessions ?? 0} sesi
                      </div>
                    </div>
                  </div>

                  {onInspectMember ? (
                    <button
                      type="button"
                      onClick={() => onInspectMember(member.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-[11px] font-bold text-rose-600 transition shrink-0 cursor-pointer"
                    >
                      Cek Profil
                    </button>
                  ) : (
                    <Link
                      to={`/u/${encodeURIComponent(targetHandle)}`}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-600 hover:text-white border border-slate-200 text-[11px] font-bold text-rose-600 transition shrink-0"
                    >
                      Cek Profil
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
