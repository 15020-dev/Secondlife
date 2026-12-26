import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Leaf,
  Package,
  PlusCircle,
  Scissors,
  Search,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { MaterialRecord } from '../lib/api.ts';
import {
  CATEGORY_TAXONOMY,
  GENERATED_IMAGES,
  ITEM_STATUS_FILTERS,
  LISTING_GROUP_META,
  type ItemStatusKey,
  type ListingGroup,
} from '../shared/constants.ts';
import { CategoryMiniIcon } from './SketchDoodles.tsx';
import { SketchItemCard } from './SketchItemCard.tsx';

interface CategoryViewProps {
  group: ListingGroup;
  items: MaterialRecord[];
  savedIds: Set<number>;
  onBack: () => void;
  onSwitchGroup: (group: ListingGroup) => void;
  onOpenDetail: (item: MaterialRecord) => void;
  onToggleSave: (item: MaterialRecord) => void;
  onOpenAdd: (group: ListingGroup) => void;
}

const GROUP_HERO_THEMES: Record<
  ListingGroup,
  {
    wrapper: string;
    eyebrow: string;
    badge: string;
    heroImage: string;
    icon: typeof Scissors;
    eyebrowLabel: string;
  }
> = {
  ITEMS: {
    wrapper:
      'border-[#064E3B]/14 bg-gradient-to-br from-[#ECFDF5] via-[#F8FAF8] to-[#D1FAE5] dark:border-[#A7F3D0]/16 dark:from-[#0C2B22] dark:via-[#0E2720] dark:to-[#092019]',
    eyebrow: 'text-[#064E3B] dark:text-[#6EE7B7]',
    badge: 'Textile · Material & Kain Sisa',
    heroImage: GENERATED_IMAGES.catTextileDrape,
    icon: Scissors,
    eyebrowLabel: 'Lingkungan Material & Tekstil',
  },
  FOOD: {
    wrapper:
      'border-[#064E3B]/14 bg-gradient-to-br from-[#FAF8F2] via-[#FFFDF8] to-[#E6EFE2] dark:border-[#A7F3D0]/16 dark:from-[#1A261E] dark:via-[#12241B] dark:to-[#0B1E15]',
    eyebrow: 'text-[#047857] dark:text-[#A7F3D0]',
    badge: 'Organic · Pangan & Kompos',
    heroImage: GENERATED_IMAGES.cardOrganic,
    icon: Leaf,
    eyebrowLabel: 'Lingkungan Organik & Pangan',
  },
  SERVICE: {
    wrapper:
      'border-[#064E3B]/14 bg-gradient-to-br from-[#FAF8F2] via-[#F8FAF8] to-[#EFE8D2] dark:border-[#E8DFC0]/18 dark:from-[#211E16] dark:via-[#171610] dark:to-[#0E2720]',
    eyebrow: 'text-[#5D4E2E] dark:text-[#E8DFC0]',
    badge: 'Service · Jasa & Pengolahan',
    heroImage: GENERATED_IMAGES.cardService,
    icon: Wrench,
    eyebrowLabel: 'Lingkungan Keahlian & Mitra',
  },
};

export function CategoryView({
  group,
  items,
  savedIds,
  onBack,
  onSwitchGroup,
  onOpenDetail,
  onToggleSave,
  onOpenAdd,
}: CategoryViewProps) {
  const [subCategory, setSubCategory] = useState('Semua');
  const [statusFilter, setStatusFilter] = useState<'semua' | ItemStatusKey>('semua');
  const [search, setSearch] = useState('');

  const meta = LISTING_GROUP_META[group];
  const heroTheme = GROUP_HERO_THEMES[group];
  const HeroIcon = heroTheme.icon;
  const subCategories = CATEGORY_TAXONOMY[group];

  const groupItems = useMemo(() => {
    return items.filter((item) => {
      if (item.listingGroup !== group) return false;
      if (subCategory !== 'Semua' && item.category !== subCategory) return false;
      if (statusFilter !== 'semua' && item.itemStatus !== statusFilter) return false;
      if (search.trim()) {
        const hay = `${item.name} ${item.category} ${item.materialType} ${item.description} ${item.location}`.toLowerCase();
        if (!hay.includes(search.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [items, group, subCategory, statusFilter, search]);

  // Pemisahan tegas khusus kategori FOOD
  const edibleFoodItems = useMemo(
    () =>
      groupItems.filter(
        (i) => !i.category.toLowerCase().includes('kompos') && !i.category.toLowerCase().includes('organik'),
      ),
    [groupItems],
  );
  const compostItems = useMemo(
    () =>
      groupItems.filter(
        (i) => i.category.toLowerCase().includes('kompos') || i.category.toLowerCase().includes('organik'),
      ),
    [groupItems],
  );

  const handleSwitch = (g: ListingGroup) => {
    setSubCategory('Semua');
    setStatusFilter('semua');
    setSearch('');
    onSwitchGroup(g);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-12">
      {/* Bar Navigasi Atas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-[#064E3B]/15 bg-white px-4 py-2 text-sm font-semibold text-[#172B25] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]"
        >
          <ArrowLeft className="h-4 w-4 text-[#047857] dark:text-[#6EE7B7]" />
          Kembali ke Beranda
        </button>

        <div className="flex flex-wrap gap-2">
          {(['ITEMS', 'FOOD', 'SERVICE'] as ListingGroup[]).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => handleSwitch(g)}
              className={`min-h-[40px] rounded-xl border px-4 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                group === g
                  ? 'border-[#064E3B] bg-[#064E3B] text-white shadow-sm dark:border-[#6EE7B7]/40 dark:bg-[#047857]'
                  : 'border-[#064E3B]/14 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/14 dark:bg-[#0E2720] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
              }`}
            >
              {LISTING_GROUP_META[g].title}
            </button>
          ))}
        </div>
      </div>

      {/* Header Banner Kategori */}
      <section
        className={`grid items-stretch overflow-hidden rounded-[28px] border shadow-[0_18px_46px_rgba(2,44,34,0.08)] sm:grid-cols-12 ${heroTheme.wrapper}`}
      >
        <div className="flex flex-col justify-center gap-3.5 p-6 sm:col-span-7 sm:p-8">
          <p className={`inline-flex items-center gap-2 text-xs font-semibold tracking-wide ${heroTheme.eyebrow}`}>
            <HeroIcon className="h-4 w-4" />
            {heroTheme.eyebrowLabel}
          </p>
          <h1 className="sl-h1 text-[#064E3B] dark:text-[#ECFDF5]">
            {meta.title}
          </h1>
          <p className="max-w-xl text-sm font-medium leading-relaxed text-[#3F5951] sm:text-base dark:text-[#B4CDC6]">
            {meta.description}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => onOpenAdd(group)}
              className="sl-btn-primary px-5 py-2.5 text-sm"
            >
              <PlusCircle className="h-4 w-4 text-[#A7F3D0]" />
              Tambah ke {group}
            </button>
          </div>
        </div>
        <div className="relative overflow-hidden border-t border-[#064E3B]/10 sm:col-span-5 sm:border-t-0 sm:border-l dark:border-[#A7F3D0]/12">
          <img
            src={heroTheme.heroImage}
            alt={`Ilustrasi kategori ${meta.title}`}
            referrerPolicy="no-referrer"
            className="aspect-[4/3] h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#022C22]/75 via-[#022C22]/25 to-transparent p-4">
            <span className="text-xs font-semibold text-white">{heroTheme.badge}</span>
          </div>
        </div>
      </section>

      {/* Filter Sub-kategori + Status + Pencarian */}
      <section className="sl-bento-card space-y-4 rounded-2xl bg-white p-4 sm:p-5 dark:bg-[#0E2720]">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-[#064E3B]/15 bg-[#F8FAF8] px-3.5 py-2.5 focus-within:border-[#047857] focus-within:ring-2 focus-within:ring-[#047857]/15 dark:border-[#A7F3D0]/18 dark:bg-[#092019]">
            <Search className="h-4 w-4 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Cari di kategori ${meta.title}...`}
              className="w-full bg-transparent text-sm font-medium text-[#172B25] placeholder:text-[#5B726D] outline-none dark:text-[#ECFDF5] dark:placeholder:text-[#8FB0A6]"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ITEM_STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === f.key
                    ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7]/40 dark:bg-[#047857]'
                    : 'border-[#064E3B]/14 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubCategory('Semua')}
            className={`min-h-[36px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              subCategory === 'Semua'
                ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7]/40 dark:bg-[#047857]'
                : 'border-[#064E3B]/14 bg-[#F8FAF8] text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
            }`}
          >
            Semua Sub-kategori
          </button>
          {subCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSubCategory(cat)}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
                subCategory === cat
                  ? 'border-[#064E3B] bg-[#064E3B] text-white dark:border-[#6EE7B7]/40 dark:bg-[#047857]'
                  : 'border-[#064E3B]/14 bg-white text-[#172B25] hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/16 dark:bg-[#092019] dark:text-[#ECFDF5] dark:hover:bg-[#123128]'
              }`}
            >
              <CategoryMiniIcon category={cat} className="h-4 w-4 shrink-0" />
              <span>{cat}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Isi Daftar */}
      {group === 'FOOD' ? (
        <div className="space-y-6">
          {/* Zona 1: Makanan Layak Dikonsumsi */}
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-2xl border border-[#064E3B]/12 bg-[#FAF8F2] p-4 dark:border-[#A7F3D0]/14 dark:bg-[#16271F]">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
              <div>
                <h2 className="sl-h3 text-[#064E3B] dark:text-[#ECFDF5]">
                  Makanan Layak Dibagikan &amp; Bahan Makanan
                </h2>
                <p className="mt-0.5 text-xs font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                  Khusus makanan segar atau tersegel yang masih aman dikonsumsi. Selalu periksa kemasan, aroma, dan batas waktu ambil.
                </p>
              </div>
            </div>
            {edibleFoodItems.length === 0 ? (
              <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-medium text-[#3F5951] dark:bg-[#0E2720] dark:text-[#A7D3C5]">
                Belum ada makanan layak dibagikan untuk filter ini.
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {edibleFoodItems.map((item) => (
                  <SketchItemCard
                    key={item.id}
                    item={item}
                    onOpenDetail={onOpenDetail}
                    onToggleSave={onToggleSave}
                    isSaved={savedIds.has(item.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Zona 2: Sisa Organik Khusus Kompos */}
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-2xl border border-[#064E3B]/14 bg-[#E6EFE2] p-4 dark:border-[#A7F3D0]/14 dark:bg-[#12261C]">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#5D4E2E] dark:text-[#E8DFC0]" />
              <div>
                <h2 className="sl-h3 text-[#172B25] dark:text-[#ECFDF5]">
                  Sisa Organik untuk Kompos (Bukan untuk Dimakan)
                </h2>
                <p className="mt-0.5 text-xs font-medium leading-relaxed text-[#3F5951] dark:text-[#A7D3C5]">
                  Dipisahkan khusus untuk kompos, eco-enzyme, atau media tanam. Jangan dicampur dengan makanan siap konsumsi.
                </p>
              </div>
            </div>
            {compostItems.length === 0 ? (
              <div className="sl-bento-card rounded-2xl bg-white p-8 text-center text-sm font-medium text-[#3F5951] dark:bg-[#0E2720] dark:text-[#A7D3C5]">
                Belum ada bahan organik kompos untuk filter ini.
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {compostItems.map((item) => (
                  <SketchItemCard
                    key={item.id}
                    item={item}
                    onOpenDetail={onOpenDetail}
                    onToggleSave={onToggleSave}
                    isSaved={savedIds.has(item.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : groupItems.length === 0 ? (
        <div className="sl-bento-card flex flex-col items-center gap-3 rounded-3xl bg-white px-6 py-10 text-center dark:bg-[#0E2720]">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#A7F3D0]">
            <Package className="h-7 w-7" />
          </div>
          <h3 className="sl-h3 text-[#172B25] dark:text-[#ECFDF5]">Belum ada material di kategori ini.</h3>
          <p className="max-w-md text-sm font-medium text-[#3F5951] dark:text-[#A7D3C5]">
            Jadilah yang pertama membagikan material atau layanan di kategori ini.
          </p>
          <button
            type="button"
            onClick={() => onOpenAdd(group)}
            className="sl-btn-primary mt-1 px-5 py-2.5 text-sm"
          >
            <PlusCircle className="h-4 w-4 text-[#A7F3D0]" />
            Tambahkan Material
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {groupItems.map((item) => (
            <SketchItemCard
              key={item.id}
              item={item}
              onOpenDetail={onOpenDetail}
              onToggleSave={onToggleSave}
              isSaved={savedIds.has(item.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
