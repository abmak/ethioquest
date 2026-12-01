import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/utils";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Counts from the previous value to the next one, so a stat strip animates in
 * instead of appearing as a finished number.
 */
export function useCountUp(value: number, duration = 900) {
  const [display, setDisplay] = useState(prefersReducedMotion() ? value : 0);
  const from = useRef(0);

  useEffect(() => {
    // requestAnimationFrame is paused in a background tab, so a counter that
    // waited for it would sit on 0. Show the real figure straight away.
    if (prefersReducedMotion() || document.visibilityState === "hidden") {
      from.current = value;
      setDisplay(value);
      return;
    }
    const origin = from.current;
    const start = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(origin + (value - origin) * eased));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        from.current = value;
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return display;
}

export function CountUp({
  value,
  suffix,
  className,
}: {
  value: number;
  suffix?: string;
  className?: string;
}) {
  const display = useCountUp(value);
  return (
    <span className={cn("tabular-nums", className)}>
      {display.toLocaleString()}
      {suffix}
    </span>
  );
}
