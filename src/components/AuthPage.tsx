import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MailCheck,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import {
  confirmResetPassword,
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
  setRememberMePersistence,
  verifyResetCode,
} from '../lib/firebase.ts';
import { resolveApiUrl } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import type { AuthRouteMode } from '../lib/routing.ts';
import {
  LOCATION_OPTIONS,
  toFriendlyErrorMessage,
  type SupportedLocation,
  type UserRole,
} from '../shared/constants.ts';
import { LocationPicker } from './LocationPicker.tsx';
import { cleanRegionName, type LocationHierarchyValue } from '../shared/locationUtils.ts';
import { AuthField } from './auth/AuthField.tsx';
import {
  AuthInlineAlert,
  AuthLandscapeShell,
  AuthLoadingState,
} from './auth/AuthLandscapeShell.tsx';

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

const ACCOUNT_TYPE_OPTIONS: Array<{ value: UserRole; label: string; sub: string }> = [
  { value: 'both', label: 'Keduanya', sub: 'Berbagi & mencari' },
  { value: 'owner', label: 'Pemilik', sub: 'Berbagi material' },
  { value: 'seeker', label: 'Pencari', sub: 'Temukan kebutuhan' },
];

function translateAuthError(err: unknown): string {
  return toFriendlyErrorMessage(
    err,
    'Belum berhasil memproses permintaan akun Anda. Silakan coba beberapa saat lagi.',
  );
}

function getPasswordStrength(pass: string): {
  score: number;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!pass) {
    return {
      score: 0,
      label: '',
      barColor: 'bg-[#DDF1EA] dark:bg-[#173B37]',
      textColor: 'text-[#4D6E68] dark:text-[#A5DCD0]/75',
    };
  }
  let score = 0;
  if (pass.length >= 6) score += 1;
  if (pass.length >= 8) score += 1;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
  if (/[0-9]/.test(pass)) score += 1;
  if (/[^A-Za-z0-9]/.test(pass)) score += 1;

  if (score <= 1) {
    return {
      score: 1,
      label: 'Lemah',
      barColor: 'bg-[#C62847]',
      textColor: 'text-[#B4233C] dark:text-[#FDA4AF]',
    };
  }
  if (score <= 2) {
    return {
      score: 2,
      label: 'Cukup',
      barColor: 'bg-[#B88B2E]',
      textColor: 'text-[#876419] dark:text-[#FDE68A]',
    };
  }
  if (score <= 3) {
    return {
      score: 3,
      label: 'Baik',
      barColor: 'bg-[#287A70]',
      textColor: 'text-[#287A70] dark:text-[#A5DCD0]',
    };
  }
  return {
    score: 4,
    label: 'Kuat',
    barColor: 'bg-[#17675F] dark:bg-[#A5DCD0]',
    textColor: 'text-[#17675F] dark:text-[#DCF1EA]',
  };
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

function PasswordStrengthBar({ password }: { password: string }) {
  const strength = getPasswordStrength(password);
  if (!password) return null;
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((lvl) => (
          <span
            key={lvl}
            className={`h-1 rounded-full transition-colors duration-200 ${
              strength.score >= lvl
                ? strength.barColor
                : 'bg-[#DDF1EA] dark:bg-[#173B37]'
            }`}
          />
        ))}
      </div>
      <p className={`text-[11px] font-medium ${strength.textColor}`}>
        Kekuatan kata sandi: {strength.label}
      </p>
    </div>
  );
}

const PRIMARY_BUTTON_CLASS =
  'flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] via-[#1E7269] to-[#287A70] px-6 py-3 text-[14px] font-semibold tracking-[-0.005em] text-white shadow-[0_14px_30px_rgba(23,103,95,0.28)] transition-all duration-200 hover:shadow-[0_18px_36px_rgba(23,103,95,0.36)] hover:brightness-[1.04] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60';

const SECONDARY_BUTTON_CLASS =
  'flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-[#17675F]/18 bg-white/88 px-5 py-2.5 text-[13.5px] font-semibold text-[#173B37] shadow-[0_6px_18px_rgba(12,48,44,0.06)] backdrop-blur-md transition-all duration-200 hover:border-[#17675F]/32 hover:bg-[#E8F6F3] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#A5DCD0]/22 dark:bg-[#0E2E2A]/85 dark:text-[#EAF7F4] dark:hover:bg-[#16423C]';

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
  const { setAuthFlowBusy } = useAuth();
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [formError, setFormError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | null>(null);
  const alertRef = useRef<HTMLDivElement | null>(null);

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
  const [regRole, setRegRole] = useState<UserRole>('both');
  const [regLocation, setRegLocation] = useState<SupportedLocation | ''>('');
  const [regLoc, setRegLoc] = useState<Partial<LocationHierarchyValue>>({});
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);

  // Forgot password field
  const [forgotEmail, setForgotEmail] = useState('');

  // Reset password fields (Firebase oobCode flow)
  const resetOobCode = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('oobCode')?.trim() || '';
  }, [mode]);
  const [resetVerifying, setResetVerifying] = useState(false);
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [resetLinkInvalid, setResetLinkInvalid] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  // Google default region
  const [googleLocation, setGoogleLocation] = useState<SupportedLocation>('31.71');

  useEffect(() => {
    setFormError(null);
    setInfoMsg(null);
    setFieldErrors({});
  }, [mode]);

  useEffect(() => {
    if (mode !== 'reset') return;
    setResetSuccess(false);
    setResetLinkInvalid(false);
    setResetEmail(null);
    if (!resetOobCode) {
      setResetLinkInvalid(true);
      setFormError('Tautan atur ulang kata sandi tidak lengkap atau sudah kedaluwarsa.');
      return;
    }
    let active = true;
    setResetVerifying(true);
    verifyResetCode(resetOobCode)
      .then((email) => {
        if (!active) return;
        setResetEmail(email);
      })
      .catch(() => {
        if (!active) return;
        setResetLinkInvalid(true);
        setFormError('Tautan atur ulang kata sandi tidak valid atau sudah digunakan. Silakan minta tautan baru.');
      })
      .finally(() => {
        if (active) setResetVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [mode, resetOobCode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (!legalModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLegalModal(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [legalModal]);

  const activeError = formError || externalError || null;

  useEffect(() => {
    if (activeError && alertRef.current) {
      alertRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeError]);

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
    if (next === 'login' && typeof window !== 'undefined' && window.location.search.includes('oobCode')) {
      window.history.replaceState({}, '', '/login');
    }
    onModeChange(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
    setFormError(null);
    setInfoMsg(null);
    onClearExternalError?.();

    const identifier = loginIdentifier.trim();
    const errs: Record<string, string> = {};

    if (!identifier) {
      errs.loginIdentifier = 'Masukkan alamat email atau username akun Anda.';
    } else if (identifier.includes('@') && !EMAIL_REGEX.test(identifier)) {
      errs.loginIdentifier = 'Format alamat email belum valid.';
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
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 12_000);
        let res: Response;
        try {
          res = await fetch(resolveApiUrl('/api/auth/login-username'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              username: identifier.toLowerCase(),
              password: loginPassword,
            }),
          });
        } catch (fetchErr) {
          if (fetchErr instanceof Error && fetchErr.name === 'AbortError') {
            throw new Error('Server membutuhkan waktu terlalu lama. Silakan masuk dengan email atau coba lagi.');
          }
          throw fetchErr;
        } finally {
          window.clearTimeout(timer);
        }
        const isJson = (res.headers.get('content-type') || '').includes('application/json');
        const data = (isJson ? await res.json().catch(() => null) : null) as
          | { email?: string; error?: string }
          | null;

        if (!res.ok || !isJson || !data?.email) {
          const msg =
            data?.error ||
            (!isJson
              ? 'Layanan server sedang tidak terhubung. Silakan masuk menggunakan email lengkap.'
              : 'Username atau kata sandi belum cocok. Silakan periksa kembali.');
          setFormError(msg);
          onNotify?.(msg, 'error');
          return;
        }
        emailToLogin = data.email;
      }

      setAuthFlowBusy(true);
      await loginWithEmail(emailToLogin, loginPassword, rememberMe);
      await onEmailAuthSuccess({ isRegister: false });
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setAuthFlowBusy(false);
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || googleBusy) return;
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
      errs.regLocation = 'Pilih provinsi dan kabupaten/kota domisili Anda di Indonesia.';
    }
    if (!acceptTerms) {
      errs.acceptTerms = 'Setujui Syarat & Ketentuan serta Kebijakan Privasi untuk melanjutkan.';
    }

    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setBusy(true);
    try {
      const checkController = new AbortController();
      const checkTimer = window.setTimeout(() => checkController.abort(), 12_000);
      let checkRes: Response;
      try {
        checkRes = await fetch(resolveApiUrl('/api/auth/check-username'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: checkController.signal,
          body: JSON.stringify({ username: cleanUsername }),
        });
      } catch (fetchErr) {
        if (fetchErr instanceof Error && fetchErr.name === 'AbortError') {
          throw new Error('Pemeriksaan username melebihi batas waktu. Silakan coba lagi.');
        }
        throw fetchErr;
      } finally {
        window.clearTimeout(checkTimer);
      }
      const isJson = (checkRes.headers.get('content-type') || '').includes('application/json');
      const checkData = (isJson ? await checkRes.json().catch(() => null) : null) as
        | { available?: boolean; error?: string }
        | null;

      if (!checkRes.ok || !isJson || !checkData?.available) {
        const msg =
          checkData?.error ||
          (!isJson
            ? 'Pemeriksaan username belum tersedia sementara waktu. Silakan coba lagi.'
            : 'Username tersebut sudah digunakan. Silakan pilih yang lain.');
        setFieldErrors({ regUsername: msg });
        setFormError(msg);
        return;
      }

      setAuthFlowBusy(true);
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
        'indonesia';

      await onEmailAuthSuccess({
        name: cleanName,
        username: cleanUsername,
        location: derivedLocation,
        provinceId: regLoc.provinceId || null,
        regencyId: regLoc.regencyId || null,
        districtId: regLoc.districtId || null,
        villageId: regLoc.villageId || null,
        role: regRole,
        isRegister: true,
      });
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setAuthFlowBusy(false);
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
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
        'Instruksi pemulihan akun telah dikirim apabila alamat email tersebut terdaftar. Periksa kotak masuk atau folder spam Anda.',
      );
      onNotify?.('Instruksi pemulihan akun dikirim.', 'success');
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    setInfoMsg(null);
    const errs: Record<string, string> = {};

    if (resetPassword.length < 6) {
      errs.resetPassword = 'Kata sandi baru minimal 6 karakter.';
    }
    if (resetConfirm !== resetPassword) {
      errs.resetConfirm = 'Konfirmasi kata sandi belum sama.';
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    setBusy(true);
    try {
      await confirmResetPassword(resetOobCode, resetPassword);
      setResetSuccess(true);
      setInfoMsg('Kata sandi Anda berhasil diperbarui. Silakan masuk menggunakan kata sandi baru.');
      onNotify?.('Kata sandi berhasil diperbarui.', 'success');
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!onVerifyCheck || busy) return;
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
    if (!onResendVerification || resendCooldown > 0 || busy) return;
    setFormError(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      await onResendVerification();
      setResendCooldown(45);
      setInfoMsg('Email verifikasi baru telah dikirim. Periksa kotak masuk dan folder spam Anda.');
      onNotify?.('Email verifikasi dikirim ulang.', 'success');
    } catch (err) {
      const msg = translateAuthError(err);
      setFormError(msg);
      onNotify?.(msg, 'error');
    } finally {
      setBusy(false);
    }
  };

  const headingMeta =
    mode === 'login'
      ? {
          eyebrow: 'Masuk',
          title: 'Selamat Datang Kembali',
          subtitle: 'Masuk ke akun Anda untuk melanjutkan eksplorasi bersama SECOND LIFE.',
        }
      : mode === 'register'
        ? {
            eyebrow: 'Pendaftaran',
            title: 'Mulai Perjalanan Baru',
            subtitle:
              'Bergabunglah dengan ekosistem SECOND LIFE dan temukan peluang yang dapat berkembang bersama kebutuhan Anda.',
          }
        : mode === 'forgot'
          ? {
              eyebrow: 'Pemulihan Akun',
              title: 'Pulihkan Akses Akun',
              subtitle:
                'Masukkan alamat email yang terdaftar untuk menerima instruksi pemulihan akun.',
            }
          : mode === 'reset'
            ? {
                eyebrow: 'Keamanan Akun',
                title: 'Atur Kata Sandi Baru',
                subtitle: resetEmail
                  ? `Buat kata sandi baru yang kuat untuk akun ${resetEmail}.`
                  : 'Perbarui kata sandi Anda untuk mengamankan akses akun SECOND LIFE.',
              }
            : {
                eyebrow: 'Langkah Terakhir',
                title: 'Verifikasi Alamat Email',
                subtitle:
                  'Periksa kotak masuk email Anda untuk menyelesaikan proses verifikasi akun.',
              };

  const isAuthSyncLoading = googleBusy && mode !== 'verify';

  return (
    <>
      <AuthLandscapeShell
        widePanel={mode === 'register'}
        panelKey={`panel-${mode}`}
        brandHeadline="Every Possibility Begins Somewhere."
        brandDescription="Temukan peluang baru dan hubungkan setiap potensi melalui ekosistem cerdas SECOND LIFE."
      >
        {/* Back button for Forgot / Reset */}
        {(mode === 'forgot' || mode === 'reset') && (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#17675F] transition-colors hover:text-[#315D4D] dark:text-[#A5DCD0] dark:hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Kembali ke halaman masuk
          </button>
        )}

        {/* Heading Block */}
        <header className="mb-6">
          <div className="mb-2 flex items-center gap-2">
            <span className="h-[1.5px] w-5 bg-[#17675F]/65 dark:bg-[#A5DCD0]/70" aria-hidden="true" />
            <span className="text-[11.5px] font-medium tracking-[0.06em] text-[#17675F] dark:text-[#A5DCD0]">
              {headingMeta.eyebrow}
            </span>
          </div>
          <h2 className="font-heading text-[24px] leading-[1.2] font-bold tracking-[-0.02em] text-[#102A26] sm:text-[26px] dark:text-[#F0FAF7]">
            {headingMeta.title}
          </h2>
          <p className="mt-1.5 text-[13.5px] leading-[1.62] text-[#456761] dark:text-[#B9DCD4]">
            {headingMeta.subtitle}
          </p>
        </header>

        {/* Alerts */}
        {activeError && (
          <div ref={alertRef}>
            <AuthInlineAlert tone="error" message={activeError} />
          </div>
        )}
        {infoMsg && <AuthInlineAlert tone="success" message={infoMsg} />}

        {/* Active Google / Backend Sync Loading State */}
        {isAuthSyncLoading ? (
          <AuthLoadingState
            label="Menghubungkan akun Anda..."
            sublabel="Sedang memverifikasi identitas dan menyiapkan ruang kerja SECOND LIFE."
          />
        ) : null}

        {/* ================= LOGIN FORM ================= */}
        {!isAuthSyncLoading && mode === 'login' && (
          <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
            <AuthField
              id="sl-login-identifier"
              label="Alamat Email atau Username"
              type="text"
              autoComplete="username"
              value={loginIdentifier}
              onChange={(val) => {
                setLoginIdentifier(val);
                clearFieldError('loginIdentifier');
              }}
              placeholder="nama@email.com"
              icon={<Mail className="h-4 w-4" />}
              error={fieldErrors.loginIdentifier}
              disabled={busy}
            />

            <AuthField
              id="sl-login-password"
              label="Kata Sandi"
              type={showLoginPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={loginPassword}
              onChange={(val) => {
                setLoginPassword(val);
                clearFieldError('loginPassword');
              }}
              placeholder="Masukkan kata sandi"
              icon={<KeyRound className="h-4 w-4" />}
              error={fieldErrors.loginPassword}
              disabled={busy}
              rightLabelSlot={
                <button
                  type="button"
                  onClick={() => {
                    if (loginIdentifier.includes('@')) {
                      setForgotEmail(loginIdentifier.trim());
                    }
                    switchMode('forgot');
                  }}
                  className="text-[12px] font-medium text-[#17675F] transition-colors hover:text-[#315D4D] hover:underline dark:text-[#A5DCD0] dark:hover:text-white"
                >
                  Lupa kata sandi?
                </button>
              }
              trailing={
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  aria-label={showLoginPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#4D6E68] transition-colors hover:text-[#17675F] dark:text-[#A5DCD0]/80 dark:hover:text-white"
                >
                  {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />

            <div className="flex items-center justify-between pt-0.5">
              <label className="inline-flex cursor-pointer items-center gap-2.5 text-[12.5px] font-medium text-[#3D5E58] select-none dark:text-[#B9DCD4]">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-4 w-4 rounded border-[#17675F]/30 accent-[#17675F] dark:accent-[#287A70]"
                />
                <span>Ingat saya di perangkat ini</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy || googleBusy}
              className={PRIMARY_BUTTON_CLASS}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Memverifikasi akun...</span>
                </>
              ) : (
                <>
                  <span>Masuk ke SECOND LIFE</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            <div className="relative flex items-center py-1.5">
              <div className="flex-1 border-t border-[#17675F]/12 dark:border-[#A5DCD0]/14" />
              <span className="px-3 text-[11.5px] font-medium text-[#4D6E68] dark:text-[#A5DCD0]/78">
                Atau lanjutkan dengan
              </span>
              <div className="flex-1 border-t border-[#17675F]/12 dark:border-[#A5DCD0]/14" />
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busy || googleBusy}
                onClick={() => {
                  setFormError(null);
                  setInfoMsg(null);
                  setFieldErrors({});
                  void onGoogleLogin(googleLocation, 'both', rememberMe);
                }}
                className={SECONDARY_BUTTON_CLASS}
              >
                <GoogleMark />
                <span>Lanjutkan dengan Google</span>
              </button>

              <div className="flex items-center justify-between gap-2 px-1 text-[11.5px] text-[#4D6E68] dark:text-[#A5DCD0]/78">
                <span>Wilayah awal akun Google</span>
                <select
                  value={googleLocation}
                  onChange={(e) => setGoogleLocation(e.target.value as SupportedLocation)}
                  aria-label="Pilih wilayah awal untuk akun Google"
                  className="rounded-lg border border-[#17675F]/14 bg-white/75 px-2 py-1 text-[11.5px] font-medium text-[#173B37] outline-none backdrop-blur-sm focus:border-[#17675F] dark:border-[#A5DCD0]/18 dark:bg-[#0E2E2A]/80 dark:text-[#DCF1EA]"
                >
                  {LOCATION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border-t border-[#17675F]/10 pt-5 text-center text-[13px] text-[#456761] dark:border-[#A5DCD0]/14 dark:text-[#B9DCD4]">
              Belum memiliki akun?{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="font-semibold text-[#17675F] transition-colors hover:text-[#315D4D] hover:underline dark:text-[#A5DCD0] dark:hover:text-white"
              >
                Daftar sekarang.
              </button>
            </div>
          </form>
        )}

        {/* ================= REGISTER FORM ================= */}
        {!isAuthSyncLoading && mode === 'register' && (
          <form onSubmit={handleRegisterSubmit} noValidate className="space-y-3.5">
            <AuthField
              id="sl-reg-name"
              label="Nama Lengkap"
              type="text"
              autoComplete="name"
              value={regName}
              onChange={(val) => {
                setRegName(val);
                clearFieldError('regName');
              }}
              placeholder="Contoh: Nadya Pratama"
              icon={<User className="h-4 w-4" />}
              error={fieldErrors.regName}
              disabled={busy}
              compact
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <AuthField
                id="sl-reg-email"
                label="Alamat Email"
                type="email"
                autoComplete="email"
                value={regEmail}
                onChange={(val) => {
                  setRegEmail(val);
                  clearFieldError('regEmail');
                }}
                placeholder="nama@email.com"
                icon={<Mail className="h-4 w-4" />}
                error={fieldErrors.regEmail}
                disabled={busy}
                compact
              />

              <AuthField
                id="sl-reg-username"
                label="Username"
                type="text"
                autoComplete="username"
                value={regUsername}
                onChange={(val) => {
                  setRegUsername(val.toLowerCase().replace(/\s+/g, ''));
                  clearFieldError('regUsername');
                }}
                placeholder="nadya.sl"
                prefix="@"
                error={fieldErrors.regUsername}
                disabled={busy}
                compact
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <AuthField
                id="sl-reg-password"
                label="Kata Sandi"
                type={showRegPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={regPassword}
                onChange={(val) => {
                  setRegPassword(val);
                  clearFieldError('regPassword');
                }}
                placeholder="Min. 6 karakter"
                error={fieldErrors.regPassword}
                disabled={busy}
                compact
                trailing={
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((v) => !v)}
                    aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#4D6E68] hover:text-[#17675F] dark:text-[#A5DCD0]/80 dark:hover:text-white"
                  >
                    {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />

              <AuthField
                id="sl-reg-confirm"
                label="Konfirmasi Kata Sandi"
                type={showRegConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={regConfirmPassword}
                onChange={(val) => {
                  setRegConfirmPassword(val);
                  clearFieldError('regConfirmPassword');
                }}
                placeholder="Ulangi kata sandi"
                error={fieldErrors.regConfirmPassword}
                disabled={busy}
                compact
                trailing={
                  <button
                    type="button"
                    onClick={() => setShowRegConfirm((v) => !v)}
                    aria-label={
                      showRegConfirm
                        ? 'Sembunyikan konfirmasi kata sandi'
                        : 'Tampilkan konfirmasi kata sandi'
                    }
                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#4D6E68] hover:text-[#17675F] dark:text-[#A5DCD0]/80 dark:hover:text-white"
                  >
                    {showRegConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                }
              />
            </div>

            <PasswordStrengthBar password={regPassword} />

            {/* Account Type Selector */}
            <div>
              <p className="mb-1.5 text-[12.5px] font-medium text-[#173B37] dark:text-[#DCF1EA]">
                Peran Akun
              </p>
              <div className="grid grid-cols-3 gap-2">
                {ACCOUNT_TYPE_OPTIONS.map((opt) => {
                  const selected = regRole === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRegRole(opt.value)}
                      className={`rounded-xl border px-2.5 py-2 text-left transition-all duration-150 ${
                        selected
                          ? 'border-[#17675F] bg-[#E8F6F3] text-[#113A35] shadow-[0_0_0_1px_#17675F] dark:border-[#A5DCD0] dark:bg-[#143D37] dark:text-white dark:shadow-[0_0_0_1px_#A5DCD0]'
                          : 'border-[#17675F]/14 bg-white/65 text-[#3D5E58] hover:border-[#17675F]/30 hover:bg-white/90 dark:border-[#A5DCD0]/16 dark:bg-[#0B2622]/60 dark:text-[#B9DCD4]'
                      }`}
                    >
                      <span className="block text-[12px] font-semibold leading-tight">
                        {opt.label}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-tight opacity-80">
                        {opt.sub}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Indonesia Location Picker */}
            <div className="rounded-2xl border border-[#17675F]/12 bg-white/65 p-3 backdrop-blur-md dark:border-[#A5DCD0]/14 dark:bg-[#0B2622]/65">
              <LocationPicker
                value={regLoc}
                onChange={(next) => {
                  setRegLoc(next);
                  if (next.regencyId) {
                    setRegLocation(next.regencyId);
                  } else if (next.regencyName) {
                    setRegLocation(cleanRegionName(next.regencyName).toLowerCase());
                  } else if (next.provinceId) {
                    setRegLocation(next.provinceId);
                  }
                  clearFieldError('regLocation');
                }}
                required
                compact
                showVillage={false}
                label="Lokasi Domisili (Seluruh Indonesia)"
              />
              {fieldErrors.regLocation && (
                <p className="mt-1.5 text-[11.5px] font-medium text-[#B4233C] dark:text-[#FDA4AF]">
                  {fieldErrors.regLocation}
                </p>
              )}
            </div>

            {/* Terms & Privacy */}
            <div>
              <label className="flex cursor-pointer items-start gap-2.5 text-[12px] leading-relaxed font-medium text-[#3D5E58] dark:text-[#B9DCD4]">
                <input
                  type="checkbox"
                  checked={acceptTerms}
                  onChange={(e) => {
                    setAcceptTerms(e.target.checked);
                    clearFieldError('acceptTerms');
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#17675F]/30 accent-[#17675F] dark:accent-[#287A70]"
                />
                <span>
                  Saya menyetujui{' '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('terms')}
                    className="font-semibold text-[#17675F] underline underline-offset-2 hover:text-[#315D4D] dark:text-[#A5DCD0]"
                  >
                    Syarat &amp; Ketentuan
                  </button>{' '}
                  serta{' '}
                  <button
                    type="button"
                    onClick={() => setLegalModal('privacy')}
                    className="font-semibold text-[#17675F] underline underline-offset-2 hover:text-[#315D4D] dark:text-[#A5DCD0]"
                  >
                    Kebijakan Privasi
                  </button>{' '}
                  SECOND LIFE.
                </span>
              </label>
              {fieldErrors.acceptTerms && (
                <p className="mt-1 text-[11.5px] font-medium text-[#B4233C] dark:text-[#FDA4AF]">
                  {fieldErrors.acceptTerms}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={busy || googleBusy}
              className={PRIMARY_BUTTON_CLASS}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Membuat akun...</span>
                </>
              ) : (
                <>
                  <span>Buat Akun</span>
                  <Check className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            <div className="relative flex items-center py-0.5">
              <div className="flex-1 border-t border-[#17675F]/12 dark:border-[#A5DCD0]/14" />
              <span className="px-3 text-[11.5px] font-medium text-[#4D6E68] dark:text-[#A5DCD0]/78">
                Atau lanjutkan dengan
              </span>
              <div className="flex-1 border-t border-[#17675F]/12 dark:border-[#A5DCD0]/14" />
            </div>

            <button
              type="button"
              disabled={busy || googleBusy}
              onClick={() => {
                setFormError(null);
                setInfoMsg(null);
                setFieldErrors({});
                void onGoogleLogin(
                  regLocation || googleLocation,
                  regRole,
                  true,
                );
              }}
              className={SECONDARY_BUTTON_CLASS}
            >
              <GoogleMark />
              <span>Daftar dengan Google</span>
            </button>

            <div className="border-t border-[#17675F]/10 pt-4 text-center text-[13px] text-[#456761] dark:border-[#A5DCD0]/14 dark:text-[#B9DCD4]">
              Sudah memiliki akun?{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-semibold text-[#17675F] transition-colors hover:text-[#315D4D] hover:underline dark:text-[#A5DCD0] dark:hover:text-white"
              >
                Masuk sekarang.
              </button>
            </div>
          </form>
        )}

        {/* ================= FORGOT PASSWORD FORM ================= */}
        {!isAuthSyncLoading && mode === 'forgot' && (
          <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
            <AuthField
              id="sl-forgot-email"
              label="Alamat Email"
              type="email"
              autoComplete="email"
              value={forgotEmail}
              onChange={(val) => {
                setForgotEmail(val);
                clearFieldError('forgotEmail');
              }}
              placeholder="nama@email.com"
              icon={<Mail className="h-4 w-4" />}
              error={fieldErrors.forgotEmail}
              disabled={busy}
            />

            <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Mengirim instruksi...</span>
                </>
              ) : (
                <>
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  <span>Kirim Instruksi Pemulihan</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* ================= PASSWORD RESET FORM ================= */}
        {!isAuthSyncLoading && mode === 'reset' && (
          <div>
            {resetVerifying ? (
              <AuthLoadingState
                label="Memvalidasi tautan pemulihan..."
                sublabel="Mohon tunggu sebentar selagi kami memeriksa keamanan tautan Anda."
              />
            ) : resetSuccess ? (
              <div className="space-y-4">
                <div className="flex flex-col items-center rounded-2xl border border-[#17675F]/14 bg-[#E8F6F3]/80 px-5 py-6 text-center dark:border-[#A5DCD0]/18 dark:bg-[#11332E]/75">
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#17675F] to-[#287A70] text-white shadow-md">
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="text-[14.5px] font-semibold text-[#102A26] dark:text-[#F0FAF7]">
                    Kata Sandi Diperbarui
                  </p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[#456761] dark:text-[#B9DCD4]">
                    Akun Anda kini dapat diakses kembali menggunakan kata sandi baru.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  <span>Masuk ke SECOND LIFE</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : resetLinkInvalid ? (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  <Mail className="h-4 w-4" aria-hidden="true" />
                  <span>Minta Tautan Pemulihan Baru</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleResetSubmit} noValidate className="space-y-4">
                <AuthField
                  id="sl-reset-password"
                  label="Kata Sandi Baru"
                  type={showResetPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={resetPassword}
                  onChange={(val) => {
                    setResetPassword(val);
                    clearFieldError('resetPassword');
                  }}
                  placeholder="Min. 6 karakter"
                  icon={<KeyRound className="h-4 w-4" />}
                  error={fieldErrors.resetPassword}
                  disabled={busy}
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((v) => !v)}
                      aria-label={
                        showResetPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[#4D6E68] hover:text-[#17675F] dark:text-[#A5DCD0]/80 dark:hover:text-white"
                    >
                      {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                />

                <AuthField
                  id="sl-reset-confirm"
                  label="Konfirmasi Kata Sandi Baru"
                  type={showResetConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={resetConfirm}
                  onChange={(val) => {
                    setResetConfirm(val);
                    clearFieldError('resetConfirm');
                  }}
                  placeholder="Ulangi kata sandi baru"
                  icon={<KeyRound className="h-4 w-4" />}
                  error={fieldErrors.resetConfirm}
                  disabled={busy}
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowResetConfirm((v) => !v)}
                      aria-label={
                        showResetConfirm
                          ? 'Sembunyikan konfirmasi kata sandi'
                          : 'Tampilkan konfirmasi kata sandi'
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-[#4D6E68] hover:text-[#17675F] dark:text-[#A5DCD0]/80 dark:hover:text-white"
                    >
                      {showResetConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                />

                <PasswordStrengthBar password={resetPassword} />

                <button type="submit" disabled={busy} className={PRIMARY_BUTTON_CLASS}>
                  {busy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Menyimpan kata sandi...</span>
                    </>
                  ) : (
                    <>
                      <span>Simpan Kata Sandi Baru</span>
                      <Check className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ================= EMAIL VERIFICATION VIEW ================= */}
        {mode === 'verify' && (
          <div className="space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-[#17675F]/14 bg-gradient-to-br from-[#E8F6F3]/90 to-[#F6F3E9]/85 px-5 py-6 text-center dark:border-[#A5DCD0]/18 dark:from-[#123732]/85 dark:to-[#0C2622]/85">
              <div className="mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#17675F] to-[#287A70] text-white shadow-[0_12px_28px_rgba(23,103,95,0.28)]">
                <MailCheck className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-[14.5px] font-semibold text-[#102A26] dark:text-[#F0FAF7]">
                Menunggu konfirmasi email Anda
              </p>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#456761] dark:text-[#B9DCD4]">
                Tautan verifikasi dikirim ke{' '}
                <strong className="font-semibold text-[#17675F] dark:text-[#A5DCD0]">
                  {verifyEmailAddress || 'email terdaftar'}
                </strong>
                . Buka tautan tersebut, lalu kembali ke halaman ini untuk melanjutkan.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleCheckVerification}
              className={PRIMARY_BUTTON_CLASS}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Memeriksa status verifikasi...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Saya Sudah Verifikasi</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busy || resendCooldown > 0}
              onClick={handleResendClick}
              className={SECONDARY_BUTTON_CLASS}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>
                {resendCooldown > 0
                  ? `Kirim ulang dalam ${resendCooldown} detik`
                  : 'Resend Verification Email'}
              </span>
            </button>

            <div className="flex items-center justify-between border-t border-[#17675F]/10 pt-4 text-[12.5px] dark:border-[#A5DCD0]/14">
              <button
                type="button"
                onClick={() => void onLogoutFromVerify?.()}
                className="inline-flex items-center gap-1.5 font-medium text-[#456761] transition-colors hover:text-[#17675F] dark:text-[#B9DCD4] dark:hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Kembali ke Login</span>
              </button>
              <button
                type="button"
                onClick={() => void onLogoutFromVerify?.()}
                className="inline-flex items-center gap-1.5 font-semibold text-[#B4233C] hover:underline dark:text-[#FDA4AF]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ganti Email</span>
              </button>
            </div>
          </div>
        )}
      </AuthLandscapeShell>

      {/* Terms & Privacy Modal */}
      {legalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#082420]/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={
            legalModal === 'terms'
              ? 'Syarat dan Ketentuan SECOND LIFE'
              : 'Kebijakan Privasi SECOND LIFE'
          }
          onClick={() => setLegalModal(null)}
        >
          <div
            className="animate-fade-up flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-[26px] border border-white/60 bg-white/95 shadow-[0_32px_80px_rgba(6,28,24,0.34)] backdrop-blur-2xl dark:border-[#A5DCD0]/20 dark:bg-[#0B221F]/95"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#17675F]/12 bg-gradient-to-r from-[#E8F6F3] to-[#F6F3E9] px-5 py-4 dark:border-[#A5DCD0]/14 dark:from-[#123732] dark:to-[#0C2622]">
              <h2 className="font-heading text-lg font-bold text-[#102A26] dark:text-[#F0FAF7]">
                {legalModal === 'terms' ? 'Syarat & Ketentuan' : 'Kebijakan Privasi'}
              </h2>
              <button
                type="button"
                onClick={() => setLegalModal(null)}
                aria-label="Tutup dialog"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#17675F] shadow-sm hover:bg-[#DDF1EA] dark:bg-[#123732] dark:text-[#DCF1EA]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-5 text-[12.5px] leading-relaxed font-medium text-[#3D5E58] dark:text-[#B9DCD4]">
              {legalModal === 'terms' ? (
                <>
                  <p className="font-semibold text-[#102A26] dark:text-[#F0FAF7]">
                    Selamat datang di ekosistem berkelanjutan SECOND LIFE.
                  </p>
                  <p>
                    1. <strong>Keaslian Data:</strong> Pengguna wajib mencantumkan kondisi material, produk, atau layanan secara jujur dan tidak menawarkan barang terlarang atau berbahaya.
                  </p>
                  <p>
                    2. <strong>Keamanan Akun:</strong> Akses dan kata sandi dikelola melalui sistem autentikasi terenkripsi dan tidak pernah disimpan sebagai teks biasa.
                  </p>
                  <p>
                    3. <strong>Persetujuan Pengguna:</strong> Seluruh rekomendasi cerdas dapat ditinjau ulang sebelum pengguna mengambil keputusan akhir.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[#102A26] dark:text-[#F0FAF7]">
                    Perlindungan data dan privasi Anda adalah prioritas kami.
                  </p>
                  <p>
                    1. <strong>Data Akun:</strong> Informasi nama, email, dan wilayah domisili hanya digunakan untuk mendukung layanan pencarian dan pencocokan di dalam ekosistem SECOND LIFE.
                  </p>
                  <p>
                    2. <strong>Privasi Lokasi:</strong> Pengguna lain hanya melihat wilayah umum kota/kabupaten; alamat atau koordinat presisi tidak pernah ditampilkan secara publik.
                  </p>
                  <p>
                    3. <strong>Kontrol Sesi:</strong> Anda dapat keluar, mengatur preferensi, atau meminta penghapusan akun kapan saja melalui halaman Settings.
                  </p>
                </>
              )}
            </div>
            <div className="shrink-0 border-t border-[#17675F]/10 bg-[#F6F3E9]/65 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] dark:border-[#A5DCD0]/14 dark:bg-[#0E2E2A]">
              <button
                type="button"
                onClick={() => {
                  setAcceptTerms(true);
                  clearFieldError('acceptTerms');
                  setLegalModal(null);
                }}
                className={PRIMARY_BUTTON_CLASS}
              >
                Saya Mengerti &amp; Setuju
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
