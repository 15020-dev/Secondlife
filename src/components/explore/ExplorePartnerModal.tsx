import React, { useState } from 'react';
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
    provinceId: '64',
    provinceName: 'Kalimantan Timur',
    regencyId: '64.72',
    regencyName: 'Kota Samarinda',
    districtId: '',
    villageId: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      onClick={onClose}
    >
      <div
        className="sl-glass-card sl-drawer-in max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#064E3B]/10 pb-3.5">
          <div>
            <h2 id="propose-partner-title" className="text-xl font-bold text-[#064E3B]">
              Usulkan Mitra Jasa Pendukung
            </h2>
            <p className="mt-1 text-xs font-medium text-[#3F5951]">
              {user.isAdmin
                ? 'Sebagai admin, mitra ini akan langsung berstatus terverifikasi.'
                : 'Usulan akan masuk antrean verifikasi admin sebelum tampil publik. Kami tidak menampilkan klaim kemitraan tanpa persetujuan.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup formulir"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#064E3B]/14 bg-[#F8FAF8] text-[#172B25] transition-colors hover:bg-[#D1FAE5] hover:text-[#064E3B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border-2 border-[#B81D3B] bg-[#FDE8EC] px-3.5 py-2.5 text-xs font-bold text-[#B81D3B]">
              {error}
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-[#133A35]">Nama Mitra / Usaha *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Penjahit Harapan Jaya"
                className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-[#133A35]">Jenis Layanan *</span>
              <select
                value={serviceType}
                onChange={(e) => setServiceType(e.target.value)}
                className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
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
            <span className="text-xs font-extrabold text-[#133A35]">Material yang Ditangani</span>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_MATERIAL_TAGS.map((tag) => {
                const active = acceptedMaterials.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleMaterialTag(tag)}
                    className={`rounded-lg border border-[#287A70]/15 px-2.5 py-1 text-xs font-bold transition-colors ${
                      active ? 'bg-[#DDF1EA] text-[#17675F]' : 'bg-white text-[#4D4D46] hover:bg-[#F5F5F2]'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3.5">
            <LocationPicker
              value={location}
              onChange={setLocation}
              required={false}
              showDistrict
              showVillage={false}
              label="Lokasi Umum Mitra (Default: Samarinda)"
            />
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold text-[#133A35]">Area / Alamat Publik *</span>
            <input
              type="text"
              required
              value={publicAddress}
              onChange={(e) => setPublicAddress(e.target.value)}
              placeholder="Contoh: Kawasan Jl. Antasari, Kec. Samarinda Ulu (area usaha publik)"
              className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold text-[#133A35]">Deskripsi Layanan</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan layanan yang disediakan, kapasitas kerja, atau jenis proyek."
              className="sketch-input w-full resize-none rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-[#133A35]">Kontak Publik (Opsional)</span>
              <input
                type="text"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="Akun bisnis / jam hubungi"
                className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-extrabold text-[#133A35]">Jam Operasional</span>
              <input
                type="text"
                value={operatingHours}
                onChange={(e) => setOperatingHours(e.target.value)}
                placeholder="Contoh: Senin–Sabtu, 09.00–17.00"
                className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-extrabold text-[#133A35]">
              Catatan Sumber / Persetujuan (Opsional)
            </span>
            <input
              type="text"
              value={sourceNote}
              onChange={(e) => setSourceNote(e.target.value)}
              placeholder="Contoh: Diusulkan dengan izin pemilik usaha"
              className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-semibold text-[#133A35] outline-none"
            />
          </label>

          <div className="flex items-start gap-2 rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] px-3.5 py-2.5 text-[11px] font-medium text-[#064E3B]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#047857]" />
            <span>
              Jangan cantumkan alamat rumah pribadi atau nomor pribadi tanpa izin pemilik layanan.
            </span>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="sketch-btn min-h-[44px] rounded-xl bg-white px-4 text-sm font-semibold text-[#172B25]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="sketch-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-bold text-white hover:bg-[#047857] disabled:opacity-60"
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
