import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, RefreshCw, X } from "lucide-react";
import { AuthDialog } from "@/components/AuthDialog";
import { BRAND_NAME } from "@/components/BrandMark";
import { CategoryBar } from "@/components/CategoryBar";
import { ConnectAgentDialog } from "@/components/ConnectAgentDialog";
import { EmptyState } from "@/components/EmptyState";
import { InspirationGrid } from "@/components/InspirationGrid";
import { MobileMenu } from "@/components/MobileMenu";
import { Pagination } from "@/components/Pagination";
import { PromoBanner } from "@/components/PromoBanner";
import { SearchModal } from "@/components/SearchModal";
import { SidebarRail } from "@/components/SidebarRail";
import { SiteFooter } from "@/components/SiteFooter";
import { SortControl } from "@/components/SortControl";
import { Toaster } from "@/components/Toaster";
import { TopBar } from "@/components/TopBar";
import { getCategory, isValidCategory } from "@/data/categories";
import { inspirations as localSeeds } from "@/data/inspirations";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import { useToasts } from "@/hooks/useToasts";
import { api } from "@/lib/api";
import { parseRoute, pushPath, type Route } from "@/lib/router";
import { filterInspirations } from "@/lib/search";
import { isBoolean, isStringArray, readStorage, writeStorage } from "@/lib/storage";
import { buildSearch, isSortKey, readUrl, writeUrl } from "@/lib/url";
import { AdminPage } from "@/pages/AdminPage";
import { CollectionsPage } from "@/pages/CollectionsPage";
import { CheckoutPage, GatedResourcePage, PricingPage } from "@/pages/PricingPage";
import { SessionsPage, SponsorPage } from "@/pages/SessionsPage";
import { SiteDetailPage } from "@/pages/SiteDetailPage";
import { SubmitPage } from "@/pages/SubmitPage";
import type { AdBanner, Collection, Inspiration, SortKey, User, ViewState } from "@/types";
import { cn } from "@/utils/cn";

type Theme = "dark" | "light";
const PAGE_SIZES = [12, 24] as const;
const isTheme = (v: unknown): v is Theme => v === "dark" || v === "light";
const isPageSize = (v: unknown) => v === 12 || v === 24;

interface StoredView {
  category: string;
  sort: SortKey;
}
const isStoredView = (v: unknown): v is StoredView =>
  !!v && typeof v === "object" && typeof (v as StoredView).category === "string" && isSortKey((v as StoredView).sort);

function initialView(): ViewState {
  const url = readUrl();
  const stored = readStorage<StoredView | null>("view", null, isStoredView);
  return {
    category: url.category ?? (stored && isValidCategory(stored.category) ? stored.category : "all"),
    sort: url.sort ?? stored?.sort ?? "recent",
    page: url.page ?? 1,
    q: url.q ?? "",
  };
}

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function App() {
  const [theme, setTheme] = useLocalStorage<Theme>("theme", "dark", isTheme);
  const [guestSavedIds, setGuestSavedIds] = useLocalStorage<string[]>("saved", [], isStringArray);
  const [railExpanded, setRailExpanded] = useLocalStorage<boolean>("rail-expanded", false, isBoolean);
  const [promoDismissed, setPromoDismissed] = useLocalStorage<boolean>("promo-dismissed", false, isBoolean);
  const [perPage, setPerPage] = useLocalStorage<number>("per-page", 12, isPageSize);

  const [route, setRoute] = useState<Route>(() => parseRoute());
  const [view, setView] = useState<ViewState>(initialView);
  const [user, setUser] = useState<User | null>(null);
  const [cloudSavedIds, setCloudSavedIds] = useState<string[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);

  const [pageItems, setPageItems] = useState<Inspiration[]>([]);
  const [allSites, setAllSites] = useState<Inspiration[]>(localSeeds);
  const [totalFiltered, setTotalFiltered] = useState<number>(localSeeds.length);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const c: Record<string, number> = { all: localSeeds.length };
    for (const item of localSeeds) for (const slug of item.categories) c[slug] = (c[slug] ?? 0) + 1;
    return c;
  });

  const [activeAd, setActiveAd] = useState<AdBanner | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchKey, setSearchKey] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const { toasts, notify, dismiss } = useToasts();

  const savedIds = user ? cloudSavedIds : guestSavedIds;
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const viewRef = useRef(view);
  const routeRef = useRef(route);
  const searchOpenRef = useRef(searchOpen);
  useEffect(() => {
    viewRef.current = view;
    routeRef.current = route;
    searchOpenRef.current = searchOpen;
  });

  /* ---------------------------------------------------------------- theme */
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0A0A0A" : "#FAFAFA");
  }, [theme]);

  /* ------------------------------------------------------ auth bootstrap */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkout = params.get("checkout");
    if (checkout === "success") {
      notify("Payment received! Pro access is being activated.");
      params.delete("checkout");
      const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState(null, "", next);
    } else if (checkout === "canceled") {
      notify("Checkout canceled — no charge was made.");
      params.delete("checkout");
      const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState(null, "", next);
    }
    api
      .me()
      .then((res) => {
        if (res.user) {
          setUser(res.user);
          setCloudSavedIds(res.savedIds);
          setCollections(res.collections);
        }
      })
      .catch(() => {
        /* guest mode */
      });
  }, [notify]);

  /* -------------------------------------------------------- active banner */
  useEffect(() => {
    api
      .getActiveAd()
      .then((res) => setActiveAd(res.ad))
      .catch(() => setActiveAd(null));
  }, []);

  /* ------------------------------------------------ full site cache for modal/collections */
  useEffect(() => {
    api
      .getSites({ status: "published", limit: 200, sort: "recent" })
      .then((res) => {
        if (res.items.length) {
          setAllSites(res.items);
          setCounts(res.counts);
        }
      })
      .catch(() => {
        /* keep localSeeds */
      });
  }, [refreshTick]);

  /* ------------------------------------------------ URL + SPA popstate */
  useEffect(() => {
    writeStorage<StoredView>("view", { category: view.category, sort: view.sort });
  }, [view.category, view.sort]);

  useEffect(() => {
    const cat = getCategory(view.category);
    const title =
      route.name === "site"
        ? `${route.slug} — ${BRAND_NAME}`
        : route.name === "pricing"
          ? `Pricing & Sponsors — ${BRAND_NAME}`
          : route.name === "submit"
            ? `Submit a website — ${BRAND_NAME}`
            : route.name === "admin"
              ? `Admin CMS — ${BRAND_NAME}`
              : route.name === "collections"
                ? `Saved & Moodboards — ${BRAND_NAME}`
                : `${view.sort === "saved" ? `Saved · ${cat.label}` : view.q ? `“${view.q}” · ${cat.label}` : cat.heading} — ${BRAND_NAME}`;
    document.title = title;
  }, [route, view.category, view.sort, view.q]);

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute());
      const u = readUrl();
      if (parseRoute().name === "home") {
        setView({
          category: u.category ?? "all",
          sort: u.sort ?? "recent",
          page: u.page ?? 1,
          q: u.q ?? "",
        });
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
  }, []);

  const navigatePath = useCallback(
    (path: string) => {
      setMobileOpen(false);
      pushPath(path);
      scrollToTop();
    },
    [scrollToTop],
  );

  const navigate = useCallback(
    (patch: Partial<ViewState>, opts: { replace?: boolean; scroll?: boolean } = {}) => {
      const prev = viewRef.current;
      const next: ViewState = { ...prev, ...patch };
      if (patch.page === undefined && (patch.category !== undefined || patch.sort !== undefined || patch.q !== undefined)) next.page = 1;
      viewRef.current = next;
      setView(next);
      if (routeRef.current.name !== "home") {
        pushPath(`/${buildSearch(next, null)}`, opts.replace);
      } else {
        writeUrl(next, null, opts.replace ? "replace" : "push");
      }
      if (opts.scroll || (window.scrollY > 280 && patch.page === undefined)) scrollToTop();
    },
    [scrollToTop],
  );

  /* ------------------------------------------- server-side gallery fetch */
  useEffect(() => {
    if (route.name !== "home") return;
    let cancelled = false;
    setLoading(true);
    setApiError(null);

    api
      .getSites({
        category: view.category,
        sort: view.sort,
        q: view.q || undefined,
        page: view.page,
        limit: perPage,
      })
      .then((res) => {
        if (cancelled) return;
        setPageItems(res.items);
        setTotalFiltered(res.total);
        setTotalPages(res.totalPages);
        setCounts(res.counts);
      })
      .catch((err) => {
        if (cancelled) return;
        setApiError(err.message || "Could not reach the backend API. Showing local seed dataset.");
        // Graceful fallback to local data so the UI never dies
        const filtered = filterInspirations(localSeeds, {
          category: view.category,
          sort: view.sort,
          q: view.q,
          savedIds: guestSavedIds,
        });
        const pages = Math.max(1, Math.ceil(filtered.length / perPage));
        const safeP = Math.min(view.page, pages);
        setPageItems(filtered.slice((safeP - 1) * perPage, safeP * perPage));
        setTotalFiltered(filtered.length);
        setTotalPages(pages);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [route.name, view.category, view.sort, view.q, view.page, perPage, refreshTick, user?.id, guestSavedIds.length]);

  /* -------------------------------------------------------------- actions */
  const selectCategory = useCallback(
    (slug: string) => {
      setMobileOpen(false);
      navigate({ category: slug });
    },
    [navigate],
  );
  const changeSort = useCallback((sort: SortKey) => navigate({ sort }), [navigate]);
  const changePage = useCallback((p: number) => navigate({ page: p }, { scroll: true }), [navigate]);
  const showSaved = useCallback(() => {
    setMobileOpen(false);
    navigate({ sort: "saved" });
  }, [navigate]);
  const clearFilters = useCallback(() => navigate({ category: "all", sort: "recent", q: "", page: 1 }), [navigate]);
  const goHome = useCallback(() => {
    navigate({ category: "all", sort: "recent", q: "", page: 1 });
    scrollToTop();
  }, [navigate, scrollToTop]);

  const openSearch = useCallback(() => {
    setSearchKey((k) => k + 1);
    setSearchOpen(true);
  }, []);

  const openSiteDetail = useCallback(
    (idOrSlug: string) => {
      navigatePath(`/sites/${encodeURIComponent(idOrSlug)}`);
    },
    [navigatePath],
  );

  const toggleSave = useCallback(
    async (id: string) => {
      const title = allSites.find((i) => i.id === id)?.title ?? "Site";
      if (!user) {
        const wasSaved = guestSavedIds.includes(id);
        const next = wasSaved ? guestSavedIds.filter((x) => x !== id) : [id, ...guestSavedIds];
        setGuestSavedIds(next);
        notify(wasSaved ? `Removed ${title} from saved` : `Saved ${title} locally (sign in to sync)`);
        return;
      }

      const wasSaved = cloudSavedIds.includes(id);
      try {
        const res = wasSaved ? await api.unsaveSite(id) : await api.saveSite(id);
        setCloudSavedIds(res.savedIds);
        setCollections(res.collections);
        notify(wasSaved ? `Removed ${title} from saved` : `Saved ${title} to your cloud account`);
        if (view.sort === "saved") setRefreshTick((t) => t + 1);
      } catch {
        notify("Could not update bookmark");
      }
    },
    [user, guestSavedIds, cloudSavedIds, allSites, setGuestSavedIds, notify, view.sort],
  );

  const handleAddToCollection = useCallback(
    async (collectionId: string, siteId: string) => {
      try {
        const res = await api.addToCollection(collectionId, siteId);
        setCloudSavedIds(res.savedIds);
        setCollections(res.collections);
        notify("Added to moodboard");
      } catch {
        notify("Could not add to moodboard");
      }
    },
    [notify],
  );

  const handleAuthSuccess = useCallback(
    (payload: { user: User; savedIds: string[]; collections: Collection[]; mergedSaved: number }) => {
      setUser(payload.user);
      setCloudSavedIds(payload.savedIds);
      setCollections(payload.collections);
      if (guestSavedIds.length > 0) setGuestSavedIds([]);
      setRefreshTick((t) => t + 1);
      notify(
        payload.mergedSaved > 0
          ? `Signed in as ${payload.user.name} · synced ${payload.mergedSaved} local bookmarks!`
          : `Signed in as ${payload.user.name}`,
      );
    },
    [guestSavedIds.length, setGuestSavedIds, notify],
  );

  const handleLogout = useCallback(async () => {
    await api.logout().catch(() => {});
    setUser(null);
    setCloudSavedIds([]);
    setCollections([]);
    setRefreshTick((t) => t + 1);
    notify("Signed out");
  }, [notify]);

  const savedItems = useMemo(
    () => savedIds.map((id) => allSites.find((i) => i.id === id)).filter((i): i is Inspiration => !!i),
    [savedIds, allSites],
  );

  /* -------------------------------------------------------------- hotkeys */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (searchOpenRef.current) setSearchOpen(false);
        else openSearch();
      } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !searchOpenRef.current) {
        e.preventDefault();
        openSearch();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [openSearch]);

  /* --------------------------------------------------------------- render */
  const category = getCategory(view.category);
  const isSavedView = view.sort === "saved";
  const hasFilters = view.category !== "all" || isSavedView || !!view.q;
  const page = Math.min(Math.max(1, view.page), totalPages);
  const rangeStart = totalFiltered ? (page - 1) * perPage + 1 : 0;
  const rangeEnd = Math.min(page * perPage, totalFiltered);
  const hrefFor = useCallback((slug: string) => `/${buildSearch({ ...view, category: slug, page: 1 }, null)}`, [view]);

  return (
    <div className="min-h-dvh bg-canvas text-fg">
      <a
        href="#main"
        className="sr-only rounded-lg bg-fg px-3 py-2 text-sm font-medium text-canvas focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70]"
      >
        Skip to content
      </a>

      <TopBar
        theme={theme}
        user={user}
        savedCount={savedIds.length}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        onOpenSearch={openSearch}
        onOpenMobileMenu={() => setMobileOpen(true)}
        onOpenConnect={() => setConnectOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onSelectCategory={selectCategory}
        onShowSaved={showSaved}
        onNavigatePath={navigatePath}
        onHome={goHome}
      />

      <SidebarRail
        expanded={railExpanded}
        user={user}
        active={view.category}
        activeRoute={route.name}
        savedActive={isSavedView}
        savedCount={savedIds.length}
        counts={counts}
        hrefFor={hrefFor}
        onToggle={() => setRailExpanded((v) => !v)}
        onSelect={selectCategory}
        onOpenSearch={openSearch}
        onShowSaved={showSaved}
        onNavigatePath={navigatePath}
      />

      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "outline-none transition-[padding] duration-300 ease-out",
          railExpanded ? "lg:pl-60" : "lg:pl-[68px]",
        )}
      >
        {route.name === "site" ? (
          <SiteDetailPage
            slug={route.slug}
            user={user}
            savedSet={savedSet}
            collections={collections}
            onBack={() => navigatePath(`/${buildSearch(view, null)}`)}
            onOpenSite={openSiteDetail}
            onSelectCategory={(slug) => selectCategory(slug)}
            onToggleSave={toggleSave}
            onAddToCollection={handleAddToCollection}
            onRequireAuth={() => setAuthOpen(true)}
            onNotify={notify}
          />
        ) : route.name === "pricing" ? (
          <PricingPage
            user={user}
            onBack={goHome}
            onRequireAuth={() => setAuthOpen(true)}
            onNavigatePath={navigatePath}
            onNotify={notify}
          />
        ) : route.name === "checkout" ? (
          <CheckoutPage
            sessionId={route.sessionId}
            onComplete={(updatedUser) => {
              setUser(updatedUser);
              notify("Subscription activated! Pro features unlocked.");
              navigatePath("/assets");
            }}
            onCancel={() => navigatePath("/pricing")}
          />
        ) : route.name === "assets" || route.name === "templates" ? (
          <GatedResourcePage
            kind={route.name}
            user={user}
            onNavigatePath={navigatePath}
            onRequireAuth={() => setAuthOpen(true)}
          />
        ) : route.name === "submit" ? (
          <SubmitPage onBack={goHome} onNotify={notify} />
        ) : route.name === "collections" ? (
          <CollectionsPage
            user={user}
            allSites={allSites}
            savedIds={savedIds}
            collections={collections}
            onBack={goHome}
            onOpenSite={openSiteDetail}
            onRequireAuth={() => setAuthOpen(true)}
            onUpdateState={(p) => {
              setCloudSavedIds(p.savedIds);
              setCollections(p.collections);
            }}
            onNotify={notify}
          />
        ) : route.name === "sessions" ? (
          <SessionsPage
            user={user}
            onBack={goHome}
            onRequireAuth={() => setAuthOpen(true)}
            onNotify={notify}
          />
        ) : route.name === "sponsor" ? (
          <SponsorPage
            user={user}
            onBack={goHome}
            onRequireAuth={() => setAuthOpen(true)}
            onNavigatePath={navigatePath}
          />
        ) : route.name === "admin" ? (
          <AdminPage
            user={user}
            onBack={goHome}
            onRequireAuth={() => setAuthOpen(true)}
            onNotify={notify}
            onDataChanged={() => setRefreshTick((t) => t + 1)}
          />
        ) : (
          <div className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-7 sm:px-6 lg:px-10 lg:pt-10">
            <header className="max-w-3xl">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-subtle">
                <span className="inline-block size-1.5 rounded-full bg-fg" aria-hidden="true" />
                {isSavedView
                  ? `${user ? "Cloud" : "Local"} saved collection · ${savedIds.length}`
                  : `${counts[category.slug] ?? 0} curated examples`}
              </p>
              <h1 className="mt-3 text-balance text-3xl font-semibold tracking-tight text-fg sm:text-4xl lg:text-[44px] lg:leading-[1.08]">
                {category.heading}
              </h1>
              <p className="mt-3 max-w-2xl text-pretty text-[15px] leading-relaxed text-muted">{category.blurb}</p>
            </header>

            <div className="-mx-4 mt-7 border-b border-line bg-canvas px-4 py-3 sm:-mx-6 sm:px-6 md:sticky md:top-14 md:z-20 lg:-mx-10 lg:px-10">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
                <CategoryBar active={view.category} hrefFor={hrefFor} onSelect={selectCategory} />
                <SortControl value={view.sort} savedCount={savedIds.length} onChange={changeSort} />
              </div>
            </div>

            {apiError && (
              <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
                <span className="flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" />
                  {apiError}
                </span>
                <button
                  type="button"
                  onClick={() => setRefreshTick((t) => t + 1)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-500/40 px-3 text-xs font-medium hover:bg-amber-500/10"
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </button>
              </div>
            )}

            {!promoDismissed && activeAd && (
              <div className="mt-6">
                <PromoBanner
                  ad={activeAd}
                  onDismiss={() => {
                    setPromoDismissed(true);
                    notify("Sponsored banner hidden — restore it from the footer");
                  }}
                  onCta={(ad) => {
                    api.trackAdClick(ad.id);
                  }}
                />
              </div>
            )}

            <div className="mb-5 mt-6 flex min-h-8 flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted" aria-live="polite" aria-atomic="true">
                {totalFiltered ? (
                  <>
                    Showing{" "}
                    <span className="tabular-nums text-fg">
                      {rangeStart}–{rangeEnd}
                    </span>{" "}
                    of <span className="tabular-nums text-fg">{totalFiltered}</span> {totalFiltered === 1 ? "site" : "sites"}
                  </>
                ) : (
                  "No sites to show"
                )}
              </p>
              {hasFilters && (
                <div className="flex flex-wrap items-center gap-2">
                  {view.q && <FilterChip label={`“${view.q}”`} removeLabel="Clear search" onRemove={() => navigate({ q: "" })} />}
                  {view.category !== "all" && (
                    <FilterChip label={category.label} removeLabel="Show all categories" onRemove={() => navigate({ category: "all" })} />
                  )}
                  {isSavedView && <FilterChip label="Saved only" removeLabel="Show all sites" onRemove={() => navigate({ sort: "recent" })} />}
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded px-1 text-sm text-muted underline-offset-4 transition-colors hover:text-fg hover:underline"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>

            <InspirationGrid
              items={pageItems}
              loading={loading}
              skeletonCount={Math.max(3, Math.min(perPage, pageItems.length || 6))}
              savedSet={savedSet}
              onToggleSave={toggleSave}
              onOpen={openSiteDetail}
              empty={
                <EmptyState
                  variant={isSavedView ? "saved" : view.q ? "search" : "filter"}
                  query={view.q}
                  categoryLabel={view.category !== "all" ? category.label : undefined}
                  onClear={clearFilters}
                />
              }
            />

            {totalFiltered > 0 && (
              <div className="mt-14 flex flex-col items-center gap-5">
                <Pagination page={page} totalPages={totalPages} onChange={changePage} />
                {totalFiltered > PAGE_SIZES[0] && (
                  <div className="flex items-center gap-2 text-xs text-subtle">
                    <span id="per-page-label">Per page</span>
                    <div role="group" aria-labelledby="per-page-label" className="inline-flex rounded-lg border border-line p-0.5">
                      {PAGE_SIZES.map((size) => (
                        <button
                          key={size}
                          type="button"
                          aria-pressed={perPage === size}
                          onClick={() => {
                            setPerPage(size);
                            navigate({ page: 1 });
                          }}
                          className={cn(
                            "h-7 rounded-md px-2.5 tabular-nums transition-colors",
                            perPage === size ? "bg-surface-3 text-fg" : "text-muted hover:text-fg",
                          )}
                        >
                          {size}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <SiteFooter
          savedCount={savedIds.length}
          promoDismissed={promoDismissed}
          onRestorePromo={() => setPromoDismissed(false)}
          onNavigatePath={navigatePath}
          onClearSaved={async () => {
            if (!user) {
              setGuestSavedIds([]);
              notify("Saved collection cleared");
            } else {
              for (const id of cloudSavedIds) {
                await api.unsaveSite(id).catch(() => {});
              }
              setCloudSavedIds([]);
              notify("Cloud saved collection cleared");
            }
          }}
        />
      </main>

      <SearchModal
        key={searchKey}
        open={searchOpen}
        items={allSites}
        counts={counts}
        initialQuery={view.q}
        onClose={() => setSearchOpen(false)}
        onOpenItem={(idOrSlug) => {
          setSearchOpen(false);
          openSiteDetail(idOrSlug);
        }}
        onSelectCategory={(slug) => {
          setSearchOpen(false);
          selectCategory(slug);
        }}
        onSubmitQuery={(q) => {
          setSearchOpen(false);
          navigate({ q: q.trim() });
          scrollToTop();
        }}
      />

      <MobileMenu
        open={mobileOpen}
        user={user}
        active={view.category}
        savedActive={isSavedView}
        savedCount={savedIds.length}
        theme={theme}
        counts={counts}
        hrefFor={hrefFor}
        onClose={() => setMobileOpen(false)}
        onSelect={selectCategory}
        onShowSaved={showSaved}
        onOpenSearch={openSearch}
        onOpenConnect={() => setConnectOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onNavigatePath={navigatePath}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />

      <ConnectAgentDialog
        open={connectOpen}
        user={user}
        saved={savedItems}
        all={allSites}
        onClose={() => setConnectOpen(false)}
        onRequireAuth={() => setAuthOpen(true)}
        onNotify={notify}
      />

      <AuthDialog
        open={authOpen}
        guestSavedIds={guestSavedIds}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleAuthSuccess}
        onNotify={notify}
      />

      <Toaster toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

function FilterChip({ label, removeLabel, onRemove }: { label: string; removeLabel: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-surface pl-3 pr-1 text-[13px] text-fg">
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel}
        className="inline-flex size-6 items-center justify-center rounded-full text-subtle transition-colors hover:bg-surface-3 hover:text-fg"
      >
        <X className="size-3.5" />
      </button>
    </span>
  );
}
