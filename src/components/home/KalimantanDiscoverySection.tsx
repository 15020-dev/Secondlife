import { useEffect, useState } from 'react';
import { ArrowRight, Compass, MapPin } from 'lucide-react';
import { resolveApiUrl } from '../../lib/api.ts';
import { KALIMANTAN_PROVINCES } from '../../shared/locationUtils.ts';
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

const PROVINCE_SHAPES: Array<{
  id: string;
  shortName: string;
  labelX: number;
  labelY: number;
  pinX: number;
  pinY: number;
  path: string;
}> = [
  {
    id: '61',
    shortName: 'Kalbar',
    labelX: 158,
    labelY: 256,
    pinX: 132,
    pinY: 222,
    path: 'M 78 216 L 106 182 L 154 176 L 198 188 L 248 186 L 266 208 L 244 252 L 222 292 L 200 326 L 172 344 L 138 326 L 114 294 L 94 268 L 76 244 Z',
  },
  {
    id: '62',
    shortName: 'Kalteng',
    labelX: 274,
    labelY: 312,
    pinX: 276,
    pinY: 332,
    path: 'M 200 326 L 222 292 L 244 252 L 266 208 L 304 220 L 326 242 L 336 278 L 348 314 L 338 352 L 314 378 L 278 392 L 238 386 L 206 364 L 172 344 Z',
  },
  {
    id: '63',
    shortName: 'Kalsel',
    labelX: 368,
    labelY: 368,
    pinX: 356,
    pinY: 392,
    path: 'M 338 352 L 348 314 L 372 308 L 404 326 L 414 358 L 400 398 L 372 418 L 340 412 L 314 378 Z',
  },
  {
    id: '64',
    shortName: 'Kaltim',
    labelX: 396,
    labelY: 228,
    pinX: 416,
    pinY: 254,
    path: 'M 266 208 L 296 154 L 348 144 L 392 152 L 434 156 L 468 182 L 484 218 L 466 254 L 444 294 L 404 326 L 372 308 L 348 314 L 336 278 L 326 242 L 304 220 Z',
  },
  {
    id: '65',
    shortName: 'Kaltara',
    labelX: 378,
    labelY: 98,
    pinX: 422,
    pinY: 92,
    path: 'M 296 154 L 308 106 L 348 66 L 394 52 L 438 66 L 456 106 L 434 156 L 392 152 L 348 144 Z',
  },
];

// Subtle contextual silhouette of northern Borneo for geographic grounding
const NORTHERN_BORNEO_CONTEXT_PATH =
  'M 106 182 L 154 176 L 198 188 L 248 186 L 266 208 L 296 154 L 308 106 L 348 66 L 394 52 L 438 66 L 456 106 L 478 88 L 468 58 L 432 32 L 378 24 L 326 38 L 274 74 L 222 108 L 166 134 L 118 158 Z';

export function KalimantanDiscoverySection({
  activeLocation,
  onChangeLocation,
  onOpenTab,
}: KalimantanDiscoverySectionProps) {
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (activeLocation && /^6[1-5]$/.test(activeLocation)) return activeLocation;
    return '64';
  });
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
        // Keep clean empty state rather than fabricating regional counts
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (activeLocation && /^6[1-5]$/.test(activeLocation)) {
      setSelectedId(activeLocation);
    }
  }, [activeLocation]);

  const meta =
    KALIMANTAN_PROVINCES.find((p) => p.id === selectedId) || KALIMANTAN_PROVINCES[3];
  const stat = statsById[selectedId];

  const handleFilterCatalog = () => {
    onChangeLocation(selectedId as SupportedLocation);
    const catalog = document.getElementById('katalog');
    if (catalog) {
      catalog.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section
      id="kalimantan"
      aria-labelledby="kalimantan-heading"
      className="relative overflow-hidden bg-[#F1F6F3] py-20 sm:py-28 dark:bg-[#091D17]"
    >
      {/* Subtle topographic horizon glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 left-1/2 h-[360px] w-[760px] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(12,106,80,0.09)_0%,transparent_70%)] blur-3xl"
      />

      <div className="relative mx-auto w-full max-w-7xl px-5 sm:px-8 lg:px-10">
        {/* Heading */}
        <ScrollReveal className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              Regional Discovery
            </p>
            <h2
              id="kalimantan-heading"
              className="mt-3 font-serif text-[clamp(2.2rem,4.2vw,3.55rem)] leading-[1.07] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
            >
              Opportunities Across{' '}
              <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
                Kalimantan.
              </span>
            </h2>
          </div>
          <p className="max-w-sm text-[15px] leading-[1.7] text-[#445F56] dark:text-[#A9C5BA]">
            Jelajahi jaringan sumber daya, supplier, dan peluang usaha di berbagai wilayah Kalimantan.
          </p>
        </ScrollReveal>

        {/* Interactive Map + Translucent Regional Detail Panel */}
        <div className="mt-12 grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Interactive SVG Map Canvas */}
          <ScrollReveal className="lg:col-span-7">
            <div className="relative overflow-hidden rounded-[28px] border border-[#064E3B]/10 bg-white/70 p-4 shadow-[0_24px_56px_rgba(6,36,27,0.06)] backdrop-blur-xl sm:p-6 dark:border-[#A7F3D0]/14 dark:bg-[#0D231C]/72">
              <svg
                viewBox="0 0 560 450"
                className="mx-auto h-auto w-full max-w-[560px]"
                role="img"
                aria-label="Peta interaktif lima provinsi di Pulau Kalimantan"
              >
                <defs>
                  <linearGradient id="slProvActive" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#0C6A50" />
                    <stop offset="100%" stopColor="#0A3D30" />
                  </linearGradient>
                  <linearGradient id="slProvIdle" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#DCECE4" />
                    <stop offset="100%" stopColor="#CBE1D6" />
                  </linearGradient>
                  <linearGradient id="slProvActiveDark" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                </defs>

                {/* Subtle grid/equator line */}
                <line
                  x1="28"
                  y1="214"
                  x2="532"
                  y2="214"
                  stroke="currentColor"
                  strokeOpacity="0.1"
                  strokeDasharray="4 6"
                  className="text-[#0A3D30] dark:text-[#6EE7B7]"
                />
                <text
                  x="36"
                  y="206"
                  fontSize="9"
                  letterSpacing="0.16em"
                  className="fill-[#59776C] font-mono uppercase dark:fill-[#7EA396]"
                >
                  0° Khatulistiwa
                </text>

                {/* Northern Borneo geographic silhouette */}
                <path
                  d={NORTHERN_BORNEO_CONTEXT_PATH}
                  fill="currentColor"
                  fillOpacity="0.06"
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeWidth="1"
                  className="text-[#23473C] dark:text-[#A7F3D0]"
                />

                {/* 5 Interactive Kalimantan Provinces */}
                {PROVINCE_SHAPES.map((prov) => {
                  const isSelected = prov.id === selectedId;
                  const provMeta = KALIMANTAN_PROVINCES.find((p) => p.id === prov.id);
                  const provStat = statsById[prov.id];
                  const activeCount = provStat?.availableMaterialCount ?? 0;

                  return (
                    <g
                      key={prov.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${provMeta?.name || prov.shortName}${provStat ? `, ${activeCount} material tersedia` : ''}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(prov.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(prov.id);
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      <path
                        d={prov.path}
                        fill={isSelected ? 'url(#slProvActive)' : 'url(#slProvIdle)'}
                        stroke={isSelected ? '#FFFFFF' : '#F4F8F5'}
                        strokeWidth={isSelected ? '2.5' : '1.6'}
                        className={`transition-all duration-300 ${
                          isSelected
                            ? 'drop-shadow-[0_10px_18px_rgba(10,61,48,0.28)] dark:fill-[#1B7A5E]'
                            : 'hover:opacity-85 dark:opacity-75 dark:hover:opacity-95'
                        }`}
                      />
                      <circle
                        cx={prov.pinX}
                        cy={prov.pinY}
                        r={isSelected ? 5 : 3.4}
                        fill={isSelected ? '#D1FAE5' : '#0A3D30'}
                        className="transition-all duration-300"
                      />
                      <text
                        x={prov.labelX}
                        y={prov.labelY}
                        textAnchor="middle"
                        fontSize="11.5"
                        fontWeight={isSelected ? '700' : '600'}
                        className={`pointer-events-none select-none transition-colors ${
                          isSelected ? 'fill-white' : 'fill-[#123329]'
                        }`}
                      >
                        {prov.shortName}
                      </text>
                    </g>
                  );
                })}

                {/* Subtle Digital Network Arcs Connecting Selected Province Hub */}
                {(() => {
                  const hub = PROVINCE_SHAPES.find((p) => p.id === selectedId);
                  if (!hub) return null;
                  return PROVINCE_SHAPES.filter((p) => p.id !== selectedId).map((target) => (
                    <line
                      key={`net-${hub.id}-${target.id}`}
                      x1={hub.pinX}
                      y1={hub.pinY}
                      x2={target.pinX}
                      y2={target.pinY}
                      stroke="currentColor"
                      strokeOpacity="0.26"
                      strokeWidth="1"
                      strokeDasharray="3 5"
                      className="pointer-events-none text-[#0C6A50] dark:text-[#6EE7B7]"
                    />
                  ));
                })()}
              </svg>

              {/* Accessible inline province selector buttons */}
              <div className="mt-4 flex flex-wrap justify-center gap-2 border-t border-[#064E3B]/10 pt-4 dark:border-[#A7F3D0]/12">
                {KALIMANTAN_PROVINCES.map((prov) => {
                  const active = prov.id === selectedId;
                  return (
                    <button
                      key={prov.id}
                      type="button"
                      onClick={() => setSelectedId(prov.id)}
                      className={`min-h-[34px] rounded-full px-3.5 py-1 text-[12px] font-medium transition-colors ${
                        active
                          ? 'bg-[#0A3D30] text-white dark:bg-[#6EE7B7] dark:text-[#05231B]'
                          : 'text-[#39574D] hover:bg-[#E1EEE7] dark:text-[#A9C5BA] dark:hover:bg-[#143328]'
                      }`}
                    >
                      {prov.name.replace('Kalimantan ', 'Kal. ')}
                    </button>
                  );
                })}
              </div>
            </div>
          </ScrollReveal>

          {/* Right Translucent Glass Regional Detail Panel */}
          <ScrollReveal delay={0.1} className="lg:col-span-5">
            <div className="rounded-[28px] border border-[#064E3B]/12 bg-white/86 p-7 shadow-[0_24px_56px_rgba(5,36,27,0.08)] backdrop-blur-2xl sm:p-9 dark:border-[#A7F3D0]/16 dark:bg-[#0E261E]/86">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0C6A50] dark:text-[#6EE7B7]">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>Provinsi terpilih</span>
                </span>
              </div>

              <h3 className="mt-4 font-serif text-[clamp(1.9rem,3vw,2.6rem)] leading-[1.1] font-medium text-[#0D261F] dark:text-[#EEF7F3]">
                {meta.name}
              </h3>
              <p className="mt-2 text-[14px] text-[#4C685E] dark:text-[#A6C2B8]">
                Ibu kota: {stat?.capital || meta.capital}
                {stat?.regencyCount ? ` · ${stat.regencyCount} kab./kota` : ''}
              </p>

              {/* Honest Live DB Metrics */}
              <div className="mt-8 grid grid-cols-3 gap-4 border-y border-[#064E3B]/10 py-6 dark:border-[#A7F3D0]/12">
                <div>
                  <p className="font-mono text-[24px] font-semibold text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                    {loading ? '—' : (stat ? stat.availableMaterialCount.toLocaleString('id-ID') : '—')}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-[#536E64] dark:text-[#96B5AA]">
                    Material aktif
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[24px] font-semibold text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                    {loading ? '—' : (stat ? stat.openNeedCount.toLocaleString('id-ID') : '—')}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-[#536E64] dark:text-[#96B5AA]">
                    Kebutuhan terbuka
                  </p>
                </div>
                <div>
                  <p className="font-mono text-[24px] font-semibold text-[#0D261F] tabular-nums dark:text-[#EEF7F3]">
                    {loading ? '—' : (stat ? stat.verifiedServiceCount.toLocaleString('id-ID') : '—')}
                  </p>
                  <p className="mt-1 text-[11.5px] leading-snug text-[#536E64] dark:text-[#96B5AA]">
                    Layanan terdata
                  </p>
                </div>
              </div>

              <p className="mt-4 text-[12px] leading-[1.6] text-[#5B756C] dark:text-[#8FB0A5]">
                Seluruh angka ditarik langsung dari database wilayah aktif Second Life dan dapat berubah seiring pembaruan penawaran warga.
              </p>

              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={handleFilterCatalog}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-[#0A3D30] px-5 py-2.5 text-[13.5px] font-semibold text-white transition-all hover:bg-[#0D4F3E] dark:bg-[#6EE7B7] dark:text-[#05231B] dark:hover:bg-[#8CF0C8]"
                >
                  <span>Filter katalog</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenTab('map')}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#064E3B]/18 bg-white/70 px-5 py-2.5 text-[13.5px] font-medium text-[#113127] transition-colors hover:border-[#064E3B]/38 hover:bg-white dark:border-[#A7F3D0]/22 dark:bg-[#112D24]/80 dark:text-[#E5F4EE]"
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
