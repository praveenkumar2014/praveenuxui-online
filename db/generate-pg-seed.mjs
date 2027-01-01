#!/usr/bin/env node
/**
 * Generate db/seed.sql from the local SQLite database for direct import into PostgreSQL / Supabase.
 * Usage: node db/generate-pg-seed.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { db, ROOT_DIR } from "../server/db.mjs";
import { seedDatabase } from "../server/seed.mjs";

seedDatabase({ reset: false });

const esc = (v) => {
  if (v === null || v === undefined) return "NULL";
  return `'${String(v).replace(/'/g, "''")}'`;
};

const lines = [
  "-- Auto-generated PostgreSQL / Supabase seed file for praveenuxui.online",
  "-- Apply db/schema.sql first, then run this file.",
  "BEGIN;",
  "",
];

// Categories
const cats = db.prepare("SELECT * FROM categories ORDER BY sort_order ASC").all();
for (const c of cats) {
  lines.push(
    `INSERT INTO categories (slug, label, short, icon, heading, blurb, sort_order) VALUES (${esc(c.slug)}, ${esc(c.label)}, ${esc(c.short)}, ${esc(c.icon)}, ${esc(c.heading)}, ${esc(c.blurb)}, ${c.sort_order}) ON CONFLICT (slug) DO NOTHING;`,
  );
}
lines.push("");

// Sites
const sites = db.prepare("SELECT * FROM sites ORDER BY created_at ASC").all();
for (const s of sites) {
  lines.push(
    `INSERT INTO sites (id, slug, title, url, description, thumbnail_url, og_image_url, preview_json, color_palette, tech_stack, fonts, is_featured, views_count, saves_count, clicks_count, status, published_at) VALUES (${esc(s.id)}, ${esc(s.slug)}, ${esc(s.title)}, ${esc(s.url)}, ${esc(s.description)}, ${esc(s.thumbnail_url)}, ${esc(s.og_image_url)}, ${s.preview_json ? `${esc(s.preview_json)}::jsonb` : "NULL"}, ${esc(s.color_palette_json || "[]")}::jsonb, ${esc(s.tech_stack_json || "[]")}::jsonb, ${esc(s.fonts_json || "[]")}::jsonb, ${s.is_featured ? "TRUE" : "FALSE"}, ${s.views_count || 0}, ${s.saves_count || 0}, ${s.clicks_count || 0}, ${esc(s.status)}, ${s.published_at ? esc(s.published_at) : "NULL"}) ON CONFLICT (id) DO NOTHING;`,
  );
}
lines.push("");

// Site Categories
const siteCats = db.prepare("SELECT * FROM site_categories").all();
for (const sc of siteCats) {
  lines.push(
    `INSERT INTO site_categories (site_id, category_slug) VALUES (${esc(sc.site_id)}, ${esc(sc.category_slug)}) ON CONFLICT DO NOTHING;`,
  );
}
lines.push("");

// Ads
const ads = db.prepare("SELECT * FROM ads").all();
for (const a of ads) {
  lines.push(
    `INSERT INTO ads (title, description, cta_label, target_url, badge, sponsor_email, impressions, clicks, is_active, starts_at, ends_at) VALUES (${esc(a.title)}, ${esc(a.description)}, ${esc(a.cta_label)}, ${esc(a.target_url)}, ${esc(a.badge)}, ${esc(a.sponsor_email)}, ${a.impressions || 0}, ${a.clicks || 0}, ${a.is_active ? "TRUE" : "FALSE"}, ${esc(a.starts_at)}, ${a.ends_at ? esc(a.ends_at) : "NULL"});`,
  );
}

lines.push("", "COMMIT;", "");

const outPath = path.join(ROOT_DIR, "db/seed.sql");
fs.writeFileSync(outPath, lines.join("\n"), "utf8");
console.log(`[pg-seed] Wrote ${outPath} (${cats.length} categories, ${sites.length} sites, ${siteCats.length} links, ${ads.length} ads)`);
