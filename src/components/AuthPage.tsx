import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Leaf,
  Loader2,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  setRememberMePersistence,
} from '../lib/firebase.ts';
import type { AuthRouteMode } from '../lib/routing.ts';
import {
  GENERATED_IMAGES,
  LOCATION_OPTIONS,
  type SupportedLocation,
  type UserRole,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { LocationPicker } from './LocationPicker.tsx';
import { cleanRegionName, type LocationHierarchyValue } from '../shared/locationUtils.ts';

export interface EmailAuthProfilePayload {
  name?: string;
  username?: string;
  location?: SupportedLocation;
  provinceId?: string | null;
  regencyId?: string | null;
  districtId?: string | null;
  villageId?: string | null;
  role?: UserRole;
  isRegister?: boolean;
}

interface AuthPageProps {
  mode: AuthRouteMode;
  onModeChange: (next: AuthRouteMode) => void;
  onGoogleLogin: (
    selectedLocation: SupportedLocation,
    role: UserRole,
    rememberMe: boolean,
  ) => Promise<void>;
  onEmailAuthSuccess: (profile: EmailAuthProfilePayload) => Promise<void>;
  onVerifyCheck?: () => Promise<{ verified: boolean; message: string }>;
  onResendVerification?: () => Promise<void>;
  onLogoutFromVerify?: () => Promise<void>;
  verifyEmailAddress?: string | null;
  googleBusy: boolean;
  externalError?: string | null;
  onClearExternalError?: () => void;
  onNotify?: (msg: string, tone: 'success' | 'error') => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

function translateAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : '';

  if (code.includes('email-already-in-use')) {
    return 'Email ini sudah terdaftar. Silakan masuk atau gunakan fitur Lupa Password.';
  }
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return 'Email/username atau kata sandi belum cocok. Periksa kembali lalu coba lagi ya.';
  }
  if (code.includes('weak-password')) {
    return 'Kata sandi minimal 6 karakter agar akunmu lebih aman.';
  }
  if (code.includes('invalid-email')) {
    return 'Format alamat email belum valid.';
  }
  if (code.includes('user-disabled')) {
    return 'Akun ini sedang dinonaktifkan oleh administrator. Hubungi tim Second Life untuk bantuan.';
  }
  if (code.includes('too-many-requests')) {
    return 'Terlalu banyak percobaan dalam waktu singkat. Tunggu sebentar lalu coba lagi ya.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Metode masuk email belum aktif pada konfigurasi autentikasi. Gunakan tombol Lanjutkan dengan Google.';
  }
  if (code.includes('network-request-failed')) {
    return 'Koneksi internet sedang bermasalah. Periksa jaringan lalu coba lagi.';
  }
  if (
    msg &&
    !msg.toLowerCase().includes('firebase') &&
    !msg.toLowerCase().includes('http') &&
    !msg.toLowerCase().includes('error (auth/')
  ) {
    return msg;
  }
  return 'Belum berhasil memproses permintaan akunmu. Coba lagi sebentar ya.';
}

function getPasswordStrength(pass: string): {
  score: number;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!pass) return { score: 0, label: '', barColor: 'bg-[#DDF1EA]', textColor: 'text-[#4B635E]' };
  let score = 0;
  if (pass.length >= 6) score += 1;
  if (pass.length >= 8) score += 1;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
  if (/[0-9]/.test(pass)) score += 1;
  if (/[^A-Za-z0-9]/.test(pass)) score += 1;

  if (score <= 1) return { score: 1, label: 'Lemah', barColor: 'bg-[#D12C4A]', textColor: 'text-[#A11D38]' };
  if (score <= 2) return { score: 2, label: 'Cukup', barColor: 'bg-[#C99B3B]', textColor: 'text-[#7A5B14]' };
  if (score <= 3) return { score: 3, label: 'Baik', barColor: 'bg-[#287A70]', textColor: 'text-[#17675F]' };
  return { score: 4, label: 'Kuat', barColor: 'bg-[#17675F]', textColor: 'text-[#17675F]' };
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthPage({
  mode,
  onModeChange,
  onGoogleLogin,
  onEmailAuthSuccess,
  onVerifyCheck,
  onResendVerification,
  onLogoutFromVerify,
  verifyEmailAddress,
  googleBusy,
  externalError,
  onClearExternalError,
  onNotify,
}: AuthPageProps) {
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [termsModalOpen, setTermsModalOpen] = useState(false);

  // Login fields
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regLocation, setRegLocation] = useState<SupportedLocation | ''>('');
  const [regLoc, setRegLoc] = useState<Partial<LocationHierarchyValue>>({});
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // Forgot password field
  const [forgotEmail, setForgotEmail] = useState('');

  // Google location default
  const [googleLocation, setGoogleLocation] = useState<SupportedLocation>('samarinda');

  useEffect(() => {
    setFormError(null);
    setInfoMsg(null);
    setFieldErrors({});
  }, [mode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const activeError = formError || externalError || null;
  const passwordStrength = getPasswordStrength(regPassword);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const switchMode = (next: AuthRouteMode) => {
    setFormError(null);
    setInfoMsg(null);
    setFieldErrors({});
    onClearExternalError?.();
    onModeChange(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInfoMsg(null);
    onClearExternalError?.();

    const identifier = loginIdentifier.trim();
    const errs: Record<string, string> = {};

    if (!identifier) {
      errs.loginIdentifier = 'Masukkan email atau username akunmu.';
    } else if (identifier.includes('@') && !EMAIL_REGEX.test(identifier)) {
      errs.loginIdentifier = 'Format email belum valid. Periksa kembali ya.';
    } else if (!identifier.includes('@') && !USERNAME_REGEX.test(identifier.toLowerCase())) {
      errs.loginIdentifier = 'Username minimal 3 karakter (huruf kecil, angka, titik, strip, atau _).';
    }

    if (!loginPassword) {
      errs.loginPassword = 'Kata sandi wajib diisi.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setBusy(true);
    try {
      let emailToLogin = identifier.toLowerCase();

      if (!identifier.includes('@')) {
        const res = await fetch('/api/auth/login-username', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: identifier.toLowerCase(),
            password: loginPassword,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | { email?: string; error?: string }
          | null;

        if (!res.ok || !data?.email) {
          const msg =
            data?.error || 'Username atau kata sandi belum cocok. Periksa kembali ya.';
          setFormError(msg);
          onNotify?.(msg, 'error');
          return;
        }
        emailToLogin = data.email;
      }

      await loginWithEmail(emailToLogin, loginPassword, rememberMe);
      await onEmailAuthSuccess({ isRegister: false });
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInfoMsg(null);
    onClearExternalError?.();

    const cleanName = regName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanUsername = regUsername.trim().toLowerCase();
    const errs: Record<string, string> = {};

    if (cleanName.length < 2) {
      errs.regName = 'Nama lengkap minimal 2 karakter.';
    }
    if (!EMAIL_REGEX.test(cleanEmail)) {
      errs.regEmail = 'Masukkan alamat email yang valid.';
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      errs.regUsername = 'Username 3–30 karakter (huruf kecil, angka, titik, strip, atau _).';
    }
    if (regPassword.length < 6) {
      errs.regPassword = 'Kata sandi minimal 6 karakter.';
    }
    if (regConfirmPassword !== regPassword) {
      errs.regConfirmPassword = 'Konfirmasi kata sandi belum sama.';
    }
    if (!regLoc.provinceId || !regLoc.regencyId) {
      errs.regLocation = 'Pilih provinsi dan kabupaten/kota domisilimu di Pulau Kalimantan.';
    }
    if (!acceptTerms) {
      errs.acceptTerms = 'Centang persetujuan Syarat & Ketentuan untuk melanjutkan.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setBusy(true);
    try {
      const checkRes = await fetch('/api/auth/check-username', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername }),
      });
      const checkData = (await checkRes.json().catch(() => null)) as
        | { available?: boolean; error?: string }
        | null;

      if (!checkRes.ok || !checkData?.available) {
        const msg = checkData?.error || 'Username tersebut sudah dipakai. Coba pilih yang lain ya.';
        setFieldErrors({ regUsername: msg });
        setFormError(msg);
        return;
      }

      await setRememberMePersistence(true);
      await registerWithEmail({
        email: cleanEmail,
        password: regPassword,
        displayName: cleanName,
      });

      const derivedLocation =
        regLocation ||
        cleanRegionName(regLoc.regencyName || '') ||
        cleanRegionName(regLoc.provinceName || '') ||
        'samarinda';

      await onEmailAuthSuccess({
        name: cleanName,
        username: cleanUsername,
        location: derivedLocation,
        provinceId: regLoc.provinceId || null,
        regencyId: regLoc.regencyId || null,
        districtId: regLoc.districtId || null,
        villageId: regLoc.villageId || null,
        role: 'both',
        isRegister: true,
      });
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setInfoMsg(null);
    onClearExternalError?.();

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleanEmail)) {
      setFieldErrors({ forgotEmail: 'Masukkan alamat email terdaftar yang valid.' });
      return;
    }

    setBusy(true);
    try {
      await requestPasswordReset(cleanEmail);
      setInfoMsg(
        'Tautan atur ulang kata sandi telah dikirim jika email tersebut terdaftar. Cek kotak masuk atau folder spam ya.',
      );
      onNotify?.('Tautan reset kata sandi dikirim.', 'success');
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!onVerifyCheck) return;
    setFormError(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const result = await onVerifyCheck();
      if (result.verified) {
        setInfoMsg(result.message);
        onNotify?.(result.message, 'success');
      } else {
        setFormError(result.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResendClick = async () => {
    if (!onResendVerification || resendCooldown > 0) return;
    setFormError(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      await onResendVerification();
      setResendCooldown(45);
      setInfoMsg('Email verifikasi baru sudah dikirim. Periksa kotak masuk dan folder spam.');
      onNotify?.('Email verifikasi dikirim ulang.', 'success');
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const formHeading =
    mode === 'login'
      ? 'Masuk ke Akunmu'
      : mode === 'register'
        ? 'Buat Akun Baru'
        : mode === 'forgot'
          ? 'Atur Ulang Kata Sandi'
          : 'Verifikasi Email';

  const formSubheading =
    mode === 'login'
      ? 'Gunakan email, username, atau akun Google untuk melanjutkan.'
      : mode === 'register'
        ? 'Bergabung dengan ekosistem berkelanjutan Second Life.'
        : mode === 'forgot'
          ? 'Kami akan mengirimkan tautan pemulihan aman ke email terdaftar.'
          : 'Satu langkah lagi sebelum mengakses seluruh fitur Second Life.';

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#E8F6F3]">
      {/* Mobile / Global Subtle Ambient Gradient */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 12% 14%, rgba(165,220,208,0.42), transparent 44%), radial-gradient(circle at 88% 82%, rgba(217,174,187,0.22), transparent 42%), linear-gradient(145deg, #F6F3E9 0%, #E8F6F3 48%, #DDF1EA 100%)',
        }}
      />

      <div className="relative z-10 grid min-h-screen w-full lg:grid-cols-12">
        {/* LEFT SPLIT: Cinematic Luxury Futuristic Nature Showcase (Desktop) */}
        <aside className="relative hidden overflow-hidden lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7">
          <img
            src={GENERATED_IMAGES.aboutVision}
            alt="Arsitektur paviliun ramah lingkungan Second Life berpadu alam hijau Kalimantan"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
          {/* Deep luminous emerald-teal scrims for editorial readability */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(16,58,52,0.52) 0%, rgba(23,103,95,0.34) 40%, rgba(14,48,43,0.88) 100%)',
            }}
          />
          <div
            className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full blur-3xl"
            style={{ background: 'rgba(165,220,208,0.28)' }}
          />

          {/* Top Brand Lock */}
          <div className="relative z-10 flex items-center justify-between px-10 pt-9 xl:px-14">
            <div className="inline-flex items-center rounded-2xl border border-white/25 bg-white/90 px-4 py-2.5 shadow-[0_12px_32px_rgba(12,42,38,0.22)] backdrop-blur-md">
              <BrandLogo
                variant="horizontal"
                sizeClass="h-8 w-8"
                wordmarkHeightClass="h-[19px]"
                tone="eco"
              />
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-white/95 uppercase backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-[#DDF1EA]" />
              Live. Explore. Be Yourself.
            </span>
          </div>

          {/* Bottom Editorial Hero Copy */}
          <div className="relative z-10 max-w-2xl px-10 pb-12 xl:px-14 xl:pb-16">
            <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.22em] text-[#DDF1EA] uppercase">
              <Leaf className="h-3.5 w-3.5" />
              Intelligent Sustainable Living
            </p>
            <h1 className="mt-4 font-display text-4xl leading-[1.08] font-semibold tracking-tight text-white xl:text-[54px] [text-wrap:balance]">
              Welcome to a Better Way of Living.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed font-normal text-white/88 xl:text-[17px]">
              Temukan peluang, jelajahi inovasi, dan bangun masa depan yang lebih berkelanjutan bersama Second Life.
            </p>

            <div className="mt-9 grid grid-cols-3 gap-5 border-t border-white/20 pt-6">
              <div>
                <p className="text-sm font-semibold text-white">5 Provinsi</p>
                <p className="mt-1 text-xs text-white/75">Jaringan lintas Kalimantan</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-white">AI Matching</p>
                <p className="mt-1 text-xs text-white/75">Rekomendasi material cerdas</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Terproteksi</p>
                <p className="mt-1 text-xs text-white/75">Autentikasi sesi terenkripsi</p>
              </div>
            </div>
          </div>
        </aside>

        {/* RIGHT SPLIT: Premium Glass Auth Surface */}
        <main className="flex flex-col items-center justify-center px-4 py-8 sm:px-8 lg:col-span-6 lg:px-10 xl:col-span-5 xl:px-14">
          <div className="w-full max-w-[460px]">
            {/* Mobile Brand Header */}
            <div className="mb-6 flex flex-col items-center text-center lg:hidden">
              <div className="inline-flex items-center rounded-2xl border border-[#17675F]/12 bg-white/92 px-4 py-2.5 shadow-[0_10px_28px_rgba(23,103,95,0.12)] backdrop-blur-md">
                <BrandLogo
                  variant="horizontal"
                  sizeClass="h-8 w-8"
                  wordmarkHeightClass="h-[19px]"
                  tone="eco"
                />
              </div>
              <h1 className="mt-4 font-display text-3xl leading-tight font-semibold text-[#17675F]">
                Welcome to a Better Way of Living.
              </h1>
              <p className="mt-2 max-w-sm text-xs leading-relaxed font-medium text-[#4B635E]">
                Temukan peluang, jelajahi inovasi, dan bangun masa depan yang lebih berkelanjutan bersama Second Life.
              </p>
            </div>

            {/* Glass Auth Card */}
            <div className="overflow-hidden rounded-[28px] border border-white/80 bg-white/88 shadow-[0_28px_72px_rgba(23,103,95,0.16)] backdrop-blur-2xl">
              {/* Subtle top luminous accent bar */}
              <div className="h-1 w-full bg-gradient-to-r from-[#17675F] via-[#A5DCD0] to-[#287A70]" />

              <div className="p-6 sm:p-8">
                {/* Back button for Forgot mode */}
                {mode === 'forgot' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali ke halaman masuk
                  </button>
                )}

                <div className="mb-6">
                  <h2 className="font-heading text-2xl font-bold tracking-tight text-[#133A35]">
                    {formHeading}
                  </h2>
                  <p className="mt-1.5 text-sm font-medium text-[#4B635E]">
                    {formSubheading}
                  </p>
                </div>

                {/* Error & Success Alerts */}
                {activeError && (
                  <div
                    role="alert"
                    className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[#D12C4A]/22 bg-[#FDE8EC]/90 px-4 py-3 text-xs leading-relaxed font-semibold text-[#A11D38]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{activeError}</span>
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[#287A70]/22 bg-[#DDF1EA]/80 px-4 py-3 text-xs leading-relaxed font-semibold text-[#133A35]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17675F]" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {/* ================= LOGIN FORM ================= */}
                {mode === 'login' && (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor="sl-login-identifier"
                        className="mb-1.5 block text-xs font-semibold text-[#133A35]"
                      >
                        Email atau Username
                      </label>
                      <div
                        className={`flex items-center gap-2.5 rounded-2xl border bg-[#F4FAF8]/80 px-3.5 py-3 transition-all focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                          fieldErrors.loginIdentifier
                            ? 'border-[#D12C4A]/60'
                            : 'border-[#17675F]/14'
                        }`}
                      >
                        <Mail className="h-4 w-4 shrink-0 text-[#287A70]" />
                        <input
                          id="sl-login-identifier"
                          type="text"
                          autoComplete="username"
                          value={loginIdentifier}
                          onChange={(e) => {
                            setLoginIdentifier(e.target.value);
                            clearFieldError('loginIdentifier');
                          }}
                          placeholder="nama@email.com atau username"
                          className="w-full bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                        />
                      </div>
                      {fieldErrors.loginIdentifier && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#A11D38]">
                          {fieldErrors.loginIdentifier}
                        </p>
                      )}
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="sl-login-password"
                          className="text-xs font-semibold text-[#133A35]"
                        >
                          Kata Sandi
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (loginIdentifier.includes('@')) {
                              setForgotEmail(loginIdentifier.trim());
                            }
                            switchMode('forgot');
                          }}
                          className="text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F] hover:underline"
                        >
                          Lupa kata sandi?
                        </button>
                      </div>
                      <div
                        className={`flex items-center gap-2.5 rounded-2xl border bg-[#F4FAF8]/80 px-3.5 py-3 transition-all focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                          fieldErrors.loginPassword
                            ? 'border-[#D12C4A]/60'
                            : 'border-[#17675F]/14'
                        }`}
                      >
                        <KeyRound className="h-4 w-4 shrink-0 text-[#287A70]" />
                        <input
                          id="sl-login-password"
                          type={showLoginPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={loginPassword}
                          onChange={(e) => {
                            setLoginPassword(e.target.value);
                            clearFieldError('loginPassword');
                          }}
                          placeholder="Masukkan kata sandi"
                          className="w-full bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((prev) => !prev)}
                          aria-label={showLoginPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                          className="text-[#4B635E] transition-colors hover:text-[#17675F]"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {fieldErrors.loginPassword && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#A11D38]">
                          {fieldErrors.loginPassword}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#4B635E] select-none">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="h-4 w-4 rounded border-[#17675F]/30 text-[#17675F] accent-[#17675F]"
                        />
                        Ingat saya di perangkat ini
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || googleBusy}
                      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(23,103,95,0.28)] transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Memverifikasi akun...
                        </>
                      ) : (
                        <>
                          Masuk ke Second Life
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>

                    <div className="relative flex items-center py-2">
                      <div className="flex-1 border-t border-[#17675F]/12" />
                      <span className="px-3 text-[11px] font-semibold tracking-wider text-[#4B635E]/80 uppercase">
                        atau
                      </span>
                      <div className="flex-1 border-t border-[#17675F]/12" />
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#4B635E]">
                        <span>Wilayah awal akun Google</span>
                        <select
                          value={googleLocation}
                          onChange={(e) => setGoogleLocation(e.target.value as SupportedLocation)}
                          aria-label="Pilih wilayah awal untuk masuk dengan Google"
                          className="rounded-lg border border-[#17675F]/15 bg-[#F4FAF8] px-2 py-1 text-[11px] font-semibold text-[#17675F] outline-none"
                        >
                          {LOCATION_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={busy || googleBusy}
                        onClick={() => onGoogleLogin(googleLocation, 'both', rememberMe)}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-[#17675F]/18 bg-white px-5 py-2.5 text-sm font-semibold text-[#133A35] shadow-sm transition-colors hover:bg-[#F4FAF8] disabled:opacity-65"
                      >
                        {googleBusy ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-[#17675F]" />
                            Membuka Google...
                          </>
                        ) : (
                          <>
                            <GoogleMark />
                            Lanjutkan dengan Google
                          </>
                        )}
                      </button>
                    </div>

                    <div className="border-t border-[#17675F]/10 pt-5 text-center">
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="text-sm font-semibold text-[#17675F] transition-colors hover:text-[#287A70] hover:underline"
                      >
                        Belum punya akun? Daftar Sekarang
                      </button>
                    </div>
                  </form>
                )}

                {/* ================= REGISTER FORM ================= */}
                {mode === 'register' && (
                  <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="sl-reg-name"
                        className="mb-1 block text-xs font-semibold text-[#133A35]"
                      >
                        Nama Lengkap
                      </label>
                      <div
                        className={`flex items-center gap-2.5 rounded-2xl border bg-[#F4FAF8]/80 px-3.5 py-2.5 focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                          fieldErrors.regName ? 'border-[#D12C4A]/60' : 'border-[#17675F]/14'
                        }`}
                      >
                        <User className="h-4 w-4 shrink-0 text-[#287A70]" />
                        <input
                          id="sl-reg-name"
                          type="text"
                          autoComplete="name"
                          value={regName}
                          onChange={(e) => {
                            setRegName(e.target.value);
                            clearFieldError('regName');
                          }}
                          placeholder="Contoh: Nadya Pratama"
                          className="w-full bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                        />
                      </div>
                      {fieldErrors.regName && (
                        <p className="mt-1 text-[11px] font-semibold text-[#A11D38]">
                          {fieldErrors.regName}
                        </p>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="sl-reg-email"
                          className="mb-1 block text-xs font-semibold text-[#133A35]"
                        >
                          Email
                        </label>
                        <div
                          className={`flex items-center gap-2 rounded-2xl border bg-[#F4FAF8]/80 px-3 py-2.5 focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                            fieldErrors.regEmail ? 'border-[#D12C4A]/60' : 'border-[#17675F]/14'
                          }`}
                        >
                          <Mail className="h-4 w-4 shrink-0 text-[#287A70]" />
                          <input
                            id="sl-reg-email"
                            type="email"
                            autoComplete="email"
                            value={regEmail}
                            onChange={(e) => {
                              setRegEmail(e.target.value);
                              clearFieldError('regEmail');
                            }}
                            placeholder="nama@email.com"
                            className="w-full min-w-0 bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                          />
                        </div>
                        {fieldErrors.regEmail && (
                          <p className="mt-1 text-[11px] font-semibold text-[#A11D38]">
                            {fieldErrors.regEmail}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sl-reg-username"
                          className="mb-1 block text-xs font-semibold text-[#133A35]"
                        >
                          Username
                        </label>
                        <div
                          className={`flex items-center gap-1.5 rounded-2xl border bg-[#F4FAF8]/80 px-3 py-2.5 focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                            fieldErrors.regUsername
                              ? 'border-[#D12C4A]/60'
                              : 'border-[#17675F]/14'
                          }`}
                        >
                          <span className="text-sm font-semibold text-[#287A70]">@</span>
                          <input
                            id="sl-reg-username"
                            type="text"
                            autoComplete="username"
                            value={regUsername}
                            onChange={(e) => {
                              setRegUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
                              clearFieldError('regUsername');
                            }}
                            placeholder="nadya.sl"
                            className="w-full min-w-0 bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                          />
                        </div>
                        {fieldErrors.regUsername && (
                          <p className="mt-1 text-[11px] font-semibold text-[#A11D38]">
                            {fieldErrors.regUsername}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="sl-reg-password"
                          className="mb-1 block text-xs font-semibold text-[#133A35]"
                        >
                          Password
                        </label>
                        <div
                          className={`flex items-center gap-1.5 rounded-2xl border bg-[#F4FAF8]/80 px-3 py-2.5 focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                            fieldErrors.regPassword
                              ? 'border-[#D12C4A]/60'
                              : 'border-[#17675F]/14'
                          }`}
                        >
                          <input
                            id="sl-reg-password"
                            type={showRegPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={regPassword}
                            onChange={(e) => {
                              setRegPassword(e.target.value);
                              clearFieldError('regPassword');
                            }}
                            placeholder="Min. 6 karakter"
                            className="w-full min-w-0 bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((v) => !v)}
                            aria-label={showRegPassword ? 'Sembunyikan password' : 'Lihat password'}
                            className="text-[#4B635E] hover:text-[#17675F]"
                          >
                            {showRegPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        {fieldErrors.regPassword && (
                          <p className="mt-1 text-[11px] font-semibold text-[#A11D38]">
                            {fieldErrors.regPassword}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sl-reg-confirm"
                          className="mb-1 block text-xs font-semibold text-[#133A35]"
                        >
                          Konfirmasi Password
                        </label>
                        <div
                          className={`flex items-center gap-1.5 rounded-2xl border bg-[#F4FAF8]/80 px-3 py-2.5 focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                            fieldErrors.regConfirmPassword
                              ? 'border-[#D12C4A]/60'
                              : 'border-[#17675F]/14'
                          }`}
                        >
                          <input
                            id="sl-reg-confirm"
                            type={showRegConfirm ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={regConfirmPassword}
                            onChange={(e) => {
                              setRegConfirmPassword(e.target.value);
                              clearFieldError('regConfirmPassword');
                            }}
                            placeholder="Ulangi password"
                            className="w-full min-w-0 bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegConfirm((v) => !v)}
                            aria-label={
                              showRegConfirm
                                ? 'Sembunyikan konfirmasi password'
                                : 'Lihat konfirmasi password'
                            }
                            className="text-[#4B635E] hover:text-[#17675F]"
                          >
                            {showRegConfirm ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        {fieldErrors.regConfirmPassword && (
                          <p className="mt-1 text-[11px] font-semibold text-[#A11D38]">
                            {fieldErrors.regConfirmPassword}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Password Strength Indicator */}
                    {regPassword && (
                      <div className="space-y-1">
                        <div className="grid grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((lvl) => (
                            <span
                              key={lvl}
                              className={`h-1.5 rounded-full transition-colors ${
                                passwordStrength.score >= lvl
                                  ? passwordStrength.barColor
                                  : 'bg-[#DDF1EA]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className={`text-[11px] font-semibold ${passwordStrength.textColor}`}>
                          Kekuatan kata sandi: {passwordStrength.label}
                        </p>
                      </div>
                    )}

                    {/* Kalimantan Location Picker */}
                    <div className="rounded-2xl border border-[#17675F]/12 bg-[#F4FAF8]/70 p-3">
                      <LocationPicker
                        value={regLoc}
                        onChange={(next) => {
                          setRegLoc(next);
                          if (next.regencyName) {
                            const normalized = cleanRegionName(next.regencyName).toLowerCase();
                            if (normalized.includes('samarinda')) setRegLocation('samarinda');
                            else if (normalized.includes('balikpapan')) setRegLocation('balikpapan');
                            else setRegLocation(next.regencyId || next.provinceId || 'samarinda');
                          } else if (next.provinceId) {
                            setRegLocation(next.provinceId);
                          }
                          clearFieldError('regLocation');
                        }}
                        required
                        compact
                        showVillage={false}
                        label="Lokasi Domisili (Kalimantan)"
                      />
                      {fieldErrors.regLocation && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#A11D38]">
                          {fieldErrors.regLocation}
                        </p>
                      )}
                    </div>

                    {/* Terms & Conditions */}
                    <div>
                      <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed font-medium text-[#4B635E]">
                        <input
                          type="checkbox"
                          checked={acceptTerms}
                          onChange={(e) => {
                            setAcceptTerms(e.target.checked);
                            clearFieldError('acceptTerms');
                          }}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#17675F]/30 accent-[#17675F]"
                        />
                        <span>
                          Saya menyetujui{' '}
                          <button
                            type="button"
                            onClick={() => setTermsModalOpen(true)}
                            className="font-semibold text-[#17675F] underline hover:text-[#287A70]"
                          >
                            Syarat &amp; Ketentuan
                          </button>{' '}
                          serta kebijakan privasi Second Life.
                        </span>
                      </label>
                      {fieldErrors.acceptTerms && (
                        <p className="mt-1 text-[11px] font-semibold text-[#A11D38]">
                          {fieldErrors.acceptTerms}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy || googleBusy}
                      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(23,103,95,0.28)] transition-all hover:brightness-105 active:scale-[0.99] disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Membuat akun...
                        </>
                      ) : (
                        <>
                          Buat Akun Second Life
                          <Check className="h-4 w-4" />
                        </>
                      )}
                    </button>

                    <div className="border-t border-[#17675F]/10 pt-4 text-center">
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="text-sm font-semibold text-[#17675F] hover:text-[#287A70] hover:underline"
                      >
                        Sudah punya akun? Masuk di sini
                      </button>
                    </div>
                  </form>
                )}

                {/* ================= FORGOT PASSWORD FORM ================= */}
                {mode === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor="sl-forgot-email"
                        className="mb-1.5 block text-xs font-semibold text-[#133A35]"
                      >
                        Email Terdaftar
                      </label>
                      <div
                        className={`flex items-center gap-2.5 rounded-2xl border bg-[#F4FAF8]/80 px-3.5 py-3 focus-within:border-[#17675F] focus-within:bg-white focus-within:ring-4 focus-within:ring-[#A5DCD0]/35 ${
                          fieldErrors.forgotEmail
                            ? 'border-[#D12C4A]/60'
                            : 'border-[#17675F]/14'
                        }`}
                      >
                        <Mail className="h-4 w-4 shrink-0 text-[#287A70]" />
                        <input
                          id="sl-forgot-email"
                          type="email"
                          autoComplete="email"
                          value={forgotEmail}
                          onChange={(e) => {
                            setForgotEmail(e.target.value);
                            clearFieldError('forgotEmail');
                          }}
                          placeholder="nama@email.com"
                          className="w-full bg-transparent text-sm font-medium text-[#133A35] placeholder:text-[#4B635E]/55 outline-none"
                        />
                      </div>
                      {fieldErrors.forgotEmail && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#A11D38]">
                          {fieldErrors.forgotEmail}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(23,103,95,0.28)] transition-all hover:brightness-105 disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Mengirim tautan...
                        </>
                      ) : (
                        <>
                          <Mail className="h-4 w-4" />
                          Kirim Tautan Reset Sandi
                        </>
                      )}
                    </button>
                  </form>
                )}

                {/* ================= VERIFY EMAIL VIEW ================= */}
                {mode === 'verify' && (
                  <div className="space-y-4">
                    <div className="flex flex-col items-center rounded-2xl border border-[#17675F]/12 bg-gradient-to-br from-[#E8F6F3] to-[#F6F3E9] px-5 py-6 text-center">
                      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#17675F] to-[#287A70] text-white shadow-md">
                        <MailCheck className="h-7 w-7" />
                      </div>
                      <p className="text-sm font-semibold text-[#133A35]">
                        Cek kotak masuk emailmu
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#4B635E]">
                        Kami telah mengirimkan tautan verifikasi ke{' '}
                        <strong className="font-semibold text-[#17675F]">
                          {verifyEmailAddress || 'email terdaftar'}
                        </strong>
                        . Klik tautan tersebut agar akunmu aktif sepenuhnya.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleCheckVerification}
                      className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-5 py-3 text-sm font-semibold text-white shadow-[0_12px_28px_rgba(23,103,95,0.28)] transition-all hover:brightness-105 disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Memeriksa status...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          Saya Sudah Verifikasi
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={busy || resendCooldown > 0}
                      onClick={handleResendClick}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[#17675F]/18 bg-white px-5 py-2.5 text-sm font-semibold text-[#17675F] transition-colors hover:bg-[#F4FAF8] disabled:opacity-60"
                    >
                      <RefreshCw className="h-4 w-4" />
                      {resendCooldown > 0
                        ? `Kirim ulang dalam ${resendCooldown} detik`
                        : 'Kirim Ulang Email Verifikasi'}
                    </button>

                    <div className="border-t border-[#17675F]/10 pt-4 text-center">
                      <button
                        type="button"
                        onClick={() => void onLogoutFromVerify?.()}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A11D38] hover:underline"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Keluar / Ganti Akun
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-[#315D4D]/85">
              <ShieldCheck className="h-3.5 w-3.5 text-[#17675F]" />
              Autentikasi terenkripsi &amp; seluruh akses terlindungi oleh server Second Life.
            </p>
          </div>
        </main>
      </div>

      {/* Terms & Conditions Modal */}
      {termsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#133A35]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Syarat dan Ketentuan Second Life"
          onClick={() => setTermsModalOpen(false)}
        >
          <div
            className="animate-fade-up flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-[26px] border border-white/70 bg-white shadow-[0_28px_72px_rgba(19,58,53,0.3)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#17675F]/12 bg-gradient-to-r from-[#E8F6F3] to-[#F6F3E9] px-5 py-4">
              <h2 className="font-heading text-xl font-bold text-[#17675F]">
                Syarat &amp; Ketentuan
              </h2>
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                aria-label="Tutup syarat dan ketentuan"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#17675F] shadow-sm hover:bg-[#DDF1EA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs leading-relaxed font-medium text-[#3D4A47]">
              <p className="font-semibold text-[#133A35]">
                Selamat datang di ekosistem berkelanjutan Second Life Kalimantan.
              </p>
              <p>
                1. <strong>Keaslian Data:</strong> Pengguna wajib mencantumkan kondisi material, produk, atau layanan secara jujur dan tidak menawarkan barang terlarang atau berbahaya.
              </p>
              <p>
                2. <strong>Keamanan &amp; Autentikasi:</strong> Kata sandi dikelola oleh sistem autentikasi terenkripsi dan tidak pernah disimpan sebagai teks biasa.
              </p>
              <p>
                3. <strong>Akses &amp; Privasi:</strong> Seluruh data akun, pesan, serta transaksi hanya dapat diakses oleh pengguna terautentikasi sesuai hak akses masing-masing.
              </p>
              <p>
                4. <strong>Bantuan AI:</strong> Rekomendasi AI Agent dan Compatibility Score bersifat transparan serta dapat ditinjau ulang sebelum pengguna mengambil keputusan akhir.
              </p>
            </div>
            <div className="border-t border-[#17675F]/10 bg-[#F4FAF8] px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  setAcceptTerms(true);
                  clearFieldError('acceptTerms');
                  setTermsModalOpen(false);
                }}
                className="w-full rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] py-2.5 text-sm font-semibold text-white shadow-sm hover:brightness-105"
              >
                Saya Mengerti &amp; Setuju
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
