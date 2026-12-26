import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { SL_EASE } from './MotionPrimitives.tsx';

interface PageTransitionProps {
  pageKey: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Reusable smooth route transition container.
 * Uses GPU-composited opacity + tiny vertical settle with zero layout shift.
 */
export function PageTransition({
  pageKey,
  children,
  className = '',
}: PageTransitionProps) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      key={pageKey}
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: prefersReduced ? 0 : 0.3,
        ease: SL_EASE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Smooth entrance wrapper for sticky shell navigation bars.
 * Animates opacity only so sticky headers never create a transform containing block
 * that breaks descendant fixed overlays or dropdown backdrops.
 */
export function NavbarMountReveal({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: prefersReduced ? 0 : 0.35, ease: SL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
