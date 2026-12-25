import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Compass,
  Flame,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Phone,
  Settings,
  Trophy,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  validateAndNormalizeEmail,
  validateAndNormalizePhone,
} from '../lib/authValidation';
import {
  signInWithPhoneOrFallback,
  signUpWithPhoneOrFallback,
} from '../lib/phoneAuth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  fetchCommunityActivityFeed,
  fetchCommunityLeaderboard,
} from '../lib/profileMeta';
import {
  JLPT_MILESTONES,
  type CommunityFeedItem,
  type CommunityLearner,
} from '../lib/publicShowcase';
import { useCatalog } from '../lib/catalogLoader';
import { AnimatedNumber } from '../components/AnimatedNumber';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { DiscordSignInButton } from '../components/DiscordSignInButton';
import { MediaCover } from '../components/MediaCover';
import { Reveal } from '../components/Reveal';
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/AuthContext';
import { PhiliaLogo } from '../components/PhiliaLogo';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ZenIslandHero } from '../components/scene3d/ZenIslandHero';
import { EditorialPreloader } from '../components/landing/EditorialPreloader';
import { EditorialHero } from '../components/landing/EditorialHero';
import { KineticMarquee } from '../components/landing/KineticMarquee';
import { EditorialBento } from '../components/landing/EditorialBento';
import { EditorialStats } from '../components/landing/EditorialStats';
import { EditorialFooter } from '../components/landing/EditorialFooter';
import { CATALOG_TOTAL } from '../lib/mediaCovers';
import { useI18n } from '../lib/i18n';

interface CatalogPreviewItem {
  id: string;
  section: string;
  category: string;
  difficultyTier: string;
  title: string;
  romajiTitle?: string;
  description: string;
  coverImage?: string;
  isNsfw?: boolean;
}

const LANDING_PREVIEW_SECTIONS = [
  'Novels',
  'Anime',
  'Manga',
  'Visual Novels',
  'Drama & TV',
  'Podcasts',
  'Movies',
  'Video Games',
  'YouTube',
  'VTubers',
];

function pickLandingPreview(
  catalog: CatalogPreviewItem[],
  excludeIds: Set<string> = new Set()
): CatalogPreviewItem[] {
  const all = catalog.filter((item) => !item.isNsfw);
  if (all.length === 0) return [];
  const bySection = new Map<string, CatalogPreviewItem[]>();
  for (const item of all) {
    const list = bySection.get(item.section) ?? [];
    list.push(item);
    bySection.set(item.section, list);
  }

  const sections = [...LANDING_PREVIEW_SECTIONS];
  for (let i = sections.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [sections[i], sections[j]] = [sections[j], sections[i]];
  }

  const picked: CatalogPreviewItem[] = [];
  for (const section of sections) {
    if (picked.length >= 6) break;
    const list = bySection.get(section) ?? [];
    if (list.length === 0) continue;
    const fresh = list.filter((item) => !excludeIds.has(item.id));
    const pool = fresh.length > 0 ? fresh : list;
    picked.push(pool[Math.floor(Math.random() * pool.length)]);
  }

  return picked;
}

export const LandingPage: React.FC = () => {
  const { t } = useI18n();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const isCloudLoggedIn = Boolean(user);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { items: loadedCatalog } = useCatalog<CatalogPreviewItem>();
  const [catalogPreview, setCatalogPreview] = useState<CatalogPreviewItem[]>([]);
  const [catalogCycle, setCatalogCycle] = useState(0);

  useEffect(() => {
    if (loadedCatalog.length === 0) return;
    setCatalogPreview((prev) =>
      prev.length > 0 ? prev : pickLandingPreview(loadedCatalog)
    );
    const rotate = window.setInterval(() => {
      setCatalogPreview((prev) =>
        pickLandingPreview(
          loadedCatalog,
          new Set(prev.map((item) => item.id))
        )
      );
      setCatalogCycle((c) => c + 1);
    }, 5000);
    return () => window.clearInterval(rotate);
  }, [loadedCatalog]);
  const [isSignUp, setIsSignUp] = useState(false);
  const [loginMethod, setLoginMethod] = useState<'email' | 'phone'>('email');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [calcMinutes, setCalcMinutes] = useState(90);
  const [selectedMilestoneCode, setSelectedMilestoneCode] = useState<
    'N4' | 'N3' | 'N2' | 'N1'
  >('N3');

  const [leaderboard, setLeaderboard] = useState<CommunityLearner[]>([]);
  const [activityFeed, setActivityFeed] = useState<CommunityFeedItem[]>([]);
  const [loadingCommunity, setLoadingCommunity] = useState(true);

  useEffect(() => {
    let active = true;
    setLoadingCommunity(true);
    void Promise.all([
      fetchCommunityLeaderboard(10),
      fetchCommunityActivityFeed(6),
    ])
      .then(([lb, feed]) => {
        if (!active) return;
        setLeaderboard(lb);
        setActivityFeed(feed);
      })
      .finally(() => {
        if (active) setLoadingCommunity(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const calculatorResult = useMemo(() => {
    const target =
      JLPT_MILESTONES.find((m) => m.code === selectedMilestoneCode) ??
      JLPT_MILESTONES[1];
    const totalMinutesNeeded = target.hours * 60;
    const daysNeeded = Math.max(1, Math.ceil(totalMinutesNeeded / calcMinutes));
    const monthsNeeded = Number((daysNeeded / 30).toFixed(1));
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + daysNeeded);
    const etaLabel = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
    }).format(targetDate);

    const animeEpisodes = Math.round((target.hours * 0.45 * 60) / 24);
    const mangaVolumes = Math.round(target.hours * 0.35 * 1.4);
    const estimatedCards = Math.round(target.hours * 4.5);
    const weeklyHours = Number(((calcMinutes * 7) / 60).toFixed(1));

    return {
      target,
      daysNeeded,
      monthsNeeded,
      etaLabel,
      weeklyHours,
      animeEpisodes,
      mangaVolumes,
      estimatedCards,
    };
  }, [calcMinutes, selectedMilestoneCode]);

  const handleOpenDashboard = () => {
    if (!user) {
      toast('Silakan masuk atau daftar terlebih dahulu untuk membuka Dashboard.');
      navigate('/login', { state: { from: '/dashboard' } });
      return;
    }
    navigate('/dashboard');
  };

  const handleApplyCalculatorGoal = async () => {
    if (!user) {
      toast('Silakan masuk atau daftar terlebih dahulu untuk menyimpan target.');
      navigate('/login', { state: { from: `/dashboard?goal=${calcMinutes}` } });
      return;
    }
    await supabase
      .from('profiles')
      .update({ daily_goal_minutes: calcMinutes })
      .eq('id', user.id);
    toast.success(`Target harian ${calcMinutes} mnt/hari diterapkan!`);
    navigate(`/dashboard?goal=${calcMinutes}`);
  };

  const handleOpenCatalog = () => {
    if (!user) {
      toast(
        'Silakan masuk atau daftar terlebih dahulu untuk mengakses katalog lengkap.'
      );
      navigate('/login', { state: { from: '/dashboard?tab=catalog' } });
      return;
    }
    navigate(`/dashboard?tab=catalog`);
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured) {
      toast.error('Layanan autentikasi belum siap. Silakan coba beberapa saat lagi.');
      return;
    }
    setAuthLoading(true);
    try {
      if (isSignUp) {
        if (loginMethod === 'phone') {
          if (fullName.trim().length < 2) {
            throw new Error(
              'Masukkan nama tampilan minimal 2 karakter agar profil Anda tampil di leaderboard.'
            );
          }
          const phoneRes = validateAndNormalizePhone(phone);
          if (!phoneRes.valid) {
            throw new Error(phoneRes.error || 'Nomor telepon tidak valid.');
          }
          const res = await signUpWithPhoneOrFallback({
            e164: phoneRes.e164,
            syntheticEmail: phoneRes.syntheticEmail,
            password,
            fullName: fullName.trim(),
          });
          if (res.error) throw res.error;
          if (res.hasSession) {
            toast.success('Akun nomor telepon dibuat & masuk ke Dashboard Cloud!');
            setShowAuthModal(false);
            navigate('/dashboard');
          } else {
            toast.success(
              'Akun dibuat! Silakan masuk dengan nomor telepon dan password Anda.'
            );
            setIsSignUp(false);
          }
        } else {
          const emailRes = await validateAndNormalizeEmail(email, true);
          if (!emailRes.valid) {
            throw new Error(emailRes.error || 'Email tidak valid.');
          }
          const { data, error } = await supabase.auth.signUp({
            email: emailRes.email,
            password,
            options: {
              emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}auth/callback`,
              data: {
                full_name: fullName.trim() || emailRes.email.split('@')[0],
              },
            },
          });
          if (error) throw error;
          if (data.session) {
            toast.success('Akun dibuat & langsung masuk ke Dashboard Cloud!');
            setShowAuthModal(false);
            navigate('/dashboard');
          } else {
            toast.success(
              'Link verifikasi telah dikirim ke email Anda. Buka inbox/spam untuk mengaktifkan akun.'
            );
            setIsSignUp(false);
          }
        }
      } else {
        if (loginMethod === 'phone') {
          const phoneRes = validateAndNormalizePhone(phone);
          if (!phoneRes.valid) {
            throw new Error(phoneRes.error || 'Nomor telepon tidak valid.');
          }
          const res = await signInWithPhoneOrFallback({
            e164: phoneRes.e164,
            syntheticEmail: phoneRes.syntheticEmail,
            password,
          });
          if (res.error) throw res.error;
        } else {
          const emailRes = await validateAndNormalizeEmail(email, false);
          if (!emailRes.valid) {
            throw new Error(emailRes.error || 'Email tidak valid.');
          }
          const { error } = await supabase.auth.signInWithPassword({
            email: emailRes.email,
            password,
          });
          if (error) throw error;
        }
        toast.success('Berhasil masuk ke akun cloud!');
        setShowAuthModal(false);
        navigate('/dashboard');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Autentikasi gagal';
      toast.error(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="min-h-screen overflow-x-clip flex flex-col relative font-editorial-body bg-[#0e0f12] text-[#f4f1ea]">
      <EditorialPreloader />

      <header
        data-editorial-header="true"
        className="editorial-cream sticky top-0 z-30 bg-[#f4f1ea]/96 border-b border-[#0e0f12]/10 pt-[env(safe-area-inset-top)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Menu Navigasi Beranda"
              className="lg:hidden p-2 rounded-full bg-[#0e0f12]/8 border border-[#0e0f12]/15 text-[#0e0f12] hover:bg-[#0e0f12]/15 transition-colors cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
            <PhiliaLogo className="w-8 h-8" withShadow={false} />
            <span className="font-display text-xl sm:text-2xl tracking-wide text-[#0e0f12] leading-none">
              PHILIA<span className="text-[#ff4d1a]">°</span>
            </span>
          </div>

          <nav className="hidden lg:flex items-center gap-7 text-[13px] font-semibold text-[#0e0f12]/75">
            <a href="#tur-3d" className="hover:text-[#ff4d1a] transition-colors whitespace-nowrap">
              Tur 3D
            </a>
            <a href="#fitur" className="hover:text-[#ff4d1a] transition-colors whitespace-nowrap">
              {t('landing.navFeatures')}
            </a>
            <a href="#preview" className="hover:text-[#ff4d1a] transition-colors whitespace-nowrap">
              {t('landing.navSummary')}
            </a>
            <a href="#kalkulator" className="hover:text-[#ff4d1a] transition-colors whitespace-nowrap">
              {t('landing.navCalculator')}
            </a>
            <a href="#komunitas" className="hover:text-[#ff4d1a] transition-colors whitespace-nowrap">
              {t('landing.navLeaderboard')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher compact className="hidden sm:inline-block" />
            <Link
              to="/settings"
              title="Pengaturan & Background"
              aria-label="Pengaturan & Background"
              className="p-2 rounded-full bg-[#0e0f12]/8 hover:bg-[#0e0f12]/15 border border-[#0e0f12]/12 text-[#0e0f12] inline-flex items-center justify-center transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0" />
            </Link>

            <button
              type="button"
              onClick={handleOpenDashboard}
              className="rounded-full bg-[#0e0f12] hover:bg-[#23252d] text-[#f4f1ea] px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="hidden sm:inline">Ke Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#0e0f12]/10 px-4 py-3 space-y-2 bg-[#f4f1ea]">
            <div className="grid grid-cols-2 gap-1.5 text-xs font-bold text-[#0e0f12]">
              <a
                href="#tur-3d"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[#0e0f12]/6 hover:bg-[#0e0f12]/12"
              >
                Tur 3D
              </a>
              <a
                href="#fitur"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[#0e0f12]/6 hover:bg-[#0e0f12]/12"
              >
                {t('landing.navFeatures')}
              </a>
              <a
                href="#preview"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[#0e0f12]/6 hover:bg-[#0e0f12]/12"
              >
                {t('landing.navSummary')}
              </a>
              <a
                href="#kalkulator"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[#0e0f12]/6 hover:bg-[#0e0f12]/12"
              >
                {t('landing.navCalculator')}
              </a>
              <a
                href="#komunitas"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[#0e0f12]/6 hover:bg-[#0e0f12]/12"
              >
                {t('landing.navLeaderboard')}
              </a>
              <Link
                to="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[#0e0f12]/6 hover:bg-[#0e0f12]/12 inline-flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Pengaturan</span>
              </Link>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setIsSignUp(false);
                setShowAuthModal(true);
              }}
              className="w-full py-2.5 px-3 rounded-full bg-[#2b44ff] text-xs font-bold text-[#f4f1ea] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {isCloudLoggedIn ? 'Akun & Ganti Login' : 'Masuk / Daftar Akun'}
              </span>
            </button>
          </div>
        )}
      </header>

      {/* 1. Editorial Hero (Warm Cream) */}
      <EditorialHero
        subtitle={t('landing.heroDesc')}
        isCloudLoggedIn={isCloudLoggedIn}
        onOpenDashboard={handleOpenDashboard}
        onOpenAuth={() => {
          setIsSignUp(false);
          setShowAuthModal(true);
        }}
      />

      {/* 2. Kinetic Marquee Diagonal (Electric Blue + Curved Wipe to #07111c) */}
      <KineticMarquee />

      {/* 3. Full-Screen Sticky Scrollytelling 3D Pulau Zen (UTUH) */}
      <ZenIslandHero
        tagline={t('landing.tagline')}
        heroLine1={t('landing.heroLine1')}
        heroLine2={t('landing.heroLine2')}
        heroDesc={t('landing.heroDesc')}
        ctaLabel={t('landing.cta')}
        loginLabel={t('landing.login')}
        chips={[
          t('landing.chipCatalog', { count: CATALOG_TOTAL.toLocaleString('id-ID') }),
          t('landing.chipAnalytics'),
          t('landing.chipTracker'),
          t('landing.chipTheme'),
        ]}
        isCloudLoggedIn={isCloudLoggedIn}
        onOpenDashboard={handleOpenDashboard}
        onOpenAuth={() => {
          setIsSignUp(false);
          setShowAuthModal(true);
        }}
      />

      {/* 4. Bento Grid Fitur (Warm Cream) */}
      <EditorialBento />

      {/* 5. Live Counter Statistik (#0e0f12) */}
      <EditorialStats catalogTotal={CATALOG_TOTAL} />

      {/* 6. Dark Showcase: Preview, Kalkulator JLPT, Katalog, Leaderboard */}
      <main className="flex-1 w-full bg-[#0e0f12] text-[#f4f1ea] [color-scheme:dark] relative z-10 border-t border-white/10">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-16 pb-24 space-y-24">
        {/* Dashboard Preview */}
        <section id="preview" className="animate-fade-up delay-2">
          <div className="rounded-3xl bg-[#14171f] border border-white/10 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-[#191d27] border-b border-white/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ff4d1a]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#c8ff2e]" />
                <span className="w-2.5 h-2.5 rounded-full bg-[#2b44ff]" />
              </div>
              <div className="px-4 py-1 rounded-full bg-[#0e0f12] border border-white/10 text-[11px] font-mono text-slate-300 truncate">
                philiatracker.my.id/dashboard
              </div>
              <button
                type="button"
                onClick={handleOpenDashboard}
                className="text-[11px] font-bold text-sky-300 hover:text-sky-200 hover:underline cursor-pointer transition-colors shrink-0"
              >
                Masuk Workspace →
              </button>
            </div>

            <div className="p-5 sm:p-7 space-y-5 bg-[#10131a]">
              <div className="grid md:grid-cols-3 gap-4">
                <div className="rounded-2xl bg-[#161a24] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Tahap Immersion
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-sky-300">
                      34.3 / 150 Jam
                    </span>
                  </div>
                  <div className="text-2xl font-bold text-[#f4f1ea]">
                    Tahap N5 · Dasar
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full w-1/4 bg-gradient-to-r from-[#ff4d1a] to-amber-400 rounded-full animate-bar" />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                    <span>Listening 19.8 jam</span>
                    <span>Reading 14.5 jam</span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#161a24] border border-white/10 p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Streak Aktif</span>
                    <Flame className="w-4 h-4 text-[#ff4d1a]" />
                  </div>
                  <div className="text-2xl font-bold tabular-nums text-[#c8ff2e] my-2">
                    12 Hari
                  </div>
                  <p className="text-xs font-medium text-slate-400 tabular-nums">
                    Rekor terbaik 24 hari • 34.3 jam total
                  </p>
                </div>

                <div className="rounded-2xl bg-[#161a24] border border-white/10 p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span>Progres Bulan Ini</span>
                    <span className="text-[11px] font-bold tabular-nums text-[#c8ff2e]">
                      ▲ +42%
                    </span>
                  </div>
                  <div className="text-2xl font-bold tabular-nums text-[#f4f1ea] my-2">
                    28.4 Jam
                  </div>
                  <p className="text-xs font-medium text-slate-400 tabular-nums">
                    Listening 15.8j • Reading 11.4j • Rasio 2 : 3
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                {[
                  {
                    title: 'Sousou no Frieren',
                    category: 'anime' as const,
                    label: 'Anime',
                    stat: '8.5 jam • 21 episode',
                  },
                  {
                    title: 'Steins;Gate',
                    category: 'visual_novel' as const,
                    label: 'Visual Novel',
                    stat: '6.2 jam • 9 sesi',
                  },
                  {
                    title: 'Anki — Core 2k/6k',
                    category: 'study' as const,
                    label: 'Anki / Study',
                    stat: '4.1 jam • +140 kartu',
                  },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="rounded-2xl bg-[#161a24] hover:bg-white/[0.08] border border-white/10 hover:border-sky-400/35 p-3 flex items-center gap-3 transition-colors group"
                  >
                    <MediaCover
                      title={card.title}
                      category={card.category}
                      className="w-11 h-14 rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {card.label}
                      </div>
                      <div className="text-sm font-bold text-[#f4f1ea] truncate">
                        {card.title}
                      </div>
                      <div className="text-[11px] font-medium tabular-nums text-slate-400">
                        {card.stat}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Kalkulator Target & Estimasi JLPT Interaktif */}
        <Reveal>
          <section id="kalkulator" className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#ff4d1a]">
                  <Calculator className="w-3.5 h-3.5" />
                  SIMULASI RENCANA BELAJAR
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#f4f1ea]">
                  {t('landing.sectionCalculator')}
                </h2>
                <p className="text-sm font-medium text-slate-400">
                  Atur durasi immersion harian untuk menghitung perkiraan waktu
                  mencapai level JLPT tujuanmu.
                </p>
              </div>
            </div>

            <div className="rounded-3xl bg-[#14171f] border border-white/10 p-6 sm:p-7 grid lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-6 space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    1. Pilih Target Milestone JLPT
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {JLPT_MILESTONES.map((item) => {
                      const active = item.code === selectedMilestoneCode;
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => setSelectedMilestoneCode(item.code)}
                          className={`p-3 rounded-xl text-left border transition-colors cursor-pointer ${
                            active
                              ? 'bg-sky-500/15 border-sky-400/35'
                              : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09] hover:border-white/20'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-sm font-bold ${
                                active ? 'text-sky-300' : 'text-[#f4f1ea]'
                              }`}
                            >
                              JLPT {item.code}
                            </span>
                            <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                              {item.hours.toLocaleString('id-ID')}j
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-400 mt-0.5 truncate">
                            {item.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="calc-daily-slider"
                      className="text-xs font-semibold uppercase tracking-wider text-slate-400"
                    >
                      2. Komitmen Immersion Harian
                    </label>
                    <span className="text-sm font-semibold tabular-nums text-sky-300">
                      {calcMinutes} menit / hari ({(calcMinutes / 60).toFixed(1)}{' '}
                      jam)
                    </span>
                  </div>
                  <input
                    id="calc-daily-slider"
                    type="range"
                    min={30}
                    max={240}
                    step={15}
                    value={calcMinutes}
                    onChange={(e) => setCalcMinutes(Number(e.target.value))}
                    style={{
                      background: `linear-gradient(to right, #38bdf8 0%, #38bdf8 ${((calcMinutes - 30) / (240 - 30)) * 100}%, rgba(255, 255, 255, 0.16) ${((calcMinutes - 30) / (240 - 30)) * 100}%, rgba(255, 255, 255, 0.16) 100%)`,
                    }}
                    className="landing-calc-slider w-full cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[45, 90, 120, 180].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCalcMinutes(preset)}
                        className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums border transition-colors cursor-pointer ${
                          calcMinutes === preset
                            ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
                            : 'bg-white/[0.06] text-slate-300 border-white/10 hover:bg-white/[0.12]'
                        }`}
                      >
                        {preset}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 p-5 sm:p-6 rounded-2xl bg-[#10131a] border border-white/10 space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Estimasi Tercapai
                    </span>
                    <div className="text-2xl sm:text-3xl font-bold text-[#f4f1ea] mt-0.5 tabular-nums">
                      {calculatorResult.etaLabel}
                    </div>
                    <p className="text-xs font-medium text-slate-400 mt-1 tabular-nums">
                      Sekitar{' '}
                      <strong className="font-bold tabular-nums text-[#c8ff2e]">
                        <AnimatedNumber value={calculatorResult.daysNeeded} />{' '}
                        hari
                      </strong>{' '}
                      ({calculatorResult.monthsNeeded} bulan) dengan{' '}
                      {calcMinutes} mnt/hari.
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/35 text-right shrink-0">
                    <div className="text-[10px] font-semibold uppercase text-slate-300">
                      Beban Mingguan
                    </div>
                    <div className="text-sm font-bold tabular-nums text-sky-300">
                      <AnimatedNumber
                        value={calculatorResult.weeklyHours}
                        decimals={1}
                        suffix=" jam/mgg"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                    <div className="text-[11px] font-medium text-slate-400">
                      Anime
                    </div>
                    <div className="text-base font-bold tabular-nums text-[#f4f1ea] mt-0.5">
                      ~
                      <AnimatedNumber value={calculatorResult.animeEpisodes} />
                    </div>
                    <div className="text-[10px] font-medium text-slate-500">
                      episode
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                    <div className="text-[11px] font-medium text-slate-400">
                      Manga
                    </div>
                    <div className="text-base font-bold tabular-nums text-[#f4f1ea] mt-0.5">
                      ~
                      <AnimatedNumber value={calculatorResult.mangaVolumes} />
                    </div>
                    <div className="text-[10px] font-medium text-slate-500">
                      volume
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.05] border border-white/10">
                    <div className="text-[11px] font-medium text-slate-400">
                      Anki Mining
                    </div>
                    <div className="text-base font-bold tabular-nums text-[#f4f1ea] mt-0.5">
                      ~
                      <AnimatedNumber value={calculatorResult.estimatedCards} />
                    </div>
                    <div className="text-[10px] font-medium text-slate-500">
                      kartu kosakata
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleApplyCalculatorGoal}
                  className="w-full py-3 rounded-full bg-[#2b44ff] hover:bg-[#2036d9] text-[#f4f1ea] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  Terapkan Target {calcMinutes} mnt/hari ke Dashboard
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>
        </Reveal>

        {/* Display-Only 6-Card Catalog Showcase */}
        <Reveal>
          <section id="katalog" className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#c8ff2e]">
                  <Compass className="w-3.5 h-3.5" />
                  PREVIEW KATALOG MEDIA
                </div>
                <h2 className="text-2xl sm:text-3xl font-bold text-[#f4f1ea]">
                  {t('landing.sectionCatalog', { count: CATALOG_TOTAL.toLocaleString('id-ID') })}
                </h2>
                <p className="text-sm font-medium text-slate-400">
                  Berikut 6 contoh acak (berganti tiap 5 detik) dari Novel, Anime, Manga,
                  Visual Novel, Drama TV hingga Podcast. Masuk ke akun untuk
                  mencari, membaca dengan Philia, dan mencatat progres.
                </p>
              </div>
              <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1.5 shrink-0">
                <Lock className="w-3 h-3 text-sky-300" />
                Hanya Tampilan Preview (6 acak)
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {catalogPreview.map((item, previewIndex) => (
                <article
                  key={`${catalogCycle}-${item.id}`}
                  style={{ animationDelay: `${previewIndex * 55}ms` }}
                  aria-label={`Preview ${item.title}`}
                  className="rounded-2xl bg-[#14171f] border border-white/10 landing-preview-card p-4 flex items-start gap-3.5 select-none pointer-events-none cursor-default"
                >
                  <MediaCover
                    title={item.title}
                    category={item.category}
                    coverImage={item.coverImage}
                    className="w-20 h-28 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[10px] font-bold text-sky-300">
                        {item.section}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-[10px] font-semibold text-slate-300">
                        {item.difficultyTier}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-[#f4f1ea] leading-snug line-clamp-2">
                      {item.title}
                    </h3>

                    {item.romajiTitle && (
                      <p className="text-[11px] font-medium text-slate-400 truncate">
                        {item.romajiTitle}
                      </p>
                    )}

                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                      {item.description}
                    </p>

                    <div className="pt-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Tampilan preview</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <div className="rounded-2xl bg-[#14171f] border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-bold text-[#f4f1ea] tabular-nums">
                  Ingin membuka seluruh {CATALOG_TOTAL.toLocaleString('id-ID')}+ katalog &amp; Reader Novel Philia?
                </div>
                <p className="text-xs font-medium text-slate-400">
                  Pencarian penuh, filter JLPT, simpan ke Daftar Saya, dan tombol
                  baca langsung tersedia eksklusif di dalam Dashboard setelah login.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCatalog}
                className="rounded-full bg-[#ff4d1a] hover:bg-[#e24112] text-[#f4f1ea] px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
              >
                <span>
                  {isCloudLoggedIn
                    ? 'Buka Katalog di Dashboard'
                    : 'Masuk untuk Buka Katalog Lengkap'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </section>
        </Reveal>

        {/* Peringkat & Aktivitas Komunitas */}
        <Reveal>
          <section id="komunitas" className="space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-300">
                <Users className="w-3.5 h-3.5" />
                BELAJAR BERSAMA KOMUNITAS
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-[#f4f1ea]">
                {t('landing.sectionCommunity')}
              </h2>
              <p className="text-sm font-medium text-slate-400">
                Pantau progres konsistensi mingguan dan bergabunglah dengan
                pelajar immersion lainnya.
              </p>
            </div>

            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 rounded-3xl bg-[#14171f] border border-white/10 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-[#c8ff2e]" />
                    <h3 className="font-bold text-[#f4f1ea] text-sm">
                      {t('landing.topLearners')}
                    </h3>
                  </div>
                  <span className="text-[11px] font-medium text-slate-400">
                    Total Jam &amp; Streak
                  </span>
                </div>

                {loadingCommunity && leaderboard.length === 0 ? (
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-14 rounded-xl bg-white/[0.06] animate-pulse"
                      />
                    ))}
                  </div>
                ) : leaderboard.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-400 bg-white/[0.04] rounded-xl border border-white/10">
                    Belum ada pelajar publik tercatat. Daftar atau masuk untuk
                    menampilkan progresmu di peringkat komunitas.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {leaderboard.map((member, idx) => {
                      const isCurrentUser = Boolean(user?.id && user.id === member.id);
                      return (
                        <Link
                          key={member.id}
                          to={`/u/${encodeURIComponent(member.username || member.id)}`}
                          className={`py-3 px-3 rounded-xl border flex items-center justify-between gap-3 transition-colors overflow-hidden focus-visible:outline-none focus-visible:bg-sky-500/15 focus-visible:border-sky-400/35 ${
                            isCurrentUser
                              ? 'bg-sky-500/15 border-sky-400/35'
                              : 'border-transparent hover:bg-sky-500/15 hover:border-sky-400/35'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <span
                              className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                                idx === 0
                                  ? 'bg-[#ff4d1a] text-[#f4f1ea]'
                                  : idx <= 2
                                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                                    : 'bg-white/[0.08] text-slate-300'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <UserAvatar
                              name={member.name}
                              avatarUrl={member.avatarUrl}
                              sizeClass="w-10 h-10"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-sm text-[#f4f1ea] truncate flex items-center gap-1.5">
                                <span className="truncate max-w-[60%]">{member.name}</span>
                                {member.stageCode && (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/35 text-[10px] font-bold tabular-nums text-sky-300 shrink-0">
                                    {member.stageCode}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] font-medium text-slate-400 truncate">
                                @{member.username || 'learner'} • {member.rankTitle} •{' '}
                                {member.favoriteMedia}
                              </div>
                            </div>
                          </div>

                          <div className="text-right shrink-0 hidden sm:block">
                            <div className="text-sm font-bold tabular-nums text-[#f4f1ea]">
                              {member.totalHours.toLocaleString('id-ID')} j
                            </div>
                            <div className="text-[11px] font-semibold tabular-nums text-[#c8ff2e] inline-flex items-center gap-1">
                              <Flame className="w-3 h-3 text-[#ff4d1a]" />
                              {member.streak}h
                            </div>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="rounded-3xl bg-[#14171f] border border-white/10 p-5 space-y-3.5 flex-1">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-sky-300" />
                    <h3 className="font-bold text-[#f4f1ea] text-sm">
                      {t('landing.recentActivity')}
                    </h3>
                  </div>

                  {loadingCommunity && activityFeed.length === 0 ? (
                    <div className="space-y-2.5">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="h-14 rounded-xl bg-white/[0.06] animate-pulse"
                        />
                      ))}
                    </div>
                  ) : activityFeed.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-400 bg-white/[0.04] rounded-xl border border-white/10">
                      Belum ada catatan sesi terbaru dari komunitas.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {activityFeed.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 flex items-center gap-3 transition-colors"
                        >
                          <MediaCover
                            title={item.title}
                            category={item.category}
                            source={item.sourceUrl ?? ''}
                            className="w-11 h-12 rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 mb-0.5">
                              <UserAvatar
                                name={item.userName}
                                avatarUrl={item.avatarUrl}
                                sizeClass="w-4 h-4"
                                textSizeClass="text-[8px]"
                                ringClass=""
                              />
                              <span className="text-[11px] font-bold text-[#f4f1ea] truncate">
                                {item.userName}
                              </span>
                            </div>
                            <div className="text-xs font-medium text-slate-300 leading-snug">
                              {item.action}{' '}
                              <span className="font-bold text-sky-300">
                                {item.title}
                              </span>
                            </div>
                            <div className="text-[11px] font-medium tabular-nums text-slate-400 mt-0.5">
                              +{item.minutes} mnt • {item.timeAgo}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-3xl bg-[#14171f] border border-white/10 p-5 space-y-3">
                  <h3 className="font-bold text-[#f4f1ea] text-sm">
                    {t('landing.ctaQuestion')}
                  </h3>
                  <p className="text-xs font-medium text-slate-400 leading-relaxed">
                    Buat akun gratis dengan Google atau email untuk menyimpan
                    riwayat belajar, jam immersion, dan target harian di cloud.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/login?mode=signup"
                      className="rounded-full bg-[#2b44ff] hover:bg-[#2036d9] text-[#f4f1ea] px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      Gabung &amp; Buat Akun Gratis
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      to="/login"
                      className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-bold text-[#f4f1ea] shrink-0 transition-colors"
                    >
                      Masuk
                    </Link>
                  </div>

                  <div className="pt-2.5 border-t border-white/10">
                    <a
                      href="https://discord.gg/9ZbwNtxe"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#8ea1ff] hover:underline"
                    >
                      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M20.317 4.369A19.79 19.79 0 0 0 15.432 3c-.21.375-.45.88-.63 1.283a18.27 18.27 0 0 0-5.601 0A12.8 12.8 0 0 0 8.57 3a19.74 19.74 0 0 0-4.886 1.369C.558 8.843-.25 13.2.154 17.492a19.9 19.9 0 0 0 6.019 3.045c.485-.66.918-1.362 1.29-2.1-.71-.267-1.388-.595-2.026-.983.17-.123.336-.252.496-.383 3.9 1.8 8.12 1.8 11.975 0 .162.132.328.26.497.383-.638.388-1.318.716-2.03.985.372.737.804 1.44 1.29 2.1a19.87 19.87 0 0 0 6.023-3.045c.474-4.984-.812-9.307-3.364-13.125ZM8.02 14.89c-1.18 0-2.15-1.085-2.15-2.42 0-1.334.95-2.42 2.15-2.42 1.21 0 2.17 1.095 2.15 2.42 0 1.335-.95 2.42-2.15 2.42Zm7.96 0c-1.18 0-2.15-1.085-2.15-2.42 0-1.334.95-2.42 2.15-2.42 1.21 0 2.17 1.095 2.15 2.42 0 1.335-.94 2.42-2.15 2.42Z"
                        />
                      </svg>
                      {t('landing.discord')}
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </Reveal>
        </div>
      </main>

      {/* 7. Full-Bleed Orange CTA + Dark Footer */}
      <EditorialFooter onOpenDashboard={handleOpenDashboard} />

      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAuthModal(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl card-pro p-6 shadow-2xl space-y-5 my-auto animate-scale-in"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {isSignUp ? t('landing.authSignup') : t('landing.authSignin')}
                </h2>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  Sinkronkan progresmu lintas perangkat lewat Supabase.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 px-2.5 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>

            {isCloudLoggedIn && user && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-emerald-800 block">
                    Akun Aktif Saat Ini
                  </span>
                  <span className="font-medium text-emerald-700 truncate block">
                    {user.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    toast.success('Berhasil keluar dari akun.');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-rose-600 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Keluar
                </button>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsSignUp(false)}
                  className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    !isSignUp
                      ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Masuk Akun
                </button>
                <button
                  type="button"
                  onClick={() => setIsSignUp(true)}
                  className={`py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isSignUp
                      ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Daftar Baru
                </button>
              </div>

              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100/80 border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setLoginMethod('email')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    loginMethod === 'email'
                      ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMethod('phone')}
                  className={`py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    loginMethod === 'phone'
                      ? 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Nomor Telepon</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-3">
              {isSignUp && (
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required={loginMethod === 'phone'}
                    placeholder="Nama Tampilan (misal: Maulana)"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>
              )}
              {loginMethod === 'phone' ? (
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    required
                    placeholder="Nomor Telepon / WA (contoh: 081234567890)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>
              ) : (
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    placeholder="Email Asli (Gmail, Yahoo, dll.)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                  />
                </div>
              )}
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Password (min. 8 karakter)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="btn-crimson w-full py-2.5 rounded-xl font-bold text-sm cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {authLoading
                  ? 'Memproses...'
                  : isSignUp
                    ? loginMethod === 'phone'
                      ? 'Daftar dengan Nomor Telepon'
                      : 'Daftar dengan Email'
                    : loginMethod === 'phone'
                      ? 'Masuk dengan Nomor Telepon'
                      : 'Masuk dengan Email'}
              </button>
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 pt-1">
                <button
                  type="button"
                  onClick={() => setIsSignUp(!isSignUp)}
                  className="text-rose-600 font-bold hover:underline cursor-pointer"
                >
                  {isSignUp
                    ? 'Sudah punya akun? Masuk'
                    : 'Belum punya akun? Daftar'}
                </button>
                <Link
                  to="/login?mode=forgot"
                  className="text-slate-500 hover:text-rose-600 hover:underline"
                >
                  Lupa password?
                </Link>
              </div>
            </form>

            <div className="flex items-center gap-3 text-xs font-semibold text-slate-400">
              <div className="h-px flex-1 bg-slate-200" />
              <span>atau masuk dengan Google / Discord</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <GoogleSignInButton
              onSuccess={() => {
                setShowAuthModal(false);
                navigate('/dashboard');
              }}
              disabled={authLoading}
            />
            <DiscordSignInButton
              onSuccess={() => {
                setShowAuthModal(false);
                navigate('/dashboard');
              }}
              disabled={authLoading}
            />
          </div>
        </div>
      )}
    </div>
  );
};
