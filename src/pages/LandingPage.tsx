import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Flame,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Phone,
  Settings,
  User as UserIcon,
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
  type CommunityFeedItem,
  type CommunityLearner,
} from '../lib/publicShowcase';
import { useCatalog } from '../lib/catalogLoader';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { DiscordSignInButton } from '../components/DiscordSignInButton';
import { MediaCover } from '../components/MediaCover';
import { ImmersionCommunitySection } from '../components/landing/ImmersionCommunitySection';
import {
  ImmersionShowcase3D,
  type ShowcaseCatalogItem,
} from '../components/landing/ImmersionShowcase3D';
import '../components/landing/ImmersionLandingSections.css';
import { useAuth } from '../context/AuthContext';
import { PhiliaLogo } from '../components/PhiliaLogo';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { WallpaperCustomizerDialog } from '../components/WallpaperCustomizerPopover';
import { ZenIslandHero } from '../components/scene3d/ZenIslandHero';
import { EditorialHero } from '../components/landing/EditorialHero';
import { KineticMarquee } from '../components/landing/KineticMarquee';
import { EditorialBento } from '../components/landing/EditorialBento';
import { EditorialStats } from '../components/landing/EditorialStats';
import { EditorialFooter } from '../components/landing/EditorialFooter';
import { JlptCalculatorSection } from '../components/landing/JlptCalculatorSection';
import { CATALOG_TOTAL } from '../lib/mediaCovers';
import { useI18n } from '../lib/i18n';

export const LandingPage: React.FC = () => {
  const { t } = useI18n();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const isCloudLoggedIn = Boolean(user);

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [themeDialogOpen, setThemeDialogOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { items: loadedCatalog } = useCatalog<ShowcaseCatalogItem>();

  const previewCardElsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const [revealedPreviewCards, setRevealedPreviewCards] = useState<
    Record<string, number>
  >({});

  useEffect(() => {
    if (previewCardElsRef.current.size === 0) return;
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

    return () => {
      pvIo.disconnect();
    };
  }, []);
  const [isSignUp, setIsSignUp] = useState(false);
  const [loginMethod, setLoginMethod] = useState<'email' | 'phone'>('email');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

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
      .catch((err) => {
        console.error(
          '[Philia Community] Gagal memuat data komunitas Landing Page:',
          err
        );
      })
      .finally(() => {
        if (active) setLoadingCommunity(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenDashboard = () => {
    if (!user) {
      toast('Silakan masuk atau daftar terlebih dahulu untuk membuka Dashboard.');
      navigate('/login', { state: { from: '/dashboard' } });
      return;
    }
    navigate('/dashboard');
  };

  const handleApplyCalculatorGoal = async (minutes: number) => {
    if (!user) {
      toast('Silakan masuk atau daftar terlebih dahulu untuk menyimpan target.');
      navigate('/login', { state: { from: `/dashboard?goal=${minutes}` } });
      return;
    }
    await supabase
      .from('profiles')
      .update({ daily_goal_minutes: minutes })
      .eq('id', user.id);
    toast.success(`Target harian ${minutes} mnt/hari diterapkan!`);
    navigate(`/dashboard?goal=${minutes}`);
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
    <div className="min-h-screen overflow-x-clip flex flex-col relative font-editorial-body bg-[var(--bg-page)] text-[var(--text-primary)] transition-colors duration-200">
      <header
        data-editorial-header="true"
        className="sticky top-0 z-30 border-b border-[var(--border-subtle)] pt-[env(safe-area-inset-top)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Menu Navigasi Beranda"
              className="lg:hidden p-2 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? (
                <X className="w-4 h-4" />
              ) : (
                <Menu className="w-4 h-4" />
              )}
            </button>
            <PhiliaLogo className="w-8 h-8" withShadow={false} />
            <span className="font-extrabold text-base sm:text-lg tracking-tight leading-none whitespace-nowrap">
              <span className="text-[var(--text-primary)]">Philia</span>{' '}
              <span className="text-[var(--accent-strong)]">Tracker</span>
            </span>
          </div>

          <nav className="hidden lg:flex items-center gap-7 text-[13px] font-semibold text-[var(--text-secondary)]">
            <a href="#tur-3d" className="hover:text-[var(--accent-strong)] transition-colors whitespace-nowrap">
              Tur 3D
            </a>
            <a href="#fitur" className="hover:text-[var(--accent-strong)] transition-colors whitespace-nowrap">
              {t('landing.navFeatures')}
            </a>
            <a href="#preview" className="hover:text-[var(--accent-strong)] transition-colors whitespace-nowrap">
              {t('landing.navSummary')}
            </a>
            <a href="#kalkulator" className="hover:text-[var(--accent-strong)] transition-colors whitespace-nowrap">
              {t('landing.navCalculator')}
            </a>
            <a href="#komunitas" className="hover:text-[var(--accent-strong)] transition-colors whitespace-nowrap">
              {t('landing.navLeaderboard')}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher compact className="hidden sm:inline-block" />
            <button
              type="button"
              onClick={() => setThemeDialogOpen((prev) => !prev)}
              aria-expanded={themeDialogOpen}
              title="Ubah Tema & Warna"
              aria-label="Ubah Tema & Warna"
              className="p-2 rounded-full bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleOpenDashboard}
              className="rounded-full bg-[var(--accent)] hover:brightness-110 text-[var(--accent-contrast)] px-4 sm:px-5 py-2 text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <span className="hidden sm:inline">Ke Dashboard</span>
              <span className="sm:hidden">Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[var(--border-subtle)] px-4 py-3 space-y-2 bg-[var(--bg-surface)]">
            <div className="grid grid-cols-2 gap-1.5 text-xs font-bold text-[var(--text-primary)]">
              <a
                href="#tur-3d"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:opacity-90"
              >
                Tur 3D
              </a>
              <a
                href="#fitur"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:opacity-90"
              >
                {t('landing.navFeatures')}
              </a>
              <a
                href="#preview"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:opacity-90"
              >
                {t('landing.navSummary')}
              </a>
              <a
                href="#kalkulator"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:opacity-90"
              >
                {t('landing.navCalculator')}
              </a>
              <a
                href="#komunitas"
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:opacity-90"
              >
                {t('landing.navLeaderboard')}
              </a>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setThemeDialogOpen(true);
                }}
                className="px-3 py-2 rounded-xl bg-[var(--bg-elevated)] hover:opacity-90 inline-flex items-center gap-1.5 text-left cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-[var(--accent-strong)]" />
                <span>Tema &amp; Warna</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setIsSignUp(false);
                setShowAuthModal(true);
              }}
              className="w-full py-2.5 px-3 rounded-full bg-[var(--accent)] hover:brightness-110 text-xs font-bold text-[var(--accent-contrast)] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>
                {isCloudLoggedIn ? 'Akun & Ganti Login' : 'Masuk / Daftar Akun'}
              </span>
            </button>
          </div>
        )}
      </header>

      <WallpaperCustomizerDialog
        open={themeDialogOpen}
        onClose={() => setThemeDialogOpen(false)}
      />

      {/* 1 & 2. Kanvas Utuh Tema Aktif: Hero + Full-Screen Sticky Scrollytelling 3D Pulau Philia */}
      <div className="relative w-full bg-[var(--bg-page)]">
        <EditorialHero
          isCloudLoggedIn={isCloudLoggedIn}
          loginLabel={t('landing.login')}
          onOpenDashboard={handleOpenDashboard}
          onOpenAuth={() => {
            setIsSignUp(false);
            setShowAuthModal(true);
          }}
        />

        <ZenIslandHero
          ctaLabel={t('landing.cta')}
          onOpenDashboard={handleOpenDashboard}
        />
      </div>

      {/* 2. Subtle Kinetic Marquee */}
      <KineticMarquee />

      {/* 3. Bento Grid Fitur */}
      <EditorialBento />

      {/* 4. Live Counter Statistik (Fixed 700ms count-up) */}
      <EditorialStats catalogTotal={CATALOG_TOTAL} />

      {/* 5. Showcase: Preview, Kalkulator JLPT, Katalog, Leaderboard */}
      <main className="flex-1 w-full bg-[var(--bg-page)] text-[var(--text-primary)] relative z-10">
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-16 pb-24 space-y-24">
        {/* Dashboard Preview */}
        <section id="preview">
          <div className="w-full overflow-hidden">
            <div className="px-0 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]/35" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]/65" />
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)]" />
              </div>
              <div className="px-4 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-medium text-[var(--text-secondary)] truncate">
                philiatracker.my.id/dashboard
              </div>
              <button
                type="button"
                onClick={handleOpenDashboard}
                className="text-[11px] font-bold text-[var(--accent-strong)] hover:underline cursor-pointer transition-colors shrink-0"
              >
                Masuk Workspace →
              </button>
            </div>

            <div className="pt-6 sm:pt-8 space-y-7">
              <div className="grid md:grid-cols-3 gap-6 sm:gap-8 pb-4">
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
                        className={`py-2 md:py-1 space-y-3 will-change-[transform,opacity] transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                          stageShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-[14px]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Tahap Immersion
                          </span>
                          <span className="text-xs font-semibold tabular-nums text-[var(--accent-strong)]">
                            34.3 / 150 Jam
                          </span>
                        </div>
                        <div className="text-2xl font-bold text-[var(--text-primary)]">
                          Tahap N5 · Dasar
                        </div>
                        <div className="h-2 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                          <div
                            style={{
                              transitionDelay: stageShown ? `${stageDelay + 180}ms` : '0ms',
                              background: 'linear-gradient(to right, var(--accent-strong), var(--accent-light))',
                            }}
                            className={`h-full w-1/4 rounded-full origin-left will-change-transform transition-transform duration-[560ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:scale-x-100 motion-reduce:transition-none ${
                              stageShown ? 'scale-x-100' : 'scale-x-0'
                            }`}
                          />
                        </div>
                        <div className="flex justify-between text-[11px] text-[var(--text-muted)] tabular-nums">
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
                        className={`py-2 md:py-1 flex flex-col justify-between will-change-[transform,opacity] transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-x-0 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                          streakShown
                            ? 'opacity-100 translate-x-0 translate-y-0'
                            : 'opacity-0 -translate-x-2 translate-y-3'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          <span>Streak Aktif</span>
                          <Flame
                            style={{
                              transitionDelay: streakShown ? `${streakDelay + 140}ms` : '0ms',
                            }}
                            className={`w-4 h-4 text-[var(--accent-strong)] transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:scale-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                              streakShown
                                ? 'opacity-100 scale-100 translate-y-0'
                                : 'opacity-0 scale-75 translate-y-1'
                            }`}
                          />
                        </div>
                        <div className="text-2xl font-bold tabular-nums text-[var(--accent-strong)] my-2">
                          12 Hari
                        </div>
                        <p className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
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
                        className={`py-2 md:py-1 flex flex-col justify-between will-change-[transform,opacity] transition-[transform,opacity] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                          monthlyShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-[14px]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          <span>Progres Bulan Ini</span>
                          <span
                            style={{
                              transitionDelay: monthlyShown ? `${monthlyDelay + 190}ms` : '0ms',
                            }}
                            className={`text-[11px] font-bold tabular-nums text-[var(--accent-strong)] inline-block transition-[transform,opacity] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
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
                          className={`text-2xl font-bold tabular-nums text-[var(--text-primary)] my-2 transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none ${
                            monthlyShown ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
                          }`}
                        >
                          28.4 Jam
                        </div>
                        <p className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
                          Listening 15.8j • Reading 11.4j • Rasio 2 : 3
                        </p>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="grid sm:grid-cols-3 gap-x-6 gap-y-4">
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
                      className={`py-2.5 px-1.5 rounded-lg hover:bg-[var(--bg-surface)] flex items-center gap-3 will-change-[transform,opacity] transition-[transform,opacity,background-color] duration-[460ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:opacity-100 motion-reduce:translate-y-0 motion-reduce:transition-none group ${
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
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          {card.label}
                        </div>
                        <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                          {card.title}
                        </div>
                        <div className="text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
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
        <JlptCalculatorSection
          title={t('landing.sectionCalculator')}
          onApplyGoal={handleApplyCalculatorGoal}
        />
        </div>

        {/* Target 1: 3D Three.js Scroll Showcase (#katalog) */}
        <ImmersionShowcase3D
          catalog={loadedCatalog}
          catalogTotal={CATALOG_TOTAL}
          isCloudLoggedIn={isCloudLoggedIn}
          onOpenCatalog={handleOpenCatalog}
        />

        {/* Target 2: Deep Ocean Night Peringkat & Aktivitas Pelajar */}
        <ImmersionCommunitySection
          leaderboard={leaderboard}
          activityFeed={activityFeed}
          loadingCommunity={loadingCommunity}
          currentUserId={user?.id}
          sectionTitle={t('landing.sectionCommunity')}
          topLearnersLabel={t('landing.topLearners')}
          recentActivityLabel={t('landing.recentActivity')}
          ctaQuestion={t('landing.ctaQuestion')}
          discordLabel={t('landing.discord')}
        />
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
