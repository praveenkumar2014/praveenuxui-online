export type Route =
  | { name: "home" }
  | { name: "site"; slug: string }
  | { name: "pricing" }
  | { name: "submit" }
  | { name: "admin" }
  | { name: "collections" }
  | { name: "checkout"; sessionId: string }
  | { name: "assets" }
  | { name: "templates" }
  | { name: "sessions" }
  | { name: "sponsor" };

export function parseRoute(pathname = typeof window !== "undefined" ? window.location.pathname : "/"): Route {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/") return { name: "home" };
  if (clean === "/pricing") return { name: "pricing" };
  if (clean === "/submit") return { name: "submit" };
  if (clean === "/admin") return { name: "admin" };
  if (clean === "/collections") return { name: "collections" };
  if (clean === "/assets") return { name: "assets" };
  if (clean === "/templates") return { name: "templates" };
  if (clean === "/sessions") return { name: "sessions" };
  if (clean === "/sponsor") return { name: "sponsor" };
  if (clean === "/billing/checkout") {
    const params = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
    return { name: "checkout", sessionId: params.get("session") || "" };
  }
  const siteMatch = clean.match(/^\/sites\/([^/]+)$/);
  if (siteMatch) return { name: "site", slug: decodeURIComponent(siteMatch[1]) };
  return { name: "home" };
}

export function pushPath(path: string, replace = false) {
  if (typeof window === "undefined") return;
  try {
    if (replace) window.history.replaceState(null, "", path);
    else window.history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  } catch {
    /* ignore */
  }
}
