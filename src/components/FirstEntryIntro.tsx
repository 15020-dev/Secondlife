import { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { BrightNatureStage } from './BrightNatureStage.tsx';

export const FIRST_INTRO_STORAGE_KEY = 'sl_intro_seen_v1';

export function hasSeenFirstIntro(): boolean {
  try {
    return window.localStorage.getItem(FIRST_INTRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markFirstIntroSeen(): void {
  try {
    window.localStorage.setItem(FIRST_INTRO_STORAGE_KEY, '1');
  } catch {
    // Abaikan jika penyimpanan browser dibatasi
  }
}

export function resetFirstIntroSeen(): void {
  try {
    window.localStorage.removeItem(FIRST_INTRO_STORAGE_KEY);
  } catch {
    // Abaikan
  }
}

interface FirstEntryIntroProps {
  /** Whether underlying Firebase auth initialization / backend verification has settled */
  appReady: boolean;
  /** Real application initialization step label (never fake percentages) */
  statusLabel: string;
  /** Triggered after smooth dissolve transition completes */
  onComplete: () => void;
  /** Minimum choreographed intro duration in ms when first seen (kept crisp & non-intrusive) */
  minDisplayMs?: number;
}

export function FirstEntryIntro({
  appReady,
  statusLabel,
  onComplete,
  minDisplayMs = 2250,
}: FirstEntryIntroProps) {
  const prefersReduced = useReducedMotion();
  const [minElapsed, setMinElapsed] = useState(() => Boolean(prefersReduced));
  const [exiting, setExiting] = useState(false);
  const completedRef = useRef(false);

  const finishIntro = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    markFirstIntroSeen();
    setExiting(true);
    const delay = prefersReduced ? 60 : 500;
    window.setTimeout(() => {
      onComplete();
    }, delay);
  }, [onComplete, prefersReduced]);

  useEffect(() => {
    if (prefersReduced) {
      setMinElapsed(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setMinElapsed(true);
    }, minDisplayMs);
    return () => window.clearTimeout(timer);
  }, [minDisplayMs, prefersReduced]);

  useEffect(() => {
    if (minElapsed && appReady && !completedRef.current) {
      finishIntro();
    }
  }, [minElapsed, appReady, finishIntro]);

  // Safety guard: never trap visitor on the splash overlay if auth/backend verification stalls > 9s
  useEffect(() => {
    const maxTimer = window.setTimeout(() => {
      if (!completedRef.current) {
        finishIntro();
      }
    }, 9000);
    return () => window.clearTimeout(maxTimer);
  }, [finishIntro]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        finishIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishIntro]);

  return (
    <BrightNatureStage
      cinematicSequence
      exiting={exiting}
      statusLabel={statusLabel}
      ariaLabel="Pembukaan platform Second Life"
      topLeftCaption="Indonesian Sustainable Network"
      zIndexClass="z-[120]"
      topRightAction={
        <button
          type="button"
          onClick={finishIntro}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/75 bg-white/48 px-4 py-2 text-xs font-semibold tracking-wide text-[#0B3B2E] shadow-[0_8px_22px_rgba(15,55,44,0.1)] backdrop-blur-xl transition-all hover:border-white hover:bg-white/78 active:scale-[0.98]"
        >
          <span>Lewati Intro</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      }
    />
  );
}
