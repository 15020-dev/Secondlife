import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { BrandLogo } from './BrandLogo.tsx';
import { SL_EASE } from './MotionPrimitives.tsx';
import brightLandscapeWide from '../assets/images/bright_nature_landscape_wide_1798246577801.jpg';
import brightLandscapePortrait from '../assets/images/bright_nature_landscape_portrait_1798246577600.jpg';

interface BrightNatureStageProps {
  /** Real application loading status label (no fake percentages) */
  statusLabel: string;
  /** Enables the gentle choreographed reveal on first entry */
  cinematicSequence?: boolean;
  /** Triggers smooth fade-out dissolve into the active app route */
  exiting?: boolean;
  /** Accessibility role ('status' during normal load, 'alert' on error) */
  role?: 'status' | 'alert';
  ariaLabel?: string;
  /** Optional top-right action slot (e.g. Skip Intro button) */
  topRightAction?: React.ReactNode;
  /** Optional subtle left signature text */
  topLeftCaption?: string;
  /** Optional recovery UI panel shown on error or slow network */
  recoverySlot?: React.ReactNode;
  /** Hides the progress rail when displaying an error panel */
  hideProgressTrack?: boolean;
  /** Layer stacking z-index class */
  zIndexClass?: string;
}

export function BrightNatureStage({
  statusLabel,
  cinematicSequence = true,
  exiting = false,
  role = 'status',
  ariaLabel = 'Memuat Second Life',
  topRightAction,
  topLeftCaption,
  recoverySlot,
  hideProgressTrack = false,
  zIndexClass = 'z-[115]',
}: BrightNatureStageProps) {
  const prefersReduced = useReducedMotion();
  const fastMode = !cinematicSequence || Boolean(prefersReduced);
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <motion.div
      role={role}
      aria-live="polite"
      aria-label={ariaLabel}
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
      animate={
        exiting
          ? { opacity: 0, scale: prefersReduced ? 1 : 1.016 }
          : { opacity: 1, scale: 1 }
      }
      transition={{
        duration: prefersReduced ? 0.05 : exiting ? 0.5 : cinematicSequence ? 0.42 : 0.22,
        ease: SL_EASE,
      }}
      className={`sl-bright-nature-canvas fixed inset-0 ${zIndexClass} ${
        exiting ? 'pointer-events-none' : ''
      } flex min-h-[100dvh] h-[100dvh] flex-col items-center justify-between overflow-hidden px-[max(1.25rem,env(safe-area-inset-left))] pt-[max(1.1rem,env(safe-area-inset-top))] pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.35rem,env(safe-area-inset-bottom))] text-[#0B3B2E] select-none`}
    >
      {/* 1. Full-Bleed Bright Photorealistic Nature Landscape with Subtle Parallax */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {!imageFailed && (
          <div
            className={
              prefersReduced
                ? 'h-full w-full'
                : 'sl-landscape-drift h-full w-full'
            }
          >
            <picture className="block h-full w-full">
              <source
                media="(max-width: 767px) and (orientation: portrait)"
                srcSet={brightLandscapePortrait}
              />
              <img
                src={brightLandscapeWide}
                alt="Pemandangan pegunungan berkabut, danau jernih, dan hutan tropis cerah pada pagi hari"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover object-center"
              />
            </picture>
          </div>
        )}

        {/* Warm Morning Sunlight & Soft Sky Illumination */}
        <div
          className={
            prefersReduced
              ? 'absolute -top-[18%] left-[4%] h-[68vh] w-[72vw] rounded-full opacity-55 blur-2xl'
              : 'sl-sunbeam-shift absolute -top-[18%] left-[4%] h-[68vh] w-[72vw] rounded-full blur-2xl'
          }
          style={{
            background:
              'radial-gradient(ellipse 68% 58% at 38% 36%, rgba(255, 250, 232, 0.56) 0%, rgba(226, 248, 240, 0.24) 48%, transparent 78%)',
          }}
        />

        {/* Soft Angled Sunlight Ray across Lake & Canopy */}
        <div
          className={
            prefersReduced
              ? 'absolute -top-[12%] left-[14%] h-[88vh] w-[42vw] max-w-[520px] -rotate-[18deg] opacity-40 blur-2xl'
              : 'sl-sunbeam-shift absolute -top-[12%] left-[14%] h-[88vh] w-[42vw] max-w-[520px] -rotate-[18deg] blur-2xl'
          }
          style={{
            animationDelay: '-4.5s',
            background:
              'linear-gradient(180deg, rgba(255, 251, 235, 0.36) 0%, rgba(236, 253, 245, 0.16) 52%, transparent 86%)',
          }}
        />

        {/* Translucent Drifting Valley Mist Veils */}
        <div
          className={
            prefersReduced
              ? 'absolute inset-x-[-10%] top-[36%] h-[30vh] opacity-38 blur-2xl'
              : 'sl-mist-drift-a absolute inset-x-[-10%] top-[36%] h-[30vh] blur-2xl'
          }
          style={{
            background:
              'radial-gradient(ellipse 75% 58% at 50% 50%, rgba(248, 252, 249, 0.52) 0%, rgba(225, 244, 238, 0.24) 55%, transparent 86%)',
          }}
        />
        <div
          className={
            prefersReduced
              ? 'absolute inset-x-[-12%] bottom-[20%] h-[28vh] opacity-30 blur-2xl'
              : 'sl-mist-drift-b absolute inset-x-[-12%] bottom-[20%] h-[28vh] blur-2xl'
          }
          style={{
            background:
              'radial-gradient(ellipse 72% 55% at 48% 50%, rgba(243, 250, 247, 0.44) 0%, rgba(214, 240, 236, 0.18) 54%, transparent 84%)',
          }}
        />

        {/* Measured Top & Bottom Airy Daylight Contrast Scrims (preserves crisp foreground typography while leaving central lake vivid) */}
        <div
          className="absolute inset-x-0 top-0 h-[18vh]"
          style={{
            background:
              'linear-gradient(to bottom, rgba(242, 249, 250, 0.68) 0%, rgba(242, 249, 250, 0.24) 58%, transparent 100%)',
          }}
        />
        <div
          className="absolute inset-x-0 bottom-0 h-[40vh]"
          style={{
            background:
              'linear-gradient(to top, rgba(246, 250, 247, 0.9) 0%, rgba(244, 249, 246, 0.68) 44%, rgba(244, 249, 246, 0.22) 76%, transparent 100%)',
          }}
        />
      </div>

      {/* 2. Top Airy Navigation / Signature Row */}
      <div className="relative z-10 flex min-h-[44px] w-full max-w-5xl items-center justify-between gap-3">
        {topLeftCaption ? (
          <motion.p
            initial={fastMode ? { opacity: 1, y: 0 } : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: fastMode ? 0 : 0.52,
              delay: fastMode ? 0 : 0.1,
              ease: SL_EASE,
            }}
            className="text-[10.5px] font-semibold tracking-[0.18em] text-[#0E3F32]/82 uppercase sm:text-[11px]"
          >
            {topLeftCaption}
          </motion.p>
        ) : (
          <span aria-hidden="true" />
        )}

        {topRightAction && <div className="shrink-0">{topRightAction}</div>}
      </div>

      {/* 3. Center Focal Stage: Realistic Frosted Glassmorphism Panel + Untouched Logo + Typography */}
      <div className="relative z-10 flex w-full max-w-xl flex-col items-center px-2 text-center">
        <motion.div
          initial={
            fastMode
              ? { opacity: 1, scale: 1, y: 0 }
              : { opacity: 0, scale: 0.93, y: 14 }
          }
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{
            duration: fastMode ? 0.2 : 0.72,
            delay: fastMode ? 0 : 0.18,
            ease: SL_EASE,
          }}
          className="relative flex items-center justify-center"
        >
          {/* Subtle Mint & Warm Daylight Glow Behind Floating Glass */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-8 rounded-[52px] blur-2xl"
            style={{
              background:
                'radial-gradient(ellipse at 50% 50%, rgba(255, 255, 255, 0.42) 0%, rgba(167, 243, 208, 0.28) 46%, transparent 76%)',
            }}
          />

          {/* Subtle Organic Floating Drift */}
          <motion.div
            animate={prefersReduced ? undefined : { y: [0, -4, 0] }}
            transition={
              prefersReduced
                ? undefined
                : { duration: 6.2, repeat: Infinity, ease: 'easeInOut' }
            }
            className="relative"
          >
            {/* 1px Luminous Beveled Glass Edge */}
            <div
              className="rounded-[32px] p-[1px] shadow-[0_24px_64px_-16px_rgba(14,56,44,0.26),0_8px_24px_-8px_rgba(40,122,112,0.14),0_0_38px_rgba(167,243,208,0.24)] sm:rounded-[38px]"
              style={{
                background:
                  'linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(209, 250, 229, 0.62) 40%, rgba(255, 255, 255, 0.36) 72%, rgba(167, 243, 208, 0.76) 100%)',
              }}
            >
              {/* True Translucent Frosted Glass Sheet (landscape refracts softly behind) */}
              <div
                className="relative overflow-hidden rounded-[31px] px-7 py-5 backdrop-blur-xl backdrop-saturate-150 sm:rounded-[37px] sm:px-11 sm:py-7"
                style={{
                  background:
                    'linear-gradient(148deg, rgba(255, 255, 255, 0.46) 0%, rgba(244, 252, 248, 0.28) 52%, rgba(232, 248, 241, 0.38) 100%)',
                  boxShadow:
                    'inset 0 1.5px 1px rgba(255, 255, 255, 0.85), inset 0 -1px 1px rgba(167, 243, 208, 0.34)',
                }}
              >
                {/* Upper-left Natural Glass Refraction Sheen */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(ellipse 68% 58% at 22% 16%, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.12) 44%, transparent 72%)',
                  }}
                />

                {/* Soft Edge-less Mint-Daylight Center Clarity Mist (keeps official dark-teal/mint logo razor sharp with ZERO opaque box) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-4 inset-y-3 rounded-full blur-lg"
                  style={{
                    background:
                      'radial-gradient(ellipse at 50% 50%, rgba(255, 255, 255, 0.42) 0%, rgba(236, 253, 245, 0.22) 52%, transparent 88%)',
                  }}
                />

                {/* Subtle Moving Glass Specular Reflection */}
                {!prefersReduced && (
                  <div
                    aria-hidden="true"
                    className="sl-glass-sweep pointer-events-none absolute inset-y-0 -left-1/2 w-1/2"
                    style={{
                      background:
                        'linear-gradient(106deg, transparent 0%, rgba(255, 255, 255, 0.14) 34%, rgba(255, 255, 255, 0.58) 50%, rgba(255, 255, 255, 0.12) 66%, transparent 100%)',
                    }}
                  />
                )}

                {/* Official Untouched Brand Logo */}
                <div className="relative z-10 flex items-center justify-center drop-shadow-[0_2px_10px_rgba(11,59,46,0.14)]">
                  <BrandLogo
                    variant="stacked"
                    sizeClass="h-[88px] w-auto sm:h-28 md:h-[116px]"
                    loadingSpin={false}
                  />
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>

        {/* Editorial Tagline & Subheadline */}
        <motion.div
          initial={fastMode ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: fastMode ? 0.18 : 0.62,
            delay: fastMode ? 0 : 0.36,
            ease: SL_EASE,
          }}
          className="mt-5 space-y-2 sm:mt-7"
        >
          <p className="font-serif-editorial text-balance text-[26px] leading-tight font-semibold tracking-[0.015em] text-[#0A362A] italic drop-shadow-[0_1px_12px_rgba(255,255,255,0.7)] sm:text-[34px]">
            Live. Explore. Be Yourself.
          </p>
          <p className="text-[10.5px] font-semibold tracking-[0.17em] text-[#145242] uppercase drop-shadow-[0_1px_8px_rgba(255,255,255,0.65)] sm:text-xs sm:tracking-[0.21em]">
            THE FUTURE OF DIGITAL LIFE, INSPIRED BY NATURE.
          </p>
        </motion.div>

        {/* Optional Error / Slow Recovery Glass Panel */}
        {recoverySlot && <div className="mt-5 w-full max-w-sm">{recoverySlot}</div>}
      </div>

      {/* 4. Bottom Stage: Glass-Inspired Luminous Loading Track + Account Sync Status */}
      <motion.div
        initial={fastMode ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: fastMode ? 0.16 : 0.54,
          delay: fastMode ? 0 : 0.48,
          ease: SL_EASE,
        }}
        className="relative z-10 flex min-h-[54px] w-full max-w-[272px] flex-col items-center justify-end gap-3 text-center sm:max-w-[310px]"
      >
        {!hideProgressTrack && (
          <div className="relative flex w-full items-center justify-center py-1">
            {/* Soft Mint Ambient Halo Around Glass Rail */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 h-3 rounded-full opacity-60 blur-md"
              style={{
                background:
                  'linear-gradient(90deg, rgba(16, 185, 129, 0.1) 0%, rgba(110, 231, 183, 0.42) 50%, rgba(16, 185, 129, 0.1) 100%)',
              }}
            />

            {/* Thin Translucent Glass Track */}
            <div
              aria-hidden="true"
              className="relative h-[4.5px] w-full overflow-hidden rounded-full border border-white/85 bg-white/46 shadow-[inset_0_1px_2px_rgba(6,78,59,0.08)] backdrop-blur-md"
            >
              {prefersReduced ? (
                <div className="h-full w-full rounded-full bg-gradient-to-r from-[#10B981] via-[#34D399] to-[#6EE7B7]" />
              ) : (
                <div
                  className="sl-track-beam relative h-full w-[42%] rounded-full"
                  style={{
                    background:
                      'linear-gradient(90deg, transparent 0%, rgba(16, 185, 129, 0.58) 34%, rgba(52, 211, 153, 0.92) 74%, rgba(255, 255, 255, 0.98) 100%)',
                    boxShadow: '0 0 12px rgba(52, 211, 153, 0.55)',
                  }}
                >
                  {/* Subtle Luminous Glass Highlight Tip */}
                  <span className="absolute top-1/2 right-0 h-2 w-2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_10px_2px_rgba(110,231,183,0.88)]" />
                </div>
              )}
            </div>
          </div>
        )}

        <AnimatePresence mode="wait">
          <motion.p
            key={statusLabel}
            initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
            transition={{ duration: prefersReduced ? 0.05 : 0.24, ease: SL_EASE }}
            className="text-xs font-semibold tracking-[0.025em] text-[#0C3B2E] sm:text-[13px]"
          >
            {statusLabel}
          </motion.p>
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
