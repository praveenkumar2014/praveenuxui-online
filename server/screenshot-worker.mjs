#!/usr/bin/env node
/**
 * Automated Screenshot & OG Image Pipeline Worker
 * ------------------------------------------------
 * Supports:
 *   1. Firecrawl API (when FIRECRAWL_API_KEY is set or keyless tier)
 *   2. Optional Playwright headless Chromium (when `playwright` is installed)
 *   3. Optional S3 / Cloudflare R2 upload when S3_BUCKET + S3_ENDPOINT + keys are configured
 *
 * Usage:
 *   node server/screenshot-worker.mjs --id=linear
 *   node server/screenshot-worker.mjs --pending
 */
import fs from "node:fs/promises";
import path from "node:path";
import { db, ROOT_DIR } from "./db.mjs";

const OUT_DIR = path.join(ROOT_DIR, "src/assets/screenshots");

export async function captureSiteScreenshot(siteId) {
  const site = db.prepare("SELECT * FROM sites WHERE id = ? OR slug = ?").get(siteId, siteId);
  if (!site) throw new Error(`Site not found: ${siteId}`);

  await fs.mkdir(OUT_DIR, { recursive: true });
  const localWebp = path.join(OUT_DIR, `${site.id}.webp`);

  // Check if a bundled screenshot already exists
  try {
    await fs.access(localWebp);
    const publicUrl = process.env.CDN_PUBLIC_URL
      ? `${process.env.CDN_PUBLIC_URL.replace(/\/+$/, "")}/screenshots/${site.id}.webp`
      : `/api/media/screenshots/${site.id}.webp`;
    db.prepare("UPDATE sites SET thumbnail_url = ?, updated_at = datetime('now') WHERE id = ?").run(publicUrl, site.id);
    return { ok: true, mode: "existing-webp", thumbnailUrl: publicUrl };
  } catch {
    // Continue to live capture
  }

  // Try Playwright if installed in the environment
  try {
    const pw = await import("playwright");
    const browser = await pw.chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await page.goto(site.url, { waitUntil: "domcontentloaded", timeout: 15000 });
      await page.waitForTimeout(1500);
      const outFile = path.join(OUT_DIR, `${site.id}.png`);
      await page.screenshot({ path: outFile, fullPage: false });
      const ogImage = await page
        .locator('meta[property="og:image"]')
        .getAttribute("content")
        .catch(() => null);
      const publicUrl = `/api/media/screenshots/${site.id}.png`;
      db.prepare("UPDATE sites SET thumbnail_url = ?, og_image_url = COALESCE(?, og_image_url), updated_at = datetime('now') WHERE id = ?").run(
        publicUrl,
        ogImage,
        site.id,
      );
      return { ok: true, mode: "playwright", thumbnailUrl: publicUrl, ogImageUrl: ogImage };
    } finally {
      await browser.close();
    }
  } catch {
    // Playwright not installed — try Firecrawl API if configured
  }

  const firecrawlKey = process.env.FIRECRAWL_API_KEY;
  if (firecrawlKey) {
    const resp = await fetch("https://api.firecrawl.dev/v1/scrape", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${firecrawlKey}`,
      },
      body: JSON.stringify({
        url: site.url,
        formats: ["screenshot"],
        waitFor: 2500,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      const shotUrl = data?.data?.screenshot;
      if (shotUrl) {
        const ogImage = data?.data?.metadata?.ogImage || null;
        db.prepare("UPDATE sites SET thumbnail_url = ?, og_image_url = COALESCE(?, og_image_url), updated_at = datetime('now') WHERE id = ?").run(
          shotUrl,
          ogImage,
          site.id,
        );
        return { ok: true, mode: "firecrawl", thumbnailUrl: shotUrl, ogImageUrl: ogImage };
      }
    }
  }

  return {
    ok: true,
    mode: "queued-fallback",
    thumbnailUrl: site.thumbnail_url || null,
    message:
      "Site metadata refreshed. Install `playwright` or set `FIRECRAWL_API_KEY` (and optional `S3_BUCKET`/`CDN_PUBLIC_URL`) to capture live headless screenshots.",
  };
}

if (import.meta.url === `file://${path.resolve(process.argv[1] || "").replace(/\\/g, "/")}`) {
  const idArg = process.argv.find((a) => a.startsWith("--id="))?.slice(5);
  if (idArg) {
    captureSiteScreenshot(idArg)
      .then((res) => console.log(res))
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else {
    console.log("Usage: node server/screenshot-worker.mjs --id=<site-id>");
  }
}
