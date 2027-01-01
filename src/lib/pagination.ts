export type PageToken = number | "ellipsis-start" | "ellipsis-end";

/**
 * Compact, Craftwork-style page list: [1] [2] [3] … [50].
 * Always shows the first/last page and the current page ± 1. A gap of exactly
 * one page renders the number instead of an ellipsis.
 */
export function getPageTokens(current: number, total: number): PageToken[] {
  if (total <= 1) return [1];
  const set = new Set<number>([1, total, current - 1, current, current + 1]);
  if (current <= 3) [1, 2, 3].forEach((p) => set.add(p));
  if (current >= total - 2) [total - 2, total - 1, total].forEach((p) => set.add(p));
  const pages = [...set].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);

  const out: PageToken[] = [];
  pages.forEach((p, i) => {
    if (i > 0) {
      const prev = pages[i - 1];
      if (p - prev === 2) out.push(prev + 1);
      else if (p - prev > 2) out.push(p <= current ? "ellipsis-start" : "ellipsis-end");
    }
    out.push(p);
  });
  return out;
}
