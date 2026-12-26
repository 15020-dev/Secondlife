import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { GENERATED_IMAGES } from '../../shared/constants.ts';
import { BrandLogo } from '../BrandLogo.tsx';

const AMBIENT_PARTICLES = [
  { id: 'p1', left: '14%', top: '26%', size: 4, delay: 0, dur: 9 },
  { id: 'p2', left: '34%', top: '42%', size: 3, delay: 1.4, dur: 11 },
  { id: 'p3', left: '58%', top: '24%', size: 5, delay: 2.2, dur: 12 },
  { id: 'p4', left: '72%', top: '56%', size: 3, delay: 0.7, dur: 10 },
  { id: 'p5', left: '24%', top: '68%', size: 4, delay: 3.1, dur: 13 },
  { id: 'p6', left: '84%', top: '34%', size: 3, delay: 1.9, dur: 9.5 },
  { id: 'p7', left: '46%', top: '76%', size: 4, delay: 2.6, dur: 11.5 },
];

export function AuthInlineAlert({
  tone,
  message,
}: {
  tone: 'error' | 'success';
  message: string;
}) {
  const isError = tone === 'error';
  return (
    <motion.div
      role={isError ? 'alert' : 'status'}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`mb-5 flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-[12.5px] leading-relaxed font-medium backdrop-blur-md ${
        isError
          ? 'border-[#C62847]/22 bg-[#FFF1F3]/90 text-[#9F1D35] dark:border-[#FDA4AF]/24 dark:bg-[#3A161F]/80 dark:text-[#FECDD3]'
          : 'border-[#17675F]/20 bg-[#E8F6F3]/92 text-[#13423C] dark:border-[#A5DCD0]/24 dark:bg-[#11332E]/85 dark:text-[#DCF1EA]'
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-[#17675F] dark:text-[#A5DCD0]"
          aria-hidden="true"
        />
      )}
      <span>{message}</span>
    </motion.div>
  );
}

export function AuthLoadingState({
  label = 'Memverifikasi sesi Anda...',
  sublabel = 'Menyiapkan ruang kerja SECOND LIFE secara aman.',
}: {
  label?: string;
  sublabel?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center py-8 text-center"
    >
      <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-[#17675F]/14 bg-gradient-to-br from-[#E8F6F3] to-white shadow-[0_14px_34px_rgba(23,103,95,0.12)] dark:border-[#A5DCD0]/20 dark:from-[#123732] dark:to-[#0A201D]">
        <BrandLogo variant="mark" sizeClass="h-9 w-9" loadingSpin />
      </div>
      <p className="mt-5 font-heading text-[15px] font-semibold text-[#173B37] dark:text-[#EAF7F4]">
        {label}
      </p>
      <p className="mt-1 max-w-xs text-[12.5px] leading-relaxed text-[#4D6E68] dark:text-[#A5DCD0]/78">
        {sublabel}
      </p>
      <div className="relative mt-5 h-1 w-40 overflow-hidden rounded-full bg-[#DDF1EA] dark:bg-[#173B37]">
        <div className="sl-progress-runner absolute inset-y-0 left-0 w-2/5 rounded-full bg-gradient-to-r from-[#17675F] via-[#287A70] to-[#A5DCD0]" />
      </div>
    </div>
  );
}

interface AuthLandscapeShellProps {
  children: React.ReactNode;
  widePanel?: boolean;
  panelKey: string;
  brandHeadline?: string;
  brandDescription?: string;
}

export function AuthLandscapeShell({
  children,
  widePanel = false,
  panelKey,
  brandHeadline = 'Every Possibility Begins Somewhere.',
  brandDescription = 'Temukan peluang baru dan hubungkan setiap potensi melalui ekosistem cerdas SECOND LIFE.',
}: AuthLandscapeShellProps) {
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [allowMotion, setAllowMotion] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarse = window.matchMedia('(pointer: coarse)');
    const sync = () => setAllowMotion(!mq.matches && !coarse.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!allowMotion) return;
    const nx = e.clientX / window.innerWidth - 0.5;
    const ny = e.clientY / window.innerHeight - 0.5;
    setParallax({ x: nx * -14, y: ny * -10 });
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className="relative min-h-[100dvh] w-full overflow-x-clip bg-[#0E312D] text-[#112A26] dark:bg-[#061A17]"
    >
      {/* Full-bleed atmospheric Kalimantan landscape backdrop (mobile + desktop depth) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <motion.div
          initial={allowMotion ? { scale: 1.07, opacity: 0.72 } : false}
          animate={{ scale: 1.04, opacity: 1 }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          className="h-full w-full will-change-transform"
          style={
            allowMotion
              ? {
                  transform: `translate3d(${parallax.x}px, ${parallax.y}px, 0) scale(1.06)`,
                  transition: 'transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
                }
              : undefined
          }
        >
          <img
            src={GENERATED_IMAGES.authSanctuary}
            alt=""
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center"
          />
        </motion.div>

        {/* Soft luxury morning mist + Deep Teal color grading */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(125deg, rgba(16,62,56,0.68) 0%, rgba(23,103,95,0.34) 44%, rgba(246,243,233,0.22) 72%, rgba(16,58,52,0.72) 100%)',
          }}
        />
        <div
          className="absolute inset-0 dark:opacity-100 opacity-0 transition-opacity"
          style={{
            background:
              'linear-gradient(160deg, rgba(6,26,23,0.72) 0%, rgba(14,48,43,0.48) 50%, rgba(6,22,20,0.82) 100%)',
          }}
        />

        {/* Delicate organic morning light bloom */}
        <div
          className="absolute -top-24 -left-16 h-[420px] w-[420px] rounded-full opacity-45 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(246,243,233,0.55) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -right-24 -bottom-24 h-[460px] w-[460px] rounded-full opacity-35 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(165,220,208,0.5) 0%, transparent 70%)',
          }}
        />

        {/* Subtle abstract nature-intelligence linework (desktop only) */}
        <svg
          className="absolute inset-0 hidden h-full w-full opacity-[0.18] lg:block"
          viewBox="0 0 1440 900"
          fill="none"
          preserveAspectRatio="xMidYMid slice"
        >
          <path
            d="M-40 610 C 180 540, 320 660, 540 590 C 710 535, 790 440, 960 470"
            stroke="#E8F6F3"
            strokeWidth="0.9"
            strokeDasharray="4 7"
          />
          <path
            d="M110 210 C 260 280, 420 200, 610 310 C 760 398, 860 340, 1020 300"
            stroke="#A5DCD0"
            strokeWidth="0.8"
          />
          <circle cx="320" cy="602" r="3.2" fill="#E8F6F3" />
          <circle cx="540" cy="590" r="2.4" fill="#A5DCD0" />
          <circle cx="610" cy="310" r="3" fill="#E8F6F3" />
          <circle cx="420" cy="240" r="2" fill="#F6F3E9" />
          <line x1="320" y1="602" x2="610" y2="310" stroke="#E8F6F3" strokeWidth="0.45" strokeOpacity="0.45" />
        </svg>

        {/* Sparse gentle floating luminous particles */}
        {allowMotion &&
          AMBIENT_PARTICLES.map((p) => (
            <motion.span
              key={p.id}
              className="absolute hidden rounded-full bg-[#E8F6F3] lg:block"
              style={{
                left: p.left,
                top: p.top,
                width: p.size,
                height: p.size,
                boxShadow: '0 0 12px rgba(165, 220, 208, 0.75)',
              }}
              initial={{ opacity: 0.12, y: 0 }}
              animate={{ opacity: [0.12, 0.58, 0.12], y: [-10, 10, -10] }}
              transition={{
                duration: p.dur,
                delay: p.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          ))}
      </div>

      {/* Main Split-Screen Container */}
      <div className="relative z-10 grid min-h-[100dvh] w-full lg:grid-cols-12">
        {/* LEFT — Brand Experience (Desktop) */}
        <aside className="hidden flex-col justify-between px-10 py-10 lg:col-span-6 lg:flex xl:col-span-7 xl:px-16 xl:py-12">
          {/* Top Brand Lockup */}
          <motion.div
            initial={allowMotion ? { opacity: 0, y: -12 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="flex items-center justify-between gap-4"
          >
            <div className="inline-flex items-center rounded-2xl border border-white/40 bg-white/92 px-4 py-2.5 shadow-[0_14px_38px_rgba(12,48,44,0.22)] backdrop-blur-xl">
              <BrandLogo
                variant="horizontal"
                sizeClass="h-8 w-8"
                wordmarkHeightClass="h-[19px]"
                tone="eco"
              />
            </div>
            <p className="text-[12px] font-medium tracking-[0.14em] text-[#E8F6F3]/88 uppercase">
              Live. Explore. Be Yourself.
            </p>
          </motion.div>

          {/* Bottom Editorial Storytelling */}
          <motion.div
            initial={allowMotion ? { opacity: 0, y: 20 } : false}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-xl"
          >
            <div className="mb-4 flex items-center gap-2.5">
              <span className="h-[1.5px] w-7 bg-[#A5DCD0]" aria-hidden="true" />
              <span className="text-[12px] font-medium tracking-[0.08em] text-[#DDF1EA]">
                Ekosistem Cerdas Berkelanjutan
              </span>
            </div>

            <h1 className="font-serif text-[clamp(2.65rem,4.5vw,4.15rem)] leading-[1.03] font-semibold tracking-[-0.02em] text-white drop-shadow-[0_4px_24px_rgba(9,36,32,0.3)] [text-wrap:balance]">
              {brandHeadline}
            </h1>

            <p className="mt-5 max-w-md text-[15.5px] leading-[1.72] font-normal text-[#E8F6F3]/92 drop-shadow-[0_2px_12px_rgba(9,36,32,0.25)]">
              {brandDescription}
            </p>

            {/* Quiet editorial metadata line (zero heavy card clutter) */}
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/22 pt-5 text-[12px] font-medium text-[#DDF1EA]/88">
              <span>38 Provinsi Indonesia</span>
              <span aria-hidden="true" className="h-1 w-1 rounded-full bg-[#A5DCD0]/70" />
              <span>Intelligent Matching</span>
              <span aria-hidden="true" className="h-1 w-1 rounded-full bg-[#A5DCD0]/70" />
              <span>Sesi Terenkripsi</span>
            </div>
          </motion.div>
        </aside>

        {/* RIGHT — Premium Translucent Glass Authentication Panel */}
        <main className="flex flex-col items-center justify-center px-4 pt-6 pb-[max(1.75rem,env(safe-area-inset-bottom,0px))] sm:px-8 sm:py-10 lg:col-span-6 lg:px-10 xl:col-span-5 xl:px-12">
          <div
            className={`w-full transition-all duration-300 ${
              widePanel ? 'max-w-[520px]' : 'max-w-[440px]'
            }`}
          >
            {/* Mobile Compact Brand Header (over landscape) */}
            <motion.div
              initial={allowMotion ? { opacity: 0, y: -10 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="mb-5 flex flex-col items-center text-center lg:hidden"
            >
              <div className="inline-flex items-center rounded-2xl border border-white/45 bg-white/92 px-4 py-2 shadow-[0_12px_30px_rgba(9,36,32,0.24)] backdrop-blur-xl">
                <BrandLogo
                  variant="horizontal"
                  sizeClass="h-7 w-7"
                  wordmarkHeightClass="h-[17px]"
                  tone="eco"
                />
              </div>
              <h1 className="mt-4 font-serif text-[28px] leading-[1.08] font-semibold tracking-[-0.015em] text-white drop-shadow-[0_2px_14px_rgba(6,28,24,0.35)] sm:text-[32px]">
                {brandHeadline}
              </h1>
              <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-[#E8F6F3]/92 drop-shadow-[0_2px_10px_rgba(6,28,24,0.3)]">
                {brandDescription}
              </p>
            </motion.div>

            {/* Translucent Frosted Glass Panel */}
            <motion.div
              key={panelKey}
              initial={allowMotion ? { opacity: 0, y: 16, scale: 0.99 } : false}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
              className="relative overflow-hidden rounded-[28px] border border-white/65 bg-white/86 shadow-[0_32px_84px_rgba(9,36,32,0.28)] backdrop-blur-2xl dark:border-[#A5DCD0]/20 dark:bg-[#0B221F]/84 dark:shadow-[0_32px_84px_rgba(0,0,0,0.5)]"
            >
              {/* Subtle luminous top reflection */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#A5DCD0]/90 to-transparent"
              />
              {/* Subtle inner top glass gleam */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-white/35 to-transparent dark:from-[#A5DCD0]/8 dark:to-transparent"
              />

              <div className="relative p-6 sm:p-8">{children}</div>
            </motion.div>

            {/* Quiet Security Footer */}
            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11.5px] font-medium text-[#E8F6F3]/88 drop-shadow-[0_1px_6px_rgba(6,28,24,0.35)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#A5DCD0]" aria-hidden="true" />
              <span>Autentikasi terenkripsi &amp; terlindungi oleh SECOND LIFE.</span>
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
