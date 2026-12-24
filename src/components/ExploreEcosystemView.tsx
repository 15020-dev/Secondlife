import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Layers,
  Leaf,
  Loader2,
  MapPin,
  Package,
  PlusCircle,
  RotateCcw,
  Scissors,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import {
  apiRequest,
  fetchExploreStats,
  fetchPublicCatalog,
  fetchPublicNeeds,
  type ApiUser,
  type ExploreStatsResponse,
  type MaterialRecord,
  type PublicNeedRecord,
  type SessionConfig,
} from '../lib/api.ts';
import {
  CATEGORY_TAXONOMY,
  type ListingGroup,
} from '../shared/constants.ts';
import {
  getServiceTypeLabel,
  KALIMANTAN_PROVINCES,
  SERVICE_DIRECTORY_TYPES,
} from '../shared/locationUtils.ts';
import { SketchItemCard } from './SketchItemCard.tsx';
import { EmptyBoxMascot } from './SketchDoodles.tsx';
import {
  ExploreEcosystemMap,
  type ExploreMapCluster,
  type ExploreMapService,
} from './explore/ExploreEcosystemMap.tsx';
import { ExplorePartnerModal } from './explore/ExplorePartnerModal.tsx';

type DiscoveryTab = 'materials' | 'needs' | 'services';

interface PartnerEntry {
  id: number;
  name: string;
  serviceType: string;
  description: string;
  acceptedMaterials: string[];
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtName?: string;
  publicAddress: string;
  contactInfo: string;
  operatingHours: string;
  photoUrl?: string;
  sourceNote?: string;
  verificationStatus: 'verified' | 'pending_verification' | 'rejected';
}

interface ExploreEcosystemViewProps {
  session: SessionConfig | null;
  user: ApiUser | null;
  initialGroup: ListingGroup;
  savedIds: Set<number>;
  refreshTick: number;
  onBack: () => void;
  onSwitchGroup: (group: ListingGroup) => void;
  onOpenDetail: (item: MaterialRecord) => void;
  onToggleSave: (item: MaterialRecord) => void;
  onOpenAdd: (group: ListingGroup) => void;
  onOpenTab: (tab: string) => void;
  onOpenAgent: (presetPrompt?: string, requestId?: number) => void;
  onRequireAuth?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'favorite') => void;
}

const FABRIC_TYPES = [
  { key: 'semua', label: 'Semua Jenis' },
  { key: 'katun', label: 'Katun' },
  { key: 'tenun', label: 'Tenun / Sarung' },
  { key: 'batik', label: 'Batik' },
  { key: 'denim', label: 'Denim' },
  { key: 'linen', label: 'Linen' },
  { key: 'poliester', label: 'Poliester' },
  { key: 'perca', label: 'Kain Perca' },
  { key: 'tekstil', label: 'Tekstil Campuran' },
];

const CONDITION_OPTIONS = [
  { key: 'semua', label: 'Semua Kondisi' },
  { key: 'baru', label: 'Sisa Baru / Bersih' },
  { key: 'baik', label: 'Baik / Layak Olah' },
  { key: 'cukup', label: 'Cukup / Perlu Sortir' },
  { key: 'perca', label: 'Potongan Perca' },
];

const AVAILABILITY_OPTIONS = [
  { key: 'semua', label: 'Semua Status' },
  { key: 'available', label: 'Tersedia' },
  { key: 'matched', label: 'Dicocokkan' },
  { key: 'pending_approval', label: 'Menunggu Persetujuan' },
  { key: 'allocated', label: 'Teralokasi' },
];

const NEED_STATUS_OPTIONS = [
  { key: 'semua', label: 'Semua Status' },
  { key: 'open', label: 'Terbuka' },
  { key: 'matched', label: 'Dicocokkan' },
  { key: 'pending_approval', label: 'Menunggu Persetujuan' },
  { key: 'completed', label: 'Selesai' },
];

const NEED_STATUS_LABELS: Record<string, { label: string; bg: string; text: string }> = {
  open: { label: 'Terbuka', bg: '#DDF1EA', text: '#17675F' },
  matched: { label: 'Dicocokkan', bg: '#A5DCD0', text: '#133A35' },
  pending_approval: { label: 'Menunggu Persetujuan', bg: '#E8DFC0', text: '#5D4E2E' },
  completed: { label: 'Selesai', bg: '#17675F', text: '#FFFFFF' },
};

const AGENT_EXAMPLE_PROMPT =
  'Saya membutuhkan kain perca sekitar 5 meter untuk membuat produk kerajinan di Samarinda.';

export function ExploreEcosystemView({
  session,
  user,
  initialGroup,
  savedIds,
  refreshTick,
  onBack,
  onSwitchGroup,
  onOpenDetail,
  onToggleSave,
  onOpenAdd,
  onOpenTab,
  onOpenAgent,
  onRequireAuth,
  onNotify,
}: ExploreEcosystemViewProps) {
  // Separate services strictly from material categories
  const [activeTab, setActiveTab] = useState<DiscoveryTab>(
    initialGroup === 'SERVICE' ? 'services' : 'materials',
  );
  const [scope, setScope] = useState<'samarinda' | 'kalimantan'>('samarinda');
  const [provinceFilter, setProvinceFilter] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Material-specific filters (real DB params)
  const [materialGroupMode, setMaterialGroupMode] = useState<'ITEMS' | 'FOOD'>(
    initialGroup === 'FOOD' ? 'FOOD' : 'ITEMS',
  );
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('Semua');
  const [fabricType, setFabricType] = useState('semua');
  const [colorFilter, setColorFilter] = useState('');
  const [conditionFilter, setConditionFilter] = useState('semua');
  const [unitFilter, setUnitFilter] = useState('semua');
  const [minQty, setMinQty] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('available');

  // Need-specific filters
  const [needStatusFilter, setNeedStatusFilter] = useState('semua');

  // Partner/service-specific filters
  const [serviceTypeFilter, setServiceTypeFilter] = useState('semua');
  const [serviceMaterialFilter, setServiceMaterialFilter] = useState('semua');

  // Live data from PostgreSQL APIs
  const [materialsList, setMaterialsList] = useState<MaterialRecord[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(true);
  const [materialsTotal, setMaterialsTotal] = useState(0);

  const [needsList, setNeedsList] = useState<PublicNeedRecord[]>([]);
  const [needsLoading, setNeedsLoading] = useState(true);

  const [partnersList, setPartnersList] = useState<PartnerEntry[]>([]);
  const [partnersLoading, setPartnersLoading] = useState(true);

  const [statsData, setStatsData] = useState<ExploreStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const [mapClusters, setMapClusters] = useState<ExploreMapCluster[]>([]);
  const [mapServices, setMapServices] = useState<ExploreMapService[]>([]);
  const [mapLoading, setMapLoading] = useState(true);

  // Modals
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [selectedNeed, setSelectedNeed] = useState<PublicNeedRecord | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<PartnerEntry | null>(null);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);

  const openPartnerModal = () => {
    if (!session || !user) {
      onRequireAuth?.();
      return;
    }
    setPartnerModalOpen(true);
  };

  // Sync if user jumped straight to SERVICE / FOOD / ITEMS from Home tiles or nav
  useEffect(() => {
    if (initialGroup === 'SERVICE') {
      setActiveTab('services');
    } else if (initialGroup === 'FOOD') {
      setActiveTab('materials');
      setMaterialGroupMode('FOOD');
      setSelectedSubCategory('Semua');
      setFabricType('semua');
      setColorFilter('');
    } else {
      setActiveTab('materials');
      setMaterialGroupMode('ITEMS');
      setSelectedSubCategory('Semua');
    }
  }, [initialGroup]);

  // Debounce search text cleanly
  useEffect(() => {
    const t = window.setTimeout(() => setAppliedSearch(searchInput.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const effectiveRegencyId = scope === 'samarinda' ? '64.72' : undefined;
  const effectiveProvinceId =
    scope === 'samarinda' ? '64' : provinceFilter || undefined;

  // Load real materials catalog
  const loadMaterials = useCallback(async () => {
    setMaterialsLoading(true);
    try {
      const parsedMin = Number(minQty);
      const isTextileMode = materialGroupMode === 'ITEMS';
      const res = await fetchPublicCatalog({
        group: materialGroupMode,
        category: selectedSubCategory !== 'Semua' ? selectedSubCategory : undefined,
        materialType: isTextileMode && fabricType !== 'semua' ? fabricType : undefined,
        color: isTextileMode && colorFilter.trim() ? colorFilter.trim() : undefined,
        condition: conditionFilter !== 'semua' ? conditionFilter : undefined,
        unit: unitFilter !== 'semua' ? unitFilter : undefined,
        minQty: Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : undefined,
        availability: availabilityFilter !== 'semua' ? availabilityFilter : undefined,
        provinceId: effectiveProvinceId,
        regencyId: effectiveRegencyId,
        search: appliedSearch || undefined,
        limit: 24,
      });
      setMaterialsList(res.items);
      setMaterialsTotal(res.total);
    } catch {
      setMaterialsList([]);
      setMaterialsTotal(0);
    } finally {
      setMaterialsLoading(false);
    }
  }, [
    materialGroupMode,
    selectedSubCategory,
    fabricType,
    colorFilter,
    conditionFilter,
    unitFilter,
    minQty,
    availabilityFilter,
    effectiveProvinceId,
    effectiveRegencyId,
    appliedSearch,
  ]);

  // Load privacy-safe public UMKM needs
  const loadNeeds = useCallback(async () => {
    setNeedsLoading(true);
    try {
      const parsedMin = Number(minQty);
      const res = await fetchPublicNeeds({
        q: appliedSearch || undefined,
        materialType: fabricType !== 'semua' ? fabricType : undefined,
        color: colorFilter.trim() || undefined,
        condition: conditionFilter !== 'semua' ? conditionFilter : undefined,
        status: needStatusFilter !== 'semua' ? needStatusFilter : undefined,
        provinceId: effectiveProvinceId,
        regencyId: effectiveRegencyId,
        minQty: Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : undefined,
      });
      setNeedsList(res.needs);
    } catch {
      setNeedsList([]);
    } finally {
      setNeedsLoading(false);
    }
  }, [
    appliedSearch,
    fabricType,
    colorFilter,
    conditionFilter,
    needStatusFilter,
    effectiveProvinceId,
    effectiveRegencyId,
    minQty,
  ]);

  // Load verified partner services directory (auth users see own pending; admin sees all)
  const loadPartners = useCallback(async () => {
    setPartnersLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveProvinceId) qs.set('provinceId', effectiveProvinceId);
      if (effectiveRegencyId) qs.set('regencyId', effectiveRegencyId);
      if (serviceTypeFilter !== 'semua') qs.set('serviceType', serviceTypeFilter);
      if (serviceMaterialFilter !== 'semua') qs.set('materialType', serviceMaterialFilter);
      if (appliedSearch) qs.set('q', appliedSearch);

      let rows: PartnerEntry[] = [];
      if (session) {
        const res = await apiRequest<{ services?: PartnerEntry[] }>(
          session,
          `/api/services/directory?${qs.toString()}`,
        );
        rows = res.services ?? [];
      } else {
        const r = await fetch(`/api/services/directory?${qs.toString()}`);
        const d = (await r.json().catch(() => ({}))) as { services?: PartnerEntry[] };
        rows = d.services ?? [];
      }
      setPartnersList(rows);
    } catch {
      setPartnersList([]);
    } finally {
      setPartnersLoading(false);
    }
  }, [
    session,
    effectiveProvinceId,
    effectiveRegencyId,
    serviceTypeFilter,
    serviceMaterialFilter,
    appliedSearch,
  ]);

  // Load separated lifecycle stats & map markers
  const loadStatsAndMap = useCallback(async () => {
    setStatsLoading(true);
    setMapLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveProvinceId) qs.set('provinceId', effectiveProvinceId);
      if (effectiveRegencyId) qs.set('regencyId', effectiveRegencyId);
      if (fabricType !== 'semua') qs.set('materialType', fabricType);

      const [statsRes, mapRes] = await Promise.all([
        fetchExploreStats({
          scope,
          provinceId: effectiveProvinceId,
          regencyId: effectiveRegencyId,
        }),
        fetch(`/api/locations/map-markers?${qs.toString()}`).then(
          (r) => r.json() as Promise<{ clusters?: ExploreMapCluster[]; services?: ExploreMapService[] }>,
        ),
      ]);
      setStatsData(statsRes);
      setMapClusters(mapRes.clusters ?? []);
      setMapServices(mapRes.services ?? []);
    } catch {
      setStatsData(null);
      setMapClusters([]);
      setMapServices([]);
    } finally {
      setStatsLoading(false);
      setMapLoading(false);
    }
  }, [scope, effectiveProvinceId, effectiveRegencyId, fabricType]);

  useEffect(() => {
    void loadMaterials();
  }, [loadMaterials, refreshTick]);

  useEffect(() => {
    void loadNeeds();
  }, [loadNeeds, refreshTick]);

  useEffect(() => {
    void loadPartners();
  }, [loadPartners, refreshTick]);

  useEffect(() => {
    void loadStatsAndMap();
  }, [loadStatsAndMap, refreshTick]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    const countTextile = activeTab === 'needs' || (activeTab === 'materials' && materialGroupMode === 'ITEMS');
    if (countTextile && fabricType !== 'semua') count++;
    if (countTextile && colorFilter.trim()) count++;
    if (conditionFilter !== 'semua') count++;
    if (unitFilter !== 'semua') count++;
    if (minQty.trim()) count++;
    if (availabilityFilter !== 'available') count++;
    if (selectedSubCategory !== 'Semua') count++;
    if (needStatusFilter !== 'semua') count++;
    if (serviceTypeFilter !== 'semua') count++;
    if (serviceMaterialFilter !== 'semua') count++;
    if (scope === 'kalimantan' && provinceFilter) count++;
    return count;
  }, [
    activeTab,
    materialGroupMode,
    fabricType,
    colorFilter,
    conditionFilter,
    unitFilter,
    minQty,
    availabilityFilter,
    selectedSubCategory,
    needStatusFilter,
    serviceTypeFilter,
    serviceMaterialFilter,
    scope,
    provinceFilter,
  ]);

  const handleResetFilters = () => {
    setSearchInput('');
    setAppliedSearch('');
    setSelectedSubCategory('Semua');
    setFabricType('semua');
    setColorFilter('');
    setConditionFilter('semua');
    setUnitFilter('semua');
    setMinQty('');
    setAvailabilityFilter('available');
    setNeedStatusFilter('semua');
    setServiceTypeFilter('semua');
    setServiceMaterialFilter('semua');
    setProvinceFilter('');
  };

  const handleVerifyPartner = async (id: number, status: 'verified' | 'rejected') => {
    if (!session || !user?.isAdmin) return;
    setVerifyingId(id);
    try {
      await apiRequest(session, `/api/services/directory/${id}/verify`, {
        method: 'PATCH',
        body: { status },
      });
      onNotify(
        status === 'verified' ? 'Mitra jasa berhasil diverifikasi.' : 'Usulan mitra ditolak.',
        'success',
      );
      void loadPartners();
      void loadStatsAndMap();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui verifikasi.', 'error');
    } finally {
      setVerifyingId(null);
    }
  };

  const s = statsData?.stats;
  const otherUnitsNote = useMemo(() => {
    if (!s?.totalQtyByUnit) return '';
    const nonMeter = s.totalQtyByUnit.filter((u) => u.unit !== 'meter' && u.total > 0);
    if (nonMeter.length === 0) return '';
    return nonMeter.map((u) => `${u.total.toLocaleString('id-ID')} ${u.unit}`).join(' · ');
  }, [s]);

  const renderPartnerCard = (p: PartnerEntry) => {
    const isVerified = p.verificationStatus === 'verified';
    const isPending = p.verificationStatus === 'pending_verification';
    return (
      <article
        key={p.id}
        className="sketch-card sl-card-interactive flex h-full flex-col overflow-hidden rounded-2xl bg-white"
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#287A70]/12 bg-[#F5F5F2] px-4 py-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 rounded-md border border-[#287A70]/18 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#133A35]">
              <Wrench className="h-3 w-3 text-[#17675F]" />
              {getServiceTypeLabel(p.serviceType)}
            </span>
            <h3 className="mt-1.5 truncate text-base font-extrabold text-[#133A35]">{p.name}</h3>
          </div>
          <span
            className={`shrink-0 rounded-lg border border-[#287A70]/15 px-2 py-0.5 text-[10px] font-extrabold ${
              isVerified
                ? 'bg-[#DDF1EA] text-[#17675F]'
                : isPending
                  ? 'bg-[#F6F3E9] text-[#133A35]'
                  : 'bg-[#FDE8EC] text-[#B81D3B]'
            }`}
          >
            {isVerified ? 'Terverifikasi' : isPending ? 'Menunggu' : 'Ditolak'}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-2.5 p-4 text-xs">
          <p className="inline-flex items-center gap-1 font-bold text-[#4D4D46]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#F20B63]" />
            <span className="truncate">
              {p.districtName ? `Kec. ${p.districtName}, ` : ''}
              {p.regencyName}
            </span>
          </p>
          {p.description && (
            <p className="line-clamp-2 font-medium leading-relaxed text-[#3D4A47]">
              {p.description}
            </p>
          )}
          {p.acceptedMaterials.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {p.acceptedMaterials.slice(0, 4).map((m) => (
                <span
                  key={m}
                  className="rounded-md border border-[#287A70]/20 bg-[#A5DCD0]/35 px-2 py-0.5 text-[10px] font-bold text-[#133A35]"
                >
                  {m}
                </span>
              ))}
            </div>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSelectedPartner(p)}
              className="sketch-btn inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded-xl bg-white px-3 text-xs font-extrabold text-[#133A35]"
            >
              Lihat Detail
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            {user?.isAdmin && isPending && (
              <>
                <button
                  type="button"
                  disabled={verifyingId === p.id}
                  onClick={() => handleVerifyPartner(p.id, 'verified')}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#287A70]/15 bg-[#DDF1EA] text-[#17675F] disabled:opacity-50"
                  title="Verifikasi mitra"
                  aria-label="Verifikasi mitra"
                >
                  <CheckCircle2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={verifyingId === p.id}
                  onClick={() => handleVerifyPartner(p.id, 'rejected')}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#287A70]/15 bg-[#FDE8EC] text-[#B81D3B] disabled:opacity-50"
                  title="Tolak usulan"
                  aria-label="Tolak usulan"
                >
                  <XCircle className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-14">
      {/* Bar Navigasi Ringkas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="sketch-btn inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#133A35] sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" />
          Kembali ke Home
        </button>

        <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#287A70]/15 bg-white px-3 py-1.5 text-xs font-bold text-[#133A35]">
          <MapPin className="h-3.5 w-3.5 text-[#F20B63]" />
          <span>
            {scope === 'samarinda' ? 'Samarinda, Kalimantan Timur' : 'Ekspansi Kalimantan'}
          </span>
        </div>
      </div>

      {/* B. Hero Section — Distinct identity for Textile, Organic, and Service */}
      {(() => {
        const isServiceHero = activeTab === 'services';
        const isOrganicHero = activeTab === 'materials' && materialGroupMode === 'FOOD';
        const heroBg = isServiceHero
          ? 'border-[#315D4D]/16 bg-gradient-to-br from-[#F4F1E8] via-white to-[#E8F6F3]'
          : isOrganicHero
            ? 'border-[#A45A6E]/18 bg-gradient-to-br from-[#FBF4F6] via-[#FFFDF9] to-[#EAF3E4]'
            : 'border-[#287A70]/14 bg-gradient-to-br from-[#E8F6F3] via-white to-[#F6F3E9]';
        const badgeClass = isServiceHero
          ? 'bg-[#E9E4D3] text-[#315D4D]'
          : isOrganicHero
            ? 'bg-[#F4E1E6] text-[#7A3548]'
            : 'bg-[#DDF1EA] text-[#17675F]';
        const headlineClass = isServiceHero
          ? 'text-[#133A35]'
          : isOrganicHero
            ? 'text-[#315D4D]'
            : 'text-[#17675F]';
        const categoryLabel = isServiceHero
          ? 'Service · Direktori Keahlian & Mitra'
          : isOrganicHero
            ? 'Organic · Pangan & Kompos Berkelanjutan'
            : 'Textile · Material & Kain Sisa UMKM';
        const HeroCategoryIcon = isServiceHero ? Wrench : isOrganicHero ? Leaf : Scissors;
        const heroHeadline = isServiceHero
          ? 'Temukan Keahlian yang Membantu Usahamu Berkembang.'
          : isOrganicHero
            ? 'Jelajahi Potensi Alam dengan Lebih Cerdas.'
            : 'Temukan Material yang Tepat untuk Karyamu.';
        const heroDesc = isServiceHero
          ? 'Terhubung dengan penjahit, pengrajin, jasa perbaikan, dan mitra pengolahan terverifikasi untuk mendukung produksi lokal.'
          : isOrganicHero
            ? 'Temukan produk pangan berlebih layak konsumsi dan bahan organik atau kompos dengan pemisahan keamanan yang jelas.'
            : 'Temukan sisa kain, bahan tenun, dan material tekstil berkualitas dengan bantuan Compatibility Score dan Smart Alternatives.';
        const heroNote = isServiceHero
          ? 'Jarak antar mitra dihitung memakai rumus Haversine dari koordinat atau pusat wilayah administratif — bukan jarak tempuh jalan.'
          : isOrganicHero
            ? 'Filter otomatis disesuaikan untuk produk organik & pangan (tanpa filter kain tekstil). Selalu periksa label pangan vs khusus kompos.'
            : 'Wilayah operasional aktif saat ini difokuskan di Samarinda dengan arsitektur siap ekspansi ke 5 provinsi Pulau Kalimantan.';

        return (
          <section className={`relative overflow-hidden rounded-[28px] border p-5 shadow-[0_18px_46px_rgba(23,103,95,0.08)] sm:rounded-[32px] sm:p-8 ${heroBg}`}>
            <div className="grid items-center gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 ${badgeClass}`}>
                    <HeroCategoryIcon className="h-3.5 w-3.5" />
                    {categoryLabel}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1 text-[#287A70] ring-1 ring-[#287A70]/14">
                    <MapPin className="h-3.5 w-3.5" />
                    {scope === 'samarinda' ? 'Samarinda, Kalimantan Timur' : 'Lintas Kalimantan'}
                  </span>
                </div>

                <div className="space-y-2">
                  <h1 className={`font-heading text-2xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-[2.6rem] [text-wrap:balance] ${headlineClass}`}>
                    {heroHeadline}
                  </h1>
                  <p className="max-w-2xl text-sm font-medium leading-relaxed text-[#3B524E] sm:text-base">
                    {heroDesc}
                  </p>
                </div>

                <p className="max-w-xl text-xs font-medium leading-relaxed text-[#4B635E]">
                  {heroNote}
                </p>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  {isServiceHero ? (
                    <button
                      type="button"
                      onClick={openPartnerModal}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#315D4D] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#17675F]"
                    >
                      <PlusCircle className="h-4 w-4 text-[#DDF1EA]" />
                      Usulkan Mitra Jasa
                    </button>
                  ) : isOrganicHero ? (
                    <button
                      type="button"
                      onClick={() => onOpenAdd('FOOD')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#315D4D] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#17675F]"
                    >
                      <Leaf className="h-4 w-4 text-[#DDF1EA]" />
                      Bagikan Produk Organic
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTab('compatibility')}
                      className="sl-ai-cta-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      <Sparkles className="h-4 w-4 text-[#DDF1EA]" />
                      Hitung Compatibility Score
                    </button>
                  )}

                  {!isOrganicHero && !isServiceHero && (
                    <button
                      type="button"
                      onClick={() => onOpenAdd('ITEMS')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#DDF1EA] px-5 py-2.5 text-sm font-semibold text-[#17675F] transition-colors hover:bg-[#A5DCD0]"
                    >
                      <PlusCircle className="h-4 w-4" />
                      Tambahkan Material
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onOpenAgent(
                        isServiceHero
                          ? 'Saya mencari penjahit atau jasa perbaikan tekstil di Samarinda.'
                          : isOrganicHero
                            ? 'Rekomendasikan produk organik atau bahan kompos yang tersedia di Samarinda.'
                            : AGENT_EXAMPLE_PROMPT,
                      )
                    }
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#287A70]/22 bg-white px-5 py-2.5 text-sm font-semibold text-[#17675F] transition-colors hover:bg-[#F6F3E9]"
                  >
                    <Bot className="h-4 w-4 text-[#287A70]" />
                    Tanya AI Agent
                  </button>
                </div>
              </div>

          {/* Kartu Ringkasan MVP Kanan */}
          <div className="grid grid-cols-2 gap-3 lg:col-span-4">
            <div className="sketch-card-sm rounded-2xl bg-white p-3.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Material Tersedia</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#133A35] tabular-nums">
                {statsLoading ? '–' : (s?.materialTersedia ?? 0)}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-[#17675F]">Data nyata</p>
            </div>
            <div className="sketch-card-sm rounded-2xl bg-white p-3.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Kebutuhan UMKM</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#F20B63] tabular-nums">
                {statsLoading ? '–' : (s?.kebutuhanUmkmAktif ?? 0)}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-[#4D4D46]">Permintaan aktif</p>
            </div>
            <div className="sketch-card-sm rounded-2xl bg-white p-3.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Mitra Jasa</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#133A35] tabular-nums">
                {statsLoading ? '–' : (s?.mitraJasaTerverifikasi ?? 0)}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-[#4D4D46]">Terverifikasi</p>
            </div>
            <div className="sketch-card-sm rounded-2xl bg-white p-3.5">
              <p className="text-[11px] font-bold text-[#4D4D46]">Pemanfaatan</p>
              <p className="mt-1 font-mono text-2xl font-extrabold text-[#17675F] tabular-nums">
                {statsLoading ? '–' : (s?.pemanfaatanDikonfirmasi ?? 0)}
              </p>
              <p className="mt-0.5 text-[10px] font-semibold text-[#4D4D46]">Terkonfirmasi</p>
            </div>
          </div>
        </div>
      </section>
        );
      })()}

      {/* C. Quick Discovery — 3 Tab Utama (Layanan terpisah tegas dari material!) */}
      <section className="space-y-4">
        <div
          role="tablist"
          aria-label="Kategori eksplorasi ekosistem"
          className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:gap-3"
        >
          {(
            [
              {
                key: 'materials' as DiscoveryTab,
                label: 'Material Tersedia',
                shortLabel: 'Material',
                icon: Package,
                count: materialsTotal,
                activeBg: '#17675F',
                activeText: '#FFFFFF',
              },
              {
                key: 'needs' as DiscoveryTab,
                label: 'Kebutuhan UMKM',
                shortLabel: 'Kebutuhan',
                icon: ClipboardList,
                count: needsList.length,
                activeBg: '#A45A6E',
                activeText: '#FFFFFF',
              },
              {
                key: 'services' as DiscoveryTab,
                label: 'Mitra Jasa',
                shortLabel: 'Mitra Jasa',
                icon: Wrench,
                count: partnersList.filter((p) => p.verificationStatus === 'verified').length,
                activeBg: '#315D4D',
                activeText: '#FFFFFF',
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.key)}
                style={
                  isActive
                    ? { backgroundColor: tab.activeBg, color: tab.activeText }
                    : undefined
                }
                className={`sketch-btn inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-2xl px-2.5 py-2 text-xs font-extrabold transition-all sm:gap-2 sm:px-5 sm:text-sm ${
                  isActive ? '' : 'bg-white text-[#133A35] hover:bg-[#F5F5F2]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                    isActive
                      ? tab.key === 'materials'
                        ? 'bg-[#17675F] text-white'
                        : 'bg-white/20 text-white'
                      : 'bg-[#F6F3E9] text-[#133A35]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* D. Pencarian & Filter Nyata (Terhubung langsung ke PostgreSQL) */}
        <div className="sketch-card space-y-3 rounded-2xl bg-white p-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="sketch-input flex flex-1 items-center gap-2 rounded-xl bg-[#F5F5F2] px-3 py-2.5">
              <Search className="h-4 w-4 shrink-0 text-[#133A35]" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  activeTab === 'materials'
                    ? 'Cari nama kain, warna/motif, deskripsi, atau wilayah...'
                    : activeTab === 'needs'
                      ? 'Cari kebutuhan UMKM, jenis kain, atau spesifikasi...'
                      : 'Cari nama mitra, penjahit, perbaikan, atau material...'
                }
                className="w-full bg-transparent text-sm font-semibold text-[#133A35] placeholder:text-[#4D4D46] outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Toggle Wilayah MVP Samarinda vs Ekspansi Kalimantan */}
              <div className="inline-flex overflow-hidden rounded-xl border border-[#287A70]/15 bg-white">
                <button
                  type="button"
                  onClick={() => {
                    setScope('samarinda');
                    setProvinceFilter('');
                  }}
                  className={`min-h-[40px] px-3 text-xs font-extrabold ${
                    scope === 'samarinda'
                      ? 'bg-[#DDF1EA] text-[#17675F]'
                      : 'bg-white text-[#4D4D46] hover:bg-[#F5F5F2]'
                  }`}
                >
                  Samarinda
                </button>
                <button
                  type="button"
                  onClick={() => setScope('kalimantan')}
                  className={`min-h-[40px] border-l border-[#287A70]/12 px-3 text-xs font-extrabold ${
                    scope === 'kalimantan'
                      ? 'bg-[#DDF1EA] text-[#17675F]'
                      : 'bg-white text-[#4D4D46] hover:bg-[#F5F5F2]'
                  }`}
                >
                  Kalimantan
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`sketch-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold ${
                  showFilters || activeFilterCount > 0
                    ? 'bg-[#17675F] text-white'
                    : 'bg-white text-[#133A35]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filter
                {activeFilterCount > 0 && (
                  <span className="rounded-full bg-[#DDF1EA] px-1.5 py-0.5 text-[10px] font-extrabold text-[#133A35]">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {(activeFilterCount > 0 || searchInput.trim()) && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#287A70]/15/25 bg-white px-3 text-xs font-bold text-[#4D4D46] hover:bg-[#F5F5F2]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {showFilters && (
            <div className="space-y-3 border-t-2 border-dashed border-[#287A70]/14 pt-3">
              {activeTab === 'materials' && (
                <>
                  {/* Filter adaptif: filter Kain & Motif HANYA muncul pada mode Textile (ITEMS), TIDAK pada Organic (FOOD) */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {materialGroupMode === 'ITEMS' && (
                      <>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-extrabold text-[#133A35]">Jenis Kain</span>
                          <select
                            value={fabricType}
                            onChange={(e) => setFabricType(e.target.value)}
                            className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                          >
                            {FABRIC_TYPES.map((f) => (
                              <option key={f.key} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-[11px] font-extrabold text-[#133A35]">
                            Warna & Motif
                          </span>
                          <input
                            type="text"
                            value={colorFilter}
                            onChange={(e) => setColorFilter(e.target.value)}
                            placeholder="Mis. merah, motif tenun"
                            className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#133A35] outline-none"
                          />
                        </label>
                      </>
                    )}
                    <label className="block space-y-1">
                      <span className="text-[11px] font-extrabold text-[#133A35]">
                        {materialGroupMode === 'FOOD' ? 'Kondisi Produk' : 'Kondisi Kain'}
                      </span>
                      <select
                        value={conditionFilter}
                        onChange={(e) => setConditionFilter(e.target.value)}
                        className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                      >
                        {CONDITION_OPTIONS.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-extrabold text-[#133A35]">
                        Status Ketersediaan
                      </span>
                      <select
                        value={availabilityFilter}
                        onChange={(e) => setAvailabilityFilter(e.target.value)}
                        className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                      >
                        {AVAILABILITY_OPTIONS.map((a) => (
                          <option key={a.key} value={a.key}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-extrabold text-[#133A35]">
                        Ukuran / Satuan
                      </span>
                      <select
                        value={unitFilter}
                        onChange={(e) => setUnitFilter(e.target.value)}
                        className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                      >
                        <option value="semua">Semua Satuan</option>
                        <option value="meter">Meter (m)</option>
                        <option value="kg">Kilogram (kg)</option>
                        <option value="potong">Potong</option>
                        <option value="lembar">Lembar</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-extrabold text-[#133A35]">
                        Jumlah Minimal
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={minQty}
                        onChange={(e) => setMinQty(e.target.value)}
                        placeholder="Mis. 5"
                        className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#133A35] outline-none"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-extrabold text-[#133A35]">
                        Kelompok Material
                      </span>
                      <select
                        value={materialGroupMode}
                        onChange={(e) => {
                          const next = e.target.value as 'ITEMS' | 'FOOD';
                          setMaterialGroupMode(next);
                          setSelectedSubCategory('Semua');
                          if (next === 'FOOD') {
                            setFabricType('semua');
                            setColorFilter('');
                          }
                          onSwitchGroup(next);
                        }}
                        className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                      >
                        <option value="ITEMS">Textile (Kain &amp; Material)</option>
                        <option value="FOOD">Organic (Pangan &amp; Kompos)</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-extrabold text-[#133A35]">Sub-kategori</span>
                      <select
                        value={selectedSubCategory}
                        onChange={(e) => setSelectedSubCategory(e.target.value)}
                        className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                      >
                        <option value="Semua">Semua Sub-kategori</option>
                        {CATEGORY_TAXONOMY[materialGroupMode].map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </>
              )}

              {activeTab === 'needs' && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">Jenis Kain</span>
                    <select
                      value={fabricType}
                      onChange={(e) => setFabricType(e.target.value)}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                    >
                      {FABRIC_TYPES.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">Warna / Motif</span>
                    <input
                      type="text"
                      value={colorFilter}
                      onChange={(e) => setColorFilter(e.target.value)}
                      placeholder="Mis. putih, polos"
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#133A35] outline-none"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">
                      Status Permintaan
                    </span>
                    <select
                      value={needStatusFilter}
                      onChange={(e) => setNeedStatusFilter(e.target.value)}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                    >
                      {NEED_STATUS_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">
                      Jumlah Minimal
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={minQty}
                      onChange={(e) => setMinQty(e.target.value)}
                      placeholder="Mis. 5"
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#133A35] outline-none"
                    />
                  </label>
                </div>
              )}

              {activeTab === 'services' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">Jenis Layanan</span>
                    <select
                      value={serviceTypeFilter}
                      onChange={(e) => setServiceTypeFilter(e.target.value)}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                    >
                      <option value="semua">Semua Layanan Pendukung</option>
                      {SERVICE_DIRECTORY_TYPES.map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">
                      Material Ditangani
                    </span>
                    <select
                      value={serviceMaterialFilter}
                      onChange={(e) => setServiceMaterialFilter(e.target.value)}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                    >
                      <option value="semua">Semua Material</option>
                      <option value="perca">Kain Perca</option>
                      <option value="katun">Katun</option>
                      <option value="tenun">Tenun</option>
                      <option value="batik">Batik</option>
                      <option value="denim">Denim</option>
                      <option value="tekstil">Tekstil</option>
                      <option value="plastik">Plastik</option>
                      <option value="kertas">Kertas & Kardus</option>
                    </select>
                  </label>
                </div>
              )}

              {scope === 'kalimantan' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-extrabold text-[#133A35]">
                      Provinsi (Ekspansi Kalimantan)
                    </span>
                    <select
                      value={provinceFilter}
                      onChange={(e) => setProvinceFilter(e.target.value)}
                      className="sketch-input w-full rounded-xl bg-white px-3 py-2 text-xs font-bold text-[#133A35] outline-none"
                    >
                      <option value="">Seluruh 5 Provinsi Kalimantan</option>
                      {KALIMANTAN_PROVINCES.map((prov) => (
                        <option key={prov.id} value={prov.id}>
                          {prov.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Konten Tab Aktif */}
        {activeTab === 'materials' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#4D4D46]">
                Menampilkan <strong className="text-[#133A35]">{materialsList.length}</strong> material nyata di{' '}
                {scope === 'samarinda' ? 'Kota Samarinda' : provinceFilter ? KALIMANTAN_PROVINCES.find((p) => p.id === provinceFilter)?.name : 'Pulau Kalimantan'}.
              </p>
              <button
                type="button"
                onClick={() => onOpenAdd(materialGroupMode)}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#17675F] hover:underline"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Tawarkan Sisa Kain / Material
              </button>
            </div>

            {materialsLoading ? (
              <div className="sketch-card flex min-h-[180px] items-center justify-center rounded-2xl bg-white">
                <Loader2 className="h-6 w-6 animate-spin text-[#17675F]" />
              </div>
            ) : materialsList.length === 0 ? (
              <div className="sketch-card flex flex-col items-center gap-3 rounded-3xl bg-white px-6 py-10 text-center">
                <EmptyBoxMascot className="h-20 w-20" />
                <h3 className="text-lg font-extrabold text-[#133A35] sm:text-xl">
                  Belum ada sisa kain yang tersedia di wilayah ini.
                </h3>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#4D4D46] sm:text-sm">
                  Daftar ini hanya menampilkan stok nyata yang diunggah pengguna aktif. Tidak ada data simulasi yang ditampilkan di halaman publik.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenAdd('ITEMS')}
                    className="sketch-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#DDF1EA] px-5 text-sm font-extrabold text-[#133A35]"
                  >
                    <PlusCircle className="h-4 w-4" />
                    Tambahkan Material
                  </button>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="sketch-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-[#133A35]"
                    >
                      Hapus Filter
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {materialsList.map((item) => (
                  <SketchItemCard
                    key={item.id}
                    item={item}
                    onOpenDetail={onOpenDetail}
                    onToggleSave={onToggleSave}
                    isSaved={savedIds.has(item.id)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'needs' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#4D4D46]">
                Menampilkan <strong className="text-[#133A35]">{needsList.length}</strong> kebutuhan UMKM terdaftar (privasi kontak terjaga).
              </p>
              <button
                type="button"
                onClick={() => onOpenTab('requests')}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#F20B63] hover:underline"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Daftarkan Kebutuhan Baru
              </button>
            </div>

            {needsLoading ? (
              <div className="sketch-card flex min-h-[180px] items-center justify-center rounded-2xl bg-white">
                <Loader2 className="h-6 w-6 animate-spin text-[#F20B63]" />
              </div>
            ) : needsList.length === 0 ? (
              <div className="sketch-card flex flex-col items-center gap-3 rounded-3xl bg-white px-6 py-10 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#287A70]/15 bg-[#FDE5EE]">
                  <ClipboardList className="h-8 w-8 text-[#F20B63]" />
                </div>
                <h3 className="text-lg font-extrabold text-[#133A35] sm:text-xl">
                  Belum ada kebutuhan UMKM yang tercatat.
                </h3>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#4D4D46] sm:text-sm">
                  UMKM kerajinan, suvenir, atau fashion di Samarinda dapat mendaftarkan spesifikasi sisa kain yang dibutuhkan agar mudah dicocokkan oleh sistem dan AI Rescue Agent.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTab('requests')}
                  className="sketch-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#F20B63] px-5 text-sm font-extrabold text-white"
                >
                  <PlusCircle className="h-4 w-4" />
                  Daftarkan Kebutuhan
                </button>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {needsList.map((need) => {
                  const statusMeta = NEED_STATUS_LABELS[need.status] || {
                    label: need.status,
                    bg: '#F5F5F2',
                    text: '#17675F',
                  };
                  return (
                    <article
                      key={need.id}
                      className="sketch-card sl-card-interactive flex h-full flex-col overflow-hidden rounded-2xl bg-white"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-[#287A70]/12 bg-[#FDE5EE] px-4 py-3">
                        <div className="min-w-0">
                          <span className="text-[11px] font-extrabold text-[#F20B63]">
                            {need.seekerLabel}
                          </span>
                          <h3 className="truncate text-base font-extrabold text-[#133A35]">
                            {need.requiredMaterial}
                          </h3>
                        </div>
                        <span
                          className="shrink-0 rounded-lg border border-[#287A70]/15 px-2 py-0.5 text-[10px] font-extrabold"
                          style={{ backgroundColor: statusMeta.bg, color: statusMeta.text }}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col gap-2 p-4 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-xl border border-[#287A70]/14 bg-[#F5F5F2] p-2">
                            <p className="text-[10px] font-bold text-[#4D4D46]">Jumlah</p>
                            <p className="font-mono text-sm font-extrabold text-[#133A35] tabular-nums">
                              {need.requiredQuantity} {need.unit}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#287A70]/14 bg-[#F5F5F2] p-2">
                            <p className="text-[10px] font-bold text-[#4D4D46]">Jenis / Warna</p>
                            <p className="truncate font-bold text-[#133A35]">
                              {need.materialType} · {need.preferredColor || 'Bebas'}
                            </p>
                          </div>
                        </div>

                        <p className="font-medium text-[#3D4A47]">
                          Kondisi min.: <strong>{need.requiredCondition}</strong> (Mutu {need.minimumQuality})
                        </p>

                        <p className="inline-flex items-center gap-1 font-bold text-[#4D4D46]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#17675F]" />
                          <span className="truncate">{need.publicAreaLabel}</span>
                        </p>

                        {need.deadline && (
                          <p className="inline-flex items-center gap-1 font-semibold text-[#4D4D46]">
                            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[#F20B63]" />
                            Target waktu: {need.deadline}
                          </p>
                        )}

                        <div className="mt-auto flex flex-wrap gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setSelectedNeed(need)}
                            className="sketch-btn min-h-[36px] flex-1 rounded-xl bg-white px-3 text-xs font-extrabold text-[#133A35]"
                          >
                            Lihat Detail
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenAgent(
                                `Bantu cocokkan stok sisa kain yang sesuai untuk kebutuhan "${need.requiredMaterial}" sebanyak ${need.requiredQuantity} ${need.unit} di ${need.publicAreaLabel}.`,
                                need.id,
                              )
                            }
                            className="sketch-btn inline-flex min-h-[36px] items-center justify-center gap-1 rounded-xl bg-[#17675F] px-3 text-xs font-extrabold text-white"
                          >
                            <Bot className="h-3.5 w-3.5 text-[#287A70]" />
                            AI Match
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'services' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#4D4D46]">
                Menampilkan <strong className="text-[#133A35]">{partnersList.length}</strong> mitra jasa pendukung (terpisah dari daftar material).
              </p>
              <button
                type="button"
                onClick={openPartnerModal}
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#133A35] hover:underline"
              >
                <PlusCircle className="h-3.5 w-3.5 text-[#17675F]" />
                Usulkan Mitra Jasa
              </button>
            </div>

            {partnersLoading ? (
              <div className="sketch-card flex min-h-[180px] items-center justify-center rounded-2xl bg-white">
                <Loader2 className="h-6 w-6 animate-spin text-[#133A35]" />
              </div>
            ) : partnersList.length === 0 ? (
              <div className="sketch-card flex flex-col items-center gap-3 rounded-3xl bg-white px-6 py-10 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#287A70]/15 bg-[#A5DCD0]/60">
                  <Wrench className="h-8 w-8 text-[#133A35]" />
                </div>
                <h3 className="text-lg font-extrabold text-[#133A35] sm:text-xl">
                  Belum ada mitra jasa terverifikasi di wilayah ini.
                </h3>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#4D4D46] sm:text-sm">
                  Kami tidak menampilkan klaim kemitraan sebelum ada persetujuan dan verifikasi admin. Usulkan penjahit, pengrajin pengolah kain, jasa perbaikan, atau pengangkutan yang bersedia bergabung.
                </p>
                <button
                  type="button"
                  onClick={openPartnerModal}
                  className="sketch-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#17675F] px-5 text-sm font-extrabold text-white"
                >
                  <PlusCircle className="h-4 w-4 text-[#287A70]" />
                  Usulkan Mitra
                </button>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {partnersList.map(renderPartnerCard)}
              </div>
            )}
          </div>
        )}
      </section>

      {/* AI Rescue Agent Integration Banner */}
      <section className="sketch-card overflow-hidden rounded-3xl bg-[#17675F] p-5 text-white sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-[#A5DCD0]/40 bg-[#A5DCD0]/20 px-3 py-1 text-xs font-extrabold text-[#DDF1EA]">
              <Sparkles className="h-3.5 w-3.5" />
              Terhubung Langsung dengan AI Rescue Agent
            </div>
            <h2 className="text-xl font-extrabold leading-snug sm:text-2xl">
              Butuh menggabungkan sisa kain dari beberapa pemilik?
            </h2>
            <p className="text-xs font-medium leading-relaxed text-white/80 sm:text-sm">
              AI Rescue Agent memeriksa kompatibilitas stok nyata di basis data sebelum menyusun rencana matching. Penggabungan stok lintas pemilik selalu membutuhkan pemeriksaan kecocokan dan persetujuan eksplisit dari pemilik serta penerima.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <button
              type="button"
              onClick={() => onOpenAgent(AGENT_EXAMPLE_PROMPT)}
              className="sketch-btn inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#DDF1EA] px-5 py-2.5 text-sm font-extrabold text-[#133A35]"
            >
              <Bot className="h-4 w-4" />
              Coba Pencarian Cerdas
            </button>
            <button
              type="button"
              onClick={() => onOpenAgent(AGENT_EXAMPLE_PROMPT)}
              className="max-w-xs text-left text-[11px] font-medium text-white/70 underline decoration-dashed hover:text-[#287A70] sm:text-right"
            >
              “{AGENT_EXAMPLE_PROMPT}”
            </button>
          </div>
        </div>
      </section>

      {/* E. Peta Sebaran Ekosistem (MVP Samarinda, expandable Kalimantan) */}
      <ExploreEcosystemMap
        scope={scope}
        onChangeScope={(next) => {
          setScope(next);
          if (next === 'samarinda') setProvinceFilter('');
        }}
        clusters={mapClusters}
        services={mapServices}
        loading={mapLoading}
        onOpenFullMap={() => onOpenTab('map')}
        onAddMaterial={() => onOpenAdd('ITEMS')}
        onSelectService={(svcId) => {
          const found = partnersList.find((p) => p.id === svcId);
          if (found) setSelectedPartner(found);
          else setActiveTab('services');
        }}
        onSelectTab={(t) => setActiveTab(t)}
      />

      {/* F. Statistik Ekosistem Nyata (Pemisahan Status Lifecycle yang Tegas) */}
      <section className="sketch-card space-y-5 rounded-3xl bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#133A35] sm:text-2xl">
              Statistik Ekosistem
            </h2>
            <p className="text-xs font-medium text-[#4D4D46] sm:text-sm">
              {statsData?.regionFocus.label || 'Kota Samarinda, Kalimantan Timur'} · Angka dihitung langsung dari basis data nyata.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#287A70]/16 bg-[#F6F3E9] px-2.5 py-1 text-[11px] font-bold text-[#133A35]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#17675F]" />
            Tanpa data simulasi
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: 'Material Terdaftar',
              value: s?.materialTerdaftar ?? 0,
              sub: `${s?.materialTersedia ?? 0} tersedia`,
              bg: '#A5DCD0',
            },
            {
              label: 'Panjang Kain Tersedia',
              value: s?.totalPanjangMeter ?? 0,
              sub: otherUnitsNote ? `m · lain: ${otherUnitsNote}` : 'meter (satuan meter saja)',
              bg: '#287A70',
            },
            {
              label: 'Kebutuhan UMKM Aktif',
              value: s?.kebutuhanUmkmAktif ?? 0,
              sub: 'permintaan terbuka',
              bg: '#FDE5EE',
            },
            {
              label: 'Rencana Matching',
              value: s?.jumlahRencanaMatching ?? 0,
              sub: 'proposal aktif',
              bg: '#F6F3E9',
            },
            {
              label: 'Penyaluran Selesai',
              value: s?.penyaluranSelesai ?? 0,
              sub: 'dikirim / diproses',
              bg: '#F5F5F2',
            },
            {
              label: 'Pemanfaatan Dikonfirmasi',
              value: s?.pemanfaatanDikonfirmasi ?? 0,
              sub: 'terverifikasi penerima',
              bg: '#D1FAE5',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-[#287A70]/15 p-3.5"
              style={{ backgroundColor: stat.bg }}
            >
              <p className="text-[11px] font-extrabold leading-snug text-[#133A35]">
                {stat.label}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-extrabold text-[#133A35] tabular-nums">
                {statsLoading ? '–' : stat.value.toLocaleString('id-ID')}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[10px] font-semibold text-[#133A35]/75">
                {stat.sub}
              </p>
            </div>
          ))}
        </div>

        {/* Pemisahan Tegas Status Siklus Hidup (Tidak Pernah Menyamakan Pengiriman = Pemanfaatan!) */}
        <div className="space-y-2 rounded-2xl border-2 border-dashed border-[#287A70]/20 bg-[#F5F5F2] p-4">
          <p className="text-xs font-extrabold text-[#133A35]">
            Pemisahan Status Siklus Penyelamatan Material
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              { label: '1. Material Terdaftar', val: s?.materialTerdaftar ?? 0 },
              { label: '2. Matching Berhasil', val: s?.matchingBerhasil ?? 0 },
              { label: '3. Penyaluran Selesai', val: s?.penyaluranSelesai ?? 0 },
              { label: '4. Penerimaan Dikonfirmasi', val: s?.penerimaanDikonfirmasi ?? 0 },
              { label: '5. Pemanfaatan Dikonfirmasi', val: s?.pemanfaatanDikonfirmasi ?? 0 },
            ].map((step) => (
              <div
                key={step.label}
                className="rounded-xl border border-[#287A70]/16 bg-white px-3 py-2 text-center"
              >
                <p className="text-[10px] font-bold text-[#4D4D46]">{step.label}</p>
                <p className="mt-0.5 font-mono text-lg font-extrabold text-[#133A35] tabular-nums">
                  {statsLoading ? '–' : step.val}
                </p>
              </div>
            ))}
          </div>
          <p className="text-[11px] font-medium text-[#4D4D46]">
            Pengiriman yang sedang berjalan atau selesai diantar tidak otomatis dihitung sebagai pemanfaatan kembali sebelum penerima mengonfirmasi penggunaannya.
          </p>
        </div>
      </section>

      {/* G. Direktori Mitra Jasa Pendukung (Bagian Terpisah dari Material) */}
      {activeTab !== 'services' && (
        <section className="sketch-card space-y-4 rounded-3xl bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Wrench className="h-5 w-5 text-[#133A35]" />
                <h2 className="text-xl font-extrabold tracking-tight text-[#133A35] sm:text-2xl">
                  Direktori Mitra Jasa Pendukung
                </h2>
              </div>
              <p className="mt-0.5 text-xs font-medium text-[#4D4D46] sm:text-sm">
                Penjahit, pengrajin pengolah kain, jasa perbaikan, dan jasa pengangkutan — terpisah dari kategori material.
              </p>
            </div>
            <button
              type="button"
              onClick={openPartnerModal}
              className="sketch-btn inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#17675F] px-4 text-xs font-extrabold text-white"
            >
              <PlusCircle className="h-3.5 w-3.5 text-[#287A70]" />
              Usulkan Mitra
            </button>
          </div>

          {partnersList.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed border-[#287A70]/20 bg-[#F5F5F2] px-5 py-7 text-center">
              <Layers className="h-7 w-7 text-[#4D4D46]" />
              <p className="text-sm font-extrabold text-[#133A35]">
                Belum ada mitra jasa terverifikasi di wilayah ini.
              </p>
              <p className="max-w-lg text-xs font-medium text-[#4D4D46]">
                Kami menunggu persetujuan dan verifikasi admin sebelum menampilkan mitra layanan. Ajukan mitra penjahit, pengolah kain, atau pengangkutan yang kamu kenal.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {partnersList.slice(0, 6).map(renderPartnerCard)}
            </div>
          )}
        </section>
      )}

      {/* Modal Detail Kebutuhan UMKM */}
      {selectedNeed && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#133A35]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedNeed(null)}
        >
          <div
            className="sketch-card sl-drawer-in max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#287A70]/12/15 pb-3">
              <div>
                <p className="text-xs font-extrabold text-[#F20B63]">{selectedNeed.seekerLabel}</p>
                <h3 className="text-xl font-extrabold text-[#133A35]">
                  {selectedNeed.requiredMaterial}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNeed(null)}
                aria-label="Tutup detail"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#287A70]/15 bg-[#F5F5F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#287A70]/16 bg-[#F5F5F2] p-2.5">
                  <span className="font-bold text-[#4D4D46]">Jumlah dibutuhkan</span>
                  <p className="font-mono text-base font-extrabold text-[#133A35]">
                    {selectedNeed.requiredQuantity} {selectedNeed.unit}
                  </p>
                </div>
                <div className="rounded-xl border border-[#287A70]/16 bg-[#F5F5F2] p-2.5">
                  <span className="font-bold text-[#4D4D46]">Jenis & Warna</span>
                  <p className="font-extrabold text-[#133A35]">
                    {selectedNeed.materialType} · {selectedNeed.preferredColor || 'Bebas'}
                  </p>
                </div>
              </div>
              <p className="text-xs font-semibold text-[#133A35]">
                Kondisi minimum: {selectedNeed.requiredCondition} (Grade {selectedNeed.minimumQuality})
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4D4D46]">
                <MapPin className="h-3.5 w-3.5 text-[#17675F]" />
                {selectedNeed.publicAreaLabel}
              </p>
              {selectedNeed.deadline && (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D4D46]">
                  <CalendarClock className="h-3.5 w-3.5 text-[#F20B63]" />
                  Target waktu: {selectedNeed.deadline}
                </p>
              )}
              {selectedNeed.additionalRequirements && (
                <div className="rounded-xl border border-[#287A70]/14 bg-[#F6F3E9]/60 p-3 text-xs font-medium text-[#133A35]">
                  {selectedNeed.additionalRequirements}
                </div>
              )}
              <p className="text-[11px] font-medium text-[#4D4D46]">
                Kontak pribadi penerima dilindungi dan tidak ditampilkan ke publik sebelum proses persetujuan matching.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const n = selectedNeed;
                  setSelectedNeed(null);
                  onOpenAgent(
                    `Bantu carikan stok sisa kain untuk kebutuhan "${n.requiredMaterial}" (${n.requiredQuantity} ${n.unit}) di ${n.publicAreaLabel}.`,
                    n.id,
                  );
                }}
                className="sketch-btn inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#17675F] px-4 text-sm font-extrabold text-white"
              >
                <Bot className="h-4 w-4 text-[#287A70]" />
                Cocokkan via AI Agent
              </button>
              <button
                type="button"
                onClick={() => setSelectedNeed(null)}
                className="sketch-btn min-h-[42px] rounded-xl bg-white px-4 text-sm font-bold text-[#133A35]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Mitra Jasa */}
      {selectedPartner && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#133A35]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedPartner(null)}
        >
          <div
            className="sketch-card sl-drawer-in max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#287A70]/12/15 pb-3">
              <div>
                <span className="inline-flex items-center gap-1 rounded-md border border-[#287A70]/18 bg-[#A5DCD0]/60 px-2 py-0.5 text-[10px] font-extrabold text-[#133A35]">
                  {getServiceTypeLabel(selectedPartner.serviceType)}
                </span>
                <h3 className="mt-1.5 text-xl font-extrabold text-[#133A35]">
                  {selectedPartner.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                aria-label="Tutup detail mitra"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#287A70]/15 bg-[#F5F5F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <p className="font-semibold text-[#133A35]">
                Status:{' '}
                <strong>
                  {selectedPartner.verificationStatus === 'verified'
                    ? 'Terverifikasi'
                    : selectedPartner.verificationStatus === 'pending_verification'
                      ? 'Menunggu Verifikasi Admin'
                      : 'Ditolak'}
                </strong>
              </p>
              <p className="inline-flex items-start gap-1.5 font-bold text-[#4D4D46]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F20B63]" />
                <span>
                  {selectedPartner.publicAddress} — {selectedPartner.regencyName}, {selectedPartner.provinceName}
                </span>
              </p>
              {selectedPartner.description && (
                <p className="leading-relaxed font-medium text-[#3D4A47]">
                  {selectedPartner.description}
                </p>
              )}
              {selectedPartner.acceptedMaterials.length > 0 && (
                <div className="space-y-1">
                  <p className="font-extrabold text-[#133A35]">Material yang ditangani:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedPartner.acceptedMaterials.map((m) => (
                      <span
                        key={m}
                        className="rounded-md border border-[#287A70]/20 bg-[#F6F3E9] px-2 py-0.5 font-bold text-[#133A35]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {selectedPartner.operatingHours && (
                <p className="font-semibold text-[#4D4D46]">
                  Jam operasional: {selectedPartner.operatingHours}
                </p>
              )}
              {selectedPartner.contactInfo && (
                <p className="font-semibold text-[#133A35]">
                  Kontak publik: {selectedPartner.contactInfo}
                </p>
              )}
              {selectedPartner.sourceNote && (
                <p className="text-[11px] font-medium text-[#4D4D46]">
                  Catatan sumber: {selectedPartner.sourceNote}
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                className="sketch-btn min-h-[40px] rounded-xl bg-white px-4 text-sm font-bold text-[#133A35]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Usulkan Mitra Jasa */}
      {session && user && (
        <ExplorePartnerModal
          open={partnerModalOpen}
          session={session}
          user={user}
          onClose={() => setPartnerModalOpen(false)}
          onSubmitted={(msg) => {
            onNotify(msg, 'success');
            void loadPartners();
            void loadStatsAndMap();
          }}
        />
      )}
    </div>
  );
}
