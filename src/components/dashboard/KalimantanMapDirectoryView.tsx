import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Plus,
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
import { apiRequest, type ApiUser, type SessionConfig } from '../../lib/api.ts';
import {
  cleanRegionName,
  formatDistanceKm,
  getServiceTypeLabel,
  KALIMANTAN_CENTER,
  KALIMANTAN_PROVINCES,
  SERVICE_DIRECTORY_TYPES,
  type AdminRegionOption,
  type LocationHierarchyValue,
} from '../../shared/locationUtils.ts';
import { LocationPicker } from '../LocationPicker.tsx';
import {
  CategoryPlaceholderArt,
  EmptyBoxMascot,
  LeafMascot,
  StarDoodle,
} from '../SketchDoodles.tsx';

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

const PROVINCE_HIGHLIGHT_RADIUS_METERS: Record<string, number> = {
  '61': 260_000, // Kalbar
  '62': 270_000, // Kalteng
  '63': 185_000, // Kalsel
  '64': 250_000, // Kaltim
  '65': 175_000, // Kaltara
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
    <div className="sl-card-interactive flex flex-col justify-between rounded-2xl border border-[#287A70]/15 bg-white p-3.5 shadow-[0_6px_18px_rgba(23,103,95,0.08)]">
      <p className="text-[11px] font-extrabold leading-tight text-[#4D4D46]">{label}</p>
      <p className={`mt-1.5 text-2xl font-black leading-none tabular-nums sm:text-3xl ${accentClass}`}>
        {ready ? animated.toLocaleString('id-ID') : '—'}
      </p>
      <p className="mt-1.5 text-[10px] font-semibold text-[#6B7280]">{helper}</p>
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
    map.setZoom(zoom);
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
      strokeColor: '#17675F',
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
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border-[1.5px] border-[#287A70]/18 bg-[#DDF1EA] px-2 py-0.5 text-[10px] font-extrabold text-[#133A35]">
        <CheckCircle2 className="h-3 w-3" /> Terverifikasi
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border-[1.5px] border-[#287A70]/18 bg-[#FDE8EC] px-2 py-0.5 text-[10px] font-extrabold text-[#B81D3B]">
        <XCircle className="h-3 w-3" /> Ditolak
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border-[1.5px] border-[#287A70]/18 bg-[#F6F3E9] px-2 py-0.5 text-[10px] font-extrabold text-[#133A35]">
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
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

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
  const [selectedMarker, setSelectedMarker] = useState<MapClusterMarker | ServiceMarker | null>(null);
  const [selectedFacility, setSelectedFacility] = useState<DirectoryEntry | null>(null);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);

  // Private device location
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);

  // Proposal modal state
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formLoc, setFormLoc] = useState<Partial<LocationHierarchyValue>>({
    provinceId: user.provinceId || '64',
    regencyId: user.regencyId || '64.72',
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
    let active = true;
    fetch(`/api/locations/regencies?provinceId=${encodeURIComponent(selectedProvinceId)}`)
      .then((r) => (r.ok ? r.json() : { regencies: [] }))
      .then((data) => {
        if (active) setRegencyOptions(Array.isArray(data?.regencies) ? data.regencies : []);
      })
      .catch(() => {
        if (active) setRegencyOptions([]);
      });
    return () => {
      active = false;
    };
  }, [selectedProvinceId]);

  // Load cascading districts when regency filter changes
  useEffect(() => {
    if (!selectedRegencyId) {
      setDistrictOptions([]);
      return;
    }
    let active = true;
    fetch(`/api/locations/districts?regencyId=${encodeURIComponent(selectedRegencyId)}`)
      .then((r) => (r.ok ? r.json() : { districts: [] }))
      .then((data) => {
        if (active) setDistrictOptions(Array.isArray(data?.districts) ? data.districts : []);
      })
      .catch(() => {
        if (active) setDistrictOptions([]);
      });
    return () => {
      active = false;
    };
  }, [selectedRegencyId]);

  // Debounced autocomplete for directory search
  useEffect(() => {
    const q = directorySearch.trim();
    if (q.length < 2) {
      setAutoSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoBusy(true);
      fetch(`/api/services/autocomplete?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : { suggestions: [] }))
        .then((data) => {
          setAutoSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
          setAutoOpen(true);
        })
        .catch(() => setAutoSuggestions([]))
        .finally(() => setAutoBusy(false));
    }, 240);
    return () => window.clearTimeout(timer);
  }, [directorySearch]);

  // Close autocomplete on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setAutoOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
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
          ? fetch(`/api/services/directory?${qsDir.toString()}`).then((r) => r.json())
          : apiRequest<{ services?: DirectoryEntry[] }>(
              session,
              `/api/services/directory?${qsDir.toString()}`,
            );

      const [provRes, mapRes, dirRes] = await Promise.all([
        fetch('/api/locations/provinces').then((r) => r.json()),
        fetch(`/api/locations/map-markers?${qsMap.toString()}`).then((r) => r.json()),
        dirPromise,
      ]);

      setProvinceStats(Array.isArray(provRes?.provinces) ? provRes.provinces : []);
      if (provRes?.summary) {
        setSummary(provRes.summary);
      }
      setStatsReady(true);
      setClusters(Array.isArray(mapRes?.clusters) ? mapRes.clusters : []);
      setServiceMarkers(Array.isArray(mapRes?.services) ? mapRes.services : []);
      setDirectoryItems(Array.isArray(dirRes?.services) ? dirRes.services : []);
    } catch {
      onNotify('Belum bisa memuat data peta Kalimantan.', 'error');
    } finally {
      setLoading(false);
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
        return {
          center: { lat, lng },
          zoom: 10,
          highlight: { lat, lng, radiusMeters: 28_000, color: '#287A70' },
        };
      }
    }
    if (selectedProvinceId) {
      const prov = KALIMANTAN_PROVINCES.find((p) => p.id === selectedProvinceId);
      if (prov) {
        return {
          center: { lat: prov.latitude, lng: prov.longitude },
          zoom: 7,
          highlight: {
            lat: prov.latitude,
            lng: prov.longitude,
            radiusMeters: PROVINCE_HIGHLIGHT_RADIUS_METERS[prov.id] || 220_000,
            color: '#287A70',
          },
        };
      }
    }
    return {
      center: KALIMANTAN_CENTER,
      zoom: 5,
      highlight: null,
    };
  }, [selectedProvinceId, selectedRegencyId, selectedRegencyObj, clusters, mapResetTick]);

  const totals = useMemo(() => {
    const regencies = provinceStats.reduce((s, p) => s + p.regencyCount, 0) || 56;
    const districts = provinceStats.reduce((s, p) => s + p.districtCount, 0) || 626;
    const villages = provinceStats.reduce((s, p) => s + p.villageCount, 0) || 7252;
    return { regencies, districts, villages };
  }, [provinceStats]);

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
    if (!navigator.geolocation) {
      onNotify('Browser ini belum mendukung geolokasi.', 'error');
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(coords);
        try {
          await apiRequest(session, '/api/locations/my-coordinates', {
            method: 'POST',
            body: {
              latitude: coords.lat,
              longitude: coords.lng,
              accuracyMeters: Math.round(pos.coords.accuracy || 0),
              consentGranted: true,
            },
          });
          onNotify('Lokasi perangkat disimpan privat hanya untuk menghitung jarak terdekat.', 'success');
        } catch {
          onNotify('Jarak dihitung sementara di perangkatmu.', 'success');
        } finally {
          setGeoBusy(false);
        }
      },
      () => {
        setGeoBusy(false);
        onNotify('Izin lokasi tidak diberikan. Kamu tetap bisa menjelajah peta secara manual.', 'error');
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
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
      onNotify(res.message || 'Usulan fasilitas dikirim untuk verifikasi admin.', 'success');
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

  const handleAdminVerify = async (id: number, status: 'verified' | 'rejected') => {
    setVerifyingId(id);
    try {
      await apiRequest(session, `/api/services/directory/${id}/verify`, {
        method: 'PATCH',
        body: { status },
      });
      onNotify(
        status === 'verified'
          ? 'Fasilitas berhasil diverifikasi dan tampil di direktori publik.'
          : 'Usulan fasilitas telah ditolak.',
        'success',
      );
      setSelectedFacility(null);
      loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui status verifikasi.', 'error');
    } finally {
      setVerifyingId(null);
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

  const activeRegionLabel = useMemo(() => {
    if (selectedRegencyObj) return cleanRegionName(selectedRegencyObj.name);
    if (activeProvinceStat) return activeProvinceStat.name;
    return 'Seluruh Pulau Kalimantan';
  }, [selectedRegencyObj, activeProvinceStat]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-10 sl-page-enter overflow-x-hidden">
      {/* 1. HERO / SCRAPBOOK HEADER */}
      <section className="sketch-card relative overflow-hidden rounded-3xl bg-[#F6F3E9] p-5 sm:p-7">
        <StarDoodle className="pointer-events-none absolute top-4 right-5 hidden h-5 w-5 opacity-15 sm:block sl-float" />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#287A70]/15 bg-[#DDF1EA] px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide text-[#133A35]">
                <MapPin className="h-3.5 w-3.5" />
                Explore · Pulau Kalimantan
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg border-[1.5px] border-[#287A70]/18 bg-white px-2.5 py-1 text-[11px] font-bold text-[#133A35]">
                <Globe className="h-3.5 w-3.5 text-[#17675F]" />
                5 Provinsi · {totals.regencies} Kab/Kota · {totals.districts} Kec
              </span>
            </div>

            <h1 className="font-heading text-3xl leading-[1.08] text-[#133A35] sm:text-4xl lg:text-[2.6rem]">
              Peta Sebaran &amp; Direktori Pengolahan Material
            </h1>
            <p className="max-w-2xl text-sm font-medium leading-relaxed text-[#3F3F3A]">
              Pantau sebaran nyata material, kebutuhan komunitas, dan fasilitas pengolahan terverifikasi di seluruh{' '}
              <strong>{totals.villages.toLocaleString('id-ID')} desa/kelurahan</strong> resmi Kepmendagri 2025.
              Alamat rumah pribadi tidak pernah ditampilkan ke publik.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
            {userCoords ? (
              <button
                type="button"
                onClick={handleRevokeGeolocation}
                className="sketch-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#133A35]"
              >
                <Trash2 className="h-3.5 w-3.5 text-[#F20B63]" />
                Hapus Lokasi Saya
              </button>
            ) : (
              <button
                type="button"
                disabled={geoBusy}
                onClick={handleEnableGeolocation}
                className="sketch-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#DDF1EA] px-4 py-2 text-xs font-extrabold text-[#133A35] disabled:opacity-60"
              >
                {geoBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Navigation className="h-3.5 w-3.5" />
                )}
                Aktifkan Lokasi Saya
              </button>
            )}
            <button
              type="button"
              onClick={openProposalModal}
              className="sketch-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F20B63] px-4 py-2 text-xs font-extrabold text-white"
            >
              <Plus className="h-4 w-4" />
              Usulkan Fasilitas
            </button>
          </div>
        </div>
      </section>

      {/* 2. MATERIAL DISTRIBUTION STATISTICS (6 LIVE DB METRICS) */}
      <section
        ref={statsReveal.ref}
        className={`space-y-3 sl-reveal ${statsReveal.visible ? 'sl-reveal-visible' : ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div>
            <h2 className="text-sm font-extrabold tracking-tight text-[#133A35] sm:text-base">
              Statistik Distribusi Material
            </h2>
            <p className="text-xs font-medium text-[#4D4D46]">
              Data langsung dari database untuk wilayah: <strong>{activeRegionLabel}</strong>
            </p>
          </div>
          {selectedProvinceId && (
            <button
              type="button"
              onClick={() => handleSelectProvince('')}
              className="inline-flex items-center gap-1 rounded-lg border-[1.5px] border-[#287A70]/18 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#133A35] hover:bg-[#A5DCD0]"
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
            accentClass="text-[#17675F]"
            helper="Material siap dimanfaatkan"
          />
          <StatCard
            label="Open Material Requests"
            value={displayStats.openMaterialRequests}
            ready={statsReady}
            accentClass="text-[#133A35]"
            helper="Kebutuhan terbuka"
          />
          <StatCard
            label="Verified Facilities"
            value={displayStats.verifiedFacilities}
            ready={statsReady}
            accentClass="text-[#F20B63]"
            helper="Fasilitas terverifikasi"
          />
          <StatCard
            label="Active Regions"
            value={displayStats.activeRegions}
            ready={statsReady}
            accentClass="text-[#17675F]"
            helper="Kab/Kota beraktivitas"
          />
          <StatCard
            label="Successful Matches"
            value={displayStats.successfulMatches}
            ready={statsReady}
            accentClass="text-[#133A35]"
            helper="Pencocokan berhasil"
          />
          <StatCard
            label="Confirmed Reuse"
            value={displayStats.confirmedReuse}
            ready={statsReady}
            accentClass="text-[#F20B63]"
            helper="Pemanfaatan terkonfirmasi"
          />
        </div>
      </section>

      {/* 3. PROVINCE INFORMATION CARDS */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div>
            <h2 className="text-sm font-extrabold tracking-tight text-[#133A35] sm:text-base">
              Cakupan 5 Provinsi Pulau Kalimantan
            </h2>
            <p className="text-xs font-medium text-[#4D4D46]">
              Ketuk kartu provinsi untuk menyorot wilayah di peta dan membuka detail statistiknya.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {/* Card: Semua Kalimantan */}
          <button
            type="button"
            onClick={() => handleSelectProvince('')}
            className={`sl-card-interactive flex flex-col justify-between rounded-2xl border border-[#287A70]/15 p-4 text-left ${
              !selectedProvinceId
                ? 'bg-[#17675F] text-white shadow-[0_8px_20px_rgba(23,103,95,0.22)]'
                : 'bg-white text-[#133A35] hover:bg-[#E8F6F3]/60 shadow-[0_6px_18px_rgba(23,103,95,0.08)]'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-wide opacity-80">
                  Semua Wilayah
                </span>
                <Globe className={`h-4 w-4 shrink-0 ${!selectedProvinceId ? 'text-[#287A70]' : 'text-[#17675F]'}`} />
              </div>
              <p className="mt-1 text-base font-black leading-tight">Pulau Kalimantan</p>
            </div>
            <div className="mt-3 space-y-1 border-t border-current/15 pt-2.5 text-[11px] font-bold">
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

          {/* 5 Official Province Cards */}
          {KALIMANTAN_PROVINCES.map((prov) => {
            const stat = provinceStats.find((s) => s.id === prov.id);
            const active = selectedProvinceId === prov.id;
            const isActiveRegion = stat?.activityStatus === 'Aktif';
            return (
              <button
                key={prov.id}
                type="button"
                onClick={() => handleSelectProvince(prov.id)}
                className={`sl-card-interactive flex flex-col justify-between rounded-2xl border border-[#287A70]/15 p-4 text-left ${
                  active
                    ? 'bg-[#DDF1EA] text-[#17675F] shadow-[0_6px_18px_rgba(23,103,95,0.08)]'
                    : 'bg-white text-[#133A35] hover:bg-[#F6F3E9]/70 shadow-[0_6px_18px_rgba(23,103,95,0.08)]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wide opacity-75">
                      {prov.shortName} · {stat?.regencyCount ?? prov.regencyCount} Kab/Kota
                    </span>
                    <span
                      className={`shrink-0 rounded-md border border-[#287A70]/18 px-1.5 py-0.5 text-[9px] font-extrabold ${
                        isActiveRegion
                          ? 'bg-[#DDF1EA] text-[#17675F]'
                          : active
                            ? 'bg-white text-[#133A35]'
                            : 'bg-[#F5F5F2] text-[#4D4D46]'
                      }`}
                    >
                      {isActiveRegion ? 'Aktif' : 'Belum aktif'}
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-black leading-tight">{prov.name}</p>
                </div>

                <div className="mt-3 space-y-1 border-t border-[#287A70]/12 pt-2.5 text-[11px] font-bold">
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
          <div className="sketch-card sl-drawer-in rounded-3xl bg-[#E8F6F3]/60 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md border-[1.5px] border-[#287A70]/18 bg-[#DDF1EA] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#133A35]">
                    Detail Provinsi
                  </span>
                  <span
                    className={`rounded-md border-[1.5px] border-[#287A70]/18 px-2 py-0.5 text-[10px] font-extrabold ${
                      activeProvinceStat.activityStatus === 'Aktif'
                        ? 'bg-white text-[#17675F]'
                        : 'bg-[#F6F3E9] text-[#4D4D46]'
                    }`}
                  >
                    Status: {activeProvinceStat.activityStatus}
                  </span>
                </div>
                <h3 className="font-heading text-3xl leading-tight text-[#133A35]">
                  {activeProvinceStat.name}
                </h3>
                <p className="text-xs font-semibold text-[#3F3F3A]">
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
                    className="sketch-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#133A35]"
                  >
                    <Compass className="h-3.5 w-3.5 text-[#17675F]" />
                    Buka di Katalog
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetailProvinceId(null)}
                  aria-label="Tutup detail provinsi"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#287A70]/15 bg-white hover:bg-[#F5F5F2]"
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
                  className="rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2"
                >
                  <p className="text-[10px] font-bold text-[#4D4D46]">{m.k}</p>
                  <p className="text-xl font-black text-[#133A35] tabular-nums">{m.v}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 4. INTERACTIVE KALIMANTAN MAP + SIDEBAR */}
      <section
        ref={mapReveal.ref}
        className={`sketch-card overflow-hidden rounded-3xl bg-white sl-reveal ${
          mapReveal.visible ? 'sl-reveal-visible' : ''
        }`}
      >
        {/* Map Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#287A70]/12 bg-[#F5F5F2] px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'ITEMS', 'FOOD', 'SERVICE'] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setListingGroupFilter(grp)}
                className={`min-h-[34px] rounded-lg border-[1.5px] border-[#287A70]/18 px-3 py-1 text-xs font-extrabold transition ${
                  listingGroupFilter === grp
                    ? 'bg-[#17675F] text-white shadow-[0_6px_16px_rgba(23,103,95,0.2)]'
                    : 'bg-white text-[#133A35] hover:bg-[#A5DCD0]'
                }`}
              >
                {grp === 'ALL' ? 'Semua' : grp}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Map / Satellite Toggle */}
            <div
              className="inline-flex rounded-lg border-[1.5px] border-[#287A70]/18 bg-white p-0.5"
              role="group"
              aria-label="Pilihan tampilan peta"
            >
              <button
                type="button"
                onClick={() => setMapType('roadmap')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-extrabold transition ${
                  mapType === 'roadmap' ? 'bg-[#DDF1EA] text-[#17675F]' : 'text-[#4D4D46] hover:bg-[#F5F5F2]'
                }`}
              >
                <Layers className="h-3 w-3" /> Peta
              </button>
              <button
                type="button"
                onClick={() => setMapType('satellite')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-extrabold transition ${
                  mapType === 'satellite' ? 'bg-[#DDF1EA] text-[#17675F]' : 'text-[#4D4D46] hover:bg-[#F5F5F2]'
                }`}
              >
                <Globe className="h-3 w-3" /> Satelit
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedProvinceId('');
                setSelectedRegencyId('');
                setSelectedDistrictId('');
                setSelectedMarker(null);
                setMapResetTick((t) => t + 1);
              }}
              className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border-[1.5px] border-[#287A70]/18 bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#133A35] hover:bg-[#F6F3E9]"
              title="Reset tampilan ke seluruh Pulau Kalimantan"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          </div>
        </div>

        {/* Map Legend Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[1.5px] border-[#287A70]/14 bg-white px-4 py-2 text-[11px] font-bold text-[#3F3F3A] sm:px-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border-[1.5px] border-[#287A70]/18 bg-[#DDF1EA]" />
              Material / Kebutuhan
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border-[1.5px] border-[#287A70]/18 bg-[#F20B63]" />
              Fasilitas Terverifikasi
            </span>
            {userCoords && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full border-[1.5px] border-[#287A70]/18 bg-[#17675F]" />
                Lokasi Perangkat (Privat)
              </span>
            )}
          </div>
          <span className="text-[10px] font-semibold text-[#6B7280]">
            Fokus: {activeRegionLabel}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3">
          {/* Google Map Canvas */}
          <div className="relative h-[320px] w-full sm:h-[390px] lg:col-span-2 lg:h-[500px]">
            {mapsApiKey ? (
              <APIProvider apiKey={mapsApiKey} language="id" region="ID">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={KALIMANTAN_CENTER}
                  defaultZoom={5}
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
                    KALIMANTAN_PROVINCES.map((prov) => {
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
                            className="group relative flex items-center gap-1 rounded-full border border-[#287A70]/15 bg-white px-2.5 py-1 text-[10px] font-black text-[#133A35] shadow-[0_6px_18px_rgba(23,103,95,0.08)] transition-transform hover:scale-105"
                          >
                            {count > 0 && (
                              <span
                                aria-hidden="true"
                                className="sl-marker-pulse pointer-events-none absolute -inset-1 rounded-full border-2 border-[#287A70]/30"
                              />
                            )}
                            <span
                              className={`h-2 w-2 rounded-full border border-[#287A70]/18 ${
                                count > 0 ? 'bg-[#DDF1EA]' : 'bg-[#F6F3E9]'
                              }`}
                            />
                            <span>{prov.shortName}</span>
                            {count > 0 && (
                              <span className="rounded bg-[#17675F] px-1 text-[9px] text-white tabular-nums">
                                {count}
                              </span>
                            )}
                          </button>
                        </AdvancedMarker>
                      );
                    })}

                  {/* Active Cluster Markers (Regency-level privacy-safe) */}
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
                          className="sl-marker-pulse pointer-events-none absolute -inset-1 rounded-full bg-[#A5DCD0]/35"
                        />
                        <Pin
                          background={cluster.materialCount > 0 ? '#287A70' : '#F6F3E9'}
                          borderColor="#17675F"
                          glyphColor="#17675F"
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
                          background="#F20B63"
                          borderColor="#17675F"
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
                        background="#17675F"
                        borderColor="#FFFFFF"
                        glyphColor="#287A70"
                        glyphText="●"
                      />
                    </AdvancedMarker>
                  )}

                  {selectedMarker && (
                    <InfoWindow
                      position={{ lat: selectedMarker.latitude, lng: selectedMarker.longitude }}
                      onCloseClick={() => setSelectedMarker(null)}
                    >
                      <div className="max-w-[240px] space-y-1.5 p-1 text-[#133A35]">
                        {selectedMarker.kind === 'area_cluster' ? (
                          <>
                            <p className="text-sm font-black">{selectedMarker.regencyName}</p>
                            <p className="text-[11px] font-semibold text-[#4B5563]">
                              {selectedMarker.provinceName}
                              {selectedMarker.distanceKm !== null
                                ? ` · ${formatDistanceKm(selectedMarker.distanceKm)}`
                                : ''}
                            </p>
                            <p className="text-xs font-bold">
                              {selectedMarker.materialCount} material · {selectedMarker.needCount} kebutuhan
                            </p>
                            {selectedMarker.sampleMaterials.slice(0, 3).map((m) => (
                              <p key={m.id} className="truncate text-[11px] font-semibold">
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
                                className="mt-1 rounded-md border border-[#287A70]/18 bg-[#DDF1EA] px-2.5 py-1 text-[11px] font-extrabold text-[#133A35]"
                              >
                                Lihat di Katalog
                              </button>
                            )}
                            <p className="pt-1 text-[10px] text-[#6B7280]">
                              {selectedMarker.privacyNote}
                            </p>
                          </>
                        ) : (
                          <>
                            <p className="text-sm font-black">{selectedMarker.name}</p>
                            <p className="text-[11px] font-extrabold text-[#F20B63]">
                              {getServiceTypeLabel(selectedMarker.serviceType)}
                            </p>
                            <p className="text-[11px] font-semibold">{selectedMarker.publicAddress}</p>
                            {selectedMarker.operatingHours && (
                              <p className="text-[10px] text-[#4B5563]">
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
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#F5F5F2] p-6 text-center">
                <MapPin className="h-10 w-10 text-[#287A70]" />
                <p className="text-sm font-extrabold text-[#133A35]">
                  Peta interaktif menunggu konfigurasi kunci peta.
                </p>
                <p className="max-w-sm text-xs font-semibold text-[#4B5563]">
                  Seluruh statistik dan direktori pengolahan tetap dapat digunakan normal.
                </p>
              </div>
            )}

            {/* Floating selected province badge on map */}
            {selectedProvinceId && activeProvinceStat && (
              <div className="pointer-events-none absolute bottom-3 left-3 max-w-[230px] rounded-xl border border-[#287A70]/15 bg-white/95 px-3 py-2 shadow-[0_6px_18px_rgba(23,103,95,0.08)] backdrop-blur-sm">
                <p className="text-[10px] font-extrabold uppercase text-[#17675F]">
                  Wilayah Disorot
                </p>
                <p className="truncate text-xs font-black text-[#133A35]">
                  {activeProvinceStat.name}
                </p>
                <p className="text-[10px] font-bold text-[#4D4D46]">
                  {activeProvinceStat.availableMaterialCount} material · {activeProvinceStat.openNeedCount} butuh · {activeProvinceStat.verifiedServiceCount} fasilitas
                </p>
              </div>
            )}

            {loading && (
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-lg border border-[#287A70]/15 bg-white px-2.5 py-1 text-xs font-extrabold text-[#133A35] shadow-[0_6px_18px_rgba(23,103,95,0.08)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#17675F]" /> Memuat...
              </div>
            )}
          </div>

          {/* Sidebar Area Summary */}
          <div className="flex max-h-[340px] flex-col border-t border-[#287A70]/12 lg:max-h-[500px] lg:border-t-0 lg:border-l-2">
            <div className="border-b border-[#287A70]/12 bg-[#E8F6F3]/60 px-4 py-3">
              <h2 className="text-sm font-black text-[#133A35]">
                Area Aktivitas Nyata ({clusters.length})
              </h2>
              <p className="text-[11px] font-semibold text-[#3F3F3A]">
                Ketuk area untuk zoom &amp; detail singkat
              </p>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {clusters.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[#8DBAB3] bg-[#F5F5F2] p-5 text-center">
                  <EmptyBoxMascot className="h-14 w-14" />
                  <p className="text-xs font-extrabold text-[#133A35]">
                    Belum ada sebaran material aktif di wilayah ini.
                  </p>
                  <p className="text-[11px] font-medium text-[#4D4D46]">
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
                    className={`w-full rounded-xl border border-[#287A70]/15 p-3 text-left transition hover:bg-[#E8F6F3]/50 ${
                      selectedRegencyId === c.regencyId
                        ? 'bg-[#A5DCD0]/35 shadow-[0_6px_18px_rgba(23,103,95,0.08)]'
                        : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-[#133A35]">
                          {c.regencyName}
                        </p>
                        <p className="truncate text-[11px] font-semibold text-[#4D4D46]">
                          {c.provinceName}
                        </p>
                      </div>
                      {c.distanceKm !== null && (
                        <span className="shrink-0 rounded-md border border-[#287A70]/18 bg-[#F6F3E9] px-1.5 py-0.5 text-[10px] font-extrabold text-[#133A35]">
                          {formatDistanceKm(c.distanceKm)}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs font-bold text-[#133A35]">
                      {c.materialCount} material · {c.needCount} kebutuhan
                    </p>
                  </button>
                ))
              )}
            </div>
            <div className="flex items-start gap-2 border-t border-[#287A70]/12 bg-[#F5F5F2] p-3 text-[11px] font-semibold text-[#3F3F3A]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#17675F]" />
              <span>
                Privasi terjaga: tidak ada alamat rumah atau koordinat pribadi yang ditampilkan ke publik.
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 5. RECYCLING FACILITY DIRECTORY & ADVANCED FILTER */}
      <section
        ref={directoryReveal.ref}
        className={`sketch-card space-y-5 rounded-3xl bg-white p-5 sm:p-6 sl-reveal ${
          directoryReveal.visible ? 'sl-reveal-visible' : ''
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wide text-[#F20B63]">
              <Sparkles className="h-3 w-3" /> Mitra Nyata Terverifikasi
            </span>
            <h2 className="font-heading text-3xl leading-tight text-[#133A35]">
              Direktori Layanan Pengolahan Material
            </h2>
            <p className="text-xs font-medium text-[#4D4D46]">
              Cari bank sampah, pusat daur ulang, jasa perbaikan, upcycling, hingga pengangkutan material di seluruh Kalimantan.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpenMobile((v) => !v)}
              className="sketch-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F6F3E9] px-3.5 py-2 text-xs font-extrabold text-[#133A35] lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filter {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </button>
            <button
              type="button"
              onClick={openProposalModal}
              className="sketch-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DDF1EA] px-4 py-2 text-xs font-extrabold text-[#133A35]"
            >
              <Plus className="h-4 w-4" />
              Usulkan Fasilitas
            </button>
          </div>
        </div>

        {/* Autocomplete Search Bar */}
        <div ref={searchWrapRef} className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#4D4D46]" />
          <input
            type="text"
            value={directorySearch}
            onFocus={() => autoSuggestions.length > 0 && setAutoOpen(true)}
            onChange={(e) => setDirectorySearch(e.target.value)}
            placeholder="Cari fasilitas, kota/kabupaten, kecamatan, atau jenis material (mis. plastik, Samarinda, bank sampah)..."
            className="sketch-input w-full rounded-xl bg-[#F5F5F2] py-2.5 pr-10 pl-10 text-sm font-semibold text-[#133A35] placeholder:text-[#6B7280] focus:bg-white focus:outline-none"
          />
          {autoBusy ? (
            <Loader2 className="absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 animate-spin text-[#17675F]" />
          ) : directorySearch ? (
            <button
              type="button"
              aria-label="Hapus pencarian"
              onClick={() => {
                setDirectorySearch('');
                setAutoSuggestions([]);
                setAutoOpen(false);
              }}
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-0.5 text-[#133A35] hover:bg-[#E5E7EB]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}

          {autoOpen && autoSuggestions.length > 0 && (
            <div className="sl-dropdown-in absolute z-40 mt-1.5 max-h-64 w-full overflow-y-auto rounded-2xl border border-[#287A70]/15 bg-white p-1.5 shadow-[0_6px_18px_rgba(23,103,95,0.08)]">
              {autoSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSuggestionPick(s)}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-[#133A35] hover:bg-[#E8F6F3]"
                >
                  <span className="min-w-0 flex-1 truncate">{s.label}</span>
                  <span
                    className={`shrink-0 rounded-md border border-[#287A70]/18 px-1.5 py-0.5 text-[10px] font-extrabold ${
                      s.kind === 'facility'
                        ? 'bg-[#FDE5EE]'
                        : s.kind === 'material'
                          ? 'bg-[#DDF1EA]'
                          : 'bg-[#F6F3E9]'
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
          className={`space-y-3 rounded-2xl border-[1.5px] border-[#287A70]/18 bg-[#F5F5F2] p-4 ${
            filtersOpenMobile ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[#133A35]">
              <Filter className="h-3.5 w-3.5 text-[#17675F]" /> Filter Lanjutan
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#F20B63] hover:underline"
              >
                <RotateCcw className="h-3 w-3" /> Reset Semua ({activeFilterCount})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Provinsi */}
            <div className="space-y-1">
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Provinsi</label>
              <select
                value={selectedProvinceId}
                onChange={(e) => handleSelectProvince(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none"
              >
                <option value="">Seluruh Pulau Kalimantan</option>
                {KALIMANTAN_PROVINCES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Kabupaten/Kota */}
            <div className="space-y-1">
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Kabupaten / Kota</label>
              <select
                value={selectedRegencyId}
                disabled={!selectedProvinceId}
                onChange={(e) => {
                  setSelectedRegencyId(e.target.value);
                  setSelectedDistrictId('');
                  setSelectedMarker(null);
                }}
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none disabled:bg-[#E5E7EB]/60 disabled:opacity-65"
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
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Kecamatan</label>
              <select
                value={selectedDistrictId}
                disabled={!selectedRegencyId}
                onChange={(e) => setSelectedDistrictId(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none disabled:bg-[#E5E7EB]/60 disabled:opacity-65"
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
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Kategori Peta</label>
              <select
                value={listingGroupFilter}
                onChange={(e) =>
                  setListingGroupFilter(e.target.value as 'ALL' | 'ITEMS' | 'FOOD' | 'SERVICE')
                }
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none"
              >
                <option value="ALL">Semua Kategori</option>
                <option value="ITEMS">ITEMS (Barang &amp; Bahan)</option>
                <option value="FOOD">FOOD (Pangan &amp; Kompos)</option>
                <option value="SERVICE">SERVICE (Jasa &amp; Olah)</option>
              </select>
            </div>

            {/* Jenis Material */}
            <div className="space-y-1">
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Jenis Material</label>
              <select
                value={materialTypeFilter}
                onChange={(e) => setMaterialTypeFilter(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none"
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
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Jenis Fasilitas</label>
              <select
                value={serviceTypeFilter}
                onChange={(e) => setServiceTypeFilter(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none"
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
              <label className="text-[11px] font-extrabold text-[#3F3F3A]">Status Verifikasi</label>
              <select
                value={verificationFilter}
                onChange={(e) => setVerificationFilter(e.target.value)}
                className="w-full rounded-xl border-[1.5px] border-[#287A70]/18 bg-white px-3 py-2 text-xs font-bold text-[#133A35] focus:border-[#287A70]/30 focus:outline-none"
              >
                <option value="verified">Terverifikasi (Publik)</option>
                <option value="pending_verification">
                  {user.isAdmin ? 'Menunggu Verifikasi (Semua Usulan)' : 'Usulan Saya (Menunggu Review)'}
                </option>
                {user.isAdmin && <option value="rejected">Ditolak</option>}
                <option value="all">
                  {user.isAdmin ? 'Semua Status' : 'Terverifikasi + Usulan Saya'}
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Service Category Quick Tabs (zero-pill crisp buttons) */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setServiceTypeFilter('all')}
            className={`min-h-[34px] rounded-lg border-[1.5px] border-[#287A70]/18 px-3 py-1 text-xs font-extrabold transition ${
              serviceTypeFilter === 'all'
                ? 'bg-[#17675F] text-white'
                : 'bg-[#F5F5F2] text-[#133A35] hover:bg-[#E8F6F3]'
            }`}
          >
            Semua Layanan
          </button>
          {SERVICE_DIRECTORY_TYPES.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setServiceTypeFilter(t.key)}
              className={`min-h-[34px] rounded-lg border-[1.5px] border-[#287A70]/18 px-3 py-1 text-xs font-extrabold transition ${
                serviceTypeFilter === t.key
                  ? 'bg-[#DDF1EA] text-[#17675F] shadow-[0_6px_18px_rgba(23,103,95,0.08)]'
                  : 'bg-white text-[#133A35] hover:bg-[#F5F5F2]'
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
                className="h-44 animate-pulse rounded-2xl border border-[#287A70]/15/20 bg-[#F5F5F2]"
              />
            ))}
          </div>
        ) : directoryItems.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed border-[#8DBAB3] bg-[#F6F3E9]/45 px-6 py-10 text-center">
            <div className="flex items-end justify-center gap-1">
              <EmptyBoxMascot className="h-20 w-20 sl-float" />
              <LeafMascot className="-ml-5 h-14 w-14 sl-leaf-sway" />
            </div>
            <div className="max-w-md space-y-1.5">
              <p className="font-heading text-2xl leading-tight text-[#133A35] sm:text-3xl">
                Belum ada fasilitas terverifikasi di wilayah ini.
              </p>
              <p className="text-xs font-semibold leading-relaxed text-[#4D4D46] sm:text-sm">
                Jadilah bagian dari perubahan. Bantu kami menemukan fasilitas pengolahan di daerahmu.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={openProposalModal}
                className="sketch-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F20B63] px-5 py-2 text-xs font-extrabold text-white"
              >
                <Plus className="h-4 w-4" />
                Usulkan Fasilitas
              </button>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="sketch-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-[#133A35]"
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
                className="sl-stagger-item sl-card-interactive flex flex-col overflow-hidden rounded-2xl border border-[#287A70]/15 bg-white shadow-[0_6px_18px_rgba(23,103,95,0.08)]"
              >
                <div className="relative h-36 w-full border-b border-[#287A70]/12 bg-[#E8F6F3]">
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
                  <span className="absolute bottom-2.5 left-2.5 rounded-md border-[1.5px] border-[#287A70]/18 bg-white px-2 py-0.5 text-[10px] font-extrabold text-[#F20B63]">
                    {getServiceTypeLabel(svc.serviceType)}
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-black leading-snug text-[#133A35]">
                      {svc.name}
                    </h3>
                    <p className="inline-flex items-center gap-1 text-xs font-bold text-[#17675F]">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {svc.districtName ? `Kec. ${svc.districtName}, ` : ''}
                      {svc.regencyName}, {svc.provinceName}
                    </p>
                    <p className="text-xs font-medium text-[#3F3F3A]">{svc.publicAddress}</p>

                    {svc.acceptedMaterials?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {svc.acceptedMaterials.slice(0, 5).map((mat) => (
                          <span
                            key={mat}
                            className="rounded-md border border-[#287A70]/26 bg-[#F6F3E9] px-1.5 py-0.5 text-[10px] font-bold text-[#133A35]"
                          >
                            {mat}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 border-t border-[#287A70]/10 pt-2.5">
                    {(svc.operatingHours || svc.contactInfo) && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-[#4D4D46]">
                        {svc.operatingHours && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-[#17675F]" />
                            {svc.operatingHours}
                          </span>
                        )}
                        {svc.contactInfo && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-[#F20B63]" />
                            {svc.contactInfo}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate text-[10px] font-semibold text-[#6B7280]">
                        Sumber: {svc.sourceNote || 'Pengajuan komunitas'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedFacility(svc)}
                        className="inline-flex items-center gap-1 rounded-lg border-[1.5px] border-[#287A70]/18 bg-[#E8F6F3] px-2.5 py-1 text-[11px] font-extrabold text-[#133A35] hover:bg-[#A5DCD0]"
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
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#133A35]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedFacility(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sketch-card sl-drawer-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white"
          >
            <div className="relative h-48 border-b border-[#287A70]/12 bg-[#E8F6F3]">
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
                className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-xl border border-[#287A70]/15 bg-white hover:bg-[#F5F5F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold text-[#F20B63]">
                    {getServiceTypeLabel(selectedFacility.serviceType)}
                  </span>
                  <h2 className="font-heading text-3xl leading-tight text-[#133A35]">
                    {selectedFacility.name}
                  </h2>
                </div>
                <VerificationBadge status={selectedFacility.verificationStatus} />
              </div>

              {selectedFacility.description && (
                <p className="text-sm font-medium leading-relaxed text-[#3F3F3A]">
                  {selectedFacility.description}
                </p>
              )}

              <div className="space-y-2 rounded-2xl border-[1.5px] border-[#287A70]/18 bg-[#F5F5F2] p-4 text-xs font-semibold text-[#133A35]">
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
                  <p className="text-xs font-extrabold text-[#133A35]">Material yang Diterima</p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedFacility.acceptedMaterials.map((m) => (
                      <span
                        key={m}
                        className="rounded-lg border-[1.5px] border-[#287A70]/18 bg-[#F6F3E9] px-2.5 py-1 text-xs font-bold text-[#133A35]"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {user.isAdmin && selectedFacility.verificationStatus === 'pending_verification' && (
                <div className="flex flex-wrap gap-2 border-t border-[#287A70]/12/10 pt-3">
                  <button
                    type="button"
                    disabled={verifyingId === selectedFacility.id}
                    onClick={() => handleAdminVerify(selectedFacility.id, 'verified')}
                    className="sketch-btn inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#DDF1EA] px-4 py-2 text-xs font-extrabold text-[#133A35]"
                  >
                    <CheckCircle2 className="h-4 w-4" /> Verifikasi &amp; Terbitkan
                  </button>
                  <button
                    type="button"
                    disabled={verifyingId === selectedFacility.id}
                    onClick={() => handleAdminVerify(selectedFacility.id, 'rejected')}
                    className="sketch-btn inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-[#FDE8EC] px-4 py-2 text-xs font-extrabold text-[#B81D3B]"
                  >
                    <XCircle className="h-4 w-4" /> Tolak
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Submit Real Facility Proposal Modal */}
      {showSubmitModal && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center bg-[#133A35]/45 p-3 sm:p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowSubmitModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="sketch-card sl-drawer-in max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-5 sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-3xl leading-tight text-[#133A35]">
                  Usulkan Fasilitas Pengolahan
                </h2>
                <p className="text-xs font-semibold text-[#4D4D46]">
                  Usulan akan ditinjau admin sebelum tampil publik di direktori.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#287A70]/15 hover:bg-[#F5F5F2]"
                aria-label="Tutup modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFacility} className="space-y-3.5">
              {/* Photo Upload / URL */}
              <div className="rounded-2xl border-[1.5px] border-[#287A70]/18 bg-[#F5F5F2] p-3.5">
                <p className="mb-2 inline-flex items-center gap-1.5 text-xs font-extrabold text-[#133A35]">
                  <ImageIcon className="h-3.5 w-3.5 text-[#17675F]" /> Foto Fasilitas (opsional)
                </p>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex h-20 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border-[1.5px] border-[#287A70]/18 bg-white">
                    {formPhotoUrl ? (
                      <img
                        src={formPhotoUrl}
                        alt="Pratinjau fasilitas"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Building2 className="h-7 w-7 text-[#8DBAB3]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <label className="sketch-btn inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#F6F3E9] px-3 py-1.5 text-xs font-extrabold text-[#133A35]">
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
                      className="w-full rounded-lg border-[1.5px] border-[#287A70]/18 bg-white px-2.5 py-1.5 text-xs font-semibold focus:border-[#287A70]/30 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-[#133A35]">Nama Fasilitas *</label>
                  <input
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Contoh: Bank Sampah Induk / Bengkel Servis"
                    className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-[#133A35]">Jenis Layanan *</label>
                  <select
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="w-full rounded-xl border border-[#287A70]/15 bg-white px-3 py-2 text-sm font-bold focus:border-[#287A70]/30 focus:outline-none"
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
                <label className="text-xs font-extrabold text-[#133A35]">Deskripsi Singkat</label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Jelaskan layanan utama atau syarat penerimaan material..."
                  className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                />
              </div>

              <LocationPicker
                value={formLoc}
                onChange={setFormLoc}
                required
                label="Lokasi Resmi Fasilitas"
                helperText="Gunakan lokasi fasilitas publik nyata di Pulau Kalimantan."
              />

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-[#133A35]">Alamat Publik Fasilitas *</label>
                <input
                  required
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  placeholder="Nama jalan umum / area kantor atau gedung fasilitas"
                  className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-[#133A35]">Kontak Resmi</label>
                  <input
                    value={formContact}
                    onChange={(e) => setFormContact(e.target.value)}
                    placeholder="Telepon / tautan resmi"
                    className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-extrabold text-[#133A35]">Jam Operasional</label>
                  <input
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value)}
                    placeholder="Senin–Sabtu, 08.00–16.00"
                    className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-[#133A35]">
                  Material yang Diterima (pisahkan dengan koma)
                </label>
                <input
                  value={formMaterials}
                  onChange={(e) => setFormMaterials(e.target.value)}
                  placeholder="Plastik PET, Kardus, Logam, Kaca"
                  className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-extrabold text-[#133A35]">
                  Sumber Data / Tautan Verifikasi
                </label>
                <input
                  value={formSource}
                  onChange={(e) => setFormSource(e.target.value)}
                  placeholder="Situs dinas / media sosial resmi / sumber verifikasi"
                  className="w-full rounded-xl border border-[#287A70]/15 px-3 py-2 text-sm font-semibold focus:border-[#287A70]/30 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#287A70]/12/10 pt-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="min-h-[40px] rounded-xl border border-[#287A70]/15 px-4 py-2 text-xs font-extrabold text-[#133A35] hover:bg-[#F5F5F2]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="sketch-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#DDF1EA] px-5 py-2 text-xs font-extrabold text-[#133A35] disabled:opacity-60"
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
