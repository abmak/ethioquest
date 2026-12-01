import { useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { cn } from "../lib/utils";

export type PrizePeriod = "DAILY" | "WEEKLY" | "MONTHLY";

const EAT_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * The instant the current prize period closes, in Ethiopia time (UTC+3, no
 * daylight saving): next midnight, next Monday, or the first of next month.
 */
export function endOfPrizePeriod(period: PrizePeriod, from: Date): Date {
  const eat = new Date(from.getTime() + EAT_OFFSET_MS);
  const year = eat.getUTCFullYear();
  const month = eat.getUTCMonth();
  const day = eat.getUTCDate();

  let end: number;
  if (period === "DAILY") {
    end = Date.UTC(year, month, day + 1);
  } else if (period === "WEEKLY") {
    // Weeks close at the end of Sunday: roll forward to the next Monday.
    const weekday = eat.getUTCDay();
    const daysToMonday = weekday === 0 ? 1 : 8 - weekday;
    end = Date.UTC(year, month, day + daysToMonday);
  } else {
    end = Date.UTC(year, month + 1, 1);
  }

  return new Date(end - EAT_OFFSET_MS);
}

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor(total / 3600) % 24,
    minutes: Math.floor(total / 60) % 60,
    seconds: total % 60,
  };
}

/** Live countdown to the close of the daily, weekly or monthly draw. */
export function PrizeCountdown({
  period,
  label,
  variant = "light",
  className,
}: {
  period: PrizePeriod;
  label?: string;
  variant?: "light" | "dark";
  className?: string;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = endOfPrizePeriod(period, new Date(now)).getTime() - now;
  const { days, hours, minutes, seconds } = parts(remaining);
  const dark = variant === "dark";

  const cells = [
    ...(days > 0 ? [{ value: days, unit: "d" }] : []),
    { value: hours, unit: "h" },
    { value: minutes, unit: "m" },
    { value: seconds, unit: "s" },
  ];

  return (
    <div
      className={cn(
        "inline-flex flex-wrap items-center gap-2 text-[11px] font-semibold",
        dark ? "text-leaf-100/80" : "text-muted",
        className,
      )}
      aria-label={`${label ?? "Prize closes"} in ${days} days ${hours} hours ${minutes} minutes`}
    >
      <span className="inline-flex items-center gap-1.5">
        <Timer className={cn("h-3.5 w-3.5", dark ? "text-accent-300" : "text-brand-600 dark:text-brand-300")} aria-hidden />
        {label ?? "Prize closes in"}
      </span>
      <span className="flex items-center gap-1">
        {cells.map((cell) => (
          <span
            key={cell.unit}
            className={cn(
              "inline-flex min-w-[2.1rem] items-center justify-center gap-0.5 rounded-md px-1.5 py-0.5 font-black tabular-nums",
              dark
                ? "border border-white/15 bg-white/10 text-white"
                : "border border-line bg-raised text-ink",
            )}
          >
            {String(cell.value).padStart(2, "0")}
            <span className={cn("text-[9px] font-bold", dark ? "text-leaf-100/60" : "text-muted")}>{cell.unit}</span>
          </span>
        ))}
      </span>
    </div>
  );
}
