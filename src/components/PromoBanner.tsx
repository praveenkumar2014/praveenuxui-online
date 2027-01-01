import { ArrowUpRight, X } from "lucide-react";
import type { AdBanner } from "@/types";

interface PromoBannerProps {
  ad: AdBanner;
  onDismiss: () => void;
  onCta: (ad: AdBanner) => void;
}

/** Dynamic sponsored slot — fetched from /api/ads/active, tracks impressions & clicks. */
export function PromoBanner({ ad, onDismiss, onCta }: PromoBannerProps) {
  return (
    <aside
      aria-label="Sponsored"
      className="relative flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 pr-12 sm:flex-row sm:items-center sm:gap-5 sm:p-5 sm:pr-14"
    >
      <div
        aria-hidden="true"
        className="hidden size-14 shrink-0 grid-cols-2 gap-1 rounded-xl border border-line bg-canvas p-2.5 sm:grid"
      >
        <span className="rounded-[4px] bg-fg" />
        <span className="rounded-[4px] bg-line-strong" />
        <span className="rounded-[4px] bg-line-strong" />
        <span className="rounded-full bg-fg" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-fg">{ad.title}</p>
          <span className="rounded border border-line px-1.5 text-[10px] font-semibold uppercase leading-4 tracking-wider text-subtle">
            {ad.badge || "Ad"}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted">{ad.description}</p>
      </div>
      <a
        href={ad.targetUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        onClick={() => onCta(ad)}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 self-start rounded-lg border border-line-strong bg-surface-2 px-3.5 text-sm font-medium text-fg transition-colors hover:bg-surface-3 sm:self-auto"
      >
        {ad.ctaLabel || "Learn more"}
        <ArrowUpRight className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </a>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss sponsored banner"
        className="absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-lg text-subtle transition-colors hover:bg-surface-2 hover:text-fg"
      >
        <X className="size-4" />
      </button>
    </aside>
  );
}
