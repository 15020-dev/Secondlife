import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Filter,
  Globe,
  Image as ImageIcon,
  Layers,
  List,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { apiRequest, resolveApiUrl, type ApiUser, type SessionConfig } from '../../lib/api.ts';
import {
  cleanRegionName,
  formatDistanceKm,
  getProvinceById,
  getServiceTypeLabel,
  INDONESIA_CENTER,
  INDONESIA_PROVINCES,
  SERVICE_DIRECTORY_TYPES,
  type AdminRegionOption,
  type LocationHierarchyValue,
  type ProvinceSummary,
} from '../../shared/locationUtils.ts';
import { LocationPicker } from '../LocationPicker.tsx';
import {
  CategoryPlaceholderArt,
  StarDoodle,
} from '../SketchDoodles.tsx';

const MAX_DISTRICT_ZOOM = 13;

class MapRenderErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

interface MapClusterMarker {
  id: string;
  kind: 'area_cluster';
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  latitude: number;
  longitude: number;
  materialCount: number;
  needCount: number;
  sampleMaterials: Array<{
    id: number;
    name: string;
    listingGroup: string;
    category: string;
    quantity: number;
    unit: string;
    isFree: boolean;
  }>;
  sampleNeeds: Array<{
    id: number;
    requiredMaterial: string;
    requiredQuantity: number;
    unit: string;
  }>;
  distanceKm: number | null;
  privacyNote: string;
}

interface ServiceMarker {
  id: string;
  serviceId: number;
  kind: 'service';
  name: string;
  serviceType: string;
  publicAddress: string;
  operatingHours: string;
  photoUrl?: string;
  contactInfo?: string;
  sourceNote?: string;
  acceptedMaterials: string[];
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  latitude: number;
  longitude: number;
  distanceKm: number | null;
}

interface DirectoryEntry {
  id: number;
  name: string;
  serviceType: string;
  description: string;
  acceptedMaterials: string[];
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtId?: string | null;
  districtName?: string;
  villageId?: string | null;
  villageName?: string;
  publicAddress: string;
  contactInfo: string;
  operatingHours: string;
  photoUrl?: string;
  verificationStatus: string;
  sourceNote: string;
  submittedByUserId?: number | null;
}

interface ProvinceStat {
  id: string;
  name: string;
  capital: string | null;
  latitude: number | null;
  longitude: number | null;
  regencyCount: number;
  districtCount: number;
  villageCount: number;
  availableMaterialCount: number;
  openNeedCount: number;
  verifiedServiceCount: number;
  activeRegionCount: number;
  successfulMatchesCount: number;
  confirmedReuseCount: number;
  activityStatus: string;
}

interface DistributionSummary {
  availableMaterials: number;
  openMaterialRequests: number;
  verifiedFacilities: number;
  activeRegions: number;
  successfulMatches: number;
  confirmedReuse: number;
}

interface AutocompleteSuggestion {
  kind: 'facility' | 'region' | 'material';
  id: string;
  label: string;
  subtitle: string;
  provinceId?: string;
  regencyId?: string;
  districtId?: string;
}

interface KalimantanMapDirectoryViewProps {
  session: SessionConfig;
  user: ApiUser;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'favorite') => void;
  onFilterCatalogByRegion?: (region: { provinceId?: string; regencyId?: string }) => void;
}

const MATERIAL_TYPE_FILTER_OPTIONS = [
  { value: 'all', label: 'Semua Jenis Material' },
  { value: 'plastik', label: 'Plastik' },
  { value: 'kertas', label: 'Kertas & Kardus' },
  { value: 'logam', label: 'Logam & Kaleng' },
  { value: 'kaca', label: 'Kaca & Botol' },
  { value: 'tekstil', label: 'Tekstil & Pakaian' },
  { value: 'kayu', label: 'Kayu & Palet' },
  { value: 'elektronik', label: 'Elektronik' },
  { value: 'organik', label: 'Organik & Kompos' },
];

const ISLAND_FILTER_GROUPS: Array<'Semua' | ProvinceSummary['islandGroup']> = [
  'Semua',
  'Sumatera',
  'Jawa',
  'Bali & Nusa Tenggara',
  'Kalimantan',
  'Sulawesi',
  'Maluku & Papua',
];

const PROVINCE_HIGHLIGHT_RADIUS_METERS: Record<string, number> = {
  '61': 240_000,
  '62': 250_000,
  '63': 170_000,
  '64': 230_000,
  '65': 165_000,
};

const EMPTY_SUMMARY: DistributionSummary = {
  availableMaterials: 0,
  openMaterialRequests: 0,
  verifiedFacilities: 0,
  activeRegions: 0,
  successfulMatches: 0,
  confirmedReuse: 0,
};

function useCountUp(target: number, enabled: boolean): number {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!enabled || target <= 0) {
      setDisplay(target > 0 ? target : 0);
      return;
    }
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setDisplay(target);
      return;
    }

    let frame = 0;
    const duration = 520;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, enabled]);

  return display;
}

function useScrollReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return { ref, visible };
}

function StatCard({
  label,
  value,
  ready,
  accentClass,
  helper,
}: {
  label: string;
  value: number;
  ready: boolean;
  accentClass: string;
  helper: string;
}) {
  const animated = useCountUp(value, ready);
  return (
    <div className="sl-bento-card sl-card-interactive flex flex-col justify-between rounded-2xl bg-white p-3.5 dark:bg-[#0E2720]">
      <p className="text-[11px] font-semibold leading-tight text-[#3F5951] dark:text-[#B4CDC6]">{label}</p>
      <p className={`mt-1.5 text-2xl font-bold leading-none tabular-nums ${accentClass}`}>
        {ready ? animated.toLocaleString('id-ID') : '—'}
      </p>
      <p className="mt-1.5 text-[11px] font-medium text-[#3F5951]/80 dark:text-[#B4CDC6]/80">{helper}</p>
    </div>
  );
}

/**
 * Controls smooth pan/zoom transitions and renders an honest focus halo
 * around the selected Kalimantan province or regency without distorting borders.
 */
function MapViewportController({
  center,
  zoom,
  highlight,
}: {
  center: { lat: number; lng: number };
  zoom: number;
  highlight: { lat: number; lng: number; radiusMeters: number; color: string } | null;
}) {
  const map = useMap();
  const circleRef = useRef<{ setMap: (m: unknown) => void } | null>(null);

  useEffect(() => {
    if (!map) return;
    map.panTo(center);
    map.setZoom(Math.min(zoom, MAX_DISTRICT_ZOOM));
  }, [map, center.lat, center.lng, zoom]);

  useEffect(() => {
    const g = (
      window as unknown as {
        google?: {
          maps?: {
            Circle?: new (opts: Record<string, unknown>) => { setMap: (m: unknown) => void };
          };
        };
      }
    ).google;

    if (!map || !g?.maps?.Circle) return;
    if (circleRef.current) {
      circleRef.current.setMap(null);
      circleRef.current = null;
    }
    if (!highlight) return;

    const circle = new g.maps.Circle({
      map,
      center: { lat: highlight.lat, lng: highlight.lng },
      radius: highlight.radiusMeters,
      fillColor: highlight.color,
      fillOpacity: 0.16,
      strokeColor: '#064E3B',
      strokeOpacity: 0.65,
      strokeWeight: 2,
      clickable: false,
    });
    circleRef.current = circle;
    return () => {
      circle.setMap(null);
      circleRef.current = null;
    };
  }, [map, highlight]);

  return null;
}

function VerificationBadge({ status }: { status: string }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#064E3B]/15 bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-bold text-[#064E3B] dark:border-[#6EE7B7]/25 dark:bg-[#123128] dark:text-[#6EE7B7]">
        <CheckCircle2 className="h-3 w-3 text-[#047857] dark:text-[#6EE7B7]" /> Terverifikasi
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#D12C4A]/20 bg-[#FDE8EC] px-2 py-0.5 text-[11px] font-bold text-[#A11D38] dark:border-[#FDA4AF]/25 dark:bg-[#3A1620] dark:text-[#FDA4AF]">
        <XCircle className="h-3 w-3" /> Ditolak
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#92400E]/20 bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E] dark:border-[#FCD34D]/25 dark:bg-[#2F210B] dark:text-[#FCD34D]">
      <Clock className="h-3 w-3" /> Menunggu Review
    </span>
  );
}

export function KalimantanMapDirectoryView({
  session,
  user,
  onNotify,
  onFilterCatalogByRegion,
}: KalimantanMapDirectoryViewProps) {
  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [mapFailed, setMapFailed] = useState<boolean>(() =>
    Boolean((window as unknown as { __gmpMapFailed?: boolean }).__gmpMapFailed),
  );

  useEffect(() => {
    const onFailed = () => setMapFailed(true);
    window.addEventListener('gmp-map-failed', onFailed);
    window.addEventListener('gmp-quota-exceeded', onFailed);
    return () => {
      window.removeEventListener('gmp-map-failed', onFailed);
      window.removeEventListener('gmp-quota-exceeded', onFailed);
    };
  }, []);

  const canShowInteractiveMap = Boolean(mapsApiKey) && !mapFailed;

  const statsReveal = useScrollReveal();
  const mapReveal = useScrollReveal();
  const directoryReveal = useScrollReveal();

  const [provinceStats, setProvinceStats] = useState<ProvinceStat[]>([]);
  const [summary, setSummary] = useState<DistributionSummary>(EMPTY_SUMMARY);
  const [statsReady, setStatsReady] = useState(false);

  // Filters
  const [selectedProvinceId, setSelectedProvinceId] = useState<string>('');
  const [selectedRegencyId, setSelectedRegencyId] = useState<string>('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>('');
  const [listingGroupFilter, setListingGroupFilter] = useState<'ALL' | 'ITEMS' | 'FOOD' | 'SERVICE'>('ALL');
  const [materialTypeFilter, setMaterialTypeFilter] = useState<string>('all');
  const [serviceTypeFilter, setServiceTypeFilter] = useState<string>('all');
  const [verificationFilter, setVerificationFilter] = useState<string>('verified');
  const [directorySearch, setDirectorySearch] = useState('');
  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false);

  // Cascading dropdown options for filter bar
  const [regencyOptions, setRegencyOptions] = useState<AdminRegionOption[]>([]);
  const [districtOptions, setDistrictOptions] = useState<AdminRegionOption[]>([]);

  // Autocomplete search state
  const [autoSuggestions, setAutoSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [autoOpen, setAutoOpen] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  // Map UI controls
  const [mapType, setMapType] = useState<'roadmap' | 'satellite'>('roadmap');
  const [mapResetTick, setMapResetTick] = useState(0);
  const [detailProvinceId, setDetailProvinceId] = useState<string | null>(null);

  // Data
  const [clusters, setClusters] = useState<MapClusterMarker[]>([]);
  const [serviceMarkers, setServiceMarkers] = useState<ServiceMarker[]>([]);
  const [directoryItems, setDirectoryItems] = useState<DirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedMarker, setSelectedMarker] = useState<MapClusterMarker | ServiceMarker | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<DirectoryEntry | null>(null);
  const loadAbortRef = useRef<AbortController | null>(null);

  // Private device location
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pendingGeoCoords, setPendingGeoCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const autoLocationAllowed = Boolean(user.appPrefs?.autoLocationEnabled);

  // Proposal modal state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [islandFilter, setIslandFilter] = useState<'Semua' | ProvinceSummary['islandGroup']>('Semua');
  const [formLoc, setFormLoc] = useState<Partial<LocationHierarchyValue>>({
    provinceId: user.provinceId || '',
    regencyId: user.regencyId || '',
    districtId: user.districtId || '',
    villageId: user.villageId || '',
  });
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState('bank_sampah');
  const [formDescription, setFormDescription] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formContact, setFormContact] = useState('');
  const [formHours, setFormHours] = useState('');
  const [formMaterials, setFormMaterials] = useState('');
  const [formSource, setFormSource] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');

  // Load cascading regencies when province filter changes
  useEffect(() => {
    if (!selectedProvinceId) {
      setRegencyOptions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    fetch(resolveApiUrl(`/api/locations/regencies?provinceId=${encodeURIComponent(selectedProvinceId)}`), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { regencies: [] }))
      .then((data) => {
        if (!controller.signal.aborted) {
          setRegencyOptions(Array.isArray(data?.regencies) ? data.regencies : []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegencyOptions([]);
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [selectedProvinceId]);

  // Load cascading districts when regency filter changes
  useEffect(() => {
    if (!selectedRegencyId) {
      setDistrictOptions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    fetch(resolveApiUrl(`/api/locations/districts?regencyId=${encodeURIComponent(selectedRegencyId)}`), {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : { districts: [] }))
      .then((data) => {
        if (!controller.signal.aborted) {
          setDistrictOptions(Array.isArray(data?.districts) ? data.districts : []);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDistrictOptions([]);
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [selectedRegencyId]);

  // Debounced autocomplete for directory search
  useEffect(() => {
    const q = directorySearch.trim();
    if (q.length < 2) {
      setAutoSuggestions([]);
      setAutoBusy(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setAutoBusy(true);
      fetch(resolveApiUrl(`/api/services/autocomplete?q=${encodeURIComponent(q)}`), {
        signal: controller.signal,
      })
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((data) => {
          if (!controller.signal.aborted) {
            setAutoSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
            setAutoOpen(true);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setAutoSuggestions([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setAutoBusy(false);
        });
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [directorySearch]);

  // Close autocomplete on outside pointerdown or Escape
  useEffect(() => {
    const onDocPointer = (e: PointerEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setAutoOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAutoOpen(false);
        if (selectedFacility) setSelectedFacility(null);
        else if (showSubmitModal && !submitting) setShowSubmitModal(false);
      }
    };
    document.addEventListener('pointerdown', onDocPointer);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onDocPointer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [selectedFacility, showSubmitModal, submitting]);

  const loadData = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const qsMap = new URLSearchParams();
      if (selectedProvinceId) qsMap.set('provinceId', selectedProvinceId);
      if (selectedRegencyId) qsMap.set('regencyId', selectedRegencyId);
      if (selectedDistrictId) qsMap.set('districtId', selectedDistrictId);
      if (listingGroupFilter !== 'ALL') qsMap.set('listingGroup', listingGroupFilter);
      if (materialTypeFilter !== 'all') qsMap.set('materialType', materialTypeFilter);
      if (userCoords) {
        qsMap.set('lat', String(userCoords.lat));
        qsMap.set('lng', String(userCoords.lng));
      }

      const qsDir = new URLSearchParams();
      if (selectedProvinceId) qsDir.set('provinceId', selectedProvinceId);
      if (selectedRegencyId) qsDir.set('regencyId', selectedRegencyId);
      if (selectedDistrictId) qsDir.set('districtId', selectedDistrictId);
      if (serviceTypeFilter !== 'all') qsDir.set('serviceType', serviceTypeFilter);
      if (materialTypeFilter !== 'all') qsDir.set('materialType', materialTypeFilter);
      if (verificationFilter) qsDir.set('verificationStatus', verificationFilter);
      if (directorySearch.trim()) qsDir.set('q', directorySearch.trim());

      const dirPromise =
        verificationFilter === 'verified'
          ? fetch(resolveApiUrl(`/api/services/directory?${qsDir.toString()}`), {
              signal: controller.signal,
            }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP_DIR'))))
          : apiRequest<{ services?: DirectoryEntry[] }>(
              session,
              `/api/services/directory?${qsDir.toString()}`,
              { signal: controller.signal },
            );

      const [provRes, mapRes, dirRes] = await Promise.all([
        fetch(resolveApiUrl('/api/locations/provinces'), { signal: controller.signal }).then((r) =>
          r.ok ? r.json() : Promise.reject(new Error('HTTP_PROV')),
        ),
        fetch(resolveApiUrl(`/api/locations/map-markers?${qsMap.toString()}`), {
          signal: controller.signal,
        }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP_MAP')))),
        dirPromise,
      ]);

      if (controller.signal.aborted) return;
      setProvinceStats(Array.isArray(provRes?.provinces) ? provRes.provinces : []);
      if (provRes?.summary) {
        setSummary(provRes.summary);
      }
      setStatsReady(true);
      setClusters(Array.isArray(mapRes?.clusters) ? mapRes.clusters : []);
      setServiceMarkers(Array.isArray(mapRes?.services) ? mapRes.services : []);
      setDirectoryItems(Array.isArray(dirRes?.services) ? dirRes.services : []);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const msg = 'Belum bisa memuat data peta Indonesia. Periksa koneksi lalu coba lagi.';
      setLoadError(msg);
      onNotify(msg, 'error');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [
    selectedProvinceId,
    selectedRegencyId,
    selectedDistrictId,
    listingGroupFilter,
    materialTypeFilter,
    serviceTypeFilter,
    verificationFilter,
    directorySearch,
    userCoords,
    session,
    onNotify,
  ]);

  useEffect(() => {
    loadData();
    return () => {
      loadAbortRef.current?.abort();
    };
  }, [loadData]);

  // Check private device location consent
  useEffect(() => {
    apiRequest<{ hasCoordinates: boolean; coordinates: { latitude: number; longitude: number } | null }>(
      session,
      '/api/locations/my-coordinates',
    )
      .then((res) => {
        if (res.hasCoordinates && res.coordinates) {
          setUserCoords({ lat: res.coordinates.latitude, lng: res.coordinates.longitude });
        }
      })
      .catch(() => undefined);
  }, [session]);

  const activeProvinceStat = useMemo(
    () => provinceStats.find((p) => p.id === (detailProvinceId || selectedProvinceId)) || null,
    [provinceStats, detailProvinceId, selectedProvinceId],
  );

  const selectedRegencyObj = useMemo(
    () => regencyOptions.find((r) => r.id === selectedRegencyId) || null,
    [regencyOptions, selectedRegencyId],
  );

  const mapViewport = useMemo(() => {
    void mapResetTick;
    if (selectedRegencyId) {
      const clusterHit = clusters.find((c) => c.regencyId === selectedRegencyId);
      const regHit = selectedRegencyObj;
      const lat = clusterHit?.latitude ?? regHit?.latitude;
      const lng = clusterHit?.longitude ?? regHit?.longitude;
      if (typeof lat === 'number' && typeof lng === 'number') {
        const hasDistrictFocus = Boolean(selectedDistrictId);
        return {
          center: { lat, lng },
          zoom: hasDistrictFocus ? 12 : 10,
          highlight: {
            lat,
            lng,
            radiusMeters: hasDistrictFocus ? 9_000 : 28_000,
            color: '#047857',
          },
        };
      }
    }
    if (selectedProvinceId) {
      const prov = getProvinceById(selectedProvinceId);
      if (prov) {
        return {
          center: { lat: prov.latitude, lng: prov.longitude },
          zoom: 7,
          highlight: {
            lat: prov.latitude,
            lng: prov.longitude,
            radiusMeters: PROVINCE_HIGHLIGHT_RADIUS_METERS[prov.id] || 160_000,
            color: '#047857',
          },
        };
      }
    }
    return {
      center: INDONESIA_CENTER,
      zoom: 5,
      highlight: null,
    };
  }, [selectedProvinceId, selectedRegencyId, selectedDistrictId, selectedRegencyObj, clusters, mapResetTick]);

  const totals = useMemo(() => {
    const regencies = provinceStats.reduce((s, p) => s + p.regencyCount, 0) || 514;
    const districts = provinceStats.reduce((s, p) => s + p.districtCount, 0) || 7285;
    const villages = provinceStats.reduce((s, p) => s + p.villageCount, 0) || 83762;
    return { regencies, districts, villages };
  }, [provinceStats]);

  const visibleProvinces = useMemo(
    () =>
      islandFilter === 'Semua'
        ? INDONESIA_PROVINCES
        : INDONESIA_PROVINCES.filter((p) => p.islandGroup === islandFilter),
    [islandFilter],
  );

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (selectedProvinceId) n++;
    if (selectedRegencyId) n++;
    if (selectedDistrictId) n++;
    if (listingGroupFilter !== 'ALL') n++;
    if (materialTypeFilter !== 'all') n++;
    if (serviceTypeFilter !== 'all') n++;
    if (verificationFilter !== 'verified') n++;
    if (directorySearch.trim()) n++;
    return n;
  }, [
    selectedProvinceId,
    selectedRegencyId,
    selectedDistrictId,
    listingGroupFilter,
    materialTypeFilter,
    serviceTypeFilter,
    verificationFilter,
    directorySearch,
  ]);

  const resetAllFilters = () => {
    setSelectedProvinceId('');
    setSelectedRegencyId('');
    setSelectedDistrictId('');
    setDetailProvinceId(null);
    setListingGroupFilter('ALL');
    setMaterialTypeFilter('all');
    setServiceTypeFilter('all');
    setVerificationFilter('verified');
    setDirectorySearch('');
    setSelectedMarker(null);
    setMapResetTick((t) => t + 1);
  };

  const handleSelectProvince = (provId: string) => {
    if (!provId) {
      setSelectedProvinceId('');
      setSelectedRegencyId('');
      setSelectedDistrictId('');
      setDetailProvinceId(null);
      setSelectedMarker(null);
      return;
    }
    setSelectedProvinceId(provId);
    setSelectedRegencyId('');
    setSelectedDistrictId('');
    setDetailProvinceId(provId);
    setSelectedMarker(null);
  };

  const handleEnableGeolocation = () => {
    if (!autoLocationAllowed) {
      onNotify('Fitur lokasi otomatis sedang dimatikan. Aktifkan dulu di Pengaturan -> Lokasi jika ingin mendeteksi GPS.', 'error');
      return;
    }
    if (!navigator.geolocation) {
      onNotify('Browser ini belum mendukung geolokasi.', 'error');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false);
        setPendingGeoCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
      },
      (err) => {
        setGeoBusy(false);
        if (err.code === 1) {
          onNotify('Izin lokasi tidak diberikan. Kamu tetap bisa menjelajah peta secara manual.', 'error');
        } else {
          onNotify('Lokasi tidak dapat dideteksi saat ini. Kamu tetap bisa menjelajah peta secara manual.', 'error');
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const handleConfirmGeolocationSave = async () => {
    if (!pendingGeoCoords) return;
    setGeoBusy(true);
    const coords = { lat: pendingGeoCoords.lat, lng: pendingGeoCoords.lng };
    setUserCoords(coords);
    try {
      await apiRequest(session, '/api/locations/my-coordinates', {
        method: 'POST',
        body: {
          latitude: coords.lat,
          longitude: coords.lng,
          accuracyMeters: pendingGeoCoords.accuracy,
          consentGranted: true,
        },
      });
      onNotify('Lokasi perangkat disimpan privat hanya untuk menghitung jarak terdekat.', 'success');
    } catch {
      onNotify('Jarak dihitung sementara di perangkatmu.', 'success');
    } finally {
      setPendingGeoCoords(null);
      setGeoBusy(false);
    }
  };

  const handleRevokeGeolocation = async () => {
    setUserCoords(null);
    await apiRequest(session, '/api/locations/my-coordinates', { method: 'DELETE' }).catch(() => undefined);
    onNotify('Izin lokasi perangkat telah dicabut dan dihapus.', 'success');
  };

  const handleFacilityPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      onNotify('Gunakan foto berformat JPG, PNG, atau WebP ya.', 'error');
      return;
    }
    if (file.size > 2_000_000) {
      onNotify('Ukuran foto maksimal 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setFormPhotoUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const openProposalModal = () => {
    if (selectedProvinceId) {
      setFormLoc({
        provinceId: selectedProvinceId,
        regencyId: selectedRegencyId || '',
        districtId: selectedDistrictId || '',
        villageId: '',
      });
    }
    setShowSubmitModal(true);
  };

  const handleSubmitFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formLoc.provinceId || !formLoc.regencyId) {
      onNotify('Pilih provinsi dan kabupaten/kota resmi terlebih dahulu.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ message?: string }>(session, '/api/services/directory', {
        method: 'POST',
        body: {
          name: formName.trim(),
          serviceType: formType,
          description: formDescription.trim(),
          provinceId: formLoc.provinceId,
          regencyId: formLoc.regencyId,
          districtId: formLoc.districtId || undefined,
          villageId: formLoc.villageId || undefined,
          publicAddress: formAddress.trim(),
          contactInfo: formContact.trim(),
          operatingHours: formHours.trim(),
          photoUrl: formPhotoUrl.trim(),
          acceptedMaterials: formMaterials
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          sourceNote: formSource.trim(),
        },
      });
      onNotify(res.message || 'Usulan fasilitas dikirim untuk peninjauan tim pengelola.', 'success');
      setShowSubmitModal(false);
      setFormName('');
      setFormDescription('');
      setFormAddress('');
      setFormContact('');
      setFormHours('');
      setFormMaterials('');
      setFormSource('');
      setFormPhotoUrl('');
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengirim usulan fasilitas.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSuggestionPick = (s: AutocompleteSuggestion) => {
    setAutoOpen(false);
    if (s.kind === 'region') {
      if (s.provinceId) setSelectedProvinceId(s.provinceId);
      setSelectedRegencyId(s.regencyId || '');
      setSelectedDistrictId(s.districtId || '');
      setDetailProvinceId(s.provinceId || null);
      setDirectorySearch('');
    } else if (s.kind === 'material') {
      setMaterialTypeFilter(s.label.toLowerCase());
      setDirectorySearch('');
    } else {
      setDirectorySearch(s.label);
      if (s.provinceId) setSelectedProvinceId(s.provinceId);
      if (s.regencyId) setSelectedRegencyId(s.regencyId);
    }
  };

  const displayStats: DistributionSummary = useMemo(() => {
    if (selectedProvinceId && activeProvinceStat) {
      return {
        availableMaterials: activeProvinceStat.availableMaterialCount,
        openMaterialRequests: activeProvinceStat.openNeedCount,
        verifiedFacilities: activeProvinceStat.verifiedServiceCount,
        activeRegions: activeProvinceStat.activeRegionCount,
        successfulMatches: activeProvinceStat.successfulMatchesCount,
        confirmedReuse: activeProvinceStat.confirmedReuseCount,
      };
    }
    return summary;
  }, [selectedProvinceId, activeProvinceStat, summary]);

  const selectedDistrictObj = useMemo(
    () => districtOptions.find((d) => d.id === selectedDistrictId) || null,
    [districtOptions, selectedDistrictId],
  );

  const activeRegionLabel = useMemo(() => {
    if (selectedDistrictObj && selectedRegencyObj) {
      return `Kec. ${cleanRegionName(selectedDistrictObj.name)}, ${cleanRegionName(selectedRegencyObj.name)}`;
    }
    if (selectedRegencyObj) return cleanRegionName(selectedRegencyObj.name);
    if (activeProvinceStat) return activeProvinceStat.name;
    return 'Seluruh Indonesia (38 Provinsi)';
  }, [selectedDistrictObj, selectedRegencyObj, activeProvinceStat]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-10 sl-page-enter overflow-x-clip">
      {/* 1. HERO HEADER */}
      <section className="sl-bento-card relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#FAF8F2] via-white to-[#ECFDF5]/85 p-5 sm:p-7 dark:from-[#0E2720] dark:via-[#0B221B] dark:to-[#123128]">
        <StarDoodle className="pointer-events-none absolute top-4 right-5 hidden h-5 w-5 opacity-15 sm:block sl-float" />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#064E3B] dark:text-[#A7F3D0]">
                <MapPin className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                Explore · Seluruh Indonesia
              </span>
              <span aria-hidden="true" className="text-[#064E3B]/30 dark:text-[#A7F3D0]/30">·</span>
              <span className="inline-flex items-center gap-1 text-[#3F5951] dark:text-[#B4CDC6]">
                <Globe className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                38 Provinsi · {totals.regencies.toLocaleString('id-ID')} Kab/Kota · {totals.districts.toLocaleString('id-ID')} Kec
              </span>
            </div>

            <h1 className="font-heading text-2xl font-bold leading-tight text-[#064E3B] sm:text-3xl dark:text-[#ECFDF5]">
              Peta Sebaran &amp; Direktori Pengolahan Indonesia
            </h1>
            <p className="max-w-2xl text-sm font-medium leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
              Pantau sebaran nyata material, kebutuhan komunitas, dan fasilitas pengolahan terverifikasi di seluruh{' '}
              <strong className="text-[#172B25] dark:text-[#EAF4F1]">{totals.villages.toLocaleString('id-ID')} desa/kelurahan</strong> di 38 provinsi Indonesia.
              Alamat rumah pribadi tidak pernah ditampilkan ke publik.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
            {userCoords ? (
              <button
                type="button"
                onClick={handleRevokeGeolocation}
                className="sl-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <Trash2 className="h-3.5 w-3.5 text-[#D12C4A] dark:text-[#FDA4AF]" />
                Hapus Lokasi Saya
              </button>
            ) : (
              <button
                type="button"
                disabled={geoBusy || !autoLocationAllowed}
                onClick={handleEnableGeolocation}
                title={autoLocationAllowed ? 'Deteksi lokasi perangkat sesaat' : 'Aktifkan Lokasi otomatis di Pengaturan terlebih dahulu'}
                className="sl-btn-secondary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#ECFDF5] px-4 py-2 text-xs font-bold text-[#064E3B] disabled:opacity-60 dark:bg-[#123128] dark:text-[#A7F3D0]"
              >
                {geoBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Navigation className="h-3.5 w-3.5" />
                )}
                {autoLocationAllowed ? 'Gunakan Lokasi Saya' : 'Lokasi Otomatis Nonaktif'}
              </button>
            )}
            <button
              type="button"
              onClick={openProposalModal}
              className="sl-btn-primary inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
            >
              <Plus className="h-4 w-4" />
              Usulkan Fasilitas
            </button>
          </div>
        </div>
        {pendingGeoCoords && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#047857]/30 bg-[#ECFDF5] px-4 py-3 text-xs dark:border-[#6EE7B7]/30 dark:bg-[#123128]">
            <p className="font-semibold text-[#064E3B] dark:text-[#A7F3D0]">
              Lokasi perangkat terdeteksi (akurasi ±{pendingGeoCoords.accuracy}m). Konfirmasi simpan privat untuk menghitung jarak di peta?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={geoBusy}
                onClick={() => void handleConfirmGeolocationSave()}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#064E3B] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#047857] disabled:opacity-60"
              >
                Ya, Simpan &amp; Gunakan
              </button>
              <button
                type="button"
                disabled={geoBusy}
                onClick={() => setPendingGeoCoords(null)}
                className="inline-flex min-h-[36px] items-center rounded-lg border border-[#064E3B]/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 2. MATERIAL DISTRIBUTION STATISTICS (6 LIVE DB METRICS) */}
      <section
        ref={statsReveal.ref}
        className={`space-y-3 sl-reveal ${statsReveal.visible ? 'sl-reveal-visible' : ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-[#064E3B] sm:text-base dark:text-[#ECFDF5]">
              Statistik Distribusi Material
            </h2>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Data langsung dari database untuk wilayah: <strong className="text-[#172B25] dark:text-[#EAF4F1]">{activeRegionLabel}</strong>
            </p>
          </div>
          {selectedProvinceId && (
            <button
              type="button"
              onClick={() => handleSelectProvince('')}
              className="inline-flex items-center gap-1 rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1 text-[11px] font-bold text-[#064E3B] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
            >
              <RotateCcw className="h-3 w-3" /> Lihat Semua Provinsi
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard
            label="Available Materials"
            value={displayStats.availableMaterials}
            ready={statsReady}
            accentClass="text-[#064E3B] dark:text-[#6EE7B7]"
            helper="Material siap dimanfaatkan"
          />
          <StatCard
            label="Open Material Requests"
            value={displayStats.openMaterialRequests}
            ready={statsReady}
            accentClass="text-[#172B25] dark:text-[#ECFDF5]"
            helper="Kebutuhan terbuka"
          />
          <StatCard
            label="Verified Facilities"
            value={displayStats.verifiedFacilities}
            ready={statsReady}
            accentClass="text-[#D97706] dark:text-[#FBBF24]"
            helper="Fasilitas terverifikasi"
          />
          <StatCard
            label="Active Regions"
            value={displayStats.activeRegions}
            ready={statsReady}
            accentClass="text-[#047857] dark:text-[#34D399]"
            helper="Kab/Kota beraktivitas"
          />
          <StatCard
            label="Successful Matches"
            value={displayStats.successfulMatches}
            ready={statsReady}
            accentClass="text-[#064E3B] dark:text-[#6EE7B7]"
            helper="Pencocokan berhasil"
          />
          <StatCard
            label="Confirmed Reuse"
            value={displayStats.confirmedReuse}
            ready={statsReady}
            accentClass="text-[#047857] dark:text-[#34D399]"
            helper="Pemanfaatan terkonfirmasi"
          />
        </div>
      </section>

      {/* 3. PROVINCE INFORMATION CARDS (38 PROVINCES ACROSS INDONESIA) */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 px-0.5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-[#064E3B] sm:text-base dark:text-[#ECFDF5]">
              Cakupan 38 Provinsi Seluruh Indonesia
            </h2>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Pilih gugus kepulauan lalu ketuk provinsi untuk menyorot wilayah di peta dan melihat metrik database langsung.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ISLAND_FILTER_GROUPS.map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setIslandFilter(grp)}
                className={`min-h-[32px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                  islandFilter === grp
                    ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7]/35 dark:bg-[#047857]'
                    : 'border-[#064E3B]/14 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                }`}
              >
                {grp === 'Semua' ? 'Semua (38)' : grp}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {/* Card: Seluruh Indonesia */}
          <button
            type="button"
            onClick={() => handleSelectProvince('')}
            className={`sl-card-interactive flex flex-col justify-between rounded-2xl border border-[#064E3B]/15 p-4 text-left dark:border-[#A7F3D0]/14 ${
              !selectedProvinceId
                ? 'bg-[#064E3B] text-white shadow-[0_8px_20px_rgba(6,78,59,0.22)] dark:bg-[#047857]'
                : 'bg-white text-[#172B25] hover:bg-[#ECFDF5]/60 shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide opacity-80">
                  Semua Wilayah
                </span>
                <Globe className={`h-4 w-4 shrink-0 ${!selectedProvinceId ? 'text-[#A7F3D0]' : 'text-[#064E3B] dark:text-[#6EE7B7]'}`} />
              </div>
              <p className="mt-1 text-base font-bold leading-tight">Seluruh Indonesia</p>
            </div>
            <div className="mt-3 space-y-1 border-t border-current/15 pt-2.5 text-[11px] font-semibold">
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Material</span>
                <span className="tabular-nums">{summary.availableMaterials}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Kebutuhan</span>
                <span className="tabular-nums">{summary.openMaterialRequests}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="opacity-75">Fasilitas</span>
                <span className="tabular-nums">{summary.verifiedFacilities}</span>
              </div>
            </div>
          </button>

          {/* Province Cards */}
          {visibleProvinces.map((prov) => {
            const stat = provinceStats.find((s) => s.id === prov.id);
            const active = selectedProvinceId === prov.id;
            const isActiveRegion = stat?.activityStatus === 'Aktif';
            return (
              <button
                key={prov.id}
                type="button"
                onClick={() => handleSelectProvince(prov.id)}
                className={`sl-card-interactive flex flex-col justify-between rounded-2xl border border-[#064E3B]/15 p-4 text-left dark:border-[#A7F3D0]/14 ${
                  active
                    ? 'bg-[#D1FAE5] text-[#064E3B] shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:bg-[#123128] dark:text-[#A7F3D0]'
                    : 'bg-white text-[#172B25] hover:bg-[#FAF8F2]/80 shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wide opacity-75">
                      {prov.shortName} · {stat?.regencyCount ?? prov.regencyCount} Kab/Kota
                    </span>
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        isActiveRegion
                          ? 'text-[#047857] dark:text-[#6EE7B7]'
                          : 'text-[#3F5951]/75 dark:text-[#B4CDC6]/75'
                      }`}
                    >
                      {isActiveRegion ? 'Aktif' : 'Siap'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-bold leading-tight">{prov.name}</p>
                </div>

                <div className="mt-3 space-y-1 border-t border-[#064E3B]/12 pt-2.5 text-[11px] font-semibold dark:border-[#A7F3D0]/12">
                  <div className="flex justify-between gap-2">
                    <span className="opacity-75">Material</span>
                    <span className="tabular-nums">{stat?.availableMaterialCount ?? 0}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="opacity-75">Kebutuhan</span>
                    <span className="tabular-nums">{stat?.openNeedCount ?? 0}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="opacity-75">Fasilitas</span>
                    <span className="tabular-nums">{stat?.verifiedServiceCount ?? 0}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Province Detail Drawer / Panel */}
        {activeProvinceStat && (
          <div className="sl-bento-card sl-drawer-in rounded-3xl bg-[#ECFDF5]/80 p-4 sm:p-5 dark:bg-[#0E2720]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border border-[#064E3B]/15 bg-[#D1FAE5] px-2 py-0.5 text-[11px] font-semibold uppercase text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]">
                    Detail Provinsi
                  </span>
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      activeProvinceStat.activityStatus === 'Aktif'
                        ? 'border-[#064E3B]/15 bg-white text-[#047857] dark:bg-[#123128] dark:text-[#6EE7B7]'
                        : 'border-[#064E3B]/12 bg-[#FAF8F2] text-[#3F5951] dark:bg-[#123128] dark:text-[#B4CDC6]'
                    }`}
                  >
                    Status: {activeProvinceStat.activityStatus}
                  </span>
                </div>
                <h3 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
                  {activeProvinceStat.name}
                </h3>
                <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                  Ibu kota: <strong>{activeProvinceStat.capital || '—'}</strong> ·{' '}
                  {activeProvinceStat.regencyCount} kab/kota · {activeProvinceStat.districtCount} kecamatan ·{' '}
                  {activeProvinceStat.villageCount.toLocaleString('id-ID')} desa/kelurahan
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onFilterCatalogByRegion && (
                  <button
                    type="button"
                    onClick={() =>
                      onFilterCatalogByRegion({ provinceId: activeProvinceStat.id })
                    }
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#ECFDF5]"
                  >
                    <Compass className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" />
                    Buka di Katalog
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailProvinceId(null)}
                  aria-label="Tutup detail provinsi"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#064E3B]/15 bg-white text-[#172B25] hover:bg-[#F8FAF8] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {[
                { k: 'Material Tersedia', v: activeProvinceStat.availableMaterialCount },
                { k: 'Kebutuhan Terbuka', v: activeProvinceStat.openNeedCount },
                { k: 'Fasilitas Verifikasi', v: activeProvinceStat.verifiedServiceCount },
                { k: 'Match Berhasil', v: activeProvinceStat.successfulMatchesCount },
                { k: 'Confirmed Reuse', v: activeProvinceStat.confirmedReuseCount },
              ].map((m) => (
                <div
                  key={m.k}
                  className="rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 dark:border-[#A7F3D0]/14 dark:bg-[#123128]"
                >
                  <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">{m.k}</p>
                  <p className="text-xl font-bold text-[#064E3B] tabular-nums dark:text-[#ECFDF5]">{m.v}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. INTERACTIVE KALIMANTAN MAP + SIDEBAR */}
      <section
        ref={mapReveal.ref}
        className={`sl-bento-card overflow-hidden rounded-3xl bg-white sl-reveal dark:bg-[#0E2720] ${
          mapReveal.visible ? 'sl-reveal-visible' : ''
        }`}
      >
        {/* Map Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#064E3B]/10 bg-[#F8FAF8] px-4 py-3 sm:px-5 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'ITEMS', 'FOOD', 'SERVICE'] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setListingGroupFilter(grp)}
                className={`min-h-[34px] rounded-lg border border-[#064E3B]/15 px-3 py-1 text-xs font-semibold transition dark:border-[#A7F3D0]/16 ${
                  listingGroupFilter === grp
                    ? 'bg-[#064E3B] text-white shadow-[0_6px_16px_rgba(6,78,59,0.2)] dark:bg-[#047857]'
                    : 'bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#123128]'
                }`}
              >
                {grp === 'ALL' ? 'Semua' : grp === 'ITEMS' ? 'Textile' : grp === 'FOOD' ? 'Organic' : 'Service'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canShowInteractiveMap && (
              <div
                className="inline-flex rounded-lg border border-[#064E3B]/15 bg-white p-0.5 dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]"
                role="group"
                aria-label="Pilihan tampilan peta"
              >
                <button
                  type="button"
                  onClick={() => setMapType('roadmap')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    mapType === 'roadmap' ? 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]' : 'text-[#3F5951] hover:bg-[#F8FAF8] dark:text-[#B4CDC6]'
                  }`}
                >
                  <Layers className="h-3 w-3" /> Peta
                </button>
                <button
                  type="button"
                  onClick={() => setMapType('satellite')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    mapType === 'satellite' ? 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]' : 'text-[#3F5951] hover:bg-[#F8FAF8] dark:text-[#B4CDC6]'
                  }`}
                >
                  <Globe className="h-3 w-3" /> Satelit
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectedProvinceId('');
                setSelectedRegencyId('');
                setSelectedDistrictId('');
                setSelectedMarker(null);
                setMapResetTick((t) => t + 1);
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              title="Reset tampilan ke seluruh Indonesia"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>

        {/* Map Legend Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#064E3B]/10 bg-white px-4 py-2 text-[11px] font-semibold text-[#3F5951] sm:px-5 dark:border-[#A7F3D0]/12 dark:bg-[#0E2720] dark:text-[#B4CDC6]">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border border-[#064E3B]/20 bg-[#047857]" />
              Material / Kebutuhan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border border-[#92400E]/20 bg-[#D97706]" />
              Fasilitas Terverifikasi
            </span>
            {userCoords && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full border border-[#064E3B]/20 bg-[#064E3B]" />
                Lokasi Perangkat (Privat)
              </span>
            )}
          </div>
            <span className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
              Fokus: {activeRegionLabel} · Maks. tingkat kecamatan
            </span>
          </div>

        {canShowInteractiveMap ? (
          <div className="grid grid-cols-1 lg:grid-cols-3">
            {/* Google Map Canvas */}
            <div className="relative h-[320px] w-full sm:h-[390px] lg:col-span-2 lg:h-[500px]">
              <MapRenderErrorBoundary onError={() => setMapFailed(true)}>
                <APIProvider
                  apiKey={mapsApiKey}
                  language="id"
                  region="ID"
                  onError={() => setMapFailed(true)}
                >
                  <GoogleMap
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    defaultCenter={INDONESIA_CENTER}
                    defaultZoom={5}
                    maxZoom={MAX_DISTRICT_ZOOM}
                    mapTypeId={mapType}
                    gestureHandling="greedy"
                    zoomControl
                    fullscreenControl
                    mapTypeControl={false}
                    streetViewControl={false}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <MapViewportController
                      center={mapViewport.center}
                      zoom={mapViewport.zoom}
                      highlight={mapViewport.highlight}
                    />

                    {/* Province / Area Centroid Markers when zoomed out */}
                    {!selectedProvinceId &&
                      visibleProvinces.map((prov) => {
                        const stat = provinceStats.find((s) => s.id === prov.id);
                        const count =
                          (stat?.availableMaterialCount ?? 0) +
                          (stat?.openNeedCount ?? 0) +
                          (stat?.verifiedServiceCount ?? 0);
                        return (
                          <AdvancedMarker
                            key={`prov-pin:${prov.id}`}
                            position={{ lat: prov.latitude, lng: prov.longitude }}
                            title={`${prov.name} — ${stat?.availableMaterialCount ?? 0} material, ${stat?.openNeedCount ?? 0} kebutuhan, ${stat?.verifiedServiceCount ?? 0} fasilitas`}
                            onClick={() => handleSelectProvince(prov.id)}
                          >
                            <button
                              type="button"
                              className="group relative flex items-center gap-1 rounded-full border border-[#064E3B]/15 bg-white px-2.5 py-1 text-[11px] font-bold text-[#064E3B] shadow-[0_6px_18px_rgba(6,78,59,0.08)] transition-transform hover:scale-105 dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#ECFDF5]"
                            >
                              {count > 0 && (
                                <span
                                  aria-hidden="true"
                                  className="sl-marker-pulse pointer-events-none absolute -inset-1 rounded-full border-2 border-[#047857]/30"
                                />
                              )}
                              <span
                                className={`h-2 w-2 rounded-full border border-[#064E3B]/18 dark:border-[#A7F3D0]/25 ${
                                  count > 0 ? 'bg-[#D1FAE5] dark:bg-[#047857]' : 'bg-[#FAF8F2] dark:bg-[#123128]'
                                }`}
                              />
                              <span>{prov.shortName}</span>
                              {count > 0 && (
                                <span className="rounded bg-[#064E3B] px-1 text-[11px] text-white tabular-nums dark:bg-[#047857]">
                                  {count}
                                </span>
                              )}
                            </button>
                          </AdvancedMarker>
                        );
                      })}

                    {/* Active Cluster Markers (Regency/District-level privacy-safe) */}
                    {clusters.map((cluster) => (
                      <AdvancedMarker
                        key={cluster.id}
                        position={{ lat: cluster.latitude, lng: cluster.longitude }}
                        title={`${cluster.regencyName}: ${cluster.materialCount} material, ${cluster.needCount} kebutuhan`}
                        onClick={() => setSelectedMarker(cluster)}
                      >
                        <div className="relative flex items-center justify-center transition-transform hover:scale-110">
                          <span
                            aria-hidden="true"
                            className="sl-marker-pulse pointer-events-none absolute -inset-1 rounded-full bg-[#A7F3D0]/35"
                          />
                          <Pin
                            background={cluster.materialCount > 0 ? '#047857' : '#FAF8F2'}
                            borderColor="#064E3B"
                            glyphColor={cluster.materialCount > 0 ? '#FFFFFF' : '#064E3B'}
                            glyphText={String(cluster.materialCount + cluster.needCount)}
                          />
                        </div>
                      </AdvancedMarker>
                    ))}

                    {/* Verified Public Facility Markers */}
                    {serviceMarkers.map((svc) => (
                      <AdvancedMarker
                        key={svc.id}
                        position={{ lat: svc.latitude, lng: svc.longitude }}
                        title={`${svc.name} (${getServiceTypeLabel(svc.serviceType)})`}
                        onClick={() => setSelectedMarker(svc)}
                      >
                        <div className="relative flex items-center justify-center transition-transform hover:scale-110">
                          <Pin
                            background="#D97706"
                            borderColor="#92400E"
                            glyphColor="#FFFFFF"
                            glyphText="F"
                          />
                        </div>
                      </AdvancedMarker>
                    ))}

                    {/* Private User Device Marker */}
                    {userCoords && (
                      <AdvancedMarker position={userCoords} title="Posisi perangkatmu (privat)">
                        <Pin
                          background="#064E3B"
                          borderColor="#FFFFFF"
                          glyphColor="#6EE7B7"
                          glyphText="●"
                        />
                      </AdvancedMarker>
                    )}

                    {selectedMarker && (
                      <InfoWindow
                        position={{ lat: selectedMarker.latitude, lng: selectedMarker.longitude }}
                        onCloseClick={() => setSelectedMarker(null)}
                      >
                        <div className="max-w-[240px] space-y-1.5 p-1 text-[#172B25]">
                          {selectedMarker.kind === 'area_cluster' ? (
                            <>
                              <p className="text-sm font-bold">{selectedMarker.regencyName}</p>
                              <p className="text-[11px] font-medium text-[#3F5951]">
                                {selectedMarker.provinceName}
                                {selectedMarker.distanceKm !== null
                                  ? ` · ${formatDistanceKm(selectedMarker.distanceKm)}`
                                  : ''}
                              </p>
                              <p className="text-xs font-semibold">
                                {selectedMarker.materialCount} material · {selectedMarker.needCount} kebutuhan
                              </p>
                              {selectedMarker.sampleMaterials.slice(0, 3).map((m) => (
                                <p key={m.id} className="truncate text-[11px] font-medium">
                                  • {m.name} ({m.quantity} {m.unit})
                                </p>
                              ))}
                              {onFilterCatalogByRegion && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onFilterCatalogByRegion({
                                      provinceId: selectedMarker.provinceId,
                                      regencyId: selectedMarker.regencyId,
                                    })
                                  }
                                  className="mt-1 rounded-md border border-[#064E3B]/18 bg-[#D1FAE5] px-2.5 py-1 text-[11px] font-semibold text-[#064E3B]"
                                >
                                  Lihat di Katalog
                                </button>
                              )}
                              <p className="pt-1 text-[11px] text-[#3F5951]">
                                {selectedMarker.privacyNote}
                              </p>
                            </>
                          ) : (
                            <>
                              <p className="text-sm font-bold">{selectedMarker.name}</p>
                              <p className="text-[11px] font-semibold text-[#D97706]">
                                {getServiceTypeLabel(selectedMarker.serviceType)}
                              </p>
                              <p className="text-[11px] font-medium">{selectedMarker.publicAddress}</p>
                              {selectedMarker.operatingHours && (
                                <p className="text-[11px] text-[#3F5951]">
                                  Jam: {selectedMarker.operatingHours}
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </InfoWindow>
                    )}
                  </GoogleMap>
                </APIProvider>
              </MapRenderErrorBoundary>

              {/* Floating selected province badge on map */}
              {selectedProvinceId && activeProvinceStat && (
                <div className="pointer-events-none absolute bottom-3 left-3 max-w-[230px] rounded-xl border border-[#064E3B]/15 bg-white/95 px-3 py-2 shadow-[0_6px_18px_rgba(6,78,59,0.08)] backdrop-blur-sm dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]/95">
                  <p className="text-[11px] font-semibold uppercase text-[#047857] dark:text-[#6EE7B7]">
                    Wilayah Disorot
                  </p>
                  <p className="truncate text-xs font-bold text-[#172B25] dark:text-[#ECFDF5]">
                    {activeProvinceStat.name}
                  </p>
                  <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                    {activeProvinceStat.availableMaterialCount} material · {activeProvinceStat.openNeedCount} butuh · {activeProvinceStat.verifiedServiceCount} fasilitas
                  </p>
                </div>
              )}

              {loading && (
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1 text-xs font-semibold text-[#064E3B] shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#ECFDF5]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#047857] dark:text-[#6EE7B7]" /> Memuat...
                </div>
              )}
            </div>

            {/* Sidebar Area Summary */}
            <div className="flex max-h-[340px] flex-col border-t border-[#064E3B]/12 lg:max-h-[500px] lg:border-t-0 lg:border-l dark:border-[#A7F3D0]/12">
              <div className="border-b border-[#064E3B]/12 bg-[#ECFDF5]/60 px-4 py-3 dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                <h2 className="text-sm font-bold text-[#064E3B] dark:text-[#ECFDF5]">
                  Area Aktivitas Nyata ({clusters.length})
                </h2>
                <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                  Ketuk area untuk zoom (maks. kecamatan) &amp; detail singkat
                </p>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {clusters.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[#064E3B]/20 bg-[#F8FAF8] p-5 text-center dark:border-[#A7F3D0]/20 dark:bg-[#123128]">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#047857] dark:bg-[#0E2720] dark:text-[#6EE7B7]">
                      <MapPin className="h-5 w-5" strokeWidth={1.7} />
                    </div>
                    <p className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                      Belum ada sebaran material aktif di wilayah ini.
                    </p>
                    <p className="text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                      Semua angka berasal dari database nyata — tanpa listing simulasi.
                    </p>
                  </div>
                ) : (
                  clusters.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedProvinceId(c.provinceId);
                        setSelectedRegencyId(c.regencyId);
                        setDetailProvinceId(c.provinceId);
                        setSelectedMarker(c);
                      }}
                      className={`w-full rounded-xl border border-[#064E3B]/12 p-3 text-left transition hover:bg-[#ECFDF5]/60 dark:border-[#A7F3D0]/14 dark:hover:bg-[#123128] ${
                        selectedRegencyId === c.regencyId
                          ? 'bg-[#D1FAE5]/55 shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:bg-[#123128]'
                          : 'bg-white dark:bg-[#0E2720]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                            {c.regencyName}
                          </p>
                          <p className="truncate text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                            {c.provinceName}
                          </p>
                        </div>
                        {c.distanceKm !== null && (
                          <span className="shrink-0 rounded-md border border-[#064E3B]/16 bg-[#FAF8F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0]">
                            {formatDistanceKm(c.distanceKm)}
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]">
                        {c.materialCount} material · {c.needCount} kebutuhan
                      </p>
                    </button>
                  ))
                )}
              </div>
              <div className="flex items-start gap-2 border-t border-[#064E3B]/10 bg-[#F8FAF8] p-3 text-[11px] font-medium text-[#3F5951] dark:border-[#A7F3D0]/12 dark:bg-[#123128] dark:text-[#B4CDC6]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                <span>
                  Privasi terjaga: cakupan peta dibatasi maks. tingkat kecamatan tanpa alamat pribadi.
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 bg-[#F8FAF8] p-4 sm:p-5 dark:bg-[#092019]">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#064E3B]/12 bg-white px-3.5 py-2.5 text-xs font-medium text-[#3F5951] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#B4CDC6]">
              <span className="inline-flex items-center gap-2">
                <List className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
                {mapFailed
                  ? 'Peta Google gagal dimuat — menampilkan daftar area & fasilitas biasa.'
                  : 'Mode daftar wilayah aktif (kunci peta opsional belum aktif).'}
              </span>
              {loading && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#064E3B] dark:text-[#6EE7B7]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat...
                </span>
              )}
            </div>

            {clusters.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-[#064E3B]/20 bg-white p-6 text-center dark:border-[#A7F3D0]/20 dark:bg-[#0E2720]">
                <MapPin className="h-6 w-6 text-[#047857] dark:text-[#6EE7B7]" />
                <p className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                  Belum ada sebaran material aktif di wilayah ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {clusters.map((c) => (
                  <div
                    key={c.id}
                    className={`flex flex-col justify-between gap-2.5 rounded-2xl border border-[#064E3B]/12 p-4 transition ${
                      selectedRegencyId === c.regencyId
                        ? 'bg-[#ECFDF5] shadow-sm dark:border-[#6EE7B7]/25 dark:bg-[#123128]'
                        : 'bg-white dark:bg-[#0E2720]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#172B25] dark:text-[#ECFDF5]">
                          {c.regencyName}
                        </p>
                        <p className="truncate text-[11px] font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                          {c.provinceName}
                        </p>
                      </div>
                      {c.distanceKm !== null && (
                        <span className="shrink-0 rounded-md border border-[#064E3B]/16 bg-[#FAF8F2] px-1.5 py-0.5 text-[11px] font-semibold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0]">
                          {formatDistanceKm(c.distanceKm)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#064E3B] dark:text-[#6EE7B7]">
                      {c.materialCount} material · {c.needCount} kebutuhan
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedProvinceId(c.provinceId);
                          setSelectedRegencyId(c.regencyId);
                          setDetailProvinceId(c.provinceId);
                        }}
                        className="min-h-[34px] flex-1 rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-2.5 text-[11px] font-semibold text-[#064E3B] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#A7F3D0]"
                      >
                        Sorot Wilayah
                      </button>
                      {onFilterCatalogByRegion && (
                        <button
                          type="button"
                          onClick={() =>
                            onFilterCatalogByRegion({
                              provinceId: c.provinceId,
                              regencyId: c.regencyId,
                            })
                          }
                          className="min-h-[34px] flex-1 rounded-xl bg-[#064E3B] px-2.5 text-[11px] font-semibold text-white hover:bg-[#047857]"
                        >
                          Buka Katalog
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-[#064E3B]/10 bg-white p-3 text-[11px] font-medium text-[#3F5951] dark:border-[#A7F3D0]/12 dark:bg-[#0E2720] dark:text-[#B4CDC6]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
              <span>
                Privasi terjaga: direktori ini hanya menampilkan tingkat kabupaten/kota hingga kecamatan serta fasilitas publik terverifikasi.
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 5. RECYCLING FACILITY DIRECTORY & ADVANCED FILTER */}
      <section
        ref={directoryReveal.ref}
        className={`sl-bento-card space-y-5 rounded-3xl bg-white p-5 sm:p-6 sl-reveal dark:bg-[#0E2720] ${
          directoryReveal.visible ? 'sl-reveal-visible' : ''
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#047857] dark:text-[#6EE7B7]">
              <Sparkles className="h-3 w-3" /> Mitra Nyata Terverifikasi
            </span>
            <h2 className="font-heading text-xl font-bold leading-tight text-[#064E3B] sm:text-2xl dark:text-[#ECFDF5]">
              Direktori Layanan Pengolahan Material
            </h2>
            <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
              Cari bank sampah, pusat daur ulang, jasa perbaikan, upcycling, hingga pengangkutan material di seluruh Indonesia.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpenMobile((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-[#FAF8F2] px-3.5 py-2 text-xs font-semibold text-[#172B25] lg:hidden dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#ECFDF5]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filter {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </button>
            <button
              type="button"
              onClick={openProposalModal}
              className="sl-btn-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#ECFDF5] px-4 py-2 text-xs font-bold text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]"
            >
              <Plus className="h-4 w-4" />
              Usulkan Fasilitas
            </button>
          </div>
        </div>

        {/* Autocomplete Search Bar */}
        <div ref={searchWrapRef} className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#3F5951] dark:text-[#B4CDC6]" />
          <input
            type="text"
            value={directorySearch}
            onFocus={() => autoSuggestions.length > 0 && setAutoOpen(true)}
            onChange={(e) => setDirectorySearch(e.target.value)}
            placeholder="Cari fasilitas, kota/kabupaten, kecamatan, atau jenis material (mis. plastik, Surabaya, Bandung, bank sampah)..."
            className="sl-input w-full rounded-xl bg-[#F8FAF8] py-2.5 pr-10 pl-10 text-sm font-medium text-[#172B25] placeholder:text-[#6B7280] focus:bg-white focus:outline-none dark:bg-[#123128] dark:text-[#EAF4F1] dark:placeholder:text-[#8FB4A9] dark:focus:bg-[#0E2720]"
          />
          {autoBusy ? (
            <Loader2 className="absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 animate-spin text-[#064E3B] dark:text-[#6EE7B7]" />
          ) : directorySearch ? (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => {
                setDirectorySearch('');
                setAutoSuggestions([]);
                setAutoOpen(false);
              }}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-0.5 text-[#172B25] hover:bg-[#E8EEEA] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}

          {autoOpen && autoSuggestions.length > 0 && (
            <div className="sl-dropdown-in absolute z-40 mt-1.5 max-h-64 w-full overflow-y-auto rounded-2xl border border-[#064E3B]/15 bg-white p-1.5 shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
              {autoSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSuggestionPick(s)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-[#172B25] hover:bg-[#ECFDF5] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                >
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  <span
                    className={`shrink-0 rounded-md border border-[#064E3B]/15 px-1.5 py-0.5 text-[11px] font-bold dark:border-[#A7F3D0]/16 ${
                      s.kind === 'facility'
                        ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2F210B] dark:text-[#FCD34D]'
                        : s.kind === 'material'
                          ? 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#6EE7B7]'
                          : 'bg-[#FAF8F2] text-[#172B25] dark:bg-[#123128] dark:text-[#EAF4F1]'
                    }`}
                  >
                    {s.subtitle}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Advanced Filter Grid */}
        <div
          className={`space-y-3 rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-4 dark:border-[#A7F3D0]/14 dark:bg-[#123128] ${
            filtersOpenMobile ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#064E3B] dark:text-[#ECFDF5]">
              <Filter className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" /> Filter Lanjutan
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#D12C4A] hover:underline dark:text-[#FECDD3]"
              >
                <RotateCcw className="h-3 w-3" /> Reset Semua ({activeFilterCount})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Provinsi */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Provinsi</label>
              <select
                value={selectedProvinceId}
                onChange={(e) => handleSelectProvince(e.target.value)}
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                <option value="">Seluruh Indonesia (38 Provinsi)</option>
                {INDONESIA_PROVINCES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Kabupaten/Kota */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Kabupaten / Kota</label>
              <select
                value={selectedRegencyId}
                disabled={!selectedProvinceId}
                onChange={(e) => {
                  setSelectedRegencyId(e.target.value);
                  setSelectedDistrictId('');
                  setSelectedMarker(null);
                }}
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none disabled:opacity-60 dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                <option value="">
                  {selectedProvinceId ? 'Semua Kab/Kota' : 'Pilih provinsi dulu'}
                </option>
                {regencyOptions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {cleanRegionName(r.name)}
                  </option>
                ))}
              </select>
            </div>

            {/* Kecamatan */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Kecamatan</label>
              <select
                value={selectedDistrictId}
                disabled={!selectedRegencyId}
                onChange={(e) => setSelectedDistrictId(e.target.value)}
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none disabled:opacity-60 dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                <option value="">
                  {selectedRegencyId ? 'Semua Kecamatan' : 'Pilih kab/kota dulu'}
                </option>
                {districtOptions.map((d) => (
                  <option key={d.id} value={d.id}>
                    {cleanRegionName(d.name)}
                  </option>
                ))}
              </select>
            </div>

            {/* Kategori Listing */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Kategori Peta</label>
              <select
                value={listingGroupFilter}
                onChange={(e) =>
                  setListingGroupFilter(e.target.value as 'ALL' | 'ITEMS' | 'FOOD' | 'SERVICE')
                }
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="ITEMS">Textile (Barang &amp; Bahan)</option>
                <option value="FOOD">Organic (Pangan &amp; Kompos)</option>
                <option value="SERVICE">Service (Jasa &amp; Olah)</option>
              </select>
            </div>

            {/* Jenis Material */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Jenis Material</label>
              <select
                value={materialTypeFilter}
                onChange={(e) => setMaterialTypeFilter(e.target.value)}
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                {MATERIAL_TYPE_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Jenis Fasilitas */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Jenis Fasilitas</label>
              <select
                value={serviceTypeFilter}
                onChange={(e) => setServiceTypeFilter(e.target.value)}
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                <option value="all">Semua Jenis Fasilitas</option>
                {SERVICE_DIRECTORY_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Verifikasi */}
            <div className="space-y-1 lg:col-span-2">
              <label className="text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">Status Verifikasi</label>
              <select
                value={verificationFilter}
                onChange={(e) => setVerificationFilter(e.target.value)}
                className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-xs font-semibold text-[#172B25] focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
              >
                <option value="verified">Terverifikasi (Publik)</option>
                <option value="pending_verification">Usulan Saya (Menunggu Review)</option>
                <option value="all">Terverifikasi + Usulan Saya</option>
              </select>
            </div>
          </div>
        </div>

        {/* Service Category Quick Tabs (zero-pill crisp buttons) */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setServiceTypeFilter('all')}
            className={`min-h-[34px] rounded-lg border border-[#064E3B]/15 px-3 py-1 text-xs font-semibold transition dark:border-[#A7F3D0]/16 ${
              serviceTypeFilter === 'all'
                ? 'bg-[#064E3B] text-white dark:bg-[#047857]'
                : 'bg-[#F8FAF8] text-[#172B25] hover:bg-[#ECFDF5] dark:bg-[#123128] dark:text-[#EAF4F1]'
            }`}
          >
            Semua Layanan
          </button>
          {SERVICE_DIRECTORY_TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setServiceTypeFilter(t.key)}
              className={`min-h-[34px] rounded-lg border border-[#064E3B]/15 px-3 py-1 text-xs font-semibold transition dark:border-[#A7F3D0]/16 ${
                serviceTypeFilter === t.key
                  ? 'bg-[#D1FAE5] text-[#064E3B] shadow-[0_6px_18px_rgba(6,78,59,0.08)] dark:bg-[#123128] dark:text-[#A7F3D0]'
                  : 'bg-white text-[#172B25] hover:bg-[#F8FAF8] dark:bg-[#0E2720] dark:text-[#EAF4F1]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Directory Listing / Natural Empty State */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="h-44 sl-shimmer rounded-2xl border border-[#064E3B]/10"
              />
            ))}
          </div>
        ) : loadError ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-[#D12C4A]/25 bg-white px-6 py-8 text-center dark:border-[#FDA4AF]/20 dark:bg-[#0E2720]">
            <p className="text-sm font-semibold text-[#A11D38] dark:text-[#FECDD3]">{loadError}</p>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#047857]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang Direktori
            </button>
          </div>
        ) : directoryItems.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-3xl border border-dashed border-[#047857]/30 bg-[#ECFDF5]/45 px-6 py-10 text-center dark:border-[#A7F3D0]/20 dark:bg-[#123128]/60">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#ECFDF5] text-[#047857] dark:bg-[#0E2720] dark:text-[#6EE7B7]">
              <Building2 className="h-7 w-7" strokeWidth={1.7} />
            </div>
            <div className="max-w-md space-y-1.5">
              <p className="font-heading text-lg font-bold leading-tight text-[#172B25] sm:text-xl dark:text-[#ECFDF5]">
                Belum ada fasilitas terverifikasi di wilayah ini.
              </p>
              <p className="text-xs font-medium leading-relaxed text-[#3F5951] sm:text-sm dark:text-[#B4CDC6]">
                Jadilah bagian dari perubahan. Bantu kami menemukan fasilitas pengolahan di daerahmu.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={openProposalModal}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
              >
                <Plus className="h-4 w-4" />
                Usulkan Fasilitas
              </button>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#064E3B]/15 bg-white px-4 py-2 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset Filter
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {directoryItems.map((svc, idx) => (
              <article
                key={svc.id}
                style={{ animationDelay: `${Math.min(idx, 6) * 55}ms` }}
                className="sl-stagger-item sl-eco-card sl-card-interactive flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-[#0E2720]"
              >
                <div className="relative h-36 w-full border-b border-[#064E3B]/10 bg-[#ECFDF5] dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
                  {svc.photoUrl ? (
                    <img
                      src={svc.photoUrl}
                      alt={svc.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <CategoryPlaceholderArt group="SERVICE" category={getServiceTypeLabel(svc.serviceType)} />
                  )}
                  <div className="absolute top-2.5 right-2.5">
                    <VerificationBadge status={svc.verificationStatus} />
                  </div>
                  <span className="absolute bottom-2.5 left-2.5 rounded-md border border-[#064E3B]/15 bg-white px-2 py-0.5 text-[11px] font-bold text-[#064E3B] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720] dark:text-[#A7F3D0]">
                    {getServiceTypeLabel(svc.serviceType)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
                      {svc.name}
                    </h3>
                    <p className="inline-flex items-center gap-1 text-xs font-bold text-[#047857] dark:text-[#6EE7B7]">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {svc.districtName ? `Kec. ${svc.districtName}, ` : ''}
                      {svc.regencyName}, {svc.provinceName}
                    </p>
                    <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">{svc.publicAddress}</p>

                    {svc.acceptedMaterials?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {svc.acceptedMaterials.slice(0, 5).map((mat) => (
                          <span
                            key={mat}
                            className="rounded-md border border-[#064E3B]/15 bg-[#FAF8F2] px-1.5 py-0.5 text-[11px] font-bold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                          >
                            {mat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 border-t border-[#064E3B]/10 pt-2.5 dark:border-[#A7F3D0]/12">
                    {(svc.operatingHours || svc.contactInfo) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                        {svc.operatingHours && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-[#047857] dark:text-[#6EE7B7]" />
                            {svc.operatingHours}
                          </span>
                        )}
                        {svc.contactInfo && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-[#064E3B] dark:text-[#6EE7B7]" />
                            {svc.contactInfo}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-semibold text-[#3F5951] dark:text-[#B4CDC6]">
                        Sumber: {svc.sourceNote || 'Pengajuan komunitas'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedFacility(svc)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#064E3B]/15 bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#064E3B] hover:bg-[#D1FAE5] dark:border-[#6EE7B7]/20 dark:bg-[#123128] dark:text-[#A7F3D0] dark:hover:bg-[#184034]"
                      >
                        Detail <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Facility Detail Modal */}
      {selectedFacility && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#022C22]/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedFacility(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sl-modal-surface sl-drawer-in max-h-[90dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-3xl bg-white dark:bg-[#0E2720]"
          >
            <div className="relative h-48 border-b border-[#064E3B]/10 bg-[#ECFDF5] dark:border-[#A7F3D0]/12 dark:bg-[#123128]">
              {selectedFacility.photoUrl ? (
                <img
                  src={selectedFacility.photoUrl}
                  alt={selectedFacility.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <CategoryPlaceholderArt
                  group="SERVICE"
                  category={getServiceTypeLabel(selectedFacility.serviceType)}
                />
              )}
              <button
                type="button"
                onClick={() => setSelectedFacility(null)}
                aria-label="Tutup detail fasilitas"
                className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-xl border border-[#064E3B]/15 bg-white text-[#172B25] hover:bg-[#F8FAF8] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-bold text-[#047857] dark:text-[#6EE7B7]">
                    {getServiceTypeLabel(selectedFacility.serviceType)}
                  </span>
                  <h2 className="font-heading text-xl font-bold leading-tight text-[#064E3B] dark:text-[#ECFDF5]">
                    {selectedFacility.name}
                  </h2>
                </div>
                <VerificationBadge status={selectedFacility.verificationStatus} />
              </div>

              {selectedFacility.description && (
                <p className="text-sm font-medium leading-relaxed text-[#3F5951] dark:text-[#B4CDC6]">
                  {selectedFacility.description}
                </p>
              )}

              <div className="space-y-2 rounded-2xl border border-[#064E3B]/12 bg-[#F8FAF8] p-4 text-xs font-medium text-[#172B25] dark:border-[#A7F3D0]/14 dark:bg-[#123128] dark:text-[#EAF4F1]">
                <p>
                  <strong>Wilayah:</strong>{' '}
                  {[
                    selectedFacility.villageName,
                    selectedFacility.districtName ? `Kec. ${selectedFacility.districtName}` : '',
                    selectedFacility.regencyName,
                    selectedFacility.provinceName,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </p>
                <p>
                  <strong>Alamat Publik:</strong> {selectedFacility.publicAddress}
                </p>
                <p>
                  <strong>Jam Operasional:</strong> {selectedFacility.operatingHours || 'Belum dicantumkan'}
                </p>
                <p>
                  <strong>Kontak:</strong> {selectedFacility.contactInfo || 'Belum dicantumkan'}
                </p>
                <p>
                  <strong>Sumber Data:</strong> {selectedFacility.sourceNote || 'Usulan komunitas'}
                </p>
              </div>

              {selectedFacility.acceptedMaterials?.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-[#064E3B] dark:text-[#ECFDF5]">Material yang Diterima</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedFacility.acceptedMaterials.map((m) => (
                      <span
                        key={m}
                        className="rounded-lg border border-[#064E3B]/15 bg-[#FAF8F2] px-2.5 py-1 text-xs font-bold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* Submit Real Facility Proposal Modal */}
      {showSubmitModal && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#022C22]/55 p-3 sm:p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!submitting) setShowSubmitModal(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sl-modal-surface sl-drawer-in max-h-[92dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] sm:p-6 dark:bg-[#0E2720]"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-xl font-bold leading-tight text-[#064E3B] dark:text-[#ECFDF5]">
                  Usulkan Fasilitas Pengolahan
                </h2>
                <p className="text-xs font-medium text-[#3F5951] dark:text-[#B4CDC6]">
                  Usulan akan ditinjau tim pengelola SECOND LIFE sebelum tampil publik di direktori.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#064E3B]/15 text-[#172B25] hover:bg-[#F8FAF8] dark:border-[#A7F3D0]/16 dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFacility} className="space-y-3.5">
              {/* Photo Upload / URL */}
              <div className="rounded-2xl border border-[#064E3B]/14 bg-[#F8FAF8] p-3.5 dark:border-[#A7F3D0]/14 dark:bg-[#123128]">
                <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#047857] dark:text-[#6EE7B7]" /> Foto Fasilitas (opsional)
                </p>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#064E3B]/14 bg-white dark:border-[#A7F3D0]/16 dark:bg-[#0E2720]">
                    {formPhotoUrl ? (
                      <img
                        src={formPhotoUrl}
                        alt="Pratinjau fasilitas"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Building2 className="h-7 w-7 text-[#047857]/60 dark:text-[#6EE7B7]/60" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#064E3B]/14 bg-[#FAF8F2] px-3 py-1.5 text-xs font-semibold text-[#172B25] dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]">
                      <Upload className="h-3.5 w-3.5" /> Unggah JPG/PNG/WebP
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFacilityPhotoUpload}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="url"
                      value={formPhotoUrl.startsWith('data:') ? '' : formPhotoUrl}
                      onChange={(e) => setFormPhotoUrl(e.target.value)}
                      placeholder="atau tempel tautan foto https://..."
                      className="w-full rounded-lg border border-[#064E3B]/15 bg-white px-2.5 py-1.5 text-xs font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#0E2720] dark:text-[#EAF4F1]"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Nama Fasilitas *</label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Contoh: Bank Sampah Induk / Bengkel Servis"
                    className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jenis Layanan *</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-semibold focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                  >
                    {SERVICE_DIRECTORY_TYPES.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Deskripsi Singkat</label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Jelaskan layanan utama atau syarat penerimaan material..."
                  className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                />
              </div>

              <LocationPicker
                value={formLoc}
                onChange={setFormLoc}
                required
                label="Lokasi Resmi Fasilitas"
                helperText="Gunakan lokasi fasilitas publik nyata di seluruh 38 provinsi Indonesia."
              />

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Alamat Publik Fasilitas *</label>
                <input
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Nama jalan umum / area kantor atau gedung fasilitas"
                  className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Kontak Resmi</label>
                  <input
                    value={formContact}
                    onChange={(e) => setFormContact(e.target.value)}
                    placeholder="Telepon / tautan resmi"
                    className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">Jam Operasional</label>
                  <input
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value)}
                    placeholder="Senin–Sabtu, 08.00–16.00"
                    className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                  Material yang Diterima (pisahkan dengan koma)
                </label>
                <input
                  value={formMaterials}
                  onChange={(e) => setFormMaterials(e.target.value)}
                  placeholder="Plastik PET, Kardus, Logam, Kaca"
                  className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#172B25] dark:text-[#ECFDF5]">
                  Sumber Data / Tautan Verifikasi
                </label>
                <input
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value)}
                  placeholder="Situs dinas / media sosial resmi / sumber verifikasi"
                  className="w-full rounded-xl border border-[#064E3B]/15 bg-white px-3 py-2 text-sm font-medium focus:border-[#047857] focus:outline-none dark:border-[#A7F3D0]/16 dark:bg-[#123128] dark:text-[#EAF4F1]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#064E3B]/10 pt-3 dark:border-[#A7F3D0]/12">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="min-h-[40px] rounded-xl border border-[#064E3B]/15 px-4 py-2 text-xs font-semibold text-[#172B25] hover:bg-[#F8FAF8] dark:border-[#A7F3D0]/16 dark:text-[#EAF4F1] dark:hover:bg-[#123128]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60"
                >
                  {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Kirim untuk Verifikasi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
