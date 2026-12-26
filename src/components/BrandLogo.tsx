import React, { useState } from 'react';

/**
 * Canonical brand logo component for Second Life.
 *
 * Uses ONLY the original extracted assets from the official Second Life logo:
 * - Stacked lockup (S-symbol + leaf + star + "Second Life"): `/assets/brand/second-life-logo.png`
 * - Symbol only (S-symbol + leaf + star): `/assets/brand/second-life-mark.png`
 * - Wordmark only ("Second Life" with sparkle): `/assets/brand/second-life-wordmark.png`
 *
 * Proportions, leaf, star, colors, and lettering are strictly locked with object-contain.
 */
export const OFFICIAL_LOGO_URL = '/assets/brand/second-life-logo.png';
export const OFFICIAL_MARK_URL = '/assets/brand/second-life-mark.png';
export const OFFICIAL_WORDMARK_URL = '/assets/brand/second-life-wordmark.png';

export type BrandLogoVariant = 'horizontal' | 'stacked' | 'mark';

interface BrandLogoProps {
  /** Layout variant: horizontal (header/drawer), stacked (loader/footer/auth), or mark (compact icon) */
  variant?: BrandLogoVariant;
  /** Pixel height/size class for the emblem or stacked lockup */
  sizeClass?: string;
  /** Pixel height class for the horizontal wordmark image */
  wordmarkHeightClass?: string;
  /** Backward-compatible toggle: when false, renders the symbol-only mark */
  showWordmark?: boolean;
  /** Optional subtitle below the logo (only for Hero/Auth/Loading, never Header) */
  subtitle?: string;
  /** Visual tone for optional subtitle/fallback text */
  tone?: 'default' | 'eco';
  /** Subtle ambient breathing motion (never rotates the official symbol) */
  loadingSpin?: boolean;
  className?: string;
}

export function BrandLogo({
  variant,
  sizeClass,
  wordmarkHeightClass = 'h-[19px] sm:h-[22px]',
  showWordmark = true,
  subtitle,
  tone = 'eco',
  loadingSpin = false,
  className = '',
}: BrandLogoProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const [markFailed, setMarkFailed] = useState(false);
  const [wordmarkFailed, setWordmarkFailed] = useState(false);

  const resolvedVariant: BrandLogoVariant =
    variant ?? (showWordmark ? 'horizontal' : 'mark');

  const motionClass = loadingSpin ? 'sl-fade-in-logo' : '';
  const subtitleColor =
    tone === 'default'
      ? 'text-[#3F5951] dark:text-[#A7D3C5]'
      : 'text-[#047857] dark:text-[#6EE7B7]';

  if (resolvedVariant === 'stacked') {
    const stackedSize = sizeClass ?? 'h-24 sm:h-28 w-auto';
    return (
      <span className={`inline-flex shrink-0 flex-col items-center gap-2 ${className}`}>
        {!logoFailed ? (
          <img
            src={OFFICIAL_LOGO_URL}
            alt="Second Life"
            onError={() => setLogoFailed(true)}
            className={`${stackedSize} max-w-full object-contain select-none ${motionClass}`}
            draggable={false}
          />
        ) : (
          <span className="font-heading text-2xl font-bold tracking-tight text-[#064E3B] dark:text-[#ECFDF5]">
            Second Life
          </span>
        )}
        {subtitle && (
          <span
            className={`whitespace-nowrap text-[11px] font-semibold tracking-[0.14em] uppercase ${subtitleColor}`}
          >
            {subtitle}
          </span>
        )}
      </span>
    );
  }

  if (resolvedVariant === 'mark') {
    const markSize = sizeClass ?? 'h-9 w-9';
    return (
      <span className={`inline-flex shrink-0 items-center justify-center ${className}`}>
        {!markFailed ? (
          <img
            src={OFFICIAL_MARK_URL}
            alt="Second Life"
            onError={() => setMarkFailed(true)}
            className={`${markSize} shrink-0 object-contain select-none ${motionClass}`}
            draggable={false}
          />
        ) : (
          <span className="font-heading text-sm font-bold text-[#064E3B] dark:text-[#ECFDF5]">
            Second Life
          </span>
        )}
      </span>
    );
  }

  const horizMarkSize = sizeClass ?? 'h-8 w-8 sm:h-9 sm:w-9';

  return (
    <span className={`inline-flex shrink-0 items-center gap-2 sm:gap-2.5 ${className}`}>
      {!markFailed && (
        <img
          src={OFFICIAL_MARK_URL}
          alt=""
          aria-hidden="true"
          onError={() => setMarkFailed(true)}
          className={`${horizMarkSize} shrink-0 object-contain select-none ${motionClass}`}
          draggable={false}
        />
      )}

      <span className="flex flex-col justify-center leading-none">
        {!wordmarkFailed ? (
          <img
            src={OFFICIAL_WORDMARK_URL}
            alt="Second Life"
            onError={() => setWordmarkFailed(true)}
            className={`${wordmarkHeightClass} w-auto shrink-0 object-contain object-left select-none`}
            draggable={false}
          />
        ) : (
          <span className="whitespace-nowrap font-heading text-lg font-bold tracking-tight text-[#064E3B] sm:text-xl dark:text-[#ECFDF5]">
            Second Life
          </span>
        )}
        {subtitle && (
          <span
            className={`mt-1 whitespace-nowrap text-[11px] font-semibold tracking-[0.12em] uppercase ${subtitleColor}`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}
