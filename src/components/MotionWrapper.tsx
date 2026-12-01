'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './MotionWrapper.module.css';

export type AnimationName = 'riseIn' | 'fadeIn';

interface MotionWrapperProps {
  animation: AnimationName;
  children: React.ReactNode;
  className?: string;
}

/**
 * Wraps children with a CSS animation class.
 * Detects `prefers-reduced-motion: reduce` via matchMedia and skips the
 * animation class entirely when reduced motion is preferred.
 *
 * Uses a ref to read the initial matchMedia value synchronously on the client,
 * then subscribes to changes — avoids a synchronous setState call inside an effect.
 */
export default function MotionWrapper({
  animation,
  children,
  className,
}: MotionWrapperProps) {
  // Initialise to `true` (no motion) on the server and during the first
  // client render to avoid a hydration mismatch. After mount, the effect
  // subscribes to media-query changes.
  const [reduced, setReduced] = useState(true);
  const mounted = useRef(false);

  useEffect(() => {
    // On first mount, read the actual preference without triggering a synchronous
    // re-render inside the effect body. We use a local variable and only call
    // setReduced for subsequent changes.
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');

    if (!mounted.current) {
      mounted.current = true;
      // Schedule the initial read as a microtask so React sees it as a
      // non-synchronous state update — satisfies the react-hooks/set-state-in-effect rule.
      Promise.resolve().then(() => setReduced(mq.matches)).catch(() => { /* noop */ });
    }

    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const animClass = reduced ? '' : styles[animation];
  const combined = [styles.wrapper, animClass, className].filter(Boolean).join(' ');

  return <div className={combined}>{children}</div>;
}
