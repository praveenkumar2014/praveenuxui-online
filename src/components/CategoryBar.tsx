import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CATEGORIES } from "@/data/categories";
import { cn } from "@/utils/cn";

interface CategoryBarProps {
  active: string;
  hrefFor: (slug: string) => string;
  onSelect: (slug: string) => void;
}

export function CategoryBar({ active, hrefFor, onSelect }: CategoryBarProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const updateEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setEdges({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    updateEdges();
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateEdges]);

  // Keep the active chip centered in view without scrolling the page.
  useEffect(() => {
    const el = scrollerRef.current;
    const chip = el?.querySelector<HTMLElement>(`[data-slug="${active}"]`);
    if (!el || !chip) return;
    el.scrollTo({ left: chip.offsetLeft - el.clientWidth / 2 + chip.offsetWidth / 2, behavior: "smooth" });
  }, [active]);

  const scrollByPage = (dir: 1 | -1) => {
    const el = scrollerRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: "smooth" });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const chips = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-chip]"));
    const idx = chips.indexOf(document.activeElement as HTMLElement);
    if (idx === -1) return;
    e.preventDefault();
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? chips.length - 1 : (idx + (e.key === "ArrowRight" ? 1 : -1) + chips.length) % chips.length;
    chips[next]?.focus();
    chips[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  return (
    <nav aria-label="Filter by category" className="relative min-w-0 flex-1">
      <div
        ref={scrollerRef}
        onScroll={updateEdges}
        onKeyDown={onKeyDown}
        className="no-scrollbar relative -mx-1 flex overflow-x-auto px-1 py-1"
      >
        <ul className="flex gap-2 pr-1">
          {CATEGORIES.map((c) => {
            const isActive = c.slug === active;
            return (
              <li key={c.slug} className="shrink-0">
                <a
                  href={hrefFor(c.slug)}
                  data-chip
                  data-slug={c.slug}
                  aria-current={isActive ? "page" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    onSelect(c.slug);
                  }}
                  className={cn(
                    "inline-flex h-9 items-center whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors",
                    isActive
                      ? "border-fg bg-fg text-canvas"
                      : "border-line text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg",
                  )}
                >
                  {c.label}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
      {edges.left && (
        <div className="absolute inset-y-0 left-0 flex items-center bg-canvas pr-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => scrollByPage(-1)}
            aria-label="Scroll categories left"
            className="inline-flex size-9 items-center justify-center rounded-full border border-line bg-canvas text-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            <ChevronLeft className="size-4" />
          </button>
        </div>
      )}
      {edges.right && (
        <div className="absolute inset-y-0 right-0 flex items-center bg-canvas pl-1.5">
          <button
            type="button"
            tabIndex={-1}
            onClick={() => scrollByPage(1)}
            aria-label="Scroll categories right"
            className="inline-flex size-9 items-center justify-center rounded-full border border-line bg-canvas text-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      )}
    </nav>
  );
}
