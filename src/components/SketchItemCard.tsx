import React, { useState } from 'react';
import { ArrowRight, Heart, MapPin } from 'lucide-react';
import type { MaterialRecord } from '../lib/api.ts';
import {
  formatLocationLabel,
  formatPrice,
  formatWeight,
  ITEM_STATUS_LABELS,
  sanitizeImageSrc,
} from '../shared/constants.ts';
import { CategoryPlaceholderArt } from './SketchDoodles.tsx';

interface SketchItemCardProps {
  item: MaterialRecord;
  onOpenDetail: (item: MaterialRecord) => void;
  onToggleSave?: (item: MaterialRecord) => void;
  isSaved?: boolean;
  reason?: string;
}

export function SketchItemCard({
  item,
  onOpenDetail,
  onToggleSave,
  isSaved = false,
  reason,
}: SketchItemCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [popping, setPopping] = useState(false);

  const footerToneClass =
    item.listingGroup === 'FOOD'
      ? 'bg-[#FAF8F2] text-[#5D4E2E] dark:bg-[#192820] dark:text-[#E8DFC0]'
      : item.listingGroup === 'SERVICE'
        ? 'bg-[#EFE8D2] text-[#4C3F23] dark:bg-[#232016] dark:text-[#E8DFC0]'
        : 'bg-[#D1FAE5] text-[#064E3B] dark:bg-[#123128] dark:text-[#A7F3D0]';
  const priceText = formatPrice(item.isFree, item.priceAmount);
  const isCompost =
    item.listingGroup === 'FOOD' &&
    item.category.toLowerCase().includes('kompos');
  const isEdible = item.listingGroup === 'FOOD' && !isCompost;
  const hasPhoto = Boolean(
    item.imageUrl && item.imageUrl.trim().length > 0 && !imgFailed,
  );
  const isIllustrative =
    item.name.trim().toUpperCase().startsWith('[SIMULASI]') ||
    (item.imageUrl || '').startsWith('/assets/simulasi/');

  const handleHeartClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPopping(true);
    window.setTimeout(() => setPopping(false), 320);
    onToggleSave?.(item);
  };

  const AVAILABILITY_TEXT: Record<string, string> = {
    available: 'Tersedia',
    matched: 'Dicocokkan',
    pending_approval: 'Menunggu Persetujuan',
    allocated: 'Teralokasi',
    in_transit: 'Dalam Pengiriman',
    rescued: 'Diselamatkan',
  };
  const availabilityText =
    AVAILABILITY_TEXT[item.availabilityStatus?.toLowerCase()] || '';

  const statusText = isCompost
    ? 'Khusus Kompos'
    : isEdible
      ? 'Layak Makan'
      : availabilityText ||
        (item.itemStatus
          ? ITEM_STATUS_LABELS[item.itemStatus] || item.itemStatus
          : item.listingGroup);

  const colorLabel =
    item.color && !['tidak diketahui', 'tidak ada', '-'].includes(item.color.trim().toLowerCase())
      ? item.color.trim()
      : '';

  return (
    <article
      className="sl-eco-card group flex h-full cursor-pointer flex-col overflow-hidden rounded-[22px] bg-white dark:bg-[#0E2720]"
      onClick={() => onOpenDetail(item)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDetail(item);
        }
      }}
    >
      {/* Area Foto Seragam (4:3) */}
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden border-b border-[#064E3B]/10 bg-[#F2F7F4] dark:border-[#A7F3D0]/12 dark:bg-[#0B201A]">
        {hasPhoto ? (
          <img
            src={sanitizeImageSrc(item.imageUrl)}
            alt={item.name}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            loading="lazy"
          />
        ) : (
          <CategoryPlaceholderArt
            group={item.listingGroup}
            category={item.category}
          />
        )}

        {hasPhoto && isIllustrative && (
          <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-[#022C22]/70 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-white/95 backdrop-blur-[2px]">
            Gambar ilustrasi
          </span>
        )}

        {/* Kanan atas: Tombol Favorit */}
        {onToggleSave && (
          <button
            type="button"
            onClick={handleHeartClick}
            aria-label={isSaved ? 'Hapus dari tersimpan' : 'Simpan ke favorit'}
            aria-pressed={isSaved}
            className={`absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full border shadow-sm backdrop-blur-sm transition-colors ${
              isSaved
                ? 'border-[#C96B84] bg-[#C96B84] text-white'
                : 'border-white/75 bg-white/95 text-[#064E3B] hover:bg-[#FAF1F4] hover:text-[#7C4555] dark:border-[#A7F3D0]/20 dark:bg-[#0E2720]/90 dark:text-[#A7F3D0]'
            }`}
          >
            <Heart
              className={`h-4 w-4 ${isSaved ? 'fill-white' : ''} ${
                popping ? 'sl-heart-pop' : ''
              }`}
              strokeWidth={2.2}
            />
          </button>
        )}
      </div>

      {/* Isi Kartu Bersih */}
      <div className="flex flex-1 flex-col gap-2 bg-white px-4 py-3.5 dark:bg-[#0E2720]">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
          <span className="truncate">
            {item.materialType || item.category} · {statusText}
          </span>
          <span className="shrink-0 font-mono font-bold text-[#064E3B] tabular-nums dark:text-[#6EE7B7]">
            {formatWeight(item.quantity, item.unit)}
          </span>
        </div>

        <h3 className="font-heading truncate text-base font-bold leading-snug text-[#172B25] dark:text-[#ECFDF5]">
          {item.name}
        </h3>

        <p className="truncate text-xs font-medium text-[#3F5951] dark:text-[#A7D3C5]">
          {colorLabel ? `${colorLabel} · ` : ''}
          {item.condition}
        </p>

        {reason && (
          <p className="mt-0.5 line-clamp-2 border-t border-dashed border-[#064E3B]/15 pt-2 text-xs font-medium leading-relaxed text-[#3F5951] dark:border-[#A7F3D0]/15 dark:text-[#A7D3C5]">
            {reason}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-[#3F5951] dark:text-[#A7D3C5]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#047857] dark:text-[#6EE7B7]" />
            <span className="truncate">
              {formatLocationLabel(item.publicAreaLabel || item.regencyId || item.location)}
            </span>
          </span>
          <span
            className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
              priceText.startsWith('Rp')
                ? 'text-[#172B25] dark:text-[#ECFDF5]'
                : 'text-[#6A8077] dark:text-[#9CB3AA]'
            }`}
          >
            {priceText}
          </span>
        </div>
      </div>

      {/* Bar Aksi Bawah Sesuai Kategori (Light & Dark mode safe) */}
      <div
        className={`flex items-center justify-between gap-2 border-t border-[#064E3B]/10 px-4 py-2.5 text-xs font-semibold dark:border-[#A7F3D0]/12 ${footerToneClass}`}
      >
        <span className="truncate text-[11px] font-medium opacity-90">
          {(/^\d{2}(?:\.\d{2}){1,3}$/.test((item.distanceLabel || '').trim())
            ? formatLocationLabel(item.distanceLabel)
            : item.distanceLabel) ||
            item.ownerOrg ||
            item.ownerName}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold transition-transform group-hover:translate-x-0.5">
          Lihat Detail
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </article>
  );
}
