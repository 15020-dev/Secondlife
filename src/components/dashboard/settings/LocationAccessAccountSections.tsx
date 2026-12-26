import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  LogOut,
  MapPin,
  Save,
  Trash2,
} from 'lucide-react';
import {
  deleteMyPrivateCoordinates,
  fetchMyPrivateCoordinates,
  saveMyPrivateCoordinates,
  type AccountDeletionRequestRecord,
  type AppPreferences,
  type PrivateCoordinatesRecord,
  type SessionConfig,
} from '../../../lib/api.ts';
import {
  formatDateByPreference,
  formatLocationLabel,
  type DateFormatPreference,
} from '../../../shared/constants.ts';
import {
  cleanRegionName,
  type LocationHierarchyValue,
} from '../../../shared/locationUtils.ts';
import { LocationPicker } from '../../LocationPicker.tsx';
import type { ProfileFormState } from './IdentityAndPersonalization.tsx';
import { ChapterHeader, EditorialSwitch, SETTINGS_CHAPTERS } from './SettingsShared.tsx';

const FAQ_ITEMS = [
  {
    q: 'Wilayah mana saja yang dilayani SECOND LIFE?',
    a: 'SECOND LIFE mencakup seluruh 5 provinsi di Pulau Kalimantan (Kalimantan Barat, Kalimantan Tengah, Kalimantan Selatan, Kalimantan Timur, dan Kalimantan Utara) dengan data resmi 56 kabupaten/kota.',
  },
  {
    q: 'Apakah semua material atau barang harus gratis?',
    a: 'Tidak harus. Kamu dapat membagikan material secara gratis atau menetapkan harga terjangkau. Semua informasi harga ditampilkan jelas pada setiap listing.',
  },
  {
    q: 'Bagaimana cara kerja AI Rescue Agent?',
    a: 'Agen mencari material, menghitung kecocokan, dan menyusun rekomendasi pemanfaatan dari database nyata. Jika API key LLM belum dikonfigurasi, agen berjalan dalam mode aturan lokal dan selalu meminta persetujuanmu sebelum menyimpan perubahan.',
  },
  {
    q: 'Bagaimana lokasi perangkat saya disimpan?',
    a: 'Koordinat GPS bersifat opsional dan tersimpan privat (isPublic: false) hanya untuk membantumu menyaring jarak terdekat. Pengguna lain hanya melihat wilayah kota/kabupaten umum.',
  },
];

interface LocationChapterProps {
  session: SessionConfig;
  profileForm: ProfileFormState;
  setProfileForm: React.Dispatch<React.SetStateAction<ProfileFormState>>;
  savingProfile: boolean;
  onSaveLocationProfile: (e: React.FormEvent) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  dateFormat: DateFormatPreference;
  language: 'id' | 'en';
}

export function LocationChapterSection({
  session,
  profileForm,
  setProfileForm,
  savingProfile,
  onSaveLocationProfile,
  onNotify,
  dateFormat,
  language,
}: LocationChapterProps) {
  const chapter = SETTINGS_CHAPTERS[5];
  const [coords, setCoords] = useState<PrivateCoordinatesRecord | null>(null);
  const [loadingCoords, setLoadingCoords] = useState(true);
  const [savingCoords, setSavingCoords] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingCoords(true);
    fetchMyPrivateCoordinates(session)
      .then((res) => {
        if (active) setCoords(res.coordinates);
      })
      .catch(() => {
        if (active) setCoords(null);
      })
      .finally(() => {
        if (active) setLoadingCoords(false);
      });
    return () => {
      active = false;
    };
  }, [session]);

  const handleDetectCoordinates = () => {
    if (!navigator.geolocation) {
      onNotify('Perangkat atau browser ini belum mendukung geolokasi.', 'error');
      return;
    }
    setSavingCoords(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await saveMyPrivateCoordinates(session, {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracyMeters: Math.round(pos.coords.accuracy || 0),
            consentGranted: true,
          });
          const refreshed = await fetchMyPrivateCoordinates(session);
          setCoords(refreshed.coordinates);
          onNotify('Koordinat perangkat disimpan secara privat (tidak tampil di publik).', 'success');
        } catch (err) {
          onNotify(
            err instanceof Error ? err.message : 'Koordinat gagal disimpan ke server.',
            'error',
          );
        } finally {
          setSavingCoords(false);
        }
      },
      () => {
        setSavingCoords(false);
        onNotify('Izin lokasi browser ditolak atau tidak tersedia. Pilih wilayah manual di samping.', 'error');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleDeleteCoordinates = async () => {
    setSavingCoords(true);
    try {
      await deleteMyPrivateCoordinates(session);
      setCoords(null);
      onNotify('Koordinat perangkat pribadimu telah dihapus dari database.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Belum dapat menghapus koordinat perangkat.',
        'error',
      );
    } finally {
      setSavingCoords(false);
    }
  };

  return (
    <section className="space-y-8">
      <ChapterHeader chapter={chapter} />

      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left: Official Kalimantan Hierarchy Form (7 cols) */}
        <form
          onSubmit={onSaveLocationProfile}
          className="space-y-5 rounded-[26px] border border-[#064E3B]/14 bg-white p-6 lg:col-span-7 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
        >
          <LocationPicker
            label="Hierarki Wilayah Resmi Pulau Kalimantan"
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
            helperText="Hanya 5 provinsi resmi Kalimantan (56 kab/kota). Publik hanya melihat hingga level kota/kabupaten."
          />

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#064E3B]/12 pt-4 dark:border-[#A7F3D0]/12">
            <span className="text-xs text-[#4B635E] dark:text-[#9BBDB3]">
              Wilayah publik saat ini: <strong className="text-[#064E3B] dark:text-[#A7F3D0]">{formatLocationLabel(profileForm.location, true)}</strong>
            </span>
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857]"
            >
              <Save className="h-3.5 w-3.5" />
              {savingProfile ? 'Menyimpan...' : 'Simpan Wilayah Utama'}
            </button>
          </div>
        </form>

        {/* Right: Private Device Geolocation Vault (5 cols) */}
        <div className="space-y-5 rounded-[26px] bg-[#F6F3E9] p-6 lg:col-span-5 dark:bg-[#102B23]">
          <div className="flex items-start justify-between gap-3 border-b border-[#064E3B]/14 pb-4 dark:border-[#A7F3D0]/14">
            <div>
              <span className="font-mono text-[11px] font-semibold text-[#047857] uppercase dark:text-[#6EE7B7]">
                Opsional · Terisolasi Privat
              </span>
              <h3 className="font-serif-editorial mt-1 text-2xl font-semibold text-[#064E3B] dark:text-white">
                Koordinat Perangkat
              </h3>
            </div>
            <Compass className="h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
          </div>

          <p className="text-xs leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
            Aktifkan geolokasi hanya jika kamu ingin perhitungan jarak otomatis saat mencari barang terdekat. Koordinat ditandai <span className="font-mono">isPublic: false</span> dan tidak pernah dibagikan ke halaman publik atau pengguna lain.
          </p>

          {loadingCoords ? (
            <p className="text-xs text-[#4B635E] dark:text-[#9BBDB3]">Memeriksa status koordinat...</p>
          ) : coords ? (
            <div className="space-y-3 rounded-2xl border border-[#064E3B]/15 bg-white p-4 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720]">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]">
                <MapPin className="h-4 w-4" />
                Koordinat Privat Tersimpan
              </div>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-[#4B635E] dark:text-[#9BBDB3]">Latitude / Longitude</dt>
                  <dd className="mt-0.5 font-mono font-semibold tabular-nums">
                    {coords.latitude.toFixed(3)}, {coords.longitude.toFixed(3)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#4B635E] dark:text-[#9BBDB3]">Diperbarui</dt>
                  <dd className="mt-0.5 font-mono tabular-nums">
                    {coords.updatedAt
                      ? formatDateByPreference(coords.updatedAt, dateFormat, language)
                      : 'Baru saja'}
                  </dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  disabled={savingCoords}
                  onClick={handleDetectCoordinates}
                  className="rounded-full border border-[#064E3B]/20 px-3.5 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] disabled:opacity-50 dark:border-[#A7F3D0]/20 dark:text-[#A7F3D0]"
                >
                  Perbarui GPS
                </button>
                <button
                  type="button"
                  disabled={savingCoords}
                  onClick={handleDeleteCoordinates}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FDE8EC] px-3.5 py-1.5 text-xs font-semibold text-[#A11D38] transition-colors hover:brightness-95 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Hapus Koordinat
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 rounded-2xl border border-dashed border-[#064E3B]/25 p-4 dark:border-[#A7F3D0]/25">
              <p className="text-xs text-[#4B635E] dark:text-[#B4CDC6]">
                Belum ada koordinat perangkat yang tersimpan.
              </p>
              <button
                type="button"
                disabled={savingCoords}
                onClick={handleDetectCoordinates}
                className="inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857]"
              >
                <MapPin className="h-3.5 w-3.5" />
                {savingCoords ? 'Mengambil lokasi...' : 'Izinkan & Simpan Lokasi Perangkat'}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

interface AccessibilityHelpSectionProps {
  appPrefs: AppPreferences;
  setAppPrefs: React.Dispatch<React.SetStateAction<AppPreferences>>;
  savingPrefs: boolean;
  onSaveAccessibility: (nextApp: AppPreferences) => void;
  contactForm: { name: string; email: string; organization: string; message: string };
  setContactForm: React.Dispatch<
    React.SetStateAction<{ name: string; email: string; organization: string; message: string }>
  >;
  sendingContact: boolean;
  onSendContact: (e: React.FormEvent) => void;
  onOpenInfoModal: (kind: 'privacy' | 'terms' | 'about') => void;
}

export function AccessibilityHelpSection({
  appPrefs,
  setAppPrefs,
  savingPrefs,
  onSaveAccessibility,
  contactForm,
  setContactForm,
  sendingContact,
  onSendContact,
  onOpenInfoModal,
}: AccessibilityHelpSectionProps) {
  const chapter = SETTINGS_CHAPTERS[6];
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const a11y = appPrefs.accessibility ?? {};

  const updateA11y = (key: keyof NonNullable<AppPreferences['accessibility']>, val: boolean) => {
    const nextApp: AppPreferences = {
      ...appPrefs,
      accessibility: {
        ...a11y,
        [key]: val,
      },
    };
    setAppPrefs(nextApp);
    onSaveAccessibility(nextApp);
  };

  return (
    <section className="space-y-10">
      <ChapterHeader
        chapter={chapter}
        rightSlot={
          <span className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
            {savingPrefs ? 'Menyimpan...' : 'Perubahan langsung diterapkan ke DOM'}
          </span>
        }
      />

      {/* Accessibility Toggles + Live Reading Comfort Specimen */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="divide-y divide-[#064E3B]/12 rounded-[24px] border border-[#064E3B]/14 bg-white px-6 py-2 lg:col-span-7 dark:divide-[#A7F3D0]/12 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
          <EditorialSwitch
            checked={Boolean(a11y.reducedMotion)}
            onChange={(v) => updateA11y('reducedMotion', v)}
            label="Kurangi Gerak & Animasi (Reduced Motion)"
            description="Menonaktifkan transisi, efek melayang, dan scroll halus di seluruh halaman."
          />
          <EditorialSwitch
            checked={Boolean(a11y.highContrast)}
            onChange={(v) => updateA11y('highContrast', v)}
            label="Kontras Garis & Permukaan Tinggi"
            description="Mempertegas batas komponen, kolom input, dan garis pemisah agar lebih mudah dibedakan."
          />
          <EditorialSwitch
            checked={Boolean(a11y.largeText)}
            onChange={(v) => updateA11y('largeText', v)}
            label="Skala Teks Nyaman (+10%)"
            description="Memperbesar skala tipografi dasar aplikasi agar bacaan panjang tidak melelahkan mata."
          />
          <EditorialSwitch
            checked={Boolean(a11y.strongFocus)}
            onChange={(v) => updateA11y('strongFocus', v)}
            label="Sorotan Fokus Papan Ketik Diperkuat"
            description="Menampilkan cincin fokus tebal saat menavigasi tombol atau tautan menggunakan tombol Tab."
          />
        </div>

        <div className="space-y-4 rounded-[24px] bg-[#F6F3E9] p-6 lg:col-span-5 dark:bg-[#102B23]">
          <span className="font-mono text-[11px] font-semibold text-[#047857] uppercase dark:text-[#6EE7B7]">
            Contoh Keterbacaan Langsung
          </span>
          <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-white">
            Sisa Kain Linen — Samarinda Ulu
          </h3>
          <p className="text-sm leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
            Aktifkan salah satu kontrol di sebelah kiri untuk merasakan perubahan ukuran teks, pengurangan animasi, ketajaman garis tepi, serta sorotan fokus tombol ini secara langsung.
          </p>
          <button
            type="button"
            onClick={() => onOpenInfoModal('about')}
            className="rounded-full border border-[#064E3B]/25 bg-white px-4 py-2 text-xs font-semibold text-[#064E3B] dark:border-[#A7F3D0]/25 dark:bg-[#0E2720] dark:text-[#A7F3D0]"
          >
            Uji Tombol Fokus (Tab)
          </button>
        </div>
      </div>

      {/* Help, FAQ & Contact Support */}
      <div className="grid gap-8 border-t border-[#064E3B]/14 pt-8 lg:grid-cols-12 dark:border-[#A7F3D0]/14">
        <div className="space-y-4 lg:col-span-6">
          <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
            Pertanyaan yang Sering Diajukan
          </h3>
          <div className="divide-y divide-[#064E3B]/12 border-y border-[#064E3B]/12 dark:divide-[#A7F3D0]/12 dark:border-[#A7F3D0]/12">
            {FAQ_ITEMS.map((item, idx) => (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq((prev) => (prev === idx ? null : idx))}
                  className="flex w-full items-center justify-between gap-3 py-3.5 text-left text-xs font-bold text-[#172B25] dark:text-[#EAF4F1]"
                >
                  <span>{item.q}</span>
                  {openFaq === idx ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[#047857]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#4B635E]" />
                  )}
                </button>
                {openFaq === idx && (
                  <p className="pb-4 text-xs leading-relaxed text-[#4B635E] dark:text-[#B4CDC6]">
                    {item.a}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-3 pt-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onOpenInfoModal('privacy')}
              className="text-[#064E3B] underline-offset-4 hover:underline dark:text-[#6EE7B7]"
            >
              Kebijakan Privasi
            </button>
            <span aria-hidden="true" className="opacity-30">·</span>
            <button
              type="button"
              onClick={() => onOpenInfoModal('terms')}
              className="text-[#064E3B] underline-offset-4 hover:underline dark:text-[#6EE7B7]"
            >
              Syarat &amp; Ketentuan
            </button>
            <span aria-hidden="true" className="opacity-30">·</span>
            <button
              type="button"
              onClick={() => onOpenInfoModal('about')}
              className="text-[#064E3B] underline-offset-4 hover:underline dark:text-[#6EE7B7]"
            >
              Tentang SECOND LIFE
            </button>
          </div>
        </div>

        <form
          onSubmit={onSendContact}
          className="space-y-4 rounded-[24px] border border-[#064E3B]/14 bg-white p-6 lg:col-span-6 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
        >
          <div>
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-[#ECFDF5]">
              Kirim Pesan ke Tim SECOND LIFE
            </h3>
            <p className="mt-1 text-xs text-[#4B635E] dark:text-[#9BBDB3]">
              Masukan dan laporan kendalamu tersimpan langsung ke database untuk ditinjau.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              placeholder="Nama"
              value={contactForm.name}
              onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
              className="rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
            />
            <input
              required
              type="email"
              placeholder="Email"
              value={contactForm.email}
              onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
              className="rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] px-3.5 py-2.5 text-sm font-medium outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
            />
          </div>
          <textarea
            required
            minLength={10}
            rows={3}
            placeholder="Tulis pertanyaan atau kendala minimal 10 karakter..."
            value={contactForm.message}
            onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
            className="w-full rounded-xl border border-[#064E3B]/18 bg-[#F8FAF8] p-3.5 text-sm outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#112C24]"
          />
          <button
            type="submit"
            disabled={sendingContact}
            className="rounded-full bg-[#064E3B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857]"
          >
            {sendingContact ? 'Mengirim...' : 'Kirim ke Tim Dukungan'}
          </button>
        </form>
      </div>
    </section>
  );
}

interface AccountManagementSectionProps {
  onLogout?: () => Promise<void>;
  onOpenLogoutModal: () => void;
  deletionRequest: AccountDeletionRequestRecord | null;
  deletionBusy: boolean;
  onOpenDeletionModal: () => void;
  onCancelDeletion: () => void;
  onOpenInfoModal: (kind: 'privacy' | 'terms' | 'about') => void;
  dateFormat: DateFormatPreference;
  language: 'id' | 'en';
}

export function AccountManagementSection({
  onLogout,
  onOpenLogoutModal,
  deletionRequest,
  deletionBusy,
  onOpenDeletionModal,
  onCancelDeletion,
  onOpenInfoModal,
  dateFormat,
  language,
}: AccountManagementSectionProps) {
  const chapter = SETTINGS_CHAPTERS[7];

  return (
    <section className="space-y-8">
      <ChapterHeader chapter={chapter} />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Session Exit */}
        <div className="flex flex-col justify-between gap-5 rounded-[26px] border border-[#064E3B]/14 bg-white p-6 sm:p-7 lg:col-span-6 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
          <div className="space-y-2">
            <span className="font-mono text-[11px] font-semibold text-[#047857] uppercase dark:text-[#6EE7B7]">
              Sesi Perangkat Ini
            </span>
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#064E3B] dark:text-white">
              Keluar dari Akun
            </h3>
            <p className="text-xs leading-relaxed text-[#4B635E] dark:text-[#B4CDC6]">
              Mengakhiri sesi pada browser ini dengan aman. Seluruh listing, pesan, dan riwayat aktivitasmu tetap tersimpan utuh di database.
            </p>
          </div>
          {onLogout && (
            <div>
              <button
                type="button"
                onClick={onOpenLogoutModal}
                className="inline-flex items-center gap-2 rounded-full border border-[#064E3B]/25 bg-[#F6F3E9] px-5 py-2.5 text-xs font-semibold text-[#172B25] transition-colors hover:bg-[#064E3B] hover:text-white dark:border-[#A7F3D0]/20 dark:bg-[#112C24] dark:text-[#EAF4F1]"
              >
                <LogOut className="h-3.5 w-3.5" /> Keluar dari SECOND LIFE
              </button>
            </div>
          )}
        </div>

        {/* Account Deletion Lifecycle */}
        <div className="flex flex-col justify-between gap-5 rounded-[26px] border border-[#D12C4A]/25 bg-[#FDE8EC]/55 p-6 sm:p-7 lg:col-span-6 dark:border-[#D12C4A]/35 dark:bg-[#2A1219]">
          <div className="space-y-2">
            <span className="font-mono text-[11px] font-semibold text-[#A11D38] uppercase dark:text-[#FDA4AF]">
              Tindakan Permanen · Peninjauan Admin
            </span>
            <h3 className="font-serif-editorial text-2xl font-semibold text-[#A11D38] dark:text-[#FECDD3]">
              Pengajuan Penghapusan Akun
            </h3>
            <p className="text-xs leading-relaxed text-[#7F1D32] dark:text-[#FDA4AF]/90">
              Jika pengajuan disetujui admin, akun akan dinonaktifkan dan seluruh listing aktifmu ditarik dari katalog. Kamu tetap dapat membatalkan selama statusnya masih Menunggu.
            </p>
          </div>

          {deletionRequest && deletionRequest.status === 'pending' ? (
            <div className="space-y-3 rounded-2xl border border-[#D12C4A]/20 bg-white p-4 dark:bg-[#190B0F]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#A11D38] dark:text-[#FECDD3]">
                  Status: Menunggu Peninjauan Admin
                </span>
                <span className="font-mono text-[11px] text-[#4B635E] tabular-nums dark:text-[#B4CDC6]">
                  {formatDateByPreference(deletionRequest.createdAt, dateFormat, language)}
                </span>
              </div>
              <p className="text-xs text-[#3F5951] dark:text-[#B4CDC6]">
                Alasan: {deletionRequest.reason}
              </p>
              <button
                type="button"
                disabled={deletionBusy}
                onClick={onCancelDeletion}
                className="rounded-full bg-[#ECFDF5] px-4 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60"
              >
                {deletionBusy ? 'Membatalkan...' : 'Batalkan Pengajuan'}
              </button>
            </div>
          ) : (
            <div>
              <button
                type="button"
                onClick={onOpenDeletionModal}
                className="inline-flex items-center gap-2 rounded-full bg-[#D12C4A] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#A11D38]"
              >
                <Trash2 className="h-3.5 w-3.5" /> Ajukan Penghapusan Akun
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Institutional Footer Links */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#064E3B]/12 pt-5 text-xs text-[#4B635E] dark:border-[#A7F3D0]/12 dark:text-[#9BBDB3]">
        <span>SECOND LIFE · Platform Sirkular Ekologis Kalimantan</span>
        <div className="flex flex-wrap items-center gap-4 font-semibold">
          <button type="button" onClick={() => onOpenInfoModal('privacy')} className="hover:underline">
            Privasi
          </button>
          <button type="button" onClick={() => onOpenInfoModal('terms')} className="hover:underline">
            Ketentuan
          </button>
          <button type="button" onClick={() => onOpenInfoModal('about')} className="hover:underline">
            Tentang Platform
          </button>
        </div>
      </div>
    </section>
  );
}
