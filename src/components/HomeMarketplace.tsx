import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Clock,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  fetchPublic,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import {
  formatLocationLabel,
  GENERATED_IMAGES,
  HOME_GROUP_FILTERS,
  normalizeLocation,
  type HomeGroupFilter,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { SketchItemCard } from './SketchItemCard.tsx';
import { ContextualSkeleton } from './SecondLifeLoader.tsx';
import { MaterialImpactEstimator } from './MaterialImpactEstimator.tsx';
import {
  CountUpNumber,
  ScrollReveal,
  StaggerGroup,
  StaggerItem,
} from './MotionPrimitives.tsx';
import { HomepageHero } from './home/HomepageHero.tsx';
import { EcosystemShowcase } from './home/EcosystemShowcase.tsx';
import {
  AiAgentShowcase,
  SmartMatchingFlow,
} from './home/AiIntelligenceSections.tsx';
import { KalimantanDiscoverySection } from './home/KalimantanDiscoverySection.tsx';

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

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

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
  if (item.listingGroup === 'FOOD') {
    const isCompost = item.category.toLowerCase().includes('kompos');
    parts.push(isCompost ? 'Dipisah khusus kompos' : 'Pangan layak dibagikan');
  } else if (item.listingGroup === 'SERVICE') {
    parts.push('Bantu perbaikan atau pengolahan');
  } else if (item.condition) {
    parts.push(`Kondisi ${item.condition.toLowerCase()}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Tersedia untuk dimanfaatkan kembali';
}

const BRAND_PILLARS = [
  {
    num: '01',
    key: 'CONNECT',
    title: 'Menghubungkan kebutuhan dan sumber daya.',
    desc: 'Mempertemukan pemilik material, penyedia layanan, dan pelaku usaha dalam satu jaringan yang terstruktur.',
  },
  {
    num: '02',
    key: 'MATCH',
    title: 'Membantu menemukan kecocokan melalui analisis cerdas.',
    desc: 'Menilai kesesuaian material, warna, kondisi, jumlah, dan jarak agar setiap pilihan lebih terarah.',
  },
  {
    num: '03',
    key: 'EMPOWER',
    title: 'Mendukung peluang dan pertumbuhan usaha.',
    desc: 'Membuka efisiensi penggunaan sumber daya dan mendorong kolaborasi usaha lokal di seluruh Indonesia.',
  },
] as const;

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
  conditionFilter = 'all',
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
  const prefersReduced = useReducedMotion();
  const isCompact =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(max-width: 639px)').matches);
  const [liveImpact, setLiveImpact] = useState<LiveImpactStats | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalCtaRef = useRef<HTMLElement>(null);

  const { scrollYProgress: ctaScroll } = useScroll({
    target: finalCtaRef,
    offset: ['start end', 'end start'],
  });
  const ctaBgY = useTransform(ctaScroll, [0, 1], ['-8%', '8%']);

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  useEffect(() => {
    let active = true;
    fetchPublic('/api/public/impact')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setLiveImpact({
          availableMaterials: Number(data.availableMaterials ?? 0),
          openNeeds: Number(data.openNeeds ?? 0),
          successfulMatches: Number(data.successfulMatches ?? 0),
          completedHandover: Number(data.completedHandover ?? 0),
          confirmedReuse: Number(data.confirmedReuse ?? 0),
        });
      })
      .catch(() => {
        // Keep null to avoid fabricating impact counts
      });
    return () => {
      active = false;
    };
  }, [session?.mode]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup errors
      }
    };
  }, []);

  const handleToggleVoice = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    try {
      setVoiceError(null);
      const rec = new Ctor();
      rec.lang = 'id-ID';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onChangeSearch(transcript);
          scrollToCatalog();
        }
      };
      rec.onerror = () => {
        setVoiceError('Suara belum terbaca jelas. Silakan coba lagi atau ketik langsung.');
        setListening(false);
      };
      rec.onend = () => setListening(false);
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setVoiceError('Fitur suara tidak dapat diaktifkan pada perangkat ini.');
      setListening(false);
    }
  };

  const scrollToCatalog = () => {
    document.getElementById('katalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollToEcosystem = () => {
    document.getElementById('ekosistem')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const categoryCounts = useMemo(() => {
    let ITEMS = 0;
    let FOOD = 0;
    let SERVICE = 0;
    for (const item of items) {
      if (item.listingGroup === 'FOOD') FOOD += 1;
      else if (item.listingGroup === 'SERVICE') SERVICE += 1;
      else ITEMS += 1;
    }
    return { ITEMS, FOOD, SERVICE };
  }, [items]);

  const hasActiveFilters =
    Boolean(searchQuery.trim()) ||
    groupFilter !== 'SEMUA' ||
    location !== 'semua' ||
    priceFilter !== 'all' ||
    availabilityFilter !== 'available' ||
    conditionFilter !== 'all';

  const handleResetFilters = () => {
    onChangeSearch('');
    onChangeGroupFilter('SEMUA');
    onChangeLocation('semua');
    onChangePriceFilter?.('all');
    onChangeAvailabilityFilter?.('available');
    onChangeConditionFilter?.('all');
    onChangeSort('newest');
  };

  return (
    <div className="w-full overflow-x-clip bg-[#F7FAF8] text-[#112A22] dark:bg-[#081A15] dark:text-[#EAF5F0]">
      {/* Sections 1 & 2 — Full-Bleed Cinematic Kalimantan Hero */}
      <HomepageHero
        items={items}
        location={location}
        onChangeLocation={onChangeLocation}
        searchQuery={searchQuery}
        onChangeSearch={onChangeSearch}
        onSubmitSearch={scrollToCatalog}
        onOpenScan={onOpenScan}
        onOpenAgent={onOpenAgent}
        onExploreEcosystem={scrollToEcosystem}
        listening={listening}
        onToggleVoice={handleToggleVoice}
        speechSupported={speechSupported}
        voiceError={voiceError}
        liveAvailableCount={liveImpact ? liveImpact.availableMaterials : null}
        liveMatchedCount={liveImpact ? liveImpact.successfulMatches : null}
      />

      {/* Section 3 — Introduction (Editorial Nature + Craft Activity) */}
      <section
        aria-labelledby="discover-story-heading"
        className="relative mx-auto w-full max-w-7xl px-4 py-12 sm:px-8 sm:py-20 lg:px-10 lg:py-28"
      >
        <div className="grid items-center gap-8 sm:gap-12 lg:grid-cols-12 lg:gap-16">
          {/* Asymmetric Paired Editorial Photography */}
          <ScrollReveal className="lg:col-span-6">
            <div className="relative grid grid-cols-12 items-end gap-4 sm:gap-5">
              <div className="col-span-8 overflow-hidden rounded-[26px] bg-[#E5EDE8] dark:bg-[#102920]">
                <div className="aspect-[3/4] w-full overflow-hidden">
                  <img
                    src={GENERATED_IMAGES.storyNature}
                    alt="Dedaunan hutan tropis Indonesia dengan embun pagi dan cahaya matahari lembut"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
              <div className="col-span-4 flex flex-col gap-4">
                <div className="overflow-hidden rounded-[20px] bg-[#E5EDE8] dark:bg-[#102920]">
                  <div className="aspect-[4/5] w-full overflow-hidden">
                    <img
                      src={GENERATED_IMAGES.linenBatik}
                      alt="Detail tekstur kain tenun dan linen alami siap diolah kembali"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
                <p className="text-[12px] leading-[1.55] text-[#557067] dark:text-[#96B5AA]">
                  Kekayaan alam Nusantara dan kreativitas usaha lokal dalam satu alur ekosistem.
                </p>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal delay={0.1} className="lg:col-span-6 lg:pl-4">
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              Pengantar Second Life
            </p>
            <h2
              id="discover-story-heading"
              className="mt-3 font-serif text-[clamp(2.25rem,4.4vw,3.9rem)] leading-[1.06] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
            >
              Beyond Resources.{' '}
              <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
                Creating New Possibilities.
              </span>
            </h2>
            <p className="mt-6 max-w-xl text-[16.5px] leading-[1.78] text-[#3B554C] dark:text-[#B4CEC5]">
              SECOND LIFE hadir untuk membantu UMKM menemukan potensi yang sering terlewat. Melalui teknologi dan konektivitas, sumber daya yang tersedia dapat dipertemukan dengan kebutuhan yang tepat di seluruh Indonesia.
            </p>

            <div className="mt-10 grid max-w-md grid-cols-2 gap-8 border-t border-[#064E3B]/12 pt-8 dark:border-[#A7F3D0]/14">
              <div>
                <p className="font-serif text-[26px] leading-tight text-[#0D261F] dark:text-[#EEF7F3]">
                  38 Provinsi
                </p>
                <p className="mt-1 text-[13px] text-[#557067] dark:text-[#95B4A9]">
                  Cakupan jaringan 514 kab./kota seluruh Indonesia
                </p>
              </div>
              <div>
                <p className="font-serif text-[26px] leading-tight text-[#0D261F] dark:text-[#EEF7F3]">
                  3 Kategori
                </p>
                <p className="mt-1 text-[13px] text-[#557067] dark:text-[#95B4A9]">
                  Textile, Organic, dan Service terintegrasi
                </p>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* Section 4 — AI Agent Intelligence Showcase */}
      <AiAgentShowcase onOpenAgent={onOpenAgent} />

      {/* Section 5 — Explore the Ecosystem (3 Distinct Editorial Spreads) */}
      <EcosystemShowcase onSelectGroup={onSelectGroup} counts={categoryCounts} />

      {/* Live Filterable Catalog — "Pilihan untuk Kamu" */}
      <section
        id="katalog"
        aria-labelledby="catalog-heading"
        className="relative mx-auto w-full max-w-7xl px-4 py-10 sm:px-8 sm:py-16 lg:px-10 lg:py-24"
      >
        <div className="flex flex-col justify-between gap-4 border-t border-[#064E3B]/12 pt-10 md:flex-row md:items-end md:gap-6 sm:pt-14 dark:border-[#A7F3D0]/14">
          <div>
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              Katalog aktif · Data langsung
            </p>
            <h2
              id="catalog-heading"
              className="mt-2.5 font-serif text-[clamp(2rem,3.6vw,2.95rem)] leading-[1.1] font-medium tracking-[-0.02em] text-[#0D261F] dark:text-[#EEF7F3]"
            >
              Pilihan untuk Kamu
            </h2>
          </div>
          <p className="text-[13.5px] text-[#4E695F] tabular-nums dark:text-[#A4C1B6]">
            {typeof totalCount === 'number'
              ? `Menampilkan ${items.length.toLocaleString('id-ID')} dari ${totalCount.toLocaleString('id-ID')} penawaran`
              : `${items.length.toLocaleString('id-ID')} penawaran ditampilkan`}
            {location !== 'semua' ? ` · ${formatLocationLabel(location)}` : ''}
          </p>
        </div>

        {/* Clean Interactive Filter Bar */}
        <div className="mt-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter kategori katalog">
            {HOME_GROUP_FILTERS.map((tab) => {
              const active = groupFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onChangeGroupFilter(tab.key)}
                  className={`min-h-[40px] rounded-full px-5 py-2 text-[13px] font-medium transition-all duration-200 ${
                    active
                      ? 'bg-[#0A3D30] text-white shadow-[0_8px_20px_rgba(10,61,48,0.16)] dark:bg-[#6EE7B7] dark:text-[#05231B]'
                      : 'border border-[#064E3B]/14 bg-white/75 text-[#1B3A30] hover:border-[#064E3B]/32 hover:bg-white dark:border-[#A7F3D0]/16 dark:bg-[#102920]/75 dark:text-[#DCEFE8]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={sortMode}
              onChange={(e) => onChangeSort(e.target.value)}
              aria-label="Urutkan hasil katalog"
              className="min-h-[40px] rounded-full border border-[#064E3B]/14 bg-white/85 px-4 py-2 text-[13px] font-medium text-[#163329] focus:outline-none dark:border-[#A7F3D0]/18 dark:bg-[#102920] dark:text-[#E7F4EF]"
            >
              <option value="newest">Terbaru</option>
              <option value="quantity_desc">Stok terbanyak</option>
              <option value="price_asc">Harga terendah</option>
              <option value="name_asc">Nama A–Z</option>
            </select>

            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border px-4 py-2 text-[13px] font-medium transition-colors ${
                showFilters
                  ? 'border-[#0A3D30] bg-[#E5F2EB] text-[#0A3D30] dark:border-[#6EE7B7] dark:bg-[#15382B] dark:text-[#6EE7B7]'
                  : 'border-[#064E3B]/14 bg-white/85 text-[#163329] hover:border-[#064E3B]/32 dark:border-[#A7F3D0]/18 dark:bg-[#102920] dark:text-[#E7F4EF]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filter lanjutan</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[40px] px-3 text-[12.5px] font-semibold text-[#0C6A50] underline underline-offset-4 hover:text-[#0A3D30] dark:text-[#6EE7B7]"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Advanced Filters */}
        {showFilters && (
          <div className="mt-4 grid gap-4 rounded-2xl border border-[#064E3B]/10 bg-white/75 p-4 backdrop-blur-xl sm:grid-cols-3 dark:border-[#A7F3D0]/14 dark:bg-[#0D231C]/80">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#466258] dark:text-[#A4C1B6]">
              <span>Harga</span>
              <select
                value={priceFilter}
                onChange={(e) => onChangePriceFilter?.(e.target.value as 'all' | 'paid')}
                className="rounded-xl border border-[#064E3B]/12 bg-[#F5F9F6] px-3 py-2 text-[13px] text-[#102A21] dark:border-[#A7F3D0]/16 dark:bg-[#112D24] dark:text-[#E7F4EF]"
              >
                <option value="all">Semua harga</option>
                <option value="paid">Dengan harga valid</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#466258] dark:text-[#A4C1B6]">
              <span>Ketersediaan</span>
              <select
                value={availabilityFilter}
                onChange={(e) => onChangeAvailabilityFilter?.(e.target.value as 'available' | 'all')}
                className="rounded-xl border border-[#064E3B]/12 bg-[#F5F9F6] px-3 py-2 text-[13px] text-[#102A21] dark:border-[#A7F3D0]/16 dark:bg-[#112D24] dark:text-[#E7F4EF]"
              >
                <option value="available">Tersedia saja</option>
                <option value="all">Semua status</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[#466258] dark:text-[#A4C1B6]">
              <span>Kondisi</span>
              <select
                value={conditionFilter}
                onChange={(e) => onChangeConditionFilter?.(e.target.value)}
                className="rounded-xl border border-[#064E3B]/12 bg-[#F5F9F6] px-3 py-2 text-[13px] text-[#102A21] dark:border-[#A7F3D0]/16 dark:bg-[#112D24] dark:text-[#E7F4EF]"
              >
                <option value="all">Semua kondisi</option>
                <option value="Sangat Baik">Sangat Baik</option>
                <option value="Baik">Baik</option>
                <option value="Cukup">Cukup</option>
                <option value="Masih Segar & Layak">Masih Segar &amp; Layak</option>
                <option value="Khusus Kompos">Khusus Kompos</option>
              </select>
            </label>
          </div>
        )}

        {/* Catalog Grid */}
        <div className="mt-8">
          {loading ? (
            <ContextualSkeleton variant="cards" count={6} />
          ) : items.length === 0 ? (
            <div className="rounded-[26px] border border-[#064E3B]/10 bg-white/75 px-6 py-16 text-center dark:border-[#A7F3D0]/14 dark:bg-[#0D231C]/72">
              <p className="font-serif text-[26px] text-[#0D261F] dark:text-[#EEF7F3]">
                Belum ada penawaran yang cocok.
              </p>
              <p className="mx-auto mt-2.5 max-w-md text-[14.5px] leading-[1.68] text-[#4F6B61] dark:text-[#A2BFB4]">
                Ubah kata kunci, perluas wilayah ke Seluruh Indonesia, atau minta bantuan AI Agent untuk mencari alternatif yang relevan.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="min-h-[44px] rounded-full border border-[#064E3B]/20 px-5 py-2 text-[13px] font-semibold text-[#0E2E24] transition-colors hover:bg-[#EAF3EE] dark:border-[#A7F3D0]/22 dark:text-[#E5F4EE]"
                  >
                    Tampilkan semua wilayah
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenAgent(searchQuery.trim() || undefined)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#0A3D30] px-6 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#0E513F] dark:bg-[#6EE7B7] dark:text-[#05231B]"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Cari dengan AI Agent</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <SketchItemCard
                    key={item.id}
                    item={item}
                    isSaved={savedIds.has(item.id)}
                    onOpenDetail={onOpenDetail}
                    onToggleSave={onToggleSave}
                    reason={buildRecommendationReason(item, location)}
                  />
                ))}
              </div>

              {hasMore && onLoadMore && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    onClick={onLoadMore}
                    disabled={loadingMore}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#064E3B]/22 bg-white px-7 py-2.5 text-[13.5px] font-semibold text-[#0A3D30] transition-all hover:border-[#0A3D30] hover:bg-[#EEF6F2] disabled:opacity-60 dark:border-[#A7F3D0]/24 dark:bg-[#102920] dark:text-[#6EE7B7]"
                  >
                    <span>{loadingMore ? 'Memuat lainnya...' : 'Muat lebih banyak'}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Recently Viewed */}
        {recentlyViewedItems.length > 0 && (
          <div className="mt-16 border-t border-[#064E3B]/10 pt-10 dark:border-[#A7F3D0]/12">
            <div className="mb-6 flex items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#0C6A50] dark:text-[#6EE7B7]" />
                <h3 className="font-serif text-[22px] text-[#0D261F] dark:text-[#EEF7F3]">
                  Terakhir Dilihat
                </h3>
              </div>
              {onClearRecentlyViewed && (
                <button
                  type="button"
                  onClick={onClearRecentlyViewed}
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#547066] transition-colors hover:text-[#9B2C2C] dark:text-[#96B5AA]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Hapus riwayat</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {recentlyViewedItems.slice(0, 4).map((item) => (
                <SketchItemCard
                  key={`recent-${item.id}`}
                  item={item}
                  isSaved={savedIds.has(item.id)}
                  onOpenDetail={onOpenDetail}
                  onToggleSave={onToggleSave}
                />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Section 6 — Smart Matching Deterministic Visual Flow */}
      <SmartMatchingFlow onOpenTab={onOpenTab} />

      {/* Section 7 — Discover Kalimantan Interactive 5-Province Map */}
      <KalimantanDiscoverySection
        activeLocation={location}
        onChangeLocation={onChangeLocation}
        onOpenTab={onOpenTab}
      />

      {/* Section 8 — Sustainability (Nature + Material Reuse + UMKM Activity) */}
      <section
        id="dampak"
        aria-labelledby="impact-heading"
        className="relative mx-auto w-full max-w-7xl px-4 py-12 sm:px-8 sm:py-20 lg:px-10 lg:py-28"
      >
        <div className="grid items-center gap-8 sm:gap-12 lg:grid-cols-12 lg:gap-14">
          <ScrollReveal className="lg:col-span-6">
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              Sustainability
            </p>
            <h2
              id="impact-heading"
              className="mt-3 font-serif text-[clamp(2.2rem,4.2vw,3.55rem)] leading-[1.07] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
            >
              Building Value Through{' '}
              <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
                Better Resource Use.
              </span>
            </h2>
            <p className="mt-5 max-w-lg text-[15.5px] leading-[1.74] text-[#435E55] dark:text-[#AAC6BC]">
              Pemanfaatan sumber daya secara lebih optimal membuka peluang untuk membangun ekosistem usaha yang efisien dan berkelanjutan.
            </p>
            <p className="mt-3.5 max-w-lg text-[13.5px] leading-[1.68] text-[#567168] dark:text-[#96B5AA]">
              Data di bawah merupakan catatan aktual dari aktivitas platform, terpisah dari simulasi estimasi perencanaan material.
            </p>

            {/* Live DB Actual Metrics */}
            <div className="mt-9 grid grid-cols-2 gap-x-8 gap-y-7 border-t border-[#064E3B]/12 pt-8 dark:border-[#A7F3D0]/14">
              <div>
                <p className="font-mono text-[clamp(1.85rem,2.9vw,2.5rem)] font-semibold leading-none text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                  {liveImpact ? <CountUpNumber value={liveImpact.availableMaterials} /> : '—'}
                </p>
                <p className="mt-2 text-[12.5px] text-[#526D63] dark:text-[#96B5AA]">
                  Material tersedia (aktual)
                </p>
              </div>
              <div>
                <p className="font-mono text-[clamp(1.85rem,2.9vw,2.5rem)] font-semibold leading-none text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                  {liveImpact ? <CountUpNumber value={liveImpact.openNeeds} /> : '—'}
                </p>
                <p className="mt-2 text-[12.5px] text-[#526D63] dark:text-[#96B5AA]">
                  Kebutuhan terbuka (aktual)
                </p>
              </div>
              <div>
                <p className="font-mono text-[clamp(1.85rem,2.9vw,2.5rem)] font-semibold leading-none text-[#0C6A50] tabular-nums dark:text-[#6EE7B7]">
                  {liveImpact ? <CountUpNumber value={liveImpact.successfulMatches} /> : '—'}
                </p>
                <p className="mt-2 text-[12.5px] text-[#526D63] dark:text-[#96B5AA]">
                  Kecocokan tercatat (aktual)
                </p>
              </div>
              <div>
                <p className="font-mono text-[clamp(1.85rem,2.9vw,2.5rem)] font-semibold leading-none text-[#0C6A50] tabular-nums dark:text-[#6EE7B7]">
                  {liveImpact ? <CountUpNumber value={liveImpact.confirmedReuse} /> : '—'}
                </p>
                <p className="mt-2 text-[12.5px] text-[#526D63] dark:text-[#96B5AA]">
                  Pemanfaatan terkonfirmasi
                </p>
              </div>
            </div>
          </ScrollReveal>

          {/* 3-Photo Editorial Storytelling: Nature + Material Reuse + UMKM Activity */}
          <ScrollReveal delay={0.1} className="lg:col-span-6">
            <div className="grid grid-cols-12 gap-4">
              <div className="col-span-7 overflow-hidden rounded-[24px] bg-[#E3EDE7] dark:bg-[#102920]">
                <div className="aspect-[4/5] h-full overflow-hidden">
                  <img
                    src={GENERATED_IMAGES.craftStudio}
                    alt="Aktivitas pengolahan ulang material di studio UMKM lokal"
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
              <div className="col-span-5 flex flex-col gap-4">
                <div className="overflow-hidden rounded-[20px] bg-[#E3EDE7] dark:bg-[#102920]">
                  <div className="aspect-[4/3] overflow-hidden">
                    <img
                      src={GENERATED_IMAGES.organicMoss}
                      alt="Lingkungan hutan hijau alami yang terjaga"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
                <div className="overflow-hidden rounded-[20px] bg-[#E3EDE7] dark:bg-[#102920]">
                  <div className="aspect-[4/3] overflow-hidden">
                    <img
                      src={GENERATED_IMAGES.cottonRemnants}
                      alt="Potongan kain katun bersih yang disiapkan untuk pemanfaatan ulang"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>

        {/* Interactive Material Impact Estimator (Clearly Labeled Estimasi) */}
        <ScrollReveal delay={0.12} className="mt-16">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-serif text-[24px] text-[#0D261F] dark:text-[#EEF7F3]">
              Simulasi Estimasi Dampak Material
            </h3>
            <span className="text-[12px] font-medium text-[#536E64] dark:text-[#96B5AA]">
              Perhitungan bersifat estimasi awal · terpisah dari data aktual
            </span>
          </div>
          <MaterialImpactEstimator />
        </ScrollReveal>
      </section>

      {/* Section 9 — About Second Life */}
      <section
        aria-labelledby="about-story-heading"
        className="relative border-t border-[#064E3B]/10 bg-[#F2F7F4] py-12 sm:py-20 lg:py-28 dark:border-[#A7F3D0]/12 dark:bg-[#0B201A]"
      >
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-8 lg:px-10">
          <ScrollReveal className="max-w-3xl">
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              Tentang Second Life
            </p>
            <h2
              id="about-story-heading"
              className="mt-3 font-serif text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.06] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
            >
              Technology with Purpose.{' '}
              <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
                Opportunities with Impact.
              </span>
            </h2>
            <p className="mt-5 text-[15.5px] leading-[1.72] text-[#3F5950] sm:mt-6 sm:text-[16.5px] sm:leading-[1.78] dark:text-[#AFC9BF]">
              SECOND LIFE merupakan platform digital yang memanfaatkan teknologi AI untuk mempertemukan kebutuhan UMKM dengan potensi material, produk, dan layanan dalam satu ekosistem yang saling terhubung.
            </p>
          </ScrollReveal>

          <StaggerGroup className="mt-10 grid gap-8 border-t border-[#064E3B]/12 pt-9 sm:mt-14 sm:gap-10 sm:pt-12 md:grid-cols-3 dark:border-[#A7F3D0]/14">
            {BRAND_PILLARS.map((pillar) => (
              <StaggerItem key={pillar.key} className="flex flex-col">
                <p className="text-[12.5px] font-semibold tracking-[0.08em] text-[#0C6A50] tabular-nums dark:text-[#6EE7B7]">
                  {pillar.num}. {pillar.key}
                </p>
                <h3 className="mt-4 font-serif text-[25px] leading-[1.2] font-medium text-[#0D261F] dark:text-[#EEF7F3]">
                  {pillar.title}
                </h3>
                <p className="mt-3 text-[14.5px] leading-[1.72] text-[#4B665D] dark:text-[#A4C1B6]">
                  {pillar.desc}
                </p>
              </StaggerItem>
            ))}
          </StaggerGroup>

          <div className="mt-12">
            <button
              type="button"
              onClick={() => onOpenTab('about')}
              className="group inline-flex min-h-[44px] items-center gap-2 border-b border-[#0A3D30] pb-1.5 text-[13.5px] font-semibold text-[#0A3D30] transition-colors hover:border-[#0C6A50] hover:text-[#0C6A50] dark:border-[#6EE7B7] dark:text-[#6EE7B7]"
            >
              <span>Pelajari selengkapnya tentang SECOND LIFE</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          </div>
        </div>
      </section>

      {/* Section 10 — Final CTA (Full-Bleed Misty Kalimantan River Valley) */}
      <section
        ref={finalCtaRef}
        aria-labelledby="final-cta-heading"
        className="relative flex min-h-[430px] w-full items-center overflow-hidden bg-[#0E2B22] sm:min-h-[600px]"
      >
        <motion.div
          style={prefersReduced || isCompact ? undefined : { y: ctaBgY }}
          className="pointer-events-none absolute -inset-y-12 inset-x-0"
        >
          <img
            src={GENERATED_IMAGES.finalCtaKalimantan}
            alt="Lembah sungai Kalimantan yang tenang dan berkabut di bawah cahaya sore keemasan"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center"
          />
        </motion.div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(10,32,25,0.28)_0%,rgba(10,32,25,0.46)_55%,rgba(8,26,21,0.72)_100%)]"
        />

        <div className="relative z-10 mx-auto w-full max-w-3xl px-4 py-14 text-center sm:px-8 sm:py-24">
          <div className="mx-auto rounded-[24px] border border-white/26 bg-[#09211A]/38 px-5 py-9 shadow-[0_28px_72px_rgba(4,22,16,0.28)] backdrop-blur-xl sm:rounded-[30px] sm:px-14 sm:py-16">
            <h2
              id="final-cta-heading"
              className="font-serif text-[clamp(2.1rem,5vw,4.1rem)] leading-[1.06] font-medium tracking-[-0.02em] text-white [text-wrap:balance]"
            >
              Discover{' '}
              <span className="italic font-normal text-[#DCF6E8]">
                What&apos;s Possible.
              </span>
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[14.5px] leading-[1.68] text-[#EDF7F3]/94 sm:mt-5 sm:text-[17px] sm:leading-[1.72]">
              Mulai jelajahi sumber daya dan temukan peluang yang sesuai dengan kebutuhanmu bersama SECOND LIFE.
            </p>
            <div className="mt-7 flex justify-center sm:mt-9">
              <button
                type="button"
                onClick={() => onOpenAgent()}
                className="group inline-flex min-h-[48px] items-center gap-2.5 whitespace-nowrap rounded-full bg-white px-7 py-2.5 text-[13.5px] font-semibold text-[#0A3125] shadow-[0_14px_34px_rgba(4,26,19,0.28)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#ECF8F2] sm:min-h-[50px] sm:px-8 sm:py-3 sm:text-[14px]"
              >
                <Sparkles className="h-4 w-4 text-[#0C6A50]" />
                <span>Mulai dengan AI Agent</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 11 — Premium Editorial Footer */}
      <footer className="border-t border-[#064E3B]/10 bg-[#0A221B] text-[#E6F3EE]">
        <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-8 sm:py-16 lg:px-10">
          <div className="grid gap-12 lg:grid-cols-12">
            {/* Brand Column */}
            <div className="lg:col-span-5">
              <div className="inline-flex rounded-2xl bg-[#F4F8F5] px-4 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
                <BrandLogo
                  variant="horizontal"
                  sizeClass="h-9 w-9"
                  wordmarkHeightClass="h-[22px]"
                  tone="eco"
                />
              </div>
              <p className="mt-5 font-serif text-[22px] italic text-[#D1FAE5]">
                Live. Explore. Be Yourself.
              </p>
              <p className="mt-4 max-w-sm text-[13.5px] leading-[1.72] text-[#A8C6BB]">
                Platform ekosistem berkelanjutan berbasis AI yang menghubungkan material, produk organik, dan keahlian lokal di seluruh Indonesia.
              </p>
            </div>

            {/* Navigation Columns */}
            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
              <div>
                <p className="text-[12px] font-semibold text-[#6EE7B7]">
                  Navigasi
                </p>
                <ul className="mt-4 space-y-3 text-[13.5px] text-[#C8E0D6]">
                  <li>
                    <button
                      type="button"
                      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                      className="transition-colors hover:text-white"
                    >
                      Home
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('about')}
                      className="transition-colors hover:text-white"
                    >
                      About
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenAgent()}
                      className="transition-colors hover:text-white"
                    >
                      AI Agent
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('map')}
                      className="transition-colors hover:text-white"
                    >
                      Peta Indonesia
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-[12px] font-semibold text-[#6EE7B7]">
                  Explore
                </p>
                <ul className="mt-4 space-y-3 text-[13.5px] text-[#C8E0D6]">
                  <li>
                    <button
                      type="button"
                      onClick={() => onSelectGroup('ITEMS')}
                      className="transition-colors hover:text-white"
                    >
                      Textile
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onSelectGroup('FOOD')}
                      className="transition-colors hover:text-white"
                    >
                      Organic
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onSelectGroup('SERVICE')}
                      className="transition-colors hover:text-white"
                    >
                      Service
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('compatibility')}
                      className="transition-colors hover:text-white"
                    >
                      Compatibility Check
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-[12px] font-semibold text-[#6EE7B7]">
                  Platform
                </p>
                <ul className="mt-4 space-y-3 text-[13.5px] text-[#C8E0D6]">
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('intelligence')}
                      className="transition-colors hover:text-white"
                    >
                      Pusat Analisis
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('faq')}
                      className="transition-colors hover:text-white"
                    >
                      FAQ &amp; Panduan
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('terms')}
                      className="transition-colors hover:text-white"
                    >
                      Syarat &amp; Ketentuan
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenTab('privacy')}
                      className="transition-colors hover:text-white"
                    >
                      Kebijakan Privasi
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-14 flex flex-col items-start justify-between gap-3 border-t border-white/12 pt-7 text-[12px] text-[#8FB0A5] sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} Second Life. Seluruh hak dilindungi.</p>
            <p>Ekosistem AI &amp; keberlanjutan di Indonesia.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
