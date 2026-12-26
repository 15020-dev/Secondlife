import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
} from 'lucide-react';
import type {
  ApiUser,
  AppPreferences,
  NotificationPreferences,
} from '../../../lib/api.ts';
import {
  formatDateByPreference,
  formatLocationLabel,
  type DateFormatPreference,
} from '../../../shared/constants.ts';
import { ChapterHeader, EditorialSwitch, SETTINGS_CHAPTERS } from './SettingsShared.tsx';

interface NotificationsSectionProps {
  notifPrefs: NotificationPreferences;
  setNotifPrefs: React.Dispatch<React.SetStateAction<NotificationPreferences>>;
  savingPrefs: boolean;
  onSavePreferences: (nextNotif?: NotificationPreferences) => void;
}

export function NotificationsSection({
  notifPrefs,
  setNotifPrefs,
  savingPrefs,
  onSavePreferences,
}: NotificationsSectionProps) {
  const chapter = SETTINGS_CHAPTERS[3];

  const applyPreset = (mode: 'all' | 'essential') => {
    const next: NotificationPreferences =
      mode === 'all'
        ? {
            requests: true,
            approvals: true,
            messages: true,
            statusUpdates: true,
            reminders: true,
            systemInfo: true,
            materialRecommendations: true,
            newSupplier: true,
            stockUpdates: true,
            aiRecommendations: true,
          }
        : {
            requests: true,
            approvals: true,
            messages: true,
            statusUpdates: true,
            reminders: false,
            systemInfo: true,
            materialRecommendations: false,
            newSupplier: false,
            stockUpdates: false,
            aiRecommendations: false,
          };
    setNotifPrefs(next);
  };

  return (
    <section className="space-y-8">
      <ChapterHeader
        chapter={chapter}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyPreset('essential')}
              className="rounded-full border border-[#064E3B]/20 px-3.5 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:border-[#047857] dark:border-[#A7F3D0]/20 dark:text-[#EAF4F1]"
            >
              Fokus Transaksi
            </button>
            <button
              type="button"
              onClick={() => applyPreset('all')}
              className="rounded-full border border-[#064E3B]/20 px-3.5 py-2 text-xs font-semibold text-[#172B25] transition-colors hover:border-[#047857] dark:border-[#A7F3D0]/20 dark:text-[#EAF4F1]"
            >
              Aktifkan Semua
            </button>
            <button
              type="button"
              disabled={savingPrefs}
              onClick={() => onSavePreferences(notifPrefs)}
              className="inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857]"
            >
              <Save className="h-3.5 w-3.5" />
              {savingPrefs ? 'Menyimpan...' : 'Simpan Sinyal'}
            </button>
          </div>
        }
      />

      {/* Asymmetric Priority Grouping */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Tier 1: Urgent Transaction & Request Responses (5 cols, Dark Editorial Anchor) */}
        <div className="rounded-[26px] bg-[#FAF8F2] p-6 sm:p-7 lg:col-span-5 dark:bg-[#102B23]">
          <div className="border-b border-[#064E3B]/14 pb-4 dark:border-[#A7F3D0]/14">
            <span className="font-mono text-[11px] font-semibold text-[#047857] uppercase dark:text-[#6EE7B7]">
              Prioritas Tinggi · Interaksi Langsung
            </span>
            <h3 className="font-serif-editorial mt-1.5 text-2xl font-semibold text-[#064E3B] dark:text-white">
              Permintaan &amp; Respons
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              Kabar krusial agar permintaan material, persetujuan, dan obrolan komunitas tidak terlewat.
            </p>
          </div>

          <div className="divide-y divide-[#064E3B]/12 pt-2 dark:divide-[#A7F3D0]/12">
            <EditorialSwitch
              checked={notifPrefs.requests}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, requests: v }))}
              label="Permintaan Material Masuk"
              description="Notifikasi langsung saat anggota meminta material atau jasa yang kamu tawarkan."
            />
            <EditorialSwitch
              checked={notifPrefs.approvals}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, approvals: v }))}
              label="Respons & Persetujuan"
              description="Saat permintaanmu diterima, disiapkan untuk serah-terima, atau butuh konfirmasi."
            />
            <EditorialSwitch
              checked={notifPrefs.messages}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, messages: v }))}
              label="Pesan Obrolan Komunitas"
              description="Balasan percakapan dari pemilik material maupun pencari barang."
            />
          </div>
        </div>

        {/* Tier 2: Material Recommendations, Suppliers, Stock, AI & System (7 cols, Hairline Editorial List) */}
        <div className="space-y-6 lg:col-span-7">
          <div className="border-b border-[#064E3B]/14 pb-3 dark:border-[#A7F3D0]/14">
            <span className="font-mono text-[11px] font-semibold text-[#3F5951] uppercase dark:text-[#9BBDB3]">
              Sinyal Sekunder · Pemantauan Ekosistem
            </span>
            <h3 className="font-serif-editorial mt-1 text-2xl font-semibold text-[#172B25] dark:text-white">
              Rekomendasi, Pemasok &amp; Sistem
            </h3>
          </div>

          <div className="divide-y divide-[#064E3B]/12 dark:divide-[#A7F3D0]/12">
            <EditorialSwitch
              checked={notifPrefs.materialRecommendations ?? true}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, materialRecommendations: v }))}
              label="Rekomendasi Material Baru"
              description="Material baru yang selaras dengan kategori favorit dan wilayah pilihanmu."
            />
            <EditorialSwitch
              checked={notifPrefs.newSupplier ?? true}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, newSupplier: v }))}
              label="Pemasok & Mitra Baru"
              description="Pemberitahuan ketika penjahit, studio, atau mitra pengolahan baru bergabung di sekitar wilayahmu."
            />
            <EditorialSwitch
              checked={(notifPrefs.stockUpdates ?? true) && notifPrefs.statusUpdates}
              onChange={(v) =>
                setNotifPrefs((p) => ({ ...p, stockUpdates: v, statusUpdates: v }))
              }
              label="Pembaruan Stok & Status Penyaluran"
              description="Perubahan jumlah stok material yang kamu simpan serta progres pengiriman."
            />
            <EditorialSwitch
              checked={notifPrefs.aiRecommendations ?? true}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, aiRecommendations: v }))}
              label="Rekomendasi AI Rescue Agent"
              description="Saran kecocokan bahan dan penggabungan stok mikro untuk kebutuhanmu."
            />
            <EditorialSwitch
              checked={notifPrefs.reminders}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, reminders: v }))}
              label="Pengingat Pemanfaatan"
              description="Pengingat lembut untuk mengonfirmasi barang diterima dan laporan pemanfaatan."
            />
            <EditorialSwitch
              checked={notifPrefs.systemInfo}
              onChange={(v) => setNotifPrefs((p) => ({ ...p, systemInfo: v }))}
              label="Pemberitahuan Sistem & Keamanan"
              description="Informasi penting terkait pembaruan akun, verifikasi, dan kebijakan keamanan."
            />
          </div>
        </div>
      </div>
    </section>
  );
}

interface SecurityPrivacySectionProps {
  user: ApiUser;
  appPrefs: AppPreferences;
  setAppPrefs: React.Dispatch<React.SetStateAction<AppPreferences>>;
  savingPrefs: boolean;
  onSavePrivacy: (nextPrivacy: AppPreferences['profilePrivacy']) => void;
  isVerified: boolean;
  hasPasswordProvider: boolean;
  resendingVerif: boolean;
  onResendVerification: () => void;
  currentPassword: string;
  setCurrentPassword: (v: string) => void;
  newPassword: string;
  setNewPassword: (v: string) => void;
  confirmNewPassword: string;
  setConfirmNewPassword: (v: string) => void;
  changingPass: boolean;
  onChangePassword: (e: React.FormEvent) => void;
  revokingSessions: boolean;
  onRevokeSessions: () => Promise<void>;
  dateFormat: DateFormatPreference;
  language: 'id' | 'en';
}

function evaluatePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: '#E5E7EB' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score: 1, label: 'Lemah', color: '#D12C4A' };
  if (score <= 2) return { score: 2, label: 'Cukup', color: '#D97706' };
  if (score <= 3) return { score: 3, label: 'Sedang', color: '#047857' };
  return { score: Math.min(4, score), label: 'Kuat', color: '#064E3B' };
}

export function SecurityPrivacySection({
  user,
  appPrefs,
  setAppPrefs,
  savingPrefs,
  onSavePrivacy,
  isVerified,
  hasPasswordProvider,
  resendingVerif,
  onResendVerification,
  currentPassword,
  setCurrentPassword,
  newPassword,
  setNewPassword,
  confirmNewPassword,
  setConfirmNewPassword,
  changingPass,
  onChangePassword,
  revokingSessions,
  onRevokeSessions,
  dateFormat,
  language,
}: SecurityPrivacySectionProps) {
  const chapter = SETTINGS_CHAPTERS[4];
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [revokeModalOpen, setRevokeModalOpen] = useState(false);
  const pwStrength = evaluatePasswordStrength(newPassword);

  const privacyLabel =
    appPrefs.profilePrivacy === 'public'
      ? {
          title: user.name,
          sub: user.username ? `@${user.username}` : formatLocationLabel(user.location),
          detail: user.bio || 'Bio singkat terlihat di profil publik.',
        }
      : appPrefs.profilePrivacy === 'community'
        ? {
            title: user.name,
            sub: formatLocationLabel(user.location),
            detail: 'Username dan bio disembunyikan dari publik.',
          }
        : {
            title: 'Pengguna SECOND LIFE',
            sub: 'Lokasi umum Kalimantan',
            detail: 'Identitas lengkap dan bio dirahasiakan.',
          };

  return (
    <section className="space-y-8">
      <ChapterHeader chapter={chapter} />

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Verification Status & Public Profile Privacy (6 cols) */}
        <div className="space-y-7 lg:col-span-6">
          {/* Email Verification */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#064E3B]/14 pb-6 dark:border-[#A7F3D0]/14">
            <div className="flex items-start gap-3">
              {isVerified ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
              ) : (
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#D97706]" />
              )}
              <div>
                <p className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                  {isVerified ? 'Alamat Email Terverifikasi' : 'Email Belum Diverifikasi'}
                </p>
                <p className="mt-0.5 font-mono text-xs text-[#3F5951] dark:text-[#9BBDB3]">
                  {user.email}
                </p>
              </div>
            </div>
            {!isVerified && (
              <button
                type="button"
                disabled={resendingVerif}
                onClick={onResendVerification}
                className="rounded-full border border-[#064E3B]/20 px-4 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white disabled:opacity-60 dark:border-[#A7F3D0]/25 dark:text-[#A7F3D0]"
              >
                {resendingVerif ? 'Mengirim...' : 'Kirim Ulang Tautan'}
              </button>
            )}
          </div>

          {/* Public Profile Privacy Selector */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                Privasi Profil Publik
              </h3>
              {savingPrefs && (
                <span className="text-[11px] font-medium text-[#047857] dark:text-[#6EE7B7]">
                  Menyimpan...
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {[
                {
                  value: 'public' as const,
                  label: 'Publik',
                  desc: 'Nama, username, bio, dan kota/kabupaten dapat dilihat komunitas.',
                },
                {
                  value: 'community' as const,
                  label: 'Terbatas Komunitas',
                  desc: 'Nama dan kota terlihat, sementara username dan bio disembunyikan.',
                },
                {
                  value: 'private' as const,
                  label: 'Privat',
                  desc: 'Identitas ditampilkan ringkas sebagai Pengguna SECOND LIFE.',
                },
              ].map((opt) => {
                const active = appPrefs.profilePrivacy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={savingPrefs}
                    onClick={() => {
                      setAppPrefs((p) => ({ ...p, profilePrivacy: opt.value }));
                      onSavePrivacy(opt.value);
                    }}
                    className={`flex w-full items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#ECFDF5] text-[#064E3B] dark:border-[#6EE7B7] dark:bg-[#123128] dark:text-[#ECFDF5]'
                        : 'border-[#064E3B]/14 bg-white text-[#172B25] hover:border-[#047857]/40 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold">{opt.label}</p>
                      <p className="mt-1 text-xs opacity-80">{opt.desc}</p>
                    </div>
                    <span
                      className={`mt-0.5 h-4 w-4 shrink-0 rounded-full border-2 ${
                        active
                          ? 'border-[#064E3B] bg-[#064E3B] dark:border-[#6EE7B7] dark:bg-[#6EE7B7]'
                          : 'border-[#064E3B]/25 dark:border-[#A7F3D0]/25'
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Live What Others See */}
            <div className="rounded-2xl bg-[#FAF8F2] p-4 dark:bg-[#102B23]">
              <p className="font-mono text-[11px] tracking-wider text-[#047857] uppercase dark:text-[#6EE7B7]">
                Yang Terlihat oleh Pengguna Lain
              </p>
              <p className="font-serif-editorial mt-1.5 text-xl font-semibold text-[#172B25] dark:text-white">
                {privacyLabel.title}
              </p>
              <p className="text-xs text-[#3F5951] dark:text-[#B4CDC6]">
                {privacyLabel.sub} · {privacyLabel.detail}
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Password Change & Active Sessions (6 cols) */}
        <div className="space-y-7 lg:col-span-6">
          <div className="rounded-[24px] border border-[#064E3B]/14 bg-white p-6 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
            <div className="mb-4 flex items-center gap-2.5">
              <KeyRound className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
              <h3 className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                Kata Sandi &amp; Autentikasi
              </h3>
            </div>

            {hasPasswordProvider ? (
              <form onSubmit={onChangePassword} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                    Kata Sandi Saat Ini
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPw ? 'text' : 'password'}
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] px-3.5 py-2.5 pr-10 text-sm font-medium outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPw((v) => !v)}
                      aria-label="Tampilkan sandi saat ini"
                      className="absolute top-3 right-3 text-[#3F5951] dark:text-[#9BBDB3]"
                    >
                      {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                      Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPw ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        className="w-full rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] px-3.5 py-2.5 pr-10 text-sm font-medium outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPw((v) => !v)}
                        aria-label="Tampilkan sandi baru"
                        className="absolute top-3 right-3 text-[#3F5951] dark:text-[#9BBDB3]"
                      >
                        {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                      Konfirmasi Sandi Baru
                    </label>
                    <input
                      type={showNewPw ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
                    />
                  </div>
                </div>

                {newPassword && (
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E8EEEA] dark:bg-[#112C24]">
                      <div
                        className="h-full transition-all duration-200"
                        style={{
                          width: `${(pwStrength.score / 4) * 100}%`,
                          backgroundColor: pwStrength.color,
                        }}
                      />
                    </div>
                    <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#9BBDB3]">
                      Kekuatan sandi: <span className="font-semibold text-[#172B25] dark:text-white">{pwStrength.label}</span>
                    </p>
                  </div>
                )}

                {confirmNewPassword && confirmNewPassword !== newPassword && (
                  <p className="text-xs font-semibold text-[#D12C4A]">
                    Konfirmasi kata sandi baru belum cocok.
                  </p>
                )}

                <button
                  type="submit"
                  disabled={changingPass}
                  className="rounded-full bg-[#064E3B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857]"
                >
                  {changingPass ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
                </button>
              </form>
            ) : (
              <p className="text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                Akun ini terhubung melalui Google Sign-In. Perubahan kata sandi dan autentikasi dua faktor dikelola langsung melalui Pengaturan Akun Google milikmu.
              </p>
            )}
          </div>

          {/* Active Session Control */}
          <div className="sl-dark-forest-panel rounded-[24px] p-6 text-white">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#6EE7B7]" />
              <div className="space-y-2">
                <h3 className="text-sm font-semibold">Sesi Perangkat Aktif</h3>
                <p className="text-xs leading-relaxed text-[#D1FAE5]/85">
                  Terakhir tercatat masuk pada{' '}
                  <span className="font-mono font-medium text-white tabular-nums">
                    {user.lastLoginAt
                      ? formatDateByPreference(user.lastLoginAt, dateFormat, language)
                      : 'Sesi aktif saat ini'}
                  </span>
                  . Setiap permintaan API memverifikasi token Firebase ID langsung di server.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={revokingSessions}
                onClick={() => setRevokeModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-full bg-white/14 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/24 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                {revokingSessions ? 'Memproses...' : 'Akhiri Sesi Perangkat Lain'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation modal for sensitive action: Revoke other sessions */}
      {revokeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md space-y-4 rounded-[24px] border border-[#064E3B]/15 bg-white p-6 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]">
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
              Akhiri sesi di perangkat lain?
            </h3>
            <p className="text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              Token refresh di perangkat lain akan dicabut oleh server sehingga perangkat lain diminta masuk ulang. Sesi perangkat ini tetap dipertahankan.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRevokeModalOpen(false)}
                className="rounded-full border border-[#064E3B]/20 px-4 py-2 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/20 dark:text-[#EAF4F1]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={revokingSessions}
                onClick={async () => {
                  setRevokeModalOpen(false);
                  await onRevokeSessions();
                }}
                className="rounded-full bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white hover:bg-[#047857] disabled:opacity-50"
              >
                Ya, Akhiri Sesi Lain
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
