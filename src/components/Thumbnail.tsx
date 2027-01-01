import { useState } from "react";
import { getInitials } from "@/lib/format";
import { cn } from "@/utils/cn";

interface ThumbnailProps {
  src: string;
  title: string;
  /** Lazily resolved secondary image tried when `src` fails (e.g. the generated preview). */
  fallback?: () => string | undefined;
  className?: string;
  imgClassName?: string;
  loading?: "lazy" | "eager";
  /** cover crops to the frame (top-aligned); natural keeps the image's full height. */
  fit?: "cover" | "natural";
}

/** Image with a fallback chain: src → fallback() → monochrome initials tile. */
export function Thumbnail({ src, title, fallback, className, imgClassName, loading = "lazy", fit = "cover" }: ThumbnailProps) {
  const [failed, setFailed] = useState<string[]>([]);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);

  let current = src && !failed.includes(src) ? src : undefined;
  if (!current && fallback) {
    const next = fallback();
    if (next && !failed.includes(next)) current = next;
  }
  if (!current) return <FallbackTile title={title} className={className} />;

  const active = current;
  return (
    <div className={cn("relative overflow-hidden bg-surface-2", className)}>
      <img
        src={active}
        alt={`${title} website preview`}
        loading={loading}
        decoding="async"
        draggable={false}
        onLoad={() => setLoadedSrc(active)}
        onError={() => setFailed((list) => (list.includes(active) ? list : [...list, active]))}
        className={cn(
          "block w-full transition-opacity duration-300",
          fit === "cover" ? "h-full object-cover object-top" : "h-auto",
          loadedSrc === active ? "opacity-100" : "opacity-0",
          imgClassName,
        )}
      />
    </div>
  );
}

export function FallbackTile({ title, className }: { title: string; className?: string }) {
  return (
    <div
      role="img"
      aria-label={`${title} — preview unavailable`}
      className={cn(
        "relative flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 overflow-hidden bg-surface-2",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-60 [background-image:linear-gradient(var(--line)_1px,transparent_1px),linear-gradient(90deg,var(--line)_1px,transparent_1px)] [background-size:32px_32px]"
      />
      <span className="relative flex size-16 items-center justify-center rounded-2xl border border-line-strong bg-surface text-xl font-semibold tracking-tight text-muted">
        {getInitials(title)}
      </span>
      <span className="relative text-xs font-medium text-subtle">Preview unavailable</span>
    </div>
  );
}
