import { useCallback, useEffect, useRef, useState } from 'react';
import { ContextualSkeleton, SecondLifeInlineLoader } from '../SecondLifeLoader.tsx';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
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
  formatRupiahDigits,
  formatWeight,
  ITEM_STATUS_FILTERS,
  ITEM_STATUS_LABELS,
  MANDATORY_PRICE_ERROR,
  MATERIAL_TYPES,
  normalizeLocation,
  parseRupiahInput,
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
  usedLlm?: boolean;
  fallbackReason?: 'no_api_key' | 'timeout' | 'llm_error' | null;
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [scope, setScope] = useState<'all' | 'mine' | 'archived'>(user.role === 'owner' ? 'mine' : 'all');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | ListingGroup>('ALL');
  const [sortBy, setSortBy] = useState('newest');

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(makeEmptyForm('ITEMS'));
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const formBodyRef = useRef<HTMLDivElement | null>(null);

  // Scan / Analisis AI (opsional)
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiResult, setAiResult] = useState<AnalysisPreview | null>(null);
  const [savedAnalysis, setSavedAnalysis] = useState<MaterialAnalysisRecord | null>(null);
  const [showThinking, setShowThinking] = useState(false);

  const loadMaterials = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const qs = new URLSearchParams({
        scope: scope === 'archived' ? 'mine' : scope,
        status: scope === 'archived' ? 'archived' : 'Semua',
        search,
        group: groupFilter,
        sort: sortBy,
      });
      const res = await apiRequest<{ materials: MaterialRecord[] }>(
        session,
        `/api/materials?${qs.toString()}`,
        { signal: controller.signal },
      );
      if (!controller.signal.aborted) {
        setMaterials(Array.isArray(res.materials) ? res.materials : []);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Gagal memuat daftar barang.';
      setLoadError(msg);
      onNotify(msg, 'error');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [session, scope, search, groupFilter, sortBy, onNotify]);

  useEffect(() => {
    loadMaterials();
    return () => {
      loadAbortRef.current?.abort();
    };
  }, [loadMaterials, refreshTick]);

  useEffect(() => {
    if (!formOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) {
        setFormOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [formOpen, saving]);

  useEffect(() => {
    if (autoOpenForm) {
      setEditingId(null);
      setForm(makeEmptyForm(initialGroup || 'ITEMS'));
      setFormError(null);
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
    setFormError(null);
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
      pickupAddressPrivate: m.pickupAddressPrivate || '',
      priceAmount:
        m.priceAmount && m.priceAmount > 0 ? formatRupiahDigits(m.priceAmount) : '',
      distanceLabel: m.distanceLabel || 'Sekitar lokasi',
      pickupMethod: m.pickupMethod || '',
      handlingRule: m.handlingRule || '',
      imageUrl: m.imageUrl || '',
      description: m.description,
      isDraft: Boolean(m.isDraft),
    });
    setFormError(null);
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
          // Backend metadata analysis does not inspect raw image pixels; skip multi-MB base64 upload to prevent slow requests/timeouts.
          hasImage: Boolean(form.imageUrl),
        },
      });
      setAiResult(res.analysis);
      setSavedAnalysis(res.savedRecord);
      onNotify(
        res.analysis.usedLlm === false
          ? 'Analisis awal memakai aturan lokal (AI sedang lambat/tidak aktif). Periksa kembali sebelum disimpan.'
          : 'Scan AI selesai! Kamu tetap bisa ubah hasilnya sebelum disimpan.',
        'success',
      );
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : 'Fitur Scan AI sedang tidak tersedia. Klik Coba Lagi atau lanjutkan isi manual.',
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
    if (saving) return;
    setFormError(null);

    if (form.name.trim().length < 2) {
      const msg = 'Tuliskan nama barang atau jasa minimal 2 karakter.';
      setFormError(msg);
      onNotify(msg, 'error');
      formBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const qtyNum = Number(form.quantity);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      const msg = 'Jumlah stok harus lebih besar dari 0.';
      setFormError(msg);
      onNotify(msg, 'error');
      formBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const chosenLocation = normalizeLocation(form.location);
    if (!form.provinceId || !form.regencyId) {
      const msg = 'Pilih provinsi dan kabupaten/kota lokasi material di Indonesia.';
      setFormError(msg);
      onNotify(msg, 'error');
      formBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const parsedPrice = parseRupiahInput(form.priceAmount);
    if (parsedPrice === null) {
      setFormError(MANDATORY_PRICE_ERROR);
      onNotify(MANDATORY_PRICE_ERROR, 'error');
      formBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        name: form.name.trim(),
        isDraft: saveAsDraft,
        location: chosenLocation || form.regencyId || form.provinceId || 'indonesia',
        provinceId: form.provinceId || null,
        regencyId: form.regencyId || null,
        districtId: form.districtId || null,
        villageId: form.villageId || null,
        pickupAddressPrivate: form.pickupAddressPrivate.trim() || undefined,
        quantity: qtyNum,
        isFree: false,
        priceAmount: parsedPrice,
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
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan barang.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAvailability = async (m: MaterialRecord) => {
    if (togglingId === m.id) return;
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
    if (deletingId !== null) return;
    setDeletingId(m.id);
    try {
      await apiRequest(session, `/api/materials/${m.id}`, { method: 'DELETE' });
      onNotify(`"${m.name}" dipindahkan ke Arsip.`, 'success');
      setConfirmDeleteId(null);
      await loadMaterials();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengarsipkan barang.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleRestore = async (m: MaterialRecord) => {
    if (restoringId !== null) return;
    setRestoringId(m.id);
    try {
      await apiRequest(session, `/api/materials/${m.id}/restore`, { method: 'POST' });
      onNotify(`"${m.name}" berhasil dipulihkan dan tampil lagi.`, 'success');
      await loadMaterials();
      onDataChanged();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulihkan barang dari arsip.', 'error');
    } finally {
      setRestoringId(null);
    }
  };

  const isCompostSelected =
    form.listingGroup === 'FOOD' && form.category.toLowerCase().includes('kompos');

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 animate-fade-up">
      {/* Header */}
      <div className="sl-bento-card flex flex-col justify-between gap-4 rounded-3xl border border-[#064E3B]/12 bg-[#FAF8F2] p-5 sm:flex-row sm:items-center sm:p-6 dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
        <div>
          <h1 className="font-heading text-xl font-bold tracking-tight text-[#172B25] sm:text-2xl dark:text-[#ECFDF5]">
            Tambah / Scan Barang
          </h1>
          <p className="mt-1 text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
            Bagikan barang bekas, makanan layak, kompos, atau jasamu. Bisa pakai Scan Foto AI juga!
          </p>
        </div>
        <button
          type="button"
          onClick={() => openAddModal('ITEMS')}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#064E3B] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#047857] dark:bg-[#047857] dark:hover:bg-[#059669]"
        >
          <Plus className="h-4 w-4" />
          Tambah / Scan Barang
        </button>
      </div>

      {/* Filter Bar */}
      <div className="sl-bento-card flex flex-col justify-between gap-3 rounded-2xl border border-[#064E3B]/12 bg-white p-3.5 sm:p-4 lg:flex-row lg:items-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#064E3B]/14 bg-[#ECFDF5]/60 p-1 dark:border-[#A7F3D0]/16 dark:bg-[#092019]">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                scope === 'mine' ? 'bg-[#064E3B] text-white dark:bg-[#047857]' : 'text-[#172B25] dark:text-[#A7D3C5]'
              }`}
            >
              Punya Saya
            </button>
            <button
              type="button"
              onClick={() => setScope('archived')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                scope === 'archived' ? 'bg-[#064E3B] text-white dark:bg-[#047857]' : 'text-[#172B25] dark:text-[#A7D3C5]'
              }`}
            >
              Arsip
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                scope === 'all' ? 'bg-[#064E3B] text-white dark:bg-[#047857]' : 'text-[#172B25] dark:text-[#A7D3C5]'
              }`}
            >
              Semua Tersedia
            </button>
          </div>

          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value as 'ALL' | ListingGroup)}
            className="rounded-lg border border-[#064E3B]/16 bg-white px-3 py-1.5 text-xs font-bold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
          >
            <option value="ALL">Semua Grup</option>
            <option value="ITEMS">ITEMS</option>
            <option value="FOOD">FOOD</option>
            <option value="SERVICE">SERVICE</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-[#064E3B]/16 bg-white px-3 py-1.5 text-xs font-bold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
          >
            <option value="newest">Terbaru</option>
            <option value="qty_desc">Jumlah terbanyak</option>
            <option value="price_asc">Harga terendah</option>
            <option value="price_desc">Harga tertinggi</option>
            <option value="name">Nama A–Z</option>
          </select>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadMaterials();
          }}
          className="flex items-center gap-2 rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-1.5 transition-colors focus-within:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019]"
        >
          <Search className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari barang, warna, lokasi..."
            className="w-full bg-transparent text-xs font-semibold text-[#172B25] outline-none lg:w-56 dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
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
      ) : loadError ? (
        <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#D12C4A]/25 bg-white p-8 text-center dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]">
          <p className="text-sm font-semibold text-[#A11D38] dark:text-[#FECDD3]">{loadError}</p>
          <button
            type="button"
            onClick={loadMaterials}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] dark:bg-[#047857]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Muat Ulang
          </button>
        </div>
      ) : materials.length === 0 ? (
        <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#064E3B]/12 bg-white p-10 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]">
            <Package className="h-8 w-8" />
          </div>
          <p className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
            {scope === 'archived' ? 'Belum ada barang di arsip.' : 'Belum ada barang di sini.'}
          </p>
          <p className="max-w-md text-sm font-medium text-[#3F5951] dark:text-[#B4CDC6]">
            {scope === 'archived'
              ? 'Barang yang kamu hapus akan disimpan aman di sini dan bisa dipulihkan kapan saja.'
              : 'Yuk, tambahkan barang bekas, sisa bahan, makanan, atau jasa yang masih bermanfaat.'}
          </p>
          {scope !== 'archived' && (
            <button
              type="button"
              onClick={() => openAddModal('ITEMS')}
              className="mt-1 inline-flex items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#047857]"
            >
              <Camera className="h-4 w-4" />
              Tambahkan Barang
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {materials.map((m) => {
            const isMine = m.ownerId === user.id;
            const hasPhoto = Boolean(m.imageUrl && m.imageUrl.trim().length > 0);
            return (
              <div
                key={m.id}
                className="sl-eco-card flex flex-col overflow-hidden rounded-2xl border border-[#064E3B]/12 bg-white dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
              >
                <div className="relative aspect-[16/10] border-b border-[#064E3B]/10 bg-[#ECFDF5] dark:border-[#A7F3D0]/12 dark:bg-[#092019]">
                  {hasPhoto ? (
                    <img
                      src={m.imageUrl}
                      alt={m.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CategoryPlaceholderArt group={m.listingGroup} category={m.category} />
                  )}
                  <span className="absolute top-2.5 left-2.5 rounded-md border border-[#064E3B]/14 bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720]/95 dark:text-[#A7F3D0]">
                    {m.listingGroup} · {ITEM_STATUS_LABELS[m.itemStatus] || m.itemStatus}
                  </span>
                  <span className="absolute bottom-2.5 left-2.5 rounded-md border border-[#064E3B]/14 bg-[#FAF8F2]/95 px-2 py-0.5 text-xs font-bold text-[#172B25] tabular-nums dark:border-[#A7F3D0]/18 dark:bg-[#123128]/95 dark:text-[#ECFDF5]">
                    {formatWeight(m.quantity, m.unit)} · {formatPrice(m.isFree, m.priceAmount)}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                    <span className="truncate">{m.category}</span>
                    <span className="shrink-0 font-bold text-[#047857] dark:text-[#6EE7B7]">
                      {AVAILABILITY_LABELS[m.availabilityStatus] || m.availabilityStatus}
                    </span>
                  </div>
                  <h3 className="font-heading mt-1 text-base font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
                    {m.name}
                  </h3>
                  <p className="mt-1 text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                    {m.publicAreaLabel || formatLocationLabel(m.location)} · {m.condition}
                  </p>
                  {isMine && (
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[#064E3B]/10 pt-3 dark:border-[#A7F3D0]/12">
                      {m.availabilityStatus === 'archived' ? (
                        <>
                          <span className="text-[11px] font-medium text-[#557067] dark:text-[#A7D3C5]">
                            Tersimpan aman di Arsip
                          </span>
                          <button
                            type="button"
                            disabled={restoringId === m.id}
                            onClick={() => handleRestore(m)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#064E3B] px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {restoringId === m.id ? 'Memulihkan...' : 'Pulihkan'}
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={togglingId === m.id}
                            onClick={() => handleToggleAvailability(m)}
                            className={`min-h-[36px] rounded-lg border border-[#064E3B]/14 px-3 py-1.5 text-xs font-bold transition-colors dark:border-[#A7F3D0]/16 ${
                              m.availabilityStatus === 'available'
                                ? 'bg-[#ECFDF5] text-[#064E3B] hover:bg-[#D1FAE5] dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]'
                                : 'bg-[#FAF8F2] text-[#3F5951] dark:bg-[#092019] dark:text-[#A7D3C5]'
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
                                disabled={deletingId === m.id}
                                onClick={() => handleDelete(m)}
                                className="min-h-[36px] rounded-lg bg-[#D12C4A] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
                              >
                                {deletingId === m.id ? 'Mengarsipkan...' : 'Ya, Arsipkan'}
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === m.id}
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] rounded-lg border border-[#064E3B]/14 bg-white px-2.5 py-1.5 text-xs font-bold text-[#172B25] disabled:opacity-50 dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#ECFDF5]"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(m)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#064E3B]/14 bg-[#FAF8F2] px-3 py-1.5 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]"
                              >
                                <Pencil className="h-3.5 w-3.5" /> Ubah
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(m.id)}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#FDE8EC] px-3 py-1.5 text-xs font-bold text-[#A11D38] transition-colors hover:bg-[#D12C4A] hover:text-white dark:bg-[#3A161F] dark:text-[#FECDD3]"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Hapus
                              </button>
                            </div>
                          )}
                        </>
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-2 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!saving) setFormOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sl-modal-surface flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-[#064E3B]/15 bg-white shadow-[0_24px_64px_rgba(2,44,34,0.3)] sm:rounded-3xl dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[#064E3B]/10 bg-white px-5 py-4 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]">
              <h2 className="font-heading text-lg font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                {editingId ? 'Ubah Data Barang' : 'Tambah / Scan Barang Baru'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setFormOpen(false)}
                aria-label="Tutup modal barang"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ECFDF5] text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-50 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              noValidate
              onSubmit={(e) => handleSave(e, false)}
              className="flex min-h-0 flex-1 flex-col bg-white dark:bg-[#0E2720]"
            >
              <div
                ref={formBodyRef}
                className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 pb-24 sm:pb-6"
              >
                {formError && (
                  <div className="rounded-xl border border-[#D12C4A]/30 bg-[#FDE8EC] px-3.5 py-2.5 text-xs font-bold text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A161F] dark:text-[#FECDD3]">
                    {formError}
                  </div>
                )}
              {/* Foto + Scan AI */}
              <div className="grid items-start gap-4 sm:grid-cols-12">
                <div className="aspect-[4/3] overflow-hidden rounded-xl border border-[#064E3B]/12 bg-[#ECFDF5] sm:col-span-5 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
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
                  <p className="font-heading text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">Foto Barang</p>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#064E3B]/16 bg-[#FAF8F2] px-4 py-2 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/20 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]">
                    <Upload className="h-4 w-4" />
                    Unggah Foto (maks 2,5 MB)
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handlePhotoUpload}
                    />
                  </label>
                  <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                    Gunakan foto asli barang (JPEG, PNG, atau WebP, maks 2,5 MB). Jika belum ada foto, ilustrasi kategori akan ditampilkan otomatis.
                  </p>
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, imageUrl: '' }))}
                      className="rounded-lg border border-[#D12C4A]/20 bg-[#FDE8EC] px-3 py-1 text-[11px] font-bold text-[#A11D38] dark:bg-[#3A161F] dark:text-[#FECDD3]"
                    >
                      Hapus Foto
                    </button>
                  )}
                </div>
              </div>

              {/* Pilih Grup: ITEMS / FOOD / SERVICE */}
              <div>
                <p className="mb-1.5 text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">Pilih Jenis Daftar</p>
                <div className="grid grid-cols-3 gap-2">
                  {(['ITEMS', 'FOOD', 'SERVICE'] as ListingGroup[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleGroupChange(g)}
                      className={`rounded-xl border border-[#064E3B]/14 px-3 py-2.5 text-sm font-bold transition-all dark:border-[#A7F3D0]/16 ${
                        form.listingGroup === g
                          ? g === 'ITEMS'
                            ? 'bg-[#064E3B] text-white shadow-sm dark:bg-[#047857]'
                            : g === 'FOOD'
                              ? 'bg-[#FAF8F2] text-[#064E3B] ring-1 ring-[#064E3B]/25 dark:bg-[#232016] dark:text-[#E8DFC0]'
                              : 'bg-[#D1FAE5] text-[#064E3B] ring-1 ring-[#047857]/30 dark:bg-[#123128] dark:text-[#6EE7B7]'
                          : 'bg-white text-[#3F5951] hover:bg-[#F8FAF8] dark:bg-[#092019] dark:text-[#A7D3C5] dark:hover:bg-[#123128]'
                      }`}
                    >
                      {g === 'FOOD' ? 'FOOD, etc' : g}
                    </button>
                  ))}
                </div>
              </div>

              {isCompostSelected && (
                <div className="flex items-start gap-2 rounded-xl border border-[#047857]/20 bg-[#ECFDF5] p-3 text-xs font-semibold text-[#064E3B] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#A7F3D0]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Kategori ini khusus <strong>sisa organik untuk kompos</strong> — pastikan tidak dicampur dengan makanan layak konsumsi.
                  </span>
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Nama Barang / Jasa <span className="text-[#D12C4A]">*</span>
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                    placeholder="Masukkan nama barang atau jasa"
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3.5 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kategori</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {CATEGORY_TAXONOMY[form.listingGroup].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Status Barang</label>
                  <select
                    value={form.itemStatus}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, itemStatus: e.target.value as ItemStatusKey }))
                    }
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {ITEM_STATUS_FILTERS.filter((f) => f.key !== 'semua').map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Jumlah &amp; Satuan <span className="text-[#D12C4A]">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={form.quantity}
                      onChange={(e) => setForm((prev) => ({ ...prev, quantity: e.target.value }))}
                      className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 font-mono text-sm font-semibold text-[#172B25] tabular-nums outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    />
                    <select
                      value={form.unit}
                      onChange={(e) => setForm((prev) => ({ ...prev, unit: e.target.value }))}
                      className="rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kondisi</label>
                  <select
                    value={form.condition}
                    onChange={(e) => setForm((prev) => ({ ...prev, condition: e.target.value }))}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {CONDITION_OPTIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 rounded-xl border border-[#064E3B]/14 bg-[#F8FAF8] p-3.5 space-y-3 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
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
                        location:
                          slug || (next.provinceName ? next.provinceName.trim().toLowerCase() : ''),
                      }));
                    }}
                    showDistrict
                    showVillage
                    allowAutocomplete
                    allowGeolocation={Boolean(user.appPrefs?.autoLocationEnabled)}
                    required
                    helperText={
                      user.appPrefs?.autoLocationEnabled
                        ? 'Publik hanya melihat provinsi, kabupaten/kota, dan kecamatan/kelurahan umum.'
                        : 'Publik hanya melihat wilayah umum. Aktifkan "Lokasi otomatis" di Pengaturan jika ingin menggunakan tombol GPS.'
                    }
                  />
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                      Patokan / Alamat Pengambilan Privat (opsional — tidak ditampilkan ke publik)
                    </label>
                    <input
                      type="text"
                      value={form.pickupAddressPrivate}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, pickupAddressPrivate: e.target.value }))
                      }
                      placeholder="Contoh: Dekat pos RT atau gerbang sekolah (hanya dibagikan setelah permintaan disetujui)"
                      className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                      Jangkauan Layanan / Pengiriman (Opsional)
                    </label>
                    <input
                      type="text"
                      value={form.pickupMethod}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, pickupMethod: e.target.value }))
                      }
                      placeholder="Contoh: Ambil langsung, antar dalam kota, atau siap kirim ekspedisi se-Indonesia"
                      className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">
                    Harga Penawaran (Rupiah) <span className="text-[#D12C4A]">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="pointer-events-none absolute left-3 text-sm font-bold text-[#064E3B] dark:text-[#6EE7B7]">
                      Rp
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      aria-label="Harga Penawaran (Rupiah)"
                      value={form.priceAmount}
                      onChange={(e) => {
                        const formatted = formatRupiahDigits(e.target.value);
                        setForm((prev) => ({ ...prev, priceAmount: formatted }));
                        if (formError === MANDATORY_PRICE_ERROR && parseRupiahInput(formatted)) {
                          setFormError(null);
                        }
                      }}
                      placeholder="Masukkan harga dalam Rupiah"
                      className="min-h-[44px] w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] py-2 pr-3 pl-10 font-mono text-base font-semibold text-[#172B25] tabular-nums outline-none transition-colors focus:border-[#047857] sm:text-sm dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                    />
                  </div>
                  <p className="mt-1 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                    Wajib diisi lebih dari Rp0 (contoh: 5.000, 25.000, 150.000, 1.500.000).
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Jenis Bahan</label>
                  <select
                    value={form.materialType}
                    onChange={(e) => setForm((prev) => ({ ...prev, materialType: e.target.value }))}
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-3 py-2 text-sm font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                  >
                    {MATERIAL_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Kebersihan &amp; Kualitas</label>
                  <div className="flex gap-2">
                    <select
                      value={form.cleanliness}
                      onChange={(e) => setForm((prev) => ({ ...prev, cleanliness: e.target.value }))}
                      className="w-full rounded-xl border border-[#064E3B]/16 bg-white px-2.5 py-2 text-xs font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
                        setForm((prev) => ({ ...prev, qualityGrade: e.target.value as 'A' | 'B' | 'C' }))
                      }
                      className="rounded-xl border border-[#064E3B]/16 bg-white px-2.5 py-2 text-xs font-semibold text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
                  <label className="mb-1 block text-xs font-semibold text-[#172B25] dark:text-[#EAF4F1]">Deskripsi Singkat</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                    placeholder="Ceritakan kondisi, ukuran, atau cara pemakaian yang cocok..."
                    className="w-full rounded-xl border border-[#064E3B]/16 bg-[#F8FAF8] px-3 py-2 text-sm font-medium text-[#172B25] outline-none transition-colors focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:placeholder:text-[#7FB3A1]"
                  />
                </div>
              </div>

              {/* Panel Scan Barang AI */}
              <div className="space-y-3 rounded-2xl border border-[#064E3B]/12 bg-[#ECFDF5]/60 p-4 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                  <div>
                    <p className="font-heading text-base font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                      Bantu Isi Deskripsi dari Foto (Opsional)
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                      Tidak wajib digunakan. Hasil identifikasi dari foto dapat kurang akurat dan harus kamu periksa kembali sebelum disimpan. Jika layanan analisis foto tidak aktif di server, kamu tetap bisa mengisi manual.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleScanWithAi}
                    disabled={analyzing}
                    className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
                  >
                    <Camera className="h-4 w-4" />
                    {analyzing ? 'Memindai...' : aiResult ? 'Scan Ulang' : 'Scan Barang'}
                  </button>
                </div>

                {analyzing && (
                  <SecondLifeInlineLoader variant="analyze" compact />
                )}

                {aiError && (
                  <div
                    role="alert"
                    className="flex flex-col justify-between gap-2.5 rounded-lg border border-[#D12C4A]/20 bg-[#FDE8EC] p-3 text-xs font-bold text-[#A11D38] sm:flex-row sm:items-center dark:bg-[#3A161F] dark:text-[#FECDD3]"
                  >
                    <span>{aiError}</span>
                    <button
                      type="button"
                      onClick={handleScanWithAi}
                      disabled={analyzing}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#A11D38]/30 bg-white px-3 py-1 text-xs font-bold text-[#A11D38] transition-colors hover:bg-[#A11D38] hover:text-white disabled:opacity-60 dark:border-[#FECDD3]/30 dark:bg-[#240D13] dark:text-[#FECDD3]"
                    >
                      Coba Lagi
                    </button>
                  </div>
                )}

                {aiResult && (
                  <div className="space-y-2 rounded-xl border border-[#064E3B]/12 bg-white p-3.5 text-xs dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                    <div className="flex flex-wrap justify-between gap-2 font-bold dark:text-[#ECFDF5]">
                      <span>Perkiraan: {aiResult.predictedType}</span>
                      <span className="text-[#047857] dark:text-[#6EE7B7]">Keyakinan: {aiResult.confidence}</span>
                    </div>
                    {aiResult.usedLlm === false && (
                      <p className="rounded-lg border border-[#D97706]/25 bg-[#FEF3C7]/70 px-2.5 py-1.5 text-[11px] font-semibold text-[#92400E] dark:border-[#FCD34D]/25 dark:bg-[#3B2A0C] dark:text-[#FDE68A]">
                        {aiResult.verificationNotes}
                      </p>
                    )}
                    <p className="font-medium text-[#172B25] dark:text-[#ECFDF5]">{aiResult.visualCharacteristics}</p>
                    <p className="font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                      Ide pemanfaatan: {aiResult.recommendations.join(' · ')}
                    </p>
                    {aiResult.thinkingSummary && (
                      <button
                        type="button"
                        onClick={() => setShowThinking((v) => !v)}
                        className="inline-flex items-center gap-1 font-bold text-[#064E3B] dark:text-[#6EE7B7]"
                      >
                        {showThinking ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        Catatan penalaran
                      </button>
                    )}
                    {showThinking && aiResult.thinkingSummary && (
                      <p className="rounded-lg bg-[#ECFDF5]/60 p-2 font-medium text-[#3F5951] dark:bg-[#123128] dark:text-[#A7D3C5]">
                        {aiResult.thinkingSummary}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleAcceptAi}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#064E3B] px-3 py-1.5 font-bold text-white dark:bg-[#047857]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Masukkan ke Deskripsi
                      </button>
                      <button
                        type="button"
                        onClick={() => setAiResult(null)}
                        className="sl-btn-secondary rounded-lg px-3 py-1.5 font-bold"
                      >
                        Edit Manual Aja
                      </button>
                    </div>
                  </div>
                )}

                {savedAnalysis && !aiResult && (
                  <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                    Scan sebelumnya: <strong>{savedAnalysis.predictedType}</strong>
                  </p>
                )}
              </div>

              {saving && (
                <SecondLifeInlineLoader variant="save" compact />
              )}
              </div>

              <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[#064E3B]/10 bg-white/95 px-5 pt-3 pb-[max(0.9rem,env(safe-area-inset-bottom,0px))] dark:border-[#A7F3D0]/12 dark:bg-[#0E2720]">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setFormOpen(false)}
                  className="sl-btn-secondary min-h-[40px] rounded-full px-4 py-2 text-sm font-bold disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={(e) => handleSave(e, true)}
                  className="min-h-[40px] rounded-full border border-[#064E3B]/14 bg-[#FAF8F2] px-4 py-2 text-sm font-bold text-[#064E3B] transition-colors hover:bg-[#D1FAE5] disabled:opacity-60 dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184035]"
                >
                  {saving ? 'Menyimpan...' : 'Simpan sebagai Draft'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] rounded-full bg-[#064E3B] px-6 py-2 text-sm font-bold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#047857] dark:hover:bg-[#059669]"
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
