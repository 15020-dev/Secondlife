import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'framer-motion';

export const SL_EASE = [0.16, 1, 0.3, 1] as const;

function useIsCompactMotion(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(max-width: 639px)').matches),
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = () => setCompact(mq.matches);
    onChange();
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return compact;
}

export function MotionRoot({
  children,
  forceReducedMotion = false,
}: {
  children: React.ReactNode;
  forceReducedMotion?: boolean;
}) {
  return <MotionConfig reducedMotion={forceReducedMotion ? 'always' : 'user'}>{children}</MotionConfig>;
}

export function ScrollProgressBar() {
  const prefersReduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  if (prefersReduced) return null;
  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="pointer-events-none fixed top-0 right-0 left-0 z-50 h-[2.5px] origin-left bg-gradient-to-r from-[#064E3B] via-[#047857] to-[#6EE7B7]"
    />
  );
}

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  yOffset?: number;
}

export function ScrollReveal({
  children,
  className = '',
  delay = 0,
  yOffset = 18,
}: ScrollRevealProps) {
  const prefersReduced = useReducedMotion();
  const isCompact = useIsCompactMotion();
  const resolvedY = isCompact ? Math.min(yOffset, 8) : yOffset;
  const resolvedDuration = prefersReduced ? 0 : isCompact ? 0.28 : 0.56;
  const resolvedDelay = isCompact ? Math.min(delay, 0.06) : delay;

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: resolvedY }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      transition={{ duration: resolvedDuration, delay: resolvedDelay, ease: SL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerGroup({
  children,
  className = '',
  staggerDelay = 0.06,
}: {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}) {
  const prefersReduced = useReducedMotion();
  const isCompact = useIsCompactMotion();
  return (
    <motion.div
      initial={prefersReduced ? 'visible' : 'hidden'}
      whileInView="visible"
      viewport={{ once: true, amount: 0.05 }}
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: prefersReduced ? 0 : isCompact ? Math.min(staggerDelay, 0.03) : staggerDelay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const isCompact = useIsCompactMotion();
  return (
    <motion.div
      variants={{
        hidden: prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: isCompact ? 8 : 16 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: prefersReduced ? 0 : isCompact ? 0.26 : 0.48, ease: SL_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface ClipRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

export function ClipReveal({ children, className = '', delay = 0 }: ClipRevealProps) {
  const prefersReduced = useReducedMotion();
  const isCompact = useIsCompactMotion();
  return (
    <motion.div
      initial={
        prefersReduced || isCompact
          ? { opacity: prefersReduced ? 1 : 0.85, clipPath: 'inset(0% 0% 0% 0% round 24px)' }
          : { opacity: 0.45, clipPath: 'inset(6% 0% 6% 0% round 24px)', scale: 1.02 }
      }
      whileInView={{
        opacity: 1,
        clipPath: 'inset(0% 0% 0% 0% round 24px)',
        scale: 1,
      }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: prefersReduced ? 0 : isCompact ? 0.28 : 0.78, delay: isCompact ? 0 : delay, ease: SL_EASE }}
      className={`overflow-hidden ${isCompact ? '' : 'will-change-transform'} ${className}`}
    >
      {children}
    </motion.div>
  );
}

interface ParallaxFrameProps {
  children: React.ReactNode;
  className?: string;
  offset?: number;
}

export function ParallaxLayer({
  children,
  className = '',
  offset = 28,
}: ParallaxFrameProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const isCompact = useIsCompactMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const y = useTransform(scrollYProgress, [0, 1], [-offset, offset]);

  return (
    <div ref={ref} className={className}>
      <motion.div
        style={prefersReduced || isCompact ? undefined : { y }}
        className={`h-full w-full ${isCompact ? '' : 'will-change-transform'}`}
      >
        {children}
      </motion.div>
    </div>
  );
}

interface FloatingElementProps {
  children: React.ReactNode;
  className?: string;
  amplitude?: number;
  duration?: number;
}

export function FloatingElement({
  children,
  className = '',
  amplitude = 6,
  duration = 5.5,
}: FloatingElementProps) {
  const prefersReduced = useReducedMotion();
  const isCompact = useIsCompactMotion();
  if (prefersReduced || isCompact) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      className={className}
      animate={{ y: [-amplitude, amplitude, -amplitude] }}
      transition={{ duration, repeat: Infinity, ease: 'easeInOut' }}
    >
      {children}
    </motion.div>
  );
}

export function LineDrawPath({
  d,
  className = '',
  strokeWidth = 1.5,
}: {
  d: string;
  className?: string;
  strokeWidth?: number;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.path
      d={d}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      className={className}
      initial={prefersReduced ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0.2 }}
      whileInView={{ pathLength: 1, opacity: 1 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: prefersReduced ? 0 : 1.15, ease: SL_EASE }}
    />
  );
}

export function MagneticButton({
  children,
  onClick,
  className = '',
  type = 'button',
  ariaLabel,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
  ariaLabel?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLButtonElement | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 260, damping: 20 });
  const springY = useSpring(y, { stiffness: 260, damping: 20 });

  const handleMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (prefersReduced || !ref.current) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.14;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.14;
    x.set(Math.max(-8, Math.min(8, dx)));
    y.set(Math.max(-6, Math.min(6, dy)));
  };

  const handleLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.button
      ref={ref}
      type={type}
      aria-label={ariaLabel}
      onClick={onClick}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={prefersReduced ? undefined : { x: springX, y: springY }}
      whileTap={prefersReduced ? undefined : { scale: 0.985 }}
      className={className}
    >
      {children}
    </motion.button>
  );
}

interface CountUpNumberProps {
  value: number;
  loading?: boolean;
  decimals?: number;
  suffix?: string;
  className?: string;
}

export function CountUpNumber({
  value,
  loading = false,
  decimals = 0,
  suffix = '',
  className = '',
}: CountUpNumberProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const isInView = useInView(ref, { once: true, amount: 0.35 });
  const prefersReduced = useReducedMotion();
  const [displayVal, setDisplayVal] = useState(0);

  useEffect(() => {
    if (loading || !isInView) return;
    if (prefersReduced || value === 0) {
      setDisplayVal(value);
      return;
    }
    const durationMs = 750;
    const start = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const progress = Math.min((now - start) / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayVal(value * eased);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        setDisplayVal(value);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, loading, isInView, prefersReduced]);

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {loading
        ? '—'
        : `${displayVal.toLocaleString('id-ID', {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          })}${suffix}`}
    </span>
  );
}

export interface StackCardItem {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  description: string;
  highlight: string;
}

export function CardStackShowcase({ items }: { items: StackCardItem[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const prefersReduced = useReducedMotion();

  const next = () => setActiveIndex((prev) => (prev + 1) % items.length);

  return (
    <div className="space-y-4">
      <div className="relative min-h-[296px] w-full sm:min-h-[248px]">
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((item, idx) => {
            const offset = (idx - activeIndex + items.length) % items.length;
            if (offset > 2) return null;
            const isFront = offset === 0;
            return (
              <motion.button
                key={item.id}
                type="button"
                onClick={() => (isFront ? next() : setActiveIndex(idx))}
                initial={
                  prefersReduced
                    ? { opacity: isFront ? 1 : 0 }
                    : { opacity: 0, y: 26, scale: 0.94 }
                }
                animate={{
                  opacity: isFront ? 1 : offset === 1 ? 0.72 : 0.42,
                  y: offset * 14,
                  scale: 1 - offset * 0.045,
                  zIndex: items.length - offset,
                }}
                exit={
                  prefersReduced
                    ? { opacity: 0 }
                    : { opacity: 0, y: -24, scale: 0.96 }
                }
                transition={{ duration: prefersReduced ? 0 : 0.42, ease: SL_EASE }}
                className={`absolute inset-x-0 top-0 flex min-h-[244px] w-full flex-col justify-between rounded-[26px] border p-5 text-left transition-colors sm:min-h-[214px] sm:p-7 ${
                  isFront
                    ? 'border-[#6EE7B7]/35 bg-[#064E3B] text-white shadow-[0_24px_60px_rgba(2,44,34,0.34)]'
                    : 'border-[#064E3B]/18 bg-[#E8EEEA] text-[#172B25]'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isFront ? 'text-[#A7F3D0]' : 'text-[#047857]'
                      }`}
                    >
                      {item.number} · {item.subtitle}
                    </p>
                    <h3 className="font-heading mt-1.5 text-lg font-bold tracking-tight sm:text-2xl">
                      {item.title}
                    </h3>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium ${
                      isFront ? 'text-[#D1FAE5]/85' : 'text-[#3F5951]'
                    }`}
                  >
                    {isFront ? 'Kartu berikutnya →' : 'Lihat'}
                  </span>
                </div>

                <div className="space-y-3 pt-4">
                  <p
                    className={`text-sm leading-relaxed ${
                      isFront ? 'text-[#D1FAE5]/92' : 'text-[#2D473F]'
                    }`}
                  >
                    {item.description}
                  </p>
                  <p
                    className={`border-t pt-3 text-xs font-medium ${
                      isFront
                        ? 'border-white/14 text-[#6EE7B7]'
                        : 'border-[#064E3B]/12 text-[#064E3B]'
                    }`}
                  >
                    {item.highlight}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-2 pt-4">
        {items.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveIndex(idx)}
            aria-label={`Tampilkan pilar ${item.title}`}
            className={`h-2 rounded-full transition-all duration-200 ${
              idx === activeIndex
                ? 'w-8 bg-[#047857]'
                : 'w-2 bg-[#064E3B]/20 hover:bg-[#047857]/50'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
