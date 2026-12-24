import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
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
import { BrandLogo } from './BrandLogo.tsx';
import { LeafMascot } from './SketchDoodles.tsx';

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
  const [regLocation, setRegLocation] = useState<SupportedLocation | ''>('samarinda');
  const [regRole, setRegRole] = useState<UserRole>('both');

  // Forgot password
  const [forgotEmail, setForgotEmail] = useState('');

  // Google location picker
  const [googleLocation, setGoogleLocation] = useState<SupportedLocation | ''>('samarinda');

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
      setLocalError('Pilih wilayahmu dulu: Samarinda atau Balikpapan.');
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
      setLocalError('Pilih wilayahmu dulu ya: Samarinda atau Balikpapan.');
      return;
    }
    setLocalError(null);
    onGoogleLogin(googleLocation, tab === 'register' ? regRole : 'both');
  };

  const activeError = localError || errorMessage;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#133A35]/48 p-3 backdrop-blur-[6px] sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Masuk atau daftar ke Second Life"
      onClick={onClose}
    >
      <div
        className="animate-fade-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-[#287A70]/15 bg-[#F4FAF8] shadow-[0_24px_70px_rgba(23,103,95,0.26)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#287A70]/12 bg-gradient-to-r from-[#E8F6F3] to-white px-4 py-3.5 sm:px-5">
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
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#287A70]/15 bg-[#DDF1EA] text-[#17675F] transition-colors hover:bg-[#A5DCD0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="flex items-center gap-3 rounded-2xl border border-[#287A70]/12 bg-white p-3.5 shadow-sm">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E8F6F3]">
              <LeafMascot className="h-10 w-10" />
            </div>
            <div>
              <h2 className="font-heading text-lg font-bold leading-tight text-[#17675F] sm:text-xl">
                {tab === 'login'
                  ? 'Selamat datang di Second Life'
                  : tab === 'register'
                    ? 'Buat akun barumu'
                    : 'Atur ulang kata sandi'}
              </h2>
              <p className="text-xs font-medium text-[#4B635E]">
                Berbagi &amp; menemukan peluang berkelanjutan di Samarinda dan Kalimantan.
              </p>
            </div>
          </div>

          {/* Tab Switcher */}
          {tab !== 'forgot' && (
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-white/80 p-1 ring-1 ring-[#17675F]/10">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl py-2 text-sm font-semibold transition-all ${
                  tab === 'login'
                    ? 'bg-gradient-to-r from-[#17675F] to-[#287A70] text-white shadow-sm'
                    : 'text-[#4B635E] hover:text-[#17675F]'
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
                    ? 'bg-gradient-to-r from-[#17675F] to-[#287A70] text-white shadow-sm'
                    : 'text-[#4B635E] hover:text-[#17675F]'
                }`}
              >
                <UserPlus className="h-4 w-4" />
                Daftar
              </button>
            </div>
          )}

          {activeError && (
            <div className="rounded-2xl border border-[#D12C4A]/25 bg-[#FDE8EC] p-3 text-xs font-semibold text-[#A11D38]">
              {activeError}
            </div>
          )}

          {infoMessage && (
            <div className="flex items-start gap-2 rounded-2xl border border-[#287A70]/20 bg-[#DDF1EA]/70 p-3 text-xs font-semibold text-[#133A35]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#17675F]" />
              <span>{infoMessage}</span>
            </div>
          )}

          {/* TAB MASUK */}
          {tab === 'login' && (
            <form
              onSubmit={handleLoginSubmit}
              className="space-y-3 rounded-2xl border border-[#287A70]/12 bg-white p-4 shadow-sm"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#133A35]">
                  Email
                </label>
                <div className="sketch-input flex items-center gap-2 rounded-xl bg-[#F4FAF8] px-3 py-2.5">
                  <Mail className="h-4 w-4 shrink-0 text-[#287A70]" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="nama@email.com"
                    autoComplete="email"
                    className="w-full bg-transparent text-sm font-medium text-[#133A35] outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-[#133A35]">
                    Kata Sandi
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(loginEmail);
                      switchTab('forgot');
                    }}
                    className="text-[11px] font-semibold text-[#287A70] underline"
                  >
                    Lupa kata sandi?
                  </button>
                </div>
                <div className="sketch-input flex items-center gap-2 rounded-xl bg-[#F4FAF8] px-3 py-2.5">
                  <KeyRound className="h-4 w-4 shrink-0 text-[#287A70]" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    autoComplete="current-password"
                    className="w-full bg-transparent text-sm font-medium text-[#133A35] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="text-[#4B635E]"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || googleBusy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:opacity-60"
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
              className="space-y-3 rounded-2xl border border-[#287A70]/12 bg-white p-4 shadow-sm"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#133A35]">
                  Nama Lengkap <span className="text-[#D12C4A]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  autoComplete="name"
                  className="sketch-input w-full rounded-xl bg-[#F4FAF8] px-3 py-2 text-sm font-medium outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#133A35]">
                    Email <span className="text-[#D12C4A]">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="nama@email.com"
                    autoComplete="email"
                    className="sketch-input w-full rounded-xl bg-[#F4FAF8] px-3 py-2 text-sm font-medium outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#133A35]">
                    Nomor Telepon
                  </label>
                  <div className="sketch-input flex items-center gap-1.5 rounded-xl bg-[#F4FAF8] px-3 py-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-[#287A70]" />
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      autoComplete="tel"
                      className="w-full bg-transparent text-sm font-medium outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#133A35]">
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
                    className="sketch-input w-full rounded-xl bg-[#F4FAF8] px-3 py-2 text-sm font-medium outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#133A35]">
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
                    className="sketch-input w-full rounded-xl bg-[#F4FAF8] px-3 py-2 text-sm font-medium outline-none"
                  />
                </div>
              </div>

              <div>
                <p className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-[#133A35]">
                  <MapPin className="h-3.5 w-3.5 text-[#287A70]" />
                  Kota <span className="text-[#D12C4A]">*</span>
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {LOCATION_OPTIONS.map((loc) => (
                    <button
                      key={loc.value}
                      type="button"
                      onClick={() => setRegLocation(loc.value)}
                      className={`rounded-xl border px-3 py-2 text-left transition-all ${
                        regLocation === loc.value
                          ? 'border-[#17675F] bg-[#DDF1EA]/70'
                          : 'border-[#287A70]/15 bg-white hover:bg-[#F4FAF8]'
                      }`}
                    >
                      <span className="font-heading block text-sm font-bold text-[#17675F]">
                        {loc.label}
                      </span>
                      <span className="text-[10px] font-medium text-[#4B635E]">
                        Kalimantan Timur
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#133A35]">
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
                          ? 'border-[#17675F] bg-[#17675F] text-white'
                          : 'border-[#287A70]/15 bg-[#F4FAF8] text-[#133A35] hover:bg-[#DDF1EA]/70'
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
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-105 disabled:opacity-60"
              >
                <UserPlus className="h-4 w-4" />
                {busy ? 'Membuat akun...' : 'Daftar Sekarang'}
              </button>
              <p className="text-center text-[11px] font-medium text-[#4B635E]">
                Tautan verifikasi email akan dikirim otomatis setelah pendaftaran selesai.
              </p>
            </form>
          )}

          {/* TAB LUPA PASSWORD */}
          {tab === 'forgot' && (
            <form
              onSubmit={handleForgotSubmit}
              className="space-y-3 rounded-2xl border border-[#287A70]/12 bg-white p-4 shadow-sm"
            >
              <p className="text-xs font-medium leading-relaxed text-[#4B635E]">
                Masukkan email yang kamu pakai saat mendaftar. Kami akan kirim tautan untuk mengatur ulang kata sandimu.
              </p>
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="nama@email.com"
                className="sketch-input w-full rounded-xl bg-[#F4FAF8] px-3 py-2 text-sm font-medium outline-none"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] w-full rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60"
              >
                {busy ? 'Mengirim tautan...' : 'Kirim Tautan Reset Sandi'}
              </button>
              <button
                type="button"
                onClick={() => switchTab('login')}
                className="w-full py-1 text-center text-xs font-semibold text-[#17675F] underline"
              >
                Kembali ke halaman masuk
              </button>
            </form>
          )}

          {/* Google Sign-In */}
          {tab !== 'forgot' && (
            <div className="space-y-2.5 rounded-2xl border border-[#287A70]/12 bg-[#F6F3E9]/85 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#133A35]">
                  Atau masuk lebih cepat dengan Google
                </p>
                <select
                  value={googleLocation}
                  onChange={(e) => setGoogleLocation(e.target.value as SupportedLocation)}
                  aria-label="Wilayah akun Google"
                  className="rounded-lg border border-[#287A70]/20 bg-white px-2.5 py-1 text-xs font-semibold text-[#17675F] outline-none"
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
                disabled={googleBusy || busy}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#287A70]/18 bg-white py-2.5 text-sm font-semibold text-[#17675F] shadow-sm transition-colors hover:bg-[#E8F6F3] disabled:opacity-60"
              >
                <LogIn className="h-4 w-4 text-[#287A70]" />
                {googleBusy ? 'Membuka login Google...' : 'Lanjutkan dengan Google'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
