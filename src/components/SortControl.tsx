import { useRef, type KeyboardEvent } from "react";
import { Bookmark, Clock, Flame, type LucideIcon } from "lucide-react";
import type { SortKey } from "@/types";
import { cn } from "@/utils/cn";

const OPTIONS: { key: SortKey; label: string; icon: LucideIcon }[] = [
  { key: "recent", label: "Recent", icon: Clock },
  { key: "popular", label: "Popular", icon: Flame },
  { key: "saved", label: "Saved", icon: Bookmark },
];

interface SortControlProps {
  value: SortKey;
  savedCount: number;
  onChange: (value: SortKey) => void;
}

/** Segmented radiogroup — arrow keys move + select, as per WAI-ARIA radio pattern. */
export function SortControl({ value, savedCount, onChange }: SortControlProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let next = idx;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (idx + 1) % OPTIONS.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (idx - 1 + OPTIONS.length) % OPTIONS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = OPTIONS.length - 1;
    else return;
    e.preventDefault();
    onChange(OPTIONS[next].key);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label="Sort inspiration"
      className="inline-flex h-10 shrink-0 items-center gap-0.5 rounded-xl border border-line bg-surface p-1"
    >
      {OPTIONS.map((o, idx) => {
        const checked = value === o.key;
        return (
          <button
            key={o.key}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onChange(o.key)}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors sm:px-3",
              checked ? "bg-surface-3 text-fg shadow-[inset_0_0_0_1px_var(--line-strong)]" : "text-muted hover:text-fg",
            )}
          >
            <o.icon className="size-3.5" strokeWidth={2} fill={o.key === "saved" && checked ? "currentColor" : "none"} aria-hidden="true" />
            <span>{o.label}</span>
            {o.key === "saved" && (
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 tabular-nums",
                  checked ? "bg-fg text-canvas" : "bg-surface-3 text-muted",
                )}
              >
                {savedCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
