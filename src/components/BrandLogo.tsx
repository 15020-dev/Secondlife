import React, { useState } from 'react';
import { LeafHeartLogo } from './SketchDoodles.tsx';

/**
 * Canonical brand logo component for SECOND LIFE.
 *
 * Strictly preserves original uploaded logo aspect ratio (object-contain, never stretched/cropped).
 * Uses the official logo file at `/assets/brand/second-life-logo.png` when placed in `/public/assets/brand/`.
 * Falls back gracefully to the existing project LeafHeartLogo until the original file is provided —
 * never generates a fake replacement logo.
 */
export const OFFICIAL_LOGO_URL = '/assets/brand/second-life-logo.png';

interface BrandLogoProps {
  /** Pixel height/size class for the emblem */
  sizeClass?: string;
  /** Whether to show the SECOND LIFE wordmark beside the mark */
  showWordmark?: boolean;
  /** Optional subtitle below wordmark (only for Hero/Auth/Loading, never Header) */
  subtitle?: string;
  /** Only enable slow subtle rotation during loading screens or special moments */
  loadingSpin?: boolean;
  className?: string;
}

export function BrandLogo({
  sizeClass = 'h-9 w-9',
  showWordmark = true,
  subtitle,
  loadingSpin = false,
  className = '',
}: BrandLogoProps) {
  const [imgMissing, setImgMissing] = useState(false);

  return (
    <span className={`inline-flex shrink-0 items-center gap-2.5 ${className}`}>
      {!imgMissing ? (
        <img
          src={OFFICIAL_LOGO_URL}
          alt="Logo SECOND LIFE"
          onError={() => setImgMissing(true)}
          className={`${sizeClass} shrink-0 object-contain select-none ${
            loadingSpin ? 'sl-logo-spin-slow' : ''
          }`}
          draggable={false}
        />
      ) : (
        <span
          className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#F2EBD2] p-1 ${
            loadingSpin ? 'sl-logo-spin-slow' : ''
          }`}
        >
          <LeafHeartLogo className="h-full w-full" />
        </span>
      )}

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="whitespace-nowrap font-sans text-lg font-extrabold tracking-tight text-[#111111] sm:text-xl">
            SECOND <span className="text-[#F20B63]">LIFE</span>
          </span>
          {subtitle && (
            <span className="mt-0.5 whitespace-nowrap text-[10px] font-bold tracking-[0.14em] text-[#4D4D46] uppercase">
              {subtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
