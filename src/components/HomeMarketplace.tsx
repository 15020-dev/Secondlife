import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  ChevronDown,
  Clock,
  Handshake,
  Leaf,
  MapPin,
  Mic,
  MicOff,
  Network,
  PackageCheck,
  Search,
  Shirt,
  Sparkles,
  Store,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import { motion } from 'framer-motion';
import {
  fetchWithAuth,
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
import { KALIMANTAN_PROVINCES } from '../shared/locationUtils.ts';
import {
  formatLocationLabel,
  GENERATED_IMAGES,
  HOME_GROUP_FILTERS,
  LOCATION_FILTER_OPTIONS,
  normalizeLocation,
  type HomeGroupFilter,
  type ListingGroup,
  type SupportedLocation,
} from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import { SketchItemCard } from './SketchItemCard.tsx';
import { SecondLifeInlineLoader } from './SecondLifeLoader.tsx';
import { MaterialImpactEstimator } from './MaterialImpactEstimator.tsx';
import {
  CountUpNumber,
  FloatingElement,
  ParallaxLayer,
  ScrollReveal,
  SL_EASE,
} from './MotionPrimitives.tsx';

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
  if (item.isFree) {
    parts.push('Gratis siap dimanfaatkan');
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

const MAIN_CATEGORIES: Array<{
  group: ListingGroup;
  title: string;
  subtitle: string;
  ctaLabel: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
  img: string;
  imgClass: string;
  overlay: string;
  arrowColor: string;
}> = [
  {
    group: 'ITEMS',
    title: 'Textile',
    subtitle: 'Temukan inspirasi tekstil, kain, dan produk fashion.',
    ctaLabel: 'Jelajahi Textile',
    icon: Shirt,
    img: GENERATED_IMAGES.catTextileDrape,
    imgClass: 'object-cover object-center',
    overlay:
      'linear-gradient(180deg, rgba(40,122,112,0.5) 0%, rgba(23,103,95,0.88) 100%)',
    arrowColor: 'text-[#17675F]',
  },
  {
    group: 'FOOD',
    title: 'Organic',
    subtitle: 'Jelajahi produk alami untuk kehidupan yang lebih sehat.',
    ctaLabel: 'Jelajahi Organic',
    icon: Leaf,
    img: GENERATED_IMAGES.cardOrganic,
    imgClass: 'object-cover object-right',
    overlay:
      'linear-gradient(180deg, rgba(188,124,142,0.56) 0%, rgba(124,69,85,0.88) 100%)',
    arrowColor: 'text-[#7C4555]',
  },
  {
    group: 'SERVICE',
    title: 'Service',
    subtitle: 'Temukan layanan dan keahlian profesional di sekitarmu.',
    ctaLabel: 'Jelajahi Service',
    icon: Handshake,
    img: GENERATED_IMAGES.cardService,
    imgClass: 'object-cover object-[82%_center]',
    overlay:
      'linear-gradient(180deg, rgba(168,144,92,0.6) 0%, rgba(102,84,48,0.9) 100%)',
    arrowColor: 'text-[#5D4E2E]',
  },
];

const RECOMMENDATION_SLOTS: Array<{
  key: ListingGroup;
  label: string;
  title: string;
  description: string;
  prompt: string;
  icon: React.FC<{ className?: string }>;
  tint: string;
  accentText: string;
}> = [
  {
    key: 'ITEMS',
    label: 'Textile',
    title: 'Produk Textile Unggulan',
    description:
      'Belum ada listing tekstil aktif yang dipublikasikan. Tambahkan sisa kain atau material tenun agar terhubung dengan perajin lokal.',
    prompt: 'Carikan produk tekstil lokal.',
    icon: Shirt,
    tint: 'from-[#E8F6F3] to-[#DDF1EA]',
    accentText: 'text-[#17675F]',
  },
  {
    key: 'FOOD',
    label: 'Organic',
    title: 'Produk Organic Terkini',
    description:
      'Belum ada listing organik aktif di wilayah ini. Bagikan surplus pangan layak atau bahan organik yang sudah dipilah.',
    prompt: 'Temukan produk organik.',
    icon: Leaf,
    tint: 'from-[#FAF1F4] to-[#F3E1E7]',
    accentText: 'text-[#7C4555]',
  },
  {
    key: 'SERVICE',
    label: 'Service',
    title: 'Rekomendasi Layanan Lokal',
    description:
      'Belum ada layanan lokal yang terdaftar saat ini. Daftarkan jasa jahit, upcycling, perbaikan, atau pengangkutan di Samarinda.',
    prompt: 'Rekomendasikan layanan di Samarinda.',
    icon: Handshake,
    tint: 'from-[#FAF6EA] to-[#EFE8D2]',
    accentText: 'text-[#5D4E2E]',
  },
];

const ABOUT_PILLARS = [
  {
    number: '01',
    title: 'CONNECT',
    description:
      'Menghubungkan penyedia material, produk, dan layanan dengan individu maupun UMKM yang membutuhkannya.',
    icon: Network,
    accent: 'from-[#E8F6F3] to-[#DDF1EA]',
    iconColor: 'text-[#17675F]',
    numColor: 'text-[#287A70]',
  },
  {
    number: '02',
    title: 'MATCH',
    description:
      'Menggunakan teknologi AI untuk membantu menemukan pilihan yang sesuai berdasarkan kebutuhan, ketersediaan, dan tingkat kecocokan.',
    icon: Sparkles,
    accent: 'from-[#FAF6EA] to-[#EFE8D2]',
    iconColor: 'text-[#5D4E2E]',
    numColor: 'text-[#8A733E]',
  },
  {
    number: '03',
    title: 'EMPOWER',
    description:
      'Membantu UMKM menemukan sumber daya dan peluang yang mendukung aktivitas serta pengembangan usaha.',
    icon: TrendingUp,
    accent: 'from-[#FAF1F4] to-[#F3E1E7]',
    iconColor: 'text-[#7C4555]',
    numColor: 'text-[#9A586C]',
  },
] as const;

const BENEFIT_ITEMS = [
  {
    title: 'Bagi UMKM',
    description:
      'Membantu menemukan material dan sumber daya yang sesuai dengan kebutuhan usaha.',
    icon: Store,
  },
  {
    title: 'Bagi Penyedia',
    description:
      'Membuka peluang agar material, produk, dan layanan yang tersedia dapat menjangkau lebih banyak pengguna.',
    icon: PackageCheck,
  },
  {
    title: 'Bagi Lingkungan',
    description:
      'Mendorong pemanfaatan material secara lebih optimal dan mengurangi potensi sumber daya terbuang.',
    icon: Leaf,
  },
  {
    title: 'Bagi Masyarakat',
    description:
      'Mempermudah akses terhadap produk, material, dan layanan dalam satu ekosistem digital.',
    icon: Users,
  },
] as const;

export function HomeMarketplace({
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
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recommendedRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    setImpactLoading(true);
    fetchWithAuth('/api/public/impact')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setImpact({
          availableMaterials: Number(
            data.availableMaterials ?? data.totalMaterialsRegistered ?? 0,
          ),
          openNeeds: Number(data.openNeeds ?? 0),
          successfulMatches: Number(data.successfulMatches ?? 0),
          completedHandover: Number(data.completedHandover ?? 0),
          confirmedReuse: Number(
            data.confirmedReuse ?? data.completedRescues ?? 0,
          ),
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
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const handleToggleVoiceSearch = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = 'id-ID';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          onChangeSearch(transcript);
          recommendedRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const defaultTerms = [
      'Kain tenun',
      'Kain katun',
      'Produk organik',
      'Jasa jahit',
      'Upcycling',
      'Peluang usaha',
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
    if (!location || location === 'semua' || location === 'all_kalimantan') {
      return items;
    }
    if (/^6[1-5]$/.test(location)) {
      return items.filter((item) => item.provinceId === location);
    }
    if (/^6[1-5]\.\d{2}$/.test(location)) {
      return items.filter((item) => item.regencyId === location);
    }
    return items.filter(
      (item) => normalizeLocation(item.location) === normalizeLocation(location),
    );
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
          const hay =
            `${item.name} ${item.category} ${item.materialType} ${item.description} ${item.ownerName} ${formatLocationLabel(item.location)}`.toLowerCase();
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

  const selectedLocationValue = location === 'semua' ? '64.72' : location;
  const locationSelectHasCurrent = LOCATION_FILTER_OPTIONS.some(
    (opt) => opt.value === selectedLocationValue,
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    recommendedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const hasAnyActiveFilter =
    Boolean(searchQuery.trim()) ||
    groupFilter !== 'SEMUA' ||
    priceFilter !== 'all' ||
    Boolean(conditionFilter);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-12 pb-12 sm:space-y-16">
      {/* 1. SIGNATURE HERO SECTION — Luxury Futuristic Nature + Subtle Parallax & Stagger */}
      <div className="relative">
        <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-b from-[#E8F6F3] to-[#17675F] shadow-[0_24px_60px_rgba(23,103,95,0.16)] sm:rounded-[34px]">
          <ParallaxLayer offset={24} className="absolute inset-0">
            <img
              src={GENERATED_IMAGES.heroEcoCity}
              alt="Lanskap kota berkelanjutan Kalimantan dengan pegunungan hijau, sungai jernih, dan arsitektur masa depan"
              referrerPolicy="no-referrer"
              className="h-[116%] w-full -translate-y-[8%] object-cover object-[center_42%]"
            />
          </ParallaxLayer>

          {/* Soft luminous scrims for crisp WCAG AA contrast */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/88 via-[#E8F6F3]/62 to-[#133A35]/76"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_24%,rgba(255,255,255,0.86)_0%,rgba(255,255,255,0.3)_52%,transparent_78%)]"
          />

          {/* Subtle organic floating accent leaf */}
          <FloatingElement
            amplitude={7}
            duration={6.5}
            className="pointer-events-none absolute top-10 right-10 hidden opacity-35 lg:block"
          >
            <Leaf className="h-12 w-12 text-[#17675F]" strokeWidth={1.2} />
          </FloatingElement>

          {/* Centered Editorial Hero with staggered motion entrance */}
          <div className="relative z-10 flex flex-col items-center px-5 pt-11 pb-16 text-center sm:px-10 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: SL_EASE }}
              className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-[#17675F] uppercase sm:text-xs"
            >
              <span className="h-px w-6 bg-[#17675F]/35 sm:w-10" aria-hidden="true" />
              <span>Second Life</span>
              <span aria-hidden="true">·</span>
              <span className="tracking-normal normal-case italic text-[#287A70]">
                Live. Explore. Be Yourself.
              </span>
              <span className="h-px w-6 bg-[#17675F]/35 sm:w-10" aria-hidden="true" />
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.08, ease: SL_EASE }}
              className="font-heading mt-4 max-w-4xl text-[30px] font-bold leading-[1.1] tracking-[-0.025em] text-[#133A35] sm:text-[46px] lg:text-[58px] [text-wrap:balance]"
            >
              Temukan Potensi Baru.{' '}
              <span
                className="font-semibold italic text-[#17675F]"
                style={{ fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.08em' }}
              >
                Hubungkan Setiap Peluang.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.16, ease: SL_EASE }}
              className="mt-4 max-w-2xl text-sm font-medium leading-relaxed text-[#1F4A44] sm:text-base lg:text-[17px]"
            >
              Platform cerdas yang menghubungkan kebutuhan UMKM dengan material, produk, dan layanan melalui teknologi AI dan ekosistem berkelanjutan.
            </motion.p>

            {/* Primary & Secondary Hero CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.25, ease: SL_EASE }}
              className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:gap-4"
            >
              <button
                type="button"
                onClick={() => onOpenAgent()}
                className="sl-ai-cta-btn group inline-flex min-h-[50px] shrink-0 items-center justify-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white whitespace-nowrap transition-transform duration-200 hover:-translate-y-0.5"
              >
                <Sparkles
                  className="h-4 w-4 text-[#DDF1EA] transition-transform duration-200 group-hover:rotate-12"
                  aria-hidden="true"
                />
                <span>Mulai dengan AI Agent</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </button>

              <a
                href="#teknologi-second-life"
                className="inline-flex min-h-[50px] shrink-0 items-center justify-center gap-2 rounded-full border border-[#17675F]/22 bg-white/88 px-7 py-3 text-sm font-semibold text-[#17675F] shadow-sm backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white whitespace-nowrap"
              >
                <span>Jelajahi Fitur</span>
              </a>
            </motion.div>
          </div>
        </section>

        {/* 2. SMART SEARCH PILL */}
        <form
          onSubmit={handleSearchSubmit}
          className="relative z-20 mx-auto -mt-6 w-[95%] max-w-4xl sm:-mt-7"
        >
          <div className="sl-glass-pill flex items-center gap-1.5 rounded-full p-1.5 pl-3 sm:gap-2.5 sm:p-2 sm:pl-5">
            {/* Compact Location Selector */}
            <label className="flex shrink-0 items-center gap-1 border-r border-[#17675F]/14 pr-2 sm:gap-1.5 sm:pr-3.5">
              <MapPin className="h-4 w-4 shrink-0 text-[#17675F]" aria-hidden="true" />
              <span className="sr-only">Pilih lokasi wilayah</span>
              <select
                value={locationSelectHasCurrent ? selectedLocationValue : 'semua'}
                onChange={(e) =>
                  onChangeLocation(e.target.value as SupportedLocation | 'semua')
                }
                aria-label="Pilih lokasi wilayah"
                className="max-w-[78px] cursor-pointer appearance-none bg-transparent pr-0.5 text-xs font-bold text-[#17675F] outline-none sm:max-w-[136px] sm:text-sm"
              >
                {LOCATION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value === '64.72' ? 'Samarinda' : opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="hidden h-3.5 w-3.5 shrink-0 text-[#4B635E] sm:block"
                aria-hidden="true"
              />
            </label>

            {/* Search Input */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
              <Search
                className="hidden h-4 w-4 shrink-0 text-[#4B635E] sm:block"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Cari produk, layanan, atau peluang..."
                aria-label="Cari produk, layanan, atau peluang"
                className="w-full min-w-0 bg-transparent text-xs font-medium text-[#133A35] placeholder:text-[#5B726D] outline-none sm:text-sm"
              />
            </div>

            {voiceSupported && (
              <button
                type="button"
                onClick={handleToggleVoiceSearch}
                aria-label={
                  isListening ? 'Hentikan pencarian suara' : 'Cari dengan suara'
                }
                title={isListening ? 'Mendengarkan...' : 'Pencarian suara'}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
                  isListening
                    ? 'bg-[#D12C4A] text-white'
                    : 'bg-[#E8F6F3] text-[#17675F] hover:bg-[#A5DCD0]'
                }`}
              >
                {isListening ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenScan}
              aria-label="Cari dengan foto material"
              title="Pencarian gambar & analisis material"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8F6F3] text-[#17675F] transition-colors hover:bg-[#A5DCD0] sm:h-10 sm:w-10"
            >
              <Camera className="h-4 w-4" />
            </button>

            <button
              type="submit"
              aria-label="Cari"
              className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-3.5 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105 sm:h-10 sm:px-5 sm:text-sm"
            >
              <Search className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">Cari</span>
            </button>
          </div>

          {/* Smart Search Suggestions Dropdown */}
          {searchFocused && (
            <div className="sl-glass-card sl-dropdown-in absolute right-0 left-0 mt-2.5 overflow-hidden rounded-2xl bg-white/97 p-3.5 shadow-xl ring-1 ring-[#17675F]/10">
              <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-semibold text-[#4B635E]">
                  Saran pencarian cepat
                </p>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSearchFocused(false);
                    onOpenAgent(
                      searchQuery.trim() ||
                        'Bantu saya menemukan produk, layanan, atau peluang yang tepat.',
                    );
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#287A70] hover:text-[#17675F]"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Tanya AI
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {searchSuggestions.map((term) => (
                  <button
                    key={term}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onChangeSearch(term);
                      setSearchFocused(false);
                      recommendedRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    }}
                    className="rounded-full bg-[#E8F6F3] px-3.5 py-1.5 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#17675F] hover:text-white"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>

      {/* 3. AI AGENT INTRODUCTION — Editorial Asymmetric Split */}
      <ScrollReveal>
        <section
          aria-label="Pengenalan AI Agent Second Life"
          className="grid gap-6 overflow-hidden rounded-[28px] border border-[#17675F]/12 bg-white p-6 shadow-[0_14px_40px_rgba(23,103,95,0.05)] sm:p-9 lg:grid-cols-12 lg:items-center"
        >
          <div className="space-y-4 lg:col-span-7">
            <p className="text-xs font-semibold text-[#287A70]">
              Second Life AI Agent
            </p>
            <h2 className="font-heading text-2xl font-bold leading-tight tracking-tight text-[#133A35] sm:text-3xl [text-wrap:balance]">
              Asisten Cerdas untuk Kebutuhanmu.
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-[#4B635E] sm:text-[15px]">
              Cukup sampaikan kebutuhanmu. AI Agent membantu mencari, membandingkan, dan merekomendasikan pilihan yang relevan langsung dari ketersediaan database nyata tanpa mengarang stok atau harga.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onOpenAgent('Saya membutuhkan kain katun warna putih sebanyak 20 meter di Kalimantan Timur.')}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#17675F] px-6 py-2.5 text-sm font-semibold text-white transition-all hover:bg-[#287A70]"
              >
                <Sparkles className="h-4 w-4 text-[#DDF1EA]" aria-hidden="true" />
                Coba Contoh Pertanyaan
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('agent')}
                className="text-sm font-semibold text-[#17675F] underline-offset-4 hover:underline"
              >
                Buka Workspace Penuh
              </button>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl bg-[#F4FAF8] p-5 lg:col-span-5">
            <p className="text-xs font-semibold text-[#17675F]">Contoh Permintaan Pengguna</p>
            <p className="text-sm leading-relaxed font-medium text-[#133A35]">
              “Saya membutuhkan kain katun warna putih sebanyak 20 meter di Kalimantan Timur.”
            </p>
            <div className="border-t border-[#17675F]/12 pt-3 text-xs leading-relaxed text-[#4B635E]">
              <span>Material: Kain katun</span>
              <span aria-hidden="true"> · </span>
              <span>Warna: Putih</span>
              <span aria-hidden="true"> · </span>
              <span>Jumlah: 20 meter</span>
              <span aria-hidden="true"> · </span>
              <span>Wilayah: Kalimantan Timur</span>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* 4. MAIN TECHNOLOGY FEATURES — Asymmetric Editorial Bento Grid */}
      <ScrollReveal>
        <section id="teknologi-second-life" className="scroll-mt-24 space-y-5">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold text-[#287A70]">Teknologi Utama</p>
              <h2 className="font-heading mt-1 text-2xl font-bold tracking-tight text-[#133A35] sm:text-3xl">
                Kecerdasan yang Dapat Diverifikasi.
              </h2>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-[#4B635E] sm:text-right sm:text-sm">
              Setiap rekomendasi dihitung dengan rumus transparan dan data aktual di server.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <button
              type="button"
              onClick={() => onOpenTab('compatibility')}
              className="group flex flex-col justify-between gap-6 rounded-[26px] border border-[#17675F]/14 bg-gradient-to-br from-[#17675F] to-[#287A70] p-7 text-left text-white transition-transform duration-200 hover:-translate-y-1 lg:col-span-7"
            >
              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-[#DDF1EA]">
                  01. Compatibility Score
                </span>
                <h3 className="font-heading text-xl font-bold leading-snug sm:text-2xl">
                  Temukan Kecocokan Material dengan Lebih Akurat.
                </h3>
                <p className="max-w-lg text-sm leading-relaxed text-white/88">
                  Bobot deterministik Jenis 30%, Warna 25%, Kondisi 20%, dan Stok 25%. Data yang belum tersedia tidak pernah diberi skor 100 otomatis.
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-white/18 pt-4 text-xs font-semibold">
                <span className="tabular-nums text-[#DDF1EA]">Skor 0–100 · Rincian per komponen</span>
                <span className="inline-flex items-center gap-1 transition-transform duration-200 group-hover:translate-x-1">
                  Hitung Skor <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="group flex flex-col justify-between gap-6 rounded-[26px] border border-[#17675F]/12 bg-[#F6F3E9] p-7 text-left transition-transform duration-200 hover:-translate-y-1 lg:col-span-5"
            >
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#315D4D]">
                  02. Smart Distance
                </span>
                <h3 className="font-heading text-xl font-bold text-[#133A35]">
                  Estimasi Jarak Lintas Kalimantan.
                </h3>
                <p className="text-xs leading-relaxed text-[#4B635E] sm:text-sm">
                  Dihitung memakai rumus Haversine dengan label sumber koordinat yang jujur — bukan klaim jarak jalan tempuh.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17675F] transition-transform duration-200 group-hover:translate-x-1">
                Buka Peta &amp; Direktori <ArrowRight className="h-4 w-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenTab('intelligence')}
              className="group flex flex-col justify-between gap-5 rounded-[26px] border border-[#17675F]/12 bg-white p-7 text-left transition-transform duration-200 hover:-translate-y-1 lg:col-span-6"
            >
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#287A70]">
                  03. Smart Alternatives &amp; Sorting
                </span>
                <h3 className="font-heading text-lg font-bold text-[#133A35] sm:text-xl">
                  Alternatif Cerdas Saat Stok Terbatas.
                </h3>
                <p className="text-xs leading-relaxed text-[#4B635E] sm:text-sm">
                  Menemukan substitusi relevan berdasarkan keluarga fungsi material, warna berdekatan, kondisi, dan lokasi — dengan penjelasan perbedaan yang jujur.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17675F] transition-transform duration-200 group-hover:translate-x-1">
                Buka Analisis Material <ArrowRight className="h-4 w-4" />
              </span>
            </button>

            <a
              href="#impact-estimator-section"
              className="group flex flex-col justify-between gap-5 rounded-[26px] border border-[#17675F]/12 bg-[#E8F6F3] p-7 text-left transition-transform duration-200 hover:-translate-y-1 lg:col-span-6"
            >
              <div className="space-y-2">
                <span className="text-xs font-semibold text-[#17675F]">
                  04. Material Impact Estimator
                </span>
                <h3 className="font-heading text-lg font-bold text-[#133A35] sm:text-xl">
                  Estimasi Transparan vs Dampak Aktual.
                </h3>
                <p className="text-xs leading-relaxed text-[#3B524E] sm:text-sm">
                  Menghitung kisaran konservatif pengurangan material terbuang sekaligus memisahkannya dari angka pemanfaatan yang sudah terkonfirmasi di database.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17675F] transition-transform duration-200 group-hover:translate-x-1">
                Hitung Estimasi <ArrowRight className="h-4 w-4" />
              </span>
            </a>
          </div>
        </section>
      </ScrollReveal>

      {/* 5. EKSPLORASI KATEGORI — Compact Rows on Mobile, Balanced 3-Col Cards on Desktop */}
      <section aria-label="Kategori utama" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-heading text-xl font-bold tracking-tight text-[#17675F] sm:text-2xl">
              Eksplorasi Kategori
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
              Tiga pilar utama ekosistem berkelanjutan di Samarinda &amp; Kalimantan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('category')}
            className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F] sm:inline-flex"
          >
            Lihat Semua
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-5">
          {MAIN_CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.group}
                type="button"
                onClick={() => onSelectGroup(cat.group)}
                className="group relative flex h-[92px] w-full items-center justify-between gap-3.5 overflow-hidden rounded-[22px] px-4 text-left text-white shadow-[0_12px_28px_rgba(23,103,95,0.1)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_20px_40px_rgba(23,103,95,0.18)] sm:h-auto sm:aspect-[16/11] sm:flex-col sm:items-start sm:justify-between sm:rounded-[26px] sm:p-6"
              >
                <img
                  src={cat.img}
                  alt={`${cat.title} — ${cat.subtitle}`}
                  referrerPolicy="no-referrer"
                  className={`absolute inset-0 h-full w-full transition-transform duration-500 group-hover:scale-105 ${cat.imgClass}`}
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{ background: cat.overlay }}
                />

                <div className="relative z-10 flex min-w-0 items-center gap-3.5 sm:w-full sm:flex-col sm:items-start sm:gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm sm:h-12 sm:w-12">
                    <Icon className="h-5 w-5 text-white sm:h-6 sm:w-6" strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-heading text-lg font-bold leading-tight tracking-tight sm:text-2xl">
                      {cat.title}
                    </h3>
                    <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-white/92 sm:text-[13px]">
                      {cat.subtitle}
                    </p>
                  </div>
                </div>

                <div className="relative z-10 flex shrink-0 items-center sm:w-full sm:justify-between sm:pt-3">
                  <span className="hidden text-xs font-semibold text-white/95 sm:inline">
                    {cat.ctaLabel}
                  </span>
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 group-hover:translate-x-1 ${cat.arrowColor}`}
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. PILIHAN UNTUK KAMU — Data Nyata Tanpa Duplikasi Kategori */}
      <section ref={recommendedRef} className="scroll-mt-20 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-heading text-xl font-bold tracking-tight text-[#17675F] sm:text-2xl">
              Pilihan untuk Kamu
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
              Temukan produk dan layanan yang relevan dengan kebutuhanmu.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenTab('compatibility')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-gradient-to-r from-[#17675F] to-[#287A70] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-105"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#DDF1EA]" aria-hidden="true" />
              Find Your Material Match
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#DDF1EA] px-4 py-1.5 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#A5DCD0]"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Peta &amp; Direktori
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('intelligence')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/15 transition-colors hover:bg-[#F6F3E9]"
            >
              <Bot className="h-3.5 w-3.5 text-[#287A70]" aria-hidden="true" />
              Analisis Material AI
            </button>
          </div>
        </div>

        {/* Filter Tabs + Sort Controls */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div
            className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-white/85 p-1 ring-1 ring-[#17675F]/10"
            role="tablist"
            aria-label="Filter pilihan untuk kamu"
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
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? 'bg-[#17675F] text-white shadow-sm'
                      : 'text-[#4B635E] hover:bg-[#DDF1EA]/65 hover:text-[#17675F]'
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

          <div className="flex flex-wrap items-center gap-2">
            {onChangePriceFilter && (
              <select
                value={priceFilter}
                onChange={(e) =>
                  onChangePriceFilter(e.target.value as 'all' | 'free' | 'paid')
                }
                aria-label="Filter harga"
                className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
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
                className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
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
                onChange={(e) =>
                  onChangeAvailabilityFilter(e.target.value as 'available' | 'all')
                }
                aria-label="Filter ketersediaan"
                className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
              >
                <option value="available">Tersedia</option>
                <option value="all">Semua Status</option>
              </select>
            )}
            <select
              value={sortMode}
              onChange={(e) => onChangeSort(e.target.value)}
              aria-label="Urutkan"
              className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
            >
              <option value="newest">Terbaru</option>
              <option value="free_first">Gratis dulu</option>
              <option value="price_asc">Harga terendah</option>
              <option value="qty_desc">Jumlah terbanyak</option>
              <option value="name">Nama A–Z</option>
            </select>
          </div>
        </div>

        {/* Real DB Grid OR Honest Empty Preview (Zero Fake Data) */}
        {loading ? (
          <SecondLifeInlineLoader variant="search" />
        ) : filteredRecommendations.length > 0 ? (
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
              <div className="flex flex-col items-center gap-1.5 pt-2">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="min-h-[44px] rounded-full bg-white px-7 py-2.5 text-sm font-semibold text-[#17675F] ring-1 ring-[#17675F]/20 transition-all hover:bg-[#17675F] hover:text-white disabled:opacity-60"
                >
                  {loadingMore ? 'Memuat lainnya...' : 'Muat Listing Lainnya'}
                </button>
                {typeof totalCount === 'number' && (
                  <p className="text-xs font-medium text-[#4B635E] tabular-nums">
                    Menampilkan {items.length} dari {totalCount} listing
                  </p>
                )}
              </div>
            )}
          </div>
        ) : hasAnyActiveFilter ? (
          <div className="sl-glass-card flex flex-col items-center gap-3 rounded-3xl p-8 text-center">
            <h3 className="font-heading text-lg font-semibold text-[#17675F]">
              Belum ada listing yang sesuai filter ini
            </h3>
            <p className="max-w-md text-sm text-[#4B635E]">
              Coba atur ulang filter pencarian atau tanyakan langsung kepada Second Life AI untuk membantu mencari peluang di Kalimantan.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() =>
                  onOpenAgent(
                    searchQuery.trim() || 'Bantu saya menemukan peluang usaha.',
                  )
                }
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#17675F] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#287A70]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Tanya AI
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
                className="min-h-[42px] rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/20 hover:bg-[#DDF1EA]/50"
              >
                Reset Filter
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {RECOMMENDATION_SLOTS.map((slot) => {
              const Icon = slot.icon;
              return (
                <div
                  key={slot.key}
                  className="flex flex-col justify-between gap-5 rounded-[24px] border border-[#287A70]/12 bg-white p-5 shadow-[0_8px_24px_rgba(23,103,95,0.05)]"
                >
                  <div className="space-y-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ${slot.tint} ${slot.accentText}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <p className={`text-[11px] font-semibold ${slot.accentText}`}>
                        {slot.label} · Database langsung
                      </p>
                      <h3 className="font-heading text-base font-bold text-[#17675F]">
                        {slot.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#4B635E]">
                        {slot.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 border-t border-[#287A70]/10 pt-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenTab('materials')}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#17675F] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#287A70]"
                    >
                      Tambah Listing
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAgent(slot.prompt)}
                      className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F]"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Tanya AI
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Terakhir Dilihat (hanya tampil bila pengguna pernah membuka listing nyata) */}
      {recentlyViewedItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#287A70]" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-[#17675F]">
                Terakhir Dilihat
              </h2>
            </div>
            {onClearRecentlyViewed && (
              <button
                type="button"
                onClick={onClearRecentlyViewed}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-white px-3.5 py-1 text-xs font-semibold text-[#4B635E] ring-1 ring-[#17675F]/15 hover:text-[#D12C4A]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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

      {/* 4B. AI COMPATIBILITY SCORE SPOTLIGHT */}
      <section
        aria-label="AI Compatibility Score"
        className="relative overflow-hidden rounded-[26px] border border-[#287A70]/16 bg-gradient-to-br from-[#F4FAF8] via-white to-[#F6F3E9] p-6 shadow-[0_14px_38px_rgba(23,103,95,0.06)] sm:p-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-12 h-56 w-56 rounded-full bg-[#A5DCD0]/28 blur-3xl"
        />
        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-xl space-y-2.5">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#287A70] uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              AI Compatibility Score
            </p>
            <h2 className="font-heading text-xl font-bold tracking-tight text-[#17675F] sm:text-2xl">
              Find Your Material Match
            </h2>
            <p className="text-xs font-medium leading-relaxed text-[#4B635E] sm:text-sm">
              Temukan material yang sesuai dengan kebutuhan produksi bisnis kamu melalui pencocokan cerdas Second Life AI — dihitung transparan dari jenis, warna, kondisi, dan ketersediaan stok nyata.
            </p>
          </div>

          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <div className="grid grid-cols-4 gap-2 text-center">
              {[
                { label: 'Jenis', val: '30%' },
                { label: 'Warna', val: '25%' },
                { label: 'Kondisi', val: '20%' },
                { label: 'Stok', val: '25%' },
              ].map((m) => (
                <div
                  key={m.label}
                  className="rounded-xl border border-[#287A70]/12 bg-white/90 px-2.5 py-2"
                >
                  <p className="font-mono text-xs font-bold text-[#17675F] tabular-nums">
                    {m.val}
                  </p>
                  <p className="text-[10px] font-medium text-[#4B635E]">
                    {m.label}
                  </p>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onOpenTab('compatibility')}
              className="sl-ai-cta-btn inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-full px-6 py-2.5 text-xs font-semibold text-white whitespace-nowrap sm:text-sm"
            >
              Find My Best Match
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* 7. REGIONAL DISCOVERY — Seluruh Pulau Kalimantan (5 Provinsi) */}
      <ScrollReveal>
        <section
          aria-label="Jangkauan wilayah seluruh Kalimantan"
          className="rounded-[28px] border border-[#17675F]/12 bg-white p-6 shadow-[0_12px_32px_rgba(23,103,95,0.04)] sm:p-8"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-[#17675F]/10 pb-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold text-[#287A70]">Regional Discovery</p>
              <h2 className="font-heading mt-1 text-xl font-bold tracking-tight text-[#133A35] sm:text-2xl">
                Menjangkau 5 Provinsi Pulau Kalimantan.
              </h2>
              <p className="mt-1 text-xs font-medium text-[#4B635E] sm:text-sm">
                Pilih provinsi untuk menyaring katalog nyata dan direktori mitra di wilayahmu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#17675F] hover:text-[#287A70]"
            >
              Lihat Peta Kalimantan <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {KALIMANTAN_PROVINCES.map((prov) => {
              const active = location === prov.id;
              return (
                <button
                  key={prov.id}
                  type="button"
                  onClick={() => {
                    onChangeLocation(prov.id);
                    recommendedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className={`flex flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                    active
                      ? 'border-[#17675F] bg-[#17675F] text-white'
                      : 'border-[#17675F]/12 bg-[#F4FAF8] text-[#133A35] hover:border-[#287A70]/35 hover:bg-white'
                  }`}
                >
                  <span className={`text-[11px] font-semibold tabular-nums ${active ? 'text-[#DDF1EA]' : 'text-[#287A70]'}`}>
                    {prov.regencyCount} kab/kota
                  </span>
                  <span className="font-heading text-sm font-bold leading-snug">
                    {prov.name}
                  </span>
                  <span className={`text-[11px] ${active ? 'text-white/80' : 'text-[#4B635E]'}`}>
                    Ibu kota: {prov.capital}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* 8. ABOUT SECOND LIFE — Editorial Brand Identity, Purpose & 3 Pillars */}
      <section
        id="about-second-life"
        aria-label="About Second Life"
        className="relative overflow-hidden rounded-[28px] border border-[#287A70]/14 bg-gradient-to-br from-white via-[#F9FCFB] to-[#F6F3E9] p-6 shadow-[0_18px_48px_rgba(23,103,95,0.06)] sm:rounded-[34px] sm:p-10 lg:p-12"
      >
        {/* Subtle organic light accents */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[#A5DCD0]/22 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-20 h-64 w-64 rounded-full bg-[#E8DFC0]/35 blur-3xl"
        />

        <div className="relative z-10 space-y-10">
          {/* Top Editorial Split: Title + Purpose */}
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-10">
            <div className="space-y-4 lg:col-span-7">
              <div className="inline-flex items-center gap-2.5 text-[11px] font-bold tracking-[0.22em] text-[#287A70] uppercase">
                <span className="h-px w-7 bg-[#287A70]/45" aria-hidden="true" />
                <span>About Second Life</span>
              </div>

              <h2 className="font-heading text-2xl font-bold leading-[1.18] tracking-[-0.02em] text-[#133A35] sm:text-4xl [text-wrap:balance]">
                Memberikan Kehidupan Baru untuk{' '}
                <span
                  className="font-semibold italic text-[#17675F]"
                  style={{ fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.08em' }}
                >
                  Setiap Peluang.
                </span>
              </h2>

              <p className="max-w-2xl text-sm font-medium leading-relaxed text-[#3B524E] sm:text-[15px]">
                Second Life adalah platform digital berbasis teknologi yang menghubungkan kebutuhan UMKM dengan potensi material, produk, dan layanan melalui pendekatan yang lebih cerdas dan berkelanjutan.
              </p>
            </div>

            {/* Our Purpose inset panel */}
            <div className="rounded-[24px] border border-[#287A70]/12 bg-white/82 p-5 shadow-[0_8px_24px_rgba(23,103,95,0.04)] backdrop-blur-sm sm:p-6 lg:col-span-5">
              <h3 className="font-heading text-sm font-bold tracking-tight text-[#17675F] sm:text-base">
                Mengapa Second Life Hadir?
              </h3>
              <p className="mt-2 text-xs font-medium leading-relaxed text-[#4B635E] sm:text-[13px]">
                Kami hadir untuk menciptakan ekosistem yang menghubungkan sumber daya yang tersedia dengan kebutuhan masyarakat dan pelaku UMKM. Melalui teknologi dan kecerdasan buatan, Second Life membantu membuka peluang baru sekaligus mendorong pemanfaatan sumber daya secara lebih optimal.
              </p>
            </div>
          </div>

          {/* What We Do — 3 Premium Numbered Cards */}
          <div className="grid gap-4 md:grid-cols-3 md:gap-5">
            {ABOUT_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <article
                  key={pillar.number}
                  className="group relative flex flex-col justify-between gap-5 overflow-hidden rounded-[24px] border border-[#287A70]/12 bg-white/92 p-6 shadow-[0_10px_28px_rgba(23,103,95,0.05)] transition-all duration-300 hover:-translate-y-1 hover:border-[#287A70]/30 hover:shadow-[0_18px_38px_rgba(23,103,95,0.1)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br ${pillar.accent} ${pillar.iconColor} transition-transform duration-300 group-hover:scale-105`}
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.8} />
                    </span>
                    <span className={`font-mono text-xs font-bold tracking-[0.16em] ${pillar.numColor} tabular-nums`}>
                      {pillar.number}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-heading text-base font-bold tracking-[0.06em] text-[#17675F]">
                      {pillar.number} — {pillar.title}
                    </h3>
                    <p className="text-xs font-medium leading-relaxed text-[#4B635E] sm:text-[13px]">
                      {pillar.description}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. OUR BENEFITS — Lebih dari Sekadar Platform */}
      <section aria-label="Manfaat Second Life" className="space-y-5">
        <div className="flex flex-col justify-between gap-2 text-center sm:flex-row sm:items-end sm:text-left">
          <div>
            <p className="text-[11px] font-bold tracking-[0.2em] text-[#287A70] uppercase">
              Our Benefits
            </p>
            <h2 className="font-heading mt-1 text-xl font-bold tracking-tight text-[#17675F] sm:text-2xl">
              Lebih dari Sekadar Platform.
            </h2>
          </div>
          <p className="max-w-md text-xs font-medium text-[#4B635E] sm:text-right sm:text-sm">
            Dirancang agar setiap pihak dalam ekosistem saling terhubung dan memperoleh manfaat nyata.
          </p>
        </div>

        <div className="sl-glass-card overflow-hidden rounded-[26px] border border-[#287A70]/12 bg-white/88 p-2 sm:p-3">
          <div className="grid grid-cols-1 divide-y divide-[#17675F]/10 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {BENEFIT_ITEMS.map((benefit, idx) => {
              const Icon = benefit.icon;
              return (
                <div
                  key={benefit.title}
                  className={`flex flex-col items-start gap-3 p-5 transition-colors hover:bg-[#F4FAF8]/80 ${
                    idx < 2 ? 'sm:border-b sm:border-[#17675F]/10 lg:border-b-0' : ''
                  } ${idx % 2 === 0 ? 'sm:border-r sm:border-[#17675F]/10 lg:border-r-0' : ''}`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#DDF1EA] text-[#17675F]">
                    <Icon className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <div className="space-y-1">
                    <h3 className="font-heading text-sm font-bold text-[#17675F]">
                      {benefit.title}
                    </h3>
                    <p className="text-xs font-medium leading-relaxed text-[#4B635E]">
                      {benefit.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8B. OUR VISION — Editorial Nature-Inspired Visual Statement */}
      <section
        aria-label="Our Vision"
        className="relative overflow-hidden rounded-[28px] bg-[#133A35] shadow-[0_22px_54px_rgba(23,103,95,0.16)] sm:rounded-[34px]"
      >
        <img
          src={GENERATED_IMAGES.aboutVision}
          alt="Paviliun bambu berkelanjutan di tepi sungai berkabut Kalimantan saat fajar"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#133A35]/92 via-[#17675F]/72 to-[#17675F]/18"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#133A35]/55 via-transparent to-transparent"
        />

        <div className="relative z-10 flex min-h-[260px] flex-col justify-center px-6 py-10 sm:min-h-[310px] sm:px-11 sm:py-14 lg:max-w-2xl">
          <div className="inline-flex items-center gap-2.5 text-[11px] font-semibold tracking-[0.22em] text-[#DDF1EA] uppercase">
            <span className="h-px w-7 bg-[#A5DCD0]/70" aria-hidden="true" />
            <span>Our Vision</span>
          </div>

          <h2 className="font-heading mt-3 text-2xl font-bold leading-[1.15] tracking-[-0.02em] text-white sm:text-4xl [text-wrap:balance]">
            Building a More{' '}
            <span
              className="font-semibold italic text-[#DDF1EA]"
              style={{ fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.1em' }}
            >
              Sustainable Future.
            </span>
          </h2>

          <p className="mt-4 max-w-xl text-xs font-medium leading-relaxed text-white/92 sm:text-[15px]">
            Kami percaya bahwa setiap sumber daya memiliki potensi dan setiap peluang dapat menciptakan perubahan. Melalui inovasi teknologi, Second Life ingin menjadi bagian dari masa depan yang lebih terhubung, produktif, dan berkelanjutan.
          </p>
        </div>
      </section>

      {/* 9. SUSTAINABILITY IMPACT — Real DB Count-Up Metrics + Transparent Estimator */}
      <ScrollReveal>
        <section
          id="impact-estimator-section"
          aria-label="Dampak keberlanjutan Second Life"
          className="scroll-mt-24 space-y-6 rounded-[28px] border border-[#287A70]/12 bg-white p-6 shadow-[0_12px_32px_rgba(23,103,95,0.05)] sm:p-8"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#287A70]">Dampak Aktual Database</p>
              <h2 className="font-heading mt-1 text-xl font-bold tracking-tight text-[#17675F] sm:text-2xl">
                Langkah Kecil, Dampak yang Lebih Besar.
              </h2>
              <p className="mt-1 text-xs font-medium leading-relaxed text-[#4B635E] sm:text-sm">
                Angka berikut diperbarui langsung dari transaksi dan stok aktual di database platform (tanpa data buatan).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('category')}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F]"
            >
              Jelajahi ekosistem
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              { label: 'Material Tersedia', value: impact?.availableMaterials ?? 0 },
              { label: 'Kebutuhan Terbuka', value: impact?.openNeeds ?? 0 },
              { label: 'Kecocokan Berhasil', value: impact?.successfulMatches ?? 0 },
              { label: 'Serah Terima Selesai', value: impact?.completedHandover ?? 0 },
              { label: 'Pemanfaatan Terkonfirmasi', value: impact?.confirmedReuse ?? 0 },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl bg-[#F4FAF8] px-4 py-4 text-center"
              >
                <p className="font-mono text-2xl font-bold text-[#17675F]">
                  <CountUpNumber value={stat.value} loading={impactLoading} />
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#4B635E]">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>

          <MaterialImpactEstimator />
        </section>
      </ScrollReveal>

      {/* 10. FINAL AI AGENT CTA — Parallax Horizon */}
      <ScrollReveal>
        <section className="relative overflow-hidden rounded-[28px] bg-[#17675F] shadow-[0_20px_48px_rgba(23,103,95,0.18)]">
          <ParallaxLayer offset={20} className="absolute inset-0">
            <img
              src={GENERATED_IMAGES.ctaOceanIsland}
              alt="Pemandangan lautan jernih berwarna teal dan pulau tropis hijau"
              referrerPolicy="no-referrer"
              className="h-[118%] w-full -translate-y-[9%] object-cover object-center"
            />
          </ParallaxLayer>
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#133A35]/94 via-[#17675F]/74 to-[#17675F]/32"
          />
          <div className="relative z-10 flex min-h-[228px] flex-col items-start justify-between gap-6 p-7 sm:min-h-[256px] sm:flex-row sm:items-center sm:p-11">
            <div className="max-w-xl space-y-2.5 text-white">
              <h2 className="font-heading text-2xl font-bold leading-tight tracking-tight sm:text-3xl lg:text-4xl [text-wrap:balance]">
                Mulai Temukan Kemungkinan Baru Bersama AI.
              </h2>
              <p className="text-xs font-medium leading-relaxed text-white/92 sm:text-sm">
                Biarkan Second Life AI membantumu menemukan produk, layanan, dan peluang yang tepat.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenAgent()}
              className="sl-ai-cta-btn group inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white whitespace-nowrap transition-transform duration-200 hover:-translate-y-0.5"
            >
              <Sparkles className="h-4 w-4 text-[#DDF1EA]" aria-hidden="true" />
              <span>Mulai dengan AI Agent</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </button>
          </div>
        </section>
      </ScrollReveal>

      {/* 8. FOOTER — Logo Resmi Second Life */}
      <footer className="rounded-[26px] border border-[#287A70]/12 bg-white/88 px-6 py-8 shadow-[0_10px_30px_rgba(23,103,95,0.05)] backdrop-blur-md sm:px-9">
        <div className="flex flex-col items-center justify-between gap-6 text-center sm:flex-row sm:items-start sm:text-left">
          <div className="flex max-w-sm flex-col items-center gap-2.5 sm:items-start">
            <BrandLogo variant="stacked" sizeClass="h-16 sm:h-[72px] w-auto" />
            <p className="text-xs font-medium leading-relaxed text-[#4B635E]">
              Platform hidup berkelanjutan berbasis AI yang menghubungkan Textile, Organic, dan Service bersama komunitas Samarinda &amp; Kalimantan.
            </p>
            <p className="text-xs font-semibold tracking-wide text-[#287A70]">
              Live. Explore. Be Yourself.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 pt-1 text-xs font-semibold text-[#4B635E] sm:justify-end">
            <a
              href="#about-second-life"
              className="transition-colors hover:text-[#17675F]"
            >
              Tentang Kami
            </a>
            <button
              type="button"
              onClick={() => onSelectGroup('ITEMS')}
              className="transition-colors hover:text-[#17675F]"
            >
              Textile
            </button>
            <button
              type="button"
              onClick={() => onSelectGroup('FOOD')}
              className="transition-colors hover:text-[#17675F]"
            >
              Organic
            </button>
            <button
              type="button"
              onClick={() => onSelectGroup('SERVICE')}
              className="transition-colors hover:text-[#17675F]"
            >
              Service
            </button>
            <button
              type="button"
              onClick={() => onOpenAgent()}
              className="inline-flex items-center gap-1 transition-colors hover:text-[#17675F]"
            >
              <Sparkles className="h-3 w-3 text-[#287A70]" aria-hidden="true" />
              AI Agent
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="transition-colors hover:text-[#17675F]"
            >
              Peta &amp; Direktori
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('faq')}
              className="transition-colors hover:text-[#17675F]"
            >
              FAQ
            </button>
          </div>
        </div>
        <div className="mt-6 flex flex-col items-center justify-between gap-2 border-t border-[#287A70]/10 pt-4 text-[11px] font-medium text-[#5B726D] sm:flex-row">
          <span>&copy; {new Date().getFullYear()} Second Life. Hak cipta dilindungi.</span>
          <span>Ekosistem Sirkular Samarinda &amp; Kalimantan</span>
        </div>
      </footer>
    </div>
  );
}
