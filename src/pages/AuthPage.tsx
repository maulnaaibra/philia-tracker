import React, { useEffect, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  validateAndNormalizeEmail,
  validateAndNormalizePhone,
  validatePasswordStrength,
} from '../lib/authValidation';
import {
  signInWithPhoneOrFallback,
  signUpWithPhoneOrFallback,
} from '../lib/phoneAuth';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { DiscordSignInButton } from '../components/DiscordSignInButton';
import { saveStoredYouTubeToken } from '../lib/youtubeApi';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../context/AuthContext';
import { PhiliaLogo } from '../components/PhiliaLogo';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';
type LoginMethod = 'email' | 'phone';

export const AuthPage: React.FC = () => {
  const { t } = useI18n();
  const {
    user,
    loading,
    passwordRecoveryMode,
    clearPasswordRecovery,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const fromPath =
    (location.state as { from?: string } | null)?.from || '/dashboard';

  const initialModeParam = searchParams.get('mode');
  const [mode, setMode] = useState<AuthMode>(() => {
    if (initialModeParam === 'signup') return 'signup';
    if (initialModeParam === 'forgot') return 'forgot';
    if (initialModeParam === 'reset') return 'reset';
    return 'signin';
  });

  const activeMode: AuthMode = passwordRecoveryMode ? 'reset' : mode;
  const isCallbackRoute = location.pathname.endsWith('/auth/callback');

  // Nomor telepon dinonaktifkan: hanya email/Google/Discord (terverifikasi).
  const [loginMethod] = useState<LoginMethod>('email');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [callbackTimedOut, setCallbackTimedOut] = useState(false);
  const [customBridgeBusy, setCustomBridgeBusy] = useState(() =>
    typeof window !== 'undefined' &&
    window.location.hash.includes('philia_token_hash=')
  );

  // Handshake dari Cloudflare Auth Worker (https://auth.philiatracker.my.id)
  useEffect(() => {
    if (!isCallbackRoute) return;
    const rawHash = window.location.hash || '';
    if (!rawHash.includes('philia_token_hash=')) return;
    const params = new URLSearchParams(rawHash.replace(/^#/, ''));
    const tokenHash = params.get('philia_token_hash') || '';
    const nextRaw = params.get('philia_next') || '/dashboard';
    const nextPath = /^\/(?:dashboard|settings)(?:\?[^#]*)?$/.test(nextRaw)
      ? nextRaw
      : '/dashboard';
    const ytToken = params.get('yt_token') || '';
    const ytExp = Number(params.get('yt_exp') || 3600);

    // Segera hapus token dari URL bar & riwayat browser.
    try {
      window.history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
    } catch {
      // ignore
    }

    if (ytToken) {
      saveStoredYouTubeToken(ytToken, ytExp);
    }

    if (!tokenHash) {
      setCustomBridgeBusy(false);
      return;
    }

    let cancelled = false;
    void supabase.auth
      .verifyOtp({ token_hash: tokenHash, type: 'magiclink' })
      .then(({ error }) => {
        if (cancelled) return;
        if (error) {
          toast.error('Sesi login gagal diverifikasi. Silakan coba lagi.');
          setCustomBridgeBusy(false);
          navigate('/login', { replace: true });
          return;
        }
        toast.success('Berhasil masuk!');
        navigate(nextPath, { replace: true });
      })
      .catch(() => {
        if (cancelled) return;
        toast.error('Gagal menyelesaikan login. Silakan coba lagi.');
        setCustomBridgeBusy(false);
        navigate('/login', { replace: true });
      });

    return () => {
      cancelled = true;
    };
  }, [isCallbackRoute, navigate]);

  useEffect(() => {
    if (!isCallbackRoute) return;
    const timer = setTimeout(() => {
      setCallbackTimedOut(true);
    }, 4500);
    return () => clearTimeout(timer);
  }, [isCallbackRoute]);

  useEffect(() => {
    const legacyParams = [
      'goic_error',
      'goic_email',
      'goic_name',
      'goic_picture',
      'goic_sub',
    ];
    if (legacyParams.some((k) => searchParams.has(k))) {
      const next = new URLSearchParams(searchParams);
      legacyParams.forEach((k) => next.delete(k));
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const hash = window.location.hash.replace(/^#/, '');
    const hashParams = new URLSearchParams(hash);
    const errorCode =
      searchParams.get('error') || hashParams.get('error') || '';
    const errorDescription =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      '';

    if (!errorCode && !errorDescription) return;

    toast.error(
      `Login gagal: ${errorDescription || errorCode}`.slice(0, 220)
    );

    if (searchParams.has('error') || searchParams.has('error_description')) {
      const next = new URLSearchParams(searchParams);
      next.delete('error');
      next.delete('error_description');
      next.delete('error_code');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  if (!loading && user && activeMode !== 'reset' && !customBridgeBusy) {
    return <Navigate to={fromPath} replace />;
  }

  if (isCallbackRoute && (!callbackTimedOut || customBridgeBusy)) {
    return (
      <div className="min-h-screen app-bg-canvas flex items-center justify-center p-4">
        <div className="card-pro p-8 max-w-sm w-full text-center space-y-4 animate-scale-in">
          <div className="w-8 h-8 border-2 border-rose-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="space-y-1">
            <h1 className="font-bold text-slate-900">
              Menyelesaikan Autentikasi
            </h1>
            <p className="text-xs font-medium text-slate-500">
              Memverifikasi sesi Supabase Anda, mohon tunggu sebentar...
            </p>
          </div>
        </div>
      </div>
    );
  }

  const ensureConfigured = () => {
    if (isSupabaseConfigured) return true;
    toast.error('Layanan autentikasi belum siap. Silakan coba beberapa saat lagi.');
    return false;
  };

  const handleResendVerification = async () => {
    const emailRes = await validateAndNormalizeEmail(email, true);
    if (!emailRes.valid) {
      toast.error(emailRes.error || 'Isi email kamu dulu.');
      return;
    }
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: emailRes.email,
        options: {
          emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}auth/callback`,
        },
      });
      if (error) throw error;
      toast.success('Email verifikasi dikirim ulang. Cek inbox & spam.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Gagal mengirim ulang email verifikasi.'
      );
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureConfigured()) return;
    setSubmitting(true);

    try {
      if (activeMode === 'signin') {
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
        toast.success('Berhasil masuk!');
        navigate(fromPath, { replace: true });
      } else if (activeMode === 'signup') {
        const pwError = validatePasswordStrength(password);
        if (pwError) throw new Error(pwError);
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
            toast.success('Akun nomor telepon dibuat dan langsung masuk!');
            navigate(fromPath, { replace: true });
          } else {
            toast.success(
              'Akun dibuat! Silakan masuk dengan nomor telepon dan password Anda.'
            );
            setMode('signin');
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
            toast.success('Akun dibuat dan langsung masuk!');
            navigate(fromPath, { replace: true });
          } else {
            toast.success(
              'Link verifikasi telah dikirim ke email Anda. Silakan buka inbox/spam dan klik link konfirmasi untuk mengaktifkan akun.'
            );
            setMode('signin');
          }
        }
      } else if (activeMode === 'forgot') {
        const emailRes = await validateAndNormalizeEmail(email, false);
        if (!emailRes.valid) {
          throw new Error(emailRes.error || 'Email tidak valid.');
        }
        const { error } = await supabase.auth.resetPasswordForEmail(
          emailRes.email,
          {
            redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}login?mode=reset`,
          }
        );
        if (error) throw error;
        toast.success('Link reset password telah dikirim ke email Anda.');
        setMode('signin');
      } else {
        if (password !== confirmPassword) {
          throw new Error('Konfirmasi password tidak cocok.');
        }
        const resetPwError = validatePasswordStrength(password);
        if (resetPwError) throw new Error(resetPwError);
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        clearPasswordRecovery();
        toast.success('Password berhasil diperbarui!');
        navigate('/dashboard', { replace: true });
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : '';
      if (/email not confirmed/i.test(raw)) {
        toast.error(
          'Email belum dikonfirmasi. Cek inbox/spam lalu klik link verifikasi (atau pakai "Kirim ulang" di bawah).'
        );
      } else if (/rate limit|too many/i.test(raw)) {
        toast.error(
          'Terlalu banyak percobaan email. Tunggu beberapa menit lalu coba lagi.'
        );
      } else if (/already registered|already been registered/i.test(raw)) {
        toast.error(
          'Email ini sudah terdaftar. Pakai "Masuk" atau "Lupa password".'
        );
      } else {
        toast.error(raw || 'Autentikasi gagal');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen app-bg-canvas text-slate-900 flex flex-col justify-center px-4 py-10 relative overflow-x-hidden">
      <div className="max-w-md w-full mx-auto space-y-5 relative z-10 animate-fade-up">
        {user ? (
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-rose-600 app-canvas-subtitle transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Dashboard
          </Link>
        ) : (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-600 hover:text-rose-600 app-canvas-subtitle transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Kembali ke Beranda
            </Link>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/85 backdrop-blur border border-rose-200 text-[11px] font-bold text-rose-700 shadow-xs">
              <ShieldCheck className="w-3.5 h-3.5" />
              Wajib Masuk untuk Lanjut
            </div>
          </div>
        )}

        <div className="flex justify-end"><LanguageSwitcher /></div>

        <div className="card-pro p-6 sm:p-7 space-y-5 animate-scale-in">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <PhiliaLogo className="w-10 h-10" />
              <div>
                <h1 className="text-lg font-extrabold text-slate-900 leading-tight">
                  {activeMode === 'signin'
                    ? t('auth.signinTitle')
                    : activeMode === 'signup'
                      ? t('auth.signupTitle')
                      : activeMode === 'forgot'
                        ? 'Reset Password'
                        : 'Atur Password Baru'}
                </h1>
                <p className="text-xs font-medium text-slate-500 mt-0.5">
                  {isCallbackRoute && callbackTimedOut
                    ? 'Sesi callback selesai atau kadaluarsa. Silakan masuk ulang.'
                    : 'Simpan & sinkronkan progres immersion lintas perangkat.'}
                </p>
              </div>
            </div>
          </div>

          {(activeMode === 'signin' || activeMode === 'signup') && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100/80 border border-slate-200/80 text-[11px] font-semibold text-slate-600">
              <Mail className="w-3.5 h-3.5 text-rose-600" />
              {t('auth.email')}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="space-y-3">
            {activeMode === 'signup' && (
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required={loginMethod === 'phone'}
                  name="fullName"
                  autoComplete="name"
                  placeholder="Nama Tampilan (misal: Maulana)"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white transition"
                />
              </div>
            )}

            {activeMode !== 'reset' &&
              (loginMethod === 'phone' && activeMode !== 'forgot' ? (
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="tel"
                    required
                    name="phone"
                    autoComplete="tel"
                    inputMode="tel"
                    placeholder="Nomor Telepon / WA (contoh: 081234567890)"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white transition"
                  />
                </div>
              ) : (
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Alamat Email Asli (Gmail, Yahoo, dll.)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white transition"
                  />
                </div>
              ))}

            {activeMode !== 'forgot' && (
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={8}
                  name="password"
                  autoComplete={
                    activeMode === 'signin' ? 'current-password' : 'new-password'
                  }
                  placeholder={
                    activeMode === 'reset'
                      ? 'Password baru (min. 8 karakter)'
                      : 'Password (min. 8 karakter)'
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white transition"
                />
                {(activeMode === 'signup' || activeMode === 'reset') && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    Minimal 8 karakter, kombinasi huruf dan angka.
                  </p>
                )}
              </div>
            )}

            {activeMode === 'reset' && (
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={8}
                  name="confirmPassword"
                  autoComplete="new-password"
                  placeholder="Konfirmasi password baru"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-medium text-slate-900 focus:outline-none focus:border-rose-500 focus:bg-white transition"
                />
              </div>
            )}

            {activeMode === 'signin' && loginMethod === 'email' && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-xs font-semibold text-slate-500 hover:text-rose-600 hover:underline cursor-pointer"
                >
                  {t('auth.forgot')}
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-crimson w-full py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting
                ? 'Memproses...'
                : activeMode === 'signin'
                  ? loginMethod === 'phone'
                    ? 'Masuk dengan Nomor Telepon'
                    : 'Masuk dengan Email'
                  : activeMode === 'signup'
                    ? loginMethod === 'phone'
                      ? 'Daftar dengan Nomor Telepon'
                      : 'Daftar dengan Email'
                    : activeMode === 'forgot'
                      ? 'Kirim Link Reset Password'
                      : 'Simpan Password Baru'}
            </button>

            {activeMode === 'signin' && (
              <div className="text-center text-[11px] text-slate-500">
                Belum dapat email verifikasi?{' '}
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  className="bg-transparent text-rose-600 font-bold hover:underline cursor-pointer"
                >
                  Kirim ulang
                </button>
              </div>
            )}

            {(activeMode === 'signin' || activeMode === 'signup') && (
              <div className="text-center text-xs font-medium text-slate-500 pt-1">
                {activeMode === 'signin' ? 'Belum punya akun?' : 'Sudah punya akun?'}{' '}
                <button
                  type="button"
                  onClick={() =>
                    setMode(activeMode === 'signin' ? 'signup' : 'signin')
                  }
                  className="bg-transparent text-rose-600 font-bold hover:underline cursor-pointer"
                >
                  {activeMode === 'signin'
                    ? t('auth.signupTab')
                    : t('auth.signinTab')}
                </button>
              </div>
            )}
          </form>

          {(activeMode === 'signin' || activeMode === 'signup') && (
            <>
              <div className="flex items-center gap-3 text-xs font-semibold text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>{t('auth.otherOptions')}</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <GoogleSignInButton
                onSuccess={() => navigate(fromPath, { replace: true })}
                disabled={submitting}
              />
              <DiscordSignInButton
                onSuccess={() => navigate(fromPath, { replace: true })}
                disabled={submitting}
              />
            </>
          )}

          <div className="pt-3 border-t border-slate-100 space-y-2 text-center text-xs font-medium text-slate-500">
            {activeMode === 'forgot' && (
              <p>
                Sudah ingat password Anda?{' '}
                <button
                  type="button"
                  onClick={() => setMode('signin')}
                  className="text-rose-600 font-bold hover:underline cursor-pointer"
                >
                  Kembali masuk
                </button>
              </p>
            )}

            <p className="text-[11px] text-slate-400">
              Data immersion, target harian, dan sinkronisasi Anki tersimpan aman di akun Supabase Anda.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
