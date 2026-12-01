import { useEffect, useRef, useState, type ComponentType } from "react";
import { cn } from "../lib/utils";

export interface SegmentedItem<T extends string> {
  value: T;
  label: string;
  icon?: ComponentType<{ className?: string }>;
}

/**
 * Tabs with a pill that slides between options instead of jumping, measured
 * from the live DOM so it works with any label length and at any width.
 */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  items: readonly SegmentedItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState({ left: 0, width: 0 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const measure = () => {
      const active = wrap.querySelector<HTMLElement>('[data-active="true"]');
      if (!active) return;
      setPill({ left: active.offsetLeft, width: active.offsetWidth });
      setReady(true);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [value, items.length]);

  return (
    <div
      ref={wrapRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn("relative flex gap-1 rounded-xl border border-line bg-raised/70 p-1", className)}
    >
      <span
        className={cn(
          "pointer-events-none absolute inset-y-1 rounded-lg bg-surface shadow-sm ring-1 ring-line",
          // The first measurement should land instantly; later tab changes glide.
          ready && "opacity-100 transition-all duration-300 ease-out",
          !ready && "opacity-0",
        )}
        style={{ left: pill.left, width: pill.width }}
        aria-hidden
      />
      {items.map((item) => {
        const Icon = item.icon;
        const selected = value === item.value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={selected}
            data-active={selected}
            onClick={() => onChange(item.value)}
            className={cn(
              "relative z-10 inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition-colors",
              selected ? "text-brand-800 dark:text-brand-200" : "text-muted hover:text-ink",
            )}
          >
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
