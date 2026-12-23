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
      className="sketch-card sl-card-interactive group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl bg-white"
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
      <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden border-b-2 border-[#111111] bg-[#F5F5F2]">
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
            aria-label={isSaved ? 'Hapus dari favorit' : 'Simpan ke favorit'}
            aria-pressed={isSaved}
            className={`absolute top-2.5 right-2.5 flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#111111] transition-colors ${
              isSaved
                ? 'bg-[#F20B63] text-white'
                : 'bg-white/95 text-[#111111] hover:bg-[#FDE5EE]'
            }`}
          >
            <Heart
              className={`h-4 w-4 ${isSaved ? 'fill-white' : ''} ${
                popping ? 'sl-heart-pop' : ''
              }`}
              strokeWidth={2.4}
            />
          </button>
        )}
      </div>

      {/* Isi Kartu Bersih (Zero-Pill Metadata) */}
      <div className="flex flex-1 flex-col gap-2 bg-white px-4 py-3.5">
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#4D4D46]">
          <span className="truncate">
            {item.materialType || item.category} · {statusText}
          </span>
          <span className="shrink-0 font-mono font-bold text-[#111111] tabular-nums">
            {formatWeight(item.quantity, item.unit)}
          </span>
        </div>

        <h3 className="truncate text-base font-bold leading-snug text-[#111111]">
          {item.name}
        </h3>

        <p className="truncate text-xs font-medium text-[#4D4D46]">
          {colorLabel ? `${colorLabel} · ` : ''}
          {item.condition}
        </p>

        {reason && (
          <p className="mt-0.5 line-clamp-2 border-t border-dashed border-[#111111]/15 pt-2 text-xs font-medium leading-relaxed text-[#111111]/85">
            {reason}
          </p>
        )}

        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-semibold text-[#4D4D46]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#00B5A1]" />
            <span className="truncate">
              {item.publicAreaLabel || formatLocationLabel(item.location)}
            </span>
          </span>
          <span
            className={`shrink-0 font-mono text-sm font-bold tabular-nums ${
              item.isFree ? 'text-[#008C7B]' : 'text-[#111111]'
            }`}
          >
            {priceText}
          </span>
        </div>
      </div>

      {/* Bar Aksi Bawah Sesuai Kategori */}
      <div
        className="flex items-center justify-between gap-2 border-t-2 border-[#111111] px-4 py-2.5 text-xs font-bold"
        style={{ backgroundColor: groupColors.bg, color: groupColors.text }}
      >
        <span className="truncate text-[11px] font-semibold opacity-85">
          {item.distanceLabel || item.ownerOrg || item.ownerName}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold text-[#111111] transition-transform group-hover:translate-x-0.5">
          Lihat Detail
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </article>
  );
}
