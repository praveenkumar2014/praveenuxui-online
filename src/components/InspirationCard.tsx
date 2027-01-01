import { memo } from "react";
import { ArrowUpRight, Bookmark } from "lucide-react";
import { Thumbnail } from "@/components/Thumbnail";
import { CATEGORY_MAP } from "@/data/categories";
import { getFallbackImage, inspirations as localSeeds } from "@/data/inspirations";
import { getDomain } from "@/lib/format";
import type { Inspiration } from "@/types";
import { cn } from "@/utils/cn";

interface InspirationCardProps {
  item: Inspiration;
  saved: boolean;
  priority?: boolean;
  onToggleSave: (id: string) => void;
  onOpen: (id: string) => void;
}

/** Hidden until hover/focus on pointer devices; always visible on touch. */
const revealOnHover =
  "opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100";

export function primaryCategory(item: Inspiration): string {
  const slug = item.categories.find((c) => c !== "websites") ?? item.categories[0];
  return CATEGORY_MAP[slug]?.short ?? CATEGORY_MAP[slug]?.label ?? "Website";
}

function InspirationCardBase({ item, saved, priority, onToggleSave, onOpen }: InspirationCardProps) {
  const domain = getDomain(item.liveUrl);
  const localMatch = localSeeds.find((i) => i.id === item.id);
  const displaySrc = item.imageUrl || localMatch?.imageUrl || "";
  return (
    <li>
      <article className="group">
        <div className="relative rounded-xl border border-line bg-surface transition-colors duration-300 group-hover:border-line-strong">
          <button
            type="button"
            onClick={() => onOpen(item.id)}
            aria-haspopup="dialog"
            aria-label={`Open preview: ${item.title}`}
            className="block aspect-[16/10] w-full overflow-hidden rounded-[11px] focus-visible:outline-offset-[3px]"
          >
            <Thumbnail
              src={displaySrc}
              title={item.title}
              fallback={() => getFallbackImage(localMatch ?? item)}
              loading={priority ? "eager" : "lazy"}
              className="h-full w-full transition-transform duration-500 ease-out will-change-transform group-hover:scale-[1.025]"
            />
          </button>

          {item.featured && (
            <span className="pointer-events-none absolute left-3 top-3 rounded-md border border-line bg-canvas px-2 py-0.5 text-[11px] font-medium text-fg">
              Featured
            </span>
          )}

          <div className="absolute right-3 top-3 flex items-center gap-1.5">
            <a
              href={item.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Visit ${item.title} (opens in a new tab)`}
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-lg border border-line-strong bg-canvas text-fg transition-[opacity,background-color] duration-200 hover:bg-surface-2",
                revealOnHover,
              )}
            >
              <ArrowUpRight className="size-4" strokeWidth={1.75} />
            </a>
            <button
              type="button"
              onClick={() => onToggleSave(item.id)}
              aria-pressed={saved}
              aria-label={saved ? `Remove ${item.title} from saved` : `Save ${item.title}`}
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-lg border transition-[opacity,background-color,color] duration-200",
                saved
                  ? "border-fg bg-fg text-canvas opacity-100"
                  : cn("border-line-strong bg-canvas text-fg hover:bg-surface-2", revealOnHover),
              )}
            >
              <Bookmark className="size-4" strokeWidth={1.75} fill={saved ? "currentColor" : "none"} />
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3 px-0.5">
          <h3 className="min-w-0 truncate text-sm font-medium text-fg">
            {item.title}
            <span className="sr-only"> — {domain}</span>
          </h3>
          <span className="shrink-0 text-xs text-subtle">{primaryCategory(item)}</span>
        </div>
      </article>
    </li>
  );
}

export const InspirationCard = memo(InspirationCardBase);
