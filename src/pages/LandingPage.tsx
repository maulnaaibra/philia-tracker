import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calculator,
  Clock,
  Compass,
  Flame,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  MonitorSmartphone,
  Phone,
  Settings,
  Sparkles,
  Target,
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
    <div className="min-h-screen overflow-x-hidden app-bg-canvas text-slate-900 flex flex-col relative overflow-x-hidden">
      {/* Subtle floating ambient orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-[12%] w-[420px] h-[300px] bg-rose-200/35 blur-3xl rounded-full animate-float-slow"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-28 right-[10%] w-[360px] h-[260px] bg-sky-200/30 blur-3xl rounded-full animate-float-reverse"
      />

      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-slate-200/80 transition-colors pt-[env(safe-area-inset-top)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Menu Navigasi Beranda"
              className="lg:hidden p-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 hover:text-rose-600 transition cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
            <PhiliaLogo className="w-8 h-8" />
            <span className="hidden sm:inline font-extrabold text-sm sm:text-base tracking-tight text-slate-900 truncate">
              Philia Tracker
            </span>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-600">
            <a href="#preview" className="hover:text-rose-600 transition-colors">
              {t('landing.navSummary')}
            </a>
            <a
              href="#kalkulator"
              className="hover:text-rose-600 transition-colors"
            >
              {t('landing.navCalculator')}
            </a>
            <a href="#katalog" className="hover:text-rose-600 transition-colors">
              {t('landing.navCatalog')}
            </a>
            <a href="#fitur" className="hover:text-rose-600 transition-colors">
              {t('landing.navFeatures')}
            </a>
            <a
              href="#komunitas"
              className="hover:text-rose-600 transition-colors"
            >
              {t('landing.navLeaderboard')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher compact className="hidden sm:inline-block" />
            <Link
              to="/settings"
              title="Pengaturan & Background"
              className="p-2 sm:px-3.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-300 text-xs sm:text-sm font-bold text-slate-700 hover:text-rose-700 inline-flex items-center gap-1.5 transition"
            >
              <Settings className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-rose-600 shrink-0" />
              <span className="hidden sm:inline">{t('landing.settings')}</span>
            </Link>

            <button
              type="button"
              onClick={handleOpenDashboard}
              className="btn-crimson px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span className="hidden sm:inline">{t('landing.dashboard')}</span>
              <span className="sm:hidden">Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200/80 px-4 py-3 space-y-2 bg-white/95 backdrop-blur-md">
            <div className="grid grid-cols-2 gap-1.5 text-xs font-bold">
              <a
                href="#preview"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-50 text-slate-700 hover:text-rose-600"
              >
                {t('landing.navSummary')}
              </a>
              <a
                href="#kalkulator"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-50 text-slate-700 hover:text-rose-600"
              >
                {t('landing.navCalculator')}
              </a>
              <a
                href="#katalog"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-50 text-slate-700 hover:text-rose-600"
              >
                {t('landing.navCatalog')}
              </a>
              <a
                href="#fitur"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-50 text-slate-700 hover:text-rose-600"
              >
                {t('landing.navFeatures')}
              </a>
              <a
                href="#komunitas"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-50 text-slate-700 hover:text-rose-600"
              >
                {t('landing.navLeaderboard')}
              </a>
              <Link
                to="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-slate-50 text-slate-700 hover:text-rose-600 inline-flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5 text-rose-600" />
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
              className="w-full py-2.5 px-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-extrabold text-rose-700 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {isCloudLoggedIn ? 'Akun & Ganti Login' : 'Masuk / Daftar Akun'}
              </span>
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-20 space-y-24 relative z-10">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 items-center gap-8 lg:gap-10 animate-fade-up">
          <div className="lg:col-span-5 min-w-0 text-center lg:text-left space-y-6">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/95 border border-rose-200 text-rose-700 text-xs font-bold shadow-xs">
              <Sparkles className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{t('landing.tagline')}</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.25rem] font-extrabold tracking-tight leading-[1.08] text-slate-900 app-canvas-title">
              {t('landing.heroLine1')}{' '}
              <span className="app-canvas-accent">
                {t('landing.heroLine2')}
              </span>
            </h1>

            <p className="text-slate-600 app-canvas-subtitle text-base sm:text-lg font-medium leading-relaxed max-w-xl mx-auto lg:mx-0">
              {t('landing.heroDesc')}
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3 pt-2 animate-fade-up delay-1">
              <button
                type="button"
                onClick={handleOpenDashboard}
                className="btn-crimson w-full sm:w-auto px-6 py-3.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{t('landing.cta')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  setShowAuthModal(true);
                }}
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 font-bold text-sm inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
              >
                <LogIn className="w-4 h-4 text-rose-600" />
                <span>{isCloudLoggedIn ? 'Akun & Ganti Login' : t('landing.login')}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-2 text-xs font-semibold text-slate-600 animate-fade-up delay-2">
              {[
                t('landing.chipCatalog', { count: CATALOG_TOTAL.toLocaleString('id-ID') }),
                t('landing.chipAnalytics'),
                t('landing.chipTracker'),
                t('landing.chipTheme'),
              ].map((pill) => (
                <span
                  key={pill}
                  className="px-3.5 py-1 rounded-full bg-white/95 border border-slate-200 shadow-2xs"
                >
                  {pill}
                </span>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 min-w-0 w-full animate-fade-up delay-1">
            <ZenIslandHero />
          </div>
        </section>

        {/* Dashboard Preview */}
        <section id="preview" className="animate-fade-up delay-2">
          <div className="rounded-2xl card-pro overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </div>
              <div className="px-4 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-mono text-slate-500">
                philiatracker.my.id/dashboard
              </div>
              <button
                type="button"
                onClick={handleOpenDashboard}
                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer transition-colors"
              >
                Masuk Workspace →
              </button>
            </div>

            <div className="p-5 sm:p-7 space-y-5 landing-surface-subtle">
              <div className="grid md:grid-cols-3 gap-4">
                <div className="card-pro p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Tahap Immersion
                    </span>
                    <span className="text-xs font-mono text-rose-600">
                      34.3 / 150 Jam
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold text-slate-900">
                    Tahap N5 · Dasar
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full w-1/4 bg-gradient-to-r from-rose-500 to-rose-600 rounded-full animate-bar" />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 font-mono">
                    <span>Listening 19.8 jam</span>
                    <span>Reading 14.5 jam</span>
                  </div>
                </div>

                <div className="card-pro p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span>Streak Aktif</span>
                    <Flame className="w-4 h-4 text-amber-500" />
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-slate-900 my-2">
                    12 Hari
                  </div>
                  <p className="text-xs font-medium text-slate-500">
                    Rekor terbaik 24 hari • 34.3 jam total
                  </p>
                </div>

                <div className="card-pro p-4 flex flex-col justify-between">
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <span>Progres Bulan Ini</span>
                    <span className="text-[11px] font-bold text-emerald-600">
                      ▲ +42%
                    </span>
                  </div>
                  <div className="text-2xl font-extrabold font-mono text-slate-900 my-2">
                    28.4 Jam
                  </div>
                  <p className="text-xs font-medium text-slate-500">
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
                    className="card-pro-interactive p-3 flex items-center gap-3 group"
                  >
                    <MediaCover
                      title={card.title}
                      category={card.category}
                      className="w-11 h-14 rounded-lg"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {card.label}
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {card.title}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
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
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 app-canvas-subtitle">
                  <Calculator className="w-3.5 h-3.5" />
                  SIMULASI RENCANA BELAJAR
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 app-canvas-title">
                  {t('landing.sectionCalculator')}
                </h2>
                <p className="text-sm font-medium text-slate-600 app-canvas-subtitle">
                  Atur durasi immersion harian untuk menghitung perkiraan waktu
                  mencapai level JLPT tujuanmu.
                </p>
              </div>
            </div>

            <div className="card-pro p-6 sm:p-7 grid lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-6 space-y-5">
                <div className="space-y-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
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
                          className={`p-3 rounded-xl text-left border transition cursor-pointer ${
                            active
                              ? 'bg-rose-50 border-rose-300 shadow-xs'
                              : 'bg-slate-50 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-sm font-extrabold ${
                                active ? 'text-rose-700' : 'text-slate-900'
                              }`}
                            >
                              JLPT {item.code}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              {item.hours.toLocaleString()}j
                            </span>
                          </div>
                          <div className="text-[11px] font-medium text-slate-500 mt-0.5 truncate">
                            {item.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="calc-daily-slider"
                      className="text-xs font-bold uppercase tracking-wider text-slate-500"
                    >
                      2. Komitmen Immersion Harian
                    </label>
                    <span className="text-sm font-mono text-rose-600">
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
                      background: `linear-gradient(to right, var(--app-accent-primary, #a78bfa) 0%, var(--app-accent-primary, #a78bfa) ${((calcMinutes - 30) / (240 - 30)) * 100}%, rgba(148, 163, 184, 0.28) ${((calcMinutes - 30) / (240 - 30)) * 100}%, rgba(148, 163, 184, 0.28) 100%)`,
                    }}
                    className="landing-calc-slider w-full cursor-pointer"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[45, 90, 120, 180].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCalcMinutes(preset)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono border transition cursor-pointer ${
                          calcMinutes === preset
                            ? 'bg-rose-600 text-white border-rose-600'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
                        }`}
                      >
                        {preset}m
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 p-5 sm:p-6 rounded-2xl landing-accent-panel space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Estimasi Tercapai
                    </span>
                    <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-0.5">
                      {calculatorResult.etaLabel}
                    </div>
                    <p className="text-xs font-medium text-slate-600 mt-1">
                      Sekitar{' '}
                      <strong className="font-mono text-rose-600">
                        <AnimatedNumber value={calculatorResult.daysNeeded} />{' '}
                        hari
                      </strong>{' '}
                      ({calculatorResult.monthsNeeded} bulan) dengan{' '}
                      {calcMinutes} mnt/hari.
                    </p>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-right shrink-0">
                    <div className="text-[10px] font-bold uppercase text-slate-500">
                      Beban Mingguan
                    </div>
                    <div className="text-sm font-mono text-rose-600">
                      <AnimatedNumber
                        value={calculatorResult.weeklyHours}
                        decimals={1}
                        suffix=" jam/mgg"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Anime
                    </div>
                    <div className="text-base font-extrabold font-mono text-slate-900 mt-0.5">
                      ~
                      <AnimatedNumber value={calculatorResult.animeEpisodes} />
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">
                      episode
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Manga
                    </div>
                    <div className="text-base font-extrabold font-mono text-slate-900 mt-0.5">
                      ~
                      <AnimatedNumber value={calculatorResult.mangaVolumes} />
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">
                      volume
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">
                      Anki Mining
                    </div>
                    <div className="text-base font-extrabold font-mono text-slate-900 mt-0.5">
                      ~
                      <AnimatedNumber value={calculatorResult.estimatedCards} />
                    </div>
                    <div className="text-[10px] font-medium text-slate-400">
                      kartu kosakata
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleApplyCalculatorGoal}
                  className="btn-crimson w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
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
                <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 app-canvas-subtitle">
                  <Compass className="w-3.5 h-3.5" />
                  PREVIEW KATALOG MEDIA
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 app-canvas-title">
                  {t('landing.sectionCatalog', { count: CATALOG_TOTAL.toLocaleString('id-ID') })}
                </h2>
                <p className="text-sm font-medium text-slate-600 app-canvas-subtitle">
                  Berikut 6 contoh acak (berganti tiap 5 detik) dari Novel, Anime, Manga,
                  Visual Novel, Drama TV hingga Podcast. Masuk ke akun untuk
                  mencari, membaca dengan Philia, dan mencatat progres.
                </p>
              </div>
              <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-white/95 border border-slate-200 text-[11px] font-bold text-slate-500 inline-flex items-center gap-1.5 shrink-0">
                <Lock className="w-3 h-3 text-rose-600" />
                Hanya Tampilan Preview (6 acak)
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {catalogPreview.map((item, previewIndex) => (
                <article
                  key={`${catalogCycle}-${item.id}`}
                  style={{ animationDelay: `${previewIndex * 55}ms` }}
                  aria-label={`Preview ${item.title}`}
                  className="card-pro landing-preview-card p-4 flex items-start gap-3.5 select-none pointer-events-none cursor-default"
                >
                  <MediaCover
                    title={item.title}
                    category={item.category}
                    coverImage={item.coverImage}
                    className="w-20 h-28 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-[10px] font-extrabold text-rose-700">
                        {item.section}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-600">
                        {item.difficultyTier}
                      </span>
                    </div>

                    <h3 className="text-sm font-extrabold text-slate-900 leading-snug line-clamp-2">
                      {item.title}
                    </h3>

                    {item.romajiTitle && (
                      <p className="text-[11px] font-medium text-slate-500 truncate">
                        {item.romajiTitle}
                      </p>
                    )}

                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {item.description}
                    </p>

                    <div className="pt-1 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                      <Lock className="w-3 h-3 shrink-0" />
                      <span>Tampilan preview</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            <div className="card-pro landing-accent-panel p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-extrabold text-slate-900">
                  Ingin membuka seluruh {CATALOG_TOTAL.toLocaleString('id-ID')}+ katalog &amp; Reader Novel Philia?
                </div>
                <p className="text-xs font-medium text-slate-600">
                  Pencarian penuh, filter JLPT, simpan ke Daftar Saya, dan tombol
                  baca langsung tersedia eksklusif di dalam Dashboard setelah login.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCatalog}
                className="btn-crimson px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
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

        {/* Fitur */}
        <Reveal>
          <section id="fitur" className="space-y-8">
            <div className="text-center space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 app-canvas-title">
                {t('landing.sectionFeatures')}
              </h2>
              <p className="text-sm font-medium text-slate-600 app-canvas-subtitle">
                Pencatatan cepat tanpa gangguan, analitik akurat, dan
                sinkronisasi langsung ke perangkat Anda.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  icon: Clock,
                  title: 'Riwayat Visual & Timer',
                  desc: 'Stopwatch persisten lintas tab & HP, dilengkapi sampul media dan logo bintang Anki otomatis.',
                },
                {
                  icon: MonitorSmartphone,
                  title: 'Koneksi PC & AnkiConnect',
                  desc: 'Agent Windows memantau MPV, VLC, Anki, dan browser secara otomatis di latar belakang.',
                },
                {
                  icon: Target,
                  title: 'Target & Analisis Pace',
                  desc: 'Pantau perbandingan bulan ini vs bulan lalu serta kebutuhan menit harian agar target tercapai.',
                },
                {
                  icon: Award,
                  title: 'Milestone & Pencapaian',
                  desc: 'Pantau tahap kemahiran N5–N1, heatmap tahunan, keseimbangan input, dan pencapaian belajar.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="card-pro-interactive p-5 space-y-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                    <item.icon className="w-4 h-4" />
                  </div>
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    {item.title}
                  </h3>
                  <p className="text-xs font-medium text-slate-600 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        {/* Peringkat & Aktivitas Komunitas */}
        <Reveal>
          <section id="komunitas" className="space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 app-canvas-subtitle">
                <Users className="w-3.5 h-3.5" />
                BELAJAR BERSAMA KOMUNITAS
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 app-canvas-title">
                {t('landing.sectionCommunity')}
              </h2>
              <p className="text-sm font-medium text-slate-600 app-canvas-subtitle">
                Pantau progres konsistensi mingguan dan bergabunglah dengan
                pelajar immersion lainnya.
              </p>
            </div>

            <div className="grid lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 card-pro p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-rose-600" />
                    <h3 className="font-extrabold text-slate-900 text-sm">
                      {t('landing.topLearners')}
                    </h3>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    Total Jam &amp; Streak
                  </span>
                </div>

                {loadingCommunity && leaderboard.length === 0 ? (
                  <div className="space-y-2.5">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="h-14 rounded-xl bg-slate-100/80 animate-pulse"
                      />
                    ))}
                  </div>
                ) : leaderboard.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                    Belum ada pelajar publik tercatat. Daftar atau masuk untuk
                    menampilkan progresmu di peringkat komunitas.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {leaderboard.map((member, idx) => (
                      <Link
                        key={member.id}
                        to={`/u/${encodeURIComponent(member.username || member.id)}`}
                        className="py-3 px-2 -mx-2 rounded-xl hover:bg-rose-50/50 flex items-center justify-between gap-3 transition overflow-hidden"
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono shrink-0 ${
                              idx === 0
                                ? 'bg-gradient-to-br from-rose-500 to-rose-700 text-white'
                                : idx <= 2
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-slate-100 text-slate-600'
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
                            <div className="font-bold text-sm text-slate-900 truncate flex items-center gap-1.5">
                              <span className="truncate max-w-[60%]">{member.name}</span>
                              {member.stageCode && (
                                <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200 text-[10px] font-mono text-rose-700 shrink-0">
                                  {member.stageCode}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-medium text-slate-500 truncate">
                              @{member.username || 'learner'} • {member.rankTitle} •{' '}
                              {member.favoriteMedia}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0 hidden sm:block">
                          <div className="text-sm font-mono font-bold text-slate-900">
                            {member.totalHours.toLocaleString('id-ID')} j
                          </div>
                          <div className="text-[11px] font-mono text-rose-600 inline-flex items-center gap-1">
                            <Flame className="w-3 h-3" />
                            {member.streak}h
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="card-pro p-5 space-y-3.5 flex-1">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-rose-600" />
                    <h3 className="font-extrabold text-slate-900 text-sm">
                      {t('landing.recentActivity')}
                    </h3>
                  </div>

                  {loadingCommunity && activityFeed.length === 0 ? (
                    <div className="space-y-2.5">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className="h-14 rounded-xl bg-slate-100/80 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : activityFeed.length === 0 ? (
                    <div className="p-5 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200/70">
                      Belum ada catatan sesi terbaru dari komunitas.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activityFeed.map((item) => (
                        <div
                          key={item.id}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3 group"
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
                              <span className="text-[11px] font-bold text-slate-900 truncate">
                                {item.userName}
                              </span>
                            </div>
                            <div className="text-xs font-medium text-slate-800 leading-snug">
                              {item.action}{' '}
                              <span className="font-bold text-rose-600">
                                {item.title}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                              +{item.minutes} mnt • {item.timeAgo}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="card-pro landing-accent-panel p-5 space-y-3">
                  <h3 className="font-extrabold text-slate-900 text-sm">
                    {t('landing.ctaQuestion')}
                  </h3>
                  <p className="text-xs font-medium text-slate-600 leading-relaxed">
                    Buat akun gratis dengan Google atau email untuk menyimpan
                    riwayat belajar, jam immersion, dan target harian di cloud.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to="/login?mode=signup"
                      className="btn-crimson px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      Gabung & Buat Akun Gratis
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <Link
                      to="/login"
                      className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-rose-300 text-xs font-bold text-slate-700 shrink-0"
                    >
                      Masuk
                    </Link>
                  </div>

                  <div className="pt-2.5 border-t border-slate-200/60">
                    <a
                      href="https://discord.gg/9ZbwNtxe"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#5865F2] hover:underline"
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
      </main>

      <footer className="border-t border-slate-200 bg-white/90 py-8 px-4 sm:px-6 relative z-10">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs font-semibold text-slate-500">
          <div className="flex items-center gap-2">
            <PhiliaLogo className="w-6 h-6" withShadow={false} />
            <span className="font-extrabold text-slate-900">
              Philia Tracker
            </span>
            <span>• philiatracker.my.id</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href="#kalkulator" className="hover:text-rose-600 transition">
              {t('landing.navCalculator')}
            </a>
            <a href="#katalog" className="hover:text-rose-600 transition">
              {t('landing.navCatalog')}
            </a>
            <Link to="/login" className="hover:text-rose-600 transition">
              Masuk / Daftar
            </Link>
            <button
              type="button"
              onClick={handleOpenDashboard}
              className="hover:text-rose-600 transition cursor-pointer"
            >
              Dashboard
            </button>
          </div>
        </div>
      </footer>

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
                  <span className="font-mono text-emerald-700 truncate block">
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
