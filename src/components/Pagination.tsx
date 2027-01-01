import type { KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getPageTokens } from "@/lib/pagination";
import { cn } from "@/utils/cn";

interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

const base =
  "inline-flex h-9 min-w-9 items-center justify-center rounded-lg border text-sm font-medium tabular-nums transition-colors disabled:pointer-events-none disabled:opacity-40";

export function Pagination({ page, totalPages, onChange }: PaginationProps) {
  if (totalPages <= 1) return null;
  const tokens = getPageTokens(page, totalPages);

  // Left/Right arrows move focus across pagination controls.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;
    e.preventDefault();
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 : Math.min(buttons.length - 1, Math.max(0, idx + (e.key === "ArrowRight" ? 1 : -1)));
    buttons[next]?.focus();
  };

  return (
    <nav aria-label="Pagination" onKeyDown={onKeyDown}>
      <ul className="flex flex-wrap items-center justify-center gap-1.5">
        <li>
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onChange(page - 1)}
            aria-label="Previous page"
            className={cn(base, "gap-1 border-line px-2.5 text-muted hover:border-line-strong hover:text-fg sm:px-3")}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Previous</span>
          </button>
        </li>
        {tokens.map((t) =>
          typeof t === "number" ? (
            <li key={t}>
              <button
                type="button"
                onClick={() => onChange(t)}
                aria-label={`Page ${t}`}
                aria-current={t === page ? "page" : undefined}
                className={cn(
                  base,
                  "px-3",
                  t === page
                    ? "border-fg bg-fg text-canvas"
                    : "border-line text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg",
                )}
              >
                {t}
              </button>
            </li>
          ) : (
            <li key={t} aria-hidden="true" className="inline-flex h-9 min-w-7 items-center justify-center text-sm text-subtle">
              …
            </li>
          ),
        )}
        <li>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onChange(page + 1)}
            aria-label="Next page"
            className={cn(base, "gap-1 border-line px-2.5 text-muted hover:border-line-strong hover:text-fg sm:px-3")}
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
}
