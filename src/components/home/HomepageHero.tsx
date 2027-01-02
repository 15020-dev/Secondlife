import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Camera,
  ChevronDown,
  MapPin,
  Mic,
  MicOff,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'framer-motion';
import {
  formatLocationLabel,
  GENERATED_IMAGES,
  LOCATION_FILTER_OPTIONS,
  type SupportedLocation,
} from '../../shared/constants.ts';
import type { MaterialRecord } from '../../lib/api.ts';
import { SL_EASE } from '../MotionPrimitives.tsx';

interface HomepageHeroProps {
  items: MaterialRecord[];
  location: SupportedLocation | 'semua';
  onChangeLocation: (loc: SupportedLocation | 'semua') => void;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
  onSubmitSearch: () => void;
  onOpenScan: () => void;
  onOpenAgent: (presetPrompt?: string) => void;
  onExploreEcosystem: () => void;
  listening: boolean;
  onToggleVoice: () => void;
  speechSupported: boolean;
  voiceError: string | null;
  liveAvailableCount: number | null;
  liveMatchedCount: number | null;
}

export function HomepageHero({
  items,
  location,
  onChangeLocation,
  searchQuery,
  onChangeSearch,
  onSubmitSearch,
  onOpenScan,
  onOpenAgent,
  onExploreEcosystem,
  listening,
  onToggleVoice,
  speechSupported,
  voiceError,
  liveAvailableCount,
  liveMatchedCount,
}: HomepageHeroProps) {
  const prefersReduced = useReducedMotion();
  const isCompact =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(max-width: 639px)').matches);
  const disableParallax = Boolean(prefersReduced) || isCompact;
  const sectionRef = useRef<HTMLElement>(null);
  const [searchFocused, setSearchFocused] = useState(false);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });

  const bgY = useTransform(scrollYProgress, [0, 1], ['0%', '12%']);
  const bgScale = useTransform(scrollYProgress, [0, 1], [1.02, 1.09]);
  const copyY = useTransform(scrollYProgress, [0, 1], ['0%', '14%']);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.78], [1, 0.25]);

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    const seen = new Set<string>();
    const results: string[] = [];
    for (const item of items) {
      const candidates = [item.name, item.category, item.materialType];
      for (const c of candidates) {
        if (!c) continue;
        const lower = c.toLowerCase();
        if (lower.includes(q) && !seen.has(lower)) {
          seen.add(lower);
          results.push(c);
          if (results.length >= 5) return results;
        }
      }
    }
    return results;
  }, [items, searchQuery]);

  const activeLocationDisplay =
    !location || location === 'semua' || location === 'indonesia' || location === 'all_indonesia'
      ? 'Seluruh Indonesia'
      : formatLocationLabel(location);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    onSubmitSearch();
  };

  return (
    <section
      ref={sectionRef}
      aria-label="Pembuka Second Life"
      className="relative w-full overflow-x-clip bg-[#F4F8F5] dark:bg-[#081A15]"
    >
      {/* Full-Bleed Cinematic Nusantara Landscape Stage */}
      <div className="relative flex min-h-[min(74vh,640px)] w-full flex-col justify-between overflow-hidden sm:min-h-[min(88vh,820px)]">
        {/* Background Landscape with Subtle Parallax */}
        <motion.div
          style={disableParallax ? undefined : { y: bgY, scale: bgScale }}
          className="pointer-events-none absolute inset-0"
        >
          <img
            src={GENERATED_IMAGES.kalimantanHero}
            alt="Pegunungan hijau berkabut, hutan tropis rimbun, dan danau jernih Indonesia di bawah cahaya matahari pagi"
            fetchPriority="high"
            decoding="async"
            referrerPolicy="no-referrer"
            className={`h-full w-full object-cover object-[center_45%] ${
              disableParallax ? '' : 'sl-landscape-drift'
            }`}
          />
        </motion.div>

        {/* Subtle Atmospheric Morning Mist & Sunlight Shafts */}
        {!disableParallax && (
          <>
            <div
              aria-hidden="true"
              className="sl-mist-drift-a pointer-events-none absolute -right-[8%] bottom-[18%] left-[-8%] h-[34%] bg-[radial-gradient(ellipse_at_50%_60%,rgba(246,250,248,0.4)_0%,rgba(246,250,248,0.1)_48%,transparent_76%)] blur-2xl dark:opacity-15"
            />
            <div
              aria-hidden="true"
              className="sl-sunbeam-shift pointer-events-none absolute -top-[16%] right-[-6%] h-[72%] w-[56%] bg-[conic-gradient(from_215deg_at_85%_12%,transparent_0deg,rgba(255,244,214,0.28)_18deg,transparent_40deg,rgba(255,250,235,0.18)_58deg,transparent_82deg)] blur-xl dark:opacity-20"
            />
          </>
        )}

        {/* Measured Contrast Scrim — Preserves Natural Sky & Lake Brightness */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(106deg,rgba(9,28,22,0.68)_0%,rgba(9,28,22,0.38)_45%,rgba(9,28,22,0.08)_78%,rgba(9,28,22,0.16)_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-52 bg-gradient-to-t from-[#F7FAF8] via-[#F7FAF8]/54 to-transparent dark:from-[#081A15] dark:via-[#081A15]/68"
        />

        {/* Hero Typography & Single Focal Anchor */}
        <motion.div
          style={disableParallax ? undefined : { y: copyY, opacity: copyOpacity }}
          className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-4 pt-12 pb-20 sm:px-8 sm:pt-24 sm:pb-32 lg:px-10"
        >
          <div className="max-w-3xl">
            <motion.p
              initial={prefersReduced ? false : { opacity: 0, y: isCompact ? 6 : 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: isCompact ? 0.28 : 0.6, ease: SL_EASE, delay: isCompact ? 0 : 0.06 }}
              className="mb-3.5 text-[12.5px] font-medium tracking-[0.04em] text-[#E6F4EE]/95 drop-shadow-[0_1px_10px_rgba(0,0,0,0.28)] sm:mb-5 sm:text-[13px]"
            >
              Ekosistem AI &amp; Keberlanjutan · {activeLocationDisplay}
            </motion.p>

            <motion.h1
              initial={prefersReduced ? false : { opacity: 0, y: isCompact ? 10 : 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: isCompact ? 0.34 : 0.85, ease: SL_EASE, delay: isCompact ? 0.04 : 0.14 }}
              className="font-serif text-[clamp(2.1rem,5.4vw,4.6rem)] leading-[1.06] font-medium tracking-[-0.02em] text-white drop-shadow-[0_4px_24px_rgba(6,24,18,0.34)] [text-wrap:balance]"
            >
              Connecting Resources.{' '}
              <span className="italic font-normal text-[#E1F5EB]">
                Creating Opportunities.
              </span>
            </motion.h1>

            <motion.p
              initial={prefersReduced ? false : { opacity: 0, y: isCompact ? 8 : 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: isCompact ? 0.32 : 0.78, ease: SL_EASE, delay: isCompact ? 0.08 : 0.28 }}
              className="mt-4 max-w-xl text-[14.5px] leading-[1.68] font-normal text-[#F2F7F4]/95 drop-shadow-[0_2px_12px_rgba(6,24,18,0.26)] sm:mt-6 sm:text-[17px] sm:leading-[1.72]"
            >
              Platform berbasis AI yang menghubungkan kebutuhan usaha dengan material, produk, dan layanan dari berbagai wilayah Indonesia.
            </motion.p>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: isCompact ? 8 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: isCompact ? 0.3 : 0.7, ease: SL_EASE, delay: isCompact ? 0.12 : 0.42 }}
              className="mt-6 flex flex-wrap items-center gap-2.5 sm:mt-9 sm:gap-3.5"
            >
              <button
                type="button"
                onClick={() => onOpenAgent()}
                className="group inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-5 py-2.5 text-[13.5px] font-semibold text-[#0A3025] shadow-[0_14px_34px_rgba(4,28,20,0.24)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#ECF8F2] sm:min-h-[48px] sm:flex-initial sm:px-7 sm:py-3"
              >
                <Sparkles className="h-4 w-4 text-[#0C6A50]" />
                <span>Mulai dengan AI Agent</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={onExploreEcosystem}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/45 bg-white/14 px-5 py-2.5 text-[13.5px] font-medium text-white backdrop-blur-md transition-colors duration-200 hover:border-white/75 hover:bg-white/24 sm:min-h-[48px] sm:flex-initial sm:px-6 sm:py-3"
              >
                <span>Jelajahi Ekosistem</span>
              </button>
            </motion.div>

            {/* Quiet Live Database Context Line (no floating card clutter) */}
            {(liveAvailableCount !== null || liveMatchedCount !== null) && (
              <motion.p
                initial={prefersReduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: isCompact ? 0.3 : 0.8, ease: SL_EASE, delay: isCompact ? 0.16 : 0.56 }}
                className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#E6F4EE]/88 drop-shadow-[0_1px_8px_rgba(0,0,0,0.24)] tabular-nums sm:mt-10 sm:text-[12.5px]"
              >
                {liveAvailableCount !== null && (
                  <span>
                    <strong className="font-semibold text-white">
                      {liveAvailableCount.toLocaleString('id-ID')}
                    </strong>{' '}
                    material tersedia
                  </span>
                )}
                {liveAvailableCount !== null && liveMatchedCount !== null && (
                  <span aria-hidden="true" className="opacity-60">·</span>
                )}
                {liveMatchedCount !== null && (
                  <span>
                    <strong className="font-semibold text-white">
                      {liveMatchedCount.toLocaleString('id-ID')}
                    </strong>{' '}
                    kecocokan tercatat
                  </span>
                )}
              </motion.p>
            )}
          </div>
        </motion.div>
      </div>

      {/* Selective Translucent Glass Search Bar Overlapping Horizon Seam */}
      <div className="relative z-20 mx-auto -mt-12 w-full max-w-5xl px-4 pb-6 sm:-mt-12 sm:px-6 sm:pb-8 lg:px-8">
        <form
          onSubmit={handleFormSubmit}
          className="rounded-[22px] border border-[#064E3B]/10 bg-white/88 p-2 shadow-[0_22px_52px_rgba(5,36,27,0.09)] backdrop-blur-xl transition-shadow focus-within:shadow-[0_26px_60px_rgba(5,36,27,0.13)] sm:p-2.5 sm:backdrop-blur-2xl dark:border-[#A7F3D0]/15 dark:bg-[#0D231C]/88"
        >
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            {/* Keyword Search Input */}
            <div className="relative flex flex-1 items-center gap-2 rounded-2xl bg-[#F3F7F4]/85 px-3.5 py-2 sm:gap-2.5 sm:px-4 sm:py-2.5 dark:bg-[#112D24]/90">
              <Search className="h-4 w-4 shrink-0 text-[#0C6A50] dark:text-[#6EE7B7]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => onChangeSearch(e.target.value)}
                placeholder="Cari kain katun, produk organik, atau layanan perbaikan..."
                aria-label="Cari material, produk organik, atau layanan"
                className="w-full bg-transparent text-[14px] text-[#10261F] placeholder:text-[#5B746C] focus:outline-none dark:text-[#EDF7F3] dark:placeholder:text-[#8FB0A5]"
              />
              {speechSupported && (
                <button
                  type="button"
                  onClick={onToggleVoice}
                  aria-label={listening ? 'Hentikan pencarian suara' : 'Cari dengan suara'}
                  title={listening ? 'Mendengarkan...' : 'Pencarian suara'}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                    listening
                      ? 'bg-[#B91C1C] text-white'
                      : 'text-[#395B50] hover:bg-[#DDF1EA] dark:text-[#A7F3D0] dark:hover:bg-[#194033]'
                  }`}
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={onOpenScan}
                aria-label="Pindai foto material"
                title="Pindai foto dengan AI"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#395B50] transition-colors hover:bg-[#DDF1EA] dark:text-[#A7F3D0] dark:hover:bg-[#194033]"
              >
                <Camera className="h-4 w-4" />
              </button>

              {searchFocused && suggestions.length > 0 && (
                <ul
                  role="listbox"
                  aria-label="Saran pencarian"
                  className="absolute right-0 left-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-[#064E3B]/10 bg-white py-1.5 shadow-[0_20px_48px_rgba(4,30,22,0.14)] dark:border-[#A7F3D0]/18 dark:bg-[#0E261E]"
                >
                  {suggestions.map((text) => (
                    <li key={text}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          onChangeSearch(text);
                          setSearchFocused(false);
                          onSubmitSearch();
                        }}
                        className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13.5px] text-[#143027] transition-colors hover:bg-[#EDF6F1] dark:text-[#E7F4EF] dark:hover:bg-[#173A2E]"
                      >
                        <Search className="h-3.5 w-3.5 text-[#5A7B70] dark:text-[#7BB09E]" />
                        <span>{text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Region Selector */}
            <div className="relative flex items-center md:w-[236px]">
              <MapPin className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#0C6A50] dark:text-[#6EE7B7]" />
              <select
                value={location}
                onChange={(e) => onChangeLocation(e.target.value as SupportedLocation | 'semua')}
                aria-label="Filter wilayah Indonesia"
                className="w-full appearance-none rounded-2xl bg-[#F3F7F4]/85 py-2.5 pr-9 pl-10 text-[13.5px] font-medium text-[#153128] focus:outline-none dark:bg-[#112D24]/90 dark:text-[#EAF5F1]"
              >
                {LOCATION_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3.5 h-4 w-4 text-[#4B6C61] dark:text-[#96BEB0]" />
            </div>

            {/* Submit CTA */}
            <button
              type="submit"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl bg-[#0A3D30] px-6 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#0D503F] dark:bg-[#6EE7B7] dark:text-[#05231B] dark:hover:bg-[#8CF0C8]"
            >
              <span>Telusuri</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
          {voiceError && (
            <p className="mt-2 px-2 text-[12px] text-[#9B2C2C] dark:text-[#FCA5A5]">{voiceError}</p>
          )}
        </form>
      </div>
    </section>
  );
}
