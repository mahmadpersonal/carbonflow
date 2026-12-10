import { useEffect, useRef, useState } from 'react';

interface AnimatedNumberProps {
  value: number | null;
  formatter?: (val: number | null) => string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
}

export function AnimatedNumber({
  value,
  formatter,
  prefix = '',
  suffix = '',
  decimals = 0,
  durationMs = 380,
  className,
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState<number | null>(value);
  const prevValueRef = useRef<number | null>(value);

  useEffect(() => {
    if (value === null) {
      prevValueRef.current = null;
      setDisplayValue(null);
      return;
    }

    const startVal = prevValueRef.current ?? 0;
    const endVal = value;
    prevValueRef.current = value;

    if (
      startVal === endVal ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    ) {
      setDisplayValue(endVal);
      return;
    }

    const duration = Math.max(80, durationMs);
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + (endVal - startVal) * eased;
      setDisplayValue(t >= 1 ? endVal : next);
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, durationMs]);

  const formatted = formatter
    ? formatter(displayValue)
    : displayValue === null
      ? '—'
      : `${prefix}${displayValue.toLocaleString('en-US', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })}${suffix}`;

  return <span className={className}>{formatted}</span>;
}
