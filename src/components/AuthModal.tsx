import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Leaf,
  LogIn,
  Mail,
  MapPin,
  Phone,
  UserPlus,
  X,
} from 'lucide-react';
import {
  loginWithEmail,
  registerWithEmail,
  requestPasswordReset,
} from '../lib/firebase.ts';
import {
  LOCATION_OPTIONS,
  type SupportedLocation,
  type UserRole,
} from '../shared/constants.ts';
import { INDONESIA_PROVINCES } from '../shared/locationUtils.ts';
import { BrandLogo } from './BrandLogo.tsx';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onGoogleLogin: (selectedLocation: SupportedLocation, role: UserRole) => Promise<void>;
  onEmailAuthSuccess: (profile: {
    name?: string;
    phone?: string;
    location?: SupportedLocation;
    role?: UserRole;
    isRegister?: boolean;
  }) => Promise<void>;
  googleBusy: boolean;
  errorMessage: string | null;
}

type AuthTab = 'login' | 'register' | 'forgot';

function translateFirebaseAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  if (code.includes('email-already-in-use')) {
    return 'Email ini sudah terdaftar. Silakan masuk atau pakai fitur Lupa Password.';
  }
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
    return 'Email atau kata sandi belum cocok. Coba periksa kembali ya.';
  }
  if (code.includes('weak-password')) {
    return 'Kata sandi minimal 6 karakter agar akunmu aman.';
  }
  if (code.includes('invalid-email')) {
    return 'Format email sepertinya belum benar.';
  }
  if (code.includes('too-many-requests')) {
    return 'Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi ya.';
  }
  if (code.includes('operation-not-allowed')) {
    return 'Metode masuk email belum diaktifkan pada proyek Firebase. Gunakan tombol Masuk dengan Google.';
  }
  if (code.includes('network-request-failed')) {
    return 'Koneksi internet sedang bermasalah. Coba ulangi sebentar ya.';
  }
  return 'Belum berhasil memproses akunmu. Coba lagi sebentar ya.';
}

export function AuthModal({
  open,
  onClose,
  onGoogleLogin,
  onEmailAuthSuccess,
  googleBusy,
  errorMessage,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regLocation, setRegLocation] = useState<SupportedLocation | ''>('31.71');
  const [regRole, setRegRole] = useState<UserRole>('both');

  // Forgot password
  const [forgotEmail, setForgotEmail] = useState('');

  // Google location picker
  const [googleLocation, setGoogleLocation] = useState<SupportedLocation | ''>('31.71');

  if (!open) return null;

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setLocalError(null);
    setInfoMessage(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      await loginWithEmail(loginEmail.trim(), loginPassword);
      await onEmailAuthSuccess({ isRegister: false });
    } catch (err) {
      setLocalError(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);

    if (regName.trim().length < 2) {
      setLocalError('Nama lengkap minimal 2 karakter ya.');
      return;
    }
    if (!regLocation) {
      setLocalError('Pilih wilayah domisili Anda di Indonesia terlebih dahulu.');
      return;
    }
    if (regPassword.length < 6) {
      setLocalError('Kata sandi minimal 6 karakter.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setLocalError('Konfirmasi kata sandi belum sama.');
      return;
    }

    setBusy(true);
    try {
      await registerWithEmail({
        email: regEmail.trim(),
        password: regPassword,
        displayName: regName.trim(),
      });
      await onEmailAuthSuccess({
        name: regName.trim(),
        phone: regPhone.trim(),
        location: regLocation,
        role: regRole,
        isRegister: true,
      });
    } catch (err) {
      setLocalError(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      await requestPasswordReset(forgotEmail.trim());
      setInfoMessage(
        'Tautan atur ulang kata sandi sudah dikirim ke emailmu. Cek kotak masuk atau folder spam ya.',
      );
    } catch (err) {
      setLocalError(translateFirebaseAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = () => {
    if (!googleLocation) {
      setLocalError('Pilih wilayah domisili Anda di Indonesia terlebih dahulu.');
      return;
    }
    setLocalError(null);
    onGoogleLogin(googleLocation, tab === 'register' ? regRole : 'both');
  };

  const activeError = localError || errorMessage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-3 backdrop-blur-[6px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Masuk atau daftar ke Second Life"
      onClick={onClose}
    >
      <div
        className="animate-fade-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-[#064E3B]/14 bg-[#F8FAF8] shadow-[0_24px_70px_rgba(2,44,34,0.28)] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#064E3B]/10 bg-gradient-to-r from-[#ECFDF5] to-white px-4 py-3.5 sm:px-5 dark:border-[#A7F3D0]/12 dark:from-[#123128] dark:to-[#0E2720]">
          <BrandLogo
            variant="horizontal"
            sizeClass="h-8 w-8"
            wordmarkHeightClass="h-[18px]"
            tone="eco"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela masuk"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#064E3B]/15 bg-[#D1FAE5] text-[#064E3B] transition-colors hover:bg-[#A7F3D0] dark:border-[#A7F3D0]/20 dark:bg-[#123128] dark:text-[#ECFDF5]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="flex items-center gap-3 rounded-2xl border border-[#064E3B]/12 bg-white p-3.5 shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#064E3B] to-[#047857] text-[#A7F3D0]">
              <Leaf className="h-6 w-6" strokeWidth={1.8} />
            </div>
            <div>
              <h2 className="font-heading text-lg font-bold leading-tight text-[#064E3B] sm:text-xl dark:text-[#ECFDF5]">
                {tab === 'login'
                  ? 'Selamat datang di Second Life'
                  : tab === 'register'
                    ? 'Buat akun barumu'
                    : 'Atur ulang kata sandi'}
              </h2>
              <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Berbagi &amp; menemukan peluang berkelanjutan di seluruh Indonesia.
              </p>
            </div>
          </div>

          {/* Tab Switcher */}
          {tab !== 'forgot' && (
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white/90 p-1 ring-1 ring-[#064E3B]/10 dark:bg-[#123128] dark:ring-[#A7F3D0]/15">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition-all ${
                  tab === 'login'
                    ? 'bg-gradient-to-r from-[#064E3B] to-[#047857] text-white shadow-sm'
                    : 'text-[#3F5951] hover:text-[#064E3B] dark:text-[#B4CDC6] dark:hover:text-[#A7F3D0]'
                }`}
              >
                <LogIn className="h-4 w-4" />
                Masuk
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition-all ${
                  tab === 'register'
                    ? 'bg-gradient-to-r from-[#064E3B] to-[#047857] text-white shadow-sm'
                    : 'text-[#3F5951] hover:text-[#064E3B] dark:text-[#B4CDC6] dark:hover:text-[#A7F3D0]'
                }`}
              >
                <UserPlus className="h-4 w-4" />
                Daftar
              </button>
            </div>
          )}

          {activeError && (
            <div className="rounded-2xl border border-[#D12C4A]/25 bg-[#FDE8EC] p-3 text-xs font-semibold text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A161F] dark:text-[#FECDD3]">
              {activeError}
            </div>
          )}

          {infoMessage && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#047857]/20 bg-[#ECFDF5] p-3 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/20 dark:bg-[#123128] dark:text-[#EAF4F1]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#064E3B] dark:text-[#6EE7B7]" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* TAB MASUK */}
          {tab === 'login' && (
            <form
              onSubmit={handleLoginSubmit}
              className="space-y-3 rounded-2xl border border-[#064E3B]/12 bg-white p-4 shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Email
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2.5 focus-within:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:focus-within:border-[#6EE7B7]">
                  <Mail className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="nama@email.com"
                    autoComplete="email"
                    className="w-full bg-transparent text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Kata Sandi
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(loginEmail);
                      switchTab('forgot');
                    }}
                    className="text-[11px] font-semibold text-[#047857] underline dark:text-[#6EE7B7]"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2.5 focus-within:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:focus-within:border-[#6EE7B7]">
                  <KeyRound className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    autoComplete="current-password"
                    className="w-full bg-transparent text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="text-[#3F5951] dark:text-[#B4CDC6]"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || googleBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" />
                {busy ? 'Memeriksa akun...' : 'Masuk ke Akun'}
              </button>
            </form>
          )}

          {/* TAB DAFTAR */}
          {tab === 'register' && (
            <form
              onSubmit={handleRegisterSubmit}
              className="space-y-3 rounded-2xl border border-[#064E3B]/12 bg-white p-4 shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Nama Lengkap <span className="text-[#D12C4A]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  autoComplete="name"
                  className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none focus:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:border-[#6EE7B7]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Email <span className="text-[#D12C4A]">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="nama@email.com"
                    autoComplete="email"
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none focus:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:border-[#6EE7B7]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Nomor Telepon
                  </label>
                  <div className="flex items-center gap-1.5 rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 focus-within:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:focus-within:border-[#6EE7B7]">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      autoComplete="tel"
                      className="w-full bg-transparent text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Kata Sandi <span className="text-[#D12C4A]">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none focus:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:border-[#6EE7B7]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Ulangi Sandi <span className="text-[#D12C4A]">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Samakan kata sandi"
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none focus:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:border-[#6EE7B7]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="sl-modal-reg-loc"
                  className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                  Wilayah Domisili (Indonesia) <span className="text-[#D12C4A]">*</span>
                </label>
                <select
                  id="sl-modal-reg-loc"
                  required
                  value={regLocation}
                  onChange={(e) => setRegLocation(e.target.value as SupportedLocation)}
                  className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2.5 text-sm font-medium text-[#172B25] outline-none focus:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:focus:border-[#6EE7B7]"
                >
                  <option value="">Pilih kota atau provinsi di Indonesia...</option>
                  <optgroup label="Kota & Hub Utama Indonesia">
                    {LOCATION_OPTIONS.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.fullLabel}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="38 Provinsi Indonesia">
                    {INDONESIA_PROVINCES.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Jenis Akun <span className="text-[#D12C4A]">*</span>
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { key: 'owner' as const, label: 'Pemilik barang' },
                    { key: 'seeker' as const, label: 'Pencari barang' },
                    { key: 'both' as const, label: 'Keduanya' },
                  ].map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setRegRole(opt.key)}
                      className={`rounded-xl border px-2 py-2 text-xs font-semibold transition-colors ${
                        regRole === opt.key
                          ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#047857] dark:bg-[#047857]'
                          : 'border-[#064E3B]/15 bg-[#F8FAF8] text-[#172B25] hover:bg-[#D1FAE5]/60 dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1] dark:hover:bg-[#194035]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || googleBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {busy ? 'Membuat akun...' : 'Daftar Sekarang'}
              </button>
              <p className="text-center text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                Tautan verifikasi email akan dikirim otomatis setelah pendaftaran selesai.
              </p>
            </form>
          )}

          {/* TAB LUPA PASSWORD */}
          {tab === 'forgot' && (
            <form
              onSubmit={handleForgotSubmit}
              className="space-y-3 rounded-2xl border border-[#064E3B]/12 bg-white p-4 shadow-sm dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
            >
              <p className="text-xs font-medium leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                Masukkan email yang kamu pakai saat mendaftar. Kami akan kirim tautan untuk mengatur ulang kata sandimu.
              </p>
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] placeholder:text-[#3F5951]/60 outline-none focus:border-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#B4CDC6]/60 dark:focus:border-[#6EE7B7]"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full rounded-full bg-gradient-to-r from-[#064E3B] to-[#047857] py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60"
              >
                {busy ? 'Mengirim tautan...' : 'Kirim Tautan Reset Sandi'}
              </button>
              <button
                type="button"
                onClick={() => switchTab('login')}
                className="w-full py-1 text-center text-xs font-semibold text-[#064E3B] underline dark:text-[#6EE7B7]"
              >
                Kembali ke halaman masuk
              </button>
            </form>
          )}

          {/* Google Sign-In */}
          {tab !== 'forgot' && (
            <div className="space-y-2.5 rounded-2xl border border-[#064E3B]/12 bg-[#FAF8F2]/90 p-3.5 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  Atau masuk lebih cepat dengan Google
                </p>
                <select
                  value={googleLocation}
                  onChange={(e) => setGoogleLocation(e.target.value as SupportedLocation)}
                  aria-label="Wilayah akun Google"
                  className="rounded-lg border border-[#064E3B]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#064E3B] outline-none dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
                >
                  <optgroup label="Kota & Hub Utama Indonesia">
                    {LOCATION_OPTIONS.map((loc) => (
                      <option key={loc.value} value={loc.value}>
                        {loc.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="38 Provinsi Indonesia">
                    {INDONESIA_PROVINCES.map((prov) => (
                      <option key={prov.id} value={prov.id}>
                        {prov.name}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <button
                type="button"
                onClick={handleGoogleClick}
                disabled={googleBusy || busy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#064E3B]/18 bg-white py-2.5 text-sm font-semibold text-[#064E3B] shadow-sm transition-colors hover:bg-[#ECFDF5] disabled:opacity-60 dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#194035]"
              >
                <LogIn className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
                {googleBusy ? 'Membuka login Google...' : 'Lanjutkan dengan Google'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
