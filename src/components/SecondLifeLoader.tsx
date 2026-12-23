import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { LeafMascot, StarDoodle } from './SketchDoodles.tsx';
import { BrandLogo } from './BrandLogo.tsx';

export type LoadingVariant =
  | 'app'
  | 'search'
  | 'analyze'
  | 'save'
  | 'request'
  | 'dashboard';

export type UpcycleStoryKey = 'cardboard' | 'bottle' | 'fabric' | 'paper';

const LOADING_MESSAGES: Record<
  LoadingVariant,
  { message: string; story: UpcycleStoryKey | 'rotate' }
> = {
  app: {
    message: 'Menyiapkan SECOND LIFE...',
    story: 'rotate',
  },
  search: {
    message: 'Lagi mencari barang yang cocok...',
    story: 'cardboard',
  },
  analyze: {
    message: 'Sedang melihat barang yang kamu unggah...',
    story: 'fabric',
  },
  save: {
    message: 'Menyimpan barangmu...',
    story: 'paper',
  },
  request: {
    message: 'Sedang menyiapkan permintaanmu...',
    story: 'bottle',
  },
  dashboard: {
    message: 'Menyiapkan halamanmu...',
    story: 'rotate',
  },
};

const STORY_SEQUENCE: UpcycleStoryKey[] = [
  'cardboard',
  'bottle',
  'fabric',
  'paper',
];

const STORY_CAPTIONS: Record<UpcycleStoryKey, string> = {
  cardboard: 'Kardus bekas jadi kotak penyimpanan',
  bottle: 'Botol plastik jadi pot tanaman',
  fabric: 'Potongan kain jadi tas kecil',
  paper: 'Kertas bekas jadi buku catatan',
};

function HandDrawnArrow({ className = 'w-8 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M3 15C12 7 24 7 33 12"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray="4 4"
      />
      <path
        d="M27 7L34 12.5L26 17"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CardboardBeforeSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Kardus bekas terbuka / pipih */}
      <path
        d="M12 24L32 16L52 24V46L32 54L12 46V24Z"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M12 24L4 17L24 10L32 16"
        fill="#D9BD8B"
        stroke="#111111"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M52 24L60 17L40 10L32 16"
        fill="#D9BD8B"
        stroke="#111111"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 16V54"
        stroke="#111111"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M18 35L26 39"
        stroke="#111111"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M38 38L46 35"
        stroke="#111111"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CardboardAfterSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Kotak penyimpanan rapi bertutup & berlabel */}
      <rect
        x="10"
        y="24"
        width="44"
        height="30"
        rx="4"
        fill="#4A9684"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <rect
        x="6"
        y="16"
        width="52"
        height="10"
        rx="3"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <rect
        x="22"
        y="34"
        width="20"
        height="11"
        rx="2.5"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="2.2"
      />
      <path
        d="M27 39.5H37"
        stroke="#111111"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M26 21H38"
        stroke="#111111"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BottleBeforeSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Botol plastik bekas */}
      <rect
        x="26"
        y="8"
        width="12"
        height="6"
        rx="1.5"
        fill="#D99BAE"
        stroke="#111111"
        strokeWidth="2.6"
      />
      <path
        d="M26 14L20 24V50C20 53.3 22.7 56 26 56H38C41.3 56 44 53.3 44 50V24L38 14H26Z"
        fill="#D5ECE7"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M20 32H44V42H20V32Z"
        fill="#8DBAB3"
        stroke="#111111"
        strokeWidth="2.2"
      />
      <path
        d="M25 25L23 28"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function BottleAfterSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Pot tanaman lucu dari botol */}
      <path
        d="M32 34V18"
        stroke="#111111"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M32 23C25 22 20 17 21 11C27 11 32 16 32 23Z"
        fill="#7DB484"
        stroke="#111111"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 20C39 19 44 14 43 8C37 8 32 13 32 20Z"
        fill="#4A9684"
        stroke="#111111"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <ellipse
        cx="32"
        cy="34"
        rx="14"
        ry="4.5"
        fill="#A37C52"
        stroke="#111111"
        strokeWidth="2.4"
      />
      <path
        d="M18 34L20 51C20.4 53.8 22.8 56 25.6 56H38.4C41.2 56 43.6 53.8 44 51L46 34"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M27 44H37"
        stroke="#D99BAE"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FabricBeforeSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Potongan kain perca warna-warni */}
      <path
        d="M10 18L30 12L36 32L14 38L10 18Z"
        fill="#4A9684"
        stroke="#111111"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M26 24L48 18L54 40L32 46L26 24Z"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 38L36 34L42 52L20 55L16 38Z"
        fill="#D99BAE"
        stroke="#111111"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M20 22L28 20M34 30L44 27"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="3 3"
      />
    </svg>
  );
}

function FabricAfterSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Tas kain kecil (tote bag) hasil jahit perca */}
      <path
        d="M23 24V15C23 10.5 27 8 32 8C37 8 41 10.5 41 15V24"
        stroke="#111111"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M14 24H50L47 54H17L14 24Z"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M16 39H48L47 54H17L16 39Z"
        fill="#4A9684"
        stroke="#111111"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect
        x="24"
        y="30"
        width="16"
        height="14"
        rx="2"
        fill="#D99BAE"
        stroke="#111111"
        strokeWidth="2.2"
      />
      <path
        d="M27 33H37"
        stroke="#111111"
        strokeWidth="1.8"
        strokeDasharray="2.5 2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PaperBeforeSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Tumpukan kertas bekas agak miring */}
      <rect
        x="16"
        y="10"
        width="30"
        height="38"
        rx="2"
        transform="rotate(-8 16 10)"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.5"
      />
      <rect
        x="20"
        y="14"
        width="30"
        height="38"
        rx="2"
        transform="rotate(6 20 14)"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="2.8"
      />
      <path
        d="M26 24H40M25 31H41M25 38H36"
        stroke="#8DBAB3"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M14 48C18 45 22 49 26 46"
        stroke="#111111"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function PaperAfterSvg({ className = 'w-14 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      {/* Buku catatan terjilid rapi dengan pita pembatas */}
      <rect
        x="15"
        y="10"
        width="35"
        height="44"
        rx="4"
        fill="#4A9684"
        stroke="#111111"
        strokeWidth="2.8"
      />
      <rect
        x="15"
        y="10"
        width="9"
        height="44"
        rx="2"
        fill="#E8D1A9"
        stroke="#111111"
        strokeWidth="2.6"
      />
      <rect
        x="29"
        y="19"
        width="16"
        height="11"
        rx="2"
        fill="#FFFFFF"
        stroke="#111111"
        strokeWidth="2.1"
      />
      <path
        d="M32.5 24.5H41.5"
        stroke="#111111"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Pita pembatas buku */}
      <path
        d="M39 54V43H45V54L42 50.5L39 54Z"
        fill="#D99BAE"
        stroke="#111111"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function renderStoryPair(story: UpcycleStoryKey, sizeClass: string) {
  switch (story) {
    case 'cardboard':
      return {
        before: <CardboardBeforeSvg className={sizeClass} />,
        after: <CardboardAfterSvg className={sizeClass} />,
      };
    case 'bottle':
      return {
        before: <BottleBeforeSvg className={sizeClass} />,
        after: <BottleAfterSvg className={sizeClass} />,
      };
    case 'fabric':
      return {
        before: <FabricBeforeSvg className={sizeClass} />,
        after: <FabricAfterSvg className={sizeClass} />,
      };
    case 'paper':
      return {
        before: <PaperBeforeSvg className={sizeClass} />,
        after: <PaperAfterSvg className={sizeClass} />,
      };
  }
}

export function UpcycleMorphIllustration({
  story = 'rotate',
  compact = false,
  showCaption = true,
}: {
  story?: UpcycleStoryKey | 'rotate';
  compact?: boolean;
  showCaption?: boolean;
}) {
  const [storyIndex, setStoryIndex] = useState(0);
  const [transformed, setTransformed] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setTransformed(true);
      return;
    }

    const morphTimer = window.setInterval(() => {
      setTransformed((prev) => !prev);
    }, 950);

    const rotateTimer =
      story === 'rotate'
        ? window.setInterval(() => {
            setStoryIndex((prev) => (prev + 1) % STORY_SEQUENCE.length);
            setTransformed(false);
          }, 1900)
        : undefined;

    return () => {
      window.clearInterval(morphTimer);
      if (rotateTimer) window.clearInterval(rotateTimer);
    };
  }, [story]);

  const activeStory =
    story === 'rotate' ? STORY_SEQUENCE[storyIndex] : story;
  const sizeClass = compact ? 'w-11 h-11' : 'w-16 h-16';
  const pair = renderStoryPair(activeStory, sizeClass);

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        key={activeStory}
        className={`sl-morph-enter flex items-center justify-center ${
          compact ? 'gap-2.5' : 'gap-4'
        }`}
      >
        {/* Barang sebelum diolah */}
        <div
          className={`flex items-center justify-center rounded-xl border-2 border-[#111111] bg-white transition-all duration-300 ${
            compact ? 'h-14 w-14' : 'h-20 w-20 shadow-[3px_3px_0px_#111111]'
          } ${transformed ? 'scale-95 opacity-65' : 'scale-105 opacity-100'}`}
        >
          {pair.before}
        </div>

        <HandDrawnArrow
          className={`sl-arrow-nudge shrink-0 ${compact ? 'h-5 w-7' : 'h-7 w-10'}`}
        />

        {/* Barang setelah dimanfaatkan kembali */}
        <div
          className={`sl-float flex items-center justify-center rounded-xl border-2 border-[#111111] bg-[#D5ECE7] transition-all duration-300 ${
            compact ? 'h-14 w-14' : 'h-20 w-20 shadow-[3px_3px_0px_#111111]'
          } ${transformed ? 'scale-105 opacity-100' : 'scale-95 opacity-75'}`}
        >
          {pair.after}
        </div>
      </div>

      {showCaption && (
        <p className="font-hand text-base text-[#111111]/85 sm:text-lg">
          {STORY_CAPTIONS[activeStory]}
        </p>
      )}
    </div>
  );
}

export function SketchLoadingIndicator({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center ${compact ? 'gap-1.5' : 'gap-2.5'}`}
      aria-hidden="true"
    >
      {/* Tiga titik aksen SECOND LIFE */}
      <div className="flex items-center gap-2">
        <span
          className={`sl-dot-1 block rounded-full border-2 border-[#111111] bg-[#00DCC4] ${
            compact ? 'h-2.5 w-2.5' : 'h-3 w-3'
          }`}
        />
        <span
          className={`sl-dot-2 block rounded-full border-2 border-[#111111] bg-[#F20B63] ${
            compact ? 'h-2.5 w-2.5' : 'h-3 w-3'
          }`}
        />
        <span
          className={`sl-dot-3 block rounded-full border-2 border-[#111111] bg-[#8DBAB3] ${
            compact ? 'h-2.5 w-2.5' : 'h-3 w-3'
          }`}
        />
      </div>

      {/* Garis progres bersih bergerak halus */}
      <div
        className={`relative overflow-hidden rounded-full border-2 border-[#111111] bg-white ${
          compact ? 'h-2 w-32' : 'h-2.5 w-48'
        }`}
      >
        <div className="sl-progress-runner absolute inset-y-0 left-0 w-2/5 rounded-full bg-[#00DCC4]" />
      </div>
    </div>
  );
}

export function SecondLifeInlineLoader({
  variant,
  messageOverride,
  compact = false,
  className = '',
}: {
  variant: LoadingVariant;
  messageOverride?: string;
  compact?: boolean;
  className?: string;
}) {
  const cfg = LOADING_MESSAGES[variant];
  const label = messageOverride ?? cfg.message;

  if (compact) {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`sketch-card-sm flex flex-wrap items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-center ${className}`}
      >
        <UpcycleMorphIllustration
          story={cfg.story}
          compact
          showCaption={false}
        />
        <div className="flex flex-col items-center gap-1.5 sm:items-start">
          <p className="font-hand text-xl leading-tight text-[#111111]">
            {label}
          </p>
          <SketchLoadingIndicator compact />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`sketch-card flex flex-col items-center justify-center gap-4 rounded-2xl bg-white px-6 py-8 text-center ${className}`}
    >
      <UpcycleMorphIllustration story={cfg.story} showCaption />
      <div className="space-y-2.5">
        <p className="font-hand text-2xl leading-tight text-[#111111] sm:text-3xl">
          {label}
        </p>
        <SketchLoadingIndicator />
      </div>
    </div>
  );
}

export function SecondLifeLoadingScreen({
  visible,
  variant = 'app',
  error,
  onRetry,
}: {
  visible: boolean;
  variant?: LoadingVariant;
  error?: string | null;
  onRetry?: () => void;
}) {
  const shouldShow = visible || Boolean(error);
  const [rendered, setRendered] = useState(shouldShow);

  useEffect(() => {
    if (shouldShow) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [shouldShow]);

  if (!rendered) return null;

  const cfg = LOADING_MESSAGES[variant];

  return (
    <div
      role={error ? 'alert' : 'status'}
      aria-live="polite"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#F2EBD2] px-4 py-6 transition-opacity duration-300 ${
        shouldShow ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      {/* Dekorasi bintang sparkle ringan */}
      <StarDoodle className="sl-star-sparkle pointer-events-none absolute top-10 left-10 h-6 w-6 opacity-60" />
      <StarDoodle className="sl-star-sparkle pointer-events-none absolute right-10 bottom-10 h-5 w-5 opacity-50" />

      <div className="sketch-card relative flex w-full max-w-md flex-col items-center gap-5 rounded-3xl bg-white px-6 py-8 text-center sm:px-8 sm:py-10">
        {/* Logo SECOND LIFE (rotasi lambat hanya saat loading) */}
        <BrandLogo
          sizeClass="h-14 w-14"
          subtitle="Material Rescue Agent"
          loadingSpin={!error}
        />

        {error ? (
          <>
            <LeafMascot className="h-16 w-16" />
            <div className="space-y-1.5">
              <h2 className="text-2xl font-extrabold leading-tight text-[#111111]">
                Belum berhasil memuat
              </h2>
              <p className="text-sm font-medium leading-relaxed text-[#4D4D46]">
                {error}
              </p>
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="sketch-btn inline-flex items-center gap-2 rounded-xl bg-[#00DCC4] px-5 py-2.5 text-sm font-bold text-[#111111]"
              >
                <RefreshCw className="h-4 w-4" />
                Coba Lagi
              </button>
            )}
          </>
        ) : (
          <>
            <p className="max-w-xs text-sm font-medium leading-relaxed text-[#4D4D46]">
              Sebentar ya, kami sedang menyiapkan semuanya untukmu.
            </p>

            <div className="w-full rounded-2xl border-2 border-[#111111] bg-[#F2EBD2]/70 px-4 py-5">
              <UpcycleMorphIllustration story={cfg.story} showCaption />
            </div>

            <div className="space-y-2.5">
              <p className="font-hand text-2xl leading-none text-[#111111]">
                {cfg.message}
              </p>
              <SketchLoadingIndicator />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
