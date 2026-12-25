import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { UserAvatar } from '../components/UserAvatar';
import { useAuth } from '../context/AuthContext';
import { PhiliaLogo } from '../components/PhiliaLogo';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ZenIslandHero } from '../components/scene3d/ZenIslandHero';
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

const CALC_PRESETS = [45, 90, 120, 180] as const;

function TickValue({ value }: { value: string }) {
  const spanRef = useRef<HTMLSpanElement>(null);
  const prevRef = useRef(value);

  useEffect(() => {
    if (prevRef.current === value) return;
    prevRef.current = value;
    const el = spanRef.current;
    if (!el) return;
    el.classList.remove('editorial-num-tick');
    void el.offsetWidth;
    el.classList.add('editorial-num-tick');
  }, [value]);

  return (
    <span ref={spanRef} className="inline-block">
      {value}
    </span>
  );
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
  const [catalogSwapping, setCatalogSwapping] = useState(false);

  const calcSectionRef = useRef<HTMLElement>(null);
  const catalogSectionRef = useRef<HTMLElement>(null);
  const activityCardRef = useRef<HTMLDivElement>(null);
  const leaderboardRowElsRef = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const previewCardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const catalogSlotElsRef = useRef<Map<number, HTMLElement>>(new Map());

  const [calcRevealed, setCalcRevealed] = useState(false);
  const [catalogInView, setCatalogInView] = useState(false);
  const [revealedLeaderboardRows, setRevealedLeaderboardRows] = useState<
    Record<string, number>
  >({});
  const [revealedPreviewCards, setRevealedPreviewCards] = useState<
    Record<string, number>
  >({});
  const [revealedCatalogSlots, setRevealedCatalogSlots] = useState<
    Record<number, number>
  >({});
  const [activityRevealed, setActivityRevealed] = useState(false);
  const [calcRevision, setCalcRevision] = useState(0);

  useEffect(() => {
    const cleanups: Array<() => void> = [];

    const observeOnce = (
      el: Element | null,
      onEnter: () => void,
      threshold = 0.14
    ) => {
      if (!el) return;
      const io = new IntersectionObserver(
        ([entry]) => {
          if (entry?.isIntersecting) {
            onEnter();
            io.disconnect();
          }
        },
        { threshold }
      );
      io.observe(el);
      cleanups.push(() => io.disconnect());
    };

    observeOnce(calcSectionRef.current, () => setCalcRevealed(true), 0.15);
    observeOnce(activityCardRef.current, () => setActivityRevealed(true), 0.12);

    if (catalogSectionRef.current) {
      const catIo = new IntersectionObserver(
        ([entry]) => setCatalogInView(Boolean(entry?.isIntersecting)),
        { threshold: 0.1 }
      );
      catIo.observe(catalogSectionRef.current);
      cleanups.push(() => catIo.disconnect());
    }

    if (previewCardElsRef.current.size > 0) {
      const pvIo = new IntersectionObserver(
        (entries) => {
          const visibleEntries = entries
            .filter((entry) => entry.isIntersecting)
            .sort(
              (a, b) =>
                Number(a.target.getAttribute('data-pv-idx') || 0) -
                Number(b.target.getAttribute('data-pv-idx') || 0)
            );
          if (visibleEntries.length === 0) return;

          const updates: Record<string, number> = {};
          visibleEntries.forEach((entry, batchIdx) => {
            const id = entry.target.getAttribute('data-pv-id');
            if (id) updates[id] = batchIdx * 95;
            pvIo.unobserve(entry.target);
          });

          if (Object.keys(updates).length > 0) {
            setRevealedPreviewCards((prev) => ({ ...prev, ...updates }));
          }
        },
        { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
      );
      previewCardElsRef.current.forEach((el) => pvIo.observe(el));
      cleanups.push(() => pvIo.disconnect());
    }

    return () => {
      for (const fn of cleanups) fn();
    };
  }, []);

  useEffect(() => {
    if (catalogPreview.length === 0) return;

    const slotIo = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              Number(a.target.getAttribute('data-cat-slot') || 0) -
              Number(b.target.getAttribute('data-cat-slot') || 0)
          );
        if (visibleEntries.length === 0) return;

        const updates: Record<number, number> = {};
        visibleEntries.forEach((entry, batchIdx) => {
          const rawSlot = entry.target.getAttribute('data-cat-slot');
          if (rawSlot !== null) {
            updates[Number(rawSlot)] = batchIdx * 75;
          }
          slotIo.unobserve(entry.target);
        });

        if (Object.keys(updates).length > 0) {
          setRevealedCatalogSlots((prev) => ({ ...prev, ...updates }));
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
    );

    catalogSlotElsRef.current.forEach((el) => slotIo.observe(el));
    return () => slotIo.disconnect();
  }, [catalogPreview.length]);

  useEffect(() => {
    if (loadedCatalog.length === 0) return;
    setCatalogPreview((prev) =>
      prev.length > 0 ? prev : pickLandingPreview(loadedCatalog)
    );
  }, [loadedCatalog]);

  useEffect(() => {
    if (loadedCatalog.length === 0 || !catalogInView) return;
    const reduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
    let swapTimer = 0;

    const rotate = window.setInterval(() => {
      if (reduced) {
        setCatalogPreview((prev) =>
          pickLandingPreview(loadedCatalog, new Set(prev.map((item) => item.id)))
        );
        setCatalogCycle((c) => c + 1);
        return;
      }

      setCatalogSwapping(true);
      swapTimer = window.setTimeout(() => {
        setCatalogPreview((prev) =>
          pickLandingPreview(loadedCatalog, new Set(prev.map((item) => item.id)))
        );
        setCatalogCycle((c) => c + 1);
        setCatalogSwapping(false);
      }, 220);
    }, 5000);

    return () => {
      window.clearInterval(rotate);
      if (swapTimer) window.clearTimeout(swapTimer);
      setCatalogSwapping(false);
    };
  }, [loadedCatalog, catalogInView]);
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
    if (leaderboard.length === 0) return;

    const reduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );
    if (reduced) {
      const all: Record<string, number> = {};
      for (const member of leaderboard) all[member.id] = 0;
      setRevealedLeaderboardRows(all);
      return;
    }

    const io = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries
          .filter((entry) => entry.isIntersecting)
          .sort(
            (a, b) =>
              Number(a.target.getAttribute('data-lb-idx') || 0) -
              Number(b.target.getAttribute('data-lb-idx') || 0)
          );
        if (visibleEntries.length === 0) return;

        const updates: Record<string, number> = {};
        visibleEntries.forEach((entry, batchIdx) => {
          const id = entry.target.getAttribute('data-lb-id');
          if (id) {
            updates[id] = batchIdx * 40;
          }
          io.unobserve(entry.target);
        });

        if (Object.keys(updates).length > 0) {
          setRevealedLeaderboardRows((prev) => ({ ...prev, ...updates }));
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -8% 0px' }
    );

    leaderboardRowElsRef.current.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [leaderboard]);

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
    <div className="min-h-screen overflow-x-clip flex flex-col relative font-editorial-body bg-[#07111c] text-white [color-scheme:dark]">
      <header
        data-editorial-header="true"
        className="sticky top-0 z-30 bg-[#07111c]/94 border-b border-sky-400/15 pt-[env(safe-area-inset-top)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Menu Navigasi Beranda"
              className="lg:hidden p-2 rounded-full bg-white/[0.06] border border-white/10 text-slate-200 hover:bg-white/[0.12] transition-colors cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
            <PhiliaLogo className="w-8 h-8" withShadow={false} />
            <span className="font-extrabold text-base sm:text-lg tracking-tight leading-none whitespace-nowrap">
              <span className="text-white">Philia</span>{' '}
              <span className="text-sky-400">Tracker</span>
            </span>
          </div>

          <nav className="hidden lg:flex items-center gap-7 text-[13px] font-semibold text-slate-300">
            <a href="#tur-3d" className="hover:text-sky-300 transition-colors whitespace-nowrap">
              Tur 3D
            </a>
            <a href="#fitur" className="hover:text-sky-300 transition-colors whitespace-nowrap">
              {t('landing.navFeatures')}
            </a>
            <a href="#preview" className="hover:text-sky-300 transition-colors whitespace-nowrap">
              {t('landing.navSummary')}
            </a>
            <a href="#kalkulator" className="hover:text-sky-300 transition-colors whitespace-nowrap">
              {t('landing.navCalculator')}
            </a>
            <a href="#komunitas" className="hover:text-sky-300 transition-colors whitespace-nowrap">
              {t('landing.navLeaderboard')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher compact className="hidden sm:inline-block" />
            <Link
              to="/settings"
              title="Pengaturan & Background"
              aria-label="Pengaturan & Background"
              className="p-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-200 inline-flex items-center justify-center transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0" />
            </Link>

            <button
              type="button"
              onClick={handleOpenDashboard}
              className="rounded-full bg-sky-400 hover:bg-sky-300 text-[#07111c] px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <span className="hidden sm:inline">Ke Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-sky-400/15 px-4 py-3 space-y-2 bg-[#0b1623]">
            <div className="grid grid-cols-2 gap-1.5 text-xs font-bold text-slate-200">
              <a
                href="#tur-3d"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12]"
              >
                Tur 3D
              </a>
              <a
                href="#fitur"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12]"
              >
                {t('landing.navFeatures')}
              </a>
              <a
                href="#preview"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12]"
              >
                {t('landing.navSummary')}
              </a>
              <a
                href="#kalkulator"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12]"
              >
                {t('landing.navCalculator')}
              </a>
              <a
                href="#komunitas"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12]"
              >
                {t('landing.navLeaderboard')}
              </a>
              <Link
                to="/settings"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] inline-flex items-center gap-1.5"
              >
                <Settings className="w-3.5 h-3.5 text-sky-400" />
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
              className="w-full py-2.5 px-3 rounded-full bg-sky-500 hover:bg-sky-400 text-xs font-bold text-[#06131f] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {isCloudLoggedIn ? 'Akun & Ganti Login' : 'Masuk / Daftar Akun'}
              </span>
            </button>
          </div>
        )}
      </header>

      {/* 1. Modern Dark Navy Editorial Hero */}
      <EditorialHero
        isCloudLoggedIn={isCloudLoggedIn}
        loginLabel={t('landing.login')}
        onOpenDashboard={handleOpenDashboard}
        onOpenAuth={() => {
          setIsSignUp(false);
          setShowAuthModal(true);
        }}
      />

      {/* 2. Full-Screen Sticky Scrollytelling 3D Pulau Zen */}
      <ZenIslandHero
        ctaLabel={t('landing.cta')}
        onOpenDashboard={handleOpenDashboard}
      />

      {/* 2. Subtle Dark Navy Kinetic Marquee */}
      <KineticMarquee />

      {/* 3. Bento Grid Fitur (Dark Navy) */}
      <EditorialBento />

      {/* 4. Live Counter Statistik (Fixed 700ms count-up) */}
      <EditorialStats catalogTotal={CATALOG_TOTAL} />

      {/* 5. Dark Navy Showcase: Preview, Kalkulator JLPT, Katalog, Leaderboard */}
      <main className="flex-1 w-full bg-[#07111c] text-white [color-scheme:dark] relative z-10">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-16 pb-24 space-y-24">
        {/* Dashboard Preview */}
        <section id="preview">
          <div className="rounded-3xl bg-[#0e1c2e] border border-sky-400/15 overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-[#0b1623] border-b border-sky-400/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400/30" />
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400/60" />
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
              </div>
              <div className="px-4 py-1 rounded-full bg-[#07111c] border border-sky-400/15 text-[11px] font-medium text-slate-300 truncate">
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

            <div className="p-5 sm:p-7 space-y-5 bg-[#0b1623]/60">
              <div className="grid md:grid-cols-3 gap-4">
                {(() => {
                  const stageDelay = revealedPreviewCards.stage;
                  const stageShown = stageDelay !== undefined;
                  const streakDelay = revealedPreviewCards.streak;
                  const streakShown = streakDelay !== undefined;
                  const monthlyDelay = revealedPreviewCards.monthly;
                  const monthlyShown = monthlyDelay !== undefined;
                  return (
                    <>
                      <div
                        ref={(el) => {
                          if (el) previewCardElsRef.current.set('stage', el);
                          else previewCardElsRef.current.delete('stage');
                        }}
                        data-pv-id="stage"
                        data-pv-idx={0}
                        style={{ transitionDelay: stageShown ? `${stageDelay}ms` : '0ms' }}
                        className={`rounded-2xl bg-[#0e1c2e] border border-sky-400/15 p-4 space-y-3 will-change-[transform,opacity] transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                          stageShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-[14px]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Tahap Immersion
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-sky-300">
                            34.3 / 150 Jam
                          </span>
                        </div>
                        <div className="text-2xl font-bold text-white">
                          Tahap N5 · Dasar
                        </div>
                        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            style={{
                              transitionDelay: stageShown ? `${stageDelay + 180}ms` : '0ms',
                            }}
                            className={`h-full w-1/4 bg-gradient-to-r from-sky-500 to-cyan-300 rounded-full origin-left will-change-transform transition-transform duration-[560ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:scale-x-100 motion-reduce:transition-none ${
                              stageShown ? 'scale-x-100' : 'scale-x-0'
                            }`}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
                          <span>Listening 19.8 jam</span>
                          <span>Reading 14.5 jam</span>
                        </div>
                      </div>

                      <div
                        ref={(el) => {
                          if (el) previewCardElsRef.current.set('streak', el);
                          else previewCardElsRef.current.delete('streak');
                        }}
                        data-pv-id="streak"
                        data-pv-idx={1}
                        style={{ transitionDelay: streakShown ? `${streakDelay}ms` : '0ms' }}
                        className={`rounded-2xl bg-[#0e1c2e] border border-sky-400/15 p-4 flex flex-col justify-between will-change-[transform,opacity] transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                          streakShown
                            ? 'opacity-100 translate-x-0 translate-y-0'
                            : 'opacity-0 -translate-x-2 translate-y-3'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          <span>Streak Aktif</span>
                          <Flame
                            style={{
                              transitionDelay: streakShown ? `${streakDelay + 140}ms` : '0ms',
                            }}
                            className={`w-4 h-4 text-sky-400 transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:scale-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                              streakShown
                                ? 'opacity-100 scale-100 translate-y-0'
                                : 'opacity-0 scale-75 translate-y-1'
                            }`}
                          />
                        </div>
                        <div className="text-2xl font-bold tabular-nums text-sky-400 my-2">
                          12 Hari
                        </div>
                        <p className="text-xs font-medium text-slate-400 tabular-nums">
                          Rekor terbaik 24 hari • 34.3 jam total
                        </p>
                      </div>

                      <div
                        ref={(el) => {
                          if (el) previewCardElsRef.current.set('monthly', el);
                          else previewCardElsRef.current.delete('monthly');
                        }}
                        data-pv-id="monthly"
                        data-pv-idx={2}
                        style={{ transitionDelay: monthlyShown ? `${monthlyDelay}ms` : '0ms' }}
                        className={`rounded-2xl bg-[#0e1c2e] border border-sky-400/15 p-4 flex flex-col justify-between will-change-[transform,opacity] transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                          monthlyShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-[14px]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          <span>Progres Bulan Ini</span>
                          <span
                            style={{
                              transitionDelay: monthlyShown ? `${monthlyDelay + 190}ms` : '0ms',
                            }}
                            className={`text-[11px] font-bold tabular-nums text-sky-400 inline-block transition-[transform,opacity] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                              monthlyShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-1.5'
                            }`}
                          >
                            ▲ +42%
                          </span>
                        </div>
                        <div
                          style={{
                            transitionDelay: monthlyShown ? `${monthlyDelay + 130}ms` : '0ms',
                          }}
                          className={`text-2xl font-bold tabular-nums text-white my-2 transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                            monthlyShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
                          }`}
                        >
                          28.4 Jam
                        </div>
                        <p className="text-xs font-medium text-slate-400 tabular-nums">
                          Listening 15.8j • Reading 11.4j • Rasio 2 : 3
                        </p>
                      </div>
                    </>
                  );
                })()}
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
                ].map((card, cardIdx) => {
                  const id = `media-${cardIdx}`;
                  const delay = revealedPreviewCards[id];
                  const shown = delay !== undefined;
                  return (
                    <div
                      key={card.title}
                      ref={(el) => {
                        if (el) previewCardElsRef.current.set(id, el);
                        else previewCardElsRef.current.delete(id);
                      }}
                      data-pv-id={id}
                      data-pv-idx={3 + cardIdx}
                      style={{ transitionDelay: shown ? `${delay}ms` : '0ms' }}
                      className={`rounded-2xl bg-[#0e1c2e] hover:bg-white/[0.08] border border-sky-400/15 hover:border-sky-400/35 p-3 flex items-center gap-3 will-change-[transform,opacity] transition-[transform,opacity,background-color,border-color] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none group ${
                        shown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
                      }`}
                    >
                      <div className="w-11 h-14 rounded-lg shrink-0 overflow-hidden">
                        <div className="w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03] motion-reduce:transition-none">
                          <MediaCover
                            title={card.title}
                            category={card.category}
                            className="w-11 h-14 rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {card.label}
                        </div>
                        <div className="text-sm font-bold text-white truncate">
                          {card.title}
                        </div>
                        <div className="text-[11px] font-medium tabular-nums text-slate-400">
                          {card.stat}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Kalkulator Target & Estimasi JLPT Interaktif */}
        <section id="kalkulator" ref={calcSectionRef} className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-400">
                <Calculator className="w-3.5 h-3.5" />
                SIMULASI RENCANA BELAJAR
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                {t('landing.sectionCalculator')}
              </h2>
              <p className="text-sm font-medium text-slate-400">
                Atur durasi immersion harian untuk menghitung perkiraan waktu
                mencapai level JLPT tujuanmu.
              </p>
            </div>
          </div>

          <div className="rounded-3xl bg-[#0e1c2e] border border-sky-400/15 p-6 sm:p-7 grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-6 space-y-5">
              <div className="space-y-2">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  1. Pilih Target Milestone JLPT
                </label>
                {(() => {
                  const selectedIdx = Math.max(
                    0,
                    JLPT_MILESTONES.findIndex((m) => m.code === selectedMilestoneCode)
                  );
                  const col = selectedIdx % 2;
                  const row = Math.floor(selectedIdx / 2);
                  return (
                    <div className="relative grid grid-cols-2 gap-2.5">
                      {/* Gliding active rail indicator (#38bdf8, GPU transform-only) */}
                      <div
                        aria-hidden="true"
                        style={{
                          width: 'calc((100% - 0.625rem) / 2)',
                          height: 'calc((100% - 0.625rem) / 2)',
                          transform: `translate3d(calc(${col} * (100% + 0.625rem)), calc(${row} * (100% + 0.625rem)), 0)`,
                        }}
                        className="pointer-events-none absolute top-0 left-0 z-10 rounded-xl border-[1.5px] border-sky-400 bg-sky-500/12 shadow-[inset_0_1px_0_rgba(56,189,248,0.35)] transition-transform duration-[340ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none will-change-transform"
                      />
                      {JLPT_MILESTONES.map((item, idx) => {
                        const active = item.code === selectedMilestoneCode;
                        return (
                          <button
                            key={item.code}
                            type="button"
                            onClick={() => {
                              if (item.code !== selectedMilestoneCode) {
                                setSelectedMilestoneCode(item.code);
                                setCalcRevision((r) => r + 1);
                              }
                            }}
                            style={{
                              transitionDelay: calcRevealed ? `${idx * 40}ms` : '0ms',
                            }}
                            className={`relative z-20 p-3 rounded-xl text-left border transition-[transform,opacity,background-color,border-color] duration-[420ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none cursor-pointer ${
                              calcRevealed
                                ? 'opacity-100 translate-y-0'
                                : 'opacity-0 translate-y-2.5'
                            } ${
                              active
                                ? 'bg-transparent border-transparent'
                                : 'bg-[#0b1623] border-sky-400/15 hover:bg-white/[0.06] hover:border-sky-400/30'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-sm font-bold transition-colors duration-200 ${
                                  active ? 'text-sky-300' : 'text-white'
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
                  );
                })()}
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
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    setCalcMinutes(next);
                    setCalcRevision((r) => r + 1);
                  }}
                  style={{
                    background: `linear-gradient(to right, #38bdf8 0%, #38bdf8 ${((calcMinutes - 30) / (240 - 30)) * 100}%, rgba(255, 255, 255, 0.16) ${((calcMinutes - 30) / (240 - 30)) * 100}%, rgba(255, 255, 255, 0.16) 100%)`,
                  }}
                  className="landing-calc-slider w-full cursor-pointer"
                />
                {(() => {
                  const presetIdx = CALC_PRESETS.indexOf(
                    calcMinutes as (typeof CALC_PRESETS)[number]
                  );
                  return (
                    <div className="relative inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        style={{
                          transform:
                            presetIdx >= 0
                              ? `translate3d(calc(${presetIdx} * (100% + 0.375rem)), 0, 0)`
                              : 'translate3d(0, 0, 0)',
                          opacity: presetIdx >= 0 ? 1 : 0,
                        }}
                        className="pointer-events-none absolute top-0 left-0 z-10 h-full w-14 rounded-full border border-sky-400 bg-sky-500/20 transition-[transform,opacity] duration-[300ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none will-change-transform"
                      />
                      {CALC_PRESETS.map((preset) => {
                        const active = calcMinutes === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              if (calcMinutes !== preset) {
                                setCalcMinutes(preset);
                                setCalcRevision((r) => r + 1);
                              }
                            }}
                            className={`relative z-20 w-14 py-1 rounded-full text-xs font-semibold tabular-nums text-center border transition-colors cursor-pointer ${
                              active
                                ? 'bg-transparent text-sky-200 border-transparent'
                                : 'bg-[#0b1623] text-slate-300 border-sky-400/15 hover:bg-white/[0.1]'
                            }`}
                          >
                            {preset}m
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="relative overflow-hidden lg:col-span-6 p-5 sm:p-6 rounded-2xl bg-[#0b1623] border border-sky-400/15 space-y-5">
              {/* One-shot diagonal light-sweep when calculator values change */}
              {calcRevision > 0 && (
                <span
                  key={`sweep-${calcRevision}`}
                  aria-hidden="true"
                  className="editorial-calc-sweep pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-[linear-gradient(90deg,transparent_0%,rgba(56,189,248,0.24)_50%,transparent_100%)] will-change-transform"
                />
              )}

              <div
                key={calcRevision > 0 ? `settle-${calcRevision}` : 'settle-init'}
                className={`relative z-10 flex items-start justify-between gap-3 ${
                  calcRevision > 0 ? 'editorial-calc-settle' : ''
                }`}
              >
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Estimasi Tercapai
                  </span>
                  <div className="text-2xl sm:text-3xl font-bold text-white mt-0.5 tabular-nums">
                    {calculatorResult.etaLabel}
                  </div>
                  <p className="text-xs font-medium text-slate-400 mt-1 tabular-nums">
                    Sekitar{' '}
                    <strong className="font-bold tabular-nums text-sky-300">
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

              <div className="relative z-10 grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-[#0e1c2e] border border-sky-400/15">
                  <div className="text-[11px] font-medium text-slate-400">
                    Anime
                  </div>
                  <div className="text-base font-bold tabular-nums text-white mt-0.5">
                    ~
                    <AnimatedNumber value={calculatorResult.animeEpisodes} />
                  </div>
                  <div className="text-[10px] font-medium text-slate-500">
                    episode
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#0e1c2e] border border-sky-400/15">
                  <div className="text-[11px] font-medium text-slate-400">
                    Manga
                  </div>
                  <div className="text-base font-bold tabular-nums text-white mt-0.5">
                    ~
                    <AnimatedNumber value={calculatorResult.mangaVolumes} />
                  </div>
                  <div className="text-[10px] font-medium text-slate-500">
                    volume
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#0e1c2e] border border-sky-400/15">
                  <div className="text-[11px] font-medium text-slate-400">
                    Anki Mining
                  </div>
                  <div className="text-base font-bold tabular-nums text-white mt-0.5">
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
                className="relative z-10 w-full py-3 rounded-full bg-sky-500 hover:bg-sky-400 text-[#06131f] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                Terapkan Target {calcMinutes} mnt/hari ke Dashboard
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>

        {/* Display-Only 6-Card Catalog Showcase (Rhythmic Deck Swap) */}
        <section id="katalog" ref={catalogSectionRef} className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-400">
                <Compass className="w-3.5 h-3.5" />
                PREVIEW KATALOG MEDIA
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white">
                {t('landing.sectionCatalog', { count: CATALOG_TOTAL.toLocaleString('id-ID') })}
              </h2>
              <p className="text-sm font-medium text-slate-400">
                Berikut 6 contoh acak (berganti tiap 5 detik) dari Novel, Anime, Manga,
                Visual Novel, Drama TV hingga Podcast. Masuk ke akun untuk
                mencari, membaca dengan Philia, dan mencatat progres.
              </p>
            </div>
            <span className="self-start sm:self-auto px-3 py-1 rounded-full bg-[#0e1c2e] border border-sky-400/15 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1.5 shrink-0">
              <Lock className="w-3 h-3 text-sky-400" />
              Hanya Tampilan Preview (6 acak)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {catalogPreview.map((item, previewIndex) => {
              const slotDelay = revealedCatalogSlots[previewIndex];
              const slotRevealed = slotDelay !== undefined;
              const isDeckSwap = catalogCycle > 0 || catalogSwapping;
              return (
                <article
                  key={`${catalogCycle}-${item.id}`}
                  ref={(el) => {
                    if (el) catalogSlotElsRef.current.set(previewIndex, el);
                    else catalogSlotElsRef.current.delete(previewIndex);
                  }}
                  data-cat-slot={previewIndex}
                  style={
                    isDeckSwap
                      ? {
                          animationDelay: catalogSwapping
                            ? '0ms'
                            : `${previewIndex * 45}ms`,
                          transitionDelay: catalogSwapping
                            ? `${previewIndex * 30}ms`
                            : '0ms',
                        }
                      : {
                          transitionDelay: slotRevealed ? `${slotDelay}ms` : '0ms',
                        }
                  }
                  aria-label={`Preview ${item.title}`}
                  className={`min-w-0 overflow-hidden rounded-2xl bg-[#0e1c2e] border border-sky-400/15 p-4 flex items-start gap-3.5 select-none pointer-events-none cursor-default will-change-[transform,opacity] ${
                    catalogSwapping
                      ? 'landing-preview-card-out'
                      : isDeckSwap
                        ? 'landing-preview-card'
                        : `transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                            slotRevealed
                              ? 'opacity-100 translate-x-0 translate-y-0'
                              : 'opacity-0 -translate-x-[10px] translate-y-[10px]'
                          }`
                  }`}
                >
                  <MediaCover
                    title={item.title}
                    category={item.category}
                    coverImage={item.coverImage}
                    className="w-20 h-28 rounded-xl shrink-0"
                  />
                  <div className="min-w-0 flex-1 overflow-hidden flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[10px] font-bold text-sky-300">
                        {item.section}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-[#0b1623] border border-sky-400/15 text-[10px] font-semibold text-slate-300">
                        {item.difficultyTier}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold text-white leading-snug line-clamp-2">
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
              );
            })}
          </div>

          <div className="rounded-2xl bg-[#0e1c2e] border border-sky-400/15 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-bold text-white tabular-nums">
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
              className="rounded-full bg-sky-500 hover:bg-sky-400 text-[#06131f] px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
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

        {/* Peringkat & Aktivitas Komunitas */}
        <section id="komunitas" className="space-y-6">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-400">
              <Users className="w-3.5 h-3.5" />
              BELAJAR BERSAMA KOMUNITAS
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              {t('landing.sectionCommunity')}
            </h2>
            <p className="text-sm font-medium text-slate-400">
              Pantau progres konsistensi mingguan dan bergabunglah dengan
              pelajar immersion lainnya.
            </p>
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl bg-[#0e1c2e] border border-sky-400/20 overflow-hidden p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Trophy className="w-4 h-4 text-sky-400 shrink-0" />
                  <h3 className="font-bold text-white text-sm truncate">
                    {t('landing.topLearners')}
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-slate-400 shrink-0">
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
                <div className="p-6 text-center text-xs text-slate-400 bg-[#0b1623] rounded-xl border border-sky-400/15">
                  Belum ada pelajar publik tercatat. Daftar atau masuk untuk
                  menampilkan progresmu di peringkat komunitas.
                </div>
              ) : (
                <div className="space-y-2">
                  {leaderboard.map((member, idx) => {
                    const isCurrentUser = Boolean(user?.id && user.id === member.id);
                    const isTopOne = idx === 0;
                    const rowDelay = revealedLeaderboardRows[member.id];
                    const isRevealed = rowDelay !== undefined;
                    return (
                      <Link
                        key={member.id}
                        ref={(el) => {
                          if (el) {
                            leaderboardRowElsRef.current.set(member.id, el);
                          } else {
                            leaderboardRowElsRef.current.delete(member.id);
                          }
                        }}
                        data-lb-id={member.id}
                        data-lb-idx={idx}
                        to={`/u/${encodeURIComponent(member.username || member.id)}`}
                        style={{
                          transitionDelay: isRevealed ? `${rowDelay}ms` : '0ms',
                        }}
                        className={`py-2.5 sm:py-3 px-3 rounded-xl border flex items-center justify-between gap-2.5 sm:gap-3 transition-[transform,opacity,background-color,border-color] duration-[340ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:opacity-100 motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:transition-none overflow-hidden focus-visible:outline-none focus-visible:bg-sky-500/15 focus-visible:border-sky-400/35 ${
                          isRevealed
                            ? 'opacity-100 translate-x-0 translate-y-0'
                            : 'opacity-0 -translate-x-[14px] translate-y-[6px]'
                        } ${
                          isCurrentUser
                            ? 'bg-sky-500/15 border-sky-400/40'
                            : isTopOne
                              ? 'bg-[#0b1929]/80 border-sky-400/35 shadow-[inset_0_1px_0_rgba(56,189,248,0.45),inset_2px_0_0_rgba(56,189,248,0.7)] hover:bg-sky-500/15 hover:border-sky-400/45'
                              : 'bg-[#0b1929]/60 border-sky-400/15 hover:bg-sky-500/15 hover:border-sky-400/35'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 overflow-hidden">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                              idx === 0
                                ? 'bg-sky-400 text-[#07111c]'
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
                            sizeClass="w-9 h-9 sm:w-10 sm:h-10 shrink-0"
                          />
                          <div className="min-w-0 flex-1 overflow-hidden">
                            <div className="font-semibold text-sm text-white flex items-center gap-1.5 min-w-0">
                              <span className="truncate">{member.name}</span>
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

                        <div className="shrink-0 text-right pl-1">
                          <div className="text-xs sm:text-sm font-bold tabular-nums text-white whitespace-nowrap">
                            <TickValue value={`${member.totalHours.toLocaleString('id-ID')} j`} />
                          </div>
                          <div className="text-[11px] font-semibold tabular-nums text-sky-300 inline-flex items-center justify-end gap-1 whitespace-nowrap">
                            <Flame className="w-3 h-3 text-sky-400 shrink-0" />
                            <TickValue value={`${member.streak}h`} />
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col gap-4">
              <div
                ref={activityCardRef}
                className="rounded-2xl bg-[#0e1c2e] border border-sky-400/20 overflow-hidden p-4 sm:p-5 space-y-3.5 flex-1"
              >
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-sky-400 shrink-0" />
                  <h3 className="font-bold text-white text-sm">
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
                  <div className="p-5 text-center text-xs text-slate-400 bg-[#0b1623] rounded-xl border border-sky-400/15">
                    Belum ada catatan sesi terbaru dari komunitas.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activityFeed.map((item, idx) => (
                      <div
                        key={item.id}
                        style={{
                          transitionDelay: activityRevealed ? `${idx * 45}ms` : '0ms',
                        }}
                        className={`group p-2.5 rounded-xl bg-[#0b1623] hover:bg-white/[0.08] border border-sky-400/15 flex items-start gap-3 transition-[transform,opacity,background-color] duration-[420ms] ease-[cubic-bezier(0.19,1,0.22,1)] motion-reduce:transition-none overflow-hidden ${
                          activityRevealed
                            ? 'opacity-100 translate-y-0'
                            : 'opacity-0 translate-y-3'
                        }`}
                      >
                        <div className="relative w-11 h-12 rounded-lg shrink-0 overflow-hidden">
                          <div className="w-full h-full transition-transform duration-300 ease-[cubic-bezier(0.19,1,0.22,1)] group-hover:scale-[1.03] motion-reduce:transition-none">
                            <MediaCover
                              title={item.title}
                              category={item.category}
                              source={item.sourceUrl ?? ''}
                              className="w-11 h-12 rounded-lg shrink-0"
                            />
                          </div>
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute -inset-y-2 left-0 w-1/2 -translate-x-[160%] skew-x-[-20deg] opacity-0 bg-gradient-to-r from-transparent via-white/40 to-transparent transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.19,1,0.22,1)] group-hover:translate-x-[280%] group-hover:opacity-100 motion-reduce:hidden"
                          />
                        </div>
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <div className="flex items-center gap-1.5 mb-0.5 min-w-0">
                            <UserAvatar
                              name={item.userName}
                              avatarUrl={item.avatarUrl}
                              sizeClass="w-4 h-4 shrink-0"
                              textSizeClass="text-[8px]"
                              ringClass=""
                            />
                            <span className="text-[11px] font-bold text-white truncate">
                              {item.userName}
                            </span>
                          </div>
                          <div className="text-xs font-medium text-slate-300 leading-snug line-clamp-2 break-words">
                            {item.action}{' '}
                            <span className="font-bold text-sky-300 break-words">
                              {item.title}
                            </span>
                          </div>
                          <div className="text-[11px] font-medium tabular-nums text-slate-400 mt-0.5 truncate">
                            +{item.minutes} mnt • {item.timeAgo}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-3xl bg-[#0e1c2e] border border-sky-400/15 p-5 space-y-3">
                <h3 className="font-bold text-white text-sm">
                  {t('landing.ctaQuestion')}
                </h3>
                <p className="text-xs font-medium text-slate-400 leading-relaxed">
                  Buat akun gratis dengan Google atau email untuk menyimpan
                  riwayat belajar, jam immersion, dan target harian di cloud.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to="/login?mode=signup"
                    className="rounded-full bg-sky-500 hover:bg-sky-400 text-[#06131f] px-5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    Gabung &amp; Buat Akun Gratis
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    to="/login"
                    className="px-4 py-2.5 rounded-full bg-[#0b1623] hover:bg-white/[0.1] border border-sky-400/20 text-xs font-bold text-white shrink-0 transition-colors"
                  >
                    Masuk
                  </Link>
                </div>

                <div className="pt-2.5 border-t border-sky-400/15">
                  <a
                    href="https://discord.gg/9ZbwNtxe"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-400 hover:text-sky-300 hover:underline"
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
        </div>
      </main>

      {/* 6. Dark Navy Final CTA + Philia Tracker Footer */}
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
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-bold text-sky-800 block">
                    Akun Aktif Saat Ini
                  </span>
                  <span className="font-medium text-sky-700 truncate block">
                    {user.email}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    toast.success('Berhasil keluar dari akun.');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-sky-200 text-rose-600 font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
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
