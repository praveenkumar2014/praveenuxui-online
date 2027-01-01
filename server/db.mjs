import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { getPermissionsForRole } from "./rbac.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");
const defaultDbPath = process.env.VERCEL ? "/tmp/siteseen.sqlite" : path.resolve(ROOT_DIR, "db/siteseen.sqlite");
export const DB_PATH = process.env.DB_PATH ? path.resolve(ROOT_DIR, process.env.DB_PATH) : defaultDbPath;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      password_hash TEXT,
      oauth_provider TEXT,
      oauth_provider_id TEXT,
      avatar_url TEXT,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'pro', 'sponsor', 'moderator', 'admin')),
      subscription_status TEXT NOT NULL DEFAULT 'free' CHECK (subscription_status IN ('free', 'active', 'canceled', 'past_due')),
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth
      ON users (oauth_provider, oauth_provider_id)
      WHERE oauth_provider IS NOT NULL AND oauth_provider_id IS NOT NULL;

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      slug TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      short TEXT,
      icon TEXT NOT NULL DEFAULT 'Globe',
      heading TEXT NOT NULL,
      blurb TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sites (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      thumbnail_url TEXT,
      og_image_url TEXT,
      preview_json TEXT,
      color_palette_json TEXT NOT NULL DEFAULT '[]',
      tech_stack_json TEXT NOT NULL DEFAULT '[]',
      fonts_json TEXT NOT NULL DEFAULT '[]',
      is_featured INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      saves_count INTEGER NOT NULL DEFAULT 0,
      clicks_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('draft', 'pending', 'published')),
      submitted_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      published_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (submitted_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_sites_status_pub ON sites (status, published_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sites_popular ON sites (status, views_count DESC, saves_count DESC);

    CREATE TABLE IF NOT EXISTS site_categories (
      site_id TEXT NOT NULL,
      category_slug TEXT NOT NULL,
      PRIMARY KEY (site_id, category_slug),
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
      FOREIGN KEY (category_slug) REFERENCES categories(slug) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS saved_sites (
      user_id TEXT NOT NULL,
      site_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, site_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collection_items (
      collection_id TEXT NOT NULL,
      site_id TEXT NOT NULL,
      added_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (collection_id, site_id),
      FOREIGN KEY (collection_id) REFERENCES collections(id) ON DELETE CASCADE,
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ads (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      cta_label TEXT NOT NULL DEFAULT 'Learn more',
      target_url TEXT NOT NULL,
      badge TEXT NOT NULL DEFAULT 'Ad',
      sponsor_email TEXT,
      impressions INTEGER NOT NULL DEFAULT 0,
      clicks INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      starts_at TEXT NOT NULL DEFAULT (datetime('now')),
      ends_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS agent_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      token_prefix TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      scopes_json TEXT NOT NULL DEFAULT '["sites:read"]',
      rate_limit_per_min INTEGER NOT NULL DEFAULT 60,
      requests_count INTEGER NOT NULL DEFAULT 0,
      last_used_at TEXT,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS billing_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      plan TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'usd',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'expired')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analytics_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL CHECK (event_type IN ('view', 'click', 'save', 'unsave', 'ad_impression', 'ad_click')),
      site_id TEXT,
      ad_id TEXT,
      user_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (site_id) REFERENCES sites(id) ON DELETE CASCADE,
      FOREIGN KEY (ad_id) REFERENCES ads(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_events_type_created ON analytics_events (event_type, created_at DESC);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id TEXT,
      actor_email TEXT,
      action TEXT NOT NULL,
      target_type TEXT,
      target_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at DESC);
  `);

  // Safe migration for existing SQLite DBs created before moderator/sponsor roles were added
  try {
    const tbl = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
    if (tbl?.sql && !tbl.sql.includes("'moderator'")) {
      db.exec("PRAGMA foreign_keys = OFF;");
      db.exec(`
        CREATE TABLE users_v2 (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          name TEXT NOT NULL,
          password_hash TEXT,
          oauth_provider TEXT,
          oauth_provider_id TEXT,
          avatar_url TEXT,
          role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'pro', 'sponsor', 'moderator', 'admin')),
          subscription_status TEXT NOT NULL DEFAULT 'free' CHECK (subscription_status IN ('free', 'active', 'canceled', 'past_due')),
          stripe_customer_id TEXT,
          stripe_subscription_id TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        INSERT INTO users_v2 SELECT * FROM users;
        DROP TABLE users;
        ALTER TABLE users_v2 RENAME TO users;
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth ON users (oauth_provider, oauth_provider_id) WHERE oauth_provider IS NOT NULL AND oauth_provider_id IS NOT NULL;
      `);
      db.exec("PRAGMA foreign_keys = ON;");
    }
  } catch (err) {
    console.warn("[db] Role migration skipped:", err?.message);
  }
}

export function uid(prefix = "") {
  const raw = crypto.randomBytes(9).toString("hex");
  return prefix ? `${prefix}_${raw}` : raw;
}

export function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || uid("site");
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

export function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    oauthProvider: row.oauth_provider || null,
    avatarUrl: row.avatar_url || null,
    role: row.role,
    permissions: getPermissionsForRole(row.role),
    subscriptionStatus: row.subscription_status,
    createdAt: row.created_at,
  };
}

export function logAudit({ actor, action, targetType = null, targetId = null, metadata = {}, ip = null }) {
  try {
    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_email, action, target_type, target_id, metadata_json, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      actor?.id || null,
      actor?.email || null,
      String(action),
      targetType,
      targetId ? String(targetId) : null,
      JSON.stringify(metadata || {}),
      ip ? String(ip).slice(0, 64) : null,
    );
  } catch {
    /* Never break user flow on audit write failure */
  }
}

export function formatSiteRow(row, categories = []) {
  const preview = safeJsonParse(row.preview_json, undefined);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    liveUrl: row.url,
    url: row.url,
    description: row.description || "",
    imageUrl: row.thumbnail_url || "",
    thumbnailUrl: row.thumbnail_url || null,
    ogImageUrl: row.og_image_url || null,
    categories,
    addedAt: (row.published_at || row.created_at || "").slice(0, 10),
    createdAt: row.created_at,
    publishedAt: row.published_at,
    popularity: (row.views_count || 0) + (row.saves_count || 0) * 18 + (row.clicks_count || 0) * 5,
    viewsCount: row.views_count || 0,
    savesCount: row.saves_count || 0,
    clicksCount: row.clicks_count || 0,
    featured: Boolean(row.is_featured),
    isFeatured: Boolean(row.is_featured),
    status: row.status,
    colorPalette: safeJsonParse(row.color_palette_json, []),
    techStack: safeJsonParse(row.tech_stack_json, []),
    fonts: safeJsonParse(row.fonts_json, []),
    preview,
  };
}

export function getCategoriesForSiteIds(siteIds) {
  const map = new Map();
  if (!siteIds.length) return map;
  const placeholders = siteIds.map(() => "?").join(",");
  const rows = db
    .prepare(`SELECT site_id, category_slug FROM site_categories WHERE site_id IN (${placeholders})`)
    .all(...siteIds);
  for (const r of rows) {
    if (!map.has(r.site_id)) map.set(r.site_id, []);
    map.get(r.site_id).push(r.category_slug);
  }
  return map;
}

export function getSiteByIdOrSlug(idOrSlug, includeUnpublished = false) {
  const row = includeUnpublished
    ? db.prepare(`SELECT * FROM sites WHERE id = ? OR slug = ?`).get(idOrSlug, idOrSlug)
    : db.prepare(`SELECT * FROM sites WHERE (id = ? OR slug = ?) AND status = 'published'`).get(idOrSlug, idOrSlug);
  if (!row) return null;
  const cats = getCategoriesForSiteIds([row.id]).get(row.id) || [];
  return formatSiteRow(row, cats);
}

/** Derive color palette, tech stack, and font metadata for seeded or newly submitted sites. */
export function inferSiteMetadata(url, categories = [], preview = null) {
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    } catch {
      return "";
    }
  })();

  const palette = [];
  if (preview?.bg) palette.push(preview.bg);
  if (preview?.fg) palette.push(preview.fg);
  if (preview?.accent && !palette.includes(preview.accent)) palette.push(preview.accent);
  if (!palette.length) palette.push("#0A0A0A", "#FAFAFA", "#3B82F6");

  // Deterministic secondary neutrals for richer detail swatches
  const isDarkBg = (() => {
    const hex = (palette[0] || "#0a0a0a").replace("#", "");
    if (hex.length !== 6) return true;
    const lum = parseInt(hex.slice(0, 2), 16) * 0.299 + parseInt(hex.slice(2, 4), 16) * 0.587 + parseInt(hex.slice(4, 6), 16) * 0.114;
    return lum < 128;
  })();
  if (palette.length < 4) palette.push(isDarkBg ? "#171717" : "#F3F4F6");
  if (palette.length < 5) palette.push(isDarkBg ? "#2A2A2A" : "#E5E7EB");

  const tech = new Set(["Responsive CSS"]);
  if (categories.includes("development-tools") || host.includes("vercel") || host.includes("linear") || host.includes("supabase") || host.includes("resend")) {
    tech.add("Next.js");
    tech.add("TypeScript");
    tech.add("Tailwind CSS");
  } else if (categories.includes("agency") || categories.includes("portfolio")) {
    tech.add("WebGL / GSAP");
    tech.add("Framer Motion");
  } else if (categories.includes("ecommerce") || categories.includes("catalog")) {
    tech.add("Shopify Plus");
    tech.add("CDN Edge");
  } else if (categories.includes("ai")) {
    tech.add("React");
    tech.add("Streaming API");
    tech.add("Tailwind CSS");
  } else {
    tech.add("React");
    tech.add("TypeScript");
  }
  if (host.includes("framer")) {
    tech.clear();
    tech.add("Framer");
    tech.add("Motion");
  } else if (host.includes("webflow")) {
    tech.clear();
    tech.add("Webflow");
    tech.add("Interactions");
  } else if (host.includes("cloudflare") || host.includes("neon") || host.includes("railway")) {
    tech.add("Edge Network");
  }

  const fonts = [];
  if (categories.includes("branding") || categories.includes("agency")) {
    fonts.push("Neue Montreal", "IBM Plex Mono");
  } else if (categories.includes("ecommerce") || categories.includes("editorial")) {
    fonts.push("Suisse Int'l", "Canela");
  } else if (categories.includes("development-tools")) {
    fonts.push("Inter", "Geist Mono");
  } else if (categories.includes("ai")) {
    fonts.push("Inter", "Söhne");
  } else {
    fonts.push("Inter", "JetBrains Mono");
  }

  return {
    colorPalette: palette.slice(0, 5),
    techStack: Array.from(tech).slice(0, 4),
    fonts: fonts.slice(0, 2),
  };
}

initSchema();
