import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ContextualSkeleton } from '../SecondLifeLoader.tsx';
import { SL_EASE } from '../MotionPrimitives.tsx';
import {
  apiRequest,
  cancelDeletionRequest,
  clearMySavedLocation,
  fetchDeletionRequest,
  resolveApiUrl,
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
  normalizeLocation,
  type DateFormatPreference,
  type SupportedLocation,
  type UserRole,
} from '../../shared/constants.ts';
import {
  ChapterPager,
  SETTINGS_CHAPTERS,
  type SettingsChapterId,
} from './settings/SettingsShared.tsx';
import {
  IdentitySection,
  PersonalizationSection,
  type ProfileFormState,
} from './settings/IdentityAndPersonalization.tsx';
import { AppearanceStudioSection } from './settings/AppearanceStudioSection.tsx';
import {
  NotificationsSection,
  SecurityPrivacySection,
} from './settings/NotificationsAndSecuritySections.tsx';
import {
  AccessibilityHelpSection,
  AccountManagementSection,
  LocationChapterSection,
} from './settings/LocationAccessAccountSections.tsx';

interface ActivitySettingsViewProps {
  mode: 'activity' | 'settings';
  session: SessionConfig;
  user: ApiUser;
  refreshTick: number;
  onUserUpdated: (user: ApiUser) => void;
  onLogout?: () => Promise<void>;
  onReplayIntro?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

const DEFAULT_NOTIF: NotificationPreferences = {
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
};

const DEFAULT_APP: AppPreferences = {
  language: 'id',
  theme: 'light',
  dateFormat: 'id_long',
  interfaceDensity: 'comfortable',
  preferredCategories: ['ITEMS', 'FOOD', 'SERVICE'],
  preferredLocation: 'indonesia',
  autoLocationEnabled: false,
  profilePrivacy: 'public',
  accessibility: {
    reducedMotion: false,
    highContrast: false,
    largeText: false,
    strongFocus: false,
  },
};

export function ActivitySettingsView({
  mode,
  session,
  user,
  refreshTick,
  onUserUpdated,
  onLogout,
  onReplayIntro,
  onNotify,
}: ActivitySettingsViewProps) {
  const prefersReduced = useReducedMotion();
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(false);

  // Editorial chapter navigation (01-08)
  const [activeChapter, setActiveChapter] = useState<SettingsChapterId>('identity');

  // 01 & 06. Profile & Location state
  const [editingProfile, setEditingProfile] = useState(true);
  const [profileForm, setProfileForm] = useState<ProfileFormState>({
    name: user.name,
    username: user.username || '',
    organization: user.organization,
    location: (user.regencyId || user.provinceId || normalizeLocation(user.location) || 'indonesia') as SupportedLocation,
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

  // 05. Security state
  const [resendingVerif, setResendingVerif] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  // 02, 03, 04, 07. App & Notification preferences
  const [notifPrefs, setNotifPrefs] = useState<NotificationPreferences>({
    ...DEFAULT_NOTIF,
    ...(user.notificationPrefs ?? {}),
  });
  const [appPrefs, setAppPrefs] = useState<AppPreferences>({
    ...DEFAULT_APP,
    ...(user.appPrefs ?? {}),
    accessibility: {
      ...DEFAULT_APP.accessibility,
      ...(user.appPrefs?.accessibility ?? {}),
    },
  });
  const [savingPrefs, setSavingPrefs] = useState(false);

  // 07 & 08. Contact, Legal & Account Lifecycle
  const [contactForm, setContactForm] = useState({
    name: user.name,
    email: user.email,
    organization: user.organization,
    message: '',
  });
  const [sendingContact, setSendingContact] = useState(false);
  const [infoModal, setInfoModal] = useState<'privacy' | 'terms' | 'about' | null>(null);

  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [deletionRequest, setDeletionRequest] = useState<AccountDeletionRequestRecord | null>(null);
  const [deletionReason, setDeletionReason] = useState('');
  const [deletionModalOpen, setDeletionModalOpen] = useState(false);
  const [deletionBusy, setDeletionBusy] = useState(false);

  const hasPasswordProvider = Boolean(
    auth.currentUser?.providerData.some((p) => p.providerId === 'password'),
  );
  const isVerified = Boolean(user.emailVerified || auth.currentUser?.emailVerified);
  const dateFormat: DateFormatPreference = appPrefs.dateFormat ?? 'id_long';

  useEffect(() => {
    setProfileForm({
      name: user.name,
      username: user.username || '',
      organization: user.organization,
      location: (user.regencyId || user.provinceId || normalizeLocation(user.location) || 'indonesia') as SupportedLocation,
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
    setAppPrefs({
      ...DEFAULT_APP,
      ...(user.appPrefs ?? {}),
      accessibility: {
        ...DEFAULT_APP.accessibility,
        ...(user.appPrefs?.accessibility ?? {}),
      },
    });
  }, [user]);

  useEffect(() => {
    if (mode !== 'activity') return;
    const controller = new AbortController();
    setLoading(true);
    apiRequest<{ logs: ActivityLogRecord[] }>(session, '/api/activity-logs', {
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) setLogs(res.logs);
      })
      .catch((err) => {
        if ((err instanceof Error && err.name === 'AbortError') || controller.signal.aborted) {
          return;
        }
        onNotify(err instanceof Error ? err.message : 'Gagal memuat riwayat.', 'error');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, session.mode, refreshTick]);

  useEffect(() => {
    if (mode !== 'settings') return;
    const controller = new AbortController();
    fetchDeletionRequest(session)
      .then((res) => {
        if (!controller.signal.aborted) setDeletionRequest(res.request);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [mode, session]);

  useEffect(() => {
    if (!logoutConfirmOpen && !deletionModalOpen && !infoModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || deletionBusy) return;
      if (infoModal) setInfoModal(null);
      else if (deletionModalOpen) setDeletionModalOpen(false);
      else if (logoutConfirmOpen) setLogoutConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [logoutConfirmOpen, deletionModalOpen, infoModal, deletionBusy]);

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
      onNotify('Identitas dan wilayah kamu berhasil diperbarui.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePreferences = async (
    nextNotif: NotificationPreferences = notifPrefs,
    nextApp: AppPreferences = appPrefs,
    customMessage?: string,
  ) => {
    setSavingPrefs(true);
    try {
      const res = await updateMyPreferences(session, {
        notificationPrefs: nextNotif,
        appPrefs: nextApp,
      });
      setNotifPrefs({ ...DEFAULT_NOTIF, ...res.notificationPrefs });
      setAppPrefs({
        ...DEFAULT_APP,
        ...res.appPrefs,
        accessibility: {
          ...DEFAULT_APP.accessibility,
          ...(res.appPrefs?.accessibility ?? {}),
        },
      });
      onUserUpdated({
        ...user,
        notificationPrefs: res.notificationPrefs,
        appPrefs: res.appPrefs,
      });
      onNotify(customMessage || res.message || 'Pengaturan disimpan.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan preferensi.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleToggleAutoLocation = async (enabled: boolean) => {
    const nextApp: AppPreferences = {
      ...appPrefs,
      autoLocationEnabled: enabled,
    };
    setAppPrefs(nextApp);
    await handleSavePreferences(
      notifPrefs,
      nextApp,
      enabled
        ? 'Deteksi lokasi otomatis diaktifkan (hanya saat Anda menekan tombol).'
        : 'Deteksi lokasi otomatis dimatikan. Gunakan pilihan lokasi manual.',
    );
  };

  const handleClearSavedLocation = async () => {
    setSavingProfile(true);
    try {
      const res = await clearMySavedLocation(session);
      setProfileForm((prev) => ({
        ...prev,
        location: 'indonesia',
        provinceId: '',
        regencyId: '',
        districtId: '',
        villageId: '',
      }));
      if (res.user) {
        onUserUpdated(res.user);
      } else {
        onUserUpdated({
          ...user,
          location: 'indonesia',
          provinceId: null,
          regencyId: null,
          districtId: null,
          villageId: null,
        });
      }
      onNotify('Lokasi tersimpan dan data lokasi perangkat berhasil dihapus.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Gagal menghapus lokasi tersimpan.',
        'error',
      );
    } finally {
      setSavingProfile(false);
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
    if (sendingContact) return;
    if (contactForm.message.trim().length < 10) {
      onNotify('Tulis pesan minimal 10 karakter ya.', 'error');
      return;
    }
    setSendingContact(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch(resolveApiUrl('/api/public/contact'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(contactForm),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim pesan.');
      setContactForm((prev) => ({ ...prev, message: '' }));
      onNotify(data.message || 'Pesanmu sudah diterima tim SECOND LIFE.', 'success');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        onNotify('Pengiriman pesan melebihi batas waktu. Silakan coba lagi.', 'error');
      } else {
        onNotify(err instanceof Error ? err.message : 'Gagal mengirim pesan.', 'error');
      }
    } finally {
      window.clearTimeout(timer);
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
        <div className="sl-bento-card rounded-2xl bg-[#FAF8F2] p-5 dark:bg-[#0E2720]">
          <h1 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
            Aktivitas
          </h1>
          <p className="mt-0.5 text-xs font-semibold text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
            Catatan langkah dan pembaruan terbaru dari akunmu di SECOND LIFE.
          </p>
        </div>

        <div className="sl-bento-card overflow-hidden rounded-2xl bg-white dark:bg-[#0E2720]">
          {loading ? (
            <div className="p-6">
              <ContextualSkeleton variant="list" count={5} />
            </div>
          ) : logs.length === 0 ? (
            <div className="p-10 text-center text-sm font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
              Belum ada aktivitas yang tercatat.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#064E3B]/10 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/12 dark:bg-[#123128] dark:text-[#A7F3D0]">
                  <tr>
                    <th className="px-4 py-3 font-bold">Waktu</th>
                    <th className="px-4 py-3 font-bold">Langkah</th>
                    <th className="px-4 py-3 font-bold">Keterangan</th>
                    <th className="px-4 py-3 font-bold">Oleh</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#064E3B]/10 dark:divide-[#A7F3D0]/10">
                  {logs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#ECFDF5]/40 dark:hover:bg-[#123128]/50">
                      <td className="px-4 py-3 font-semibold whitespace-nowrap text-[#3F5951] tabular-nums dark:text-[#B4CDC6]">
                        {formatDateTimeId(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-bold whitespace-nowrap text-[#172B25] dark:text-[#EAF4F1]">
                        {getFriendlyAgentStepLabel(log.toolName)}
                      </td>
                      <td className="px-4 py-3 font-medium text-[#172B25] dark:text-[#EAF4F1]">{log.action}</td>
                      <td className="px-4 py-3 font-semibold whitespace-nowrap text-[#3F5951] dark:text-[#B4CDC6]">
                        {log.actorName || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                            log.status === 'blocked'
                              ? 'border-[#92400E]/20 bg-[#FEF3C7] text-[#92400E] dark:border-[#FCD34D]/25 dark:bg-[#2F210B] dark:text-[#FCD34D]'
                              : log.status === 'error'
                                ? 'border-[#D12C4A]/20 bg-[#FDE8EC] text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A1620] dark:text-[#FDA4AF]'
                                : 'border-[#064E3B]/15 bg-[#ECFDF5] text-[#064E3B] dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#6EE7B7]'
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

  const activeMeta =
    SETTINGS_CHAPTERS.find((c) => c.id === activeChapter) ?? SETTINGS_CHAPTERS[0];

  const handleSelectChapter = (id: SettingsChapterId) => {
    setActiveChapter(id);
    window.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16 sl-page-enter">
      {/* Editorial Monograph Masthead (Zero Sidebar Clutter) */}
      <header className="space-y-6 border-b border-[#064E3B]/14 pt-2 pb-6 dark:border-[#A7F3D0]/14">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="space-y-2">
            <p className="font-mono text-xs font-semibold tracking-wider text-[#047857] uppercase dark:text-[#6EE7B7]">
              SECOND LIFE · Pusat Pengaturan &amp; Preferensi
            </p>
            <h1 className="font-serif-editorial text-4xl leading-none font-semibold tracking-tight text-[#064E3B] sm:text-5xl dark:text-white">
              Pengaturan Ekosistem
            </h1>
          </div>

          <div className="flex items-end gap-5 text-right">
            <div>
              <p className="text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                {user.name}
              </p>
              <p className="text-xs text-[#3F5951] dark:text-[#9BBDB3]">
                {formatLocationLabel(profileForm.location)} · {isVerified ? 'Terverifikasi' : 'Belum Verifikasi'}
              </p>
            </div>
            <span
              aria-hidden="true"
              className="font-serif-editorial text-5xl leading-none font-semibold text-[#064E3B]/20 tabular-nums select-none dark:text-[#6EE7B7]/25"
            >
              {activeMeta.num}
            </span>
          </div>
        </div>

        {/* Horizontal Editorial Chapter Index (01-08) */}
        <nav
          aria-label="Bab Pengaturan SECOND LIFE"
          className="sl-hide-scrollbar -mx-1 flex items-center gap-1 overflow-x-auto px-1 pt-1"
        >
          {SETTINGS_CHAPTERS.map((chap) => {
            const isActive = activeChapter === chap.id;
            return (
              <button
                key={chap.id}
                type="button"
                onClick={() => handleSelectChapter(chap.id)}
                className={`relative shrink-0 px-3.5 py-2.5 text-left transition-colors whitespace-nowrap ${
                  isActive
                    ? 'text-[#064E3B] dark:text-[#ECFDF5]'
                    : 'text-[#3F5951] hover:text-[#064E3B] dark:text-[#9BBDB3] dark:hover:text-white'
                }`}
              >
                <span className="flex items-baseline gap-2">
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      isActive ? 'font-bold text-[#047857] dark:text-[#6EE7B7]' : 'opacity-65'
                    }`}
                  >
                    {chap.num}
                  </span>
                  <span className={`text-xs ${isActive ? 'font-bold' : 'font-medium'}`}>
                    {chap.label}
                  </span>
                </span>
                {isActive && (
                  <motion.span
                    layoutId={prefersReduced ? undefined : 'sl-settings-chapter-bar'}
                    transition={{ duration: 0.24, ease: SL_EASE }}
                    className="absolute right-3 bottom-0 left-3 h-[2px] rounded-full bg-[#064E3B] dark:bg-[#6EE7B7]"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Active Editorial Chapter Canvas */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeChapter}
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
          transition={{ duration: prefersReduced ? 0 : 0.22, ease: SL_EASE }}
        >
          {activeChapter === 'identity' && (
            <IdentitySection
              user={user}
              profileForm={profileForm}
              setProfileForm={setProfileForm}
              editingProfile={editingProfile}
              setEditingProfile={setEditingProfile}
              savingProfile={savingProfile}
              isVerified={isVerified}
              dateFormat={dateFormat}
              language={appPrefs.language}
              onAvatarUpload={handleAvatarUpload}
              onSubmitProfile={handleSaveProfile}
              onJumpToLocation={() => handleSelectChapter('location')}
            />
          )}

          {activeChapter === 'personalization' && (
            <PersonalizationSection
              appPrefs={appPrefs}
              setAppPrefs={setAppPrefs}
              savingPrefs={savingPrefs}
              onSavePreferences={(nextApp) =>
                void handleSavePreferences(notifPrefs, nextApp ?? appPrefs, 'Preferensi personalisasi disimpan.')
              }
            />
          )}

          {activeChapter === 'appearance' && (
            <AppearanceStudioSection
              appPrefs={appPrefs}
              setAppPrefs={setAppPrefs}
              savingPrefs={savingPrefs}
              onReplayIntro={onReplayIntro}
              onSaveThemeImmediately={(nextTheme) =>
                void handleSavePreferences(
                  notifPrefs,
                  { ...appPrefs, theme: nextTheme },
                  nextTheme === 'dark'
                    ? 'Mode Gelap Deep Forest diterapkan.'
                    : nextTheme === 'system'
                      ? 'Tema mengikuti pengaturan sistem perangkatmu.'
                      : 'Mode Terang Eco-Luminous diterapkan.',
                )
              }
            />
          )}

          {activeChapter === 'notifications' && (
            <NotificationsSection
              notifPrefs={notifPrefs}
              setNotifPrefs={setNotifPrefs}
              savingPrefs={savingPrefs}
              onSavePreferences={(nextNotif) =>
                void handleSavePreferences(
                  nextNotif ?? notifPrefs,
                  appPrefs,
                  'Preferensi sinyal notifikasi disimpan.',
                )
              }
            />
          )}

          {activeChapter === 'security' && (
            <SecurityPrivacySection
              user={user}
              appPrefs={appPrefs}
              setAppPrefs={setAppPrefs}
              savingPrefs={savingPrefs}
              onSavePrivacy={(nextPrivacy) =>
                void handleSavePreferences(
                  notifPrefs,
                  { ...appPrefs, profilePrivacy: nextPrivacy },
                  'Privasi profil publik diperbarui.',
                )
              }
              isVerified={isVerified}
              hasPasswordProvider={hasPasswordProvider}
              resendingVerif={resendingVerif}
              onResendVerification={() => void handleResendVerification()}
              currentPassword={currentPassword}
              setCurrentPassword={setCurrentPassword}
              newPassword={newPassword}
              setNewPassword={setNewPassword}
              confirmNewPassword={confirmNewPassword}
              setConfirmNewPassword={setConfirmNewPassword}
              changingPass={changingPass}
              onChangePassword={handleChangePassword}
              revokingSessions={revokingSessions}
              onRevokeSessions={handleRevokeSessions}
              dateFormat={dateFormat}
              language={appPrefs.language}
            />
          )}

          {activeChapter === 'location' && (
            <LocationChapterSection
              session={session}
              profileForm={profileForm}
              setProfileForm={setProfileForm}
              savingProfile={savingProfile}
              onSaveLocationProfile={handleSaveProfile}
              onNotify={onNotify}
              dateFormat={dateFormat}
              language={appPrefs.language}
              autoLocationEnabled={Boolean(appPrefs.autoLocationEnabled)}
              savingPrefs={savingPrefs}
              onToggleAutoLocation={(next) => void handleToggleAutoLocation(next)}
              onClearSavedLocation={handleClearSavedLocation}
            />
          )}

          {activeChapter === 'accessibility' && (
            <AccessibilityHelpSection
              appPrefs={appPrefs}
              setAppPrefs={setAppPrefs}
              savingPrefs={savingPrefs}
              onSaveAccessibility={(nextApp) =>
                void handleSavePreferences(notifPrefs, nextApp, 'Pengaturan aksesibilitas diterapkan.')
              }
              contactForm={contactForm}
              setContactForm={setContactForm}
              sendingContact={sendingContact}
              onSendContact={handleSendContact}
              onOpenInfoModal={(kind) => setInfoModal(kind)}
            />
          )}

          {activeChapter === 'account' && (
            <AccountManagementSection
              onLogout={onLogout}
              onOpenLogoutModal={() => setLogoutConfirmOpen(true)}
              deletionRequest={deletionRequest}
              deletionBusy={deletionBusy}
              onOpenDeletionModal={() => setDeletionModalOpen(true)}
              onCancelDeletion={() => void handleCancelDeletion()}
              onOpenInfoModal={(kind) => setInfoModal(kind)}
              dateFormat={dateFormat}
              language={appPrefs.language}
            />
          )}

          <ChapterPager currentId={activeChapter} onSelect={handleSelectChapter} />
        </motion.div>
      </AnimatePresence>

      {/* Modal Konfirmasi Logout */}
      {logoutConfirmOpen && onLogout && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setLogoutConfirmOpen(false)}
        >
          <div
            className="sl-modal-surface max-h-[92dvh] w-full max-w-sm space-y-4 overflow-y-auto overscroll-contain rounded-[24px] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
              Yakin ingin keluar?
            </h3>
            <p className="text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              Kamu perlu masuk kembali nanti untuk mengelola material, pesan komunitas, dan permintaanmu.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLogoutConfirmOpen(false)}
                className="rounded-full border border-[#064E3B]/20 px-4 py-2 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/20 dark:text-[#EAF4F1]"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setLogoutConfirmOpen(false);
                  await onLogout();
                }}
                className="rounded-full bg-[#D12C4A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#A11D38]"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Akun */}
      {deletionModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!deletionBusy) setDeletionModalOpen(false);
          }}
        >
          <div
            className="sl-modal-surface max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-[24px] border border-[#D12C4A]/25 p-6 dark:border-[#D12C4A]/35"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#A11D38] dark:text-[#FECDD3]">
              Konfirmasi Pengajuan Hapus Akun
            </h3>
            <p className="text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              Tindakan ini akan mengirim permintaan penonaktifan akun ke tim pengelola SECOND LIFE. Kamu masih dapat membatalkannya selama belum diproses.
            </p>
            <textarea
              rows={3}
              required
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              placeholder="Tulis alasan singkat (minimal 5 karakter)..."
              className="w-full rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] p-3 text-sm font-medium outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletionBusy}
                onClick={() => setDeletionModalOpen(false)}
                className="rounded-full border border-[#064E3B]/20 px-4 py-2 text-xs font-semibold text-[#172B25] disabled:opacity-50 dark:border-[#A7F3D0]/20 dark:text-[#EAF4F1]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletionBusy || deletionReason.trim().length < 5}
                onClick={handleSubmitDeletion}
                className="rounded-full bg-[#D12C4A] px-5 py-2 text-xs font-semibold text-white hover:bg-[#A11D38] disabled:opacity-50"
              >
                {deletionBusy ? 'Mengirim...' : 'Kirim Pengajuan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Informasi Kebijakan / Syarat / Tentang */}
      {infoModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setInfoModal(null)}
        >
          <div
            className="sl-modal-surface max-h-[92dvh] w-full max-w-lg space-y-4 overflow-y-auto overscroll-contain rounded-[24px] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
              {infoModal === 'privacy'
                ? 'Kebijakan Privasi'
                : infoModal === 'terms'
                  ? 'Syarat & Ketentuan'
                  : 'Tentang SECOND LIFE'}
            </h3>
            <p className="text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              {infoModal === 'privacy'
                ? 'SECOND LIFE menjaga kerahasiaan email, nomor telepon, dan koordinat perangkatmu. Kontak pribadi hanya dibuka setelah kedua pihak menyetujui permintaan. Kamu dapat mengatur visibilitas profil publik pada Bab 05 — Privacy & Security.'
                : infoModal === 'terms'
                  ? 'Pengguna wajib membagikan informasi barang, bahan pangan, atau jasa secara jujur, aman, dan berlokasi di Indonesia (38 provinsi, 514 kabupaten/kota). Makanan layak konsumsi harus dipisahkan jelas dari bahan kompos/organik.'
                  : 'SECOND LIFE v1.0.0 adalah platform komunitas penyelamatan material tekstil, bahan organik, pangan berlebih, dan jasa perbaikan untuk ekosistem berkelanjutan seluruh Indonesia.'}
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInfoModal(null)}
                className="rounded-full bg-[#FAF8F2] px-5 py-2 text-xs font-semibold text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]"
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
