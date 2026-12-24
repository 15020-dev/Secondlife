import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeft, PlusCircle, Search, Sparkles } from 'lucide-react';
import type { MaterialRecord } from '../lib/api.ts';
import {
  CATEGORY_TAXONOMY,
  GENERATED_IMAGES,
  ITEM_STATUS_FILTERS,
  LISTING_GROUP_META,
  type ItemStatusKey,
  type ListingGroup,
} from '../shared/constants.ts';
import { CategoryMiniIcon, EmptyBoxMascot } from './SketchDoodles.tsx';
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
          className="sketch-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-[#133A35]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </button>

        <div className="flex flex-wrap gap-2">
          {(['ITEMS', 'FOOD', 'SERVICE'] as ListingGroup[]).map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => handleSwitch(g)}
              className={`min-h-[40px] rounded-xl border border-[#287A70]/15 px-4 py-1.5 text-xs font-extrabold whitespace-nowrap transition-transform ${
                group === g
                  ? 'bg-[#DDF1EA] text-[#17675F] shadow-[0_10px_28px_rgba(23,103,95,0.08)]'
                  : 'bg-white text-[#133A35] hover:bg-[#F5F5F2]'
              }`}
            >
              {LISTING_GROUP_META[g].title}
            </button>
          ))}
        </div>
      </div>

      {/* Header Banner Kategori */}
      <section
        className="sketch-card grid items-stretch overflow-hidden rounded-3xl sm:grid-cols-12"
        style={{ backgroundColor: meta.bg, color: meta.text }}
      >
        <div className="flex flex-col justify-center gap-3 p-6 sm:col-span-7 sm:p-8">
          <h1 className="text-3xl font-extrabold leading-none tracking-tight sm:text-4xl">
            {meta.title}
          </h1>
          <p className="max-w-xl text-sm font-medium leading-relaxed text-[#133A35]/85">
            {meta.description}
          </p>
          <div className="pt-1">
            <button
              type="button"
              onClick={() => onOpenAdd(group)}
              className="sketch-btn inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-[#133A35]"
            >
              <PlusCircle className="h-4 w-4 text-[#17675F]" />
              Tambah ke {group}
            </button>
          </div>
        </div>
        <div className="overflow-hidden border-t border-[#287A70]/12 sm:col-span-5 sm:border-t-0 sm:border-l-2">
          <img
            src={
              group === 'FOOD'
                ? GENERATED_IMAGES.catFood
                : group === 'SERVICE'
                  ? GENERATED_IMAGES.catService
                  : GENERATED_IMAGES.catItems
            }
            alt={`Ilustrasi kategori ${meta.title}`}
            referrerPolicy="no-referrer"
            className="aspect-[4/3] h-full w-full object-cover"
          />
        </div>
      </section>

      {/* Filter Sub-kategori + Status + Pencarian */}
      <section className="sketch-card space-y-4 rounded-2xl bg-white p-4">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="sketch-input flex flex-1 items-center gap-2 rounded-xl bg-[#E8F6F3]/60 px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-[#133A35]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Cari di kategori ${meta.title}...`}
              className="w-full bg-transparent text-sm font-bold text-[#133A35] placeholder:text-[#4D4D46] outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ITEM_STATUS_FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`rounded-lg border border-[#287A70]/15 px-2.5 py-1.5 text-xs font-extrabold ${
                  statusFilter === f.key ? 'bg-[#17675F] text-white' : 'bg-white text-[#133A35]'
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
            className={`rounded-lg border border-[#287A70]/15 px-3 py-1.5 text-xs font-extrabold ${
              subCategory === 'Semua' ? 'bg-[#17675F] text-white' : 'bg-[#E8F6F3]/60 text-[#133A35]'
            }`}
          >
            Semua Sub-kategori
          </button>
          {subCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSubCategory(cat)}
              className={`inline-flex items-center gap-1.5 rounded-lg border border-[#287A70]/15 px-3 py-1.5 text-xs font-extrabold transition-colors ${
                subCategory === cat ? 'bg-[#17675F] text-white' : 'bg-white text-[#133A35] hover:bg-[#E8F6F3]/60'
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
            <div className="sketch-card-sm flex items-start gap-3 rounded-xl bg-[#F6F3E9] p-3.5">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#133A35]" />
              <div>
                <h2 className="font-heading text-2xl leading-tight text-[#133A35]">
                  Makanan Layak Dibagikan & Bahan Makanan
                </h2>
                <p className="text-xs font-bold text-[#133A35]/85">
                  Khusus makanan segar/tersegel yang masih aman dikonsumsi. Selalu cek kemasan, aroma, dan batas waktu ambil.
                </p>
              </div>
            </div>
            {edibleFoodItems.length === 0 ? (
              <div className="sketch-card-sm rounded-xl bg-white p-6 text-center text-sm font-bold text-[#4D4D46]">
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
            <div className="sketch-card-sm flex items-start gap-3 rounded-xl bg-[#D9E5C3] p-3.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#133A35]" />
              <div>
                <h2 className="font-heading text-2xl leading-tight text-[#133A35]">
                  Sisa Organik untuk Kompos (Bukan untuk Dimakan)
                </h2>
                <p className="text-xs font-bold text-[#133A35]/85">
                  Dipisahkan khusus untuk kompos, eco-enzyme, atau media tanam. Jangan dicampur dengan makanan siap konsumsi.
                </p>
              </div>
            </div>
            {compostItems.length === 0 ? (
              <div className="sketch-card-sm rounded-xl bg-white p-6 text-center text-sm font-bold text-[#4D4D46]">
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
        <div className="sketch-card flex flex-col items-center gap-3 rounded-2xl bg-white p-8 text-center">
          <EmptyBoxMascot className="h-20 w-20" />
          <h3 className="font-heading text-3xl text-[#133A35]">Belum ada barang di sini.</h3>
          <p className="max-w-md text-sm font-semibold text-[#4D4D46]">
            Yuk, jadi yang pertama membagikan barang atau layanan di kategori ini.
          </p>
          <button
            type="button"
            onClick={() => onOpenAdd(group)}
            className="sketch-btn rounded-xl bg-[#17675F] px-5 py-2.5 text-sm font-extrabold text-white"
          >
            Tambahkan Barang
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
