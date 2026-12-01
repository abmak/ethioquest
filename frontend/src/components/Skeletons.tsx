import { cn } from "../lib/utils";

/**
 * Loading placeholders that mirror the real cards, so a slow request still
 * leaves the page looking composed — no spinning circle in the middle of a
 * blank screen.
 */
export function SkeletonCard({ media = true, className }: { media?: boolean; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-line bg-surface p-4", className)}>
      {media && <div className="skeleton mb-3 aspect-[16/10] w-full rounded-lg" />}
      <div className="skeleton h-4 w-2/3" />
      <div className="skeleton mt-2 h-3 w-full" />
      <div className="skeleton mt-2 h-3 w-4/5" />
      <div className="mt-4 flex gap-2">
        <div className="skeleton h-5 w-16 rounded-full" />
        <div className="skeleton h-5 w-12 rounded-full" />
      </div>
    </div>
  );
}

export function CardGridSkeleton({
  count = 6,
  media = true,
  columns = "sm:grid-cols-2 lg:grid-cols-3",
}: {
  count?: number;
  media?: boolean;
  columns?: string;
}) {
  return (
    <ul className={cn("grid gap-4", columns)} aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <li key={i}>
          <SkeletonCard media={media} />
        </li>
      ))}
    </ul>
  );
}

/** Rows for the leaderboard, inbox and other list-shaped panels. */
export function ListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <ul className="flex flex-col gap-2" aria-hidden>
      {Array.from({ length: count }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
          <div className="skeleton h-9 w-9 rounded-full" />
          <div className="min-w-0 flex-1">
            <div className="skeleton h-3.5 w-1/3" />
            <div className="skeleton mt-2 h-3 w-2/3" />
          </div>
          <div className="skeleton h-6 w-12 rounded-full" />
        </li>
      ))}
    </ul>
  );
}
