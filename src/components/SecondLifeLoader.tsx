import React, { useEffect, useState } from 'react';
import { AlertCircle, Leaf, RefreshCw } from 'lucide-react';
import { StarDoodle } from './SketchDoodles.tsx';
import { BrightNatureStage } from './BrightNatureStage.tsx';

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
    message: 'Mencari kecocokan terbaik...',
    story: 'cardboard',
  },
  analyze: {
    message: 'Menganalisis informasi...',
    story: 'fabric',
  },
  save: {
    message: 'Menyimpan perubahan...',
    story: 'paper',
  },
  request: {
    message: 'Menyiapkan hasil analisis...',
    story: 'bottle',
  },
  dashboard: {
    message: 'Menyiapkan ruang kerja Second Life...',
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
        stroke="#064E3B"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeDasharray="4 4"
      />
      <path
        d="M27 7L34 12.5L26 17"
        stroke="#064E3B"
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
        stroke="#064E3B"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M12 24L4 17L24 10L32 16"
        fill="#D9BD8B"
        stroke="#064E3B"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M52 24L60 17L40 10L32 16"
        fill="#D9BD8B"
        stroke="#064E3B"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 16V54"
        stroke="#064E3B"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M18 35L26 39"
        stroke="#064E3B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M38 38L46 35"
        stroke="#064E3B"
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
        fill="#047857"
        stroke="#064E3B"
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
        stroke="#064E3B"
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
        stroke="#064E3B"
        strokeWidth="2.2"
      />
      <path
        d="M27 39.5H37"
        stroke="#064E3B"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M26 21H38"
        stroke="#064E3B"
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
        stroke="#064E3B"
        strokeWidth="2.6"
      />
      <path
        d="M26 14L20 24V50C20 53.3 22.7 56 26 56H38C41.3 56 44 53.3 44 50V24L38 14H26Z"
        fill="#D5ECE7"
        stroke="#064E3B"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M20 32H44V42H20V32Z"
        fill="#8DBAB3"
        stroke="#064E3B"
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
        stroke="#064E3B"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M32 23C25 22 20 17 21 11C27 11 32 16 32 23Z"
        fill="#7DB484"
        stroke="#064E3B"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 20C39 19 44 14 43 8C37 8 32 13 32 20Z"
        fill="#047857"
        stroke="#064E3B"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <ellipse
        cx="32"
        cy="34"
        rx="14"
        ry="4.5"
        fill="#A37C52"
        stroke="#064E3B"
        strokeWidth="2.4"
      />
      <path
        d="M18 34L20 51C20.4 53.8 22.8 56 25.6 56H38.4C41.2 56 43.6 53.8 44 51L46 34"
        fill="#E8D1A9"
        stroke="#064E3B"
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
        fill="#047857"
        stroke="#064E3B"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M26 24L48 18L54 40L32 46L26 24Z"
        fill="#E8D1A9"
        stroke="#064E3B"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 38L36 34L42 52L20 55L16 38Z"
        fill="#D99BAE"
        stroke="#064E3B"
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
        stroke="#064E3B"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M14 24H50L47 54H17L14 24Z"
        fill="#E8D1A9"
        stroke="#064E3B"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M16 39H48L47 54H17L16 39Z"
        fill="#047857"
        stroke="#064E3B"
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
        stroke="#064E3B"
        strokeWidth="2.2"
      />
      <path
        d="M27 33H37"
        stroke="#064E3B"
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
        stroke="#064E3B"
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
        stroke="#064E3B"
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
        stroke="#064E3B"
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
        fill="#047857"
        stroke="#064E3B"
        strokeWidth="2.8"
      />
      <rect
        x="15"
        y="10"
        width="9"
        height="44"
        rx="2"
        fill="#E8D1A9"
        stroke="#064E3B"
        strokeWidth="2.6"
      />
      <rect
        x="29"
        y="19"
        width="16"
        height="11"
        rx="2"
        fill="#FFFFFF"
        stroke="#064E3B"
        strokeWidth="2.1"
      />
      <path
        d="M32.5 24.5H41.5"
        stroke="#064E3B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Pita pembatas buku */}
      <path
        d="M39 54V43H45V54L42 50.5L39 54Z"
        fill="#D99BAE"
        stroke="#064E3B"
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
          className={`flex items-center justify-center rounded-xl border border-[#047857]/15 bg-white transition-all duration-300 dark:border-[#A7F3D0]/18 dark:bg-[#0E2720] ${
            compact ? 'h-14 w-14' : 'h-20 w-20 shadow-[0_10px_28px_rgba(6,78,59,0.08)]'
          } ${transformed ? 'scale-95 opacity-65' : 'scale-105 opacity-100'}`}
        >
          {pair.before}
        </div>

        <HandDrawnArrow
          className={`sl-arrow-nudge shrink-0 ${compact ? 'h-5 w-7' : 'h-7 w-10'}`}
        />

        {/* Barang setelah dimanfaatkan kembali */}
        <div
          className={`sl-float flex items-center justify-center rounded-xl border border-[#047857]/15 bg-[#D1FAE5] transition-all duration-300 dark:border-[#A7F3D0]/18 dark:bg-[#123128] ${
            compact ? 'h-14 w-14' : 'h-20 w-20 shadow-[0_10px_28px_rgba(6,78,59,0.08)]'
          } ${transformed ? 'scale-105 opacity-100' : 'scale-95 opacity-75'}`}
        >
          {pair.after}
        </div>
      </div>

      {showCaption && (
        <p className="font-heading text-base text-[#172B25]/85 sm:text-lg dark:text-[#ECFDF5]/90">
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
      {/* Minimal emerald dot indicator matching official Second Life palette */}
      <div className="flex items-center gap-1.5">
        <span
          className={`sl-dot-1 block rounded-full bg-[#064E3B] dark:bg-[#6EE7B7] ${
            compact ? 'h-1.5 w-1.5' : 'h-2 w-2'
          }`}
        />
        <span
          className={`sl-dot-2 block rounded-full bg-[#047857] dark:bg-[#34D399] ${
            compact ? 'h-1.5 w-1.5' : 'h-2 w-2'
          }`}
        />
        <span
          className={`sl-dot-3 block rounded-full bg-[#A5DCD0] dark:bg-[#A7F3D0] ${
            compact ? 'h-1.5 w-1.5' : 'h-2 w-2'
          }`}
        />
      </div>

      {/* Minimal emerald indeterminate bar */}
      <div
        className={`relative overflow-hidden rounded-full bg-[#D1FAE5] dark:bg-[#123128] ${
          compact ? 'h-1 w-28' : 'h-1.5 w-44'
        }`}
      >
        <div className="sl-progress-runner absolute inset-y-0 left-0 w-2/5 rounded-full bg-[#047857] dark:bg-[#6EE7B7]" />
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
        className={`sl-glass-card flex flex-wrap items-center justify-center gap-3.5 rounded-2xl px-4 py-3 text-center ${className}`}
      >
        <UpcycleMorphIllustration
          story={cfg.story}
          compact
          showCaption={false}
        />
        <div className="flex flex-col items-center gap-1.5 sm:items-start">
          <p className="font-heading text-sm font-semibold leading-snug text-[#172B25] sm:text-base dark:text-[#ECFDF5]">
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
      className={`sl-glass-card flex flex-col items-center justify-center gap-3 rounded-2xl px-4 py-6 text-center sm:gap-4 sm:rounded-3xl sm:px-6 sm:py-8 ${className}`}
    >
      <UpcycleMorphIllustration story={cfg.story} showCaption />
      <div className="space-y-2 sm:space-y-2.5">
        <p className="font-heading text-base font-bold tracking-tight text-[#064E3B] sm:text-xl dark:text-[#ECFDF5]">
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
  statusOverride,
  error,
  onRetry,
  onBackToLogin,
  slowTimeoutMs = 9000,
}: {
  visible: boolean;
  variant?: LoadingVariant;
  statusOverride?: string;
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
    }, 340);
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
  const activeStatus = error
    ? 'Koneksi terganggu sementara'
    : isSlow
      ? 'Memuat lebih lama dari biasanya...'
      : statusOverride || cfg.message;

  const recoveryPanel = error ? (
    <div className="sl-bright-glass w-full rounded-3xl p-5 text-center sm:p-6">
      <h2 className="font-heading text-lg font-semibold text-[#0A362A] sm:text-xl">
        Belum berhasil memuat
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-[#1B4D3E]">
        {error}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#064E3B] px-6 py-2.5 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(6,78,59,0.24)] transition-all hover:bg-[#047857] active:scale-[0.98]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Coba Lagi</span>
          </button>
        )}
        {onBackToLogin && (
          <button
            type="button"
            onClick={onBackToLogin}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#064E3B]/20 bg-white/70 px-5 py-2.5 text-sm font-semibold text-[#0B3B2E] backdrop-blur-md transition-colors hover:bg-white/95"
          >
            Kembali ke Masuk
          </button>
        )}
      </div>
    </div>
  ) : isSlow ? (
    <div className="flex flex-wrap items-center justify-center gap-2.5">
      <button
        type="button"
        onClick={() => (onRetry ? onRetry() : window.location.reload())}
        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white shadow-[0_10px_24px_rgba(6,78,59,0.22)] transition-all hover:bg-[#047857] active:scale-[0.98]"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Muat Ulang</span>
      </button>
      {onBackToLogin && (
        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#064E3B]/20 bg-white/70 px-5 py-2 text-xs font-semibold text-[#0B3B2E] backdrop-blur-md transition-colors hover:bg-white/95"
        >
          Kembali ke Masuk
        </button>
      )}
    </div>
  ) : null;

  return (
    <BrightNatureStage
      cinematicSequence={false}
      exiting={!shouldShow}
      role={error ? 'alert' : 'status'}
      ariaLabel={error ? 'Gagal memuat Second Life' : 'Memuat Second Life'}
      statusLabel={activeStatus}
      recoverySlot={recoveryPanel}
      hideProgressTrack={Boolean(error)}
      zIndexClass="z-[100]"
    />
  );
}

export type ContextualSkeletonVariant =
  | 'cards'
  | 'dashboard'
  | 'agent'
  | 'supplier'
  | 'profile'
  | 'list'
  | 'map'
  | 'settings';

export function ContextualSkeleton({
  variant = 'cards',
  count = 6,
  label,
  className = '',
}: {
  variant?: ContextualSkeletonVariant;
  count?: number;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Memuat konten Second Life'}
      className={`w-full space-y-4 sm:space-y-5 ${className}`}
    >
      {label && (
        <div className="flex items-center gap-2 text-xs font-semibold text-[#047857] dark:text-[#6EE7B7]">
          <Leaf className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </div>
      )}

      {variant === 'cards' && (
        <div className="grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: count }).map((_, idx) => (
            <div
              key={idx}
              className="sl-bento-card flex flex-col justify-between gap-3.5 rounded-[20px] p-3.5 sm:gap-4 sm:rounded-[24px] sm:p-4"
            >
              <div className="sl-shimmer aspect-[4/3] w-full rounded-xl sm:rounded-2xl" />
              <div className="space-y-2.5 px-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="sl-shimmer h-3.5 w-20 rounded-full" />
                  <div className="sl-shimmer h-3.5 w-16 rounded-full" />
                </div>
                <div className="sl-shimmer h-5 w-4/5 rounded-lg" />
                <div className="sl-shimmer h-3.5 w-3/5 rounded-lg" />
              </div>
              <div className="flex items-center justify-between border-t border-[#064E3B]/8 pt-3 px-1">
                <div className="sl-shimmer h-4 w-24 rounded-lg" />
                <div className="sl-shimmer h-8 w-24 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      )}

      {variant === 'dashboard' && (
        <div className="mx-auto max-w-6xl space-y-4 sm:space-y-6">
          <div className="sl-bento-card flex items-center justify-between gap-4 rounded-2xl p-4 sm:rounded-3xl sm:p-6">
            <div className="space-y-2.5">
              <div className="sl-shimmer h-3.5 w-28 rounded-full" />
              <div className="sl-shimmer h-7 w-52 sm:w-64 rounded-xl" />
              <div className="sl-shimmer h-3.5 w-64 sm:w-80 max-w-full rounded-lg" />
            </div>
            <div className="sl-shimmer hidden h-10 w-28 rounded-full sm:block" />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="sl-bento-card space-y-3 rounded-2xl p-3.5 sm:p-4">
                <div className="sl-shimmer h-3.5 w-24 sm:w-28 rounded-lg" />
                <div className="sl-shimmer h-8 w-16 rounded-xl" />
                <div className="sl-shimmer h-3 w-20 sm:w-24 rounded-lg" />
              </div>
            ))}
          </div>
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
            <div className="sl-bento-card h-48 rounded-2xl p-4 sm:h-64 sm:rounded-3xl sm:p-6 lg:col-span-7">
              <div className="sl-shimmer h-full w-full rounded-2xl" />
            </div>
            <div className="sl-bento-card h-52 space-y-3 rounded-2xl p-4 sm:h-64 sm:rounded-3xl sm:p-6 lg:col-span-5">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="sl-shimmer h-10 sm:h-12 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      )}

      {variant === 'agent' && (
        <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
          <div className="sl-bento-card space-y-4 rounded-[22px] p-4 sm:rounded-[28px] sm:p-6">
            <div className="flex items-center gap-3">
              <div className="sl-shimmer h-11 w-11 sm:h-12 sm:w-12 rounded-2xl" />
              <div className="space-y-2">
                <div className="sl-shimmer h-5 w-44 sm:w-48 rounded-lg" />
                <div className="sl-shimmer h-3.5 w-56 sm:w-72 max-w-full rounded-lg" />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="sl-shimmer h-9 w-32 sm:w-36 rounded-full" />
              <div className="sl-shimmer h-9 w-40 sm:w-44 rounded-full" />
              <div className="sl-shimmer h-9 w-28 sm:w-32 rounded-full" />
            </div>
            <div className="sl-shimmer h-32 sm:h-40 w-full rounded-2xl" />
          </div>
        </div>
      )}

      {(variant === 'supplier' || variant === 'profile') && (
        <div className="mx-auto max-w-6xl space-y-5 sm:space-y-6">
          <div className="sl-bento-card rounded-[22px] p-5 sm:rounded-[26px] sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
              <div className="sl-shimmer h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-2xl" />
              <div className="flex-1 space-y-2.5">
                <div className="sl-shimmer h-4 w-32 rounded-full" />
                <div className="sl-shimmer h-7 w-52 sm:w-60 rounded-xl" />
                <div className="sl-shimmer h-4 w-64 sm:w-80 max-w-full rounded-lg" />
              </div>
              <div className="sl-shimmer h-11 w-36 rounded-full" />
            </div>
          </div>
          <div className="grid gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="sl-bento-card space-y-3 rounded-[20px] p-3.5 sm:rounded-[24px] sm:p-4">
                <div className="sl-shimmer aspect-[4/3] w-full rounded-2xl" />
                <div className="sl-shimmer h-5 w-3/4 rounded-lg" />
                <div className="sl-shimmer h-3.5 w-1/2 rounded-lg" />
              </div>
            ))}
          </div>
        </div>
      )}

      {variant === 'list' && (
        <div className="mx-auto max-w-5xl space-y-3">
          {Array.from({ length: Math.min(count, 5) }).map((_, idx) => (
            <div
              key={idx}
              className="sl-bento-card flex items-start gap-3.5 rounded-2xl p-3.5 sm:gap-4 sm:p-5"
            >
              <div className="sl-shimmer h-10 w-10 sm:h-11 sm:w-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="sl-shimmer h-4 w-40 sm:w-48 rounded-lg" />
                  <div className="sl-shimmer h-3.5 w-16 sm:w-20 rounded-full" />
                </div>
                <div className="sl-shimmer h-3.5 w-full rounded-lg" />
                <div className="sl-shimmer h-3 w-32 sm:w-36 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      )}

      {variant === 'map' && (
        <div className="mx-auto max-w-6xl space-y-4 sm:space-y-5">
          <div className="sl-bento-card rounded-[22px] p-3.5 sm:rounded-[28px] sm:p-6">
            <div className="sl-shimmer h-[220px] w-full rounded-2xl sm:h-[340px]" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="sl-bento-card space-y-2 rounded-2xl p-3.5 sm:p-4">
                <div className="sl-shimmer h-3 w-16 rounded-full" />
                <div className="sl-shimmer h-5 w-32 rounded-lg" />
                <div className="sl-shimmer h-3 w-24 rounded-lg" />
              </div>
            ))}
          </div>
        </div>
      )}

      {variant === 'settings' && (
        <div className="mx-auto max-w-6xl space-y-4 sm:space-y-6">
          <div className="sl-bento-card space-y-3 rounded-[22px] p-5 sm:rounded-[28px] sm:p-7">
            <div className="sl-shimmer h-3.5 w-28 rounded-full" />
            <div className="sl-shimmer h-8 sm:h-9 w-60 sm:w-72 max-w-full rounded-xl" />
            <div className="sl-shimmer h-4 w-72 sm:w-96 max-w-full rounded-lg" />
          </div>
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
            <div className="sl-bento-card h-44 sm:h-56 rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 lg:col-span-5">
              <div className="sl-shimmer h-full w-full rounded-2xl" />
            </div>
            <div className="sl-bento-card h-44 sm:h-56 rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 lg:col-span-7">
              <div className="sl-shimmer h-full w-full rounded-2xl" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SecondLifeEmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  icon,
  className = '',
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`sl-bento-card flex flex-col items-center gap-3 rounded-[26px] bg-white p-8 text-center dark:bg-[#0E2720] ${className}`}
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#064E3B]/14 bg-[#ECFDF5] text-[#064E3B] dark:border-[#A7F3D0]/18 dark:bg-[#123128] dark:text-[#6EE7B7]">
        {icon ?? <Leaf className="h-7 w-7" />}
      </div>
      <h3 className="font-heading text-lg font-bold text-[#172B25] dark:text-[#ECFDF5]">{title}</h3>
      <p className="max-w-md text-xs leading-relaxed font-medium text-[#3F5951] sm:text-sm dark:text-[#A7D3C5]">
        {description}
      </p>
      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full bg-[#064E3B] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#047857]"
            >
              {actionLabel}
            </button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <button
              type="button"
              onClick={onSecondaryAction}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#064E3B]/18 bg-white px-5 py-2 text-xs font-semibold text-[#064E3B] transition-colors hover:bg-[#ECFDF5] dark:border-[#A7F3D0]/18 dark:bg-[#092019] dark:text-[#A7F3D0] dark:hover:bg-[#123128]"
            >
              {secondaryActionLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SecondLifeErrorState({
  title = 'Terjadi kendala saat memuat data',
  message,
  onRetry,
  retryLabel = 'Coba Lagi',
  className = '',
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#D12C4A]/22 bg-[#FDE8EC]/85 p-5 sm:flex-row sm:items-center dark:border-[#FDA4AF]/25 dark:bg-[#2A1219] ${className}`}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 text-[#A11D38] dark:bg-[#3A1620] dark:text-[#FDA4AF]">
          <AlertCircle className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-heading text-sm font-bold text-[#A11D38] dark:text-[#FECDD3]">{title}</p>
          <p className="mt-0.5 text-xs font-medium leading-relaxed text-[#7F1D2E] dark:text-[#FDA4AF]/90">
            {message}
          </p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full bg-[#A11D38] px-4 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-110"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </button>
      )}
    </div>
  );
}
