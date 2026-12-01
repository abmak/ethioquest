import { useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

/**
 * Full-screen photo viewer with arrow keys, Escape to close and a counter.
 * Used anywhere a story shows more than one picture.
 */
export function Lightbox({
  images,
  index,
  onIndex,
  onClose,
  alt = "",
}: {
  images: string[];
  index: number | null;
  onIndex: (next: number) => void;
  onClose: () => void;
  alt?: string;
}) {
  const open = index !== null && images.length > 0;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") onIndex(((index ?? 0) + 1) % images.length);
      if (event.key === "ArrowLeft") onIndex(((index ?? 0) - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, index, images.length, onIndex, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex flex-col bg-black/92 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onClick={onClose}
    >
      <div className="flex items-center justify-between px-4 py-3 text-white/80">
        <span className="text-xs font-bold tabular-nums">
          {(index ?? 0) + 1} / {images.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-2 transition hover:bg-white/10 hover:text-white"
          aria-label="Close photo viewer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative flex flex-1 items-center justify-center px-2 pb-6">
        <img
          src={images[index ?? 0]}
          alt={alt}
          className="max-h-[82vh] max-w-full rounded-xl object-contain shadow-2xl"
          onClick={(event) => event.stopPropagation()}
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onIndex(((index ?? 0) - 1 + images.length) % images.length);
              }}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white transition hover:bg-black/70 sm:left-6"
              aria-label="Previous photo"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onIndex(((index ?? 0) + 1) % images.length);
              }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white transition hover:bg-black/70 sm:right-6"
              aria-label="Next photo"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
