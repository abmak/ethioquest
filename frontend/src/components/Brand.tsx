import { useId } from "react";
import { cn } from "../lib/utils";

/**
 * Ethio Quest mark: a tilted gem badge with a coffee-bean core, a highland
 * sunburst and an orbiting ring. Everything animates gently via CSS so the
 * logo feels alive without a video or image asset.
 */
export function BrandMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" className={cn("brand-mark overflow-visible", className)} aria-hidden>
      <defs>
        <linearGradient id={`${id}-badge`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#0f6b3a" />
          <stop offset="38%" stopColor="#2cb56a" />
          <stop offset="72%" stopColor="#55cf85" />
          <stop offset="100%" stopColor="#90ee90" />
        </linearGradient>
        <linearGradient id={`${id}-star`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#eafcf1" />
          <stop offset="100%" stopColor="#78d79c" />
        </linearGradient>
        <radialGradient id={`${id}-glow`} cx="0.3" cy="0.2" r="0.8">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft halo behind the badge. */}
      <circle cx="32" cy="32" r="27" fill={`url(#${id}-glow)`} />

      {/* Rotating dashed orbit in the brand green palette. */}
      <g className="brand-orbit">
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke="#2cb56a"
          strokeOpacity="0.6"
          strokeWidth="1.6"
          strokeDasharray="3 7"
          strokeLinecap="round"
        />
        <circle cx="32" cy="3" r="2.4" fill="#90ee90" />
        <circle cx="32" cy="61" r="1.8" fill="#55cf85" />
      </g>

      {/* Gem badge: a rounded diamond, rotated a few degrees. */}
      <g transform="rotate(-8 32 32)">
        <rect x="10" y="10" width="44" height="44" rx="15" fill={`url(#${id}-badge)`} />
        <rect x="10" y="10" width="44" height="44" rx="15" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1.2" />
        {/* Highlight sliver on the top edge. */}
        <path d="M17 20c4-5 10-7 16-7" stroke="#ffffff" strokeOpacity="0.5" strokeWidth="2.2" strokeLinecap="round" fill="none" />

        {/* Highland sunburst behind the core. */}
        <g className="brand-star" opacity="0.9">
          {Array.from({ length: 8 }).map((_, i) => (
            <rect
              key={i}
              x="31"
              y="15"
              width="1.8"
              height="6"
              rx="0.9"
              fill={`url(#${id}-star)`}
              transform={`rotate(${i * 45} 32 32)`}
            />
          ))}
        </g>

        {/* Coffee bean core: the shared table at the heart of the brand. */}
        <ellipse cx="32" cy="32" rx="9.5" ry="12" fill="#062e1a" />
        <ellipse cx="32" cy="32" rx="9.5" ry="12" fill="none" stroke="#90ee90" strokeOpacity="0.7" strokeWidth="1.2" />
        <path d="M32 22c-4 5-4 15 0 20" stroke="#90ee90" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.9" />
        <circle cx="27.5" cy="26.5" r="2" fill="#ffffff" opacity="0.35" />
      </g>

      {/* Counter-rotating sparkle ring for depth. */}
      <g className="brand-orbit-reverse">
        <circle cx="32" cy="32" r="23" fill="none" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="0.8" strokeDasharray="1 6" />
      </g>
    </svg>
  );
}

/**
 * The Ethio Quest wordmark: an engraved deep-green "Ethio" set against a
 * travelling green-and-gold "Quest", closed by a woven tilet rule with a gold
 * diamond at its heart. Fraunces carries the display weight so the name reads
 * as a mark, not as body copy.
 */
export function BrandLockup({
  className,
  size = "md",
  tagline = false,
}: {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  tagline?: boolean;
}) {
  const markSize = {
    sm: "h-8 w-8",
    md: "h-9 w-9 sm:h-10 sm:w-10",
    lg: "h-16 w-16",
    xl: "h-16 w-16 sm:h-24 sm:w-24",
  }[size];
  const textSize = {
    sm: "text-base",
    md: "text-lg sm:text-xl",
    lg: "text-3xl",
    xl: "text-[2rem] sm:text-5xl",
  }[size];

  return (
    <span
      className={cn(
        "brand-lockup inline-flex items-center gap-2.5",
        (size === "lg" || size === "xl") && "gap-4",
        className,
      )}
    >
      <BrandMark className={cn(markSize, "brand-float shrink-0")} />
      <span className="flex min-w-0 flex-col leading-none">
        <span className={cn("brand-type font-display font-black", textSize)}>
          <span className="brand-ethio">Ethio</span>{" "}
          <span className="brand-wordmark">Quest</span>
        </span>
        {tagline && (
          <span className="brand-tagline mt-2 text-[10px] font-bold uppercase tracking-[0.34em] text-muted">
            Learn · Explore · Share
          </span>
        )}
        <span className="brand-underline mt-1.5 h-[3px] w-full rounded-full" aria-hidden />
      </span>
    </span>
  );
}
