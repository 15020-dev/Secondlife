import React, { useState } from 'react';
import { ArrowRight, Heart, MapPin } from 'lucide-react';
import type { MaterialRecord } from '../lib/api.ts';
import {
  formatLocationLabel,
  formatPrice,
  formatWeight,
  getGroupColor,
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

  const groupColors = getGroupColor(item.listingGroup);
  const priceText = formatPrice(item.isFree, item.priceAmount);
  const isCompost =
    item.listingGroup === 'FOOD' &&
    item.category.toLowerCase().includes('kompos');
  const isEdible = item.listingGroup === 'FOOD' && !isCompost;
  const hasPhoto = Boolean(
    item.imageUrl && item.imageUrl.trim().length > 0 && !imgFailed,
  );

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
      className="sl-eco-card group flex h-full cursor-pointer flex-col overflow-hidden rounded-[22px] bg-white"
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
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden border-b border-[#064E3B]/10 bg-[#F2F7F4]">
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
                : 'border-white/75 bg-white/94 text-[#064E3B] hover:bg-[#FAF1F4] hover:text-[#7C4555]'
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

      {/* Isi Kartu Bersih (Zero-Pill Metadata) */}
      <div className="flex flex-1 flex-col gap-2 bg-white px-4 py-3.5">
        <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#3F5951]">
          <span className="truncate">
            {item.materialType || item.category} · {statusText}
          </span>
          <span className="shrink-0 font-mono font-bold text-[#064E3B] tabular-nums">
            {formatWeight(item.quantity, item.unit)}
          </span>
        </div>

        <h3 className="font-heading truncate text-base font-bold leading-snug text-[#172B25]">
          {item.name}
        </h3>

        <p className="truncate text-xs font-medium text-[#3F5951]">
          {colorLabel ? `${colorLabel} · ` : ''}
          {item.condition}
        </p>

        {reason && (
          <p className="mt-0.5 line-clamp-2 border-t border-dashed border-[#064E3B]/15 pt-2 text-xs font-medium leading-relaxed text-[#3F5951]">
            {reason}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-[#3F5951]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#047857]" />
            <span className="truncate">
              {item.publicAreaLabel || formatLocationLabel(item.location)}
            </span>
          </span>
          <span
            className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
              item.isFree ? 'text-[#047857]' : 'text-[#172B25]'
            }`}
          >
            {priceText}
          </span>
        </div>
      </div>

      {/* Bar Aksi Bawah Sesuai Kategori */}
      <div
        className="flex items-center justify-between gap-2 border-t border-[#064E3B]/8 px-4 py-2.5 text-xs font-semibold"
        style={{ backgroundColor: groupColors.bg, color: groupColors.text }}
      >
        <span className="truncate text-[11px] font-medium opacity-90">
          {item.distanceLabel || item.ownerOrg || item.ownerName}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold transition-transform group-hover:translate-x-0.5">
          Lihat Detail
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </article>
  );
}
