import type { ReactNode } from "react";
import { InspirationCard } from "@/components/InspirationCard";
import type { Inspiration } from "@/types";

/** 1 col < 768px · 2 cols 768–1279px · 3 cols ≥ 1280px */
export const GRID_CLASSES = "grid grid-cols-1 gap-x-5 gap-y-8 md:grid-cols-2 xl:grid-cols-3";

interface InspirationGridProps {
  items: Inspiration[];
  loading: boolean;
  skeletonCount: number;
  savedSet: Set<string>;
  empty: ReactNode;
  onToggleSave: (id: string) => void;
  onOpen: (id: string) => void;
}

export function InspirationGrid({ items, loading, skeletonCount, savedSet, empty, onToggleSave, onOpen }: InspirationGridProps) {
  return (
    <div aria-busy={loading}>
      {loading ? (
        <>
          <span className="sr-only">Loading inspiration…</span>
          <ul aria-hidden="true" className={GRID_CLASSES}>
            {Array.from({ length: skeletonCount }, (_, i) => (
              <SkeletonCard key={i} index={i} />
            ))}
          </ul>
        </>
      ) : items.length === 0 ? (
        empty
      ) : (
        <ul className={GRID_CLASSES}>
          {items.map((item, i) => (
            <InspirationCard
              key={item.id}
              item={item}
              saved={savedSet.has(item.id)}
              priority={i < 6}
              onToggleSave={onToggleSave}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export function SkeletonCard({ index = 0 }: { index?: number }) {
  return (
    <li>
      <div
        className="aspect-[16/10] w-full animate-shimmer rounded-xl border border-line bg-skeleton"
        style={{ animationDelay: `${(index % 6) * 90}ms` }}
      />
      <div className="mt-3 flex items-center justify-between gap-3 px-0.5">
        <div className="h-3.5 w-32 animate-shimmer rounded bg-skeleton" />
        <div className="h-3 w-14 animate-shimmer rounded bg-skeleton" />
      </div>
    </li>
  );
}
