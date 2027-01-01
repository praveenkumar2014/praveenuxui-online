import { Bookmark, SearchX } from "lucide-react";

interface EmptyStateProps {
  variant: "saved" | "search" | "filter";
  query?: string;
  categoryLabel?: string;
  onClear: () => void;
}

export function EmptyState({ variant, query, categoryLabel, onClear }: EmptyStateProps) {
  const Icon = variant === "saved" ? Bookmark : SearchX;
  const title =
    variant === "saved"
      ? "No saved sites here yet"
      : variant === "search"
        ? `No results for “${query}”`
        : "Nothing matches these filters";
  const body =
    variant === "saved"
      ? `Tap the bookmark on any card to build your collection${categoryLabel ? ` — nothing saved in ${categoryLabel} yet` : ""}. Saves stay in this browser.`
      : variant === "search"
        ? "Try a different keyword, check the spelling, or search across all categories."
        : "Try another category or reset your filters to see everything.";

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line-strong px-6 py-20 text-center">
      <span className="flex size-12 items-center justify-center rounded-xl border border-line bg-surface text-muted">
        <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h2 className="mt-5 text-base font-semibold text-fg">{title}</h2>
      <p className="mt-2 max-w-sm text-sm text-muted">{body}</p>
      <button
        type="button"
        onClick={onClear}
        className="mt-6 inline-flex h-9 items-center rounded-lg bg-fg px-4 text-sm font-medium text-canvas transition-opacity hover:opacity-90"
      >
        Clear filters
      </button>
    </div>
  );
}
