import React from 'react';
import { Check, Pencil, Save, Trash2, Upload, X } from 'lucide-react';
import type { ApiUser, AppPreferences } from '../../../lib/api.ts';
import {
  formatDateByPreference,
  formatLocationLabel,
  LOCATION_FILTER_OPTIONS,
  LOCATION_OPTIONS,
  type DateFormatPreference,
  type SupportedLocation,
  type UserRole,
} from '../../../shared/constants.ts';
import { SecondLifeInlineLoader } from '../../SecondLifeLoader.tsx';
import { ChapterHeader, SETTINGS_CHAPTERS } from './SettingsShared.tsx';

export interface ProfileFormState {
  name: string;
  username: string;
  organization: string;
  location: SupportedLocation;
  provinceId: string;
  regencyId: string;
  districtId: string;
  villageId: string;
  role: UserRole;
  contactPhone: string;
  bio: string;
  avatarUrl: string;
}

interface IdentitySectionProps {
  user: ApiUser;
  profileForm: ProfileFormState;
  setProfileForm: React.Dispatch<React.SetStateAction<ProfileFormState>>;
  editingProfile: boolean;
  setEditingProfile: React.Dispatch<React.SetStateAction<boolean>>;
  savingProfile: boolean;
  isVerified: boolean;
  dateFormat: DateFormatPreference;
  language: 'id' | 'en';
  onAvatarUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSubmitProfile: (e: React.FormEvent) => void;
  onJumpToLocation: () => void;
}

export function IdentitySection({
  user,
  profileForm,
  setProfileForm,
  editingProfile,
  setEditingProfile,
  savingProfile,
  isVerified,
  dateFormat,
  language,
  onAvatarUpload,
  onSubmitProfile,
  onJumpToLocation,
}: IdentitySectionProps) {
  const chapter = SETTINGS_CHAPTERS[0];
  const initials = (profileForm.name || user.name || 'SL')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() || '')
    .join('');

  const roleLabel =
    profileForm.role === 'owner'
      ? 'Pemilik Material'
      : profileForm.role === 'seeker'
        ? 'Pencari Material'
        : 'Pemilik & Pencari';

  return (
    <section className="space-y-8">
      <ChapterHeader
        chapter={chapter}
        rightSlot={
          <button
            type="button"
            onClick={() => setEditingProfile((v) => !v)}
            className="inline-flex items-center gap-2 rounded-full border border-[#064E3B]/20 px-4 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white dark:border-[#A7F3D0]/25 dark:text-[#A7F3D0] dark:hover:bg-[#047857] dark:hover:text-white"
          >
            {editingProfile ? (
              <>
                <X className="h-3.5 w-3.5" /> Mode Baca
              </>
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5" /> Sunting Identitas
              </>
            )}
          </button>
        }
      />

      {/* Asymmetric Editorial Dossier Split: 5 cols Dark Emerald Portrait Plinth / 7 cols Hairline Ruled Form */}
      <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
        <div className="sl-dark-forest-panel relative overflow-hidden rounded-[26px] p-6 text-white sm:p-8 lg:col-span-5">
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-[#A7F3D0]/25 bg-[#064E3B]/60">
                {profileForm.avatarUrl ? (
                  <img
                    src={profileForm.avatarUrl}
                    alt={`Foto profil ${profileForm.name || user.name}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center font-serif-editorial text-3xl font-semibold text-[#D1FAE5]">
                    {initials}
                  </div>
                )}
              </div>

              <div className="text-right text-xs text-[#A7F3D0]/85">
                <p className="font-mono tabular-nums">ID #{String(user.id).padStart(4, '0')}</p>
                <p className="mt-1">
                  {isVerified ? 'Email Terverifikasi' : 'Menunggu Verifikasi'}
                </p>
              </div>
            </div>

            {editingProfile && (
              <div className="flex flex-wrap items-center gap-2 border-y border-white/12 py-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20">
                  <Upload className="h-3.5 w-3.5" /> Ganti Foto
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={onAvatarUpload}
                    className="hidden"
                  />
                </label>
                {profileForm.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setProfileForm((p) => ({ ...p, avatarUrl: '' }))}
                    className="inline-flex items-center gap-1 rounded-full bg-[#D12C4A]/30 px-3 py-1.5 text-xs font-semibold text-[#FDE8EC] transition-colors hover:bg-[#D12C4A]/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Hapus
                  </button>
                )}
                <span className="text-[11px] text-[#D1FAE5]/70">JPG, PNG, WebP · maks. 2 MB</span>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="font-serif-editorial text-3xl leading-tight font-semibold text-white">
                {profileForm.name || 'Nama Lengkap'}
              </h3>
              <p className="text-xs text-[#A7F3D0]">
                {profileForm.username ? `@${profileForm.username.toLowerCase()}` : 'Username belum diatur'}
                <span className="mx-2 opacity-50" aria-hidden="true">·</span>
                {roleLabel}
              </p>
              <p className="pt-2 text-sm leading-relaxed text-[#D1FAE5]/85">
                {profileForm.bio ||
                  'Tambahkan ringkasan singkat mengenai praktik sirkular, jenis material yang kamu tangani, atau komunitasmu.'}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-4 border-t border-white/14 pt-5 text-xs">
              <div>
                <dt className="text-[#A7F3D0]/70">Wilayah Aktif</dt>
                <dd className="mt-1 font-semibold text-white">
                  {formatLocationLabel(profileForm.location)}
                </dd>
              </div>
              <div>
                <dt className="text-[#A7F3D0]/70">Aktivitas Masuk</dt>
                <dd className="mt-1 font-mono font-medium text-white tabular-nums">
                  {user.lastLoginAt
                    ? formatDateByPreference(user.lastLoginAt, dateFormat, language)
                    : 'Sesi Saat Ini'}
                </dd>
              </div>
            </dl>

            <div className="border-t border-white/14 pt-4">
              <button
                type="button"
                onClick={onJumpToLocation}
                className="text-xs font-semibold text-[#6EE7B7] underline-offset-4 hover:underline"
              >
                Sesuaikan wilayah Indonesia lengkap di Bab 06 →
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={onSubmitProfile} className="space-y-6 lg:col-span-7">
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                Nama Lengkap *
              </label>
              <input
                required
                disabled={!editingProfile}
                value={profileForm.name}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full border-b border-[#064E3B]/22 bg-transparent py-2.5 text-sm font-semibold text-[#172B25] transition-colors outline-none focus:border-[#047857] disabled:opacity-65 dark:border-[#A7F3D0]/22 dark:text-[#EAF4F1]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                Username Komunitas
              </label>
              <input
                disabled={!editingProfile}
                placeholder="misal: sari.atelier"
                value={profileForm.username}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, username: e.target.value }))}
                className="w-full border-b border-[#064E3B]/22 bg-transparent py-2.5 font-mono text-sm font-medium text-[#172B25] transition-colors outline-none focus:border-[#047857] disabled:opacity-65 dark:border-[#A7F3D0]/22 dark:text-[#EAF4F1]"
              />
            </div>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                Alamat Email Terdaftar
              </label>
              <input
                readOnly
                value={user.email}
                className="w-full border-b border-[#064E3B]/14 bg-transparent py-2.5 text-sm text-[#3F5951] outline-none dark:border-[#A7F3D0]/14 dark:text-[#9BBDB3]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                Telepon Kontak (Privat)
              </label>
              <input
                disabled={!editingProfile}
                placeholder="+62 812-xxxx-xxxx"
                value={profileForm.contactPhone}
                onChange={(e) =>
                  setProfileForm((prev) => ({ ...prev, contactPhone: e.target.value }))
                }
                className="w-full border-b border-[#064E3B]/22 bg-transparent py-2.5 font-mono text-sm font-medium text-[#172B25] transition-colors outline-none focus:border-[#047857] disabled:opacity-65 dark:border-[#A7F3D0]/22 dark:text-[#EAF4F1]"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <span className="block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
              Peran di Ekosistem
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { value: 'owner' as const, title: 'Pemilik Material', sub: 'Bagikan stok berlebih' },
                { value: 'seeker' as const, title: 'Pencari Material', sub: 'Cari bahan & jasa' },
                { value: 'both' as const, title: 'Keduanya', sub: 'Berbagi & mencari' },
              ].map((opt) => {
                const active = profileForm.role === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!editingProfile}
                    onClick={() => setProfileForm((prev) => ({ ...prev, role: opt.value }))}
                    className={`rounded-2xl border p-3.5 text-left transition-colors disabled:opacity-70 ${
                      active
                        ? 'border-[#064E3B] bg-[#ECFDF5] text-[#064E3B] dark:border-[#6EE7B7] dark:bg-[#123128] dark:text-[#ECFDF5]'
                        : 'border-[#064E3B]/14 bg-white text-[#172B25] hover:border-[#047857]/40 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.title}</p>
                    <p className="mt-0.5 text-[11px] opacity-75">{opt.sub}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
              Komunitas, Studio, atau Usaha (Opsional)
            </label>
            <input
              disabled={!editingProfile}
              placeholder="Nama usaha kerajinan, konveksi, atau komunitas"
              value={profileForm.organization}
              onChange={(e) =>
                setProfileForm((prev) => ({ ...prev, organization: e.target.value }))
              }
              className="w-full border-b border-[#064E3B]/22 bg-transparent py-2.5 text-sm font-semibold text-[#172B25] transition-colors outline-none focus:border-[#047857] disabled:opacity-65 dark:border-[#A7F3D0]/22 dark:text-[#EAF4F1]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-[#3F5951] dark:text-[#9BBDB3]">
                Bio &amp; Catatan Praktik Sirkular
              </label>
              <span className="font-mono text-[11px] text-[#3F5951] tabular-nums dark:text-[#9BBDB3]">
                {profileForm.bio.length}/300
              </span>
            </div>
            <textarea
              rows={3}
              maxLength={300}
              disabled={!editingProfile}
              placeholder="Ceritakan minat daur ulang, jenis kain atau organik yang sering kamu olah..."
              value={profileForm.bio}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, bio: e.target.value }))}
              className="w-full rounded-2xl border border-[#064E3B]/18 bg-white p-3.5 text-sm leading-relaxed text-[#172B25] outline-none focus:border-[#047857] disabled:opacity-65 dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
            />
          </div>

          {savingProfile && (
            <SecondLifeInlineLoader variant="save" compact messageOverride="Menyimpan identitasmu..." />
          )}

          {editingProfile && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#064E3B]/12 pt-4 dark:border-[#A7F3D0]/12">
              <p className="text-xs text-[#3F5951] dark:text-[#9BBDB3]">
                Email dan nomor telepon tidak pernah dibuka ke publik tanpa izin.
              </p>
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
              >
                <Save className="h-3.5 w-3.5" />
                {savingProfile ? 'Menyimpan...' : 'Simpan Identitas'}
              </button>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}

interface PersonalizationSectionProps {
  appPrefs: AppPreferences;
  setAppPrefs: React.Dispatch<React.SetStateAction<AppPreferences>>;
  savingPrefs: boolean;
  onSavePreferences: (nextApp?: AppPreferences) => void;
}

const CATEGORY_SHOWCASE: Array<{
  key: 'ITEMS' | 'FOOD' | 'SERVICE';
  title: string;
  editorialTag: string;
  description: string;
}> = [
  {
    key: 'ITEMS',
    title: 'Textile & Material',
    editorialTag: '01 · Sirkular Serat',
    description: 'Kain perca, linen, denim sisa potong, kayu, dan material kriya siap olah ulang.',
  },
  {
    key: 'FOOD',
    title: 'Organic & Surplus',
    editorialTag: '02 · Siklus Pangan',
    description: 'Pangan layak konsumsi dan sisa organik terpilah untuk kompos terarah.',
  },
  {
    key: 'SERVICE',
    title: 'Repair & Service',
    editorialTag: '03 · Keahlian Lokal',
    description: 'Penjahit, bengkel perbaikan, upcycling, dan mitra pengolahan di seluruh Indonesia.',
  },
];

export function PersonalizationSection({
  appPrefs,
  setAppPrefs,
  savingPrefs,
  onSavePreferences,
}: PersonalizationSectionProps) {
  const chapter = SETTINGS_CHAPTERS[1];
  const sampleDate = '2026-12-24T10:30:00Z';
  const currentDateFormat = appPrefs.dateFormat ?? 'id_long';
  const currentDensity = appPrefs.interfaceDensity ?? 'comfortable';

  const toggleCategory = (cat: 'ITEMS' | 'FOOD' | 'SERVICE') => {
    const exists = appPrefs.preferredCategories.includes(cat);
    const next = exists
      ? appPrefs.preferredCategories.filter((x) => x !== cat)
      : [...appPrefs.preferredCategories, cat];
    if (next.length === 0) return;
    setAppPrefs((p) => ({ ...p, preferredCategories: next }));
  };

  return (
    <section className="space-y-9">
      <ChapterHeader
        chapter={chapter}
        rightSlot={
          <button
            type="button"
            disabled={savingPrefs}
            onClick={() => onSavePreferences(appPrefs)}
            className="inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857]"
          >
            <Save className="h-3.5 w-3.5" />
            {savingPrefs ? 'Menyimpan...' : 'Simpan Personalisasi'}
          </button>
        }
      />

      {/* 1. Preferred Categories — Editorial Tri-Column */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
            Fokus Kategori Eksplorasi
          </h3>
          <span className="font-mono text-xs text-[#3F5951] tabular-nums dark:text-[#9BBDB3]">
            {appPrefs.preferredCategories.length} dari 3 dipilih
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {CATEGORY_SHOWCASE.map((item) => {
            const active = appPrefs.preferredCategories.includes(item.key);
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => toggleCategory(item.key)}
                className={`group flex flex-col justify-between rounded-[22px] border p-5 text-left transition-all duration-200 ${
                  active
                    ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7] dark:bg-[#0E362A]'
                    : 'border-[#064E3B]/15 bg-white text-[#172B25] hover:border-[#047857]/45 dark:border-[#A7F3D0]/15 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`font-mono text-[11px] ${
                      active ? 'text-[#A7F3D0]' : 'text-[#047857] dark:text-[#6EE7B7]'
                    }`}
                  >
                    {item.editorialTag}
                  </span>
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                      active
                        ? 'border-[#6EE7B7] bg-[#6EE7B7] text-[#022C22]'
                        : 'border-[#064E3B]/20 text-transparent dark:border-[#A7F3D0]/20'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                  </span>
                </div>

                <div className="mt-6 space-y-1.5">
                  <p className="font-serif-editorial text-2xl font-semibold leading-tight">
                    {item.title}
                  </p>
                  <p
                    className={`text-xs leading-relaxed ${
                      active ? 'text-[#D1FAE5]/85' : 'text-[#3F5951] dark:text-[#B4CDC6]'
                    }`}
                  >
                    {item.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Asymmetric Split: Preferred Indonesia Scope + Language, Date Format & Interface Density */}
      <div className="grid gap-8 border-t border-[#064E3B]/12 pt-8 lg:grid-cols-12 dark:border-[#A7F3D0]/12">
        <div className="space-y-4 lg:col-span-5">
          <div>
            <h3 className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
              Cakupan Wilayah Bawaan
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-[#3F5951] dark:text-[#9BBDB3]">
              Menjadi wilayah awal saat kamu membuka Beranda dan pencarian material.
            </p>
          </div>
          <select
            value={appPrefs.preferredLocation}
            onChange={(e) => setAppPrefs((p) => ({ ...p, preferredLocation: e.target.value }))}
            className="w-full rounded-2xl border border-[#064E3B]/20 bg-white px-4 py-3 text-sm font-semibold text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
          >
            <optgroup label="Seluruh Indonesia &amp; 38 Provinsi">
              {LOCATION_FILTER_OPTIONS.map((loc) => (
                <option key={loc.value} value={loc.value}>
                  {loc.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Kota &amp; Hub Utama Indonesia">
              {LOCATION_OPTIONS.map((loc) => (
                <option key={loc.value} value={loc.value}>
                  {loc.fullLabel}
                </option>
              ))}
            </optgroup>
          </select>

          <div className="rounded-2xl bg-[#FAF8F2] p-4 dark:bg-[#102B23]">
            <p className="text-[11px] font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
              Wilayah aktif saat ini
            </p>
            <p className="font-serif-editorial mt-1 text-xl font-semibold text-[#172B25] dark:text-white">
              {formatLocationLabel(appPrefs.preferredLocation, true)}
            </p>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-7">
          {/* Language */}
          <div className="space-y-2.5">
            <span className="block text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
              Bahasa Antarmuka
            </span>
            <div className="grid grid-cols-2 gap-3">
              {[
                { value: 'id' as const, label: 'Bahasa Indonesia', note: 'Bawaan ekosistem Nusantara' },
                { value: 'en' as const, label: 'English', note: 'Label inti & penanggalan internasional' },
              ].map((lang) => {
                const active = appPrefs.language === lang.value;
                return (
                  <button
                    key={lang.value}
                    type="button"
                    onClick={() => setAppPrefs((p) => ({ ...p, language: lang.value }))}
                    className={`rounded-2xl border p-4 text-left transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#ECFDF5] text-[#064E3B] dark:border-[#6EE7B7] dark:bg-[#123128] dark:text-[#ECFDF5]'
                        : 'border-[#064E3B]/14 bg-white text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                    }`}
                  >
                    <p className="text-xs font-bold">{lang.label}</p>
                    <p className="mt-1 text-[11px] opacity-75">{lang.note}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date Format with live preview */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                Format Penanggalan
              </span>
              <span className="font-mono text-xs text-[#047857] tabular-nums dark:text-[#6EE7B7]">
                Pratinjau: {formatDateByPreference(sampleDate, currentDateFormat, appPrefs.language)}
              </span>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { value: 'id_long' as const, label: 'Editorial', example: '24 Des 2026' },
                { value: 'numeric' as const, label: 'Numerik', example: '24/12/2026' },
                { value: 'iso' as const, label: 'Standar ISO', example: '2026-12-24' },
              ].map((fmt) => {
                const active = currentDateFormat === fmt.value;
                return (
                  <button
                    key={fmt.value}
                    type="button"
                    onClick={() => setAppPrefs((p) => ({ ...p, dateFormat: fmt.value }))}
                    className={`rounded-2xl border px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7] dark:bg-[#047857]'
                        : 'border-[#064E3B]/14 bg-white text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                    }`}
                  >
                    <span className="block text-xs font-semibold">{fmt.label}</span>
                    <span className="mt-0.5 block font-mono text-[11px] opacity-80 tabular-nums">
                      {fmt.example}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interface Density */}
          <div className="space-y-2.5">
            <span className="block text-sm font-semibold text-[#172B25] dark:text-[#EAF4F1]">
              Kepadatan Antarmuka
            </span>
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  value: 'comfortable' as const,
                  label: 'Leluasa',
                  note: 'Ruang bernapas lega untuk membaca',
                },
                {
                  value: 'compact' as const,
                  label: 'Ringkas',
                  note: 'Lebih banyak baris terlihat sekaligus',
                },
              ].map((dens) => {
                const active = currentDensity === dens.value;
                return (
                  <button
                    key={dens.value}
                    type="button"
                    onClick={() => setAppPrefs((p) => ({ ...p, interfaceDensity: dens.value }))}
                    className={`rounded-2xl border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#ECFDF5] text-[#064E3B] dark:border-[#6EE7B7] dark:bg-[#123128] dark:text-[#ECFDF5]'
                        : 'border-[#064E3B]/14 bg-white text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#EAF4F1]'
                    }`}
                  >
                    <p className="text-xs font-bold">{dens.label}</p>
                    <p className="mt-0.5 text-[11px] opacity-75">{dens.note}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
