import { useCallback, useEffect, useId, useRef } from "react";
import {
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe,
  Link as LinkIcon,
  X,
} from "lucide-react";
import { Overlay } from "@/components/Overlay";
import { Thumbnail } from "@/components/Thumbnail";
import { CATEGORY_MAP } from "@/data/categories";
import { getFallbackImage, getImageSource, getPreviewUrl, hasFullPagePreview } from "@/data/inspirations";
import { formatCompact, formatDate, getDomain } from "@/lib/format";
import type { Inspiration } from "@/types";
import { cn } from "@/utils/cn";

interface PreviewDrawerProps {
  item: Inspiration | null;
  saved: boolean;
  related: Inspiration[];
  position: { index: number; total: number } | null;
  onClose: () => void;
  onToggleSave: (id: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenItem: (id: string) => void;
  onSelectCategory: (slug: string) => void;
  onCopyLink: (id: string) => void;
}

const iconBtn =
  "inline-flex size-9 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg disabled:pointer-events-none disabled:opacity-40";

export function PreviewDrawer({
  item,
  saved,
  related,
  position,
  onClose,
  onToggleSave,
  onPrev,
  onNext,
  onOpenItem,
  onSelectCategory,
  onCopyLink,
}: PreviewDrawerProps) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const open = !!item;
  const canStep = !!position && position.total > 1;

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    frameRef.current?.scrollTo({ top: 0 });
  }, [item?.id]);

  // ← / → browse neighbours — routed through the overlay stack, so a search modal opened on top wins.
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [role='radiogroup']")) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        onPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        onNext();
      }
    },
    [onPrev, onNext],
  );

  const domain = item ? getDomain(item.liveUrl) : "";
  const isFullPage = item ? hasFullPagePreview(item) : false;
  const source = item ? getImageSource(item) : "none";
  const isOgImage = !!item && source === "screenshot" && item.categories.includes("og-images");
  const frameLabel = source === "generated" ? (isFullPage ? "Generated · full page" : "Generated") : isOgImage ? "OG image" : "Screenshot";
  const caption =
    source === "generated"
      ? `Illustrative preview generated from the site’s design language${isFullPage ? " — scroll inside the frame to see the full page" : ""}.`
      : source === "screenshot"
        ? isOgImage
          ? "The page’s real Open Graph image, fetched with Firecrawl."
          : "Live homepage above the fold, captured with Firecrawl."
        : "";

  return (
    <Overlay
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      initialFocus={closeRef}
      onKeyDown={onKeyDown}
      containerClassName="flex justify-end"
      className="flex h-full w-full max-w-[920px] animate-drawer-in flex-col border-l border-line bg-canvas shadow-2xl shadow-black/40"
    >
      {item && (
        <>
          <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 sm:px-5">
            <button type="button" onClick={onPrev} disabled={!canStep} aria-label="Previous site" aria-keyshortcuts="ArrowLeft" className={iconBtn}>
              <ChevronLeft className="size-[18px]" />
            </button>
            <button type="button" onClick={onNext} disabled={!canStep} aria-label="Next site" aria-keyshortcuts="ArrowRight" className={iconBtn}>
              <ChevronRight className="size-[18px]" />
            </button>
            {position && (
              <span className="ml-1 text-xs tabular-nums text-subtle">
                {position.index + 1} / {position.total}
              </span>
            )}
            <div className="ml-auto flex items-center gap-1">
              <button type="button" onClick={() => onCopyLink(item.id)} aria-label="Copy link to this preview" className={iconBtn}>
                <LinkIcon className="size-[18px]" strokeWidth={1.75} />
              </button>
              <a
                href={item.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${item.title} in a new tab`}
                className={iconBtn}
              >
                <ArrowUpRight className="size-[18px]" strokeWidth={1.75} />
              </a>
              <button ref={closeRef} type="button" onClick={onClose} aria-label="Close preview" aria-keyshortcuts="Escape" className={iconBtn}>
                <X className="size-[18px]" />
              </button>
            </div>
          </div>

          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto">
            <div className="p-4 sm:p-6">
              <div className="overflow-hidden rounded-xl border border-line bg-surface">
                <div className="flex items-center gap-3 border-b border-line px-3 py-2.5">
                  <span className="flex gap-1.5" aria-hidden="true">
                    <span className="size-2.5 rounded-full bg-line-strong" />
                    <span className="size-2.5 rounded-full bg-line-strong" />
                    <span className="size-2.5 rounded-full bg-line-strong" />
                  </span>
                  <span className="mx-auto max-w-[60%] truncate rounded-md bg-surface-2 px-3 py-1 text-xs text-subtle">{domain}</span>
                  <span className="rounded border border-line px-1.5 text-[10px] font-medium uppercase leading-4 tracking-wider text-subtle">
                    {frameLabel}
                  </span>
                </div>
                <div
                  ref={frameRef}
                  role="region"
                  aria-label={`${item.title} full-page preview`}
                  tabIndex={0}
                  className={cn("overflow-y-auto", isFullPage && "max-h-[min(62vh,640px)]")}
                >
                  <Thumbnail
                    key={item.id}
                    src={getPreviewUrl(item)}
                    title={item.title}
                    fallback={() => getFallbackImage(item)}
                    fit="natural"
                    loading="eager"
                  />
                </div>
              </div>
              {caption && <p className="mt-2 text-xs text-subtle">{caption}</p>}

              <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h2 id={titleId} className="text-2xl font-semibold tracking-tight text-fg">
                    {item.title}
                  </h2>
                  <a
                    href={item.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 rounded text-sm text-muted transition-colors hover:text-fg"
                  >
                    {domain}
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </a>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleSave(item.id)}
                    aria-pressed={saved}
                    className={cn(
                      "inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors",
                      saved ? "border-line-strong bg-surface-3 text-fg" : "border-line text-fg hover:border-line-strong hover:bg-surface-2",
                    )}
                  >
                    <Bookmark className="size-4" strokeWidth={1.75} fill={saved ? "currentColor" : "none"} aria-hidden="true" />
                    {saved ? "Saved" : "Save"}
                  </button>
                  <a
                    href={item.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 items-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-canvas transition-opacity hover:opacity-90"
                  >
                    Visit live site
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </a>
                </div>
              </div>

              {item.description && <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">{item.description}</p>}

              <dl className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3">
                <div className="bg-canvas p-4">
                  <dt className="flex items-center gap-1.5 text-xs text-subtle">
                    <CalendarDays className="size-3.5" aria-hidden="true" /> Added
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-fg">
                    <time dateTime={item.addedAt}>{formatDate(item.addedAt)}</time>
                  </dd>
                </div>
                <div className="bg-canvas p-4">
                  <dt className="flex items-center gap-1.5 text-xs text-subtle">
                    <Eye className="size-3.5" aria-hidden="true" /> Views
                  </dt>
                  <dd className="mt-1 text-sm font-medium tabular-nums text-fg">{formatCompact(item.popularity)}</dd>
                </div>
                <div className="bg-canvas p-4">
                  <dt className="flex items-center gap-1.5 text-xs text-subtle">
                    <Globe className="size-3.5" aria-hidden="true" /> Domain
                  </dt>
                  <dd className="mt-1 truncate text-sm font-medium text-fg">{domain}</dd>
                </div>
              </dl>

              <div className="mt-6">
                <h3 className="text-xs font-medium uppercase tracking-wider text-subtle">Categories</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {item.categories.map((slug) => (
                    <li key={slug}>
                      <button
                        type="button"
                        onClick={() => onSelectCategory(slug)}
                        className="inline-flex h-8 items-center rounded-full border border-line px-3 text-[13px] font-medium text-muted transition-colors hover:border-line-strong hover:bg-surface-2 hover:text-fg"
                      >
                        {CATEGORY_MAP[slug]?.label ?? slug}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              {related.length > 0 && (
                <div className="mt-10 border-t border-line pt-8">
                  <h3 className="text-sm font-semibold text-fg">More like this</h3>
                  <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
                    {related.map((r) => (
                      <li key={r.id}>
                        <button type="button" onClick={() => onOpenItem(r.id)} className="group block w-full rounded-lg text-left">
                          <div className="overflow-hidden rounded-lg border border-line transition-colors group-hover:border-line-strong">
                            <Thumbnail
                              src={r.imageUrl}
                              title={r.title}
                              className="aspect-[16/10] transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          </div>
                          <span className="mt-2 block truncate text-sm text-fg">{r.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </Overlay>
  );
}
