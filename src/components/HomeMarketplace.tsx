import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  HandHeart,
  History,
  MapPin,
  PackageCheck,
  Repeat,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  apiRequest,
  type ActivityLogRecord,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import {
  formatDateTimeId,
  formatLocationLabel,
  GENERATED_IMAGES,
  getFriendlyAgentStepLabel,
  HOME_GROUP_FILTERS,
  LOCATION_FILTER_OPTIONS,
  normalizeLocation,
  type HomeGroupFilter,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { EmptyBoxMascot, StarDoodle } from './SketchDoodles.tsx';
import { SketchItemCard } from './SketchItemCard.tsx';
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';

interface LiveImpactStats {
  availableMaterials: number;
  openNeeds: number;
  successfulMatches: number;
  completedHandover: number;
  confirmedReuse: number;
}

interface HomeMarketplaceProps {
  session?: SessionConfig | null;
  items: MaterialRecord[];
  loading: boolean;
  location: SupportedLocation | 'semua';
  onChangeLocation: (loc: SupportedLocation | 'semua') => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  groupFilter: HomeGroupFilter;
  onChangeGroupFilter: (g: HomeGroupFilter) => void;
  sortMode: string;
  onChangeSort: (s: string) => void;
  priceFilter?: 'all' | 'free' | 'paid';
  onChangePriceFilter?: (p: 'all' | 'free' | 'paid') => void;
  availabilityFilter?: 'available' | 'all';
  onChangeAvailabilityFilter?: (a: 'available' | 'all') => void;
  conditionFilter?: string;
  onChangeConditionFilter?: (c: string) => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  totalCount?: number;
  savedIds: Set<number>;
  onSelectGroup: (group: ListingGroup) => void;
  onOpenDetail: (item: MaterialRecord) => void;
  onToggleSave: (item: MaterialRecord) => void;
  onOpenScan: () => void;
  onOpenAgent: (presetPrompt?: string) => void;
  onOpenTab: (tab: string) => void;
  recentlyViewedItems?: MaterialRecord[];
  onClearRecentlyViewed?: () => void;
}

const HOW_IT_WORKS_STEPS = [
  { num: '01', title: 'Discover Materials', desc: 'Temukan barang, makanan layak, atau jasa di Samarinda & Balikpapan.', icon: Compass },
  { num: '02', title: 'Analyze with AI', desc: 'Pilah dan periksa kondisi material menggunakan foto atau deskripsi.', icon: Sparkles },
  { num: '03', title: 'Find the Right Match', desc: 'Sistem mencocokkan ketersediaan dengan kebutuhan warga.', icon: Repeat },
  { num: '04', title: 'Approve the Recommendation', desc: 'Setiap permintaan baru diproses setelah kamu menyetujuinya.', icon: CheckCircle2 },
  { num: '05', title: 'Complete the Handover', desc: 'Atur penjemputan atau serah terima dengan aman bersama pemilik.', icon: HandHeart },
  { num: '06', title: 'Confirm the New Purpose', desc: 'Catat manfaat baru agar dampak penyelamatan tetap transparan.', icon: PackageCheck },
];

const AI_CAPABILITIES = [
  'Mengenali jenis material dari informasi atau foto',
  'Menganalisis kondisi dan kebersihan material',
  'Mengidentifikasi potensi penggunaan kembali',
  'Mencari material yang cocok dengan kebutuhan',
  'Memberikan rekomendasi pengolahan & daur ulang',
  'Memeriksa kebutuhan penanganan khusus & keamanan',
];

function buildRecommendationReason(
  item: MaterialRecord,
  activeLocation: SupportedLocation | 'semua',
): string {
  const parts: string[] = [];
  if (
    activeLocation !== 'semua' &&
    (item.provinceId === activeLocation ||
      item.regencyId === activeLocation ||
      normalizeLocation(item.location) === normalizeLocation(activeLocation))
  ) {
    parts.push(`Di ${item.regencyName || formatLocationLabel(item.location)}`);
  }
  if (item.isFree) {
    parts.push('Gratis siap dimanfaatkan');
  }
  if (item.listingGroup === 'FOOD') {
    const isCompost = item.category.toLowerCase().includes('kompos');
    parts.push(isCompost ? 'Dipisah khusus kompos' : 'Makanan layak dibagikan');
  } else if (item.listingGroup === 'SERVICE') {
    parts.push('Bantu perbaikan atau pengolahan');
  } else if (item.condition) {
    parts.push(`Kondisi ${item.condition.toLowerCase()}`);
  }
  return parts.length > 0 ? `Cocok: ${parts.join(' · ')}` : 'Tersedia untuk dimanfaatkan kembali';
}

export function HomeMarketplace({
  session,
  items,
  loading,
  location,
  onChangeLocation,
  searchQuery,
  onChangeSearch,
  groupFilter,
  onChangeGroupFilter,
  sortMode,
  onChangeSort,
  priceFilter = 'all',
  onChangePriceFilter,
  availabilityFilter = 'available',
  onChangeAvailabilityFilter,
  conditionFilter = '',
  onChangeConditionFilter,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  totalCount,
  savedIds,
  onSelectGroup,
  onOpenDetail,
  onToggleSave,
  onOpenScan,
  onOpenAgent,
  onOpenTab,
  recentlyViewedItems = [],
  onClearRecentlyViewed,
}: HomeMarketplaceProps) {
  const [searchFocused, setSearchFocused] = useState(false);
  const [impact, setImpact] = useState<LiveImpactStats | null>(null);
  const [impactLoading, setImpactLoading] = useState(true);
  const [recentActivity, setRecentActivity] = useState<ActivityLogRecord[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const discoverRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    setImpactLoading(true);
    fetch('/api/public/impact')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setImpact({
          availableMaterials: Number(data.availableMaterials ?? data.totalMaterialsRegistered ?? 0),
          openNeeds: Number(data.openNeeds ?? 0),
          successfulMatches: Number(data.successfulMatches ?? 0),
          completedHandover: Number(data.completedHandover ?? 0),
          confirmedReuse: Number(data.confirmedReuse ?? data.completedRescues ?? 0),
        });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setImpactLoading(false);
      });
    return () => {
      active = false;
    };
  }, [items.length]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    setActivityLoading(true);
    apiRequest<{ logs: ActivityLogRecord[] }>(session, '/api/activity-logs')
      .then((res) => {
        if (active) setRecentActivity((res.logs || []).slice(0, 5));
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [session]);

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const defaultTerms = [
      'Kardus',
      'Kain katun',
      'Botol plastik',
      'Roti',
      'Kompos',
      'Jasa jahit',
    ];
    if (!q) return defaultTerms;

    const pool = new Set<string>();
    items.forEach((item) => {
      if (item.name.toLowerCase().includes(q)) pool.add(item.name);
      if (item.category.toLowerCase().includes(q)) pool.add(item.category);
      if (item.materialType.toLowerCase().includes(q)) pool.add(item.materialType);
    });
    defaultTerms.forEach((term) => {
      if (term.toLowerCase().includes(q)) pool.add(term);
    });
    return Array.from(pool).slice(0, 6);
  }, [items, searchQuery]);

  const locationScopedItems = useMemo(() => {
    if (!location || location === 'semua' || location === 'all_kalimantan') return items;
    if (/^6[1-5]$/.test(location)) {
      return items.filter((item) => item.provinceId === location);
    }
    if (/^6[1-5]\.\d{2}$/.test(location)) {
      return items.filter((item) => item.regencyId === location);
    }
    return items.filter((item) => normalizeLocation(item.location) === normalizeLocation(location));
  }, [items, location]);

  const counts = useMemo(
    () => ({
      SEMUA: locationScopedItems.length,
      ITEMS: locationScopedItems.filter((i) => i.listingGroup === 'ITEMS').length,
      FOOD: locationScopedItems.filter((i) => i.listingGroup === 'FOOD').length,
      SERVICE: locationScopedItems.filter((i) => i.listingGroup === 'SERVICE').length,
    }),
    [locationScopedItems],
  );

  const filteredRecommendations = useMemo(() => {
    return locationScopedItems
      .filter((item) => {
        if (groupFilter !== 'SEMUA' && item.listingGroup !== groupFilter) return false;
        if (searchQuery.trim()) {
          const hay = `${item.name} ${item.category} ${item.materialType} ${item.description} ${item.ownerName} ${formatLocationLabel(item.location)}`.toLowerCase();
          if (!hay.includes(searchQuery.trim().toLowerCase())) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === 'qty_desc') return b.quantity - a.quantity;
        if (sortMode === 'free_first') return Number(b.isFree) - Number(a.isFree);
        if (sortMode === 'name') return a.name.localeCompare(b.name, 'id');
        return 0;
      });
  }, [locationScopedItems, groupFilter, searchQuery, sortMode]);

  const scrollToExplore = () => {
    discoverRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const insightMetrics = [
    { label: 'Available Materials', value: impact?.availableMaterials, accent: 'text-[#008C7B]' },
    { label: 'Open Needs', value: impact?.openNeeds, accent: 'text-[#111111]' },
    { label: 'Successful Matches', value: impact?.successfulMatches, accent: 'text-[#008C7B]' },
    { label: 'Completed Handover', value: impact?.completedHandover, accent: 'text-[#111111]' },
    { label: 'Confirmed Reuse', value: impact?.confirmedReuse, accent: 'text-[#F20B63]' },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-10 pb-12 sl-page-enter">
      {/* B. HERO SECTION */}
      <section className="grid items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="flex flex-col justify-center gap-5 lg:col-span-6">
          <div className="flex items-center gap-3">
            <BrandLogo sizeClass="h-11 w-11" subtitle="Material Rescue Agent" />
          </div>

          <h1 className="max-w-xl text-4xl font-extrabold leading-[1.08] tracking-tight text-[#111111] sm:text-5xl [text-wrap:balance]">
            Give Your Materials a{' '}
            <span className="font-hand text-[1.12em] font-normal text-[#F20B63]">
              Second Life.
            </span>
          </h1>

          <p className="max-w-lg text-base font-medium leading-relaxed text-[#4D4D46]">
            Every unused material has another possibility. Let&apos;s find its next purpose together in Samarinda &amp; Balikpapan.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={scrollToExplore}
              className="sketch-btn inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#00DCC4] px-5 py-2.5 text-sm font-extrabold text-[#111111] whitespace-nowrap"
            >
              Explore Materials
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('intelligence')}
              className="sketch-btn inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#111111] whitespace-nowrap hover:bg-[#F5F5F2]"
            >
              <Sparkles className="h-4 w-4 text-[#F20B63]" />
              Pilah dengan AI
            </button>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="sketch-card relative h-full overflow-hidden rounded-3xl bg-[#F2EBD2]">
            <StarDoodle className="sl-star-sparkle pointer-events-none absolute top-4 right-4 z-10 h-5 w-5 opacity-70" />
            <img
              src={GENERATED_IMAGES.heroCircular}
              alt="Transformasi botol plastik menjadi pot tanaman, kardus menjadi kotak penyimpanan, kain perca menjadi tas, dan kertas bekas menjadi buku catatan"
              referrerPolicy="no-referrer"
              className="sl-float aspect-[4/3] h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* C. AI MATERIAL RESCUE AGENT */}
      <section className="sketch-card overflow-hidden rounded-3xl bg-white">
        <div className="grid items-stretch lg:grid-cols-12">
          <div className="relative overflow-hidden border-b-2 border-[#111111] bg-[#F2EBD2] lg:col-span-5 lg:border-r-2 lg:border-b-0">
            <img
              src={GENERATED_IMAGES.aiAgent}
              alt="Ilustrasi AI Material Rescue Agent memilah kardus, kaca, plastik, dan kain"
              referrerPolicy="no-referrer"
              className="aspect-[4/3] h-full w-full object-cover"
            />
            {/* Subtle scanning beam */}
            <div
              aria-hidden="true"
              className="sl-scan-line pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#00DCC4]/75 shadow-[0_0_12px_rgba(0,220,196,0.8)]"
            />
          </div>

          <div className="flex flex-col justify-center gap-4 p-6 sm:p-8 lg:col-span-7">
            <div className="space-y-1.5">
              <p className="text-xs font-bold tracking-wide text-[#008C7B]">
                AI Material Rescue Agent
              </p>
              <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-[#111111] sm:text-3xl [text-wrap:balance]">
                Meet Your Material Rescue Agent
              </h2>
              <p className="text-sm font-medium leading-relaxed text-[#4D4D46]">
                Asisten berbasis data nyata yang menjalankan analisis material, memeriksa keamanan, dan mencocokkan stok di Samarinda &amp; Balikpapan. Setiap perubahan data tetap menunggu persetujuanmu.
              </p>
            </div>

            <ul className="grid gap-x-6 gap-y-2 border-y border-[#111111]/10 py-4 text-xs font-semibold text-[#111111] sm:grid-cols-2">
              {AI_CAPABILITIES.map((cap) => (
                <li key={cap} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00B5A1]" />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenTab('intelligence')}
                className="sketch-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#00DCC4] px-5 py-2.5 text-sm font-extrabold text-[#111111] whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" />
                Start Analysis
              </button>
              <button
                type="button"
                onClick={() =>
                  onOpenAgent(
                    location === 'semua'
                      ? 'Aku butuh kardus sekitar 10 kg di Samarinda atau Balikpapan.'
                      : `Aku butuh kardus sekitar 10 kg di sekitar ${formatLocationLabel(location)}.`,
                  )
                }
                className="sketch-btn inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-bold text-white whitespace-nowrap hover:bg-[#2a2a28]"
              >
                <Bot className="h-4 w-4 text-[#00DCC4]" />
                Ask AI Agent
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* D. WHAT U NEED? */}
      <section ref={discoverRef} className="scroll-mt-20 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[#111111] sm:text-3xl">
              What u Need?
            </h2>
            <p className="mt-0.5 text-sm font-medium text-[#4D4D46]">
              Cari material siap pakai ulang, makanan layak, atau jasa perbaikan di kotamu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-2 border-[#111111] bg-white px-3 py-1.5">
              <MapPin className="h-4 w-4 text-[#F20B63]" />
              <span className="sr-only">Filter wilayah Pulau Kalimantan</span>
              <select
                value={location}
                onChange={(e) => onChangeLocation(e.target.value as SupportedLocation | 'semua')}
                aria-label="Filter wilayah Pulau Kalimantan"
                className="cursor-pointer bg-transparent pr-1 text-sm font-bold text-[#111111] outline-none"
              >
                {LOCATION_FILTER_OPTIONS.map((loc) => (
                  <option key={loc.value} value={loc.value}>
                    {loc.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="h-4 w-4 text-[#4D4D46]" />
            </label>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="sketch-btn inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#00DCC4] px-3 py-1.5 text-xs font-extrabold text-[#111111]"
            >
              <MapPin className="h-4 w-4" />
              Peta & Direktori
            </button>
          </div>
        </div>

        <div className="relative">
          <div className="sketch-card flex overflow-hidden rounded-2xl bg-white">
            <div className="flex flex-1 items-center gap-3 px-4 py-3">
              <Search className="h-5 w-5 shrink-0 text-[#4D4D46]" strokeWidth={2.3} />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 160)}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Find materials, items, or services..."
                aria-label="Find materials, items, or services"
                className="w-full bg-transparent text-sm font-semibold text-[#111111] placeholder:text-[#4D4D46]/70 outline-none sm:text-base"
              />
            </div>
            <button
              type="button"
              onClick={onOpenScan}
              className="flex min-w-[84px] shrink-0 items-center justify-center gap-1.5 border-l-2 border-[#111111] bg-[#F2EBD2] px-4 py-2 text-xs font-extrabold tracking-wide text-[#111111] transition-colors hover:bg-[#00DCC4] sm:px-5 sm:text-sm"
              title="Scan foto material"
            >
              <Camera className="h-4 w-4" strokeWidth={2.4} />
              SCAN
            </button>
          </div>

          {searchFocused && searchSuggestions.length > 0 && (
            <div className="sketch-card absolute right-0 left-0 z-20 mt-2 overflow-hidden rounded-2xl bg-white">
              <p className="border-b border-[#111111]/10 bg-[#F5F5F2] px-4 py-2 text-[11px] font-bold text-[#4D4D46]">
                Saran pencarian cepat
              </p>
              <div className="flex flex-wrap gap-2 p-3">
                {searchSuggestions.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChangeSearch(term);
                      setSearchFocused(false);
                    }}
                    className="rounded-lg border border-[#111111] bg-[#F5F5F2] px-3 py-1.5 text-xs font-bold text-[#111111] transition-colors hover:bg-[#00DCC4]"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Filter Segmented Controls */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Filter kategori"
        >
          {HOME_GROUP_FILTERS.map((f) => {
            const active = groupFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeGroupFilter(f.key)}
                style={{
                  backgroundColor: active ? f.bg : '#FFFFFF',
                  color: active ? f.text : '#111111',
                }}
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl border-2 border-[#111111] px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-transform ${
                  active ? '-translate-y-0.5 shadow-[2px_2px_0px_#111111]' : 'hover:bg-[#F5F5F2]'
                }`}
              >
                <span>{f.label}</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">
                  {counts[f.key]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* E. CATEGORY SECTION */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111111] sm:text-3xl">
            Browse by Category
          </h2>
          <p className="mt-0.5 text-sm font-medium text-[#4D4D46]">
            Tiga kelompok utama untuk menjaga pemilahan tetap rapi dan aman.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {[
            {
              group: 'ITEMS' as ListingGroup,
              title: 'ITEMS',
              desc: 'Material dan barang yang masih bisa dimanfaatkan kembali atau diperbaiki.',
              img: GENERATED_IMAGES.catItems,
              bg: '#B8DED8',
              count: counts.ITEMS,
            },
            {
              group: 'FOOD' as ListingGroup,
              title: 'FOOD',
              desc: 'Makanan layak dibagikan dan bahan organik terpisah untuk pengolahan kompos.',
              img: GENERATED_IMAGES.catFood,
              bg: '#F2EBD2',
              count: counts.FOOD,
            },
            {
              group: 'SERVICE' as ListingGroup,
              title: 'SERVICE',
              desc: 'Jasa perbaikan, pengolahan material, daur ulang, dan upcycling lokal.',
              img: GENERATED_IMAGES.catService,
              bg: '#F5F5F2',
              count: counts.SERVICE,
            },
          ].map((cat) => (
            <button
              key={cat.group}
              type="button"
              onClick={() => onSelectGroup(cat.group)}
              className="sketch-card sl-card-interactive group flex h-full flex-col overflow-hidden rounded-2xl bg-white text-left"
            >
              <div
                className="relative aspect-[4/3] w-full overflow-hidden border-b-2 border-[#111111]"
                style={{ backgroundColor: cat.bg }}
              >
                <img
                  src={cat.img}
                  alt={`Ilustrasi kategori ${cat.title}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
              </div>
              <div className="flex flex-1 flex-col gap-2 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-extrabold tracking-tight text-[#111111]">
                    {cat.title}
                  </h3>
                  <span className="font-mono text-xs font-bold text-[#4D4D46] tabular-nums">
                    {cat.count} item
                  </span>
                </div>
                <p className="text-xs font-medium leading-relaxed text-[#4D4D46]">
                  {cat.desc}
                </p>
                <span className="mt-auto inline-flex items-center gap-1 pt-2 text-xs font-extrabold text-[#111111] transition-transform group-hover:translate-x-0.5">
                  Lihat Kategori
                  <ArrowRight className="h-3.5 w-3.5 text-[#F20B63]" />
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* F. RECOMMENDATION FOR YOU */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[#111111] sm:text-3xl">
              Recommendation For You
            </h2>
            <p className="mt-0.5 text-sm font-medium text-[#4D4D46]">
              Material terdekat, alternatif berguna, dan daftar pilihan berdasarkan data nyata.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onChangePriceFilter && (
              <select
                value={priceFilter}
                onChange={(e) => onChangePriceFilter(e.target.value as 'all' | 'free' | 'paid')}
                aria-label="Filter harga"
                className="min-h-[38px] rounded-xl border-2 border-[#111111] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111111] outline-none"
              >
                <option value="all">Semua Harga</option>
                <option value="free">Gratis</option>
                <option value="paid">Berbayar</option>
              </select>
            )}
            {onChangeConditionFilter && (
              <select
                value={conditionFilter}
                onChange={(e) => onChangeConditionFilter(e.target.value)}
                aria-label="Filter kondisi"
                className="min-h-[38px] rounded-xl border-2 border-[#111111] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111111] outline-none"
              >
                <option value="">Semua Kondisi</option>
                <option value="Bersih & Siap Pakai">Bersih &amp; Siap Pakai</option>
                <option value="Bagus & Layak Pakai">Bagus &amp; Layak Pakai</option>
                <option value="Butuh Perbaikan Ringan">Butuh Perbaikan Ringan</option>
              </select>
            )}
            {onChangeAvailabilityFilter && (
              <select
                value={availabilityFilter}
                onChange={(e) => onChangeAvailabilityFilter(e.target.value as 'available' | 'all')}
                aria-label="Filter ketersediaan"
                className="min-h-[38px] rounded-xl border-2 border-[#111111] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111111] outline-none"
              >
                <option value="available">Tersedia</option>
                <option value="all">Semua Status</option>
              </select>
            )}
            <select
              value={sortMode}
              onChange={(e) => onChangeSort(e.target.value)}
              aria-label="Urutkan"
              className="min-h-[38px] rounded-xl border-2 border-[#111111] bg-white px-2.5 py-1.5 text-xs font-bold text-[#111111] outline-none"
            >
              <option value="newest">Terbaru</option>
              <option value="free_first">Gratis dulu</option>
              <option value="price_asc">Harga terendah</option>
              <option value="qty_desc">Jumlah terbanyak</option>
              <option value="name">Nama A–Z</option>
            </select>
          </div>
        </div>

        {loading ? (
          <SecondLifeInlineLoader variant="search" />
        ) : filteredRecommendations.length === 0 ? (
          <div className="sketch-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center">
            <EmptyBoxMascot className="h-20 w-20" />
            <h3 className="text-xl font-extrabold text-[#111111]">
              Belum ada material yang cocok
            </h3>
            <p className="max-w-md text-sm font-medium text-[#4D4D46]">
              Coba ganti kata kunci, pilih filter &ldquo;Semua&rdquo;, atau jadilah yang pertama membagikan material di wilayahmu.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onOpenTab('materials')}
                className="sketch-btn min-h-[42px] rounded-xl bg-[#00DCC4] px-4 py-2 text-xs font-extrabold text-[#111111]"
              >
                Tambah Material
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSearch('');
                  onChangeGroupFilter('SEMUA');
                  onChangeLocation('semua');
                  onChangePriceFilter?.('all');
                  onChangeConditionFilter?.('');
                  onChangeAvailabilityFilter?.('available');
                }}
                className="sketch-btn min-h-[42px] rounded-xl bg-white px-4 py-2 text-xs font-bold text-[#111111]"
              >
                Reset Pencarian
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filteredRecommendations.map((item) => (
                <SketchItemCard
                  key={item.id}
                  item={item}
                  reason={buildRecommendationReason(item, location)}
                  onOpenDetail={onOpenDetail}
                  onToggleSave={onToggleSave}
                  isSaved={savedIds.has(item.id)}
                />
              ))}
            </div>
            {hasMore && onLoadMore && (
              <div className="flex flex-col items-center gap-1 pt-2">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="sketch-btn min-h-[44px] rounded-xl bg-white px-6 py-2.5 text-sm font-bold text-[#111111] disabled:opacity-60"
                >
                  {loadingMore ? 'Memuat lebih banyak...' : 'Muat Lebih Banyak'}
                </button>
                {typeof totalCount === 'number' && (
                  <p className="text-xs font-medium text-[#4D4D46] tabular-nums">
                    Menampilkan {items.length} dari {totalCount} material
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Baru Saja Dilihat */}
      {recentlyViewedItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#00B5A1]" strokeWidth={2.3} />
              <h2 className="text-xl font-extrabold text-[#111111]">
                Recently Viewed
              </h2>
            </div>
            {onClearRecentlyViewed && (
              <button
                type="button"
                onClick={onClearRecentlyViewed}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#111111]/25 bg-white px-3 py-1 text-xs font-bold text-[#4D4D46] hover:border-[#F20B63] hover:text-[#F20B63]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus riwayat
              </button>
            )}
          </div>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {recentlyViewedItems.map((item) => (
              <SketchItemCard
                key={`recent-${item.id}`}
                item={item}
                onOpenDetail={onOpenDetail}
                onToggleSave={onToggleSave}
                isSaved={savedIds.has(item.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* G. MATERIAL RESCUE INSIGHT (100% Real PostgreSQL Data) */}
      <section className="sketch-card rounded-3xl bg-white p-6 sm:p-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[#111111]">
              Material Rescue Insight
            </h2>
            <p className="mt-0.5 text-sm font-medium text-[#4D4D46]">
              Ringkasan langsung dari database komunitas Samarinda &amp; Balikpapan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('overview')}
            className="text-xs font-bold text-[#008C7B] hover:underline"
          >
            Lihat Ringkasan Lengkap →
          </button>
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {insightMetrics.map((m) => (
            <div
              key={m.label}
              className="rounded-2xl border border-[#111111]/15 bg-[#F5F5F2] p-4"
            >
              <p className={`font-mono text-3xl font-bold tabular-nums ${m.accent}`}>
                {impactLoading ? '—' : m.value ?? 0}
              </p>
              <p className="mt-1.5 text-xs font-semibold leading-snug text-[#4D4D46]">
                {m.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* H. HOW IT WORKS */}
      <section className="space-y-5">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111111] sm:text-3xl">
            How It Works
          </h2>
          <p className="mt-0.5 text-sm font-medium text-[#4D4D46]">
            Alur kolaborasi manusia &amp; AI dari penemuan hingga pemanfaatan nyata.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {HOW_IT_WORKS_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="sketch-card-sm flex flex-col gap-2 rounded-2xl bg-white p-5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#F20B63]">
                    {step.num}
                  </span>
                  <Icon className="h-4 w-4 text-[#008C7B]" />
                </div>
                <h3 className="text-base font-extrabold text-[#111111]">
                  {step.title}
                </h3>
                <p className="text-xs font-medium leading-relaxed text-[#4D4D46]">
                  {step.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* I. RECENT ACTIVITY */}
      <section className="sketch-card rounded-3xl bg-white p-6 sm:p-8">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-[#111111]" />
            <h2 className="text-2xl font-extrabold tracking-tight text-[#111111]">
              Recent Activity
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('activity')}
            className="text-xs font-extrabold text-[#F20B63] hover:underline whitespace-nowrap"
          >
            View All →
          </button>
        </div>

        {activityLoading ? (
          <SecondLifeInlineLoader variant="dashboard" compact />
        ) : recentActivity.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#111111]/25 bg-[#F5F5F2] p-6 text-center">
            <p className="text-sm font-semibold text-[#4D4D46]">
              Belum ada aktivitas yang tercatat di akunmu.
            </p>
            <button
              type="button"
              onClick={() => onOpenTab('intelligence')}
              className="sketch-btn mt-3 min-h-[40px] rounded-xl bg-[#00DCC4] px-4 py-2 text-xs font-extrabold text-[#111111]"
            >
              Mulai Analisis Material
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#111111]/10">
            {recentActivity.map((log) => (
              <div
                key={log.id}
                className="flex flex-col justify-between gap-1 py-3 sm:flex-row sm:items-center sm:gap-4"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#111111]">
                    {getFriendlyAgentStepLabel(log.toolName)}
                  </p>
                  <p className="truncate text-xs font-medium text-[#4D4D46]">
                    {log.action}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-[#4D4D46] tabular-nums">
                  {formatDateTimeId(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
