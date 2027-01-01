import { isValidCategory } from "@/data/categories";
import type { SortKey, ViewState } from "@/types";

export const SORT_KEYS: SortKey[] = ["recent", "popular", "saved"];
export const isSortKey = (v: unknown): v is SortKey => typeof v === "string" && (SORT_KEYS as string[]).includes(v);

export interface UrlState extends Partial<ViewState> {
  item?: string;
}

/** Parse ?category=&sort=&page=&q=&item= from the current location (invalid values are ignored). */
export function readUrl(): UrlState {
  if (typeof window === "undefined") return {};
  const p = new URLSearchParams(window.location.search);
  const out: UrlState = {};
  const category = p.get("category");
  if (isValidCategory(category)) out.category = category;
  const sort = p.get("sort");
  if (isSortKey(sort)) out.sort = sort;
  const page = Number(p.get("page"));
  if (Number.isInteger(page) && page >= 1) out.page = page;
  const q = p.get("q");
  if (q && q.trim()) out.q = q.trim().slice(0, 80);
  const item = p.get("item");
  if (item) out.item = item;
  return out;
}

export function buildSearch(view: ViewState, item: string | null): string {
  const p = new URLSearchParams();
  p.set("category", view.category);
  p.set("sort", view.sort);
  p.set("page", String(view.page));
  if (view.q) p.set("q", view.q);
  if (item) p.set("item", item);
  return `?${p.toString()}`;
}

/** Sync state into the address bar. Wrapped in try/catch for sandboxed iframes / file:// origins. */
export function writeUrl(view: ViewState, item: string | null, mode: "push" | "replace" = "push"): void {
  if (typeof window === "undefined") return;
  const search = buildSearch(view, item);
  if (search === window.location.search) return;
  const url = `${window.location.pathname}${search}${window.location.hash}`;
  try {
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  } catch {
    /* History API unavailable — state still works in-memory. */
  }
}

export function shareUrlFor(view: ViewState, item: string | null): string {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}${window.location.pathname}${buildSearch(view, item)}`;
}
