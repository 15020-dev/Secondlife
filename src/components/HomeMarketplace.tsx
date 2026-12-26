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
  PackageCheck,
  Search,
  Shirt,
  Sparkles,
  Store,
  Trash2,
  Users,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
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
import { ContextualSkeleton } from './SecondLifeLoader.tsx';
import { MaterialImpactEstimator } from './MaterialImpactEstimator.tsx';
import {
  CardStackShowcase,
  ClipReveal,
  CountUpNumber,
  FloatingElement,
  LineDrawPath,
  MagneticButton,
  ParallaxLayer,
  ScrollReveal,
  SL_EASE,
  StaggerGroup,
  StaggerItem,
  type StackCardItem,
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

const SHOWCASE_CATEGORIES: Array<{
  group: ListingGroup;
  index: string;
  title: string;
  kicker: string;
  subtitle: string;
  ctaLabel: string;
  icon: React.FC<{ className?: string; strokeWidth?: number }>;
  img: string;
  imgClass: string;
}> = [
  {
    group: 'ITEMS',
    index: '01',
    title: 'Textile & Material',
    kicker: 'Bio-fiber & kain sirkular',
    subtitle: 'Temukan sisa kain katun, linen, denim, dan material produksi siap pakai ulang.',
    ctaLabel: 'Jelajahi Textile',
    icon: Shirt,
    img: GENERATED_IMAGES.textileBiotech,
    imgClass: 'object-cover object-center',
  },
  {
    group: 'FOOD',
    index: '02',
    title: 'Organic Living',
    kicker: 'Pangan & biomassa terpisah',
    subtitle: 'Akses produk organik alami dan bahan terpilah untuk kehidupan berkelanjutan.',
    ctaLabel: 'Jelajahi Organic',
    icon: Leaf,
    img: GENERATED_IMAGES.organicMoss,
    imgClass: 'object-cover object-center',
  },
  {
    group: 'SERVICE',
    index: '03',
    title: 'Local Service',
    kicker: 'Keahlian & kolaborasi',
    subtitle: 'Terhubung dengan jasa jahit, perbaikan, upcycling, dan pengolahan lokal.',
    ctaLabel: 'Jelajahi Service',
    icon: Handshake,
    img: GENERATED_IMAGES.cardService,
    imgClass: 'object-cover object-[78%_center]',
  },
];

const RECOMMENDATION_SLOTS: Array<{
  key: ListingGroup;
  label: string;
  title: string;
  description: string;
  prompt: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    key: 'ITEMS',
    label: 'Textile',
    title: 'Produk Textile Unggulan',
    description:
      'Belum ada listing tekstil aktif yang dipublikasikan. Tambahkan sisa kain atau material tenun agar terhubung dengan perajin lokal.',
    prompt: 'Carikan produk tekstil lokal.',
    icon: Shirt,
  },
  {
    key: 'FOOD',
    label: 'Organic',
    title: 'Produk Organic Terkini',
    description:
      'Belum ada listing organik aktif di wilayah ini. Bagikan surplus pangan layak atau bahan organik yang sudah dipilah.',
    prompt: 'Temukan produk organik.',
    icon: Leaf,
  },
  {
    key: 'SERVICE',
    label: 'Service',
    title: 'Rekomendasi Layanan Lokal',
    description:
      'Belum ada layanan lokal yang terdaftar saat ini. Daftarkan jasa jahit, upcycling, perbaikan, atau pengangkutan di Kalimantan.',
    prompt: 'Rekomendasikan layanan di Samarinda.',
    icon: Handshake,
  },
];

const PILLAR_STACK_ITEMS: StackCardItem[] = [
  {
    id: 'connect',
    number: '01',
    subtitle: 'Ekosistem Terbuka',
    title: 'CONNECT',
    description:
      'Menghubungkan penyedia material, produk, dan layanan dengan individu maupun UMKM yang membutuhkannya di seluruh Pulau Kalimantan.',
    highlight: 'Satu jaringan terpadu untuk penyedia & pelaku usaha',
  },
  {
    id: 'match',
    number: '02',
    subtitle: 'Kecerdasan Transparan',
    title: 'MATCH',
    description:
      'Menggunakan AI dan rumus Compatibility Score terukur untuk menemukan pilihan paling relevan berdasarkan jenis, warna, kondisi, dan stok nyata.',
    highlight: 'Evaluasi objektif 0–100 dari database langsung',
  },
  {
    id: 'empower',
    number: '03',
    subtitle: 'Dampak Berkelanjutan',
    title: 'EMPOWER',
    description:
      'Membantu UMKM memperoleh sumber daya berkualitas secara lebih efisien sekaligus mendorong perpanjangan usia pakai material.',
    highlight: 'Mengurangi potensi material terbuang secara terukur',
  },
];

const BENEFIT_ITEMS = [
  {
    title: 'Bagi UMKM',
    description:
      'Menemukan material dan sumber daya yang sesuai dengan kebutuhan produksi secara lebih cepat.',
    icon: Store,
  },
  {
    title: 'Bagi Penyedia',
    description:
      'Membuka peluang agar material, produk, dan layanan menjangkau lebih banyak mitra relevan.',
    icon: PackageCheck,
  },
  {
    title: 'Bagi Lingkungan',
    description:
      'Mendorong pemanfaatan sumber daya secara optimal dan mengurangi material terbuang.',
    icon: Leaf,
  },
  {
    title: 'Bagi Masyarakat',
    description:
      'Mempermudah akses terhadap produk, layanan, dan peluang kolaborasi dalam satu platform.',
    icon: Users,
  },
] as const;

const TECH_FEATURES = [
  {
    id: 'compatibility',
    number: '01',
    name: 'Compatibility Score',
    title: 'Temukan Kecocokan Material dengan Akurat',
    description:
      'Bobot deterministik Jenis 30%, Warna 25%, Kondisi 20%, dan Stok 25%. Data yang belum tersedia tidak pernah diberi skor sempurna otomatis.',
    meta: 'Skor 0–100 · Rincian transparan',
    cta: 'Hitung Skor',
    tab: 'compatibility',
  },
  {
    id: 'map',
    number: '02',
    name: 'Smart Distance',
    title: 'Estimasi Jarak Lintas Kalimantan',
    description:
      'Dihitung memakai rumus Haversine dengan label sumber koordinat jujur — bukan klaim jarak jalan tempuh.',
    meta: '5 provinsi · Koordinat referensi',
    cta: 'Buka Peta & Direktori',
    tab: 'map',
  },
  {
    id: 'intelligence',
    number: '03',
    name: 'Smart Alternatives',
    title: 'Alternatif Cerdas Saat Stok Terbatas',
    description:
      'Menemukan substitusi relevan berdasarkan keluarga fungsi material, warna berdekatan, kondisi, dan lokasi dengan alasan yang jelas.',
    meta: 'Rekomendasi berbasis kesamaan fungsi',
    cta: 'Buka Analisis Material',
    tab: 'intelligence',
  },
  {
    id: 'estimator',
    number: '04',
    name: 'Impact Estimator',
    title: 'Estimasi Transparan vs Dampak Aktual',
    description:
      'Memisahkan kisaran konservatif potensi pengurangan limbah dari angka pemanfaatan yang sudah terkonfirmasi di database.',
    meta: 'Tanpa klaim angka buatan',
    cta: 'Hitung Estimasi',
    href: '#impact-estimator-section',
  },
] as const;

const AMBIENT_PARTICLES = [
  { left: '14%', top: '24%', size: 4, delay: '0s', duration: '7s' },
  { left: '28%', top: '72%', size: 3, delay: '1.2s', duration: '8.5s' },
  { left: '46%', top: '18%', size: 5, delay: '0.6s', duration: '9s' },
  { left: '62%', top: '64%', size: 3, delay: '2.1s', duration: '7.5s' },
  { left: '78%', top: '30%', size: 4, delay: '1.6s', duration: '8s' },
  { left: '88%', top: '76%', size: 3, delay: '0.3s', duration: '6.8s' },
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
  const prefersReduced = useReducedMotion();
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
    <div className="mx-auto w-full max-w-6xl space-y-14 pb-14 sm:space-y-20">
      {/* 1. IMMERSIVE DARK EMERALD HERO — Biomorphic 3D Nature Visual + Floating Search */}
      <div className="relative">
        <section className="sl-dark-forest-panel relative overflow-hidden rounded-[26px] shadow-[0_28px_72px_rgba(2,44,34,0.28)] sm:rounded-[36px]">
          {/* Sculptural 3D emerald glass leaf & living moss render with scroll parallax + first-page entrance */}
          <ParallaxLayer offset={26} className="absolute inset-0">
            <motion.img
              initial={prefersReduced ? { opacity: 0.95, scale: 1 } : { opacity: 0.84, scale: 1.045 }}
              animate={{ opacity: 0.95, scale: 1 }}
              transition={{ duration: prefersReduced ? 0 : 0.95, ease: SL_EASE }}
              src={GENERATED_IMAGES.heroBiomorphic}
              alt="Patung 3D daun kaca zamrud transparan dan lumut hidup futuristik Second Life"
              referrerPolicy="no-referrer"
              className="h-[116%] w-full -translate-y-[8%] object-cover object-[76%_center] sm:object-right"
            />
          </ParallaxLayer>

          {/* Measured directional scrim ensuring sharp WCAG AA legibility on left copy */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#022C22]/96 via-[#022C22]/78 to-[#064E3B]/18 sm:via-[#022C22]/66 sm:to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#022C22]/70 via-transparent to-[#022C22]/32"
          />

          {/* Subtle ambient floating mint particles (desktop / motion-safe) */}
          {!prefersReduced && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden sm:block">
              {AMBIENT_PARTICLES.map((p, i) => (
                <span
                  key={i}
                  className="sl-particle absolute rounded-full bg-[#A7F3D0]/65 blur-[1px]"
                  style={{
                    left: p.left,
                    top: p.top,
                    width: `${p.size}px`,
                    height: `${p.size}px`,
                    animationDelay: p.delay,
                    animationDuration: p.duration,
                  }}
                />
              ))}
            </div>
          )}

          {/* Subtle breathing depth glow behind 3D subject */}
          <FloatingElement
            amplitude={8}
            duration={7.5}
            className="pointer-events-none absolute right-[12%] bottom-[16%] hidden h-52 w-52 rounded-full bg-[#6EE7B7]/14 blur-3xl lg:block"
          >
            <div className="h-full w-full" />
          </FloatingElement>

          <div className="relative z-10 grid min-h-[430px] items-center px-6 pt-12 pb-20 sm:min-h-[500px] sm:px-11 sm:pt-16 sm:pb-24 lg:min-h-[540px] lg:grid-cols-12 lg:px-14">
            <div className="max-w-2xl space-y-6 lg:col-span-7">
              <motion.p
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: prefersReduced ? 0 : 0.45, ease: SL_EASE }}
                className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#A7F3D0]"
              >
                <span>Second Life</span>
                <span aria-hidden="true">·</span>
                <span className="italic text-[#D1FAE5]/90">
                  Live. Explore. Be Yourself.
                </span>
              </motion.p>

              <motion.h1
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: prefersReduced ? 0 : 0.65, delay: 0.08, ease: SL_EASE }}
                className="font-heading text-[30px] font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-[46px] lg:text-[54px] [text-wrap:balance]"
              >
                Temukan Potensi Baru.{' '}
                <span
                  className="font-semibold italic text-[#6EE7B7]"
                  style={{ fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.08em' }}
                >
                  Hubungkan Setiap Peluang.
                </span>
              </motion.h1>

              <motion.p
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: prefersReduced ? 0 : 0.58, delay: 0.16, ease: SL_EASE }}
                className="max-w-xl text-sm leading-relaxed font-normal text-[#D1FAE5]/90 sm:text-base lg:text-[17px]"
              >
                Platform cerdas yang menghubungkan kebutuhan UMKM dengan material, produk, dan layanan melalui teknologi AI dan ekosistem berkelanjutan.
              </motion.p>

              <motion.div
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: prefersReduced ? 0 : 0.52, delay: 0.24, ease: SL_EASE }}
                className="flex flex-col items-stretch gap-3 pt-1 sm:flex-row sm:items-center sm:gap-4"
              >
                <MagneticButton
                  onClick={() => onOpenAgent()}
                  className="sl-ai-cta-btn group inline-flex min-h-[50px] shrink-0 items-center justify-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white whitespace-nowrap"
                >
                  <Sparkles
                    className="h-4 w-4 text-[#D1FAE5] transition-transform duration-200 group-hover:rotate-12"
                    aria-hidden="true"
                  />
                  <span>Mulai dengan AI Agent</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </MagneticButton>

                <a
                  href="#teknologi-second-life"
                  className="inline-flex min-h-[50px] shrink-0 items-center justify-center gap-2 rounded-full border border-[#A7F3D0]/30 bg-white/10 px-6 py-3 text-sm font-semibold text-[#F8FAF8] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#A7F3D0]/55 hover:bg-white/16 whitespace-nowrap"
                >
                  <span>Jelajahi Fitur</span>
                </a>
              </motion.div>

              <motion.div
                initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: prefersReduced ? 0 : 0.6, delay: 0.36, ease: SL_EASE }}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-xs text-[#A7F3D0]/85"
              >
                <span>5 Provinsi Kalimantan</span>
                <span aria-hidden="true">·</span>
                <span>Pencocokan AI Real-time</span>
                <span aria-hidden="true">·</span>
                <span>Data Aktual Terverifikasi</span>
              </motion.div>
            </div>
          </div>
        </section>

        {/* Overlapping Floating Glass Smart Search Bar (2-row crisp mobile -> 1-row floating pill desktop) */}
        <motion.form
          onSubmit={handleSearchSubmit}
          initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReduced ? 0 : 0.55, delay: 0.28, ease: SL_EASE }}
          className="relative z-20 mx-auto -mt-7 w-[94%] max-w-4xl sm:-mt-8"
        >
          <div className="flex flex-col gap-2 rounded-[24px] border border-[#064E3B]/12 bg-white/96 p-2.5 shadow-[0_20px_48px_rgba(2,44,34,0.14)] backdrop-blur-xl sm:flex-row sm:items-center sm:gap-2.5 sm:rounded-full sm:p-2 sm:pl-5">
            {/* Row 1 on mobile (Search input + Submit); flattened via sm:contents on desktop */}
            <div className="flex w-full items-center gap-2 border-b border-[#064E3B]/10 pb-2 sm:contents">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:order-2">
                <Search
                  className="h-4 w-4 shrink-0 text-[#3F5951]"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => onChangeSearch(e.target.value)}
                  placeholder="Cari material, organik, atau layanan..."
                  aria-label="Cari material, organik, atau layanan"
                  className="w-full min-w-0 bg-transparent text-sm font-medium text-[#172B25] placeholder:text-[#526B63] outline-none"
                />
              </div>

              <button
                type="submit"
                aria-label="Cari"
                className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#064E3B] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#047857] sm:order-4 sm:h-10 sm:px-5 sm:text-sm"
              >
                <Search className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
                <span>Cari</span>
              </button>
            </div>

            {/* Row 2 on mobile (Location + Voice/Camera tools); flattened via sm:contents on desktop */}
            <div className="flex w-full items-center justify-between gap-2 sm:contents">
              <label className="flex shrink-0 items-center gap-1.5 sm:order-1 sm:border-r sm:border-[#064E3B]/12 sm:pr-3.5">
                <MapPin className="h-4 w-4 shrink-0 text-[#064E3B]" aria-hidden="true" />
                <span className="sr-only">Pilih lokasi wilayah</span>
                <select
                  value={locationSelectHasCurrent ? selectedLocationValue : 'semua'}
                  onChange={(e) =>
                    onChangeLocation(e.target.value as SupportedLocation | 'semua')
                  }
                  aria-label="Pilih lokasi wilayah"
                  className="max-w-[165px] cursor-pointer appearance-none bg-transparent pr-1 text-xs font-bold text-[#064E3B] outline-none sm:max-w-[145px] sm:text-sm"
                >
                  {LOCATION_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.value === '64.72' ? 'Samarinda' : opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 text-[#3F5951]"
                  aria-hidden="true"
                />
              </label>

              <div className="flex items-center gap-1.5 sm:order-3">
                {voiceSupported && (
                  <button
                    type="button"
                    onClick={handleToggleVoiceSearch}
                    aria-label={isListening ? 'Hentikan pencarian suara' : 'Cari dengan suara'}
                    title={isListening ? 'Mendengarkan...' : 'Pencarian suara'}
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors sm:h-10 sm:w-10 ${
                      isListening
                        ? 'bg-[#D12C4A] text-white'
                        : 'bg-[#E8EEEA] text-[#064E3B] hover:bg-[#D1FAE5]'
                    }`}
                  >
                    {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onOpenScan}
                  aria-label="Cari dengan foto material"
                  title="Pencarian gambar & analisis material"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#E8EEEA] text-[#064E3B] transition-colors hover:bg-[#D1FAE5] sm:h-10 sm:w-10"
                >
                  <Camera className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {searchFocused && (
            <div className="sl-dropdown-in absolute right-0 left-0 mt-2.5 overflow-hidden rounded-2xl border border-[#064E3B]/10 bg-white/98 p-3.5 shadow-[0_20px_50px_rgba(2,44,34,0.14)] backdrop-blur-xl">
              <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
                <p className="text-[11px] font-semibold text-[#3F5951]">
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
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#047857] hover:text-[#064E3B]"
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
                    className="rounded-lg bg-[#E8EEEA] px-3 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white"
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}
        </motion.form>
      </div>

      {/* 2. LIGHT MINIMALIST — Editorial AI Agent Introduction + Line Draw Accent */}
      <ScrollReveal>
        <section
          aria-label="Pengenalan AI Agent Second Life"
          className="relative grid gap-8 overflow-hidden rounded-[28px] border border-[#064E3B]/10 bg-white p-7 shadow-[0_14px_40px_rgba(2,44,34,0.04)] sm:p-10 lg:grid-cols-12 lg:items-center"
        >
          <div className="space-y-4 lg:col-span-7">
            <p className="text-xs font-semibold text-[#047857]">
              Second Life AI Agent
            </p>
            <h2 className="font-heading text-2xl font-bold leading-tight tracking-tight text-[#172B25] sm:text-3xl lg:text-4xl [text-wrap:balance]">
              Asisten Cerdas untuk Kebutuhan Produksi &amp; Hidup Berkelanjutan.
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-[#3F5951] sm:text-[15px]">
              Sampaikan kebutuhanmu dalam bahasa sehari-hari. AI Agent menelusuri database nyata, membandingkan kecocokan material, dan menyajikan opsi terbaik tanpa mengarang stok.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <MagneticButton
                onClick={() =>
                  onOpenAgent(
                    'Saya membutuhkan kain katun warna putih sebanyak 20 meter di Kalimantan Timur.',
                  )
                }
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#064E3B] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#047857]"
              >
                <Sparkles className="h-4 w-4 text-[#A7F3D0]" aria-hidden="true" />
                Coba Contoh Pertanyaan
              </MagneticButton>
              <button
                type="button"
                onClick={() => onOpenTab('agent')}
                className="text-sm font-semibold text-[#064E3B] underline decoration-[#047857]/35 underline-offset-4 transition-colors hover:text-[#047857]"
              >
                Buka Workspace Penuh
              </button>
            </div>
          </div>

          <div className="relative space-y-4 rounded-[22px] bg-[#F2F7F4] p-6 lg:col-span-5">
            {/* Organic decorative line draw connector */}
            <svg
              aria-hidden="true"
              viewBox="0 0 240 24"
              className="h-5 w-full text-[#047857]/45"
            >
              <LineDrawPath d="M 4 12 C 60 2, 110 22, 170 10 C 200 4, 220 12, 236 12" />
            </svg>
            <p className="text-xs font-semibold text-[#064E3B]">
              Contoh Permintaan Pengguna
            </p>
            <p className="text-sm leading-relaxed font-semibold text-[#172B25]">
              “Saya membutuhkan kain katun warna putih sebanyak 20 meter di Kalimantan Timur.”
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#064E3B]/10 pt-3 text-xs text-[#3F5951]">
              <span>Kain katun</span>
              <span aria-hidden="true">·</span>
              <span>Putih</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">20 meter</span>
              <span aria-hidden="true">·</span>
              <span>Kalimantan Timur</span>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* 3. DARK IMMERSIVE ASYMMETRIC BENTO — Teknologi Utama dengan Visualisasi Unik */}
      <section
        id="teknologi-second-life"
        className="sl-dark-forest-panel scroll-mt-24 rounded-[28px] p-5 text-white shadow-[0_24px_64px_rgba(2,44,34,0.2)] sm:rounded-[34px] sm:p-10 lg:p-12"
      >
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Sticky left narrative panel */}
          <div className="space-y-5 lg:sticky lg:top-24 lg:col-span-5">
            <ScrollReveal>
              <p className="text-xs font-semibold text-[#6EE7B7]">
                Teknologi Utama
              </p>
              <h2 className="font-heading mt-2 text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl [text-wrap:balance]">
                Kecerdasan yang Dapat Diverifikasi.
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[#D1FAE5]/85 sm:text-[15px]">
                Setiap rekomendasi dihitung dengan rumus transparan dan data aktual di server — dirancang untuk membantu keputusan nyata pelaku UMKM tanpa klaim buatan.
              </p>
              <svg
                aria-hidden="true"
                viewBox="0 0 260 36"
                className="mt-5 h-8 w-56 text-[#6EE7B7]/45"
              >
                <LineDrawPath d="M 4 28 Q 70 4, 130 20 T 256 10" />
              </svg>
            </ScrollReveal>
          </div>

          {/* Right asymmetric interactive bento grid */}
          <StaggerGroup className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {/* Featured Card 00: AI Agent Query-to-Match Visual */}
            <StaggerItem className="sm:col-span-2">
              <button
                type="button"
                onClick={() =>
                  onOpenAgent(
                    'Carikan bahan tekstil sisa katun putih minimal 15 meter di Kalimantan Timur beserta estimasi jaraknya.',
                  )
                }
                className="sl-dark-glass group flex w-full flex-col justify-between gap-5 rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-[#6EE7B7]/50 sm:p-6"
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="space-y-1.5">
                    <p className="font-mono text-xs font-semibold text-[#6EE7B7] tabular-nums">
                      00 · Second Life AI Agent
                    </p>
                    <h3 className="font-heading text-lg font-bold text-white sm:text-xl">
                      Pencocokan Cerdas Berbasis Database Aktual
                    </h3>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-[#6EE7B7]/35 bg-[#064E3B]/70 px-3.5 py-1.5 text-xs font-semibold text-[#D1FAE5] transition-colors group-hover:bg-[#047857]">
                    <Bot className="h-3.5 w-3.5 text-[#6EE7B7]" aria-hidden="true" />
                    Buka AI Agent
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </div>

                {/* Live pipeline simulation preview */}
                <div className="grid gap-2.5 rounded-2xl border border-white/10 bg-[#022C22]/55 p-3.5 sm:grid-cols-3 sm:items-center">
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                    <p className="text-[11px] font-semibold tracking-wider text-[#A7F3D0]/80 uppercase">
                      Permintaan Alami
                    </p>
                    <p className="mt-0.5 truncate text-xs font-medium text-white">
                      &ldquo;Katun putih 15m Kaltim&rdquo;
                    </p>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-[#6EE7B7]/20 bg-[#064E3B]/45 px-3 py-2">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#6EE7B7]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold tracking-wider text-[#6EE7B7] uppercase">
                        Verifikasi Server
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[#D1FAE5]/90">
                        Filter Stok · Haversine
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                    <p className="text-[11px] font-semibold tracking-wider text-[#A7F3D0]/80 uppercase">
                      Hasil Transparan
                    </p>
                    <p className="mt-0.5 truncate text-xs font-medium text-white">
                      Listing Nyata + Opsi Alternatif
                    </p>
                  </div>
                </div>
              </button>
            </StaggerItem>

            {/* Card 01: Compatibility Score with SVG Radial Gauge & 4 Weight Bars */}
            <StaggerItem className="h-full">
              <button
                type="button"
                onClick={() => onOpenTab('compatibility')}
                className="sl-dark-glass group flex h-full w-full flex-col justify-between gap-5 rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-[#6EE7B7]/45 sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <p className="font-mono text-xs font-semibold text-[#6EE7B7] tabular-nums">
                      01 · Compatibility Score
                    </p>
                    <h3 className="font-heading text-lg font-bold leading-snug text-white">
                      Skor Kecocokan Deterministik
                    </h3>
                  </div>
                  {/* Illustrative compatibility gauge mark (without fabricated static score) */}
                  <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                    <svg viewBox="0 0 48 48" className="h-14 w-14 -rotate-90" aria-hidden="true">
                      <circle cx="24" cy="24" r="19" fill="none" stroke="rgba(167,243,208,0.16)" strokeWidth="4" />
                      <circle
                        cx="24"
                        cy="24"
                        r="19"
                        fill="none"
                        stroke="#6EE7B7"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray="119.38"
                        strokeDashoffset="24"
                      />
                    </svg>
                    <Sparkles className="absolute h-4 w-4 text-[#A7F3D0]" aria-hidden="true" />
                  </div>
                </div>

                {/* 4 transparent weight bars */}
                <div className="space-y-2">
                  {[
                    { label: 'Jenis', pct: '30%', w: 'w-[85%]' },
                    { label: 'Warna', pct: '25%', w: 'w-[72%]' },
                    { label: 'Kondisi', pct: '20%', w: 'w-[62%]' },
                    { label: 'Stok', pct: '25%', w: 'w-[78%]' },
                  ].map((bar) => (
                    <div key={bar.label} className="grid grid-cols-[54px_1fr_32px] items-center gap-2 text-[11px]">
                      <span className="text-[#D1FAE5]/80">{bar.label}</span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div className={`h-full rounded-full bg-[#6EE7B7] ${bar.w}`} />
                      </div>
                      <span className="font-mono text-right text-[#A7F3D0] tabular-nums">{bar.pct}</span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between border-t border-white/12 pt-3.5 text-xs font-semibold">
                  <span className="text-[#A7F3D0]/85">Skor 0–100 teraudit</span>
                  <span className="inline-flex items-center gap-1 text-white transition-transform duration-200 group-hover:translate-x-1">
                    Hitung Skor
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            </StaggerItem>

            {/* Card 02: Smart Distance with Kalimantan Haversine Connectivity Vector */}
            <StaggerItem className="h-full">
              <button
                type="button"
                onClick={() => onOpenTab('map')}
                className="sl-dark-glass group flex h-full w-full flex-col justify-between gap-5 rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-[#6EE7B7]/45 sm:p-6"
              >
                <div className="space-y-1.5">
                  <p className="font-mono text-xs font-semibold text-[#6EE7B7] tabular-nums">
                    02 · Smart Distance
                  </p>
                  <h3 className="font-heading text-lg font-bold leading-snug text-white">
                    Jaringan Lintas 5 Provinsi Kalimantan
                  </h3>
                </div>

                {/* Connectivity node diagram */}
                <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#022C22]/55 p-3.5">
                  <svg viewBox="0 0 220 74" className="h-16 w-full" aria-hidden="true">
                    <path
                      d="M 28 48 Q 74 16 118 32 T 194 24"
                      fill="none"
                      stroke="rgba(110,231,183,0.45)"
                      strokeWidth="1.5"
                      strokeDasharray="4 4"
                    />
                    <path
                      d="M 74 58 L 118 32 L 154 54"
                      fill="none"
                      stroke="rgba(167,243,208,0.28)"
                      strokeWidth="1.2"
                    />
                    {[
                      { cx: 28, cy: 48, label: 'PTK' },
                      { cx: 74, cy: 58, label: 'BJM' },
                      { cx: 118, cy: 32, label: 'SMD' },
                      { cx: 154, cy: 54, label: 'BPN' },
                      { cx: 194, cy: 24, label: 'TRK' },
                    ].map((node) => (
                      <g key={node.label}>
                        <circle cx={node.cx} cy={node.cy} r="4.5" fill="#6EE7B7" />
                        <circle cx={node.cx} cy={node.cy} r="8" fill="rgba(110,231,183,0.2)" />
                        <text
                          x={node.cx}
                          y={node.cy - 9}
                          textAnchor="middle"
                          fill="#D1FAE5"
                          fontSize="7.5"
                          fontWeight="600"
                        >
                          {node.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                  <p className="mt-1 text-[11px] text-[#D1FAE5]/80">
                    Hitung jarak garis lurus Haversine antar area kabupaten/kota secara jujur.
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-white/12 pt-3.5 text-xs font-semibold">
                  <span className="text-[#A7F3D0]/85">Koordinat referensi jujur</span>
                  <span className="inline-flex items-center gap-1 text-white transition-transform duration-200 group-hover:translate-x-1">
                    Buka Peta
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            </StaggerItem>

            {/* Card 03 & 04: Smart Alternatives & Impact Estimator */}
            {TECH_FEATURES.slice(2).map((feat) => {
              const cardInner = (
                <>
                  <div className="space-y-2">
                    <p className="font-mono text-xs font-semibold text-[#6EE7B7] tabular-nums">
                      {feat.number} · {feat.name}
                    </p>
                    <h3 className="font-heading text-lg font-bold leading-snug text-white">
                      {feat.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#D1FAE5]/85 sm:text-[13px]">
                      {feat.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-white/12 pt-3.5 text-xs font-semibold">
                    <span className="text-[#A7F3D0]/85">{feat.meta}</span>
                    <span className="inline-flex shrink-0 items-center gap-1 text-white transition-transform duration-200 group-hover:translate-x-1">
                      {feat.cta}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </>
              );

              return (
                <StaggerItem key={feat.id} className="h-full">
                  {'href' in feat ? (
                    <a
                      href={feat.href}
                      className="sl-dark-glass group flex h-full flex-col justify-between gap-5 rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-[#6EE7B7]/45 sm:p-6"
                    >
                      {cardInner}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTab(feat.tab)}
                      className="sl-dark-glass group flex h-full w-full flex-col justify-between gap-5 rounded-[24px] p-5 text-left transition-all duration-200 hover:-translate-y-1 hover:border-[#6EE7B7]/45 sm:p-6"
                    >
                      {cardInner}
                    </button>
                  )}
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </div>
      </section>

      {/* 4. HORIZONTAL SCROLL SHOWCASE — Eksplorasi Ekosistem (Touch-Friendly Snap) */}
      <section aria-label="Kategori utama" className="space-y-5">
        <ScrollReveal className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold text-[#047857]">Eksplorasi Ekosistem</p>
            <h2 className="font-heading mt-1 text-2xl font-bold tracking-tight text-[#172B25] sm:text-3xl">
              Tiga Pilar Sirkular Second Life.
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenTab('category')}
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:text-[#047857]"
          >
            Lihat Semua Kategori
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </ScrollReveal>

        <div className="sl-hide-scrollbar -mx-3.5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-3.5 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0">
          {SHOWCASE_CATEGORIES.map((cat, idx) => {
            const Icon = cat.icon;
            return (
              <ClipReveal
                key={cat.group}
                delay={idx * 0.08}
                className="w-[82vw] max-w-[360px] shrink-0 snap-center md:w-auto md:max-w-none"
              >
                <button
                  type="button"
                  onClick={() => onSelectGroup(cat.group)}
                  className="group relative flex aspect-[4/3] w-full flex-col justify-between overflow-hidden rounded-[24px] bg-[#022C22] p-6 text-left text-white shadow-[0_14px_38px_rgba(2,44,34,0.14)]"
                >
                  <img
                    src={cat.img}
                    alt={`${cat.title} — ${cat.subtitle}`}
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 h-full w-full transition-transform duration-700 group-hover:scale-105 ${cat.imgClass}`}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-[#022C22]/92 via-[#022C22]/45 to-[#022C22]/18"
                  />

                  <div className="relative z-10 flex w-full items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-[#A7F3D0] tabular-nums">
                      {cat.index} · {cat.kicker}
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 backdrop-blur-md">
                      <Icon className="h-4 w-4 text-white" strokeWidth={1.8} />
                    </span>
                  </div>

                  <div className="relative z-10 space-y-2">
                    <h3 className="font-heading text-xl font-bold tracking-tight sm:text-2xl">
                      {cat.title}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-[#D1FAE5]/90">
                      {cat.subtitle}
                    </p>
                    <span className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-[#6EE7B7] transition-transform duration-200 group-hover:translate-x-1">
                      {cat.ctaLabel}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              </ClipReveal>
            );
          })}
        </div>
      </section>

      {/* 5. LIGHT MINIMALIST — Pilihan untuk Kamu (Live DB Listings) */}
      <section ref={recommendedRef} className="scroll-mt-20 space-y-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold text-[#047857]">Katalog Langsung</p>
            <h2 className="font-heading mt-1 text-2xl font-bold tracking-tight text-[#172B25] sm:text-3xl">
              Pilihan untuk Kamu
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenTab('compatibility')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#064E3B] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#A7F3D0]" aria-hidden="true" />
              Find Your Material Match
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#E8EEEA] px-4 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#D1FAE5]"
            >
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Peta &amp; Direktori
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('intelligence')}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#064E3B]/14 bg-white px-4 py-1.5 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#F2F7F4]"
            >
              <Bot className="h-3.5 w-3.5 text-[#047857]" aria-hidden="true" />
              Analisis Material AI
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div
            className="sl-hide-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-[#E8EEEA]/75 p-1"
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
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
                    active
                      ? 'bg-[#064E3B] text-white shadow-sm'
                      : 'text-[#3F5951] hover:bg-white/80 hover:text-[#064E3B]'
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
                className="min-h-[38px] rounded-xl border border-[#064E3B]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#172B25] outline-none"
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
                className="min-h-[38px] rounded-xl border border-[#064E3B]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#172B25] outline-none"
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
                className="min-h-[38px] rounded-xl border border-[#064E3B]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#172B25] outline-none"
              >
                <option value="available">Tersedia</option>
                <option value="all">Semua Status</option>
              </select>
            )}
            <select
              value={sortMode}
              onChange={(e) => onChangeSort(e.target.value)}
              aria-label="Urutkan"
              className="min-h-[38px] rounded-xl border border-[#064E3B]/12 bg-white px-3 py-1.5 text-xs font-semibold text-[#172B25] outline-none"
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
          <ContextualSkeleton
            variant="cards"
            count={6}
            label="Memuat katalog material & layanan..."
          />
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
                  className="min-h-[44px] rounded-full border border-[#064E3B]/20 bg-white px-7 py-2.5 text-sm font-semibold text-[#064E3B] transition-colors hover:bg-[#064E3B] hover:text-white disabled:opacity-60"
                >
                  {loadingMore ? 'Memuat lainnya...' : 'Muat Listing Lainnya'}
                </button>
                {typeof totalCount === 'number' && (
                  <p className="text-xs font-medium text-[#3F5951] tabular-nums">
                    Menampilkan {items.length} dari {totalCount} listing
                  </p>
                )}
              </div>
            )}
          </div>
        ) : hasAnyActiveFilter ? (
          <div className="flex flex-col items-center gap-3 rounded-3xl border border-[#064E3B]/10 bg-white p-8 text-center">
            <h3 className="font-heading text-lg font-semibold text-[#172B25]">
              Belum ada listing yang sesuai filter ini
            </h3>
            <p className="max-w-md text-sm text-[#3F5951]">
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
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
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
                className="min-h-[42px] rounded-full border border-[#064E3B]/18 bg-white px-5 py-2 text-xs font-semibold text-[#064E3B] hover:bg-[#E8EEEA]"
              >
                Reset Filter
              </button>
            </div>
          </div>
        ) : (
          <StaggerGroup className="grid gap-4 md:grid-cols-3">
            {RECOMMENDATION_SLOTS.map((slot) => {
              const Icon = slot.icon;
              return (
                <StaggerItem key={slot.key}>
                  <div className="flex h-full flex-col justify-between gap-5 rounded-[24px] border border-[#064E3B]/10 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#047857]/30">
                    <div className="space-y-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E8EEEA] text-[#064E3B]">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="space-y-1">
                        <p className="text-xs font-medium text-[#047857]">
                          {slot.label} · Database langsung
                        </p>
                        <h3 className="font-heading text-base font-bold text-[#172B25]">
                          {slot.title}
                        </h3>
                        <p className="text-xs leading-relaxed text-[#3F5951]">
                          {slot.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 border-t border-[#064E3B]/10 pt-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenTab('materials')}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-[#064E3B] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
                      >
                        Tambah Listing
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenAgent(slot.prompt)}
                        className="inline-flex min-h-[38px] items-center gap-1 text-xs font-semibold text-[#064E3B] transition-colors hover:text-[#047857]"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        Tanya AI
                      </button>
                    </div>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        )}
      </section>

      {recentlyViewedItems.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-[#047857]" aria-hidden="true" />
              <h2 className="font-heading text-lg font-bold text-[#172B25]">
                Terakhir Dilihat
              </h2>
            </div>
            {onClearRecentlyViewed && (
              <button
                type="button"
                onClick={onClearRecentlyViewed}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-[#064E3B]/14 bg-white px-3.5 py-1 text-xs font-semibold text-[#3F5951] hover:text-[#A11D38]"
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

      {/* 6. REGIONAL DISCOVERY — 5 Provinsi Kalimantan */}
      <ScrollReveal>
        <section
          aria-label="Jangkauan wilayah seluruh Kalimantan"
          className="rounded-[28px] border border-[#064E3B]/10 bg-white p-6 sm:p-9"
        >
          <div className="flex flex-col justify-between gap-4 border-b border-[#064E3B]/10 pb-5 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-semibold text-[#047857]">Regional Discovery</p>
              <h2 className="font-heading mt-1 text-2xl font-bold tracking-tight text-[#172B25]">
                Menjangkau 5 Provinsi Pulau Kalimantan.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#064E3B] hover:text-[#047857]"
            >
              Lihat Peta Kalimantan <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <StaggerGroup className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {KALIMANTAN_PROVINCES.map((prov) => {
              const active = location === prov.id;
              return (
                <StaggerItem key={prov.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onChangeLocation(prov.id);
                      recommendedRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                      });
                    }}
                    className={`flex w-full flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                      active
                        ? 'border-[#064E3B] bg-[#064E3B] text-white'
                        : 'border-[#064E3B]/10 bg-[#F8FAF8] text-[#172B25] hover:border-[#047857]/35 hover:bg-white'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        active ? 'text-[#A7F3D0]' : 'text-[#047857]'
                      }`}
                    >
                      {prov.regencyCount} kab/kota
                    </span>
                    <span className="font-heading text-sm font-bold leading-snug">
                      {prov.name}
                    </span>
                    <span
                      className={`text-[11px] ${
                        active ? 'text-[#D1FAE5]/85' : 'text-[#3F5951]'
                      }`}
                    >
                      Ibu kota: {prov.capital}
                    </span>
                  </button>
                </StaggerItem>
              );
            })}
          </StaggerGroup>
        </section>
      </ScrollReveal>

      {/* 7. ABOUT SECOND LIFE — Interactive Card Stack + Clean Benefits Grid */}
      <ScrollReveal>
        <section
          id="about-second-life"
          aria-label="About Second Life"
          className="space-y-12 rounded-[28px] border border-[#064E3B]/10 bg-[#F2F7F4] p-6 sm:rounded-[34px] sm:p-10 lg:p-12"
        >
          <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
            <div className="space-y-5 lg:col-span-6">
              <p className="text-xs font-semibold text-[#047857]">About Second Life</p>
              <h2 className="font-heading text-2xl font-bold leading-[1.15] tracking-tight text-[#172B25] sm:text-4xl [text-wrap:balance]">
                Memberikan Kehidupan Baru untuk{' '}
                <span
                  className="font-semibold italic text-[#064E3B]"
                  style={{ fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.08em' }}
                >
                  Setiap Peluang.
                </span>
              </h2>
              <p className="max-w-xl text-sm leading-relaxed text-[#3F5951] sm:text-[15px]">
                Second Life adalah platform digital berbasis teknologi yang menghubungkan kebutuhan UMKM dengan potensi material, produk, dan layanan melalui pendekatan yang lebih cerdas dan berkelanjutan.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#064E3B]/12 pt-5">
                <div className="space-y-1.5">
                  <h3 className="font-heading text-sm font-bold text-[#064E3B]">
                    Mengapa Second Life Hadir?
                  </h3>
                  <p className="text-xs leading-relaxed text-[#3F5951] sm:text-[13px]">
                    Kami menciptakan ekosistem yang menghubungkan sumber daya yang tersedia dengan kebutuhan nyata masyarakat dan pelaku UMKM agar pemanfaatan material menjadi lebih optimal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenTab('about')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] underline decoration-[#047857]/35 underline-offset-4 transition-colors hover:text-[#047857]"
                >
                  Pelajari Kisah &amp; Visi Kami
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <CardStackShowcase items={PILLAR_STACK_ITEMS} />
            </div>
          </div>

          <div className="grid grid-cols-1 divide-y divide-[#064E3B]/10 border-t border-[#064E3B]/10 pt-4 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            {BENEFIT_ITEMS.map((benefit, idx) => {
              const Icon = benefit.icon;
              return (
                <div
                  key={benefit.title}
                  className={`flex flex-col items-start gap-3 p-5 ${
                    idx < 2 ? 'sm:border-b sm:border-[#064E3B]/10 lg:border-b-0' : ''
                  } ${idx % 2 === 0 ? 'sm:border-r sm:border-[#064E3B]/10 lg:border-r-0' : ''}`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-[#064E3B]">
                    <Icon className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <div className="space-y-1">
                    <h3 className="font-heading text-sm font-bold text-[#172B25]">
                      {benefit.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#3F5951]">
                      {benefit.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* 8. NATURE-TECH ARCHITECTURAL STATEMENT — ClipReveal + Dark Scrim */}
      <ClipReveal className="rounded-[28px] sm:rounded-[34px]">
        <section
          aria-label="Our Vision"
          className="relative overflow-hidden bg-[#022C22] shadow-[0_22px_54px_rgba(2,44,34,0.2)]"
        >
          <img
            src={GENERATED_IMAGES.ecosystemBiosphere}
            alt="Paviliun biosfer kaca futuristik di tengah hutan hujan tropis berkabut dengan kolam basalt reflektif"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#022C22]/94 via-[#064E3B]/72 to-transparent"
          />
          <div className="relative z-10 flex min-h-[280px] flex-col justify-center px-6 py-12 sm:min-h-[340px] sm:px-12 sm:py-16 lg:max-w-2xl">
            <p className="text-xs font-semibold text-[#6EE7B7]">Our Vision</p>
            <h2 className="font-heading mt-3 text-2xl font-bold leading-[1.12] tracking-tight text-white sm:text-4xl [text-wrap:balance]">
              Building a More{' '}
              <span
                className="font-semibold italic text-[#A7F3D0]"
                style={{ fontFamily: '"Cormorant Garamond", Georgia, serif', fontSize: '1.1em' }}
              >
                Sustainable Future.
              </span>
            </h2>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#D1FAE5]/92 sm:text-[15px]">
              Setiap sumber daya memiliki potensi dan setiap peluang dapat menciptakan perubahan. Melalui harmoni alam dan inovasi teknologi, Second Life mendorong masa depan yang lebih terhubung dan produktif.
            </p>
          </div>
        </section>
      </ClipReveal>

      {/* 9. LIVE DATABASE IMPACT + TRANSPARENT ESTIMATOR */}
      <ScrollReveal>
        <section
          id="impact-estimator-section"
          aria-label="Dampak keberlanjutan Second Life"
          className="scroll-mt-24 space-y-6 rounded-[28px] border border-[#064E3B]/10 bg-white p-6 sm:p-9"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold text-[#047857]">Dampak Aktual Database</p>
              <h2 className="font-heading mt-1 text-2xl font-bold tracking-tight text-[#172B25]">
                Langkah Kecil, Dampak yang Lebih Besar.
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#3F5951] sm:text-sm">
                Angka berikut diperbarui langsung dari transaksi dan stok aktual di database platform (tanpa data buatan).
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('category')}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#064E3B] hover:text-[#047857]"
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
            ].map((stat, idx) => (
              <div
                key={stat.label}
                className={`rounded-2xl border border-[#064E3B]/8 bg-[#F2F7F4] px-4 py-4 text-center ${
                  idx === 4 ? 'col-span-2 sm:col-span-1' : ''
                }`}
              >
                <p className="font-mono text-2xl font-bold text-[#064E3B]">
                  <CountUpNumber value={stat.value} loading={impactLoading} />
                </p>
                <p className="mt-1 text-[11px] font-medium text-[#3F5951]">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>

          <MaterialImpactEstimator />
        </section>
      </ScrollReveal>

      {/* 10. FINAL IMMERSIVE CTA — Parallax Horizon */}
      <ScrollReveal>
        <section className="relative overflow-hidden rounded-[28px] bg-[#022C22] shadow-[0_24px_60px_rgba(2,44,34,0.22)]">
          <ParallaxLayer offset={20} className="absolute inset-0">
            <img
              src={GENERATED_IMAGES.ctaOceanIsland}
              alt="Pemandangan lautan jernih dan pulau tropis hijau"
              referrerPolicy="no-referrer"
              className="h-[118%] w-full -translate-y-[9%] object-cover object-center"
            />
          </ParallaxLayer>
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#022C22]/94 via-[#064E3B]/74 to-[#022C22]/32"
          />
          <div className="relative z-10 flex min-h-[240px] flex-col items-start justify-between gap-6 p-7 sm:min-h-[272px] sm:flex-row sm:items-center sm:p-12">
            <div className="max-w-xl space-y-2.5 text-white">
              <h2 className="font-heading text-2xl font-bold leading-tight tracking-tight sm:text-3xl lg:text-4xl [text-wrap:balance]">
                Mulai Temukan Kemungkinan Baru Bersama AI.
              </h2>
              <p className="text-xs leading-relaxed text-[#D1FAE5]/90 sm:text-sm">
                Biarkan Second Life AI membantumu menemukan material, layanan, dan peluang yang tepat.
              </p>
            </div>
            <MagneticButton
              onClick={() => onOpenAgent()}
              className="sl-ai-cta-btn group inline-flex min-h-[50px] shrink-0 items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold text-white whitespace-nowrap"
            >
              <Sparkles className="h-4 w-4 text-[#D1FAE5]" aria-hidden="true" />
              <span>Mulai dengan AI Agent</span>
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </MagneticButton>
          </div>
        </section>
      </ScrollReveal>

      {/* 11. CLEAN EDITORIAL FOOTER — Official Locked Brand Logo */}
      <footer className="rounded-[26px] border border-[#064E3B]/10 bg-white px-6 py-9 sm:px-10">
        <div className="flex flex-col items-center justify-between gap-6 text-center sm:flex-row sm:items-start sm:text-left">
          <div className="flex max-w-sm flex-col items-center gap-2.5 sm:items-start">
            <BrandLogo variant="stacked" sizeClass="h-16 sm:h-[72px] w-auto" />
            <p className="text-xs leading-relaxed text-[#3F5951]">
              Platform hidup berkelanjutan berbasis AI yang menghubungkan Textile, Organic, dan Service bersama komunitas Kalimantan.
            </p>
            <p className="text-xs font-semibold text-[#064E3B]">
              Live. Explore. Be Yourself.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 pt-1 text-xs font-semibold text-[#3F5951] sm:justify-end">
            <button
              type="button"
              onClick={() => onOpenTab('about')}
              className="transition-colors hover:text-[#064E3B]"
            >
              Tentang Kami
            </button>
            <button
              type="button"
              onClick={() => onSelectGroup('ITEMS')}
              className="transition-colors hover:text-[#064E3B]"
            >
              Textile
            </button>
            <button
              type="button"
              onClick={() => onSelectGroup('FOOD')}
              className="transition-colors hover:text-[#064E3B]"
            >
              Organic
            </button>
            <button
              type="button"
              onClick={() => onSelectGroup('SERVICE')}
              className="transition-colors hover:text-[#064E3B]"
            >
              Service
            </button>
            <button
              type="button"
              onClick={() => onOpenAgent()}
              className="inline-flex items-center gap-1 transition-colors hover:text-[#064E3B]"
            >
              <Sparkles className="h-3 w-3 text-[#047857]" aria-hidden="true" />
              AI Agent
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('map')}
              className="transition-colors hover:text-[#064E3B]"
            >
              Peta &amp; Direktori
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('faq')}
              className="transition-colors hover:text-[#064E3B]"
            >
              FAQ
            </button>
          </div>
        </div>
        <div className="mt-6 flex flex-col items-center justify-between gap-2 border-t border-[#064E3B]/10 pt-4 text-[11px] font-medium text-[#526B63] sm:flex-row">
          <span>&copy; {new Date().getFullYear()} Second Life. Hak cipta dilindungi.</span>
          <span>Ekosistem Sirkular Samarinda &amp; Kalimantan</span>
        </div>
      </footer>
    </div>
  );
}
