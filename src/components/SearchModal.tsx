import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CornerDownLeft, Loader2, Search } from "lucide-react";
import { primaryCategory } from "@/components/InspirationCard";
import { Overlay } from "@/components/Overlay";
import { Thumbnail } from "@/components/Thumbnail";
import { CATEGORY_MAP } from "@/data/categories";
import { getFallbackImage } from "@/data/inspirations";
import { api } from "@/lib/api";
import { getDomain } from "@/lib/format";
import { byRecent, normalize, searchItems } from "@/lib/search";
import type { CategoryDTO, Inspiration } from "@/types";
import { cn } from "@/utils/cn";

type Option =
  | { type: "site"; item: Inspiration }
  | { type: "category"; slug: string; label?: string; count?: number }
  | { type: "query"; q: string; count: number };

interface Group {
  label: string;
  options: { option: Option; index: number }[];
}

interface SearchModalProps {
  open: boolean;
  items: Inspiration[];
  counts: Record<string, number>;
  initialQuery: string;
  onClose: () => void;
  onOpenItem: (id: string) => void;
  onSelectCategory: (slug: string) => void;
  onSubmitQuery: (q: string) => void;
}

const QUICK_CATEGORIES = ["websites", "agency", "ai", "portfolio", "ecommerce", "development-tools"];

export function SearchModal({ open, items, counts, initialQuery, onClose, onOpenItem, onSelectCategory, onSubmitQuery }: SearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  const [remoteSites, setRemoteSites] = useState<Inspiration[] | null>(null);
  const [remoteCats, setRemoteCats] = useState<CategoryDTO[] | null>(null);
  const [remoteTotal, setRemoteTotal] = useState<number>(0);
  const [searching, setSearching] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optId = (i: number) => `${listId}-opt-${i}`;

  // Debounced server-side full-text & fuzzy search
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setRemoteSites(null);
      setRemoteCats(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = window.setTimeout(() => {
      api
        .search(q, 7)
        .then((res) => {
          if (cancelled) return;
          setRemoteSites(res.sites);
          setRemoteCats(res.categories);
          setRemoteTotal(res.totalMatches);
        })
        .catch(() => {
          if (cancelled) return;
          // Graceful fallback to local search if API unreachable
          const fallback = searchItems(items, q);
          setRemoteSites(fallback.slice(0, 7));
          setRemoteTotal(fallback.length);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, query, items]);

  const groups = useMemo<Group[]>(() => {
    const q = query.trim();
    const raw: { label: string; options: Option[] }[] = [];
    if (!q) {
      raw.push({ label: "Jump to", options: QUICK_CATEGORIES.map((slug) => ({ type: "category" as const, slug })) });
      raw.push({ label: "Recently added", options: [...items].sort(byRecent).slice(0, 5).map((item) => ({ type: "site" as const, item })) });
    } else {
      const sites = remoteSites ?? searchItems(items, q, 7);
      if (sites.length) raw.push({ label: "Sites", options: sites.map((item) => ({ type: "site" as const, item })) });
      const cats =
        remoteCats ??
        Object.values(CATEGORY_MAP)
          .filter((c) => c.slug !== "all" && normalize(c.label).includes(normalize(q)))
          .slice(0, 4)
          .map((c) => ({ slug: c.slug, label: c.label, count: counts[c.slug] ?? 0, icon: "", heading: "", blurb: "" }));
      if (cats.length) {
        raw.push({
          label: "Categories",
          options: cats.map((c) => ({ type: "category" as const, slug: c.slug, label: c.label, count: c.count })),
        });
      }
      raw.push({ label: "Gallery", options: [{ type: "query", q, count: remoteSites ? remoteTotal : sites.length }] });
    }
    let index = 0;
    return raw.map((g) => ({ label: g.label, options: g.options.map((option) => ({ option, index: index++ })) }));
  }, [query, items, remoteSites, remoteCats, remoteTotal, counts]);

  const flat = useMemo(() => groups.flatMap((g) => g.options.map((o) => o.option)), [groups]);
  const activeIndex = Math.min(active, Math.max(0, flat.length - 1));

  useEffect(() => {
    if (!open) return;
    document.getElementById(optId(activeIndex))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, open]);

  const select = (opt: Option | undefined) => {
    if (!opt) return;
    if (opt.type === "site") onOpenItem(opt.item.slug || opt.item.id);
    else if (opt.type === "category") onSelectCategory(opt.slug);
    else onSubmitQuery(opt.q);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((activeIndex + 1) % Math.max(1, flat.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((activeIndex - 1 + flat.length) % Math.max(1, flat.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      select(flat[activeIndex]);
    }
  };

  const siteCount = query.trim() ? flat.filter((o) => o.type === "site").length : 0;

  return (
    <Overlay
      open={open}
      onClose={onClose}
      label="Search inspiration"
      initialFocus={inputRef}
      containerClassName="flex items-start justify-center px-3 pt-[10vh] sm:px-4 sm:pt-[12vh]"
      className="flex max-h-[76vh] w-full max-w-xl animate-modal-in flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-2xl shadow-black/50"
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        {searching ? (
          <Loader2 className="size-[18px] shrink-0 animate-spin text-subtle" aria-hidden="true" />
        ) : (
          <Search className="size-[18px] shrink-0 text-subtle" strokeWidth={1.75} aria-hidden="true" />
        )}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={flat.length ? optId(activeIndex) : undefined}
          aria-autocomplete="list"
          aria-label="Search sites and categories"
          placeholder={`Search ${counts.all ?? items.length} sites, categories…`}
          autoComplete="off"
          spellCheck={false}
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-fg placeholder:text-subtle focus-visible:outline-none"
        />
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-line px-1.5 py-0.5 text-[11px] font-medium text-subtle transition-colors hover:text-fg"
        >
          Esc
        </button>
      </div>

      <div id={listId} role="listbox" aria-label="Search results" className="min-h-0 flex-1 overflow-y-auto p-2">
        {query.trim() && !searching && siteCount === 0 && (
          <p className="px-3 pb-1 pt-3 text-sm text-muted">No sites match “{query.trim()}”.</p>
        )}
        {groups.map((g) => (
          <div key={g.label} role="group" aria-label={g.label} className="pb-1">
            <div className="px-2.5 pb-1.5 pt-2.5 text-[11px] font-medium uppercase tracking-wider text-subtle">{g.label}</div>
            {g.options.map(({ option, index }) => {
              const isActive = index === activeIndex;
              return (
                <div
                  key={index}
                  id={optId(index)}
                  role="option"
                  aria-selected={isActive}
                  onMouseMove={() => active !== index && setActive(index)}
                  onClick={() => select(option)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 transition-colors",
                    isActive ? "bg-surface-3" : "hover:bg-surface-2",
                  )}
                >
                  <OptionContent option={option} query={query} counts={counts} />
                  <CornerDownLeft
                    className={cn("ml-auto size-3.5 shrink-0 text-subtle", isActive ? "opacity-100" : "opacity-0")}
                    aria-hidden="true"
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-4 border-t border-line px-4 py-2.5 text-[11px] text-subtle">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navigate
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> select
        </span>
        <span className="hidden items-center gap-1 sm:flex">
          <Kbd>esc</Kbd> close
        </span>
        <span className="ml-auto tabular-nums">Server full-text search · {counts.all ?? items.length} sites</span>
      </div>
    </Overlay>
  );
}

function OptionContent({ option, query, counts }: { option: Option; query: string; counts: Record<string, number> }) {
  if (option.type === "site") {
    const { item } = option;
    return (
      <>
        <div className="w-16 shrink-0 overflow-hidden rounded-md border border-line">
          <Thumbnail src={item.imageUrl} title={item.title} fallback={() => getFallbackImage(item)} className="aspect-[16/10]" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-fg">
            <Highlight text={item.title} query={query} />
          </div>
          <div className="truncate text-xs text-subtle">
            {getDomain(item.liveUrl)} · {primaryCategory(item)}
          </div>
        </div>
      </>
    );
  }
  if (option.type === "category") {
    const cat = CATEGORY_MAP[option.slug];
    const Icon = cat?.icon;
    const label = option.label || cat?.label || option.slug;
    const count = option.count ?? counts[option.slug] ?? 0;
    return (
      <>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-muted">
          {Icon && <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />}
        </span>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-fg">
            <Highlight text={label} query={query} />
          </div>
          <div className="text-xs text-subtle">Category · {count} sites</div>
        </div>
      </>
    );
  }
  return (
    <>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas text-muted">
        <Search className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <div className="truncate text-sm font-medium text-fg">Show all results for “{option.q}”</div>
        <div className="text-xs text-subtle">
          Filter the gallery · {option.count} {option.count === 1 ? "match" : "matches"}
        </div>
      </div>
    </>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-surface-3 px-0.5 text-fg">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded border border-line px-1 font-sans text-[10px] leading-4 text-muted">
      {children}
    </kbd>
  );
}
