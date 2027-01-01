import rawEntries from "./inspirations.json";
import { renderSiteImage, supportsFullPage, type ThumbSpec } from "@/lib/thumbnail";
import type { Inspiration } from "@/types";

/**
 * Local JSON seed dataset (inspirations.json) → runtime `Inspiration[]`.
 *
 * Image resolution order for every entry:
 *   1. `imageUrl` set in inspirations.json (any URL — e.g. a hosted screenshot)
 *   2. a bundled screenshot at src/assets/screenshots/<id>.(webp|avif|png|jpg)
 *      captured with Firecrawl via `node scripts/capture-screenshots.mjs`
 *   3. a generated preview rendered offline from the entry's `preview` spec
 * If a real image fails to load, the UI falls back to (3) and finally to an initials tile.
 */
export interface InspirationSeed extends Omit<Inspiration, "imageUrl"> {
  imageUrl?: string;
  preview?: ThumbSpec;
}

export type ImageSource = "custom" | "screenshot" | "generated" | "none";

const screenshotModules = import.meta.glob<string>("../assets/screenshots/*.{webp,avif,png,jpg,jpeg}", {
  eager: true,
  import: "default",
});

const screenshots = new Map(
  Object.entries(screenshotModules).map(([file, url]) => [
    file.slice(file.lastIndexOf("/") + 1).replace(/\.[^.]+$/, ""),
    url,
  ]),
);

function isSeed(value: unknown): value is InspirationSeed {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    v.id.length > 0 &&
    typeof v.title === "string" &&
    typeof v.liveUrl === "string" &&
    Array.isArray(v.categories) &&
    v.categories.every((c) => typeof c === "string") &&
    typeof v.addedAt === "string" &&
    !Number.isNaN(Date.parse(v.addedAt)) &&
    typeof v.popularity === "number"
  );
}

const seeds: InspirationSeed[] = [];
const seenIds = new Set<string>();
for (const entry of rawEntries as unknown[]) {
  if (isSeed(entry) && !seenIds.has(entry.id)) {
    seenIds.add(entry.id);
    seeds.push(entry);
  } else if (import.meta.env.DEV) {
    console.warn("[inspirations] Skipping invalid or duplicate entry:", entry);
  }
}

const seedById = new Map(seeds.map((s) => [s.id, s]));
const sourceById = new Map<string, ImageSource>();
const thumbCache = new Map<string, string>();
const fullPageCache = new Map<string, string>();

/** Generated preview (lazy + memoized so startup stays fast). */
function generated(id: string, full = false): string | undefined {
  const seed = seedById.get(id);
  if (!seed?.preview) return undefined;
  const cache = full ? fullPageCache : thumbCache;
  let url = cache.get(id);
  if (!url) {
    url = renderSiteImage(seed.title, seed.preview, full);
    cache.set(id, url);
  }
  return url;
}

export const inspirations: Inspiration[] = seeds.map(({ preview, imageUrl, ...rest }) => {
  const custom = imageUrl?.trim();
  const shot = screenshots.get(rest.id);
  const source: ImageSource = custom ? "custom" : shot ? "screenshot" : preview ? "generated" : "none";
  sourceById.set(rest.id, source);

  const item = { ...rest } as Inspiration;
  const direct = custom || shot;
  if (direct) item.imageUrl = direct;
  else Object.defineProperty(item, "imageUrl", { enumerable: true, get: () => generated(rest.id) ?? "" });
  return item;
});

export function getImageSource(item: Inspiration): ImageSource {
  return sourceById.get(item.id) ?? "none";
}

/** Generated stand-in used when a real screenshot fails to load. */
export function getFallbackImage(item: Inspiration): string | undefined {
  const source = getImageSource(item);
  return source === "custom" || source === "screenshot" ? generated(item.id) : undefined;
}

export function hasFullPagePreview(item: Inspiration): boolean {
  const preview = seedById.get(item.id)?.preview;
  return getImageSource(item) === "generated" && !!preview && supportsFullPage(preview);
}

/** Drawer image: real screenshots as-is; generated previews as a full-page render. */
export function getPreviewUrl(item: Inspiration): string {
  return hasFullPagePreview(item) ? (generated(item.id, true) ?? item.imageUrl) : item.imageUrl;
}
