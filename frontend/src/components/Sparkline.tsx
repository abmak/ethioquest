import { useId } from "react";
import { cn } from "../lib/utils";

/**
 * A 7-point trend line for KPI tiles. Purely decorative: the label and value
 * next to it carry the meaning, so it is hidden from assistive tech.
 */
export function Sparkline({
  points,
  className,
  stroke = "#1fa357",
}: {
  points: number[];
  className?: string;
  stroke?: string;
}) {
  const id = useId().replace(/:/g, "");
  if (points.length < 2) return null;

  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const step = 100 / (points.length - 1);

  const coords = points.map((value, i) => {
    const x = i * step;
    const y = 30 - ((value - min) / span) * 26 - 2;
    return `${x.toFixed(2)},${y.toFixed(2)}`;
  });

  const line = coords.join(" ");
  const area = `0,32 ${line} 100,32`;

  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      className={cn("h-8 w-full", className)}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={area} fill={`url(#${id}-fill)`} />
      <polyline
        points={line}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
