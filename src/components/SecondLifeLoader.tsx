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
    message: 'Menyiapkan Second Life...',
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
        stroke="#17675F"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray="4 4"
      />
      <path
        d="M27 7L34 12.5L26 17"
        stroke="#17675F"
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
        stroke="#17675F"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M12 24L4 17L24 10L32 16"
        fill="#D9BD8B"
        stroke="#17675F"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M52 24L60 17L40 10L32 16"
        fill="#D9BD8B"
        stroke="#17675F"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 16V54"
        stroke="#17675F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M18 35L26 39"
        stroke="#17675F"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M38 38L46 35"
        stroke="#17675F"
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
        fill="#287A70"
        stroke="#17675F"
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
        stroke="#17675F"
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
        stroke="#17675F"
        strokeWidth="2.2"
      />
      <path
        d="M27 39.5H37"
        stroke="#17675F"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M26 21H38"
        stroke="#17675F"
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
        stroke="#17675F"
        strokeWidth="2.6"
      />
      <path
        d="M26 14L20 24V50C20 53.3 22.7 56 26 56H38C41.3 56 44 53.3 44 50V24L38 14H26Z"
        fill="#D5ECE7"
        stroke="#17675F"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M20 32H44V42H20V32Z"
        fill="#8DBAB3"
        stroke="#17675F"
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
        stroke="#17675F"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M32 23C25 22 20 17 21 11C27 11 32 16 32 23Z"
        fill="#7DB484"
        stroke="#17675F"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 20C39 19 44 14 43 8C37 8 32 13 32 20Z"
        fill="#287A70"
        stroke="#17675F"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <ellipse
        cx="32"
        cy="34"
        rx="14"
        ry="4.5"
        fill="#A37C52"
        stroke="#17675F"
        strokeWidth="2.4"
      />
      <path
        d="M18 34L20 51C20.4 53.8 22.8 56 25.6 56H38.4C41.2 56 43.6 53.8 44 51L46 34"
        fill="#E8D1A9"
        stroke="#17675F"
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
        fill="#287A70"
        stroke="#17675F"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M26 24L48 18L54 40L32 46L26 24Z"
        fill="#E8D1A9"
        stroke="#17675F"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 38L36 34L42 52L20 55L16 38Z"
        fill="#D99BAE"
        stroke="#17675F"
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
        stroke="#17675F"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M14 24H50L47 54H17L14 24Z"
        fill="#E8D1A9"
        stroke="#17675F"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M16 39H48L47 54H17L16 39Z"
        fill="#287A70"
        stroke="#17675F"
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
        stroke="#17675F"
        strokeWidth="2.2"
      />
      <path
        d="M27 33H37"
        stroke="#17675F"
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
        stroke="#17675F"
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
        stroke="#17675F"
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
        stroke="#17675F"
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
        fill="#287A70"
        stroke="#17675F"
        strokeWidth="2.8"
      />
      <rect
        x="15"
        y="10"
        width="9"
        height="44"
        rx="2"
        fill="#E8D1A9"
        stroke="#17675F"
        strokeWidth="2.6"
      />
      <rect
        x="29"
        y="19"
        width="16"
        height="11"
        rx="2"
        fill="#FFFFFF"
        stroke="#17675F"
        strokeWidth="2.1"
      />
      <path
        d="M32.5 24.5H41.5"
        stroke="#17675F"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Pita pembatas buku */}
      <path
        d="M39 54V43H45V54L42 50.5L39 54Z"
        fill="#D99BAE"
        stroke="#17675F"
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
          className={`flex items-center justify-center rounded-xl border border-[#287A70]/15 bg-white transition-all duration-300 ${
            compact ? 'h-14 w-14' : 'h-20 w-20 shadow-[0_10px_28px_rgba(23,103,95,0.08)]'
          } ${transformed ? 'scale-95 opacity-65' : 'scale-105 opacity-100'}`}
        >
          {pair.before}
        </div>

        <HandDrawnArrow
          className={`sl-arrow-nudge shrink-0 ${compact ? 'h-5 w-7' : 'h-7 w-10'}`}
        />

        {/* Barang setelah dimanfaatkan kembali */}
        <div
          className={`sl-float flex items-center justify-center rounded-xl border border-[#287A70]/15 bg-[#D5ECE7] transition-all duration-300 ${
            compact ? 'h-14 w-14' : 'h-20 w-20 shadow-[0_10px_28px_rgba(23,103,95,0.08)]'
          } ${transformed ? 'scale-105 opacity-100' : 'scale-95 opacity-75'}`}
        >
          {pair.after}
        </div>
      </div>

      {showCaption && (
        <p className="font-heading text-base text-[#133A35]/85 sm:text-lg">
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
      {/* Minimal teal dot indicator matching official Second Life palette */}
      <div className="flex items-center gap-1.5">
        <span
          className={`sl-dot-1 block rounded-full bg-[#17675F] ${
            compact ? 'h-1.5 w-1.5' : 'h-2 w-2'
          }`}
        />
        <span
          className={`sl-dot-2 block rounded-full bg-[#287A70] ${
            compact ? 'h-1.5 w-1.5' : 'h-2 w-2'
          }`}
        />
        <span
          className={`sl-dot-3 block rounded-full bg-[#A5DCD0] ${
            compact ? 'h-1.5 w-1.5' : 'h-2 w-2'
          }`}
        />
      </div>

      {/* Minimal teal indeterminate bar */}
      <div
        className={`relative overflow-hidden rounded-full bg-[#DDF1EA] ${
          compact ? 'h-1 w-28' : 'h-1.5 w-44'
        }`}
      >
        <div className="sl-progress-runner absolute inset-y-0 left-0 w-2/5 rounded-full bg-[#287A70]" />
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
          <p className="font-heading text-xl leading-tight text-[#133A35]">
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
        <p className="font-heading text-2xl leading-tight text-[#133A35] sm:text-3xl">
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
  onBackToLogin,
  slowTimeoutMs = 9000,
}: {
  visible: boolean;
  variant?: LoadingVariant;
  error?: string | null;
  onRetry?: () => void;
  onBackToLogin?: () => void;
  slowTimeoutMs?: number;
}) {
  const shouldShow = visible || Boolean(error);
  const [rendered, setRendered] = useState(shouldShow);
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (shouldShow) {
      setRendered(true);
      return;
    }
    setIsSlow(false);
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [shouldShow]);

  useEffect(() => {
    if (!visible || error) {
      setIsSlow(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setIsSlow(true);
    }, slowTimeoutMs);
    return () => window.clearTimeout(timer);
  }, [visible, error, slowTimeoutMs]);

  if (!rendered) return null;

  const cfg = LOADING_MESSAGES[variant];

  return (
    <div
      role={error ? 'alert' : 'status'}
      aria-live="polite"
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-gradient-to-b from-[#E8F6F3] via-white to-[#DDF1EA] px-6 py-8 transition-opacity duration-300 ${
        shouldShow ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      {/* Subtle ambient glow behind centered logo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-72 w-72 rounded-full bg-[#A5DCD0]/30 blur-3xl"
      />

      <div className="relative flex w-full max-w-sm flex-col items-center gap-6 text-center">
        <BrandLogo
          variant="stacked"
          sizeClass="h-28 w-auto sm:h-32"
          loadingSpin={!error}
        />

        {error ? (
          <div className="w-full rounded-3xl border border-[#287A70]/15 bg-white/90 p-6 shadow-[0_14px_38px_rgba(23,103,95,0.1)] backdrop-blur-md">
            <h2 className="font-heading text-xl font-semibold text-[#17675F]">
              Belum berhasil memuat
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#4B635E]">
              {error}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#287A70] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#17675F]"
                >
                  <RefreshCw className="h-4 w-4" />
                  Coba Lagi
                </button>
              )}
              {onBackToLogin && (
                <button
                  type="button"
                  onClick={onBackToLogin}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#287A70]/25 bg-white px-5 py-2.5 text-sm font-semibold text-[#17675F] transition-colors hover:bg-[#E8F6F3]"
                >
                  Kembali ke Masuk
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3.5">
            <SketchLoadingIndicator />
            <div className="space-y-1">
              <p className="text-sm font-medium text-[#17675F]">
                {isSlow ? 'Memuat lebih lama dari biasanya...' : cfg.message}
              </p>
              <p className="text-xs font-medium tracking-wide text-[#287A70]/80">
                Live. Explore. Be Yourself.
              </p>
            </div>
            {isSlow && (
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => (onRetry ? onRetry() : window.location.reload())}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#287A70] px-5 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#17675F]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Muat Ulang
                </button>
                {onBackToLogin && (
                  <button
                    type="button"
                    onClick={onBackToLogin}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#287A70]/25 bg-white px-4 py-2 text-xs font-semibold text-[#17675F] transition-colors hover:bg-[#E8F6F3]"
                  >
                    Kembali ke Masuk
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
