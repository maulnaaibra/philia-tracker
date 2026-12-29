import React, { useCallback, useEffect, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  validateAndNormalizeEmail,
  validatePasswordStrength,
} from '../lib/authValidation';
import { DEMO_MODE_KEY } from '../lib/demoData';
import '../lib/googleAuth';
import {
  isSupabaseConfigured,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  supabase,
} from '../lib/supabase';
import { saveStoredYouTubeToken } from '../lib/youtubeApi';
import { LANGUAGES, type Language, useI18n } from '../lib/i18n';
import { useAuth } from '../context/AuthContext';
import {
  applyAppearanceToDocument,
  loadAppearanceSettings,
  subscribeAppearanceChanges,
} from '../lib/appearance';
import { LoginStage3D } from '../components/login/LoginStage3D';
import '../components/login/PhiliaLoginPage.css';

type AuthMode = 'signin' | 'signup' | 'forgot' | 'reset';
type MsgTone = 'info' | 'error' | 'success';

interface LoginCopy {
  backHome: string;
  backDashboard: string;
  signinTitle: string;
  signinSub: string;
  signupTitle: string;
  signupSub: string;
  forgotTitle: string;
  forgotSub: string;
  resetTitle: string;
  resetSub: string;
  callbackExpired: string;
  fullNameLabel: string;
  fullNamePlaceholder: string;
  emailLabel: string;
  emailPlaceholder: string;
  passwordLabel: string;
  newPasswordLabel: string;
  confirmPasswordLabel: string;
  passwordHint: string;
  forgotLink: string;
  showPw: string;
  hidePw: string;
  submitSignin: string;
  submitSignup: string;
  submitForgot: string;
  submitReset: string;
  submitting: string;
  noAccount: string;
  hasAccount: string;
  rememberedPw: string;
  goSignup: string;
  goSignin: string;
  googleBtn: string;
  googleBusy: string;
  discordBtn: string;
  discordBusy: string;
  resendPrefix: string;
  resendBtn: string;
  callbackTitle: string;
  callbackDesc: string;
  msgSignedIn: string;
  msgAccountCreated: string;
  msgVerifySent: string;
  msgResetSent: string;
  msgPasswordUpdated: string;
  msgResent: string;
  msgFillEmailFirst: string;
  msgResendFailed: string;
  msgPasswordMismatch: string;
  msgUnconfirmed: string;
  msgRateLimit: string;
  msgAlreadyRegistered: string;
  msgAuthFailed: string;
  msgNotConfigured: string;
  msgGoogleDisabled: string;
  msgGoogleFailed: string;
  msgDiscordFailed: string;
}

const COPY: Record<Language, LoginCopy> = {
  id: {
    backHome: '← Beranda',
    backDashboard: '← Dashboard',
    signinTitle: 'Masuk ke Philia',
    signinSub: 'Lanjutkan dari halaman terakhirmu.',
    signupTitle: 'Daftar ke Philia',
    signupSub: 'Mulai catat perjalanan immersion bahasamu.',
    forgotTitle: 'Reset Password',
    forgotSub: 'Kami kirim tautan pemulihan ke emailmu.',
    resetTitle: 'Password Baru',
    resetSub: 'Atur password baru untuk akun Philia-mu.',
    callbackExpired: 'Sesi callback selesai atau kadaluarsa. Silakan masuk ulang.',
    fullNameLabel: 'Nama Tampilan',
    fullNamePlaceholder: 'Maulana',
    emailLabel: 'Email',
    emailPlaceholder: 'nama@gmail.com',
    passwordLabel: 'Password',
    newPasswordLabel: 'Password Baru',
    confirmPasswordLabel: 'Konfirmasi Password',
    passwordHint: 'Minimal 8 karakter, kombinasi huruf dan angka.',
    forgotLink: 'Lupa?',
    showPw: 'Tampilkan',
    hidePw: 'Sembunyikan',
    submitSignin: 'Masuk',
    submitSignup: 'Daftar',
    submitForgot: 'Kirim Link Reset',
    submitReset: 'Simpan Password',
    submitting: 'Memproses...',
    noAccount: 'Belum punya akun?',
    hasAccount: 'Sudah punya akun?',
    rememberedPw: 'Sudah ingat password?',
    goSignup: 'Daftar',
    goSignin: 'Masuk',
    googleBtn: 'Lanjutkan dengan Google →',
    googleBusy: 'Menghubungkan Google...',
    discordBtn: 'Lanjutkan dengan Discord →',
    discordBusy: 'Menghubungkan Discord...',
    resendPrefix: 'Email verifikasi belum masuk?',
    resendBtn: 'Kirim ulang',
    callbackTitle: 'Menyelesaikan Autentikasi',
    callbackDesc: 'Memverifikasi sesi Supabase Anda, mohon tunggu sebentar...',
    msgSignedIn: 'Berhasil masuk!',
    msgAccountCreated: 'Akun dibuat dan langsung masuk!',
    msgVerifySent:
      'Link verifikasi telah dikirim ke email Anda. Cek inbox atau spam untuk mengaktifkan akun.',
    msgResetSent: 'Link reset password telah dikirim ke email Anda.',
    msgPasswordUpdated: 'Password berhasil diperbarui!',
    msgResent: 'Email verifikasi dikirim ulang. Cek inbox & spam.',
    msgFillEmailFirst: 'Isi email kamu dulu.',
    msgResendFailed: 'Gagal mengirim ulang email verifikasi.',
    msgPasswordMismatch: 'Konfirmasi password tidak cocok.',
    msgUnconfirmed:
      'Email belum dikonfirmasi. Cek inbox/spam lalu klik link verifikasi (atau pakai "Kirim ulang" di bawah).',
    msgRateLimit:
      'Terlalu banyak percobaan email. Tunggu beberapa menit lalu coba lagi.',
    msgAlreadyRegistered:
      'Email ini sudah terdaftar. Pakai "Masuk" atau "Lupa?".',
    msgAuthFailed: 'Autentikasi gagal.',
    msgNotConfigured:
      'Layanan autentikasi belum siap. Silakan coba beberapa saat lagi.',
    msgGoogleDisabled:
      'Login Google sedang dinonaktifkan. Silakan masuk dengan Email & Password.',
    msgGoogleFailed: 'Login Google gagal dimulai. Silakan coba lagi.',
    msgDiscordFailed: 'Login Discord gagal dimulai. Silakan coba lagi.',
  },
  en: {
    backHome: '← Home',
    backDashboard: '← Dashboard',
    signinTitle: 'Sign in to Philia',
    signinSub: 'Pick up right from your last page.',
    signupTitle: 'Join Philia',
    signupSub: 'Start tracking your language immersion journey.',
    forgotTitle: 'Reset Password',
    forgotSub: "We'll send a recovery link to your email.",
    resetTitle: 'New Password',
    resetSub: 'Set a new password for your Philia account.',
    callbackExpired: 'Callback session finished or expired. Please sign in again.',
    fullNameLabel: 'Display Name',
    fullNamePlaceholder: 'Maulana',
    emailLabel: 'Email',
    emailPlaceholder: 'you@gmail.com',
    passwordLabel: 'Password',
    newPasswordLabel: 'New Password',
    confirmPasswordLabel: 'Confirm Password',
    passwordHint: 'At least 8 characters with letters and numbers.',
    forgotLink: 'Forgot?',
    showPw: 'Show',
    hidePw: 'Hide',
    submitSignin: 'Sign in',
    submitSignup: 'Create account',
    submitForgot: 'Send Reset Link',
    submitReset: 'Save Password',
    submitting: 'Working...',
    noAccount: "Don't have an account?",
    hasAccount: 'Already have an account?',
    rememberedPw: 'Remember your password?',
    goSignup: 'Sign up',
    goSignin: 'Sign in',
    googleBtn: 'Continue with Google →',
    googleBusy: 'Connecting Google...',
    discordBtn: 'Continue with Discord →',
    discordBusy: 'Connecting Discord...',
    resendPrefix: "Didn't receive the verification email?",
    resendBtn: 'Resend',
    callbackTitle: 'Completing Sign-In',
    callbackDesc: 'Verifying your Supabase session, please wait a moment...',
    msgSignedIn: 'Signed in!',
    msgAccountCreated: 'Account created and signed in!',
    msgVerifySent:
      'A verification link has been sent to your email. Check your inbox or spam folder.',
    msgResetSent: 'A password reset link has been sent to your email.',
    msgPasswordUpdated: 'Password updated successfully!',
    msgResent: 'Verification email resent. Check your inbox & spam.',
    msgFillEmailFirst: 'Please enter your email first.',
    msgResendFailed: 'Failed to resend verification email.',
    msgPasswordMismatch: 'Password confirmation does not match.',
    msgUnconfirmed:
      'Email not confirmed yet. Check your inbox/spam or use "Resend" below.',
    msgRateLimit:
      'Too many email attempts. Please wait a few minutes and try again.',
    msgAlreadyRegistered:
      'This email is already registered. Use "Sign in" or "Forgot?".',
    msgAuthFailed: 'Authentication failed.',
    msgNotConfigured: 'Auth service is not ready yet. Please try again shortly.',
    msgGoogleDisabled:
      'Google sign-in is currently disabled. Please use Email & Password.',
    msgGoogleFailed: 'Could not start Google sign-in. Please try again.',
    msgDiscordFailed: 'Could not start Discord sign-in. Please try again.',
  },
  ja: {
    backHome: '← ホーム',
    backDashboard: '← ダッシュボード',
    signinTitle: 'Philiaにログイン',
    signinSub: '前回の続きから再開しましょう。',
    signupTitle: 'Philiaに登録',
    signupSub: 'イマージョン学習の記録を始めましょう。',
    forgotTitle: 'パスワード再設定',
    forgotSub: '再設定用リンクをメールでお送りします。',
    resetTitle: '新しいパスワード',
    resetSub: 'Philiaアカウントの新しいパスワードを設定します。',
    callbackExpired: '認証コールバックが終了または期限切れです。再ログインしてください。',
    fullNameLabel: '表示名',
    fullNamePlaceholder: 'Maulana',
    emailLabel: 'メール',
    emailPlaceholder: 'name@gmail.com',
    passwordLabel: 'パスワード',
    newPasswordLabel: '新しいパスワード',
    confirmPasswordLabel: 'パスワード確認',
    passwordHint: '8文字以上（英字と数字を含めてください）。',
    forgotLink: '忘れた方？',
    showPw: '表示',
    hidePw: '非表示',
    submitSignin: 'ログイン',
    submitSignup: '新規登録',
    submitForgot: '再設定メールを送る',
    submitReset: 'パスワードを保存',
    submitting: '処理中...',
    noAccount: 'アカウントをお持ちでない方：',
    hasAccount: 'すでにアカウントをお持ちの方：',
    rememberedPw: 'パスワードを思い出しましたか？',
    goSignup: '新規登録',
    goSignin: 'ログイン',
    googleBtn: 'Googleで続ける →',
    googleBusy: 'Googleに接続中...',
    discordBtn: 'Discordで続ける →',
    discordBusy: 'Discordに接続中...',
    resendPrefix: '確認メールが届きませんか？',
    resendBtn: '再送信',
    callbackTitle: '認証を完了しています',
    callbackDesc: 'Supabaseセッションを確認しています。少々お待ちください...',
    msgSignedIn: 'ログインしました！',
    msgAccountCreated: 'アカウントを作成してログインしました！',
    msgVerifySent:
      '確認リンクをメールに送信しました。受信箱または迷惑メールをご確認ください。',
    msgResetSent: 'パスワード再設定リンクをメールに送信しました。',
    msgPasswordUpdated: 'パスワードを更新しました！',
    msgResent: '確認メールを再送信しました。受信箱と迷惑メールをご確認ください。',
    msgFillEmailFirst: '先にメールアドレスを入力してください。',
    msgResendFailed: '確認メールの再送信に失敗しました。',
    msgPasswordMismatch: '確認用パスワードが一致しません。',
    msgUnconfirmed:
      'メールがまだ確認されていません。受信箱を確認するか「再送信」を押してください。',
    msgRateLimit:
      '送信回数が上限に達しました。数分待ってから再度お試しください。',
    msgAlreadyRegistered:
      'このメールアドレスは登録済みです。「ログイン」または「忘れた方？」をご利用ください。',
    msgAuthFailed: '認証に失敗しました。',
    msgNotConfigured: '認証サービスが準備中です。しばらくしてからお試しください。',
    msgGoogleDisabled:
      'Googleログインは現在無効です。メールとパスワードをご利用ください。',
    msgGoogleFailed: 'Googleログインを開始できませんでした。',
    msgDiscordFailed: 'Discordログインを開始できませんでした。',
  },
};

let discordEnabledPromise: Promise<boolean> | null = null;

function checkDiscordProviderEnabled(): Promise<boolean> {
  if (!isSupabaseConfigured) return Promise.resolve(false);
  if (!discordEnabledPromise) {
    discordEnabledPromise = fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY },
    })
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json()) as {
          external?: Record<string, boolean>;
        };
        return data.external?.discord === true;
      })
      .catch(() => false);
  }
  return discordEnabledPromise;
}

function isGoogleProviderDisabledError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('provider is not enabled') ||
    lower.includes('unsupported provider') ||
    lower.includes('not enabled')
  );
}

export const AuthPage: React.FC = () => {
  const { lang, setLang } = useI18n();
  const c = COPY[lang];
  const baseUrl = import.meta.env.BASE_URL;

  const { user, loading, passwordRecoveryMode, clearPasswordRecovery } =
    useAuth();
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

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [discordBusy, setDiscordBusy] = useState(false);
  const [discordEnabled, setDiscordEnabled] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [statusTone, setStatusTone] = useState<MsgTone>('info');
  const [titleCycle, setTitleCycle] = useState(0);

  const [callbackTimedOut, setCallbackTimedOut] = useState(false);
  const [customBridgeBusy, setCustomBridgeBusy] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.location.hash.includes('philia_token_hash=')
  );

  const customAuthDomain = (
    import.meta.env.VITE_AUTH_CUSTOM_DOMAIN as string | undefined
  )
    ?.trim()
    .replace(/\/+$/, '');

  const showStatus = useCallback((msg: string, tone: MsgTone) => {
    setStatusMsg(msg);
    setStatusTone(tone);
  }, []);

  const handleCycleReplay = useCallback(() => {
    setTitleCycle((n) => n + 1);
  }, []);

  useEffect(() => {
    applyAppearanceToDocument(loadAppearanceSettings());
    return subscribeAppearanceChanges((next) => {
      applyAppearanceToDocument(next);
    });
  }, []);

  // Check if Discord OAuth is enabled on the live Supabase backend
  useEffect(() => {
    if (customAuthDomain) {
      setDiscordEnabled(true);
      return;
    }
    let active = true;
    void checkDiscordProviderEnabled().then((enabled) => {
      if (active) setDiscordEnabled(enabled);
    });
    return () => {
      active = false;
    };
  }, [customAuthDomain]);

  // Handshake from Cloudflare Auth Worker if configured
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
        toast.success(c.msgSignedIn);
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
  }, [isCallbackRoute, navigate, c.msgSignedIn]);

  useEffect(() => {
    if (!isCallbackRoute) return;
    const timer = window.setTimeout(() => {
      setCallbackTimedOut(true);
    }, 4500);
    return () => window.clearTimeout(timer);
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

    const text = `Login gagal: ${errorDescription || errorCode}`.slice(0, 220);
    toast.error(text);
    showStatus(text, 'error');

    if (searchParams.has('error') || searchParams.has('error_description')) {
      const next = new URLSearchParams(searchParams);
      next.delete('error');
      next.delete('error_description');
      next.delete('error_code');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, showStatus]);

  if (!loading && user && activeMode !== 'reset' && !customBridgeBusy) {
    return <Navigate to={fromPath} replace />;
  }

  if (isCallbackRoute && (!callbackTimedOut || customBridgeBusy)) {
    return (
      <div className="philia-login-callback">
        <div className="philia-login-callback-card">
          <div className="philia-login-callback-spinner" />
          <h1>{c.callbackTitle}</h1>
          <p>{c.callbackDesc}</p>
        </div>
      </div>
    );
  }

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStatusMsg('');
  };

  const ensureConfigured = () => {
    if (isSupabaseConfigured) return true;
    toast.error(c.msgNotConfigured);
    showStatus(c.msgNotConfigured, 'error');
    return false;
  };

  const handleResendVerification = async () => {
    if (!ensureConfigured()) return;
    const emailRes = await validateAndNormalizeEmail(email, true);
    if (!emailRes.valid) {
      const errText = emailRes.error || c.msgFillEmailFirst;
      toast.error(errText);
      showStatus(errText, 'error');
      return;
    }
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: emailRes.email,
        options: {
          emailRedirectTo: `${window.location.origin}${baseUrl}auth/callback`,
        },
      });
      if (error) throw error;
      toast.success(c.msgResent);
      showStatus(c.msgResent, 'success');
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : c.msgResendFailed;
      toast.error(errText);
      showStatus(errText, 'error');
    }
  };

  const handleGoogleLogin = async () => {
    if (!ensureConfigured()) return;
    setGoogleBusy(true);
    setStatusMsg('');
    try {
      try {
        localStorage.removeItem(DEMO_MODE_KEY);
      } catch {
        // ignore storage errors
      }

      if (customAuthDomain) {
        window.location.assign(
          `${customAuthDomain}/google/login?next=${encodeURIComponent('/dashboard')}`
        );
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}${baseUrl}auth/callback`,
          queryParams: {
            prompt: 'select_account',
            access_type: 'online',
          },
        },
      });
      if (error) throw error;
      if (!data?.url) {
        navigate(fromPath, { replace: true });
      }
    } catch (err: unknown) {
      setGoogleBusy(false);
      const raw = err instanceof Error ? err.message : '';
      const message = isGoogleProviderDisabledError(raw)
        ? c.msgGoogleDisabled
        : c.msgGoogleFailed;
      toast.error(message);
      showStatus(message, 'error');
    }
  };

  const handleDiscordLogin = async () => {
    if (!ensureConfigured()) return;
    setDiscordBusy(true);
    setStatusMsg('');
    try {
      if (customAuthDomain) {
        window.location.assign(
          `${customAuthDomain}/discord/login?next=${encodeURIComponent('/dashboard')}`
        );
        return;
      }

      const enabled = await checkDiscordProviderEnabled();
      if (!enabled) {
        setDiscordEnabled(false);
        setDiscordBusy(false);
        return;
      }

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'discord',
        options: {
          redirectTo: `${window.location.origin}${baseUrl}auth/callback`,
        },
      });
      if (error) throw error;
      if (!data?.url) {
        navigate(fromPath, { replace: true });
      }
    } catch {
      setDiscordBusy(false);
      toast.error(c.msgDiscordFailed);
      showStatus(c.msgDiscordFailed, 'error');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ensureConfigured()) return;
    setSubmitting(true);
    setStatusMsg('');

    try {
      if (activeMode === 'signin') {
        const emailRes = await validateAndNormalizeEmail(email, false);
        if (!emailRes.valid) {
          throw new Error(emailRes.error || c.msgAuthFailed);
        }
        const { error } = await supabase.auth.signInWithPassword({
          email: emailRes.email,
          password,
        });
        if (error) throw error;
        toast.success(c.msgSignedIn);
        showStatus(c.msgSignedIn, 'success');
        navigate(fromPath, { replace: true });
      } else if (activeMode === 'signup') {
        const pwError = validatePasswordStrength(password);
        if (pwError) throw new Error(pwError);
        const emailRes = await validateAndNormalizeEmail(email, true);
        if (!emailRes.valid) {
          throw new Error(emailRes.error || c.msgAuthFailed);
        }
        const { data, error } = await supabase.auth.signUp({
          email: emailRes.email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${baseUrl}auth/callback`,
            data: {
              full_name: fullName.trim() || emailRes.email.split('@')[0],
            },
          },
        });
        if (error) throw error;
        if (data.session) {
          toast.success(c.msgAccountCreated);
          showStatus(c.msgAccountCreated, 'success');
          navigate(fromPath, { replace: true });
        } else {
          toast.success(c.msgVerifySent);
          showStatus(c.msgVerifySent, 'success');
          setMode('signin');
        }
      } else if (activeMode === 'forgot') {
        const emailRes = await validateAndNormalizeEmail(email, false);
        if (!emailRes.valid) {
          throw new Error(emailRes.error || c.msgAuthFailed);
        }
        const { error } = await supabase.auth.resetPasswordForEmail(
          emailRes.email,
          {
            redirectTo: `${window.location.origin}${baseUrl}login?mode=reset`,
          }
        );
        if (error) throw error;
        toast.success(c.msgResetSent);
        showStatus(c.msgResetSent, 'success');
        setMode('signin');
      } else {
        if (password !== confirmPassword) {
          throw new Error(c.msgPasswordMismatch);
        }
        const resetPwError = validatePasswordStrength(password);
        if (resetPwError) throw new Error(resetPwError);
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        clearPasswordRecovery();
        toast.success(c.msgPasswordUpdated);
        showStatus(c.msgPasswordUpdated, 'success');
        navigate('/dashboard', { replace: true });
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : '';
      let message = raw || c.msgAuthFailed;
      if (/email not confirmed/i.test(raw)) {
        message = c.msgUnconfirmed;
      } else if (/rate limit|too many/i.test(raw)) {
        message = c.msgRateLimit;
      } else if (/already registered|already been registered/i.test(raw)) {
        message = c.msgAlreadyRegistered;
      }
      toast.error(message);
      showStatus(message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const titleText =
    activeMode === 'signin'
      ? c.signinTitle
      : activeMode === 'signup'
        ? c.signupTitle
        : activeMode === 'forgot'
          ? c.forgotTitle
          : c.resetTitle;

  const subText =
    isCallbackRoute && callbackTimedOut
      ? c.callbackExpired
      : activeMode === 'signin'
        ? c.signinSub
        : activeMode === 'signup'
          ? c.signupSub
          : activeMode === 'forgot'
            ? c.forgotSub
            : c.resetSub;

  const submitLabel = submitting
    ? c.submitting
    : activeMode === 'signin'
      ? c.submitSignin
      : activeMode === 'signup'
        ? c.submitSignup
        : activeMode === 'forgot'
          ? c.submitForgot
          : c.submitReset;

  const anyBusy = submitting || googleBusy || discordBusy;

  return (
    <div className="philia-login-page">
      <LoginStage3D lang={lang} onCycleReplay={handleCycleReplay} />

      <main className="pl-main">
        <nav className="pl-col pl-nav" aria-label="Navigasi login">
          <Link to={user ? '/dashboard' : '/'} className="pl-link">
            {user ? c.backDashboard : c.backHome}
          </Link>
          <div className="pl-lang" role="group" aria-label="Language">
            {LANGUAGES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={lang === item.id}
                onClick={() => setLang(item.id)}
              >
                {item.short}
              </button>
            ))}
          </div>
        </nav>

        <form className="pl-form" onSubmit={handleFormSubmit} noValidate>
          <h1
            key={`${activeMode}-${lang}-${titleCycle}`}
            className="pl-title"
            aria-label={titleText}
          >
            {Array.from(titleText).map((ch, i) => (
              <em
                key={`${i}-${ch}`}
                style={{ animationDelay: `${0.2 + i * 0.04}s` }}
              >
                {ch}
              </em>
            ))}
          </h1>
          <p className="pl-sub">{subText}</p>

          {activeMode === 'signup' && (
            <>
              <label className="pl-label" htmlFor="pl-name">
                {c.fullNameLabel}
              </label>
              <input
                id="pl-name"
                className="pl-input"
                type="text"
                name="fullName"
                autoComplete="name"
                placeholder={c.fullNamePlaceholder}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </>
          )}

          {activeMode !== 'reset' && (
            <>
              <label className="pl-label" htmlFor="pl-email">
                {c.emailLabel}
              </label>
              <input
                id="pl-email"
                className="pl-input"
                type="email"
                name="email"
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={c.emailPlaceholder}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </>
          )}

          {activeMode !== 'forgot' && (
            <>
              <label className="pl-label" htmlFor="pl-password">
                <span>
                  {activeMode === 'reset'
                    ? c.newPasswordLabel
                    : c.passwordLabel}
                </span>
                {activeMode === 'signin' && (
                  <button
                    type="button"
                    className="pl-t"
                    onClick={() => switchMode('forgot')}
                  >
                    {c.forgotLink}
                  </button>
                )}
              </label>
              <input
                id="pl-password"
                className="pl-input"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete={
                  activeMode === 'signin' ? 'current-password' : 'new-password'
                }
                minLength={activeMode === 'signin' ? undefined : 8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="pl-t pl-toggle-pw"
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? c.hidePw : c.showPw}
              </button>
              {(activeMode === 'signup' || activeMode === 'reset') && (
                <p className="pl-hint">{c.passwordHint}</p>
              )}
            </>
          )}

          {activeMode === 'reset' && (
            <>
              <label className="pl-label" htmlFor="pl-confirm-password">
                {c.confirmPasswordLabel}
              </label>
              <input
                id="pl-confirm-password"
                className="pl-input"
                type={showPassword ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </>
          )}

          <button type="submit" className="pl-go" disabled={anyBusy}>
            {submitLabel}
          </button>

          <p
            className={`pl-msg${statusMsg ? ` pl-msg--${statusTone}` : ''}`}
            role="status"
            aria-live="polite"
          >
            {statusMsg}
          </p>

          {activeMode === 'signin' && (
            <p className="pl-sub">
              {c.noAccount}{' '}
              <button
                type="button"
                className="pl-t"
                onClick={() => switchMode('signup')}
              >
                {c.goSignup}
              </button>
            </p>
          )}

          {activeMode === 'signup' && (
            <p className="pl-sub">
              {c.hasAccount}{' '}
              <button
                type="button"
                className="pl-t"
                onClick={() => switchMode('signin')}
              >
                {c.goSignin}
              </button>
            </p>
          )}

          {activeMode === 'forgot' && (
            <p className="pl-sub">
              {c.rememberedPw}{' '}
              <button
                type="button"
                className="pl-t"
                onClick={() => switchMode('signin')}
              >
                {c.goSignin}
              </button>
            </p>
          )}
        </form>

        {(activeMode === 'signin' || activeMode === 'signup') && (
          <div className="pl-col pl-alt">
            <button
              type="button"
              className="pl-oauth"
              disabled={anyBusy}
              onClick={() => void handleGoogleLogin()}
            >
              <img src={`${baseUrl}login-assets/google.svg`} alt="" />
              <span>{googleBusy ? c.googleBusy : c.googleBtn}</span>
            </button>

            {discordEnabled && (
              <button
                type="button"
                className="pl-oauth"
                disabled={anyBusy}
                onClick={() => void handleDiscordLogin()}
              >
                <img src={`${baseUrl}login-assets/discord.svg`} alt="" />
                <span>{discordBusy ? c.discordBusy : c.discordBtn}</span>
              </button>
            )}

            <p className="pl-sub">
              {c.resendPrefix}{' '}
              <button
                type="button"
                className="pl-t"
                disabled={anyBusy}
                onClick={() => void handleResendVerification()}
              >
                {c.resendBtn}
              </button>
            </p>
          </div>
        )}
      </main>
    </div>
  );
};
