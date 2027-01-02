import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Compass, MapPin } from 'lucide-react';
import { resolveApiUrl } from '../../lib/api.ts';
import {
  INDONESIA_PROVINCES,
  REGENCY_TO_PROVINCE_PREFIX,
  type ProvinceSummary,
} from '../../shared/locationUtils.ts';
import {
  INDONESIA_MAP_VIEWBOX,
  INDONESIA_PROVINCE_SHAPES,
} from '../../shared/indonesiaMapPaths.ts';
import type { SupportedLocation } from '../../shared/constants.ts';
import { ScrollReveal } from '../MotionPrimitives.tsx';

interface ProvinceApiStat {
  id: string;
  name: string;
  capital: string | null;
  regencyCount: number;
  districtCount: number;
  availableMaterialCount: number;
  openNeedCount: number;
  verifiedServiceCount: number;
  successfulMatchesCount: number;
  confirmedReuseCount: number;
}

interface KalimantanDiscoverySectionProps {
  activeLocation: SupportedLocation | 'semua';
  onChangeLocation: (loc: SupportedLocation | 'semua') => void;
  onOpenTab: (tab: string) => void;
}

type IslandFilter = 'Semua' | ProvinceSummary['islandGroup'];

const ISLAND_TABS: readonly IslandFilter[] = [
  'Semua',
  'Sumatera',
  'Jawa',
  'Bali & Nusa Tenggara',
  'Kalimantan',
  'Sulawesi',
  'Maluku & Papua',
];

function resolveInitialProvinceId(activeLocation: SupportedLocation | 'semua'): string {
  if (!activeLocation || activeLocation === 'semua' || activeLocation === 'indonesia' || activeLocation === 'all_indonesia') {
    return '31'; // DKI Jakarta default highlight on nationwide map until user picks another province
  }
  if (/^\d{2}$/.test(activeLocation)) return activeLocation;
  if (/^\d{2}\.\d{2}$/.test(activeLocation)) {
    return REGENCY_TO_PROVINCE_PREFIX(activeLocation) || '31';
  }
  if (activeLocation === 'samarinda' || activeLocation === 'balikpapan') return '64';
  const match = INDONESIA_PROVINCES.find(
    (p) =>
      p.aliases.includes(activeLocation.toLowerCase()) ||
      p.name.toLowerCase() === activeLocation.toLowerCase(),
  );
  return match?.id || '31';
}

export function KalimantanDiscoverySection({
  activeLocation,
  onChangeLocation,
  onOpenTab,
}: KalimantanDiscoverySectionProps) {
  const [selectedId, setSelectedId] = useState<string>(() =>
    resolveInitialProvinceId(activeLocation),
  );
  const [islandFilter, setIslandFilter] = useState<IslandFilter>('Semua');
  const [statsById, setStatsById] = useState<Record<string, ProvinceApiStat>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(resolveApiUrl('/api/locations/provinces'))
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload || !Array.isArray(payload.provinces)) return;
        const next: Record<string, ProvinceApiStat> = {};
        for (const p of payload.provinces as ProvinceApiStat[]) {
          if (p && p.id) next[String(p.id)] = p;
        }
        setStatsById(next);
      })
      .catch(() => {
        // Keep honest empty state rather than fabricating regional counts
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      activeLocation &&
      activeLocation !== 'semua' &&
      activeLocation !== 'indonesia' &&
      activeLocation !== 'all_indonesia'
    ) {
      setSelectedId(resolveInitialProvinceId(activeLocation));
    }
  }, [activeLocation]);

  const meta =
    INDONESIA_PROVINCES.find((p) => p.id === selectedId) || INDONESIA_PROVINCES[10];
  const stat = statsById[selectedId];

  const visibleProvinces = useMemo(() => {
    if (islandFilter === 'Semua') {
      return INDONESIA_PROVINCES;
    }
    return INDONESIA_PROVINCES.filter((p) => p.islandGroup === islandFilter);
  }, [islandFilter]);

  const activeShape = useMemo(
    () => INDONESIA_PROVINCE_SHAPES.find((s) => s.id === selectedId),
    [selectedId],
  );

  const provinceMetaById = useMemo(
    () => new Map(INDONESIA_PROVINCES.map((p) => [p.id, p])),
    [],
  );

  const handleSelectIsland = (group: IslandFilter) => {
    setIslandFilter(group);
    if (group !== 'Semua') {
      const currentMeta = provinceMetaById.get(selectedId);
      if (!currentMeta || currentMeta.islandGroup !== group) {
        const firstInGroup = INDONESIA_PROVINCES.find((p) => p.islandGroup === group);
        if (firstInGroup) setSelectedId(firstInGroup.id);
      }
    }
  };

  const handleFilterCatalog = () => {
    onChangeLocation(selectedId as SupportedLocation);
    const catalog = document.getElementById('katalog');
    if (catalog) {
      catalog.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activeProvincesCount = useMemo(
    () =>
      Object.values(statsById).filter(
        (p) => p.availableMaterialCount + p.openNeedCount + p.verifiedServiceCount > 0,
      ).length,
    [statsById],
  );

  return (
    <section
      id="indonesia"
      aria-labelledby="indonesia-heading"
      className="relative overflow-hidden bg-[#F1F6F3] py-12 sm:py-20 lg:py-28 dark:bg-[#091D17]"
    >
      {/* Subtle archipelagic horizon glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 h-[360px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(12,106,80,0.09)_0%,transparent_70%)] blur-3xl"
      />

      <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-8 lg:px-10">
        {/* Heading */}
        <ScrollReveal className="flex flex-col justify-between gap-4 sm:gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              Jangkauan Nasional Indonesia
            </p>
            <h2
              id="indonesia-heading"
              className="mt-3 font-serif text-[clamp(2.1rem,4vw,3.45rem)] leading-[1.07] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
            >
              One Ecosystem.{' '}
              <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
                Opportunities Across Indonesia.
              </span>
            </h2>
          </div>
          <p className="max-w-md text-[15px] leading-[1.7] text-[#445F56] dark:text-[#A9C5BA]">
            Jelajahi sumber daya, supplier, dan peluang usaha dari berbagai wilayah Indonesia dalam satu platform terintegrasi.
          </p>
        </ScrollReveal>

        {/* Interactive 38-Province Map + Translucent Regional Detail Panel */}
        <div className="mt-8 grid items-start gap-6 sm:mt-12 sm:gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left: Full 38-Province Indonesia Vector Map Canvas */}
          <ScrollReveal className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-[24px] border border-[#064E3B]/10 bg-white/75 p-3.5 shadow-[0_24px_56px_rgba(6,36,27,0.06)] backdrop-blur-xl sm:rounded-[28px] sm:p-6 dark:border-[#A7F3D0]/14 dark:bg-[#0D231C]/75">
              {/* Minimalist Island Region Filter Strip */}
              <div
                className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-[#064E3B]/10 pb-3.5 dark:border-[#A7F3D0]/12"
                role="tablist"
                aria-label="Filter gugus pulau Indonesia"
              >
                {ISLAND_TABS.map((grp) => {
                  const active = grp === islandFilter;
                  return (
                    <button
                      key={grp}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSelectIsland(grp)}
                      className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors ${
                        active
                          ? 'bg-[#0A3D30] text-white dark:bg-[#6EE7B7] dark:text-[#05231B]'
                          : 'text-[#3F5D53] hover:bg-[#E1EEE7] dark:text-[#A9C5BA] dark:hover:bg-[#143328]'
                      }`}
                    >
                      {grp}
                    </button>
                  );
                })}
              </div>

              <svg
                viewBox={INDONESIA_MAP_VIEWBOX}
                className="mx-auto h-auto w-full"
                role="img"
                aria-label="Peta interaktif 38 provinsi di Indonesia"
              >
                <defs>
                  <linearGradient id="slIdProvActive" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#0C6A50" />
                    <stop offset="100%" stopColor="#0A3D30" />
                  </linearGradient>
                  <linearGradient id="slIdProvWithData" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#B8E1CE" />
                    <stop offset="100%" stopColor="#9ED3BC" />
                  </linearGradient>
                  <linearGradient id="slIdProvIdle" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#DCECE4" />
                    <stop offset="100%" stopColor="#CBE1D6" />
                  </linearGradient>
                </defs>

                {/* Subtle equator reference across the Indonesian archipelago */}
                <line
                  x1="12"
                  y1="142"
                  x2="988"
                  y2="142"
                  stroke="currentColor"
                  strokeOpacity="0.1"
                  strokeDasharray="4 6"
                  className="text-[#0A3D30] dark:text-[#6EE7B7]"
                />
                <text
                  x="16"
                  y="135"
                  fontSize="8.5"
                  letterSpacing="0.14em"
                  className="fill-[#59776C] font-mono uppercase dark:fill-[#7EA396]"
                >
                  0° Khatulistiwa · 38 Provinsi Indonesia
                </text>

                {/* Interactive Province Polygons */}
                {INDONESIA_PROVINCE_SHAPES.map((shape) => {
                  const pMeta = provinceMetaById.get(shape.id);
                  const isSelected = shape.id === selectedId;
                  const matchesIsland =
                    islandFilter === 'Semua' || pMeta?.islandGroup === islandFilter;
                  const provStat = statsById[shape.id];
                  const hasActivity = Boolean(
                    provStat &&
                      provStat.availableMaterialCount +
                        provStat.openNeedCount +
                        provStat.verifiedServiceCount >
                        0,
                  );

                  return (
                    <g
                      key={shape.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${shape.name}${provStat ? `, ${provStat.availableMaterialCount} material tersedia` : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(shape.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(shape.id);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      <path
                        d={shape.d}
                        fill={
                          isSelected
                            ? 'url(#slIdProvActive)'
                            : hasActivity
                              ? 'url(#slIdProvWithData)'
                              : 'url(#slIdProvIdle)'
                        }
                        fillOpacity={matchesIsland || isSelected ? 1 : 0.35}
                        stroke={isSelected ? '#FFFFFF' : '#F4F8F5'}
                        strokeWidth={isSelected ? '1.8' : '0.75'}
                        className={`transition-all duration-200 ${
                          isSelected
                            ? 'drop-shadow-[0_6px_14px_rgba(10,61,48,0.28)]'
                            : 'hover:opacity-80'
                        }`}
                      />
                    </g>
                  );
                })}

                {/* Connecting network arcs from active province centroid to provinces with live data */}
                {activeShape &&
                  INDONESIA_PROVINCE_SHAPES.filter((target) => {
                    if (target.id === activeShape.id) return false;
                    const st = statsById[target.id];
                    return Boolean(st && st.availableMaterialCount > 0);
                  }).map((target) => (
                    <line
                      key={`arc-${activeShape.id}-${target.id}`}
                      x1={activeShape.cx}
                      y1={activeShape.cy}
                      x2={target.cx}
                      y2={target.cy}
                      stroke="currentColor"
                      strokeOpacity="0.24"
                      strokeWidth="0.95"
                      strokeDasharray="3 4"
                      className="pointer-events-none text-[#0C6A50] dark:text-[#6EE7B7]"
                    />
                  ))}

                {/* City / Province markers */}
                {INDONESIA_PROVINCE_SHAPES.map((shape) => {
                  const isSelected = shape.id === selectedId;
                  const provStat = statsById[shape.id];
                  const hasData = Boolean(
                    provStat &&
                      provStat.availableMaterialCount +
                        provStat.openNeedCount +
                        provStat.verifiedServiceCount >
                        0,
                  );
                  if (!isSelected && !hasData) return null;
                  return (
                    <circle
                      key={`dot-${shape.id}`}
                      cx={shape.cx}
                      cy={shape.cy}
                      r={isSelected ? 4.5 : 2.6}
                      fill={isSelected ? '#D1FAE5' : '#0A3D30'}
                      stroke="#FFFFFF"
                      strokeWidth={isSelected ? 1.4 : 0.7}
                      className="pointer-events-none transition-all duration-200"
                    />
                  );
                })}
              </svg>

              {/* Interactive Province Selector Strip for Keyboard & Touch Convenience */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#064E3B]/10 pt-4 dark:border-[#A7F3D0]/12">
                <div className="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto pr-1">
                  {visibleProvinces.map((prov) => {
                    const active = prov.id === selectedId;
                    const pStat = statsById[prov.id];
                    const hasAct = Boolean(
                      pStat &&
                        pStat.availableMaterialCount +
                          pStat.openNeedCount +
                          pStat.verifiedServiceCount >
                          0,
                    );
                    return (
                      <button
                        key={prov.id}
                        type="button"
                        onClick={() => setSelectedId(prov.id)}
                        className={`min-h-[30px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                          active
                            ? 'bg-[#0A3D30] text-white dark:bg-[#6EE7B7] dark:text-[#05231B]'
                            : hasAct
                              ? 'bg-[#E2F2EA] text-[#0D382B] hover:bg-[#CFE8DC] dark:bg-[#163B2F] dark:text-[#A7F3D0]'
                              : 'text-[#3F5D53] hover:bg-[#E1EEE7] dark:text-[#A9C5BA] dark:hover:bg-[#143328]'
                        }`}
                      >
                        {prov.shortName}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </ScrollReveal>

          {/* Right Translucent Glass Regional Detail Panel */}
          <ScrollReveal delay={0.1} className="lg:col-span-5">
            <div className="rounded-[28px] border border-[#064E3B]/12 bg-white/86 p-7 shadow-[0_24px_56px_rgba(5,36,27,0.08)] backdrop-blur-2xl sm:p-9 dark:border-[#A7F3D0]/16 dark:bg-[#0E261E]/86">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0C6A50] dark:text-[#6EE7B7]">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{meta.islandGroup} · Provinsi terpilih</span>
                </span>
                {!loading && activeProvincesCount > 0 && (
                  <span className="text-[11.5px] font-medium text-[#536E64] tabular-nums dark:text-[#96B5AA]">
                    {activeProvincesCount} provinsi aktif tercatat
                  </span>
                )}
              </div>

              <h3 className="mt-4 font-serif text-[clamp(1.85rem,2.9vw,2.45rem)] leading-[1.1] font-medium text-[#0D261F] dark:text-[#EEF7F3]">
                {meta.name}
              </h3>
              <p className="mt-2 text-[14px] text-[#4C685E] tabular-nums dark:text-[#A6C2B8]">
                Ibu kota: {stat?.capital || meta.capital}
                {` · ${stat?.regencyCount || meta.regencyCount} kab./kota`}
              </p>

              {/* Honest Live DB Metrics */}
              <div className="mt-7 grid grid-cols-3 gap-4 border-y border-[#064E3B]/10 py-6 dark:border-[#A7F3D0]/12">
                <div>
                  <p className="font-mono text-[24px] font-semibold text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                    {loading ? '—' : stat ? stat.availableMaterialCount.toLocaleString('id-ID') : '0'}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-[#536E64] dark:text-[#96B5AA]">
                    Material aktif
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[24px] font-semibold text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                    {loading ? '—' : stat ? stat.openNeedCount.toLocaleString('id-ID') : '0'}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-[#536E64] dark:text-[#96B5AA]">
                    Kebutuhan terbuka
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[24px] font-semibold text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                    {loading ? '—' : stat ? stat.verifiedServiceCount.toLocaleString('id-ID') : '0'}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-[#536E64] dark:text-[#96B5AA]">
                    Layanan terdata
                  </p>
                </div>
              </div>

              <p className="mt-4 text-[12px] leading-[1.6] text-[#5B756C] dark:text-[#8FB0A5]">
                Seluruh angka ditarik langsung dari database Second Life (fokus MVP Samarinda; referensi wilayah 38 provinsi &amp; 514 kab./kota) tanpa data simulasi tersembunyi.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={handleFilterCatalog}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#0A3D30] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-all hover:bg-[#0D4F3E] dark:bg-[#6EE7B7] dark:text-[#05231B] dark:hover:bg-[#8CF0C8]"
                >
                  <span>Filter katalog</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('map')}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 whitespace-nowrap rounded-full border border-[#064E3B]/18 bg-white/70 px-5 py-2.5 text-[13.5px] font-medium text-[#113127] transition-colors hover:border-[#064E3B]/38 hover:bg-white dark:border-[#A7F3D0]/22 dark:bg-[#112D24]/80 dark:text-[#E5F4EE]"
                >
                  <Compass className="h-4 w-4" />
                  <span>Peta penuh</span>
                </button>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </section>
  );
}
