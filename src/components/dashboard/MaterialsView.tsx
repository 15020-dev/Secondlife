import { useEffect, useState } from 'react';
import { ContextualSkeleton, SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';
import { EmptyBoxMascot } from '../SketchDoodles.tsx';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  apiRequest,
  type ApiUser,
  type MaterialAnalysisRecord,
  type MaterialRecord,
  type SessionConfig,
} from '../../lib/api.ts';
import {
  AVAILABILITY_LABELS,
  CATEGORY_TAXONOMY,
  CLEANLINESS_OPTIONS,
  CONDITION_OPTIONS,
  formatLocationLabel,
  formatPrice,
  formatWeight,
  ITEM_STATUS_FILTERS,
  ITEM_STATUS_LABELS,
  MATERIAL_TYPES,
  normalizeLocation,
  QUALITY_GRADES,
  type ItemStatusKey,
  type ListingGroup,
} from '../../shared/constants.ts';
import { cleanRegionName, type LocationHierarchyValue } from '../../shared/locationUtils.ts';
import { LocationPicker } from '../LocationPicker.tsx';
import { CategoryPlaceholderArt } from '../SketchDoodles.tsx';

interface MaterialsViewProps {
  session: SessionConfig;
  user: ApiUser;
  refreshTick: number;
  initialGroup?: ListingGroup;
  autoOpenForm?: boolean;
  onConsumedAutoOpen?: () => void;
  onDataChanged: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}

interface AnalysisPreview {
  predictedCategory: string;
  predictedType: string;
  visualCharacteristics: string;
  estimatedCondition: string;
  recommendations: string[];
  confidence: string;
  missingInfo: string[];
  verificationNotes: string;
  thinkingSummary: string;
  modelUsed: string;
}

const makeEmptyForm = (group: ListingGroup = 'ITEMS') => ({
  name: '',
  listingGroup: group,
  category: CATEGORY_TAXONOMY[group][0] as string,
  itemStatus: 'barang_bekas' as ItemStatusKey,
  materialType:
    group === 'FOOD'
      ? 'Makanan Layak'
      : group === 'SERVICE'
        ? 'Layanan / Jasa'
        : (MATERIAL_TYPES[0] as string),
  quantity: '1',
  unit: group === 'SERVICE' ? 'slot' : 'kg',
  color: 'Campuran',
  condition:
    group === 'FOOD'
      ? 'Masih Segar & Layak'
      : group === 'SERVICE'
        ? 'Tersedia Sesuai Jadwal'
        : (CONDITION_OPTIONS[1] as string),
  cleanliness:
    group === 'FOOD'
      ? 'Kemasan Tertutup Rapi'
      : (CLEANLINESS_OPTIONS[0] as string),
  qualityGrade: 'A' as 'A' | 'B' | 'C',
  location: '',
  provinceId: '',
  regencyId: '',
  districtId: '',
  villageId: '',
  pickupAddressPrivate: '',
  isFree: true,
  priceAmount: '',
  distanceLabel: 'Sekitar lokasi',
  pickupMethod: 'Ambil langsung di titik umum atau janji temu',
  handlingRule: '',
  imageUrl: '',
  description: '',
  isDraft: false,
});

export function MaterialsView({
  session,
  user,
  refreshTick,
  initialGroup,
  autoOpenForm,
  onConsumedAutoOpen,
  onDataChanged,
  onNotify,
}: MaterialsViewProps) {
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<'all' | 'mine'>(user.role === 'owner' ? 'mine' : 'all');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | ListingGroup>('ALL');
  const [sortBy, setSortBy] = useState('newest');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(makeEmptyForm('ITEMS'));
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  // Scan / Analisis AI (opsional)
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<AnalysisPreview | null>(null);
  const [savedAnalysis, setSavedAnalysis] = useState<MaterialAnalysisRecord | null>(null);
  const [showThinking, setShowThinking] = useState(false);

  const loadMaterials = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        scope,
        search,
        group: groupFilter,
        sort: sortBy,
      });
      const res = await apiRequest<{ materials: MaterialRecord[] }>(
        session,
        `/api/materials?${qs.toString()}`,
      );
      setMaterials(res.materials);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar barang.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMaterials();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session.mode, scope, groupFilter, sortBy, refreshTick]);

  useEffect(() => {
    if (autoOpenForm) {
      setEditingId(null);
      setForm(makeEmptyForm(initialGroup || 'ITEMS'));
      setAiResult(null);
      setSavedAnalysis(null);
      setAiError('');
      setFormOpen(true);
      onConsumedAutoOpen?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenForm, initialGroup]);

  const openAddModal = (group: ListingGroup = 'ITEMS') => {
    setEditingId(null);
    setForm(makeEmptyForm(group));
    setAiResult(null);
    setSavedAnalysis(null);
    setAiError('');
    setFormOpen(true);
  };

  const openEditModal = (m: MaterialRecord) => {
    setEditingId(m.id);
    setForm({
      name: m.name,
      listingGroup: m.listingGroup || 'ITEMS',
      category: m.category,
      itemStatus: m.itemStatus || 'barang_bekas',
      materialType: m.materialType,
      quantity: String(m.quantity),
      unit: m.unit,
      color: m.color,
      condition: m.condition,
      cleanliness: m.cleanliness,
      qualityGrade: m.qualityGrade,
      location: normalizeLocation(m.location) || '',
      provinceId: m.provinceId || '',
      regencyId: m.regencyId || '',
      districtId: m.districtId || '',
      villageId: m.villageId || '',
      pickupAddressPrivate: '',
      isFree: m.isFree ?? true,
      priceAmount: m.priceAmount ? String(m.priceAmount) : '',
      distanceLabel: m.distanceLabel || 'Sekitar lokasi',
      pickupMethod: m.pickupMethod || '',
      handlingRule: m.handlingRule || '',
      imageUrl: m.imageUrl || '',
      description: m.description,
      isDraft: Boolean(m.isDraft),
    });
    setAiResult(null);
    setSavedAnalysis(m.latestAnalysis ?? null);
    setAiError('');
    setFormOpen(true);
  };

  const handleGroupChange = (nextGroup: ListingGroup) => {
    setForm((prev) => ({
      ...prev,
      listingGroup: nextGroup,
      category: CATEGORY_TAXONOMY[nextGroup][0],
      unit: nextGroup === 'SERVICE' ? 'slot' : prev.unit === 'slot' ? 'kg' : prev.unit,
    }));
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2_500_000) {
      onNotify('Ukuran foto maksimal 2,5 MB ya.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((prev) => ({ ...prev, imageUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleScanWithAi = async () => {
    if (!form.name.trim()) {
      setAiError('Tulis nama barang sebentar dulu ya sebelum Scan pakai AI.');
      return;
    }
    setAnalyzing(true);
    setAiError('');
    try {
      const res = await apiRequest<{
        analysis: AnalysisPreview;
        savedRecord: MaterialAnalysisRecord | null;
      }>(session, '/api/ai/analyze-material', {
        method: 'POST',
        body: {
          materialId: editingId ?? undefined,
          name: form.name,
          category: form.category,
          quantity: Number(form.quantity) || 1,
          unit: form.unit,
          color: form.color || 'Campuran',
          condition: form.condition,
          cleanliness: form.cleanliness,
          description: form.description,
          imageDataUrl: form.imageUrl,
        },
      });
      setAiResult(res.analysis);
      setSavedAnalysis(res.savedRecord);
      onNotify('Scan AI selesai! Kamu tetap bisa ubah hasilnya sebelum disimpan.', 'success');
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Fitur Scan AI lagi tidak tersedia. Kamu tetap bisa simpan manual ya.',
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAcceptAi = () => {
    if (!aiResult) return;
    setForm((prev) => ({
      ...prev,
      description: prev.description
        ? prev.description
        : `${aiResult.visualCharacteristics} Saran pemanfaatan: ${aiResult.recommendations.join(', ')}.`,
    }));
    onNotify('Hasil scan dimasukkan ke deskripsi. Cek lagi lalu tekan Simpan.', 'success');
  };

  const handleSave = async (e: React.FormEvent, saveAsDraft = false) => {
    e.preventDefault();
    const chosenLocation = normalizeLocation(form.location);
    if (!form.provinceId || !form.regencyId) {
      onNotify('Pilih provinsi dan kabupaten/kota lokasi material di Pulau Kalimantan.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        isDraft: saveAsDraft,
        location: chosenLocation || 'samarinda',
        provinceId: form.provinceId || null,
        regencyId: form.regencyId || null,
        districtId: form.districtId || null,
        villageId: form.villageId || null,
        privateAddressNote: form.pickupAddressPrivate.trim() || undefined,
        quantity: Number(form.quantity),
        priceAmount: form.isFree
          ? null
          : form.priceAmount.trim()
            ? Number(form.priceAmount)
            : null,
        verificationStatus: aiResult ? 'Terverifikasi' : undefined,
      };
      if (editingId) {
        await apiRequest(session, `/api/materials/${editingId}`, {
          method: 'PATCH',
          body: payload,
        });
        onNotify(
          saveAsDraft ? 'Listing disimpan sebagai draft.' : 'Perubahan barang sudah disimpan dan ditayangkan.',
          'success',
        );
      } else {
        await apiRequest(session, '/api/materials', {
          method: 'POST',
          body: payload,
        });
        onNotify(
          saveAsDraft
            ? 'Draft tersimpan! Kamu bisa mempublikasikannya kapan saja dari Profil atau daftar barang.'
            : 'Barang barumu sudah tayang di daftar komunitas!',
          'success',
        );
      }
      setFormOpen(false);
      await loadMaterials();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan barang.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (m: MaterialRecord) => {
    setTogglingId(m.id);
    const nextStatus = m.availabilityStatus === 'available' ? 'unavailable' : 'available';
    try {
      await apiRequest(session, `/api/materials/${m.id}`, {
        method: 'PATCH',
        body: { availabilityStatus: nextStatus },
      });
      onNotify(
        nextStatus === 'available'
          ? `"${m.name}" ditandai Tersedia.`
          : `"${m.name}" ditandai Tidak Tersedia.`,
        'success',
      );
      await loadMaterials();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah status ketersediaan.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (m: MaterialRecord) => {
    try {
      await apiRequest(session, `/api/materials/${m.id}`, { method: 'DELETE' });
      onNotify(`"${m.name}" sudah dihapus.`, 'success');
      setConfirmDeleteId(null);
      await loadMaterials();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menghapus barang.', 'error');
    }
  };

  const isCompostSelected =
    form.listingGroup === 'FOOD' && form.category.toLowerCase().includes('kompos');

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 animate-fade-up">
      {/* Header */}
      <div className="sl-bento-card flex flex-col justify-between gap-4 rounded-3xl border border-[#064E3B]/12 bg-[#FAF8F2] p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h1 className="font-heading text-xl font-bold tracking-tight text-[#172B25] sm:text-2xl">
            Tambah / Scan Barang
          </h1>
          <p className="mt-1 text-xs font-medium text-[#3F5951] sm:text-sm">
            Bagikan barang bekas, makanan layak, kompos, atau jasamu. Bisa pakai Scan Foto AI juga!
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('ITEMS')}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#064E3B] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#047857]"
        >
          <Plus className="h-4 w-4" />
          Tambah / Scan Barang
        </button>
      </div>

      {/* Filter Bar */}
      <div className="sl-bento-card flex flex-col justify-between gap-3 rounded-2xl border border-[#064E3B]/12 bg-white p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#064E3B]/14 bg-[#ECFDF5]/60 p-1">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                scope === 'mine' ? 'bg-[#064E3B] text-white' : 'text-[#172B25]'
              }`}
            >
              Punya Saya
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition-colors ${
                scope === 'all' ? 'bg-[#064E3B] text-white' : 'text-[#172B25]'
              }`}
            >
              Semua Tersedia
            </button>
          </div>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value as 'ALL' | ListingGroup)}
            className="sketch-input rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-[#172B25] outline-none"
          >
            <option value="ALL">Semua Grup</option>
            <option value="ITEMS">ITEMS</option>
            <option value="FOOD">FOOD</option>
            <option value="SERVICE">SERVICE</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="sketch-input rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-[#172B25] outline-none"
          >
            <option value="newest">Terbaru</option>
            <option value="qty_desc">Jumlah terbanyak</option>
            <option value="free_first">Gratis dulu</option>
            <option value="name">Nama A–Z</option>
          </select>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadMaterials();
          }}
          className="sketch-input flex items-center gap-2 rounded-xl bg-[#F8FAF8] px-3 py-1.5"
        >
          <Search className="h-4 w-4 text-[#047857]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari barang, warna, lokasi..."
            className="w-full bg-transparent text-xs font-semibold text-[#172B25] outline-none lg:w-56"
          />
        </form>
      </div>

      {/* Grid Barang */}
      {loading ? (
        <ContextualSkeleton
          variant="cards"
          count={6}
          label={search.trim() ? 'Mencari material yang cocok...' : 'Memuat inventaris material...'}
        />
      ) : materials.length === 0 ? (
        <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center">
          <EmptyBoxMascot className="h-20 w-20" />
          <p className="font-heading text-lg font-bold text-[#064E3B]">Belum ada barang di sini.</p>
          <p className="max-w-md text-sm font-medium text-[#3F5951]">
            Yuk, tambahkan barang bekas, sisa bahan, makanan, atau jasa yang masih bermanfaat.
          </p>
          <button
            type="button"
            onClick={() => openAddModal('ITEMS')}
            className="mt-1 inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#047857]"
          >
            <Camera className="h-4 w-4" />
            Tambahkan Barang
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {materials.map((m) => {
            const isMine = m.ownerId === user.id;
            const hasPhoto = Boolean(m.imageUrl && m.imageUrl.trim().length > 0);
            return (
              <div
                key={m.id}
                className="sl-eco-card flex flex-col overflow-hidden rounded-2xl border border-[#064E3B]/12 bg-white"
              >
                <div className="relative aspect-[16/10] border-b border-[#064E3B]/10 bg-[#ECFDF5]">
                  {hasPhoto ? (
                    <img
                      src={m.imageUrl}
                      alt={m.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CategoryPlaceholderArt group={m.listingGroup} category={m.category} />
                  )}
                  <span className="absolute top-2.5 left-2.5 rounded-md border border-[#064E3B]/14 bg-white/95 px-2 py-0.5 text-[10px] font-bold text-[#064E3B]">
                    {m.listingGroup} · {ITEM_STATUS_LABELS[m.itemStatus] || m.itemStatus}
                  </span>
                  <span className="absolute bottom-2.5 left-2.5 rounded-md border border-[#064E3B]/14 bg-[#FAF8F2]/95 px-2 py-0.5 text-xs font-bold text-[#172B25] tabular-nums">
                    {formatWeight(m.quantity, m.unit)} · {formatPrice(m.isFree, m.priceAmount)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#3F5951]">
                    <span className="truncate">{m.category}</span>
                    <span className="shrink-0 font-bold text-[#047857]">
                      {AVAILABILITY_LABELS[m.availabilityStatus] || m.availabilityStatus}
                    </span>
                  </div>
                  <h3 className="font-heading mt-1 text-base font-bold leading-snug text-[#172B25]">
                    {m.name}
                  </h3>
                  <p className="mt-1 text-xs font-medium text-[#3F5951]">
                    {m.publicAreaLabel || formatLocationLabel(m.location)} · {m.condition}
                  </p>
                  {isMine && (
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#064E3B]/10 pt-3">
                      <button
                        type="button"
                        disabled={togglingId === m.id}
                        onClick={() => handleToggleAvailability(m)}
                        className={`rounded-lg border border-[#064E3B]/14 px-2.5 py-1 text-[11px] font-bold transition-colors ${
                          m.availabilityStatus === 'available'
                            ? 'bg-[#ECFDF5] text-[#064E3B] hover:bg-[#D1FAE5]'
                            : 'bg-[#FAF8F2] text-[#3F5951]'
                        }`}
                      >
                        {togglingId === m.id
                          ? 'Menyimpan...'
                          : m.availabilityStatus === 'available'
                            ? 'Nonaktifkan'
                            : 'Aktifkan'}
                      </button>

                      {confirmDeleteId === m.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            className="rounded-lg bg-[#D12C4A] px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Ya, Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-[#064E3B]/14 bg-white px-2 py-1 text-[11px] font-bold text-[#172B25]"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(m)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#064E3B]/14 bg-[#FAF8F2] px-3 py-1 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5]"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(m.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#FDE8EC] px-3 py-1 text-xs font-bold text-[#A11D38] transition-colors hover:bg-[#D12C4A] hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Hapus
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Scan Barang */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#022C22]/55 p-3 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="sl-bento-card my-6 w-full max-w-3xl overflow-hidden rounded-3xl border border-[#064E3B]/15 bg-white shadow-[0_24px_64px_rgba(2,44,34,0.3)]">
            <div className="flex items-center justify-between border-b border-[#064E3B]/10 bg-white px-5 py-4">
              <h2 className="font-heading text-lg font-bold text-[#064E3B]">
                {editingId ? 'Ubah Data Barang' : 'Tambah / Scan Barang Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ECFDF5] text-[#064E3B] transition-colors hover:bg-[#D1FAE5]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={handleSave}
              className="max-h-[82vh] space-y-5 overflow-y-auto bg-white p-5"
            >
              {/* Foto + Scan AI */}
              <div className="grid items-start gap-4 sm:grid-cols-12">
                <div className="aspect-[4/3] overflow-hidden rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] sm:col-span-5">
                  {form.imageUrl ? (
                    <img
                      src={form.imageUrl}
                      alt="Pratinjau foto"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CategoryPlaceholderArt group={form.listingGroup} category={form.category} />
                  )}
                </div>
                <div className="space-y-2.5 sm:col-span-7">
                  <p className="font-heading text-base font-bold text-[#064E3B]">Foto Barang</p>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#064E3B]/16 bg-[#FAF8F2] px-4 py-2 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5]">
                    <Upload className="h-4 w-4" />
                    Unggah Foto (maks 2,5 MB)
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                  </label>
                  <p className="text-xs font-medium text-[#3F5951]">
                    Gunakan foto asli barang (JPEG, PNG, atau WebP, maks 2,5 MB). Jika belum ada foto, ilustrasi kategori akan ditampilkan otomatis.
                  </p>
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, imageUrl: '' }))}
                      className="rounded-lg border border-[#D12C4A]/20 bg-[#FDE8EC] px-3 py-1 text-[11px] font-bold text-[#A11D38]"
                    >
                      Hapus Foto
                    </button>
                  )}
                </div>
              </div>

              {/* Pilih Grup: ITEMS / FOOD / SERVICE */}
              <div>
                <p className="mb-1.5 text-xs font-bold text-[#172B25]">Pilih Jenis Daftar</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['ITEMS', 'FOOD', 'SERVICE'] as ListingGroup[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleGroupChange(g)}
                      className={`rounded-xl border border-[#064E3B]/14 px-3 py-2.5 text-sm font-bold transition-all ${
                        form.listingGroup === g
                          ? g === 'ITEMS'
                            ? 'bg-[#064E3B] text-white shadow-sm'
                            : g === 'FOOD'
                              ? 'bg-[#FAF8F2] text-[#064E3B] ring-1 ring-[#064E3B]/25'
                              : 'bg-[#D1FAE5] text-[#064E3B] ring-1 ring-[#047857]/30'
                          : 'bg-white text-[#3F5951] hover:bg-[#F8FAF8]'
                      }`}
                    >
                      {g === 'FOOD' ? 'FOOD, etc' : g}
                    </button>
                  ))}
                </div>
              </div>

              {isCompostSelected && (
                <div className="flex items-start gap-2 rounded-xl border border-[#287A70]/15 bg-[#D9E5C3] p-3 text-xs font-bold text-[#133A35]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Kategori ini khusus <strong>sisa organik untuk kompos</strong> — pastikan tidak dicampur dengan makanan layak konsumsi.
                  </span>
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-extrabold">
                    Nama Barang / Jasa <span className="text-[#B81D3B]">*</span>
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Masukkan nama barang atau jasa"
                    className="sketch-input w-full rounded-xl px-3.5 py-2 text-sm font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Kategori</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                  >
                    {CATEGORY_TAXONOMY[form.listingGroup].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Status Barang</label>
                  <select
                    value={form.itemStatus}
                    onChange={(e) =>
                      setForm({ ...form, itemStatus: e.target.value as ItemStatusKey })
                    }
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                  >
                    {ITEM_STATUS_FILTERS.filter((f) => f.key !== 'semua').map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">
                    Jumlah & Satuan <span className="text-[#B81D3B]">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={form.quantity}
                      onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                      className="sketch-input w-full rounded-xl px-3 py-2 font-mono text-sm font-bold tabular-nums outline-none"
                    />
                    <select
                      value={form.unit}
                      onChange={(e) => setForm({ ...form, unit: e.target.value })}
                      className="sketch-input rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                    >
                      <option value="kg">kg</option>
                      <option value="buah">buah</option>
                      <option value="pack">pack</option>
                      <option value="meter">meter</option>
                      <option value="slot">slot</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Kondisi</label>
                  <select
                    value={form.condition}
                    onChange={(e) => setForm({ ...form, condition: e.target.value })}
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                  >
                    {CONDITION_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 rounded-xl border border-[#287A70]/15 bg-[#F5F5F2] p-3.5 space-y-3">
                  <LocationPicker
                    label="Lokasi Material (boleh berbeda dari domisili profil)"
                    value={{
                      provinceId: form.provinceId,
                      regencyId: form.regencyId,
                      districtId: form.districtId,
                      villageId: form.villageId,
                    }}
                    onChange={(next: LocationHierarchyValue) => {
                      const slug = cleanRegionName(next.regencyName || '')
                        .replace(/^kota\s+/i, '')
                        .replace(/^kabupaten\s+/i, '')
                        .trim()
                        .toLowerCase();
                      setForm((prev) => ({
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
                    required
                    helperText="Publik hanya melihat provinsi, kabupaten/kota, dan kecamatan/kelurahan umum."
                  />
                  <div>
                    <label className="mb-1 block text-[11px] font-extrabold text-[#374151]">
                      Patokan / Alamat Pengambilan Privat (opsional — tidak ditampilkan ke publik)
                    </label>
                    <input
                      type="text"
                      value={form.pickupAddressPrivate}
                      onChange={(e) => setForm({ ...form, pickupAddressPrivate: e.target.value })}
                      placeholder="Contoh: Dekat pos RT atau gerbang sekolah (hanya dibagikan setelah permintaan disetujui)"
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Harga</label>
                  <div className="flex items-center gap-2">
                    <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[#287A70]/15 bg-[#E8F6F3] px-3 py-2 text-xs font-extrabold">
                      <input
                        type="checkbox"
                        checked={form.isFree}
                        onChange={(e) =>
                          setForm({ ...form, isFree: e.target.checked, priceAmount: '' })
                        }
                      />
                      Gratis
                    </label>
                    {!form.isFree && (
                      <input
                        type="number"
                        min="0"
                        value={form.priceAmount}
                        onChange={(e) => setForm({ ...form, priceAmount: e.target.value })}
                        placeholder="Kosong = belum ditentukan"
                        className="sketch-input w-full rounded-xl px-3 py-2 text-xs font-bold outline-none"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Jenis Bahan</label>
                  <select
                    value={form.materialType}
                    onChange={(e) => setForm({ ...form, materialType: e.target.value })}
                    className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-sm font-bold outline-none"
                  >
                    {MATERIAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-extrabold">Kebersihan & Kualitas</label>
                  <div className="flex gap-2">
                    <select
                      value={form.cleanliness}
                      onChange={(e) => setForm({ ...form, cleanliness: e.target.value })}
                      className="sketch-input w-full rounded-xl bg-white px-2.5 py-2 text-xs font-bold outline-none"
                    >
                      {CLEANLINESS_OPTIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      value={form.qualityGrade}
                      onChange={(e) =>
                        setForm({ ...form, qualityGrade: e.target.value as 'A' | 'B' | 'C' })
                      }
                      className="sketch-input rounded-xl bg-white px-2.5 py-2 text-xs font-bold outline-none"
                    >
                      {QUALITY_GRADES.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-extrabold">Deskripsi Singkat</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Ceritakan kondisi, ukuran, atau cara pemakaian yang cocok..."
                    className="sketch-input w-full rounded-xl px-3 py-2 text-sm font-semibold outline-none"
                  />
                </div>
              </div>

              {/* Panel Scan Barang AI */}
              <div className="space-y-3 rounded-2xl border border-[#064E3B]/12 bg-[#ECFDF5]/60 p-4">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-heading text-base font-bold text-[#064E3B]">
                      Bantu Isi Deskripsi dari Foto (Opsional)
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[#3F5951]">
                      Tidak wajib digunakan. Hasil identifikasi dari foto dapat kurang akurat dan harus kamu periksa kembali sebelum disimpan. Jika layanan analisis foto tidak aktif di server, kamu tetap bisa mengisi manual.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleScanWithAi}
                    disabled={analyzing}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60"
                  >
                    <Camera className="h-4 w-4" />
                    {analyzing ? 'Memindai...' : aiResult ? 'Scan Ulang' : 'Scan Barang'}
                  </button>
                </div>

                {analyzing && (
                  <SecondLifeInlineLoader variant="analyze" compact />
                )}

                {aiError && (
                  <div className="rounded-lg border border-[#D12C4A]/20 bg-[#FDE8EC] p-2.5 text-xs font-bold text-[#A11D38]">
                    {aiError}
                  </div>
                )}

                {aiResult && (
                  <div className="space-y-2 rounded-xl border border-[#064E3B]/12 bg-white p-3.5 text-xs">
                    <div className="flex flex-wrap justify-between gap-2 font-bold">
                      <span>Perkiraan: {aiResult.predictedType}</span>
                      <span className="text-[#047857]">Keyakinan: {aiResult.confidence}</span>
                    </div>
                    <p className="font-medium text-[#172B25]">{aiResult.visualCharacteristics}</p>
                    <p className="font-medium text-[#3F5951]">
                      Ide pemanfaatan: {aiResult.recommendations.join(' · ')}
                    </p>
                    {aiResult.thinkingSummary && (
                      <button
                        type="button"
                        onClick={() => setShowThinking((v) => !v)}
                        className="inline-flex items-center gap-1 font-bold text-[#064E3B]"
                      >
                        {showThinking ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        Catatan penalaran
                      </button>
                    )}
                    {showThinking && aiResult.thinkingSummary && (
                      <p className="rounded-lg bg-[#ECFDF5]/60 p-2 font-medium text-[#3F5951]">
                        {aiResult.thinkingSummary}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleAcceptAi}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#064E3B] px-3 py-1.5 font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Masukkan ke Deskripsi
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiResult(null)}
                        className="rounded-lg border border-[#064E3B]/14 bg-white px-3 py-1.5 font-bold"
                      >
                        Edit Manual Aja
                      </button>
                    </div>
                  </div>
                )}

                {savedAnalysis && !aiResult && (
                  <p className="text-xs font-medium text-[#3F5951]">
                    Scan sebelumnya: <strong>{savedAnalysis.predictedType}</strong>
                  </p>
                )}
              </div>

              {saving && (
                <SecondLifeInlineLoader variant="save" compact />
              )}

              <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#064E3B]/10 pt-3">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="rounded-full border border-[#064E3B]/14 bg-white px-4 py-2 text-sm font-bold text-[#172B25]"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={(e) => handleSave(e, true)}
                  className="rounded-full border border-[#064E3B]/14 bg-[#FAF8F2] px-4 py-2 text-sm font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : 'Simpan sebagai Draft'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-full bg-[#064E3B] px-6 py-2 text-sm font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60"
                >
                  {saving ? 'Menyimpan...' : editingId ? 'Simpan & Tayangkan' : 'Publikasikan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
