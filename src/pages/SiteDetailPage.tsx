import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  CalendarDays,
  Check,
  Code2,
  Copy,
  Eye,
  FolderPlus,
  Globe,
  Link as LinkIcon,
  MousePointerClick,
  Palette,
  Type,
} from "lucide-react";
import { Thumbnail } from "@/components/Thumbnail";
import { CATEGORY_MAP } from "@/data/categories";
import { getFallbackImage, getPreviewUrl, hasFullPagePreview, inspirations as localSeeds } from "@/data/inspirations";
import { api } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { formatCompact, formatDate, getDomain } from "@/lib/format";
import type { Collection, Inspiration, User } from "@/types";
import { cn } from "@/utils/cn";

interface SiteDetailPageProps {
  slug: string;
  user: User | null;
  savedSet: Set<string>;
  collections: Collection[];
  onBack: () => void;
  onOpenSite: (slug: string) => void;
  onSelectCategory: (slug: string) => void;
  onToggleSave: (id: string) => void;
  onAddToCollection: (collectionId: string, siteId: string) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
}

export function SiteDetailPage({
  slug,
  user,
  savedSet,
  collections,
  onBack,
  onOpenSite,
  onSelectCategory,
  onToggleSave,
  onAddToCollection,
  onRequireAuth,
  onNotify,
}: SiteDetailPageProps) {
  const [site, setSite] = useState<Inspiration | null>(null);
  const [related, setRelated] = useState<Inspiration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);
  const [colMenuOpen, setColMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getSite(slug)
      .then((res) => {
        if (cancelled) return;
        setSite(res.site);
        setRelated(res.related);
        api.trackView(res.site.id);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || "Could not load site details.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-10 sm:px-6 lg:px-10">
        <div className="h-6 w-32 animate-pulse rounded bg-skeleton" />
        <div className="mt-6 aspect-[16/10] w-full animate-pulse rounded-2xl bg-skeleton" />
        <div className="mt-6 h-10 w-64 animate-pulse rounded bg-skeleton" />
      </div>
    );
  }

  if (error || !site) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-20 text-center sm:px-6 lg:px-10">
        <p className="text-lg font-semibold text-fg">Site not found</p>
        <p className="mt-2 text-sm text-muted">{error || "This entry may have been removed or is still pending review."}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-canvas hover:opacity-90"
        >
          <ArrowLeft className="size-4" />
          Back to gallery
        </button>
      </div>
    );
  }

  const localFallbackMatch = localSeeds.find((i) => i.id === site.id);
  const previewSrc = site.imageUrl || (localFallbackMatch ? getPreviewUrl(localFallbackMatch) : "");
  const fallbackFn = () => (localFallbackMatch ? getFallbackImage(localFallbackMatch) : undefined);
  const isFullPage = localFallbackMatch ? hasFullPagePreview(localFallbackMatch) : false;
  const domain = getDomain(site.liveUrl || site.url || "");
  const saved = savedSet.has(site.id);
  const palette = site.colorPalette?.length ? site.colorPalette : ["#0A0A0A", "#FAFAFA", "#5E6AD2"];
  const techStack = site.techStack?.length ? site.techStack : ["React", "TypeScript", "Tailwind CSS"];
  const fonts = site.fonts?.length ? site.fonts : ["Inter", "JetBrains Mono"];

  const copyHex = async (hex: string) => {
    const ok = await copyText(hex);
    if (ok) {
      setCopiedHex(hex);
      onNotify(`Copied ${hex}`);
      window.setTimeout(() => setCopiedHex(null), 1400);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-8 sm:px-6 lg:px-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted transition-colors hover:border-line-strong hover:bg-surface-2 hover:text-fg"
        >
          <ArrowLeft className="size-4" />
          Back to gallery
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              const ok = await copyText(window.location.href);
              onNotify(ok ? "Detail page link copied" : "Couldn’t copy link");
            }}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
          >
            <LinkIcon className="size-4" />
            Share
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (!user) return onRequireAuth();
                setColMenuOpen((v) => !v);
              }}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-sm text-fg hover:border-line-strong hover:bg-surface-2"
            >
              <FolderPlus className="size-4" />
              Add to moodboard
            </button>
            {colMenuOpen && user && (
              <div className="absolute right-0 top-full z-30 mt-2 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-xl shadow-black/40">
                {collections.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted">No moodboards yet. Create one in Collections.</p>
                ) : (
                  collections.map((col) => {
                    const included = col.siteIds.includes(site.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => {
                          onAddToCollection(col.id, site.id);
                          setColMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-fg hover:bg-surface-2"
                      >
                        <span className="truncate">{col.name}</span>
                        {included && <Check className="size-3.5 text-emerald-400" />}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Header */}
      <header className="mt-7 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">{site.title}</h1>
            {site.featured && (
              <span className="rounded-md border border-line-strong bg-surface-2 px-2 py-0.5 text-xs font-medium text-fg">
                Featured
              </span>
            )}
          </div>
          <a
            href={site.liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => api.trackClick(site.id)}
            className="mt-1.5 inline-flex items-center gap-1 text-sm text-muted hover:text-fg"
          >
            <Globe className="size-3.5" />
            {domain}
            <ArrowUpRight className="size-3.5" />
          </a>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleSave(site.id)}
            aria-pressed={saved}
            className={cn(
              "inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors",
              saved ? "border-fg bg-fg text-canvas" : "border-line text-fg hover:border-line-strong hover:bg-surface-2",
            )}
          >
            <Bookmark className="size-4" fill={saved ? "currentColor" : "none"} />
            {saved ? "Saved" : "Save site"}
          </button>
          <a
            href={site.liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => api.trackClick(site.id)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-canvas transition-opacity hover:opacity-90"
          >
            Visit live site
            <ArrowUpRight className="size-4" />
          </a>
        </div>
      </header>

      {/* Browser preview frame */}
      <div className="mt-8 overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
            <span className="size-2.5 rounded-full bg-line-strong" />
          </span>
          <span className="mx-auto max-w-[60%] truncate rounded-md bg-surface-2 px-3 py-1 text-xs text-subtle">{site.liveUrl}</span>
          <span className="rounded border border-line px-1.5 text-[10px] font-medium uppercase leading-4 tracking-wider text-subtle">
            {isFullPage ? "Full page" : "Desktop 1440×900"}
          </span>
        </div>
        <div className={cn("overflow-y-auto", isFullPage && "max-h-[70vh]")}>
          <Thumbnail src={previewSrc} title={site.title} fallback={fallbackFn} fit="natural" loading="eager" />
        </div>
      </div>

      {/* Metadata + Analysis grid */}
      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-line bg-surface p-6">
            <h2 className="text-sm font-semibold text-fg">Design notes</h2>
            <p className="mt-2 text-[15px] leading-relaxed text-muted">
              {site.description || "Curated web design inspiration entry selected for layout precision, typography, and craft."}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {site.categories.map((catSlug) => (
                <button
                  key={catSlug}
                  type="button"
                  onClick={() => onSelectCategory(catSlug)}
                  className="inline-flex h-8 items-center rounded-full border border-line px-3 text-xs font-medium text-muted hover:border-line-strong hover:bg-surface-2 hover:text-fg"
                >
                  {CATEGORY_MAP[catSlug]?.label ?? catSlug}
                </button>
              ))}
            </div>
          </section>

          {/* Metrics */}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
            <div className="bg-surface p-4">
              <dt className="flex items-center gap-1.5 text-xs text-subtle">
                <Eye className="size-3.5" /> Views
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-fg">{formatCompact(site.viewsCount ?? site.popularity)}</dd>
            </div>
            <div className="bg-surface p-4">
              <dt className="flex items-center gap-1.5 text-xs text-subtle">
                <Bookmark className="size-3.5" /> Saves
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-fg">{formatCompact(site.savesCount ?? 0)}</dd>
            </div>
            <div className="bg-surface p-4">
              <dt className="flex items-center gap-1.5 text-xs text-subtle">
                <MousePointerClick className="size-3.5" /> Clicks
              </dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums text-fg">{formatCompact(site.clicksCount ?? 0)}</dd>
            </div>
            <div className="bg-surface p-4">
              <dt className="flex items-center gap-1.5 text-xs text-subtle">
                <CalendarDays className="size-3.5" /> Added
              </dt>
              <dd className="mt-1 text-sm font-medium text-fg">{formatDate(site.addedAt)}</dd>
            </div>
          </dl>
        </div>

        {/* Technical breakdown sidebar */}
        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-subtle">
              <Palette className="size-3.5" /> Color palette
            </h3>
            <div className="mt-3 grid grid-cols-5 gap-2">
              {palette.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => copyHex(hex)}
                  title={`Copy ${hex}`}
                  className="group flex flex-col items-center gap-1.5"
                >
                  <span
                    className="block aspect-square w-full rounded-lg border border-line-strong transition-transform group-hover:scale-105"
                    style={{ backgroundColor: hex }}
                  />
                  <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-subtle group-hover:text-fg">
                    {copiedHex === hex ? <Check className="size-2.5 text-emerald-400" /> : <Copy className="size-2.5 opacity-0 group-hover:opacity-100" />}
                    {hex.toUpperCase()}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-subtle">
              <Code2 className="size-3.5" /> Detected stack
            </h3>
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {techStack.map((t) => (
                <li key={t} className="rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-fg">
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-line bg-surface p-5">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-subtle">
              <Type className="size-3.5" /> Typography
            </h3>
            <ul className="mt-3 space-y-2">
              {fonts.map((font) => (
                <li key={font} className="flex items-center justify-between rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-fg">
                  <span>{font}</span>
                  <span className="text-xs text-subtle">Aa</span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>

      {/* Related sites */}
      {related.length > 0 && (
        <section className="mt-14 border-t border-line pt-10">
          <h2 className="text-lg font-semibold tracking-tight text-fg">Related inspiration</h2>
          <ul className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((r) => {
              const rFallback = localSeeds.find((i) => i.id === r.id);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onOpenSite(r.slug || r.id)}
                    className="group block w-full text-left"
                  >
                    <div className="overflow-hidden rounded-xl border border-line bg-surface transition-colors group-hover:border-line-strong">
                      <Thumbnail
                        src={r.imageUrl || rFallback?.imageUrl || ""}
                        title={r.title}
                        fallback={() => (rFallback ? getFallbackImage(rFallback) : undefined)}
                        className="aspect-[16/10] transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-fg">{r.title}</span>
                      <span className="text-xs text-subtle">{getDomain(r.liveUrl)}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
