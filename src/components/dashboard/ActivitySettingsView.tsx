import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Save,
  ShieldCheck,
  Sliders,
  Sun,
  Trash2,
  Upload,
  User,
} from 'lucide-react';
import { SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';
import {
  apiRequest,
  cancelDeletionRequest,
  fetchDeletionRequest,
  revokeOtherSessions,
  submitDeletionRequest,
  updateMyPreferences,
  type AccountDeletionRequestRecord,
  type ActivityLogRecord,
  type ApiUser,
  type AppPreferences,
  type NotificationPreferences,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  auth,
  changeUserPassword,
  resendVerificationEmail,
} from '../../lib/firebase.ts';
import {
  formatDateTimeId,
  formatLocationLabel,
  getFriendlyAgentStepLabel,
  LOCATION_FILTER_OPTIONS,
  LOCATION_OPTIONS,
  normalizeLocation,
  type SupportedLocation,
  type UserRole,
} from '../../shared/constants.ts';
import { cleanRegionName, type LocationHierarchyValue } from '../../shared/locationUtils.ts';
import { LocationPicker } from '../LocationPicker.tsx';

type SettingsSection = 'profile' | 'security' | 'notifications' | 'preferences' | 'help' | 'account';

interface ActivitySettingsViewProps {
  mode: 'activity' | 'settings';
  session: SessionConfig;
  user: ApiUser;
  refreshTick: number;
  onUserUpdated: (user: ApiUser) => void;
  onLogout?: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const DEFAULT_NOTIF: NotificationPreferences = {
  requests: true,
  approvals: true,
  messages: true,
  statusUpdates: true,
  reminders: true,
  systemInfo: true,
};

const DEFAULT_APP: AppPreferences = {
  language: 'id',
  theme: 'light',
  preferredCategories: ['ITEMS', 'FOOD', 'SERVICE'],
  preferredLocation: 'samarinda',
  profilePrivacy: 'public',
};

const FAQ_ITEMS = [
  {
    q: 'Wilayah mana saja yang dilayani SECOND LIFE?',
    a: 'SECOND LIFE mencakup seluruh 5 provinsi di Pulau Kalimantan (Kalimantan Barat, Kalimantan Tengah, Kalimantan Selatan, Kalimantan Timur, dan Kalimantan Utara) dengan data resmi 56 kabupaten/kota.',
  },
  {
    q: 'Apakah semua barang harus gratis?',
    a: 'Tidak harus. Kamu bisa membagikan barang secara gratis atau menetapkan harga terjangkau. Semua informasi harga ditampilkan jelas di kartu barang.',
  },
  {
    q: 'Bagaimana cara kerja AI Rescue Agent?',
    a: 'Agen mencari barang, menghitung kecocokan, dan menyusun ide pemanfaatan dari database nyata. Jika server belum memiliki API key LLM, agen berjalan jujur dalam mode aturan lokal dan tetap meminta persetujuanmu sebelum menyimpan perubahan apa pun.',
  },
  {
    q: 'Apa bedanya konfirmasi diterima dan konfirmasi pemanfaatan?',
    a: 'Konfirmasi diterima mencatat bahwa serah-terima barang telah selesai. Konfirmasi pemanfaatan adalah langkah terpisah agar pemilik barang mengetahui barangnya benar-benar digunakan kembali, diperbaiki, atau diolah.',
  },
];

function evaluatePasswordStrength(pw: string): { score: number; label: string; color: string } {
  if (!pw) return { score: 0, label: '', color: '#E5E7EB' };
  let score = 0;
  if (pw.length >= 6) score += 1;
  if (pw.length >= 10) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (score <= 1) return { score: 1, label: 'Lemah', color: '#D12C4A' };
  if (score <= 2) return { score: 2, label: 'Cukup', color: '#FDE5EE' };
  if (score <= 3) return { score: 3, label: 'Sedang', color: '#F6F3E9' };
  return { score: Math.min(4, score), label: 'Kuat', color: '#17675F' };
}

export function ActivitySettingsView({
  mode,
  session,
  user,
  refreshTick,
  onUserUpdated,
  onLogout,
  onNotify,
}: ActivitySettingsViewProps) {
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Settings tab navigation
  const [section, setSection] = useState<SettingsSection>('profile');

  // A. Profil Saya
  const [editingProfile, setEditingProfile] = useState(true);
  const [profileForm, setProfileForm] = useState({
    name: user.name,
    username: user.username || '',
    organization: user.organization,
    location: (normalizeLocation(user.location) || 'samarinda') as SupportedLocation,
    provinceId: user.provinceId || '',
    regencyId: user.regencyId || '',
    districtId: user.districtId || '',
    villageId: user.villageId || '',
    role: user.role as UserRole,
    contactPhone: user.contactPhone || '',
    bio: user.bio || '',
    avatarUrl: user.avatarUrl || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // B. Keamanan Akun
  const [resendingVerif, setResendingVerif] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [changingPass, setChangingPass] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  // C & D. Notifikasi & Preferensi
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    ...DEFAULT_NOTIF,
    ...(user.notificationPrefs ?? {}),
  });
  const [appPrefs, setAppPrefs] = useState<AppPreferences>({
    ...DEFAULT_APP,
    ...(user.appPrefs ?? {}),
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  // E. Bantuan & Kontak
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactForm, setContactForm] = useState({
    name: user.name,
    email: user.email,
    organization: user.organization,
    message: '',
  });
  const [sendingContact, setSendingContact] = useState(false);
  const [infoModal, setInfoModal] = useState<'privacy' | 'terms' | 'about' | null>(null);

  // F. Pengelolaan Akun
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [deletionRequest, setDeletionRequest] = useState<AccountDeletionRequestRecord | null>(null);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionModalOpen, setDeletionModalOpen] = useState(false);
  const [deletionBusy, setDeletionBusy] = useState(false);

  const hasPasswordProvider = Boolean(
    auth.currentUser?.providerData.some((p) => p.providerId === 'password'),
  );
  const isVerified = Boolean(user.emailVerified || auth.currentUser?.emailVerified);
  const pwStrength = evaluatePasswordStrength(newPassword);

  useEffect(() => {
    setProfileForm({
      name: user.name,
      username: user.username || '',
      organization: user.organization,
      location: (normalizeLocation(user.location) || 'samarinda') as SupportedLocation,
      provinceId: user.provinceId || '',
      regencyId: user.regencyId || '',
      districtId: user.districtId || '',
      villageId: user.villageId || '',
      role: user.role,
      contactPhone: user.contactPhone || '',
      bio: user.bio || '',
      avatarUrl: user.avatarUrl || '',
    });
    setNotifPrefs({ ...DEFAULT_NOTIF, ...(user.notificationPrefs ?? {}) });
    setAppPrefs({ ...DEFAULT_APP, ...(user.appPrefs ?? {}) });
  }, [user]);

  useEffect(() => {
    if (mode !== 'activity') return;
    setLoading(true);
    apiRequest<{ logs: ActivityLogRecord[] }>(session, '/api/activity-logs')
      .then((res) => setLogs(res.logs))
      .catch((err) => onNotify(err instanceof Error ? err.message : 'Gagal memuat riwayat.', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, session.mode, refreshTick]);

  useEffect(() => {
    if (mode !== 'settings') return;
    fetchDeletionRequest(session)
      .then((res) => setDeletionRequest(res.request))
      .catch(() => undefined);
  }, [mode, session]);

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      onNotify('Gunakan foto berformat JPG, PNG, atau WebP ya.', 'error');
      return;
    }
    if (file.size > 2_000_000) {
      onNotify('Ukuran foto profil maksimal 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfileForm((prev) => ({ ...prev, avatarUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const cleanedUsername = profileForm.username.trim().toLowerCase();
      const res = await apiRequest<{ user: ApiUser }>(session, '/api/me/profile', {
        method: 'PATCH',
        body: {
          name: profileForm.name.trim(),
          username: cleanedUsername ? cleanedUsername : null,
          organization: profileForm.organization.trim(),
          location: profileForm.location,
          provinceId: profileForm.provinceId || null,
          regencyId: profileForm.regencyId || null,
          districtId: profileForm.districtId || null,
          villageId: profileForm.villageId || null,
          role: profileForm.role,
          contactPhone: profileForm.contactPhone.trim(),
          bio: profileForm.bio.trim(),
          avatarUrl: profileForm.avatarUrl,
        },
      });
      onUserUpdated(res.user);
      setEditingProfile(false);
      onNotify('Profil kamu berhasil diperbarui.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async (
    nextNotif: NotificationPreferences = notifPrefs,
    nextApp: AppPreferences = appPrefs,
  ) => {
    setSavingPrefs(true);
    try {
      const res = await updateMyPreferences(session, {
        notificationPrefs: nextNotif,
        appPrefs: nextApp,
      });
      setNotifPrefs(res.notificationPrefs);
      setAppPrefs(res.appPrefs);
      onUserUpdated({
        ...user,
        notificationPrefs: res.notificationPrefs,
        appPrefs: res.appPrefs,
      });
      onNotify(res.message || 'Preferensi disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan preferensi.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerif(true);
    try {
      await resendVerificationEmail();
      onNotify('Tautan verifikasi email sudah dikirim ulang. Cek kotak masuk atau folder spam.', 'success');
    } catch {
      onNotify('Belum bisa mengirim email verifikasi sekarang. Coba sebentar lagi ya.', 'error');
    } finally {
      setResendingVerif(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      onNotify('Kata sandi baru minimal 6 karakter.', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      onNotify('Konfirmasi kata sandi baru belum cocok.', 'error');
      return;
    }
    setChangingPass(true);
    try {
      await changeUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify('Kata sandi berhasil diperbarui.', 'success');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code.includes('wrong-password') || code.includes('invalid-credential')) {
        onNotify('Kata sandi saat ini tidak cocok.', 'error');
      } else {
        onNotify('Gagal mengubah kata sandi. Pastikan kata sandi lamamu benar.', 'error');
      }
    } finally {
      setChangingPass(false);
    }
  };

  const handleRevokeSessions = async () => {
    setRevokingSessions(true);
    try {
      const res = await revokeOtherSessions(session);
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Belum bisa mencabut sesi perangkat lain.', 'error');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleSendContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (contactForm.message.trim().length < 10) {
      onNotify('Tulis pesan minimal 10 karakter ya.', 'error');
      return;
    }
    setSendingContact(true);
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim pesan.');
      setContactForm((prev) => ({ ...prev, message: '' }));
      onNotify(data.message || 'Pesanmu sudah diterima tim SECOND LIFE.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan.', 'error');
    } finally {
      setSendingContact(false);
    }
  };

  const handleSubmitDeletion = async () => {
    setDeletionBusy(true);
    try {
      const res = await submitDeletionRequest(session, deletionReason.trim());
      setDeletionRequest(res.request);
      setDeletionReason('');
      setDeletionModalOpen(false);
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengajukan penghapusan akun.', 'error');
    } finally {
      setDeletionBusy(false);
    }
  };

  const handleCancelDeletion = async () => {
    setDeletionBusy(true);
    try {
      const res = await cancelDeletionRequest(session);
      setDeletionRequest(res.request);
      onNotify(res.message, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membatalkan permintaan.', 'error');
    } finally {
      setDeletionBusy(false);
    }
  };

  if (mode === 'activity') {
    return (
      <div className="mx-auto max-w-6xl space-y-6 pb-12 sl-page-enter">
        <div className="sketch-card rounded-2xl bg-[#F6F3E9] p-5">
          <h1 className="font-heading text-4xl leading-none text-[#133A35]">Aktivitas</h1>
          <p className="mt-1 text-sm font-bold text-[#133A35]/80">
            Catatan langkah dan pembaruan terbaru dari akunmu di SECOND LIFE.
          </p>
        </div>

        <div className="sketch-card overflow-hidden rounded-2xl bg-white">
          {loading ? (
            <div className="p-6">
              <SecondLifeInlineLoader variant="dashboard" />
            </div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-sm font-bold text-[#4D4D46]">
              Belum ada aktivitas yang tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b-[2.5px] border-[#287A70]/18 bg-[#E8F6F3] text-[#133A35]">
                  <tr>
                    <th className="px-4 py-3 font-extrabold">Waktu</th>
                    <th className="px-4 py-3 font-extrabold">Langkah</th>
                    <th className="px-4 py-3 font-extrabold">Keterangan</th>
                    <th className="px-4 py-3 font-extrabold">Oleh</th>
                    <th className="px-4 py-3 font-extrabold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-[#287A70]/12/10">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#E8F6F3]/30">
                      <td className="px-4 py-3 font-bold whitespace-nowrap text-[#4D4D46] tabular-nums">
                        {formatDateTimeId(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-extrabold whitespace-nowrap text-[#133A35]">
                        {getFriendlyAgentStepLabel(log.toolName)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#133A35]">{log.action}</td>
                      <td className="px-4 py-3 font-bold whitespace-nowrap text-[#4D4D46]">
                        {log.actorName || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`rounded-md border border-[#287A70]/18 px-2 py-0.5 text-[10px] font-extrabold ${
                            log.status === 'blocked'
                              ? 'bg-[#F6F3E9]'
                              : log.status === 'error'
                                ? 'bg-[#FDE8EC] text-[#B81D3B]'
                                : 'bg-[#E8F6F3]'
                          }`}
                        >
                          {log.status === 'blocked'
                            ? 'Ditahan'
                            : log.status === 'error'
                              ? 'Kendala'
                              : log.status === 'waiting_approval'
                                ? 'Menunggu'
                                : 'Selesai'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  const SECTIONS: Array<{ id: SettingsSection; label: string; icon: React.FC<{ className?: string }> }> = [
    { id: 'profile', label: 'A. Profil Saya', icon: User },
    { id: 'security', label: 'B. Keamanan Akun', icon: ShieldCheck },
    { id: 'notifications', label: 'C. Notifikasi', icon: Bell },
    { id: 'preferences', label: 'D. Preferensi', icon: Sliders },
    { id: 'help', label: 'E. Bantuan & Info', icon: HelpCircle },
    { id: 'account', label: 'F. Kelola Akun', icon: AlertTriangle },
  ];

  const previewInitials = (profileForm.name || 'SL')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 sl-page-enter">
      <div className="sketch-card rounded-2xl bg-[#FDE5EE] p-5">
        <h1 className="font-heading text-4xl leading-none text-[#133A35]">Pengaturan Akun</h1>
        <p className="mt-1 text-sm font-bold text-[#133A35]/85">
          Kelola profil, keamanan, notifikasi, preferensi tampilan, bantuan, dan status akunmu secara aman.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        {/* Navigasi Bagian Pengaturan */}
        <aside className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const active = section === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setSection(sec.id)}
                className={`sketch-btn flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-extrabold lg:w-full ${
                  active ? 'bg-[#17675F] text-white' : 'bg-white text-[#133A35]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {sec.label}
              </button>
            );
          })}
        </aside>

        {/* Isi Bagian Pengaturan */}
        <div className="space-y-5">
          {/* A. PROFIL SAYA */}
          {section === 'profile' && (
            <div className="grid gap-5 xl:grid-cols-[1fr_280px]">
              <form onSubmit={handleSaveProfile} className="sketch-card space-y-4 rounded-2xl bg-white p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-3xl leading-none text-[#133A35]">Profil Saya</h2>
                  {!editingProfile && (
                    <button
                      type="button"
                      onClick={() => setEditingProfile(true)}
                      className="sketch-btn rounded-xl bg-[#F6F3E9] px-3.5 py-1.5 text-xs font-extrabold"
                    >
                      Edit Profil
                    </button>
                  )}
                </div>

                {/* Foto Profil */}
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-[#287A70]/15 bg-[#E8F6F3]">
                    {profileForm.avatarUrl ? (
                      <img
                        src={profileForm.avatarUrl}
                        alt="Preview avatar"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-heading text-3xl text-[#007365]">{previewInitials}</span>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-2">
                      <label className="sketch-btn inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#F6F3E9] px-3 py-1.5 text-xs font-extrabold">
                        <Upload className="h-3.5 w-3.5" /> Unggah Foto
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handleAvatarUpload}
                          disabled={!editingProfile}
                          className="hidden"
                        />
                      </label>
                      {profileForm.avatarUrl && editingProfile && (
                        <button
                          type="button"
                          onClick={() => setProfileForm((p) => ({ ...p, avatarUrl: '' }))}
                          className="sketch-btn rounded-xl bg-[#FDE8EC] px-3 py-1.5 text-xs font-extrabold text-[#B81D3B]"
                        >
                          Hapus Foto
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] font-semibold text-[#4D4D46]">
                      JPG, PNG, atau WebP (maks. 2 MB).
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-extrabold">Nama Lengkap *</label>
                    <input
                      required
                      disabled={!editingProfile}
                      value={profileForm.name}
                      onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none disabled:opacity-70"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-extrabold">Username (opsional)</label>
                    <input
                      disabled={!editingProfile}
                      placeholder="contoh: sari.kreatif"
                      value={profileForm.username}
                      onChange={(e) => setProfileForm({ ...profileForm, username: e.target.value })}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none disabled:opacity-70"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-extrabold">Email Akun</label>
                    <input
                      readOnly
                      value={user.email}
                      className="sketch-input w-full rounded-xl bg-[#E8F6F3]/40 px-3 py-2 text-sm font-bold text-[#4D4D46] outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-extrabold">
                      Nomor Telepon (opsional &amp; privat)
                    </label>
                    <input
                      disabled={!editingProfile}
                      placeholder="+62 812-xxxx-xxxx"
                      value={profileForm.contactPhone}
                      onChange={(e) => setProfileForm({ ...profileForm, contactPhone: e.target.value })}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none disabled:opacity-70"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-[#287A70]/15 bg-[#F5F5F2] p-3.5">
                  <LocationPicker
                    label="Lokasi Utama (Pulau Kalimantan)"
                    value={{
                      provinceId: profileForm.provinceId,
                      regencyId: profileForm.regencyId,
                      districtId: profileForm.districtId,
                      villageId: profileForm.villageId,
                    }}
                    onChange={(next: LocationHierarchyValue) => {
                      const slug = cleanRegionName(next.regencyName || '')
                        .replace(/^kota\s+/i, '')
                        .replace(/^kabupaten\s+/i, '')
                        .trim()
                        .toLowerCase();
                      setProfileForm((prev) => ({
                        ...prev,
                        provinceId: next.provinceId || '',
                        regencyId: next.regencyId || '',
                        districtId: next.districtId || '',
                        villageId: next.villageId || '',
                        location: slug || next.provinceName || prev.location,
                      }));
                    }}
                    showDistrict
                    showVillage
                    allowAutocomplete
                    disabled={!editingProfile}
                    helperText="Kamu dapat mengubah lokasi utama kapan saja. Area umum saja yang ditampilkan di publik."
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Jenis Peran</label>
                  <select
                    disabled={!editingProfile}
                    value={profileForm.role}
                    onChange={(e) => setProfileForm({ ...profileForm, role: e.target.value as UserRole })}
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none disabled:opacity-70"
                  >
                    <option value="owner">Pemilik barang</option>
                    <option value="seeker">Pencari barang</option>
                    <option value="both">Keduanya</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Komunitas / Usaha (opsional)</label>
                  <input
                    disabled={!editingProfile}
                    value={profileForm.organization}
                    onChange={(e) => setProfileForm({ ...profileForm, organization: e.target.value })}
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none disabled:opacity-70"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-extrabold">Bio Singkat</label>
                    <span className="text-[11px] font-bold text-[#4D4D46]">
                      {profileForm.bio.length}/300
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={300}
                    disabled={!editingProfile}
                    placeholder="Ceritakan minat daur ulang, komunitas, atau kebutuhanmu..."
                    value={profileForm.bio}
                    onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                    className="sketch-input w-full rounded-xl bg-white p-3 text-sm font-semibold outline-none disabled:opacity-70"
                  />
                </div>

                {savingProfile && <SecondLifeInlineLoader variant="save" compact messageOverride="Menyimpan profilmu..." />}

                {editingProfile && (
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="sketch-btn inline-flex items-center gap-2 rounded-xl bg-[#17675F] px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                )}
              </form>

              {/* Preview Profil Langsung */}
              <div className="sketch-card h-fit space-y-3 rounded-2xl bg-[#F6F3E9] p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#133A35]/70">
                  Preview Profil
                </p>
                <div className="flex flex-col items-center rounded-2xl border border-[#287A70]/15 bg-white p-4 text-center">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-[#287A70]/15 bg-[#E8F6F3]">
                    {profileForm.avatarUrl ? (
                      <img
                        src={profileForm.avatarUrl}
                        alt="Preview"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="font-heading text-3xl text-[#007365]">{previewInitials}</span>
                    )}
                  </div>
                  <p className="font-heading mt-2 text-2xl leading-tight text-[#133A35]">
                    {profileForm.name || 'Nama Kamu'}
                  </p>
                  {profileForm.username && (
                    <p className="font-mono text-[11px] font-bold text-[#4D4D46]">
                      @{profileForm.username.toLowerCase()}
                    </p>
                  )}
                  <p className="mt-1 inline-flex items-center gap-1 rounded border border-[#287A70]/18 bg-[#E8F6F3] px-2 py-0.5 text-[11px] font-extrabold">
                    <MapPin className="h-3 w-3 text-[#17675F]" />
                    {formatLocationLabel(profileForm.location)}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-[#4D4D46]">
                    {profileForm.bio || 'Bio singkatmu akan tampil di sini.'}
                  </p>
                </div>
                <p className="text-[11px] font-bold text-[#133A35]/80">
                  Nomor telepon dan email tidak pernah ditampilkan ke publik.
                </p>
              </div>
            </div>
          )}

          {/* B. KEAMANAN AKUN */}
          {section === 'security' && (
            <div className="space-y-5">
              <div className="sketch-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5">
                <div className="flex items-start gap-3">
                  {isVerified ? (
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#17675F]" />
                  ) : (
                    <Mail className="mt-0.5 h-6 w-6 shrink-0 text-[#133A35]" />
                  )}
                  <div>
                    <p className="font-heading text-2xl leading-none text-[#133A35]">
                      {isVerified ? 'Email Terverifikasi' : 'Email Belum Diverifikasi'}
                    </p>
                    <p className="mt-1 text-xs font-bold text-[#4D4D46]">{user.email}</p>
                  </div>
                </div>
                {!isVerified && (
                  <button
                    type="button"
                    disabled={resendingVerif}
                    onClick={handleResendVerification}
                    className="sketch-btn rounded-xl bg-[#F6F3E9] px-4 py-2 text-xs font-extrabold disabled:opacity-60"
                  >
                    {resendingVerif ? 'Mengirim...' : 'Kirim Ulang Verifikasi'}
                  </button>
                )}
              </div>

              <div className="sketch-card space-y-3 rounded-2xl bg-white p-6">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-[#17675F]" />
                  <h2 className="font-heading text-3xl leading-none text-[#133A35]">Ubah Kata Sandi</h2>
                </div>
                {hasPasswordProvider ? (
                  <form onSubmit={handleChangePassword} className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-extrabold">Kata Sandi Saat Ini</label>
                      <div className="relative">
                        <input
                          type={showCurrentPw ? 'text' : 'password'}
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          autoComplete="current-password"
                          className="sketch-input w-full rounded-xl px-3.5 py-2 pr-10 text-sm font-bold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPw((v) => !v)}
                          aria-label="Tampilkan sandi saat ini"
                          className="absolute top-2.5 right-3 text-[#4D4D46]"
                        >
                          {showCurrentPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-extrabold">Kata Sandi Baru</label>
                        <div className="relative">
                          <input
                            type={showNewPw ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            autoComplete="new-password"
                            className="sketch-input w-full rounded-xl px-3.5 py-2 pr-10 text-sm font-bold outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPw((v) => !v)}
                            aria-label="Tampilkan sandi baru"
                            className="absolute top-2.5 right-3 text-[#4D4D46]"
                          >
                            {showNewPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                        {newPassword && (
                          <div className="mt-2 space-y-1">
                            <div className="h-2 w-full overflow-hidden rounded-full border border-[#287A70]/18 bg-white">
                              <div
                                className="h-full transition-all"
                                style={{
                                  width: `${(pwStrength.score / 4) * 100}%`,
                                  backgroundColor: pwStrength.color,
                                }}
                              />
                            </div>
                            <p className="text-[11px] font-bold text-[#4D4D46]">
                              Kekuatan sandi: <span className="text-[#133A35]">{pwStrength.label}</span>
                            </p>
                          </div>
                        )}
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-extrabold">Konfirmasi Sandi Baru</label>
                        <input
                          type={showNewPw ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          autoComplete="new-password"
                          className="sketch-input w-full rounded-xl px-3.5 py-2 text-sm font-bold outline-none"
                        />
                        {confirmNewPassword && confirmNewPassword !== newPassword && (
                          <p className="mt-1 text-[11px] font-bold text-[#B81D3B]">
                            Konfirmasi kata sandi belum cocok.
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={changingPass}
                      className="sketch-btn rounded-xl bg-[#F6F3E9] px-5 py-2 text-xs font-extrabold disabled:opacity-60"
                    >
                      {changingPass ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
                    </button>
                  </form>
                ) : (
                  <p className="text-xs font-bold leading-relaxed text-[#4D4D46]">
                    Akun ini masuk menggunakan Google Sign-In, jadi pengelolaan kata sandi dilakukan langsung melalui keamanan akun Google milikmu.
                  </p>
                )}
              </div>

              <div className="sketch-card space-y-3 rounded-2xl bg-[#E8F6F3] p-5">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#007365]" />
                  <div>
                    <h2 className="font-heading text-2xl leading-none text-[#133A35]">Informasi Sesi Login</h2>
                    <p className="mt-1 text-xs font-bold text-[#4D4D46]">
                      Terakhir aktif: {user.lastLoginAt ? formatDateTimeId(user.lastLoginAt) : 'Sesi aktif saat ini'}. Token login diverifikasi aman oleh server pada setiap permintaan.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={revokingSessions}
                    onClick={handleRevokeSessions}
                    className="sketch-btn rounded-xl bg-white px-4 py-2 text-xs font-extrabold disabled:opacity-60"
                  >
                    {revokingSessions ? 'Memproses...' : 'Akhiri Sesi Perangkat Lain'}
                  </button>
                  {onLogout && (
                    <button
                      type="button"
                      onClick={() => setLogoutConfirmOpen(true)}
                      className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FDE8EC] px-4 py-2 text-xs font-extrabold text-[#B81D3B]"
                    >
                      <LogOut className="h-4 w-4" /> Keluar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* C. NOTIFIKASI */}
          {section === 'notifications' && (
            <div className="sketch-card space-y-4 rounded-2xl bg-white p-6">
              <div>
                <h2 className="font-heading text-3xl leading-none text-[#133A35]">Preferensi Notifikasi</h2>
                <p className="mt-1 text-xs font-bold text-[#4D4D46]">
                  Pengaturan ini tersimpan di database dan menentukan notifikasi baru yang dikirim ke akunmu.
                </p>
              </div>
              <div className="divide-y-2 divide-[#287A70]/12/10">
                {[
                  { key: 'requests' as const, label: 'Permintaan Masuk', desc: 'Saat seseorang meminta barang yang kamu tawarkan.' },
                  { key: 'approvals' as const, label: 'Persetujuan & Konfirmasi', desc: 'Saat permintaan disetujui atau butuh konfirmasi ulang.' },
                  { key: 'messages' as const, label: 'Pesan Baru', desc: 'Saat ada balasan obrolan dari pemilik atau pemohon.' },
                  { key: 'statusUpdates' as const, label: 'Pembaruan Status', desc: 'Saat status barang, serah-terima, atau pemanfaatan berubah.' },
                  { key: 'reminders' as const, label: 'Pengingat', desc: 'Pengingat lembut untuk konfirmasi penerimaan & pemanfaatan.' },
                  { key: 'systemInfo' as const, label: 'Info Sistem & Keamanan', desc: 'Pemberitahuan penting terkait akun dan kebijakan layanan.' },
                ].map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-center justify-between gap-4 py-3">
                    <div>
                      <p className="text-sm font-extrabold text-[#133A35]">{item.label}</p>
                      <p className="text-xs font-semibold text-[#4D4D46]">{item.desc}</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={notifPrefs[item.key]}
                      onChange={(e) => setNotifPrefs((p) => ({ ...p, [item.key]: e.target.checked }))}
                      className="h-5 w-5 accent-[#17675F]"
                    />
                  </label>
                ))}
              </div>
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => handleSavePreferences(notifPrefs, appPrefs)}
                className="sketch-btn inline-flex items-center gap-2 rounded-xl bg-[#17675F] px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingPrefs ? 'Menyimpan...' : 'Simpan Pengaturan Notifikasi'}
              </button>
            </div>
          )}

          {/* D. PREFERENSI APLIKASI */}
          {section === 'preferences' && (
            <div className="sketch-card space-y-5 rounded-2xl bg-white p-6">
              <h2 className="font-heading text-3xl leading-none text-[#133A35]">Preferensi Aplikasi</h2>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-extrabold">Bahasa Utama</label>
                  <select
                    value={appPrefs.language}
                    onChange={(e) =>
                      setAppPrefs((p) => ({ ...p, language: e.target.value as 'id' | 'en' }))
                    }
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                  >
                    <option value="id">Bahasa Indonesia (Bawaan)</option>
                    <option value="en">English (Label dasar)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Wilayah Favorit Pencarian</label>
                  <select
                    value={appPrefs.preferredLocation}
                    onChange={(e) =>
                      setAppPrefs((p) => ({
                        ...p,
                        preferredLocation: e.target.value,
                      }))
                    }
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                  >
                    <optgroup label="Cakupan Pulau & Provinsi">
                      {LOCATION_FILTER_OPTIONS.map((loc) => (
                        <option key={loc.value} value={loc.value}>
                          {loc.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Kota Utama Kalimantan">
                      {LOCATION_OPTIONS.map((loc) => (
                        <option key={loc.value} value={loc.value}>
                          {loc.fullLabel}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-extrabold">Tema Tampilan</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { value: 'light' as const, label: 'Mode Terang (Scrapbook)', icon: Sun },
                    { value: 'dark' as const, label: 'Mode Gelap Nyaman', icon: Moon },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const active = appPrefs.theme === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAppPrefs((p) => ({ ...p, theme: opt.value }))}
                        className={`sketch-btn flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold ${
                          active ? 'bg-[#F6F3E9] text-[#133A35]' : 'bg-white text-[#133A35]'
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-extrabold">Kategori Favorit</p>
                <div className="flex flex-wrap gap-2">
                  {(['ITEMS', 'FOOD', 'SERVICE'] as const).map((cat) => {
                    const checked = appPrefs.preferredCategories.includes(cat);
                    return (
                      <label
                        key={cat}
                        className={`sketch-btn inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold ${
                          checked ? 'bg-[#E8F6F3]' : 'bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...appPrefs.preferredCategories, cat]))
                              : appPrefs.preferredCategories.filter((x) => x !== cat);
                            if (next.length === 0) return;
                            setAppPrefs((p) => ({ ...p, preferredCategories: next }));
                          }}
                          className="accent-[#17675F]"
                        />
                        {cat}
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-extrabold">Privasi Profil Publik</p>
                <div className="space-y-2">
                  {[
                    { value: 'public' as const, label: 'Publik', desc: 'Nama, username, bio, dan kota dapat dilihat komunitas.' },
                    { value: 'community' as const, label: 'Terbatas Komunitas', desc: 'Nama dan kota terlihat, username & bio disembunyikan.' },
                    { value: 'private' as const, label: 'Privat', desc: 'Identitas ditampilkan ringkas sebagai Pengguna SECOND LIFE.' },
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#287A70]/15/20 bg-[#E8F6F3]/25 p-3"
                    >
                      <input
                        type="radio"
                        name="privacy"
                        checked={appPrefs.profilePrivacy === opt.value}
                        onChange={() => setAppPrefs((p) => ({ ...p, profilePrivacy: opt.value }))}
                        className="mt-0.5 accent-[#17675F]"
                      />
                      <div>
                        <p className="text-xs font-extrabold text-[#133A35]">{opt.label}</p>
                        <p className="text-[11px] font-semibold text-[#4D4D46]">{opt.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => handleSavePreferences(notifPrefs, appPrefs)}
                className="sketch-btn inline-flex items-center gap-2 rounded-xl bg-[#17675F] px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingPrefs ? 'Menyimpan...' : 'Simpan Preferensi'}
              </button>
            </div>
          )}

          {/* E. BANTUAN & INFORMASI */}
          {section === 'help' && (
            <div className="space-y-5">
              <div className="sketch-card space-y-3 rounded-2xl bg-white p-6">
                <h2 className="font-heading text-3xl leading-none text-[#133A35]">Pusat Bantuan &amp; FAQ</h2>
                <div className="space-y-2">
                  {FAQ_ITEMS.map((item, idx) => (
                    <div key={item.q} className="overflow-hidden rounded-xl border border-[#287A70]/15">
                      <button
                        type="button"
                        onClick={() => setOpenFaq((prev) => (prev === idx ? null : idx))}
                        className="flex w-full items-center justify-between gap-2 bg-[#E8F6F3]/55 px-4 py-3 text-left text-xs font-extrabold text-[#133A35]"
                      >
                        <span>{item.q}</span>
                        {openFaq === idx ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
                      </button>
                      {openFaq === idx && (
                        <div className="bg-white px-4 py-3 text-xs font-semibold leading-relaxed text-[#4D4D46]">
                          {item.a}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setInfoModal('privacy')}
                    className="sketch-btn rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold"
                  >
                    Kebijakan Privasi
                  </button>
                  <button
                    type="button"
                    onClick={() => setInfoModal('terms')}
                    className="sketch-btn rounded-xl bg-white px-3.5 py-2 text-xs font-extrabold"
                  >
                    Syarat &amp; Ketentuan
                  </button>
                  <button
                    type="button"
                    onClick={() => setInfoModal('about')}
                    className="sketch-btn rounded-xl bg-[#F6F3E9] px-3.5 py-2 text-xs font-extrabold"
                  >
                    Tentang SECOND LIFE (v1.0.0)
                  </button>
                </div>
              </div>

              <form onSubmit={handleSendContact} className="sketch-card space-y-3 rounded-2xl bg-white p-6">
                <h2 className="font-heading text-3xl leading-none text-[#133A35]">Hubungi Tim SECOND LIFE</h2>
                <p className="text-xs font-semibold text-[#4D4D46]">
                  Pesanmu tersimpan langsung di database untuk ditinjau tim pengelola.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    required
                    placeholder="Nama"
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    className="sketch-input rounded-xl px-3 py-2 text-sm font-bold outline-none"
                  />
                  <input
                    required
                    type="email"
                    placeholder="Email"
                    value={contactForm.email}
                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                    className="sketch-input rounded-xl px-3 py-2 text-sm font-bold outline-none"
                  />
                </div>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  placeholder="Tulis pertanyaan, masukan, atau kendala yang kamu alami..."
                  value={contactForm.message}
                  onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  className="sketch-input w-full rounded-xl p-3 text-sm font-semibold outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingContact}
                  className="sketch-btn rounded-xl bg-[#17675F] px-5 py-2 text-xs font-extrabold text-white disabled:opacity-60"
                >
                  {sendingContact ? 'Mengirim...' : 'Kirim Pesan'}
                </button>
              </form>
            </div>
          )}

          {/* F. PENGELOLAAN AKUN */}
          {section === 'account' && (
            <div className="space-y-5">
              <div className="sketch-card flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-6">
                <div>
                  <h2 className="font-heading text-3xl leading-none text-[#133A35]">Keluar dari Akun</h2>
                  <p className="mt-1 text-xs font-bold text-[#4D4D46]">
                    Akhiri sesi login di perangkat ini. Data barang dan riwayatmu tetap tersimpan aman.
                  </p>
                </div>
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => setLogoutConfirmOpen(true)}
                    className="sketch-btn inline-flex items-center gap-1.5 rounded-xl bg-[#F6F3E9] px-4 py-2 text-xs font-extrabold"
                  >
                    <LogOut className="h-4 w-4" /> Keluar
                  </button>
                )}
              </div>

              <div className="sketch-card space-y-4 rounded-2xl bg-[#FDE8EC] p-6">
                <div className="flex items-start gap-2.5">
                  <Trash2 className="mt-0.5 h-5 w-5 shrink-0 text-[#B81D3B]" />
                  <div>
                    <h2 className="font-heading text-3xl leading-none text-[#B81D3B]">
                      Pengajuan Penghapusan Akun
                    </h2>
                    <p className="mt-1 text-xs font-bold text-[#B81D3B]/90">
                      Jika disetujui admin, akun akan dinonaktifkan dan listing aktifmu tidak lagi ditampilkan. Pengajuan masih bisa dibatalkan selama berstatus Menunggu.
                    </p>
                  </div>
                </div>

                {deletionRequest && deletionRequest.status === 'pending' ? (
                  <div className="space-y-3 rounded-xl border border-[#287A70]/15 bg-white p-4">
                    <p className="text-xs font-extrabold text-[#133A35]">
                      Status: Menunggu Peninjauan Admin
                    </p>
                    <p className="text-xs font-semibold text-[#4D4D46]">
                      Alasan: {deletionRequest.reason}
                    </p>
                    <button
                      type="button"
                      disabled={deletionBusy}
                      onClick={handleCancelDeletion}
                      className="sketch-btn rounded-xl bg-[#E8F6F3] px-4 py-2 text-xs font-extrabold disabled:opacity-60"
                    >
                      {deletionBusy ? 'Membatalkan...' : 'Batalkan Pengajuan'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDeletionModalOpen(true)}
                    className="sketch-btn rounded-xl bg-[#D12C4A] px-4 py-2 text-xs font-extrabold text-white"
                  >
                    Ajukan Penghapusan Akun
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal Konfirmasi Logout */}
      {logoutConfirmOpen && onLogout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#133A35]/45 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true">
          <div className="sketch-card w-full max-w-sm space-y-4 rounded-2xl bg-white p-5">
            <h3 className="font-heading text-3xl text-[#133A35]">Yakin ingin keluar?</h3>
            <p className="text-xs font-semibold text-[#4D4D46]">
              Kamu perlu masuk kembali nanti untuk mengelola barang, pesan, dan permintaanmu.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="sketch-btn rounded-xl bg-white px-4 py-2 text-xs font-extrabold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setLogoutConfirmOpen(false);
                  await onLogout();
                }}
                className="sketch-btn rounded-xl bg-[#D12C4A] px-4 py-2 text-xs font-extrabold text-white"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Akun */}
      {deletionModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#133A35]/45 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true">
          <div className="sketch-card w-full max-w-md space-y-4 rounded-2xl bg-white p-5">
            <h3 className="font-heading text-3xl text-[#B81D3B]">Konfirmasi Pengajuan Hapus Akun</h3>
            <p className="text-xs font-bold text-[#4D4D46]">
              Tindakan ini akan mengirim permintaan penonaktifan akun ke admin SECOND LIFE. Kamu masih dapat membatalkannya selama belum diproses.
            </p>
            <textarea
              rows={3}
              required
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              placeholder="Tulis alasan singkat (minimal 5 karakter)..."
              className="sketch-input w-full rounded-xl p-3 text-sm font-semibold outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletionModalOpen(false)}
                className="sketch-btn rounded-xl bg-white px-4 py-2 text-xs font-extrabold"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletionBusy || deletionReason.trim().length < 5}
                onClick={handleSubmitDeletion}
                className="sketch-btn rounded-xl bg-[#D12C4A] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {deletionBusy ? 'Mengirim...' : 'Kirim Pengajuan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Informasi Kebijakan / Syarat / Tentang */}
      {infoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#133A35]/45 p-4 backdrop-blur-[2px]" role="dialog" aria-modal="true">
          <div className="sketch-card w-full max-w-lg space-y-3 rounded-2xl bg-white p-6">
            <h3 className="font-heading text-3xl text-[#133A35]">
              {infoModal === 'privacy'
                ? 'Kebijakan Privasi'
                : infoModal === 'terms'
                  ? 'Syarat & Ketentuan'
                  : 'Tentang SECOND LIFE'}
            </h3>
            <p className="text-xs font-semibold leading-relaxed text-[#4D4D46]">
              {infoModal === 'privacy'
                ? 'SECOND LIFE menjaga kerahasiaan email dan nomor teleponmu. Kontak pribadi hanya dibuka setelah kedua pihak menyetujui permintaan. Kamu dapat mengatur visibilitas profil publik pada tab Preferensi.'
                : infoModal === 'terms'
                  ? 'Pengguna wajib membagikan informasi barang, makanan, atau jasa secara jujur, aman, dan berlokasi di Samarinda atau Balikpapan. Makanan layak konsumsi harus dipisahkan jelas dari bahan kompos/organik.'
                  : 'SECOND LIFE v1.0.0 adalah platform komunitas penyelamatan barang, bahan, makanan berlebih, dan jasa perbaikan untuk wilayah Samarinda & Balikpapan, dikembangkan untuk Tech League 2026.'}
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="sketch-btn rounded-xl bg-[#F6F3E9] px-4 py-2 text-xs font-extrabold"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
