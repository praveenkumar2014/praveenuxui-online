import { CATEGORY_MAP } from "@/data/categories";
import { getDomain } from "@/lib/format";
import type { Inspiration, SortKey } from "@/types";

export const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();

/** Relevance score for a query (0 = no match). */
export function matchScore(item: Inspiration, query: string): number {
  const q = normalize(query);
  if (!q) return 1;
  const title = normalize(item.title);
  const domain = normalize(getDomain(item.liveUrl));
  const cats = item.categories.map((c) => normalize(CATEGORY_MAP[c]?.label ?? c));
  const desc = normalize(item.description ?? "");

  if (title === q) return 120;
  if (title.startsWith(q)) return 100;
  if (title.split(/\s+/).some((w) => w.startsWith(q))) return 80;
  if (title.includes(q)) return 60;
  if (domain.includes(q)) return 50;
  if (cats.some((c) => c.startsWith(q) || c.includes(q))) return 30;
  if (desc.includes(q)) return 15;

  // Multi-word: every term must appear somewhere.
  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.length > 1) {
    const hay = `${title} ${domain} ${cats.join(" ")} ${desc}`;
    if (terms.every((t) => hay.includes(t))) return 10;
  }
  return 0;
}

export function searchItems(items: Inspiration[], query: string, limit = Infinity): Inspiration[] {
  return items
    .map((item) => [item, matchScore(item, query)] as const)
    .filter(([, score]) => score > 0)
    .sort((a, b) => b[1] - a[1] || b[0].popularity - a[0].popularity)
    .slice(0, limit)
    .map(([item]) => item);
}

export function byRecent(a: Inspiration, b: Inspiration) {
  return b.addedAt.localeCompare(a.addedAt) || b.popularity - a.popularity;
}

export function byPopular(a: Inspiration, b: Inspiration) {
  return b.popularity - a.popularity || b.addedAt.localeCompare(a.addedAt);
}

/** Apply category, query and sort/saved rules. Saved view preserves most-recently-saved order. */
export function filterInspirations(
  items: Inspiration[],
  opts: { category: string; sort: SortKey; q: string; savedIds: string[] },
): Inspiration[] {
  let list = items;
  if (opts.category !== "all") list = list.filter((i) => i.categories.includes(opts.category));
  if (opts.q) list = list.filter((i) => matchScore(i, opts.q) > 0);
  if (opts.sort === "saved") {
    const order = new Map(opts.savedIds.map((id, idx) => [id, idx]));
    return list.filter((i) => order.has(i.id)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }
  return [...list].sort(opts.sort === "popular" ? byPopular : byRecent);
}
