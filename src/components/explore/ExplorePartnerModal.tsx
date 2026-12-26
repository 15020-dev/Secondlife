import React, { useEffect, useState } from 'react';
import { Loader2, ShieldCheck, X } from 'lucide-react';
import { apiRequest, type ApiUser, type SessionConfig } from '../../lib/api.ts';
import {
  SERVICE_DIRECTORY_TYPES,
  type LocationHierarchyValue,
} from '../../shared/locationUtils.ts';
import { LocationPicker } from '../LocationPicker.tsx';

interface ExplorePartnerModalProps {
  open: boolean;
  session: SessionConfig;
  user: ApiUser;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

const COMMON_MATERIAL_TAGS = [
  'Kain Perca',
  'Katun',
  'Tenun',
  'Batik',
  'Denim',
  'Linen',
  'Poliester',
  'Tekstil Campuran',
];

export function ExplorePartnerModal({
  open,
  session,
  user,
  onClose,
  onSubmitted,
}: ExplorePartnerModalProps) {
  const [name, setName] = useState('');
  const [serviceType, setServiceType] = useState<string>('penjahit');
  const [description, setDescription] = useState('');
  const [acceptedMaterials, setAcceptedMaterials] = useState<string[]>(['Kain Perca']);
  const [publicAddress, setPublicAddress] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [operatingHours, setOperatingHours] = useState('');
  const [sourceNote, setSourceNote] = useState('');
  const [location, setLocation] = useState<LocationHierarchyValue>({
    provinceId: user.provinceId || '',
    regencyId: user.regencyId || '',
    districtId: user.districtId || '',
    villageId: user.villageId || '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const toggleMaterialTag = (tag: string) => {
    setAcceptedMaterials((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : [...prev, tag],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 3) {
      setError('Nama mitra jasa minimal 3 karakter.');
      return;
    }
    if (!location.provinceId || !location.regencyId) {
      setError('Pilih minimal provinsi dan kota/kabupaten lokasi umum mitra.');
      return;
    }
    if (publicAddress.trim().length < 5) {
      setError('Isi alamat area umum atau patokan publik (bukan alamat rumah pribadi).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message?: string }>(session, '/api/services/directory', {
        method: 'POST',
        body: {
          name: name.trim(),
          serviceType,
          description: description.trim(),
          acceptedMaterials,
          provinceId: location.provinceId,
          regencyId: location.regencyId,
          districtId: location.districtId || null,
          villageId: location.villageId || null,
          publicAddress: publicAddress.trim(),
          contactInfo: contactInfo.trim(),
          operatingHours: operatingHours.trim(),
          sourceNote: sourceNote.trim(),
        },
      });
      setName('');
      setDescription('');
      setPublicAddress('');
      setContactInfo('');
      setOperatingHours('');
      setSourceNote('');
      onSubmitted(
        res.message ||
          (user.isAdmin
            ? 'Mitra jasa berhasil ditambahkan dan diverifikasi.'
            : 'Usulan mitra berhasil dikirim dan menunggu verifikasi admin.'),
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim usulan mitra.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="propose-partner-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="sl-modal-surface sl-drawer-in flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#064E3B]/10 p-5 pb-3.5 sm:p-6 sm:pb-4 dark:border-[#A7F3D0]/12">
          <div>
            <h2 id="propose-partner-title" className="text-xl font-bold text-[#064E3B] dark:text-[#ECFDF5]">
              Usulkan Mitra Jasa Pendukung
            </h2>
            <p className="mt-1 text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
              {user.isAdmin
                ? 'Sebagai admin, mitra ini akan langsung berstatus terverifikasi.'
                : 'Usulan akan masuk antrean verifikasi admin sebelum tampil publik. Kami tidak menampilkan klaim kemitraan tanpa persetujuan.'}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Tutup formulir"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#064E3B]/14 bg-[#F8FAF8] text-[#172B25] transition-colors hover:bg-[#D1FAE5] hover:text-[#064E3B] disabled:opacity-50 dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#ECFDF5] dark:hover:bg-[#184035]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:p-6">
          {error && (
            <div className="rounded-xl border border-[#D12C4A]/30 bg-[#FDE8EC] px-3.5 py-2.5 text-xs font-bold text-[#B81D3B] dark:bg-[#3A1620] dark:text-[#FDA4AF]">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Nama Mitra / Usaha *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Penjahit Harapan Jaya"
                className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jenis Layanan *</span>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              >
                {SERVICE_DIRECTORY_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Material yang Ditangani</span>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_MATERIAL_TAGS.map((tag) => {
                const active = acceptedMaterials.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleMaterialTag(tag)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7] dark:bg-[#047857]'
                        : 'border-[#064E3B]/14 bg-white text-[#3F5951] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#092019] dark:text-[#A7D3C5] dark:hover:bg-[#123128]'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3.5 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
            <LocationPicker
              value={location}
              onChange={setLocation}
              required={false}
              showDistrict
              showVillage={false}
              label="Lokasi Umum Mitra (38 Provinsi Indonesia)"
            />
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Area / Alamat Publik *</span>
            <input
              type="text"
              required
              value={publicAddress}
              onChange={(e) => setPublicAddress(e.target.value)}
              placeholder="Contoh: Kawasan Jl. Sudirman, Kecamatan pusat usaha (area publik)"
              className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Deskripsi Layanan</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan layanan yang disediakan, kapasitas kerja, atau jenis proyek."
              className="w-full resize-none rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Kontak Publik (Opsional)</span>
              <input
                type="text"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="Akun bisnis / jam hubungi"
                className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jam Operasional</span>
              <input
                type="text"
                value={operatingHours}
                onChange={(e) => setOperatingHours(e.target.value)}
                placeholder="Contoh: Senin–Sabtu, 09.00–17.00"
                className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
              Catatan Sumber / Persetujuan (Opsional)
            </span>
            <input
              type="text"
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
              placeholder="Contoh: Diusulkan dengan izin pemilik usaha"
              className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
            />
          </label>

          <div className="flex items-start gap-2 rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] px-3.5 py-2.5 text-xs font-medium text-[#064E3B] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
            <span>
              Jangan cantumkan alamat rumah pribadi atau nomor pribadi tanpa izin pemilik layanan.
            </span>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="sl-btn-secondary min-h-[44px] rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="sl-btn-primary inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 text-sm font-bold disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {user.isAdmin ? 'Simpan & Verifikasi' : 'Kirim Usulan Mitra'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
