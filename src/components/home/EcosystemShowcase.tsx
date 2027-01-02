import { ArrowUpRight } from 'lucide-react';
import {
  GENERATED_IMAGES,
  type ListingGroup,
} from '../../shared/constants.ts';
import { ScrollReveal } from '../MotionPrimitives.tsx';

interface EcosystemShowcaseProps {
  onSelectGroup: (group: ListingGroup) => void;
  counts: {
    ITEMS: number;
    FOOD: number;
    SERVICE: number;
  };
}

export function EcosystemShowcase({
  onSelectGroup,
  counts,
}: EcosystemShowcaseProps) {
  return (
    <section
      id="ekosistem"
      aria-labelledby="ecosystem-heading"
      className="relative mx-auto w-full max-w-7xl px-4 py-12 sm:px-8 sm:py-20 lg:px-10 lg:py-28"
    >
      {/* Editorial Section Header */}
      <ScrollReveal className="mb-9 flex flex-col justify-between gap-4 border-b border-[#064E3B]/12 pb-7 md:flex-row md:items-end md:gap-6 sm:mb-14 sm:pb-10 dark:border-[#A7F3D0]/14">
        <div className="max-w-2xl">
          <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
            Ekosistem Second Life
          </p>
          <h2
            id="ecosystem-heading"
            className="mt-3 font-serif text-[clamp(2.2rem,4.3vw,3.6rem)] leading-[1.07] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
          >
            Explore What the{' '}
            <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
              Ecosystem Offers.
            </span>
          </h2>
        </div>
        <p className="max-w-sm text-[15px] leading-[1.7] text-[#456057] dark:text-[#A9C4BA]">
          Jelajahi berbagai kategori sumber daya dan layanan yang dapat mendukung kebutuhan usahamu.
        </p>
      </ScrollReveal>

      {/* Spread 1 — TEXTILE (Wide Horizontal Asymmetric Spread) */}
      <ScrollReveal>
        <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <button
            type="button"
            onClick={() => onSelectGroup('ITEMS')}
            className="group relative block w-full overflow-hidden rounded-[26px] bg-[#E8EFEA] text-left lg:col-span-7 dark:bg-[#102920]"
          >
            <div className="aspect-[16/11] w-full overflow-hidden sm:aspect-[16/10]">
              <img
                src={GENERATED_IMAGES.categoryTextile}
                alt="Susunan kain katun organik, linen alami, dan tenun indigo khas Kalimantan di atas permukaan batu travertine"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.045]"
              />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#0B2A21]/14 via-transparent to-white/10 opacity-75 transition-opacity duration-500 group-hover:opacity-100"
            />
          </button>

          <div className="flex flex-col justify-center lg:col-span-5 lg:pl-2">
            <p className="flex items-center gap-2.5 text-[12.5px] font-medium text-[#0C6A50] tabular-nums dark:text-[#6EE7B7]">
              <span
                aria-hidden="true"
                className="inline-block h-[1.5px] w-5 shrink-0 bg-[#0C6A50]/65 dark:bg-[#6EE7B7]/65"
              />
              <span>
                01. Kategori Material · {counts.ITEMS.toLocaleString('id-ID')} tersedia
              </span>
            </p>
            <h3 className="mt-3.5 font-serif text-[clamp(2rem,3.4vw,2.95rem)] leading-[1.08] font-medium tracking-[-0.015em] text-[#0D261F] dark:text-[#EDF7F3]">
              Textile
            </h3>
            <p className="mt-4 max-w-md text-[15.5px] leading-[1.72] text-[#3F5950] dark:text-[#AEC8BF]">
              Material tekstil untuk berbagai kebutuhan produksi dan kreativitas.
            </p>
            <p className="mt-4 text-[13px] leading-[1.6] text-[#5D766D] dark:text-[#8FB0A5]">
              Katun · Linen &amp; Tenun · Kain Sisa Potong · Denim
            </p>
            <div className="mt-8">
              <button
                type="button"
                onClick={() => onSelectGroup('ITEMS')}
                className="group inline-flex min-h-[44px] items-center gap-2 border-b border-[#0A3D30] pb-1.5 text-[13.5px] font-semibold text-[#0A3D30] transition-colors hover:border-[#0C6A50] hover:text-[#0C6A50] dark:border-[#6EE7B7] dark:text-[#6EE7B7] dark:hover:text-[#A7F3D0]"
              >
                <span>Jelajahi kategori Textile</span>
                <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* Spread 2 — ORGANIC (Offset Botanical Portrait Rhythm) */}
      <ScrollReveal delay={0.08} className="mt-12 sm:mt-20 lg:mt-28">
        <div className="grid items-center gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="order-2 flex flex-col justify-center lg:order-1 lg:col-span-5 lg:pr-4">
            <p className="flex items-center gap-2.5 text-[12.5px] font-medium text-[#556A39] tabular-nums dark:text-[#B9D88D]">
              <span
                aria-hidden="true"
                className="inline-block h-[1.5px] w-5 shrink-0 bg-[#556A39]/65 dark:bg-[#B9D88D]/65"
              />
              <span>
                02. Kategori Alami · {counts.FOOD.toLocaleString('id-ID')} tersedia
              </span>
            </p>
            <h3 className="mt-3.5 font-serif text-[clamp(2rem,3.4vw,2.95rem)] leading-[1.08] font-medium tracking-[-0.015em] text-[#0D261F] dark:text-[#EDF7F3]">
              Organic
            </h3>
            <p className="mt-4 max-w-md text-[15.5px] leading-[1.72] text-[#3F5950] dark:text-[#AEC8BF]">
              Sumber daya alami dan produk organik dengan potensi pemanfaatan yang beragam.
            </p>
            <p className="mt-4 text-[13px] leading-[1.6] text-[#5D766D] dark:text-[#8FB0A5]">
              Bahan Pangan Segar · Produk Layak Berbagi · Bahan Kompos Terpilah
            </p>
            <div className="mt-8">
              <button
                type="button"
                onClick={() => onSelectGroup('FOOD')}
                className="group inline-flex min-h-[44px] items-center gap-2 border-b border-[#0A3D30] pb-1.5 text-[13.5px] font-semibold text-[#0A3D30] transition-colors hover:border-[#0C6A50] hover:text-[#0C6A50] dark:border-[#6EE7B7] dark:text-[#6EE7B7] dark:hover:text-[#A7F3D0]"
              >
                <span>Jelajahi kategori Organic</span>
                <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            </div>
          </div>

          <div className="relative order-1 lg:order-2 lg:col-span-7 lg:pl-6">
            <button
              type="button"
              onClick={() => onSelectGroup('FOOD')}
              className="group relative block w-full overflow-hidden rounded-[26px] bg-[#E8EFEA] text-left dark:bg-[#102920]"
            >
              <div className="aspect-[4/3] w-full overflow-hidden">
                <img
                  src={GENERATED_IMAGES.categoryOrganic}
                  alt="Nampan bambu berisi lumut hijau segar, dedaunan tropis, dan rempah organik di bawah cahaya matahari pagi"
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.045]"
                />
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-tl from-[#0E281F]/14 via-transparent to-transparent"
              />
            </button>

            {/* Overlapping Minimal Glass Note */}
            <div className="mt-4 max-w-[290px] rounded-2xl border border-[#064E3B]/10 bg-white/86 p-4 shadow-[0_18px_38px_rgba(6,36,27,0.08)] backdrop-blur-xl sm:absolute sm:-bottom-7 sm:left-0 sm:mt-0 dark:border-[#A7F3D0]/14 dark:bg-[#0D241C]/86">
              <p className="text-[12px] font-semibold text-[#0C6A50] dark:text-[#6EE7B7]">
                Pemilahan terarah
              </p>
              <p className="mt-1 text-[12.5px] leading-[1.58] text-[#3E584F] dark:text-[#B4CEC5]">
                Pangan layak konsumsi dipisahkan jelas dari bahan organik khusus kompos.
              </p>
            </div>
          </div>
        </div>
      </ScrollReveal>

      {/* Spread 3 — SERVICE (Unified Editorial Atelier Spread with Warm Bronze Accent) */}
      <ScrollReveal delay={0.12} className="mt-12 sm:mt-20 lg:mt-28">
        <div className="grid items-center gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-12">
          <button
            type="button"
            onClick={() => onSelectGroup('SERVICE')}
            className="group relative block w-full overflow-hidden rounded-[26px] border border-[#8B6D3B]/14 bg-[#EFEAE1] text-left lg:col-span-7 dark:border-[#DFC18A]/14 dark:bg-[#16231C]"
          >
            <div className="aspect-[16/11] w-full overflow-hidden sm:aspect-[16/10]">
              <img
                src={GENERATED_IMAGES.categoryService}
                alt="Tangan pengrajin Indonesia sedang menjahit kain linen alami di bengkel kayu yang terang dengan cahaya matahari alami"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-[center_28%] transition-transform duration-700 ease-out group-hover:scale-[1.045]"
              />
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-[#2B2012]/10 via-transparent to-white/8 opacity-75 transition-opacity duration-500 group-hover:opacity-100"
            />
          </button>

          <div className="flex flex-col justify-center lg:col-span-5 lg:pl-2">
            <p className="flex items-center gap-2.5 text-[12.5px] font-medium text-[#8B6D3B] tabular-nums dark:text-[#DFC18A]">
              <span
                aria-hidden="true"
                className="inline-block h-[1.5px] w-5 shrink-0 bg-[#8B6D3B]/70 dark:bg-[#DFC18A]/70"
              />
              <span>
                03. Kategori Layanan · {counts.SERVICE.toLocaleString('id-ID')} tersedia
              </span>
            </p>
            <h3 className="mt-3.5 font-serif text-[clamp(2rem,3.4vw,2.95rem)] leading-[1.08] font-medium tracking-[-0.015em] text-[#0D261F] dark:text-[#EDF7F3]">
              Service
            </h3>
            <p className="mt-4 max-w-md text-[15.5px] leading-[1.72] text-[#3F5950] dark:text-[#AEC8BF]">
              Temukan layanan dan keahlian profesional untuk mendukung kebutuhan produksi serta pengembangan usahamu.
            </p>
            <div className="mt-5 border-t border-[#8B6D3B]/18 pt-4 dark:border-[#DFC18A]/18">
              <p className="text-[13px] leading-[1.6] text-[#5D766D] dark:text-[#8FB0A5]">
                Perbaikan · Pengolahan Material · Upcycling · Penjemputan
              </p>
            </div>
            <div className="mt-8">
              <button
                type="button"
                onClick={() => onSelectGroup('SERVICE')}
                className="group inline-flex min-h-[44px] items-center gap-2 border-b border-[#0A3D30] pb-1.5 text-[13.5px] font-semibold text-[#0A3D30] transition-colors hover:border-[#8B6D3B] hover:text-[#8B6D3B] dark:border-[#6EE7B7] dark:text-[#6EE7B7] dark:hover:border-[#DFC18A] dark:hover:text-[#DFC18A]"
              >
                <span>Jelajahi Kategori Service</span>
                <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </button>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
