import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Camera,
  ChevronDown,
  Clock,
  Handshake,
  Heart,
  Leaf,
  MapPin,
  Mic,
  MicOff,
  Search,
  ShieldCheck,
  Shirt,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  type MaterialRecord,
  type SessionConfig,
} from '../lib/api.ts';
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
    parts.push(isCompost ? 'Dipisah khusus kompos' : 'Makanan layak dibagikan');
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
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
  img: string;
  imgClass: string;
  overlay: string;
  arrowColor: string;
}> = [
  {
    group: 'ITEMS',
    title: 'Textile',
    subtitle: 'Fabrics, weaving scraps & fashion',
    icon: Shirt,
    img: GENERATED_IMAGES.catTextileDrape,
    imgClass: 'object-cover object-center',
    overlay: 'linear-gradient(180deg, rgba(40,122,112,0.52) 0%, rgba(23,103,95,0.84) 100%)',
    arrowColor: 'text-[#17675F]',
  },
  {
    group: 'FOOD',
    title: 'Organic',
    subtitle: 'Fresh produce & separated organics',
    icon: Leaf,
    img: GENERATED_IMAGES.cardOrganic,
    imgClass: 'object-cover object-right',
    overlay: 'linear-gradient(180deg, rgba(190,128,146,0.56) 0%, rgba(132,74,92,0.84) 100%)',
    arrowColor: 'text-[#844A5C]',
  },
  {
    group: 'SERVICE',
    title: 'Service',
    subtitle: 'Tailors, repair & local crafts',
    icon: Handshake,
    img: GENERATED_IMAGES.cardService,
    imgClass: 'object-cover object-[82%_center]',
    overlay: 'linear-gradient(180deg, rgba(176,154,104,0.62) 0%, rgba(114,96,56,0.86) 100%)',
    arrowColor: 'text-[#6A5833]',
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
}> = [
  {
    key: 'ITEMS',
    label: 'Textile',
    title: 'Featured Textile Products',
    description:
      'No verified textile listings published yet. Add leftover fabric or weaving materials to connect with local makers.',
    prompt: 'Find sustainable textile products.',
    icon: Shirt,
    tint: 'from-[#E8F6F3] to-[#DDF1EA]',
  },
  {
    key: 'FOOD',
    label: 'Organic',
    title: 'Trending Organic Products',
    description:
      'No active organic listings yet in this area. Share surplus fresh food or separated organic materials.',
    prompt: 'Discover organic products near me.',
    icon: Leaf,
    tint: 'from-[#FAF1F4] to-[#F3E1E7]',
  },
  {
    key: 'SERVICE',
    label: 'Service',
    title: 'Recommended Local Services',
    description:
      'No published local services yet. Register tailoring, upcycling, repair, or transport services for Samarinda.',
    prompt: 'Find trusted local services.',
    icon: Handshake,
    tint: 'from-[#FAF6EA] to-[#EFE8D2]',
  },
];

const WHY_CHOOSE_ITEMS = [
  {
    title: 'Eco Friendly',
    subtitle: 'Give unused materials a second purpose.',
    icon: Leaf,
  },
  {
    title: 'AI-Powered Discovery',
    subtitle: 'Smart guidance matched to real local supply.',
    icon: Sparkles,
  },
  {
    title: 'Trusted Quality',
    subtitle: 'Real listings with transparent confirmation.',
    icon: ShieldCheck,
  },
  {
    title: 'Better Tomorrow',
    subtitle: 'Supporting makers in Samarinda & Kalimantan.',
    icon: Heart,
  },
];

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
          recommendedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      'Organik',
      'Jasa jahit',
      'Upcycling',
      'Kardus',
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
    <div className="mx-auto w-full max-w-6xl space-y-10 pb-10 sl-page-enter sm:space-y-12">
      {/* 1. HERO SECTION — SECOND LIFE + FUTURISTIC AI AGENT CTA + LOCATION & SMART SEARCH */}
      <div className="relative">
        <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-b from-[#E8F6F3] to-[#17675F] shadow-[0_22px_54px_rgba(23,103,95,0.16)] sm:rounded-[32px]">
          <img
            src={GENERATED_IMAGES.heroEcoCity}
            alt="Lanskap kota berkelanjutan di Kalimantan dengan pegunungan hijau, sungai jernih, dan arsitektur modern"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-[center_42%]"
          />

          {/* Soft luminous scrims for crisp WCAG AA readability */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/78 via-[#E8F6F3]/42 to-[#17675F]/68"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,rgba(255,255,255,0.72)_0%,rgba(255,255,255,0.22)_48%,transparent_76%)]"
          />

          {/* Centered Editorial Hero + Integrated AI Agent CTA */}
          <div className="relative z-10 flex flex-col items-center px-5 pt-10 pb-14 text-center sm:px-8 sm:pt-14 sm:pb-16 lg:pt-16 lg:pb-20">
            <div className="flex items-center gap-2.5 text-[11px] font-semibold tracking-[0.22em] text-[#17675F] uppercase sm:text-xs">
              <span className="h-px w-7 bg-[#17675F]/40 sm:w-11" />
              <span>Welcome to</span>
              <span className="h-px w-7 bg-[#17675F]/40 sm:w-11" />
            </div>

            <h1 className="font-editorial mt-2 text-[44px] font-bold leading-[1.0] tracking-tight text-[#17675F] drop-shadow-[0_2px_18px_rgba(255,255,255,0.85)] sm:text-6xl lg:text-[74px] [text-wrap:balance]">
              Second Life
            </h1>

            <p className="mt-2 font-editorial text-sm font-medium italic text-[#17675F] sm:text-base">
              Live. Explore. Be Yourself.
            </p>

            {/* Primary AI Agent CTA — Replaces "Explore Now" */}
            <div className="mt-6 flex w-full max-w-lg flex-col items-center gap-3 rounded-[26px] border border-white/75 bg-white/72 px-5 py-5 shadow-[0_16px_42px_rgba(23,103,95,0.14)] backdrop-blur-lg sm:mt-7 sm:px-8 sm:py-6">
              <div className="space-y-1">
                <p className="inline-flex items-center gap-1.5 font-heading text-xs font-semibold tracking-[0.18em] text-[#287A70] uppercase">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  AI Agent
                </p>
                <p className="font-heading text-base font-semibold leading-snug text-[#17675F] sm:text-lg">
                  Your Smart Assistant for a Better Life.
                </p>
                <p className="text-xs font-medium text-[#4B635E] sm:text-sm">
                  Ask anything. Discover possibilities. Find what you need.
                </p>
              </div>

              <button
                type="button"
                onClick={() => onOpenAgent()}
                className="sl-ai-cta-btn group inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-full px-8 py-3 text-sm font-semibold text-white whitespace-nowrap sm:text-[15px]"
              >
                <Sparkles
                  className="h-4 w-4 text-[#DDF1EA] transition-transform duration-200 group-hover:rotate-12"
                  aria-hidden="true"
                />
                <span>Open AI Agent</span>
                <ArrowRight
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </section>

        {/* 2. LOCATION & SMART SEARCH PILL */}
        <form
          onSubmit={handleSearchSubmit}
          className="relative z-20 mx-auto -mt-6 w-[94%] max-w-3xl sm:-mt-7"
        >
          <div className="sl-glass-pill flex items-center gap-1.5 rounded-full p-1.5 pl-3 sm:gap-2.5 sm:p-2 sm:pl-5">
            {/* Compact Location Selector */}
            <label className="flex shrink-0 items-center gap-1 border-r border-[#17675F]/15 pr-2 sm:gap-1.5 sm:pr-3.5">
              <MapPin className="h-4 w-4 shrink-0 text-[#17675F]" aria-hidden="true" />
              <span className="sr-only">Pilih lokasi wilayah</span>
              <select
                value={locationSelectHasCurrent ? selectedLocationValue : 'semua'}
                onChange={(e) => onChangeLocation(e.target.value as SupportedLocation | 'semua')}
                aria-label="Pilih lokasi wilayah"
                className="max-w-[84px] cursor-pointer appearance-none bg-transparent pr-0.5 text-xs font-bold text-[#17675F] outline-none sm:max-w-[140px] sm:text-sm"
              >
                {LOCATION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value === '64.72' ? 'Samarinda' : opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#4B635E]" aria-hidden="true" />
            </label>

            {/* Search Input */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
              <Search className="hidden h-4 w-4 shrink-0 text-[#4B635E] sm:block" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Search textile, organic, service..."
                aria-label="Search textile, organic, or service"
                className="w-full min-w-0 bg-transparent text-xs font-medium text-[#133A35] placeholder:text-[#5B726D] outline-none sm:text-sm"
              />
            </div>

            {voiceSupported && (
              <button
                type="button"
                onClick={handleToggleVoiceSearch}
                aria-label={isListening ? 'Hentikan pencarian suara' : 'Cari dengan suara'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                  isListening
                    ? 'bg-[#F20B63] text-white'
                    : 'bg-[#DDF1EA]/85 text-[#17675F] hover:bg-[#A5DCD0]'
                }`}
              >
                {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenScan}
              aria-label="Pindai foto material dengan AI"
              title="Analyze material photo"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#17675F] text-white shadow-sm transition-colors hover:bg-[#287A70]"
            >
              <Camera className="h-4 w-4" />
            </button>
          </div>

          {/* Smart Search Suggestions Dropdown */}
          {searchFocused && (
            <div className="sl-glass-card sl-dropdown-in absolute right-0 left-0 mt-2.5 overflow-hidden rounded-2xl bg-white/96 p-3.5 shadow-xl ring-1 ring-[#17675F]/10">
              <div className="mb-2 flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-semibold text-[#4B635E]">
                  Smart suggestions
                </p>
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSearchFocused(false);
                      onOpenAgent(searchQuery.trim());
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#287A70] hover:text-[#17675F]"
                  >
                    <Sparkles className="h-3 w-3" />
                    Ask AI Agent
                  </button>
                )}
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
                      recommendedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

      {/* 3. MAIN CATEGORIES — Compact Horizontal Rows on Mobile, Balanced 3-Col Cards on Desktop */}
      <section aria-label="Main categories" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-[#17675F] sm:text-2xl">
              Explore Categories
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
              Three pillars of sustainable living in Samarinda &amp; Kalimantan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('category')}
            className="hidden shrink-0 items-center gap-1 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F] sm:inline-flex"
          >
            Open Explore
            <ArrowRight className="h-3.5 w-3.5" />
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
                className="group relative flex h-[84px] w-full items-center justify-between gap-4 overflow-hidden rounded-[20px] px-5 text-left text-white shadow-[0_10px_26px_rgba(23,103,95,0.1)] transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_18px_36px_rgba(23,103,95,0.18)] sm:h-auto sm:aspect-[16/10] sm:flex-col sm:items-center sm:justify-center sm:rounded-[24px] sm:p-6 sm:text-center"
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

                <div className="relative z-10 flex min-w-0 items-center gap-3.5 sm:flex-col sm:gap-2">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/18 backdrop-blur-sm sm:h-12 sm:w-12">
                    <Icon className="h-5 w-5 text-white sm:h-6 sm:w-6" strokeWidth={1.8} />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-heading text-lg font-semibold leading-tight tracking-tight sm:text-xl">
                      {cat.title}
                    </h3>
                    <p className="truncate text-xs font-medium text-white/90 sm:whitespace-normal">
                      {cat.subtitle}
                    </p>
                  </div>
                </div>

                <span
                  className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 group-hover:translate-x-0.5 sm:absolute sm:right-4 sm:bottom-4 ${cat.arrowColor}`}
                >
                  <ArrowRight className="h-4 w-4" />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. RECOMMENDED FOR YOU — Replaces Duplicate "Popular Options", Backed Strictly by Real DB Data */}
      <section ref={recommendedRef} className="scroll-mt-20 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-[#17675F] sm:text-2xl">
              Recommended for You
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
              Real community listings from {location === 'semua' ? 'Samarinda & Kalimantan' : formatLocationLabel(location)}.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#DDF1EA] px-4 py-1.5 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#A5DCD0]"
            >
              <MapPin className="h-3.5 w-3.5" />
              Directory
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('intelligence')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/15 transition-colors hover:bg-[#F6F3E9]"
            >
              <Bot className="h-3.5 w-3.5 text-[#287A70]" />
              AI Sorting
            </button>
          </div>
        </div>

        {/* Filter Tabs + Sort Controls */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div
            className="flex items-center gap-1 overflow-x-auto rounded-2xl bg-white/80 p-1 ring-1 ring-[#17675F]/10"
            role="tablist"
            aria-label="Filter recommended listings"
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
                onChange={(e) => onChangePriceFilter(e.target.value as 'all' | 'free' | 'paid')}
                aria-label="Filter harga"
                className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
              >
                <option value="all">All Prices</option>
                <option value="free">Free</option>
                <option value="paid">Paid</option>
              </select>
            )}
            {onChangeConditionFilter && (
              <select
                value={conditionFilter}
                onChange={(e) => onChangeConditionFilter(e.target.value)}
                aria-label="Filter kondisi"
                className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
              >
                <option value="">All Conditions</option>
                <option value="Bersih & Siap Pakai">Clean &amp; Ready</option>
                <option value="Bagus & Layak Pakai">Good Condition</option>
                <option value="Butuh Perbaikan Ringan">Minor Repair</option>
              </select>
            )}
            {onChangeAvailabilityFilter && (
              <select
                value={availabilityFilter}
                onChange={(e) => onChangeAvailabilityFilter(e.target.value as 'available' | 'all')}
                aria-label="Filter ketersediaan"
                className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
              >
                <option value="available">Available</option>
                <option value="all">All Status</option>
              </select>
            )}
            <select
              value={sortMode}
              onChange={(e) => onChangeSort(e.target.value)}
              aria-label="Urutkan"
              className="min-h-[38px] rounded-xl bg-white px-3 py-1.5 text-xs font-semibold text-[#17675F] ring-1 ring-[#17675F]/12 outline-none"
            >
              <option value="newest">Newest</option>
              <option value="free_first">Free first</option>
              <option value="price_asc">Lowest price</option>
              <option value="qty_desc">Highest quantity</option>
              <option value="name">Name A–Z</option>
            </select>
          </div>
        </div>

        {/* Real DB Grid OR Honest Empty State Showcase (Zero Fake Products) */}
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
              <div className="flex flex-col items-center gap-1 pt-2">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="min-h-[44px] rounded-full bg-white px-7 py-2.5 text-sm font-semibold text-[#17675F] ring-1 ring-[#17675F]/20 transition-all hover:bg-[#17675F] hover:text-white disabled:opacity-60"
                >
                  {loadingMore ? 'Loading more...' : 'Load More Listings'}
                </button>
                {typeof totalCount === 'number' && (
                  <p className="text-xs font-medium text-[#4B635E] tabular-nums">
                    Showing {items.length} of {totalCount} listings
                  </p>
                )}
              </div>
            )}
          </div>
        ) : hasAnyActiveFilter ? (
          <div className="sl-glass-card flex flex-col items-center gap-3 rounded-3xl p-8 text-center">
            <h3 className="font-heading text-lg font-semibold text-[#17675F]">
              No listings match your current filter
            </h3>
            <p className="max-w-md text-sm text-[#4B635E]">
              Try resetting filters or ask Second Life AI to help check available options across Kalimantan.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onOpenAgent(searchQuery.trim() || 'Help me find the best products.')}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#17675F] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#287A70]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Ask AI Agent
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
                Reset Filters
              </button>
            </div>
          </div>
        ) : (
          /* Honest Empty Slots Showing Exact Recommendation Structure Without Fake Items */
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
                      className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br text-[#17675F] ${slot.tint}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-[#287A70]">
                        {slot.label} · Live database
                      </p>
                      <h3 className="font-heading text-base font-semibold text-[#17675F]">
                        {slot.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#4B635E]">
                        {slot.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[#287A70]/10 pt-3.5">
                    <button
                      type="button"
                      onClick={() => onOpenTab('materials')}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#17675F] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#287A70]"
                    >
                      Add Listing
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenAgent(slot.prompt)}
                      className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Ask AI
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recently Viewed (only rendered when user has viewed real items) */}
      {recentlyViewedItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#287A70]" />
              <h2 className="font-heading text-lg font-semibold text-[#17675F]">
                Recently Viewed
              </h2>
            </div>
            {onClearRecentlyViewed && (
              <button
                type="button"
                onClick={onClearRecentlyViewed}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full bg-white px-3.5 py-1 text-xs font-semibold text-[#4B635E] ring-1 ring-[#17675F]/15 hover:text-[#D12C4A]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear history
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

      {/* 5. WHY CHOOSE SECOND LIFE */}
      <section aria-label="Why choose Second Life" className="space-y-4">
        <div className="text-center sm:text-left">
          <h2 className="font-heading text-xl font-semibold tracking-tight text-[#17675F] sm:text-2xl">
            Why Choose Second Life
          </h2>
          <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
            Designed as an intelligent, transparent sustainable living platform.
          </p>
        </div>

        <div className="sl-glass-card overflow-hidden rounded-[24px] p-2 sm:p-3">
          <div className="grid grid-cols-2 divide-y divide-[#17675F]/10 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {WHY_CHOOSE_ITEMS.map((val) => {
              const Icon = val.icon;
              return (
                <div
                  key={val.title}
                  className="flex flex-col items-center gap-1.5 px-3 py-5 text-center sm:px-4"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#DDF1EA] text-[#17675F]">
                    <Icon className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <h3 className="font-heading text-sm font-semibold text-[#17675F]">
                    {val.title}
                  </h3>
                  <p className="text-[11px] font-medium leading-relaxed text-[#4B635E]">
                    {val.subtitle}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. SUSTAINABILITY IMPACT — Real Live Database Metrics */}
      <section
        aria-label="Sustainability impact"
        className="space-y-4 rounded-[26px] border border-[#287A70]/12 bg-white/86 p-6 shadow-[0_12px_32px_rgba(23,103,95,0.05)] sm:p-8"
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-heading text-xl font-semibold tracking-tight text-[#17675F] sm:text-2xl">
              Sustainability Impact
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#4B635E] sm:text-sm">
              Live verified counters · Samarinda MVP expanding across Kalimantan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('category')}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#287A70] transition-colors hover:text-[#17675F]"
          >
            View ecosystem
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: 'Available Materials', value: impact?.availableMaterials },
            { label: 'Open Needs', value: impact?.openNeeds },
            { label: 'Successful Matches', value: impact?.successfulMatches },
            { label: 'Completed Handover', value: impact?.completedHandover },
            { label: 'Confirmed Reuse', value: impact?.confirmedReuse },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl bg-[#F4FAF8] px-4 py-4 text-center"
            >
              <p className="font-mono text-2xl font-bold text-[#17675F] tabular-nums">
                {impactLoading ? '—' : stat.value ?? 0}
              </p>
              <p className="mt-1 text-[11px] font-medium text-[#4B635E]">
                {stat.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 7. FINAL AI AGENT CTA — Ocean & Green Island Panoramic Banner */}
      <section className="relative overflow-hidden rounded-[28px] bg-[#17675F] shadow-[0_20px_48px_rgba(23,103,95,0.18)]">
        <img
          src={GENERATED_IMAGES.ctaOceanIsland}
          alt="Pemandangan lautan jernih berwarna teal dan pulau tropis hijau"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#17675F]/90 via-[#17675F]/58 to-[#17675F]/24"
        />
        <div className="relative z-10 flex min-h-[220px] flex-col items-start justify-between gap-5 p-7 sm:min-h-[240px] sm:flex-row sm:items-center sm:p-11">
          <div className="max-w-lg space-y-2 text-white">
            <h2 className="font-editorial text-2xl font-semibold italic leading-tight sm:text-4xl [text-wrap:balance]">
              Let&apos;s Build a Better Life Together
            </h2>
            <p className="text-xs font-medium text-white/90 sm:text-sm">
              Ask Second Life AI to match textile materials, organic goods, and local services across Samarinda &amp; Kalimantan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenAgent()}
            className="sl-ai-cta-btn group inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4 text-[#DDF1EA]" aria-hidden="true" />
            <span>Ask AI Agent</span>
            <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
          </button>
        </div>
      </section>

      {/* 8. PROFESSIONAL FOOTER — Official Second Life Logo */}
      <footer className="rounded-[26px] border border-[#287A70]/12 bg-white/85 px-6 py-8 shadow-[0_10px_30px_rgba(23,103,95,0.05)] backdrop-blur-md sm:px-9">
        <div className="flex flex-col items-center justify-between gap-6 text-center sm:flex-row sm:items-start sm:text-left">
          <div className="flex max-w-sm flex-col items-center gap-2.5 sm:items-start">
            <BrandLogo variant="stacked" sizeClass="h-16 sm:h-[72px] w-auto" />
            <p className="text-xs font-medium leading-relaxed text-[#4B635E]">
              An intelligent sustainable living platform connecting Textile, Organic, and Service across Samarinda &amp; Kalimantan.
            </p>
            <p className="text-xs font-semibold tracking-wide text-[#287A70]">
              Live. Explore. Be Yourself.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 pt-1 text-xs font-semibold text-[#4B635E] sm:justify-end">
            <button
              type="button"
              onClick={() => onOpenTab('category')}
              className="transition-colors hover:text-[#17675F]"
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => onOpenAgent()}
              className="inline-flex items-center gap-1 transition-colors hover:text-[#17675F]"
            >
              <Sparkles className="h-3 w-3 text-[#287A70]" />
              AI Agent
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="transition-colors hover:text-[#17675F]"
            >
              Map &amp; Directory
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
          <span>&copy; {new Date().getFullYear()} Second Life. All rights reserved.</span>
          <span>Samarinda &amp; Kalimantan Circular Ecosystem</span>
        </div>
      </footer>
    </div>
  );
}
