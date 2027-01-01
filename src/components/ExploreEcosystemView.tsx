import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  CalendarClock,
  ClipboardList,
  Layers,
  Leaf,
  MapPin,
  Package,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  apiRequest,
  fetchExploreStats,
  fetchPublicCatalog,
  fetchPublicNeeds,
  resolveApiUrl,
  type ApiUser,
  type ExploreStatsResponse,
  type MaterialRecord,
  type PublicNeedRecord,
  type SessionConfig,
} from '../lib/api.ts';
import {
  CATEGORY_TAXONOMY,
  GENERATED_IMAGES,
  type ListingGroup,
} from '../shared/constants.ts';
import {
  cleanRegionName,
  getProvinceById,
  getServiceTypeLabel,
  INDONESIA_PROVINCES,
  SERVICE_DIRECTORY_TYPES,
  type LocationHierarchyValue,
} from '../shared/locationUtils.ts';
import { LocationPicker } from './LocationPicker.tsx';
import { SketchItemCard } from './SketchItemCard.tsx';
import { ContextualSkeleton } from './SecondLifeLoader.tsx';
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

const NEED_STATUS_LABELS: Record<string, { label: string; badgeClass: string }> = {
  open: {
    label: 'Terbuka',
    badgeClass: 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]',
  },
  matched: {
    label: 'Dicocokkan',
    badgeClass: 'bg-[#A7F3D0] text-[#022C22] dark:bg-[#174637] dark:text-[#A7F3D0]',
  },
  pending_approval: {
    label: 'Menunggu Persetujuan',
    badgeClass: 'bg-[#FAF8F2] text-[#5D4E2E] dark:bg-[#232016] dark:text-[#E8DFC0]',
  },
  completed: {
    label: 'Selesai',
    badgeClass: 'bg-[#064E3B] text-white dark:bg-[#047857] dark:text-white',
  },
};

const AGENT_EXAMPLE_PROMPT =
  'Saya membutuhkan kain perca sekitar 5 meter untuk membuat produk kerajinan.';

const EXPLORE_LOCATION_STORAGE_KEY = 'sl_explore_location_v1';

interface PersistedExploreLocation {
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtId: string;
  districtName: string;
}

const EMPTY_EXPLORE_LOCATION: PersistedExploreLocation = {
  provinceId: '',
  provinceName: '',
  regencyId: '',
  regencyName: '',
  districtId: '',
  districtName: '',
};

function readPersistedExploreLocation(): PersistedExploreLocation {
  if (typeof window === 'undefined') return EMPTY_EXPLORE_LOCATION;
  try {
    const raw = window.localStorage.getItem(EXPLORE_LOCATION_STORAGE_KEY);
    if (!raw) return EMPTY_EXPLORE_LOCATION;
    const parsed = JSON.parse(raw) as Partial<PersistedExploreLocation>;
    return {
      provinceId: typeof parsed.provinceId === 'string' ? parsed.provinceId.trim() : '',
      provinceName: typeof parsed.provinceName === 'string' ? parsed.provinceName.trim() : '',
      regencyId: typeof parsed.regencyId === 'string' ? parsed.regencyId.trim() : '',
      regencyName: typeof parsed.regencyName === 'string' ? parsed.regencyName.trim() : '',
      districtId: typeof parsed.districtId === 'string' ? parsed.districtId.trim() : '',
      districtName: typeof parsed.districtName === 'string' ? parsed.districtName.trim() : '',
    };
  } catch {
    return EMPTY_EXPLORE_LOCATION;
  }
}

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
  const [initialLocation] = useState<PersistedExploreLocation>(() => readPersistedExploreLocation());
  const [scope, setScope] = useState<'indonesia' | 'province'>(
    initialLocation.provinceId ? 'province' : 'indonesia',
  );
  const [provinceFilter, setProvinceFilter] = useState<string>(initialLocation.provinceId);
  const [provinceName, setProvinceName] = useState<string>(initialLocation.provinceName);
  const [regencyFilter, setRegencyFilter] = useState<string>(initialLocation.regencyId);
  const [regencyName, setRegencyName] = useState<string>(initialLocation.regencyName);
  const [districtFilter, setDistrictFilter] = useState<string>(initialLocation.districtId);
  const [districtName, setDistrictName] = useState<string>(initialLocation.districtName);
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
  const [materialsError, setMaterialsError] = useState<string | null>(null);
  const [materialsTotal, setMaterialsTotal] = useState(0);

  const [needsList, setNeedsList] = useState<PublicNeedRecord[]>([]);
  const [needsLoading, setNeedsLoading] = useState(true);
  const [needsError, setNeedsError] = useState<string | null>(null);

  const [partnersList, setPartnersList] = useState<PartnerEntry[]>([]);
  const [partnersLoading, setPartnersLoading] = useState(true);
  const [partnersError, setPartnersError] = useState<string | null>(null);

  const [statsData, setStatsData] = useState<ExploreStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  const [mapClusters, setMapClusters] = useState<ExploreMapCluster[]>([]);
  const [mapServices, setMapServices] = useState<ExploreMapService[]>([]);
  const [mapLoading, setMapLoading] = useState(true);

  const materialsAbortRef = useRef<AbortController | null>(null);
  const needsAbortRef = useRef<AbortController | null>(null);
  const partnersAbortRef = useRef<AbortController | null>(null);
  const statsAbortRef = useRef<AbortController | null>(null);

  // Modals
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [selectedNeed, setSelectedNeed] = useState<PublicNeedRecord | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<PartnerEntry | null>(null);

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

  // Persist Explore location filter across page refreshes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (!provinceFilter && !regencyFilter && !districtFilter) {
        window.localStorage.removeItem(EXPLORE_LOCATION_STORAGE_KEY);
      } else {
        const payload: PersistedExploreLocation = {
          provinceId: provinceFilter,
          provinceName,
          regencyId: regencyFilter,
          regencyName,
          districtId: districtFilter,
          districtName,
        };
        window.localStorage.setItem(EXPLORE_LOCATION_STORAGE_KEY, JSON.stringify(payload));
      }
    } catch {
      // Ignore storage quota/privacy mode errors
    }
  }, [provinceFilter, provinceName, regencyFilter, regencyName, districtFilter, districtName]);

  const effectiveProvinceId = provinceFilter || undefined;
  const effectiveRegencyId = regencyFilter || undefined;
  const effectiveDistrictId = districtFilter || undefined;

  const selectedLocationLabel = useMemo(() => {
    const parts = [
      districtName ? cleanRegionName(districtName) : '',
      regencyName ? cleanRegionName(regencyName) : '',
      provinceName
        ? cleanRegionName(provinceName)
        : provinceFilter
          ? cleanRegionName(getProvinceById(provinceFilter)?.name || 'Provinsi Terpilih')
          : '',
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(', ') : 'Semua lokasi (Seluruh Indonesia)';
  }, [districtName, regencyName, provinceName, provinceFilter]);

  // Load real materials catalog
  const loadMaterials = useCallback(async () => {
    materialsAbortRef.current?.abort();
    const controller = new AbortController();
    materialsAbortRef.current = controller;
    setMaterialsLoading(true);
    setMaterialsError(null);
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
        districtId: effectiveDistrictId,
        search: appliedSearch || undefined,
        limit: 24,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setMaterialsList(res.items);
      setMaterialsTotal(res.total);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setMaterialsList([]);
      setMaterialsTotal(0);
      setMaterialsError(err instanceof Error ? err.message : 'Belum bisa memuat katalog material.');
    } finally {
      if (!controller.signal.aborted) setMaterialsLoading(false);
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
    effectiveDistrictId,
    appliedSearch,
  ]);

  // Load privacy-safe public UMKM needs
  const loadNeeds = useCallback(async () => {
    needsAbortRef.current?.abort();
    const controller = new AbortController();
    needsAbortRef.current = controller;
    setNeedsLoading(true);
    setNeedsError(null);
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
        districtId: effectiveDistrictId,
        minQty: Number.isFinite(parsedMin) && parsedMin > 0 ? parsedMin : undefined,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setNeedsList(res.needs);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setNeedsList([]);
      setNeedsError(err instanceof Error ? err.message : 'Belum bisa memuat daftar kebutuhan UMKM.');
    } finally {
      if (!controller.signal.aborted) setNeedsLoading(false);
    }
  }, [
    appliedSearch,
    fabricType,
    colorFilter,
    conditionFilter,
    needStatusFilter,
    effectiveProvinceId,
    effectiveRegencyId,
    effectiveDistrictId,
    minQty,
  ]);

  // Load verified partner services directory (authenticated users also see their own pending proposals)
  const loadPartners = useCallback(async () => {
    partnersAbortRef.current?.abort();
    const controller = new AbortController();
    partnersAbortRef.current = controller;
    setPartnersLoading(true);
    setPartnersError(null);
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
          { signal: controller.signal },
        );
        rows = res.services ?? [];
      } else {
        const r = await fetch(resolveApiUrl(`/api/services/directory?${qs.toString()}`), {
          signal: controller.signal,
        });
        if (!r.ok) throw new Error('Belum bisa memuat direktori mitra jasa.');
        const d = (await r.json().catch(() => ({}))) as { services?: PartnerEntry[] };
        rows = d.services ?? [];
      }
      if (!controller.signal.aborted) setPartnersList(rows);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setPartnersList([]);
      setPartnersError(err instanceof Error ? err.message : 'Belum bisa memuat direktori mitra jasa.');
    } finally {
      if (!controller.signal.aborted) setPartnersLoading(false);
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
    statsAbortRef.current?.abort();
    const controller = new AbortController();
    statsAbortRef.current = controller;
    setStatsLoading(true);
    setMapLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveProvinceId) qs.set('provinceId', effectiveProvinceId);
      if (effectiveRegencyId) qs.set('regencyId', effectiveRegencyId);
      if (fabricType !== 'semua') qs.set('materialType', fabricType);

      const [statsRes, mapRes] = await Promise.all([
        fetchExploreStats({
          scope: 'indonesia',
          provinceId: effectiveProvinceId,
          regencyId: effectiveRegencyId,
          signal: controller.signal,
        }),
        fetch(resolveApiUrl(`/api/locations/map-markers?${qs.toString()}`), {
          signal: controller.signal,
        }).then(
          (r) =>
            (r.ok ? r.json() : {}) as Promise<{
              clusters?: ExploreMapCluster[];
              services?: ExploreMapService[];
            }>,
        ),
      ]);
      if (controller.signal.aborted) return;
      setStatsData(statsRes);
      setMapClusters(mapRes.clusters ?? []);
      setMapServices(mapRes.services ?? []);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setStatsData(null);
      setMapClusters([]);
      setMapServices([]);
    } finally {
      if (!controller.signal.aborted) {
        setStatsLoading(false);
        setMapLoading(false);
      }
    }
  }, [effectiveProvinceId, effectiveRegencyId, fabricType]);

  useEffect(() => {
    void loadMaterials();
    return () => materialsAbortRef.current?.abort();
  }, [loadMaterials, refreshTick]);

  useEffect(() => {
    void loadNeeds();
    return () => needsAbortRef.current?.abort();
  }, [loadNeeds, refreshTick]);

  useEffect(() => {
    void loadPartners();
    return () => partnersAbortRef.current?.abort();
  }, [loadPartners, refreshTick]);

  useEffect(() => {
    void loadStatsAndMap();
    return () => statsAbortRef.current?.abort();
  }, [loadStatsAndMap, refreshTick]);

  useEffect(() => {
    if (!selectedNeed && !selectedPartner) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedNeed(null);
        setSelectedPartner(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNeed, selectedPartner]);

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
    if (provinceFilter || regencyFilter || districtFilter) count++;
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
    provinceFilter,
    regencyFilter,
    districtFilter,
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
    setProvinceName('');
    setRegencyFilter('');
    setRegencyName('');
    setDistrictFilter('');
    setDistrictName('');
    setScope('indonesia');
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
        className="sl-eco-card flex h-full flex-col overflow-hidden rounded-2xl bg-white"
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#064E3B]/10 bg-[#F8FAF8] px-4 py-3 dark:border-[#A7F3D0]/12 dark:bg-[#092019]">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#047857] dark:text-[#6EE7B7]">
              <Wrench className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{getServiceTypeLabel(p.serviceType)}</span>
            </p>
            <h3 className="mt-1 truncate text-base font-bold text-[#172B25] dark:text-[#ECFDF5]">{p.name}</h3>
          </div>
          <span
            className={`shrink-0 text-[11px] font-semibold ${
              isVerified
                ? 'text-[#047857] dark:text-[#6EE7B7]'
                : isPending
                  ? 'text-[#7A6329] dark:text-[#FCD34D]'
                  : 'text-[#A11D38] dark:text-[#FDA4AF]'
            }`}
          >
            {isVerified ? 'Terverifikasi' : isPending ? 'Menunggu' : 'Ditolak'}
          </span>
        </div>

        <div className="flex flex-1 flex-col gap-2.5 p-4 text-xs">
          <p className="inline-flex items-center gap-1 font-medium text-[#3F5951] dark:text-[#A7D3C5]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
            <span className="truncate">
              {p.districtName ? `Kec. ${p.districtName}, ` : ''}
              {p.regencyName}
            </span>
          </p>
          {p.description && (
            <p className="line-clamp-2 font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
              {p.description}
            </p>
          )}
          {p.acceptedMaterials.length > 0 && (
            <p className="truncate pt-0.5 text-[11px] font-medium text-[#064E3B] dark:text-[#A7F3D0]">
              Material: {p.acceptedMaterials.slice(0, 4).join(' · ')}
            </p>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSelectedPartner(p)}
              className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-[#064E3B]/15 bg-white px-3 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
            >
              Lihat Detail
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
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
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#064E3B]/15 bg-white px-4 py-2 text-xs font-bold text-[#172B25] transition-colors hover:bg-[#ECFDF5] sm:text-sm dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
        >
          <ArrowLeft className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
          Kembali ke Home
        </button>

        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
          <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
          <span>{selectedLocationLabel}</span>
        </div>
      </div>

      {/* B. Hero Section — Distinct identity & photography for Textile, Organic, and Service */}
      {(() => {
        const isServiceHero = activeTab === 'services';
        const isOrganicHero = activeTab === 'materials' && materialGroupMode === 'FOOD';
        const heroBg = isServiceHero
          ? 'border-[#064E3B]/14 bg-gradient-to-br from-[#FAF8F2] via-white to-[#EFE8D2] dark:border-[#E8DFC0]/18 dark:from-[#211E16] dark:via-[#151812] dark:to-[#0E2720]'
          : isOrganicHero
            ? 'border-[#064E3B]/14 bg-gradient-to-br from-[#F3F8F1] via-[#FFFDF9] to-[#E6EFE2] dark:border-[#A7F3D0]/16 dark:from-[#16271D] dark:via-[#102219] dark:to-[#0A1C14]'
            : 'border-[#064E3B]/14 bg-gradient-to-br from-[#ECFDF5] via-white to-[#D1FAE5] dark:border-[#A7F3D0]/16 dark:from-[#0C2B22] dark:via-[#0E2720] dark:to-[#092019]';
        const categoryAccent = isServiceHero
          ? 'text-[#5D4E2E] dark:text-[#E8DFC0]'
          : isOrganicHero
            ? 'text-[#047857] dark:text-[#6EE7B7]'
            : 'text-[#064E3B] dark:text-[#A7F3D0]';
        const headlineClass = isServiceHero
          ? 'text-[#172B25] dark:text-[#FAF8F2]'
          : isOrganicHero
            ? 'text-[#022C22] dark:text-[#ECFDF5]'
            : 'text-[#064E3B] dark:text-[#ECFDF5]';
        const categoryLabel = isServiceHero
          ? 'Service · Direktori Keahlian & Mitra'
          : isOrganicHero
            ? 'Organic · Pangan & Kompos Berkelanjutan'
            : 'Textile · Material & Kain Sisa UMKM';
        const HeroCategoryIcon = isServiceHero ? Wrench : isOrganicHero ? Leaf : Scissors;
        const heroImage = isServiceHero
          ? GENERATED_IMAGES.cardService
          : isOrganicHero
            ? GENERATED_IMAGES.cardOrganic
            : GENERATED_IMAGES.catTextileDrape;
        const heroImageCaption = isServiceHero
          ? 'Jaringan penjahit, pengrajin, & jasa perbaikan lokal'
          : isOrganicHero
            ? 'Pemisahan jelas antara pangan layak & khusus kompos'
            : 'Kurasi kain perca, tenun, batik, denim, & tekstil sisa';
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
          ? 'Jarak garis lurus antar mitra dihitung memakai rumus Haversine jika koordinat wilayah tersedia — bukan rute atau estimasi ongkos kirim.'
          : isOrganicHero
            ? 'Filter otomatis disesuaikan untuk produk organik & pangan (tanpa filter kain tekstil). Selalu periksa label pangan vs khusus kompos.'
            : 'Fokus MVP pada sisa kain di Kota Samarinda, dengan referensi wilayah 38 provinsi dan 514 kabupaten/kota yang siap diperluas.';

        return (
          <section className={`relative overflow-hidden rounded-[28px] border p-5 shadow-[0_18px_46px_rgba(2,44,34,0.08)] sm:rounded-[32px] sm:p-8 ${heroBg}`}>
            <div className="grid items-center gap-6 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className={`inline-flex items-center gap-1.5 ${categoryAccent}`}>
                    <HeroCategoryIcon className="h-3.5 w-3.5" />
                    {categoryLabel}
                  </span>
                  <span aria-hidden="true" className="text-[#064E3B]/35 dark:text-[#A7F3D0]/35">·</span>
                  <span className="inline-flex items-center gap-1 text-[#3F5951]">
                    <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                    {selectedLocationLabel}
                  </span>
                </div>

                <div className="space-y-2.5">
                  <h1 className={`sl-h1 ${headlineClass}`}>
                    {heroHeadline}
                  </h1>
                  <p className="max-w-2xl text-sm font-medium leading-relaxed text-[#3F5951] sm:text-base">
                    {heroDesc}
                  </p>
                </div>

                <p className="max-w-xl text-xs font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                  {heroNote}
                </p>

                <div className="flex flex-wrap gap-2.5 pt-1">
                  {isServiceHero ? (
                    <button
                      type="button"
                      onClick={openPartnerModal}
                      className="sl-btn-primary px-5 py-2.5 text-sm"
                    >
                      <PlusCircle className="h-4 w-4 text-[#A7F3D0]" />
                      Usulkan Mitra Jasa
                    </button>
                  ) : isOrganicHero ? (
                    <button
                      type="button"
                      onClick={() => onOpenAdd('FOOD')}
                      className="sl-btn-primary px-5 py-2.5 text-sm"
                    >
                      <Leaf className="h-4 w-4 text-[#A7F3D0]" />
                      Bagikan Produk Organic
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTab('compatibility')}
                      className="sl-ai-cta-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      <Sparkles className="h-4 w-4 text-[#D1FAE5]" />
                      Hitung Compatibility Score
                    </button>
                  )}

                  {!isOrganicHero && !isServiceHero && (
                    <button
                      type="button"
                      onClick={() => onOpenAdd('ITEMS')}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#D1FAE5] px-5 py-2.5 text-sm font-semibold text-[#064E3B] transition-colors hover:bg-[#A7F3D0] dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184034]"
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
                          ? 'Saya mencari penjahit atau jasa perbaikan tekstil terdekat di Indonesia.'
                          : isOrganicHero
                            ? 'Rekomendasikan produk organik atau bahan kompos yang tersedia.'
                            : AGENT_EXAMPLE_PROMPT,
                      )
                    }
                    className="sl-btn-secondary px-5 py-2.5 text-sm"
                  >
                    <Bot className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
                    Tanya AI Agent
                  </button>
                </div>
              </div>

              {/* Kartu Visual Kategori + Ringkasan Data Nyata */}
              <div className="space-y-3 lg:col-span-5">
                <div className="relative aspect-[16/9] overflow-hidden rounded-2xl border border-[#064E3B]/12 shadow-sm dark:border-[#A7F3D0]/16">
                  <img
                    src={heroImage}
                    alt={categoryLabel}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#022C22]/80 via-[#022C22]/30 to-transparent p-3.5">
                    <p className="text-xs font-semibold text-white">{heroImageCaption}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
                  <div className="sl-bento-card rounded-2xl p-3 dark:bg-[#0E2720]">
                    <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Material Tersedia</p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">
                      {statsLoading ? '–' : (s?.materialTersedia ?? 0)}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#047857] dark:text-[#6EE7B7]">Data nyata</p>
                  </div>
                  <div className="sl-bento-card rounded-2xl p-3 dark:bg-[#0E2720]">
                    <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Kebutuhan UMKM</p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#047857] tabular-nums dark:text-[#6EE7B7]">
                      {statsLoading ? '–' : (s?.kebutuhanUmkmAktif ?? 0)}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">Permintaan aktif</p>
                  </div>
                  <div className="sl-bento-card rounded-2xl p-3 dark:bg-[#0E2720]">
                    <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Mitra Jasa</p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#172B25] tabular-nums dark:text-[#ECFDF5]">
                      {statsLoading ? '–' : (s?.mitraJasaTerverifikasi ?? 0)}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">Terverifikasi</p>
                  </div>
                  <div className="sl-bento-card rounded-2xl p-3 dark:bg-[#0E2720]">
                    <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Pemanfaatan</p>
                    <p className="mt-1 font-mono text-xl font-bold text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">
                      {statsLoading ? '–' : (s?.pemanfaatanDikonfirmasi ?? 0)}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">Terkonfirmasi</p>
                  </div>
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
                label: materialGroupMode === 'FOOD' ? 'Produk Organic' : 'Material Tersedia',
                shortLabel: materialGroupMode === 'FOOD' ? 'Organic' : 'Material',
                icon: materialGroupMode === 'FOOD' ? Leaf : Package,
                count: materialsTotal,
                activeBg: '#064E3B',
                activeText: '#FFFFFF',
              },
              {
                key: 'needs' as DiscoveryTab,
                label: 'Kebutuhan UMKM',
                shortLabel: 'Kebutuhan',
                icon: ClipboardList,
                count: needsList.length,
                activeBg: '#047857',
                activeText: '#FFFFFF',
              },
              {
                key: 'services' as DiscoveryTab,
                label: 'Mitra Jasa',
                shortLabel: 'Mitra Jasa',
                icon: Wrench,
                count: partnersList.filter((p) => p.verificationStatus === 'verified').length,
                activeBg: '#172B25',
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
                className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border px-2.5 py-2 text-xs font-bold transition-all whitespace-nowrap shrink-0 sm:gap-2 sm:px-5 sm:text-sm ${
                  isActive
                    ? 'border-[#064E3B] shadow-sm dark:border-[#6EE7B7]/35'
                    : 'border-[#064E3B]/15 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="truncate sm:hidden">{tab.shortLabel}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-[#ECFDF5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* D. Pencarian & Filter Nyata (Terhubung langsung ke PostgreSQL) */}
        <div className="sl-glass-card space-y-3 rounded-2xl p-4 dark:bg-[#0E2720]">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3 py-2.5 focus-within:border-[#047857] focus-within:ring-2 focus-within:ring-[#047857]/15 dark:border-[#A7F3D0]/18 dark:bg-[#092019]">
              <Search className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  activeTab === 'materials'
                    ? materialGroupMode === 'FOOD'
                      ? 'Cari nama pangan, bahan kompos, deskripsi, atau wilayah...'
                      : 'Cari nama kain, warna/motif, deskripsi, atau wilayah...'
                    : activeTab === 'needs'
                      ? 'Cari kebutuhan UMKM, jenis kain, atau spesifikasi...'
                      : 'Cari nama mitra, penjahit, perbaikan, atau material...'
                }
                className="w-full bg-transparent text-sm font-medium text-[#172B25] placeholder:text-[#5B726D] outline-none dark:text-[#ECFDF5] dark:placeholder:text-[#8FB0A6]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Selector Wilayah Nasional (38 Provinsi Indonesia) */}
              <select
                aria-label="Filter wilayah provinsi Indonesia"
                value={provinceFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    setScope('indonesia');
                    setProvinceFilter('');
                    setProvinceName('');
                    setRegencyFilter('');
                    setRegencyName('');
                    setDistrictFilter('');
                    setDistrictName('');
                  } else {
                    const p = getProvinceById(val);
                    setScope('province');
                    setProvinceFilter(val);
                    setProvinceName(p?.name || '');
                    setRegencyFilter('');
                    setRegencyName('');
                    setDistrictFilter('');
                    setDistrictName('');
                  }
                }}
                className="min-h-[40px] max-w-[230px] rounded-xl border border-[#064E3B]/15 bg-white px-3 text-xs font-bold text-[#064E3B] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
              >
                <option value="">Semua lokasi (Seluruh Indonesia)</option>
                {INDONESIA_PROVINCES.map((prov) => (
                  <option key={prov.id} value={prov.id}>
                    {prov.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  showFilters || activeFilterCount > 0
                    ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7]/35 dark:bg-[#047857]'
                    : 'border-[#064E3B]/15 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filter
                {activeFilterCount > 0 && (
                  <span className="rounded-full bg-[#D1FAE5] px-1.5 py-0.5 text-[11px] font-bold text-[#064E3B]">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {(activeFilterCount > 0 || searchInput.trim()) && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#064E3B]/15 bg-white px-3 text-xs font-semibold text-[#3F5951] hover:bg-[#ECFDF5] whitespace-nowrap shrink-0 dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#A7D3C5] dark:hover:bg-[#123128]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>

          {showFilters && (
            <div className="space-y-3 border-t border-[#064E3B]/10 pt-3 dark:border-[#A7F3D0]/12">
              {activeTab === 'materials' && (
                <>
                  {/* Filter adaptif: filter Kain & Motif HANYA muncul pada mode Textile (ITEMS), TIDAK pada Organic (FOOD) */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {materialGroupMode === 'ITEMS' && (
                      <>
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jenis Kain</span>
                          <select
                            value={fabricType}
                            onChange={(e) => setFabricType(e.target.value)}
                            className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          >
                            {FABRIC_TYPES.map((f) => (
                              <option key={f.key} value={f.key}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                            Warna &amp; Motif
                          </span>
                          <input
                            type="text"
                            value={colorFilter}
                            onChange={(e) => setColorFilter(e.target.value)}
                            placeholder="Mis. merah, motif tenun"
                            className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                          />
                        </label>
                      </>
                    )}
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                        {materialGroupMode === 'FOOD' ? 'Kondisi Produk' : 'Kondisi Kain'}
                      </span>
                      <select
                        value={conditionFilter}
                        onChange={(e) => setConditionFilter(e.target.value)}
                        className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                      >
                        {CONDITION_OPTIONS.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                        Status Ketersediaan
                      </span>
                      <select
                        value={availabilityFilter}
                        onChange={(e) => setAvailabilityFilter(e.target.value)}
                        className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                        Ukuran / Satuan
                      </span>
                      <select
                        value={unitFilter}
                        onChange={(e) => setUnitFilter(e.target.value)}
                        className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                      >
                        <option value="semua">Semua Satuan</option>
                        <option value="meter">Meter (m)</option>
                        <option value="kg">Kilogram (kg)</option>
                        <option value="potong">Potong</option>
                        <option value="lembar">Lembar</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                        Jumlah Minimal
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={minQty}
                        onChange={(e) => setMinQty(e.target.value)}
                        placeholder="Mis. 5"
                        className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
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
                        className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                      >
                        <option value="ITEMS">Textile (Kain &amp; Material)</option>
                        <option value="FOOD">Organic (Pangan &amp; Kompos)</option>
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Sub-kategori</span>
                      <select
                        value={selectedSubCategory}
                        onChange={(e) => setSelectedSubCategory(e.target.value)}
                        className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
                    <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jenis Kain</span>
                    <select
                      value={fabricType}
                      onChange={(e) => setFabricType(e.target.value)}
                      className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    >
                      {FABRIC_TYPES.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Warna / Motif</span>
                    <input
                      type="text"
                      value={colorFilter}
                      onChange={(e) => setColorFilter(e.target.value)}
                      placeholder="Mis. putih, polos"
                      className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                      Status Permintaan
                    </span>
                    <select
                      value={needStatusFilter}
                      onChange={(e) => setNeedStatusFilter(e.target.value)}
                      className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    >
                      {NEED_STATUS_OPTIONS.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                      Jumlah Minimal
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={minQty}
                      onChange={(e) => setMinQty(e.target.value)}
                      placeholder="Mis. 5"
                      className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    />
                  </label>
                </div>
              )}

              {activeTab === 'services' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jenis Layanan</span>
                    <select
                      value={serviceTypeFilter}
                      onChange={(e) => setServiceTypeFilter(e.target.value)}
                      className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
                    <span className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                      Material Ditangani
                    </span>
                    <select
                      value={serviceMaterialFilter}
                      onChange={(e) => setServiceMaterialFilter(e.target.value)}
                      className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-medium text-[#172B25] outline-none focus:border-[#047857] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
                    >
                      <option value="semua">Semua Material</option>
                      <option value="perca">Kain Perca</option>
                      <option value="katun">Katun</option>
                      <option value="tenun">Tenun</option>
                      <option value="batik">Batik</option>
                      <option value="denim">Denim</option>
                      <option value="tekstil">Tekstil</option>
                      <option value="plastik">Plastik</option>
                      <option value="kertas">Kertas &amp; Kardus</option>
                    </select>
                  </label>
                </div>
              )}

              <div className="rounded-xl border border-[#064E3B]/12 bg-[#F8FAF8] p-3 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                <LocationPicker
                  label="Filter Lokasi (Semua lokasi / Prov → Kab/Kota → Kec)"
                  value={{
                    provinceId: provinceFilter,
                    provinceName,
                    regencyId: regencyFilter,
                    regencyName,
                    districtId: districtFilter,
                    districtName,
                  }}
                  onChange={(next: LocationHierarchyValue) => {
                    const pId = next.provinceId || '';
                    const rId = pId ? next.regencyId || '' : '';
                    const dId = rId ? next.districtId || '' : '';
                    setScope(pId ? 'province' : 'indonesia');
                    setProvinceFilter(pId);
                    setProvinceName(pId ? next.provinceName || '' : '');
                    setRegencyFilter(rId);
                    setRegencyName(rId ? next.regencyName || '' : '');
                    setDistrictFilter(dId);
                    setDistrictName(dId ? next.districtName || '' : '');
                  }}
                  showDistrict
                  showVillage={false}
                  allowAllIndonesia
                  allowAutocomplete={false}
                  compact
                />
              </div>
            </div>
          )}
        </div>

        {/* Konten Tab Aktif */}
        {activeTab === 'materials' && (
          <div className="space-y-4">
            {/* Organic safety segregation callout (Edible vs Compost) */}
            {materialGroupMode === 'FOOD' && (
              <div className="grid gap-3 rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-4 sm:grid-cols-2 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                  <div>
                    <p className="text-xs font-bold text-[#064E3B] dark:text-[#6EE7B7]">Pangan Layak Konsumsi</p>
                    <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                      Surplus makanan bersih dan layak konsumsi — periksa kemasan, aroma, dan batas waktu simpan sebelum dibagikan.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 border-t border-[#064E3B]/10 pt-2.5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4 dark:border-[#A7F3D0]/12">
                  <Leaf className="mt-0.5 h-4 w-4 shrink-0 text-[#5D4E2E] dark:text-[#E8DFC0]" />
                  <div>
                    <p className="text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">Khusus Kompos &amp; Organik</p>
                    <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                      Sisa dapur, ampas kopi, dan daun hanya untuk kompos, eco-enzyme, atau pupuk — bukan untuk dikonsumsi.
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                Menampilkan <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">{materialsList.length}</strong>{' '}
                {materialGroupMode === 'FOOD' ? 'produk organik & pangan nyata' : 'material nyata'} di{' '}
                {selectedLocationLabel}.
              </p>
              <button
                type="button"
                onClick={() => onOpenAdd(materialGroupMode)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#064E3B] hover:text-[#047857] hover:underline dark:text-[#6EE7B7]"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                {materialGroupMode === 'FOOD' ? 'Bagikan Produk Organic' : 'Tawarkan Sisa Kain / Material'}
              </button>
            </div>

            {materialsLoading ? (
              <ContextualSkeleton
                variant="cards"
                count={6}
                label={
                  materialGroupMode === 'FOOD'
                    ? 'Memuat stok organik & pangan nyata...'
                    : 'Memuat stok material nyata...'
                }
              />
            ) : materialsError ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#D12C4A]/25 px-6 py-10 text-center dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]">
                <p className="text-sm font-semibold text-[#A11D38] dark:text-[#FECDD3]">{materialsError}</p>
                <button
                  type="button"
                  onClick={() => void loadMaterials()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Muat Ulang
                </button>
              </div>
            ) : materialsList.length === 0 ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl px-6 py-10 text-center dark:bg-[#0E2720]">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]">
                  {materialGroupMode === 'FOOD' ? (
                    <Leaf className="h-8 w-8" />
                  ) : (
                    <Package className="h-8 w-8" />
                  )}
                </div>
                <h3 className="sl-h3 text-[#172B25] dark:text-[#ECFDF5]">
                  {materialGroupMode === 'FOOD'
                    ? 'Belum ada produk organik atau pangan yang tersedia di wilayah ini.'
                    : 'Belum ada sisa kain atau material yang tersedia di wilayah ini.'}
                </h3>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
                  Daftar ini hanya menampilkan stok nyata yang diunggah pengguna aktif. Tidak ada data simulasi yang ditampilkan di halaman publik.
                </p>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenAdd(materialGroupMode)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#047857]"
                  >
                    <PlusCircle className="h-4 w-4 text-[#A7F3D0]" />
                    {materialGroupMode === 'FOOD' ? 'Bagikan Produk Organic' : 'Tambahkan Material'}
                  </button>
                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#064E3B]/15 bg-white px-4 text-sm font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
              <p className="text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                Menampilkan <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">{needsList.length}</strong> kebutuhan UMKM terdaftar (privasi kontak terjaga).
              </p>
              <button
                type="button"
                onClick={() => onOpenTab('requests')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#047857] hover:text-[#064E3B] hover:underline dark:text-[#6EE7B7]"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Daftarkan Kebutuhan Baru
              </button>
            </div>

            {needsLoading ? (
              <ContextualSkeleton variant="cards" count={3} label="Memuat kebutuhan UMKM..." />
            ) : needsError ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#D12C4A]/25 px-6 py-10 text-center dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]">
                <p className="text-sm font-semibold text-[#A11D38] dark:text-[#FECDD3]">{needsError}</p>
                <button
                  type="button"
                  onClick={() => void loadNeeds()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Muat Ulang
                </button>
              </div>
            ) : needsList.length === 0 ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl px-6 py-10 text-center dark:bg-[#0E2720]">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#123128]">
                  <ClipboardList className="h-8 w-8 text-[#064E3B] dark:text-[#A7F3D0]" />
                </div>
                <h3 className="text-lg font-bold text-[#172B25] sm:text-xl dark:text-[#ECFDF5]">
                  Belum ada kebutuhan UMKM yang tercatat.
                </h3>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
                  Pelaku usaha kerajinan, suvenir, atau fashion (fokus MVP Samarinda, siap diperluas) dapat mendaftarkan spesifikasi material yang dibutuhkan agar mudah dicocokkan oleh sistem dan SECOND LIFE AI.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTab('requests')}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#047857]"
                >
                  <PlusCircle className="h-4 w-4 text-[#A7F3D0]" />
                  Daftarkan Kebutuhan
                </button>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {needsList.map((need) => {
                  const statusMeta = NEED_STATUS_LABELS[need.status] || {
                    label: need.status,
                    badgeClass: 'bg-[#F2F7F4] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]',
                  };
                  return (
                    <article
                      key={need.id}
                      className="sl-eco-card flex h-full flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#0E2720]"
                    >
                      <div className="flex items-start justify-between gap-2 border-b border-[#064E3B]/10 bg-[#ECFDF5] px-4 py-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                            {need.seekerLabel}
                          </span>
                          <h3 className="truncate text-base font-bold text-[#172B25] dark:text-[#ECFDF5]">
                            {need.requiredMaterial}
                          </h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className="flex flex-1 flex-col gap-2 p-4 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-xl border border-[#064E3B]/10 bg-[#F8FAF8] p-2 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                            <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Jumlah</p>
                            <p className="font-mono text-sm font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                              {need.requiredQuantity} {need.unit}
                            </p>
                          </div>
                          <div className="rounded-xl border border-[#064E3B]/10 bg-[#F8FAF8] p-2 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                            <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Jenis / Warna</p>
                            <p className="truncate font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                              {need.materialType} · {need.preferredColor || 'Bebas'}
                            </p>
                          </div>
                        </div>

                        <p className="font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                          Kondisi min.: <strong className="text-[#172B25] dark:text-[#ECFDF5]">{need.requiredCondition}</strong> (Mutu {need.minimumQuality})
                        </p>

                        <p className="inline-flex items-center gap-1 font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                          <span className="truncate">{need.publicAreaLabel}</span>
                        </p>

                        {need.deadline && (
                          <p className="inline-flex items-center gap-1 font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                            <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[#064E3B] dark:text-[#6EE7B7]" />
                            Target waktu: {need.deadline}
                          </p>
                        )}

                        <div className="mt-auto flex flex-wrap gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setSelectedNeed(need)}
                            className="min-h-[38px] flex-1 rounded-xl border border-[#064E3B]/15 bg-white px-3 text-xs font-bold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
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
                            className="inline-flex min-h-[38px] items-center justify-center gap-1 rounded-xl bg-[#064E3B] px-3 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
                          >
                            <Bot className="h-3.5 w-3.5 text-[#A7F3D0]" />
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
            {/* Quick Service Type Segmented Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sl-hide-scrollbar">
              <button
                type="button"
                onClick={() => setServiceTypeFilter('semua')}
                className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  serviceTypeFilter === 'semua'
                    ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                    : 'border border-[#064E3B]/14 bg-white text-[#3F5951] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#A7D3C5] dark:hover:bg-[#123128]'
                }`}
              >
                Semua Layanan
              </button>
              {SERVICE_DIRECTORY_TYPES.map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setServiceTypeFilter(st.key)}
                  className={`min-h-[36px] rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    serviceTypeFilter === st.key
                      ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                      : 'border border-[#064E3B]/14 bg-white text-[#3F5951] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#A7D3C5] dark:hover:bg-[#123128]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                Menampilkan <strong className="font-mono text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">{partnersList.length}</strong> mitra jasa pendukung (terpisah dari daftar material).
              </p>
              <button
                type="button"
                onClick={openPartnerModal}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#064E3B] hover:text-[#047857] hover:underline dark:text-[#6EE7B7]"
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Usulkan Mitra Jasa
              </button>
            </div>

            {partnersLoading ? (
              <ContextualSkeleton variant="cards" count={3} label="Memuat direktori mitra jasa..." />
            ) : partnersError ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl border border-[#D12C4A]/25 px-6 py-10 text-center dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]">
                <p className="text-sm font-semibold text-[#A11D38] dark:text-[#FECDD3]">{partnersError}</p>
                <button
                  type="button"
                  onClick={() => void loadPartners()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Muat Ulang
                </button>
              </div>
            ) : partnersList.length === 0 ? (
              <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl px-6 py-10 text-center dark:bg-[#0E2720]">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#FAF8F2] dark:border-[#A7F3D0]/18 dark:bg-[#122921]">
                  <Wrench className="h-8 w-8 text-[#064E3B] dark:text-[#A7F3D0]" />
                </div>
                <h3 className="text-lg font-bold text-[#172B25] sm:text-xl dark:text-[#ECFDF5]">
                  Belum ada mitra jasa terverifikasi di wilayah ini.
                </h3>
                <p className="max-w-md text-xs font-medium leading-relaxed text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
                  Kami tidak menampilkan klaim kemitraan sebelum ada persetujuan dan peninjauan tim pengelola SECOND LIFE. Usulkan penjahit, pengrajin pengolah kain, jasa perbaikan, atau pengangkutan yang bersedia bergabung.
                </p>
                <button
                  type="button"
                  onClick={openPartnerModal}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#064E3B] px-5 text-sm font-bold text-white transition-colors hover:bg-[#047857]"
                >
                  <PlusCircle className="h-4 w-4 text-[#A7F3D0]" />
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
      <section className="sl-dark-forest-panel overflow-hidden rounded-3xl border border-[#A7F3D0]/18 p-5 text-white shadow-[0_20px_52px_rgba(2,44,34,0.22)] sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <p className="inline-flex items-center gap-2 text-xs font-semibold text-[#6EE7B7]">
              <Sparkles className="h-3.5 w-3.5" />
              Terhubung Langsung dengan AI Rescue Agent
            </p>
            <h2 className="text-xl font-bold leading-snug sm:text-2xl [text-wrap:balance]">
              Butuh menggabungkan sisa kain dari beberapa pemilik?
            </h2>
            <p className="text-xs font-medium leading-relaxed text-[#D1FAE5]/85 sm:text-sm">
              AI Rescue Agent memeriksa kompatibilitas stok nyata di basis data sebelum menyusun rencana matching. Penggabungan stok lintas pemilik selalu membutuhkan pemeriksaan kecocokan dan persetujuan eksplisit dari pemilik serta penerima.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            <button
              type="button"
              onClick={() => onOpenAgent(AGENT_EXAMPLE_PROMPT)}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#D1FAE5] px-5 py-2.5 text-sm font-bold text-[#022C22] shadow-sm transition-colors hover:bg-white"
            >
              <Bot className="h-4 w-4 text-[#064E3B]" />
              Coba Pencarian Cerdas
            </button>
            <button
              type="button"
              onClick={() => onOpenAgent(AGENT_EXAMPLE_PROMPT)}
              className="max-w-xs text-left text-[11px] font-medium text-[#D1FAE5]/75 underline decoration-dashed hover:text-[#6EE7B7] sm:text-right"
            >
              “{AGENT_EXAMPLE_PROMPT}”
            </button>
          </div>
        </div>
      </section>

      {/* E. Peta Sebaran Ekosistem Seluruh Indonesia */}
      <ExploreEcosystemMap
        scope={scope}
        selectedProvinceId={provinceFilter || undefined}
        onChangeScope={(next) => {
          setScope(next);
          if (next === 'indonesia') {
            setProvinceFilter('');
            setProvinceName('');
            setRegencyFilter('');
            setRegencyName('');
            setDistrictFilter('');
            setDistrictName('');
          }
        }}
        clusters={mapClusters}
        services={mapServices}
        loading={mapLoading}
        onOpenFullMap={() => onOpenTab('map')}
        onAddMaterial={() => onOpenAdd(materialGroupMode === 'FOOD' ? 'FOOD' : 'ITEMS')}
        onSelectService={(svcId) => {
          const found = partnersList.find((p) => p.id === svcId);
          if (found) setSelectedPartner(found);
          else setActiveTab('services');
        }}
        onSelectTab={(t) => setActiveTab(t)}
      />

      {/* F. Statistik Ekosistem Nyata (Pemisahan Status Lifecycle yang Tegas) */}
      <section className="sl-bento-card space-y-5 rounded-3xl bg-white p-5 sm:p-6 dark:bg-[#0E2720]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="sl-h2 text-[#064E3B] dark:text-[#ECFDF5]">
              Statistik Ekosistem
            </h2>
            <p className="text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
              {statsData?.regionFocus.label || 'Seluruh Indonesia (38 Provinsi)'} · Angka dihitung langsung dari basis data nyata.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Tanpa data simulasi
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            {
              label: 'Material Terdaftar',
              value: s?.materialTerdaftar ?? 0,
              sub: `${s?.materialTersedia ?? 0} tersedia`,
              tone: 'bg-[#ECFDF5] border-[#064E3B]/14 dark:bg-[#123128] dark:border-[#A7F3D0]/16',
              valColor: 'text-[#064E3B] dark:text-[#ECFDF5]',
            },
            {
              label: 'Panjang Kain Tersedia',
              value: s?.totalPanjangMeter ?? 0,
              sub: otherUnitsNote ? `m · lain: ${otherUnitsNote}` : 'meter (satuan meter)',
              tone: 'bg-[#F8FAF8] border-[#064E3B]/12 dark:bg-[#092019] dark:border-[#A7F3D0]/14',
              valColor: 'text-[#047857] dark:text-[#6EE7B7]',
            },
            {
              label: 'Kebutuhan UMKM Aktif',
              value: s?.kebutuhanUmkmAktif ?? 0,
              sub: 'permintaan terbuka',
              tone: 'bg-[#F8FAF8] border-[#064E3B]/12 dark:bg-[#092019] dark:border-[#A7F3D0]/14',
              valColor: 'text-[#172B25] dark:text-[#ECFDF5]',
            },
            {
              label: 'Rencana Matching',
              value: s?.jumlahRencanaMatching ?? 0,
              sub: 'proposal aktif',
              tone: 'bg-[#FAF8F2] border-[#064E3B]/12 dark:bg-[#122921] dark:border-[#A7F3D0]/14',
              valColor: 'text-[#172B25] dark:text-[#ECFDF5]',
            },
            {
              label: 'Penyaluran Selesai',
              value: s?.penyaluranSelesai ?? 0,
              sub: 'dikirim / diproses',
              tone: 'bg-[#F8FAF8] border-[#064E3B]/12 dark:bg-[#092019] dark:border-[#A7F3D0]/14',
              valColor: 'text-[#064E3B] dark:text-[#6EE7B7]',
            },
            {
              label: 'Pemanfaatan Dikonfirmasi',
              value: s?.pemanfaatanDikonfirmasi ?? 0,
              sub: 'terverifikasi penerima',
              tone: 'bg-[#D1FAE5]/60 border-[#047857]/18 dark:bg-[#123128] dark:border-[#6EE7B7]/20',
              valColor: 'text-[#022C22] dark:text-[#A7F3D0]',
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className={`rounded-2xl border p-3.5 ${stat.tone}`}
            >
              <p className="text-[11px] font-semibold leading-snug text-[#3F5951] dark:text-[#A7D3C5]">
                {stat.label}
              </p>
              <p className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${stat.valColor}`}>
                {statsLoading ? '–' : stat.value.toLocaleString('id-ID')}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                {stat.sub}
              </p>
            </div>
          ))}
        </div>

        {/* Pemisahan Tegas Status Siklus Hidup (Tidak Pernah Menyamakan Pengiriman = Pemanfaatan!) */}
        <div className="space-y-2 rounded-2xl border border-[#064E3B]/10 bg-[#F8FAF8] p-4 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
          <p className="text-xs font-bold text-[#064E3B] dark:text-[#6EE7B7]">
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
                className="rounded-xl border border-[#064E3B]/10 bg-white px-3 py-2 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0E2720]"
              >
                <p className="text-[11px] font-semibold text-[#3F5951] dark:text-[#A7D3C5]">{step.label}</p>
                <p className="mt-0.5 font-mono text-lg font-bold text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">
                  {statsLoading ? '–' : step.val}
                </p>
              </div>
            ))}
          </div>
          <p className="text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
            Pengiriman yang sedang berjalan atau selesai diantar tidak otomatis dihitung sebagai pemanfaatan kembali sebelum penerima mengonfirmasi penggunaannya.
          </p>
        </div>
      </section>

      {/* G. Direktori Mitra Jasa Pendukung (Bagian Terpisah dari Material) */}
      {activeTab !== 'services' && (
        <section className="sl-bento-card space-y-4 rounded-3xl bg-white p-5 sm:p-6 dark:bg-[#0E2720]">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Wrench className="h-5 w-5 text-[#047857] dark:text-[#6EE7B7]" />
                <h2 className="sl-h2 text-[#064E3B] dark:text-[#ECFDF5]">
                  Direktori Mitra Jasa Pendukung
                </h2>
              </div>
              <p className="mt-0.5 text-xs font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
                Penjahit, pengrajin pengolah kain, jasa perbaikan, dan jasa pengangkutan — terpisah dari kategori material.
              </p>
            </div>
            <button
              type="button"
              onClick={openPartnerModal}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#064E3B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
            >
              <PlusCircle className="h-3.5 w-3.5 text-[#A7F3D0]" />
              Usulkan Mitra
            </button>
          </div>

          {partnersList.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-dashed border-[#064E3B]/18 bg-[#F8FAF8] px-5 py-7 text-center dark:border-[#A7F3D0]/18 dark:bg-[#092019]">
              <Layers className="h-7 w-7 text-[#047857] dark:text-[#6EE7B7]" />
              <p className="text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                Belum ada mitra jasa terverifikasi di wilayah ini.
              </p>
              <p className="max-w-lg text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                Kami menunggu persetujuan dan peninjauan tim pengelola SECOND LIFE sebelum menampilkan mitra layanan. Ajukan mitra penjahit, pengolah kain, atau pengangkutan yang kamu kenal.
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedNeed(null)}
        >
          <div
            className="sl-modal-surface sl-drawer-in max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:rounded-3xl sm:p-6 dark:bg-[#0E2720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#064E3B]/10 pb-3 dark:border-[#A7F3D0]/12">
              <div>
                <p className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">{selectedNeed.seekerLabel}</p>
                <h3 className="text-xl font-bold text-[#172B25] dark:text-[#ECFDF5]">
                  {selectedNeed.requiredMaterial}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNeed(null)}
                aria-label="Tutup detail"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#064E3B]/14 bg-[#F8FAF8] text-[#172B25] hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-xl border border-[#064E3B]/12 bg-[#F8FAF8] p-2.5 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                  <span className="font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Jumlah dibutuhkan</span>
                  <p className="font-mono text-base font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
                    {selectedNeed.requiredQuantity} {selectedNeed.unit}
                  </p>
                </div>
                <div className="rounded-xl border border-[#064E3B]/12 bg-[#F8FAF8] p-2.5 dark:border-[#A7F3D0]/14 dark:bg-[#092019]">
                  <span className="font-semibold text-[#3F5951] dark:text-[#A7D3C5]">Jenis &amp; Warna</span>
                  <p className="font-bold text-[#172B25] dark:text-[#ECFDF5]">
                    {selectedNeed.materialType} · {selectedNeed.preferredColor || 'Bebas'}
                  </p>
                </div>
              </div>
              <p className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                Kondisi minimum: {selectedNeed.requiredCondition} (Grade {selectedNeed.minimumQuality})
              </p>
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                {selectedNeed.publicAreaLabel}
              </p>
              {selectedNeed.deadline && (
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
                  <CalendarClock className="h-3.5 w-3.5 text-[#064E3B] dark:text-[#6EE7B7]" />
                  Target waktu: {selectedNeed.deadline}
                </p>
              )}
              {selectedNeed.additionalRequirements && (
                <div className="rounded-xl border border-[#064E3B]/12 bg-[#FAF8F2] p-3 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#122921] dark:text-[#ECFDF5]">
                  {selectedNeed.additionalRequirements}
                </div>
              )}
              <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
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
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-4 text-sm font-bold text-white transition-colors hover:bg-[#047857]"
              >
                <Bot className="h-4 w-4 text-[#A7F3D0]" />
                Cocokkan via AI Agent
              </button>
              <button
                type="button"
                onClick={() => setSelectedNeed(null)}
                className="min-h-[42px] rounded-xl border border-[#064E3B]/15 bg-white px-4 text-sm font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#022C22]/55 p-0 backdrop-blur-[6px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedPartner(null)}
        >
          <div
            className="sl-modal-surface sl-drawer-in max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:rounded-3xl sm:p-6 dark:bg-[#0E2720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#064E3B]/10 pb-3 dark:border-[#A7F3D0]/12">
              <div>
                <p className="text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
                  {getServiceTypeLabel(selectedPartner.serviceType)}
                </p>
                <h3 className="mt-1 text-xl font-bold text-[#172B25] dark:text-[#ECFDF5]">
                  {selectedPartner.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                aria-label="Tutup detail mitra"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#064E3B]/14 bg-[#F8FAF8] text-[#172B25] hover:bg-[#D1FAE5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <p className="font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                Status:{' '}
                <strong className="text-[#064E3B] dark:text-[#6EE7B7]">
                  {selectedPartner.verificationStatus === 'verified'
                    ? 'Terverifikasi'
                    : selectedPartner.verificationStatus === 'pending_verification'
                      ? 'Menunggu Verifikasi Admin'
                      : 'Ditolak'}
                </strong>
              </p>
              <p className="inline-flex items-start gap-1.5 font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                <span>
                  {selectedPartner.publicAddress} — {selectedPartner.regencyName}, {selectedPartner.provinceName}
                </span>
              </p>
              {selectedPartner.description && (
                <p className="leading-relaxed font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                  {selectedPartner.description}
                </p>
              )}
              {selectedPartner.acceptedMaterials.length > 0 && (
                <div className="space-y-1">
                  <p className="font-bold text-[#172B25] dark:text-[#ECFDF5]">Material yang ditangani:</p>
                  <p className="font-medium text-[#064E3B] dark:text-[#A7F3D0]">
                    {selectedPartner.acceptedMaterials.join(' · ')}
                  </p>
                </div>
              )}
              {selectedPartner.operatingHours && (
                <p className="font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                  Jam operasional: {selectedPartner.operatingHours}
                </p>
              )}
              {selectedPartner.contactInfo && (
                <p className="font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                  Kontak publik: {selectedPartner.contactInfo}
                </p>
              )}
              {selectedPartner.sourceNote && (
                <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#A7D3C5]">
                  Catatan sumber: {selectedPartner.sourceNote}
                </p>
              )}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                className="min-h-[40px] rounded-xl border border-[#064E3B]/15 bg-white px-4 text-sm font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#ECFDF5]"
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
