#!/usr/bin/env node
/**
 * capture-screenshots.mjs — replace generated previews with real screenshots using Firecrawl.
 *
 * Usage
 *   node scripts/capture-screenshots.mjs                       # entries that don't have a screenshot yet
 *   node scripts/capture-screenshots.mjs --only=linear,vercel --force
 *   node scripts/capture-screenshots.mjs --from-cache          # re-encode cached captures (no network)
 *   node scripts/capture-screenshots.mjs --dry-run
 *
 * Options
 *   --only=a,b         Only these entry ids              --force          Re-capture existing screenshots
 *   --concurrency=2    Parallel Firecrawl requests       --format=webp    webp | avif | jpeg
 *   --width=960        Output width (height = 16:10)     --quality=62     Encoder quality
 *   --wait=2500        Extra ms before capture (loaders) --from-cache     Use raw captures in .cache/
 *   --dry-run          List what would be captured
 *
 * Auth     Works on Firecrawl's keyless free tier (daily limits). Set FIRECRAWL_API_KEY for your plan's limits.
 * Output   src/assets/screenshots/<id>.<format> — picked up automatically by src/data/inspirations.ts.
 *          Entries in the "og-images" category use the page's real og:image instead of a screenshot.
 * Requires sharp for resizing + compression (one-time):  npm i -D sharp
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const m = arg.match(/^--([^=]+)(?:=(.*))?$/);
    return m ? [m[1], m[2] ?? true] : [arg, true];
  }),
);
const num = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : fallback);

const DATA_FILE = path.resolve(ROOT, typeof args.data === "string" ? args.data : "src/data/inspirations.json");
const OUT_DIR = path.resolve(ROOT, typeof args.out === "string" ? args.out : "src/assets/screenshots");
const CACHE_DIR = path.resolve(ROOT, typeof args.cache === "string" ? args.cache : ".cache/screenshots");
const API = (process.env.FIRECRAWL_API_URL ?? "https://api.firecrawl.dev").replace(/\/+$/, "");
const API_KEY = process.env.FIRECRAWL_API_KEY ?? "";
const FORMAT = ["webp", "avif", "jpeg"].includes(args.format) ? args.format : "webp";
const WIDTH = num(args.width, 960);
const HEIGHT = Math.round(WIDTH * 0.625); // 16:10
const QUALITY = num(args.quality, FORMAT === "avif" ? 50 : 62);
const CONCURRENCY = num(args.concurrency, 2); // the keyless tier allows only a few concurrent browsers
const WAIT_MS = Math.min(num(args.wait, 2500), 30000); // raise for sites with intro loaders, e.g. --wait=8000
const VIEWPORT = { width: 1440, height: 900 };
const IMAGE_EXT = /\.(avif|webp|jpe?g|png)$/i;
const BLOCKED_TITLE = /just a moment|attention required|access denied|verify you are human|captcha|are you a robot/i;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

async function main() {
  const entries = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
  const only = typeof args.only === "string" ? new Set(args.only.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  if (only) for (const id of only) if (!entries.some((e) => e.id === id)) console.warn(`! Unknown id: ${id}`);

  await fs.mkdir(OUT_DIR, { recursive: true });
  const existing = new Set(
    (await fs.readdir(OUT_DIR)).filter((f) => IMAGE_EXT.test(f)).map((f) => f.replace(IMAGE_EXT, "")),
  );
  const queue = entries.filter((e) => (!only || only.has(e.id)) && (args.force || !existing.has(e.id)));

  console.log(
    `${queue.length} of ${entries.length} entries → ${path.relative(ROOT, OUT_DIR)} (${FORMAT} ${WIDTH}×${HEIGHT}, q${QUALITY})`,
  );
  if (!args["from-cache"]) {
    console.log(API_KEY ? "Auth: FIRECRAWL_API_KEY" : "Auth: Firecrawl keyless free tier (set FIRECRAWL_API_KEY for higher limits)");
  }
  if (args["dry-run"]) {
    for (const e of queue) console.log(`  - ${e.id.padEnd(24)} ${e.liveUrl}`);
    return;
  }
  if (!queue.length) return;

  const sharp = await import("sharp").then((m) => m.default).catch(() => null);
  if (!sharp) {
    console.error("✗ sharp is required to resize and compress screenshots. Install it once with:  npm i -D sharp");
    process.exit(1);
  }
  await fs.mkdir(CACHE_DIR, { recursive: true });

  const results = [];
  let cursor = 0;
  let halted = "";
  const worker = async () => {
    while (!halted && cursor < queue.length) {
      const entry = queue[cursor++];
      const started = Date.now();
      try {
        const { buffer, source } = await getRaw(entry);
        const output = await encode(sharp, buffer, source === "og-image");
        await writeOutput(entry.id, output);
        results.push({ id: entry.id, ok: true, bytes: output.length });
        console.log(`✓ ${entry.id.padEnd(24)} ${kb(output.length).padStart(9)}  ${source.padEnd(10)} ${((Date.now() - started) / 1000).toFixed(1)}s`);
      } catch (err) {
        if (err instanceof HardStop) {
          halted = err.message;
          break;
        }
        results.push({ id: entry.id, ok: false });
        console.log(`✗ ${entry.id.padEnd(24)} ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));

  const ok = results.filter((r) => r.ok);
  const total = ok.reduce((sum, r) => sum + r.bytes, 0);
  console.log(`\nSaved ${ok.length}/${results.length} · total ${kb(total)} · avg ${kb(ok.length ? total / ok.length : 0)}`);
  const failed = results.filter((r) => !r.ok).map((r) => r.id);
  if (failed.length) console.log(`Kept generated previews for: ${failed.join(", ")}`);
  if (halted) {
    console.log(`\n■ Stopped early: ${halted}`);
    console.log("  Re-run later (finished entries are skipped) or set FIRECRAWL_API_KEY for higher limits.");
    process.exitCode = 2;
  } else if (!ok.length && failed.length) process.exitCode = 1;
}

/** A non-retryable condition (e.g. daily credits exhausted) that should end the whole run. */
class HardStop extends Error {}

/** Fetch (or read from cache) the raw capture for one entry. */
async function getRaw(entry) {
  if (args["from-cache"]) {
    const hit = (await fs.readdir(CACHE_DIR)).find((f) => f.startsWith(`${entry.id}.`));
    if (!hit) throw new Error("not in cache");
    return { buffer: await fs.readFile(path.join(CACHE_DIR, hit)), source: hit.includes(".og.") ? "og-image" : "screenshot" };
  }
  const data = await scrape(entry.liveUrl);
  const meta = data.metadata ?? {};
  const status = Number(meta.statusCode ?? 200);
  if (status >= 400) throw new Error(`page returned HTTP ${status}`);
  if (BLOCKED_TITLE.test(String(meta.title ?? ""))) throw new Error(`blocked by bot protection ("${meta.title}")`);

  const og = Array.isArray(meta.ogImage) ? meta.ogImage[0] : (meta.ogImage ?? meta["og:image"]);
  const useOg = Array.isArray(entry.categories) && entry.categories.includes("og-images") && typeof og === "string" && /^https?:\/\//.test(og);
  const url = useOg ? og : data.screenshot;
  if (!url) throw new Error("Firecrawl returned no screenshot");

  const buffer = await download(url);
  await fs.writeFile(path.join(CACHE_DIR, `${entry.id}.${useOg ? "og." : ""}raw`), buffer);
  return { buffer, source: useOg ? "og-image" : "screenshot" };
}

/** POST /v2/scrape with a viewport screenshot; retries on network errors, 429 and 5xx. */
async function scrape(url) {
  const body = {
    url,
    formats: [{ type: "screenshot", fullPage: false, quality: 85, viewport: VIEWPORT }],
    onlyMainContent: false,
    waitFor: WAIT_MS,
    timeout: 60000 + WAIT_MS,
  };
  const attempts = 4;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let res;
    try {
      res = await fetch(`${API}/v2/scrape`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(API_KEY ? { authorization: `Bearer ${API_KEY}` } : {}) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(100_000),
      });
    } catch (err) {
      if (attempt === attempts) throw new Error(`network error: ${err instanceof Error ? err.message : err}`);
      await sleep(attempt * 3000);
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      const retryAfter = Number(res.headers.get("retry-after"));
      if (res.status === 429) {
        const info = await res.json().catch(() => null);
        // Daily/credit limits come back as 429 with a long Retry-After — stop the whole run instead of sleeping for hours.
        if (info?.reason === "credits" || retryAfter > 120) {
          const wait = Number.isFinite(retryAfter) ? ` (resets in ~${Math.ceil(retryAfter / 60)} min)` : "";
          throw new HardStop(`${info?.error ?? "Firecrawl rate limit reached"}${wait}`);
        }
      }
      if (attempt === attempts) {
        throw new Error(res.status === 429 ? "rate limited — retry later or set FIRECRAWL_API_KEY" : `Firecrawl HTTP ${res.status}`);
      }
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : attempt * 8000);
      continue;
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) throw new Error(json?.error ?? `Firecrawl HTTP ${res.status}`);
    return json.data ?? {};
  }
  throw new Error("unreachable");
}

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`image download HTTP ${res.status}`);
  const type = res.headers.get("content-type") ?? "";
  if (type && !type.startsWith("image/") && !type.startsWith("application/octet-stream")) {
    throw new Error(`unexpected content-type ${type}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** Resize to a 16:10 frame and compress. Screenshots are cropped from the top; OG images are letterboxed. */
async function encode(sharp, input, isOgImage) {
  const stats = await sharp(input, { failOn: "none" }).stats();
  const spread = stats.channels.slice(0, 3).reduce((sum, c) => sum + c.stdev, 0) / 3;
  if (spread < 3) throw new Error("capture looks blank (page may still have been loading)");

  const pipeline = sharp(input, { failOn: "none" }).resize(
    WIDTH,
    HEIGHT,
    isOgImage
      ? { fit: "contain", background: { ...stats.dominant, alpha: 1 } }
      : { fit: "cover", position: "top" },
  );
  if (FORMAT === "avif") pipeline.avif({ quality: QUALITY, effort: 5 });
  else if (FORMAT === "jpeg") pipeline.jpeg({ quality: QUALITY, mozjpeg: true });
  else pipeline.webp({ quality: QUALITY, effort: 6 });
  return pipeline.toBuffer();
}

async function writeOutput(id, buffer) {
  for (const file of await fs.readdir(OUT_DIR)) {
    if (IMAGE_EXT.test(file) && file.replace(IMAGE_EXT, "") === id) await fs.rm(path.join(OUT_DIR, file));
  }
  await fs.writeFile(path.join(OUT_DIR, `${id}.${FORMAT === "jpeg" ? "jpg" : FORMAT}`), buffer);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
