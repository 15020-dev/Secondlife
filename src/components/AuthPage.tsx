import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  ShieldCheck,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import {
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  setRememberMePersistence,
} from '../lib/firebase.ts';
import {
  GENERATED_IMAGES,
  LOCATION_OPTIONS,
  type SupportedLocation,
  type UserRole,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { LocationPicker } from './LocationPicker.tsx';
import { StarDoodle } from './SketchDoodles.tsx';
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
  onGoogleLogin: (
    selectedLocation: SupportedLocation,
    role: UserRole,
    rememberMe: boolean,
  ) => Promise<void>;
  onEmailAuthSuccess: (profile: EmailAuthProfilePayload) => Promise<void>;
  googleBusy: boolean;
  externalError?: string | null;
  onClearExternalError?: () => void;
  onNotify?: (msg: string, tone: 'success' | 'error') => void;
}

type AuthViewMode = 'login' | 'register' | 'forgot';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;

function translateAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : '';

  if (code.includes('email-already-in-use')) {
    return 'Email ini sudah terdaftar. Silakan login atau gunakan fitur Forgot password.';
  }
  if (
    code.includes('invalid-credential') ||
    code.includes('wrong-password') ||
    code.includes('user-not-found')
  ) {
    return 'Email/username atau kata sandi belum cocok. Coba periksa kembali ya.';
  }
  if (code.includes('weak-password')) {
    return 'Kata sandi minimal 6 karakter agar akunmu lebih aman.';
  }
  if (code.includes('invalid-email')) {
    return 'Format alamat email sepertinya belum valid.';
  }
  if (code.includes('user-disabled')) {
    return 'Akun ini sedang dinonaktifkan oleh admin. Hubungi pengelola SECOND LIFE untuk bantuan.';
  }
  if (code.includes('too-many-requests')) {
    return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi ya.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Metode masuk email belum aktif pada konfigurasi autentikasi. Gunakan tombol Continue with Google.';
  }
  if (code.includes('network-request-failed')) {
    return 'Koneksi internet sedang bermasalah. Coba ulangi sebentar ya.';
  }
  if (
    msg &&
    !msg.toLowerCase().includes('firebase') &&
    !msg.toLowerCase().includes('http') &&
    !msg.toLowerCase().includes('error (auth/')
  ) {
    return msg;
  }
  return 'Belum berhasil memproses akunmu. Coba lagi sebentar ya.';
}

function getPasswordStrength(pass: string): {
  score: number;
  label: string;
  barColor: string;
} {
  if (!pass) return { score: 0, label: '', barColor: 'bg-[#D5ECE7]' };
  let score = 0;
  if (pass.length >= 6) score += 1;
  if (pass.length >= 8) score += 1;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
  if (/[0-9]/.test(pass)) score += 1;
  if (/[^A-Za-z0-9]/.test(pass)) score += 1;

  if (score <= 1) return { score: 1, label: 'Lemah', barColor: 'bg-[#F20B63]' };
  if (score <= 2) return { score: 2, label: 'Cukup', barColor: 'bg-[#F2EBD2]' };
  if (score <= 3) return { score: 3, label: 'Baik', barColor: 'bg-[#8DBAB3]' };
  return { score: 4, label: 'Kuat', barColor: 'bg-[#00DCC4]' };
}

function MaterialRescueShowcase() {
  return (
    <div className="relative flex flex-col justify-between gap-6">
      {/* Brand header */}
      <div className="flex flex-col items-start gap-3">
        <BrandLogo
          variant="stacked"
          sizeClass="h-24 w-auto"
          subtitle="Material Rescue Agent"
          tone="eco"
        />
        <h2 className="max-w-md text-3xl font-extrabold leading-tight tracking-tight text-[#111111] xl:text-4xl [text-wrap:balance]">
          Give unused materials a{' '}
          <span className="font-hand text-[1.15em] font-normal text-[#F20B63]">
            second life.
          </span>
        </h2>
        <p className="max-w-md text-sm font-medium leading-relaxed text-[#4D4D46]">
          Platform komunitas di seluruh 5 provinsi Pulau Kalimantan yang mempertemukan barang, makanan layak, dan jasa perbaikan dengan bantuan AI Rescue Agent.
        </p>
      </div>

      {/* Cohesive Editorial Circular Economy Illustration */}
      <div className="sketch-card relative overflow-hidden rounded-3xl bg-[#F2EBD2]">
        <div className="aspect-[4/3] w-full overflow-hidden">
          <img
            src={GENERATED_IMAGES.heroCircular}
            alt="Ilustrasi botol plastik menjadi pot tanaman, kardus menjadi kotak penyimpanan, kain perca menjadi tas, dan kertas bekas menjadi notebook"
            referrerPolicy="no-referrer"
            className="sl-float h-full w-full object-cover"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#111111] bg-white px-5 py-3 text-xs font-semibold text-[#111111]">
          <span>Reuse · Repair · Upcycle · Recycle</span>
          <span className="inline-flex items-center gap-1 text-[#008C7B]">
            <MapPin className="h-3.5 w-3.5" />
            Seluruh Pulau Kalimantan
          </span>
        </div>
      </div>

      {/* Clean 3-column unboxed notes */}
      <div className="grid grid-cols-3 gap-4 border-t border-[#111111]/15 pt-4 text-left">
        {[
          { label: '5 Provinsi', desc: 'Kalbar s/d Kaltara' },
          { label: 'Aman & Privat', desc: 'Akun terverifikasi' },
          { label: 'Bantuan AI', desc: 'Keputusan tetap di kamu' },
        ].map((item) => (
          <div key={item.label}>
            <p className="text-xs font-extrabold text-[#111111]">{item.label}</p>
            <p className="mt-0.5 text-[11px] font-medium text-[#4D4D46]">{item.desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function AuthPage({
  onGoogleLogin,
  onEmailAuthSuccess,
  googleBusy,
  externalError,
  onClearExternalError,
  onNotify,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthViewMode>('login');
  const [busy, setBusy] = useState(false);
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

  // Optional Google city choice
  const [googleLocation, setGoogleLocation] = useState<SupportedLocation>('samarinda');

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

  const switchMode = (next: AuthViewMode) => {
    setMode(next);
    setFormError(null);
    setInfoMsg(null);
    setFieldErrors({});
    onClearExternalError?.();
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
        // Verifikasi username & password melalui backend terlebih dahulu agar email tidak terekspos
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
          const msg = data?.error || 'Username atau kata sandi belum cocok. Coba periksa kembali ya.';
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
      errs.acceptTerms = 'Centang persetujuan Terms & Conditions untuk melanjutkan.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setBusy(true);
    try {
      // Cek ketersediaan username dulu agar tidak membuat akun Firebase menggantung jika bentrok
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
      const successText =
        'Tautan reset kata sandi telah dikirim jika email tersebut terdaftar. Cek kotak masuk atau folder spam ya.';
      setInfoMsg(successText);
      onNotify?.('Tautan reset kata sandi dikirim.', 'success');
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = () => {
    setFormError(null);
    onClearExternalError?.();
    onGoogleLogin(
      mode === 'register' && regLocation ? regLocation : googleLocation,
      'both',
      mode === 'login' ? rememberMe : true,
    );
  };

  return (
    <div className="sl-dot-canvas relative min-h-screen w-full overflow-x-hidden px-4 py-6 sm:px-6 sm:py-8 lg:flex lg:items-center lg:justify-center lg:px-10">
      {/* Subtle floating decorative stars */}
      <StarDoodle className="sl-float pointer-events-none fixed top-6 right-8 hidden h-6 w-6 opacity-20 lg:block" />
      <StarDoodle className="sl-float-delayed pointer-events-none fixed bottom-8 left-10 hidden h-5 w-5 opacity-20 lg:block" />

      <div className="mx-auto grid w-full max-w-6xl items-center gap-6 lg:grid-cols-12 lg:gap-10">
        {/* Left desktop showcase */}
        <div className="hidden lg:col-span-6 lg:block">
          <MaterialRescueShowcase />
        </div>

        {/* Right form column (full-width on mobile/tablet) */}
        <div className="mx-auto w-full max-w-md lg:col-span-6 lg:max-w-[490px]">
          {/* Mobile / Tablet brand header */}
          <div className="mb-5 flex flex-col items-center gap-3 text-center lg:hidden">
            <BrandLogo
              variant="stacked"
              sizeClass="h-20 w-auto"
              subtitle="Material Rescue Agent"
              tone="eco"
            />
            <div className="sketch-card-sm w-full max-w-xs overflow-hidden rounded-2xl bg-[#F2EBD2]">
              <img
                src={GENERATED_IMAGES.heroCircular}
                alt="Ilustrasi transformasi material SECOND LIFE"
                referrerPolicy="no-referrer"
                className="aspect-[16/9] w-full object-cover"
              />
            </div>
          </div>

          {/* Main Auth Card */}
          <div className="sketch-card overflow-hidden rounded-3xl bg-white">
            {/* Clean top strip */}
            <div className="flex items-center justify-between border-b-2 border-[#111111] bg-[#F5F5F2] px-5 py-3">
              <span className="text-xs font-bold text-[#111111]">
                {mode === 'login' ? 'Masuk Akun' : mode === 'register' ? 'Daftar Baru' : 'Reset Kata Sandi'}
              </span>
              <span className="text-[11px] font-semibold text-[#4D4D46]">
                5 Provinsi Kalimantan
              </span>
            </div>

            <div className="p-5 sm:p-7">
              {/* Transition key per mode */}
              <div key={mode} className="sl-morph-enter">
                {/* Heading */}
                <div className="mb-5">
                  {mode === 'forgot' && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="mb-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#008C7B] hover:underline"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      Kembali ke Login
                    </button>
                  )}
                  <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-[#111111] sm:text-3xl">
                    {mode === 'login'
                      ? 'Welcome Back!'
                      : mode === 'register'
                        ? 'Create Your Account'
                        : 'Forgot Password?'}
                  </h1>
                  <p className="mt-1.5 text-sm font-medium text-[#4D4D46]">
                    {mode === 'login'
                      ? "Let's give unused things a second chance."
                      : mode === 'register'
                        ? 'Bergabung dengan komunitas penyelamatan material di seluruh Pulau Kalimantan.'
                        : 'Masukkan email yang terdaftar untuk menerima tautan atur ulang kata sandi.'}
                  </p>
                </div>

                {/* Error Alert */}
                {activeError && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start gap-2.5 rounded-xl border-2 border-[#111111] bg-[#FBE4E4] px-3.5 py-2.5 text-xs font-bold leading-relaxed text-[#8F2424]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{activeError}</span>
                  </div>
                )}

                {/* Success Info Alert */}
                {infoMsg && (
                  <div
                    role="status"
                    className="mb-4 flex items-start gap-2.5 rounded-xl border-2 border-[#111111] bg-[#D5ECE7] px-3.5 py-2.5 text-xs font-bold leading-relaxed text-[#111111]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4A9684]" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {/* LOGIN FORM */}
                {mode === 'login' && (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor="login-identifier"
                        className="mb-1.5 block text-xs font-extrabold text-[#111111]"
                      >
                        Email or username
                      </label>
                      <div className="sl-input-focus flex min-h-[46px] items-center gap-2.5 rounded-xl bg-[#D5ECE7]/30 px-3.5">
                        <User className="h-4 w-4 shrink-0 text-[#3D4A47]" />
                        <input
                          id="login-identifier"
                          type="text"
                          value={loginIdentifier}
                          onChange={(e) => {
                            setLoginIdentifier(e.target.value);
                            clearFieldError('loginIdentifier');
                          }}
                          placeholder="nama@email.com atau username"
                          autoComplete="username"
                          disabled={busy || googleBusy}
                          className="w-full bg-transparent py-2.5 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                        />
                      </div>
                      {fieldErrors.loginIdentifier && (
                        <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                          {fieldErrors.loginIdentifier}
                        </p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="login-password"
                        className="mb-1.5 block text-xs font-extrabold text-[#111111]"
                      >
                        Password
                      </label>
                      <div className="sl-input-focus flex min-h-[46px] items-center gap-2.5 rounded-xl bg-[#D5ECE7]/30 px-3.5">
                        <KeyRound className="h-4 w-4 shrink-0 text-[#3D4A47]" />
                        <input
                          id="login-password"
                          type={showLoginPassword ? 'text' : 'password'}
                          value={loginPassword}
                          onChange={(e) => {
                            setLoginPassword(e.target.value);
                            clearFieldError('loginPassword');
                          }}
                          placeholder="Masukkan kata sandi"
                          autoComplete="current-password"
                          disabled={busy || googleBusy}
                          className="w-full bg-transparent py-2.5 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword((v) => !v)}
                          aria-label={
                            showLoginPassword ? 'Sembunyikan password' : 'Tampilkan password'
                          }
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#3D4A47] hover:bg-[#D5ECE7]/60"
                        >
                          {showLoginPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                      {fieldErrors.loginPassword && (
                        <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                          {fieldErrors.loginPassword}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 select-none">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="h-4 w-4 rounded border-2 border-[#111111] accent-[#4A9684]"
                        />
                        <span className="text-xs font-extrabold text-[#111111]">
                          Remember me
                        </span>
                      </label>

                      <button
                        type="button"
                        onClick={() => {
                          setForgotEmail(
                            loginIdentifier.includes('@') ? loginIdentifier.trim() : '',
                          );
                          switchMode('forgot');
                        }}
                        className="text-xs font-extrabold text-[#4A9684] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={busy || googleBusy}
                      className="sketch-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00DCC4] px-4 py-3 text-sm font-extrabold tracking-wide text-[#111111] disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          SIGNING IN...
                        </>
                      ) : (
                        <>
                          <LogIn className="h-4 w-4" />
                          LOGIN
                        </>
                      )}
                    </button>

                    {/* Divider */}
                    <div className="relative flex items-center py-1">
                      <div className="flex-1 border-t-2 border-dashed border-[#111111]/25" />
                      <span className="px-3 text-[11px] font-extrabold text-[#3D4A47]">
                        atau
                      </span>
                      <div className="flex-1 border-t-2 border-dashed border-[#111111]/25" />
                    </div>

                    {/* Google Sign-In */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#3D4A47]">
                        <span>Kota awal untuk login Google:</span>
                        <select
                          value={googleLocation}
                          onChange={(e) =>
                            setGoogleLocation(e.target.value as SupportedLocation)
                          }
                          aria-label="Pilih kota untuk login Google"
                          className="rounded-lg border-2 border-[#111111] bg-[#E8D1A9]/55 px-2 py-0.5 text-[11px] font-extrabold text-[#111111] outline-none"
                        >
                          {LOCATION_OPTIONS.map((loc) => (
                            <option key={loc.value} value={loc.value}>
                              {loc.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleGoogleClick}
                        disabled={busy || googleBusy}
                        className="sketch-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-extrabold text-[#111111] hover:bg-[#D5ECE7]/35 disabled:opacity-65"
                      >
                        {googleBusy ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin text-[#4A9684]" />
                            Menghubungkan Google...
                          </>
                        ) : (
                          <>
                            <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#111111] bg-[#E8D1A9] text-[10px] font-black text-[#111111]">
                              G
                            </span>
                            Continue with Google
                          </>
                        )}
                      </button>
                    </div>

                    <p className="pt-2 text-center text-xs font-semibold text-[#4D4D46]">
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-extrabold text-[#F20B63] underline decoration-2 underline-offset-2 hover:opacity-80"
                      >
                        Register
                      </button>
                    </p>
                  </form>
                )}

                {/* REGISTER FORM */}
                {mode === 'register' && (
                  <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="reg-name"
                        className="mb-1 block text-xs font-extrabold text-[#111111]"
                      >
                        Full Name <span className="text-[#8F2424]">*</span>
                      </label>
                      <div className="sl-input-focus flex min-h-[44px] items-center gap-2 rounded-xl bg-[#D5ECE7]/30 px-3">
                        <User className="h-4 w-4 shrink-0 text-[#3D4A47]" />
                        <input
                          id="reg-name"
                          type="text"
                          value={regName}
                          onChange={(e) => {
                            setRegName(e.target.value);
                            clearFieldError('regName');
                          }}
                          placeholder="Contoh: Budi Santoso"
                          autoComplete="name"
                          disabled={busy || googleBusy}
                          className="w-full bg-transparent py-2 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                        />
                      </div>
                      {fieldErrors.regName && (
                        <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                          {fieldErrors.regName}
                        </p>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="reg-email"
                          className="mb-1 block text-xs font-extrabold text-[#111111]"
                        >
                          Email Address <span className="text-[#8F2424]">*</span>
                        </label>
                        <div className="sl-input-focus flex min-h-[44px] items-center gap-2 rounded-xl bg-[#D5ECE7]/30 px-3">
                          <Mail className="h-4 w-4 shrink-0 text-[#3D4A47]" />
                          <input
                            id="reg-email"
                            type="email"
                            value={regEmail}
                            onChange={(e) => {
                              setRegEmail(e.target.value);
                              clearFieldError('regEmail');
                            }}
                            placeholder="nama@email.com"
                            autoComplete="email"
                            disabled={busy || googleBusy}
                            className="w-full min-w-0 bg-transparent py-2 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                          />
                        </div>
                        {fieldErrors.regEmail && (
                          <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                            {fieldErrors.regEmail}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="reg-username"
                          className="mb-1 block text-xs font-extrabold text-[#111111]"
                        >
                          Username <span className="text-[#8F2424]">*</span>
                        </label>
                        <div className="sl-input-focus flex min-h-[44px] items-center gap-1 rounded-xl bg-[#D5ECE7]/30 px-3">
                          <span className="text-sm font-black text-[#4A9684]">@</span>
                          <input
                            id="reg-username"
                            type="text"
                            value={regUsername}
                            onChange={(e) => {
                              setRegUsername(e.target.value.toLowerCase().replace(/\s+/g, ''));
                              clearFieldError('regUsername');
                            }}
                            placeholder="budi.samarinda"
                            autoComplete="username"
                            disabled={busy || googleBusy}
                            className="w-full min-w-0 bg-transparent py-2 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                          />
                        </div>
                        {fieldErrors.regUsername && (
                          <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                            {fieldErrors.regUsername}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="reg-password"
                          className="mb-1 block text-xs font-extrabold text-[#111111]"
                        >
                          Password <span className="text-[#8F2424]">*</span>
                        </label>
                        <div className="sl-input-focus flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#D5ECE7]/30 px-3">
                          <input
                            id="reg-password"
                            type={showRegPassword ? 'text' : 'password'}
                            value={regPassword}
                            onChange={(e) => {
                              setRegPassword(e.target.value);
                              clearFieldError('regPassword');
                            }}
                            placeholder="Min. 6 karakter"
                            autoComplete="new-password"
                            disabled={busy || googleBusy}
                            className="w-full min-w-0 bg-transparent py-2 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPassword((v) => !v)}
                            aria-label={
                              showRegPassword ? 'Sembunyikan password' : 'Tampilkan password'
                            }
                            className="text-[#3D4A47]"
                          >
                            {showRegPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        {regPassword && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="grid flex-1 grid-cols-4 gap-1">
                              {[1, 2, 3, 4].map((lvl) => (
                                <span
                                  key={lvl}
                                  className={`h-1.5 rounded-full border border-[#111111]/40 ${
                                    passwordStrength.score >= lvl
                                      ? passwordStrength.barColor
                                      : 'bg-[#D5ECE7]/40'
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="text-[10px] font-extrabold text-[#3D4A47]">
                              {passwordStrength.label}
                            </span>
                          </div>
                        )}
                        {fieldErrors.regPassword && (
                          <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                            {fieldErrors.regPassword}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="reg-confirm-password"
                          className="mb-1 block text-xs font-extrabold text-[#111111]"
                        >
                          Confirm Password <span className="text-[#8F2424]">*</span>
                        </label>
                        <div className="sl-input-focus flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#D5ECE7]/30 px-3">
                          <input
                            id="reg-confirm-password"
                            type={showRegConfirm ? 'text' : 'password'}
                            value={regConfirmPassword}
                            onChange={(e) => {
                              setRegConfirmPassword(e.target.value);
                              clearFieldError('regConfirmPassword');
                            }}
                            placeholder="Ulangi password"
                            autoComplete="new-password"
                            disabled={busy || googleBusy}
                            className="w-full min-w-0 bg-transparent py-2 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegConfirm((v) => !v)}
                            aria-label={
                              showRegConfirm
                                ? 'Sembunyikan konfirmasi password'
                                : 'Tampilkan konfirmasi password'
                            }
                            className="text-[#3D4A47]"
                          >
                            {showRegConfirm ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                        {regConfirmPassword && regPassword === regConfirmPassword && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[10px] font-extrabold text-[#4A9684]">
                            <Check className="h-3 w-3" />
                            Kata sandi cocok
                          </p>
                        )}
                        {fieldErrors.regConfirmPassword && (
                          <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                            {fieldErrors.regConfirmPassword}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Location picker covering all 5 provinces of Pulau Kalimantan */}
                    <div className="rounded-xl border-2 border-[#111111] bg-[#F5F5F2] p-3">
                      <LocationPicker
                        label="Lokasi Domisili (Pulau Kalimantan)"
                        value={regLoc}
                        onChange={(next) => {
                          setRegLoc(next);
                          const slug = cleanRegionName(next.regencyName || '')
                            .replace(/^kota\s+/i, '')
                            .replace(/^kabupaten\s+/i, '')
                            .trim()
                            .toLowerCase();
                          setRegLocation(slug || next.provinceName || '');
                          if (next.provinceId && next.regencyId) {
                            clearFieldError('regLocation');
                          }
                        }}
                        showDistrict
                        showVillage
                        allowAutocomplete
                        required
                        disabled={busy || googleBusy}
                        helperText="Data wilayah resmi Kepmendagri 2025 (5 provinsi, 56 kab/kota). Alamat rumah lengkap tidak ditampilkan ke publik."
                      />
                      {fieldErrors.regLocation && (
                        <p className="mt-1.5 text-[11px] font-bold text-[#8F2424]">
                          {fieldErrors.regLocation}
                        </p>
                      )}
                    </div>

                    {/* Terms & Conditions */}
                    <div>
                      <label className="flex cursor-pointer items-start gap-2.5 select-none">
                        <input
                          type="checkbox"
                          checked={acceptTerms}
                          onChange={(e) => {
                            setAcceptTerms(e.target.checked);
                            clearFieldError('acceptTerms');
                          }}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-2 border-[#111111] accent-[#4A9684]"
                        />
                        <span className="text-xs font-bold leading-snug text-[#3D4A47]">
                          Saya menyetujui{' '}
                          <button
                            type="button"
                            onClick={() => setTermsModalOpen(true)}
                            className="font-black text-[#4A9684] underline"
                          >
                            Terms &amp; Conditions
                          </button>{' '}
                          penggunaan komunitas SECOND LIFE.
                        </span>
                      </label>
                      {fieldErrors.acceptTerms && (
                        <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                          {fieldErrors.acceptTerms}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy || googleBusy}
                      className="sketch-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00DCC4] px-4 py-3 text-sm font-extrabold tracking-wide text-[#111111] disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          CREATING ACCOUNT...
                        </>
                      ) : (
                        <>
                          <UserPlus className="h-4 w-4" />
                          CREATE ACCOUNT
                        </>
                      )}
                    </button>

                    <p className="pt-1 text-center text-xs font-semibold text-[#4D4D46]">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-extrabold text-[#F20B63] underline decoration-2 underline-offset-2 hover:opacity-80"
                      >
                        Login
                      </button>
                    </p>
                  </form>
                )}

                {/* FORGOT PASSWORD FORM */}
                {mode === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                    <div>
                      <label
                        htmlFor="forgot-email"
                        className="mb-1.5 block text-xs font-extrabold text-[#111111]"
                      >
                        Email Address
                      </label>
                      <div className="sl-input-focus flex min-h-[46px] items-center gap-2.5 rounded-xl bg-[#D5ECE7]/30 px-3.5">
                        <Mail className="h-4 w-4 shrink-0 text-[#3D4A47]" />
                        <input
                          id="forgot-email"
                          type="email"
                          value={forgotEmail}
                          onChange={(e) => {
                            setForgotEmail(e.target.value);
                            clearFieldError('forgotEmail');
                          }}
                          placeholder="nama@email.com"
                          autoComplete="email"
                          disabled={busy}
                          className="w-full bg-transparent py-2.5 text-sm font-bold text-[#111111] placeholder:font-semibold placeholder:text-[#3D4A47]/65 outline-none"
                        />
                      </div>
                      {fieldErrors.forgotEmail && (
                        <p className="mt-1 text-[11px] font-bold text-[#8F2424]">
                          {fieldErrors.forgotEmail}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={busy}
                      className="sketch-btn flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#00DCC4] px-4 py-3 text-sm font-extrabold tracking-wide text-[#111111] disabled:opacity-65"
                    >
                      {busy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          MENGIRIM...
                        </>
                      ) : (
                        <>
                          <Mail className="h-4 w-4" />
                          SEND RESET LINK
                        </>
                      )}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>

          <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] font-bold text-[#111111]/75">
            <ShieldCheck className="h-3.5 w-3.5 text-[#4A9684]" />
            Autentikasi terenkripsi &amp; data akun tersimpan aman di server.
          </p>
        </div>
      </div>

      {/* Terms & Conditions Modal */}
      {termsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111111]/60 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Terms & Conditions SECOND LIFE"
          onClick={() => setTermsModalOpen(false)}
        >
          <div
            className="sketch-card animate-fade-up flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-[2.5px] border-[#111111] bg-[#E8D1A9] px-5 py-3.5">
              <h2 className="font-hand text-2xl leading-none text-[#111111]">
                Terms &amp; Conditions
              </h2>
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                aria-label="Tutup syarat dan ketentuan"
                className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-[#111111] bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs font-semibold leading-relaxed text-[#3D4A47]">
              <p className="font-extrabold text-[#111111]">
                Selamat datang di komunitas SECOND LIFE (Samarinda &amp; Balikpapan)!
              </p>
              <p>
                1. <strong>Wilayah Layanan:</strong> Seluruh penawaran dan permintaan barang,
                makanan, maupun jasa hanya berlaku di Samarinda dan Balikpapan, Kalimantan Timur.
              </p>
              <p>
                2. <strong>Kejujuran Informasi:</strong> Pengguna wajib mencantumkan kondisi
                barang apa adanya, lokasi sebenarnya, serta tidak menawarkan barang berbahaya atau
                melanggar hukum.
              </p>
              <p>
                3. <strong>Keamanan &amp; Privasi:</strong> Kata sandi dikelola oleh sistem
                autentikasi terenkripsi dan tidak pernah disimpan sebagai teks biasa. Pengaturan
                privasi profil dapat diubah kapan saja dari menu Pengaturan Akun.
              </p>
              <p>
                4. <strong>Persetujuan Manusia:</strong> Fitur AI Rescue Agent membantu
                pencarian dan rekomendasi dari data nyata, dan setiap perubahan data selalu
                memerlukan persetujuanmu terlebih dahulu.
              </p>
            </div>
            <div className="border-t-2 border-[#111111] bg-[#D5ECE7]/40 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setAcceptTerms(true);
                  clearFieldError('acceptTerms');
                  setTermsModalOpen(false);
                }}
                className="sketch-btn w-full rounded-xl bg-[#4A9684] py-2.5 text-sm font-extrabold text-white"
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
