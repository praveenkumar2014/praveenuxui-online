import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  db,
  formatSiteRow,
  getCategoriesForSiteIds,
  getSiteByIdOrSlug,
  hashPassword,
  hashToken,
  inferSiteMetadata,
  logAudit,
  publicUser,
  ROOT_DIR,
  safeJsonParse,
  slugify,
  uid,
  verifyPassword,
} from "./db.mjs";
import { ASSIGNABLE_ROLES, getPermissionsForRole, hasPermission, isValidRole, ROLE_PERMISSIONS } from "./rbac.mjs";
import { captureSiteScreenshot } from "./screenshot-worker.mjs";
import { seedDatabase } from "./seed.mjs";

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const SESSION_COOKIE = "praveen_sid";
const SESSION_TTL_DAYS = 14;
const DIST_DIR = path.join(ROOT_DIR, "dist");
const SCREENSHOTS_DIR = path.join(ROOT_DIR, "src/assets/screenshots");

const ALLOWED_ORIGINS = new Set(
  [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
    "https://praveenuxui.online",
    "https://www.praveenuxui.online",
    process.env.APP_URL,
  ].filter(Boolean),
);

function sanitizeHttpUrl(raw, allowRelative = false) {
  const val = String(raw || "").trim();
  if (!val) return null;
  if (allowRelative && val.startsWith("/") && !val.startsWith("//")) return val;
  const candidate = /^https?:\/\//i.test(val) ? val : `https://${val}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}

function verifyStripeSignature(rawBody, sigHeader, secret) {
  if (!sigHeader || !secret) return false;
  const parts = Object.fromEntries(sigHeader.split(",").map((kv) => kv.trim().split("=")));
  if (!parts.t || !parts.v1) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${parts.t}.${rawBody}`).digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(parts.v1, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Simple in-memory rate limit buckets per agent token id (resets every 60s)
const rateBuckets = new Map();
// Simple IP-based brute-force protection for auth endpoints (20 attempts per 5 minutes)
const authRateBuckets = new Map();
const DEMO_MODE = process.env.DEMO_MODE === "true" || process.env.NODE_ENV !== "production";

function checkAuthRateLimit(req, res) {
  const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local").split(",")[0].trim();
  const now = Date.now();
  const winMs = 5 * 60_000;
  const maxAttempts = 20;
  const bucket = authRateBuckets.get(ip) || { count: 0, resetAt: now + winMs };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + winMs;
  }
  bucket.count++;
  authRateBuckets.set(ip, bucket);
  if (bucket.count > maxAttempts) {
    sendError(res, 429, "Too many authentication attempts. Please wait a few minutes and try again.");
    return false;
  }
  return true;
}

// Ensure DB is seeded on startup
seedDatabase({ reset: false });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, status, message, extra = {}) {
  sendJson(res, status, { error: message, ...extra });
}

function parseCookies(req) {
  const raw = req.headers.cookie || "";
  const out = {};
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function setSessionCookie(sid, req) {
  const maxAge = SESSION_TTL_DAYS * 86400;
  const isSecure =
    process.env.NODE_ENV === "production" || req?.headers?.["x-forwarded-proto"] === "https";
  return `${SESSION_COOKIE}=${encodeURIComponent(sid)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure ? "; Secure" : ""}`;
}

function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

async function readRawBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 2_000_000) {
      const err = new Error("Payload too large");
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readBody(req) {
  const raw = (await readRawBody(req)).trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("Invalid JSON body");
    err.status = 400;
    throw err;
  }
}

function createSession(userId) {
  const sid = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();
  db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").run(sid, userId, expiresAt);
  return sid;
}

function getAuthUser(req) {
  const cookies = parseCookies(req);
  const auth = req.headers.authorization || "";
  const sid = cookies[SESSION_COOKIE] || (auth.startsWith("Bearer ses_") ? auth.slice(7) : null);
  if (!sid) return null;
  const row = db
    .prepare(
      `SELECT u.*, s.expires_at, s.id as session_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .get(sid);
  if (!row) return null;
  if (Date.parse(row.expires_at) < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sid);
    return null;
  }
  return row;
}

function requireUser(req, res) {
  const u = getAuthUser(req);
  if (!u) {
    sendError(res, 401, "Sign in required");
    return null;
  }
  return u;
}

function getClientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "local").split(",")[0].trim();
}

function requirePermission(req, res, permission) {
  const u = requireUser(req, res);
  if (!u) return null;
  if (!hasPermission(u.role, permission)) {
    sendError(res, 403, `Missing required permission: ${permission} (current role: ${u.role})`);
    return null;
  }
  return u;
}

function requireAdmin(req, res) {
  return requirePermission(req, res, "sites:manage");
}

function syncGuestSavedSites(userId, guestIds) {
  if (!Array.isArray(guestIds) || !guestIds.length) return 0;
  let merged = 0;
  const checkSite = db.prepare("SELECT id FROM sites WHERE id = ? OR slug = ?");
  const insert = db.prepare("INSERT OR IGNORE INTO saved_sites (user_id, site_id) VALUES (?, ?)");
  const incSaves = db.prepare("UPDATE sites SET saves_count = saves_count + 1 WHERE id = ?");
  for (const rawId of guestIds.slice(0, 200)) {
    if (typeof rawId !== "string") continue;
    const site = checkSite.get(rawId, rawId);
    if (!site) continue;
    const res = insert.run(userId, site.id);
    if (res.changes > 0) {
      incSaves.run(site.id);
      merged++;
    }
  }
  return merged;
}

function normalizeText(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function fuzzySubsequence(hay, needle) {
  if (needle.length < 3) return false;
  let j = 0;
  for (let i = 0; i < hay.length && j < needle.length; i++) {
    if (hay[i] === needle[j]) j++;
  }
  return j === needle.length;
}

function scoreSiteSearch(site, query) {
  const q = normalizeText(query);
  if (!q) return 1;
  const title = normalizeText(site.title);
  const url = normalizeText(site.url);
  const desc = normalizeText(site.description);
  const cats = (site.categories || []).map(normalizeText);

  if (title === q) return 140;
  if (title.startsWith(q)) return 110;
  if (title.split(/\s+/).some((w) => w.startsWith(q))) return 90;
  if (title.includes(q)) return 70;
  if (url.includes(q)) return 55;
  if (cats.some((c) => c === q || c.includes(q))) return 40;
  if (desc.includes(q)) return 22;

  const terms = q.split(/\s+/).filter(Boolean);
  if (terms.length > 1) {
    const hay = `${title} ${url} ${cats.join(" ")} ${desc}`;
    if (terms.every((t) => hay.includes(t))) return 18;
  }
  if (fuzzySubsequence(title, q)) return 8;
  return 0;
}

function getAllCategoriesWithCounts() {
  const cats = db.prepare("SELECT * FROM categories ORDER BY sort_order ASC, label ASC").all();
  const totalPub = db.prepare("SELECT COUNT(*) as c FROM sites WHERE status = 'published'").get().c;
  const countRows = db
    .prepare(
      `SELECT sc.category_slug, COUNT(*) as count
       FROM site_categories sc
       JOIN sites s ON s.id = sc.site_id
       WHERE s.status = 'published'
       GROUP BY sc.category_slug`,
    )
    .all();
  const counts = Object.fromEntries(countRows.map((r) => [r.category_slug, r.count]));
  counts.all = totalPub;
  return cats.map((c) => ({
    slug: c.slug,
    label: c.label,
    short: c.short || undefined,
    icon: c.icon,
    heading: c.heading,
    blurb: c.blurb,
    sortOrder: c.sort_order,
    count: counts[c.slug] || 0,
  }));
}

function getSavedPayloadForUser(userId) {
  const savedRows = db
    .prepare("SELECT site_id, created_at FROM saved_sites WHERE user_id = ? ORDER BY created_at DESC")
    .all(userId);
  const savedIds = savedRows.map((r) => r.site_id);

  const cols = db.prepare("SELECT * FROM collections WHERE user_id = ? ORDER BY created_at DESC").all(userId);
  const colItems = cols.length
    ? db
        .prepare(
          `SELECT collection_id, site_id, added_at FROM collection_items
           WHERE collection_id IN (${cols.map(() => "?").join(",")})
           ORDER BY added_at DESC`,
        )
        .all(...cols.map((c) => c.id))
    : [];
  const itemMap = new Map();
  for (const r of colItems) {
    if (!itemMap.has(r.collection_id)) itemMap.set(r.collection_id, []);
    itemMap.get(r.collection_id).push(r.site_id);
  }

  return {
    savedIds,
    collections: cols.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      isPublic: Boolean(c.is_public),
      createdAt: c.created_at,
      siteIds: itemMap.get(c.id) || [],
    })),
  };
}

function getRelatedSites(site, limit = 4) {
  const cats = (site.categories || []).filter((c) => c !== "websites");
  if (!cats.length) return [];
  const allRows = db.prepare("SELECT * FROM sites WHERE status = 'published' AND id != ?").all(site.id);
  const catMap = getCategoriesForSiteIds(allRows.map((r) => r.id));
  const targetSet = new Set(cats);
  return allRows
    .map((r) => {
      const rCats = catMap.get(r.id) || [];
      const overlap = rCats.filter((c) => targetSet.has(c)).length;
      const formatted = formatSiteRow(r, rCats);
      return { formatted, overlap };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || b.formatted.popularity - a.formatted.popularity)
    .slice(0, limit)
    .map((x) => x.formatted);
}

function authenticateAgentToken(req, res) {
  const auth = req.headers.authorization || "";
  const apiKey = auth.startsWith("Bearer ") ? auth.slice(7).trim() : String(req.headers["x-api-key"] || "").trim();
  if (!apiKey) {
    sendError(res, 401, "Missing API key. Pass Authorization: Bearer <token> or X-API-Key header.");
    return null;
  }
  const hashed = hashToken(apiKey);
  const row = db.prepare("SELECT * FROM agent_tokens WHERE token_hash = ? AND revoked_at IS NULL").get(hashed);
  if (!row) {
    sendError(res, 401, "Invalid or revoked agent API token.");
    return null;
  }

  // Sliding-window rate limit (per minute)
  const now = Date.now();
  const winMs = 60_000;
  const bucket = rateBuckets.get(row.id) || { count: 0, resetAt: now + winMs };
  if (now > bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + winMs;
  }
  bucket.count++;
  rateBuckets.set(row.id, bucket);

  const remaining = Math.max(0, row.rate_limit_per_min - bucket.count);
  const headers = {
    "X-RateLimit-Limit": String(row.rate_limit_per_min),
    "X-RateLimit-Remaining": String(remaining),
    "X-RateLimit-Reset": String(Math.ceil(bucket.resetAt / 1000)),
  };

  if (bucket.count > row.rate_limit_per_min) {
    sendJson(res, 429, { error: "Rate limit exceeded. Try again shortly." }, headers);
    return null;
  }

  db.prepare("UPDATE agent_tokens SET requests_count = requests_count + 1, last_used_at = datetime('now') WHERE id = ?").run(row.id);
  return { token: row, headers };
}

function serveStaticFile(res, filePath, cacheControl = "public, max-age=3600") {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || "application/octet-stream";
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": contentType, "Cache-Control": cacheControl });
    res.end(content);
  });
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method || "GET";

  setSecurityHeaders(res);

  // Explicit CORS allowlist for credentialed requests; open read-only CORS for v1 agent API
  const origin = req.headers.origin;
  if (pathname.startsWith("/api/v1/agent/")) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key");
  } else if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-API-Key");
  }
  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // Health
  if (pathname === "/api/health" && method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      brand: "praveenuxui.online",
      database: "sqlite (node:sqlite)",
      sitesCount: db.prepare("SELECT COUNT(*) as c FROM sites WHERE status = 'published'").get().c,
      pendingCount: db.prepare("SELECT COUNT(*) as c FROM sites WHERE status = 'pending'").get().c,
      timestamp: new Date().toISOString(),
    });
  }

  // Public runtime feature config (so UI automatically adapts between dev/demo and live production)
  if (pathname === "/api/config" && method === "GET") {
    return sendJson(res, 200, {
      brand: "praveenuxui.online",
      environment: process.env.NODE_ENV || "development",
      demoMode: DEMO_MODE,
      stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY),
      oauth: {
        google: Boolean(process.env.GOOGLE_CLIENT_ID),
        github: Boolean(process.env.GITHUB_CLIENT_ID),
      },
      cdnConfigured: Boolean(process.env.CDN_PUBLIC_URL),
      roles: ASSIGNABLE_ROLES,
      permissionsMatrix: ROLE_PERMISSIONS,
    });
  }

  // OpenAPI 3.1 schema for API consumers / FastAPI parity / Swagger UI
  if (pathname === "/api/openapi.json" && method === "GET") {
    const origin = (process.env.APP_URL || `https://${req.headers.host || "praveenuxui.online"}`).replace(/\/+$/, "");
    return sendJson(res, 200, {
      openapi: "3.1.0",
      info: {
        title: "praveenuxui.online API",
        version: "2.0.0",
        description: "Full-stack curated web design inspiration directory with universal RBAC, billing, ads, MCP, and agent endpoints.",
      },
      servers: [{ url: origin }],
      paths: {
        "/api/health": { get: { summary: "Service health and counts" } },
        "/api/config": { get: { summary: "Runtime feature flags and RBAC matrix" } },
        "/api/sites": { get: { summary: "Paginated sites list" }, post: { summary: "Submit or create a site" } },
        "/api/sites/{idOrSlug}": { get: { summary: "Site detail" }, patch: { summary: "Moderate/edit site" }, delete: { summary: "Delete site" } },
        "/api/categories": { get: { summary: "List categories with counts" }, post: { summary: "Create category (admin)" } },
        "/api/search": { get: { summary: "Ranked full-text + fuzzy search" } },
        "/api/auth/me": { get: { summary: "Current user + resolved permissions" } },
        "/api/auth/sessions": { get: { summary: "List active login sessions" } },
        "/api/resources/{kind}": { get: { summary: "RBAC-gated Assets/Templates library (pro/mod/admin)" } },
        "/api/sponsor/ads": { get: { summary: "Sponsor own campaign metrics" } },
        "/api/admin/users/{id}/role": { patch: { summary: "Update user role (admin)" } },
        "/api/admin/audit-logs": { get: { summary: "Security & moderation audit trail" } },
        "/api/v1/agent/sites": { get: { summary: "Scoped Bearer API key endpoint for AI agents" } },
        "/api/v1/agent/mcp": { get: { summary: "MCP manifest" }, post: { summary: "MCP JSON-RPC 2.0 endpoint" } },
      },
    });
  }

  // Media screenshots serving (maps to src/assets/screenshots or CDN)
  if (pathname.startsWith("/api/media/screenshots/") && method === "GET") {
    const fileName = path.basename(pathname.slice("/api/media/screenshots/".length));
    const fullPath = path.join(SCREENSHOTS_DIR, fileName);
    if (!fullPath.startsWith(SCREENSHOTS_DIR) || !fs.existsSync(fullPath)) {
      return sendError(res, 404, "Screenshot not found");
    }
    return serveStaticFile(res, fullPath, "public, max-age=86400");
  }

  // ================= CATEGORIES =================
  if (pathname === "/api/categories" && method === "GET") {
    return sendJson(res, 200, { categories: getAllCategoriesWithCounts() });
  }

  if (pathname === "/api/categories" && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const body = await readBody(req);
    const slug = slugify(body.slug || body.label);
    if (!slug || !body.label) return sendError(res, 400, "Label is required");
    const maxOrder = db.prepare("SELECT COALESCE(MAX(sort_order), 0) as m FROM categories").get().m;
    db.prepare(
      `INSERT INTO categories (slug, label, short, icon, heading, blurb, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      slug,
      String(body.label).trim(),
      body.short ? String(body.short).trim() : null,
      body.icon || "Globe",
      body.heading || `${String(body.label).trim()} Website Inspiration`,
      body.blurb || `Curated ${String(body.label).trim().toLowerCase()} websites and design examples.`,
      maxOrder + 1,
    );
    return sendJson(res, 201, { categories: getAllCategoriesWithCounts() });
  }

  const catMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
  if (catMatch && method === "DELETE") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const slug = decodeURIComponent(catMatch[1]);
    if (slug === "all") return sendError(res, 400, "Cannot delete the default 'all' category");
    db.prepare("DELETE FROM categories WHERE slug = ?").run(slug);
    return sendJson(res, 200, { ok: true, categories: getAllCategoriesWithCounts() });
  }

  // ================= SEARCH (server-side fuzzy + full-text) =================
  if (pathname === "/api/search" && method === "GET") {
    const q = (urlObj.searchParams.get("q") || "").trim();
    const limit = Math.min(24, Math.max(1, Number(urlObj.searchParams.get("limit")) || 8));
    const cats = getAllCategoriesWithCounts().filter((c) => c.slug !== "all");

    const rows = db.prepare("SELECT * FROM sites WHERE status = 'published'").all();
    const catMap = getCategoriesForSiteIds(rows.map((r) => r.id));
    const sites = rows.map((r) => formatSiteRow(r, catMap.get(r.id) || []));

    if (!q) {
      const recent = [...sites].sort((a, b) => b.addedAt.localeCompare(a.addedAt)).slice(0, 5);
      return sendJson(res, 200, { query: "", sites: recent, categories: cats.slice(0, 6), totalMatches: sites.length });
    }

    const scoredSites = sites
      .map((s) => ({ s, score: scoreSiteSearch(s, q) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || b.s.popularity - a.s.popularity);

    const nq = normalizeText(q);
    const matchingCats = cats.filter((c) => normalizeText(c.label).includes(nq) || normalizeText(c.slug).includes(nq)).slice(0, 4);

    return sendJson(res, 200, {
      query: q,
      sites: scoredSites.slice(0, limit).map((x) => x.s),
      categories: matchingCats,
      totalMatches: scoredSites.length,
    });
  }

  // ================= SITES =================
  if (pathname === "/api/sites" && method === "GET") {
    const category = urlObj.searchParams.get("category") || "all";
    const sort = urlObj.searchParams.get("sort") || "recent";
    const q = (urlObj.searchParams.get("q") || "").trim();
    const statusParam = urlObj.searchParams.get("status") || "published";
    const page = Math.max(1, Number(urlObj.searchParams.get("page")) || 1);
    const rawLimit = Number(urlObj.searchParams.get("limit")) || 12;
    const limit = Math.min(200, Math.max(1, rawLimit));

    const user = getAuthUser(req);
    const canModerate = user && hasPermission(user.role, "sites:moderate");
    let statusFilter = "published";
    if (canModerate && ["all", "draft", "pending", "published"].includes(statusParam)) {
      statusFilter = statusParam;
    }

    const rows =
      statusFilter === "all"
        ? db.prepare("SELECT * FROM sites").all()
        : db.prepare("SELECT * FROM sites WHERE status = ?").all(statusFilter);
    const catMap = getCategoriesForSiteIds(rows.map((r) => r.id));
    let items = rows.map((r) => formatSiteRow(r, catMap.get(r.id) || []));

    if (category && category !== "all") {
      items = items.filter((i) => i.categories.includes(category));
    }

    if (q) {
      items = items
        .map((i) => ({ i, score: scoreSiteSearch(i, q) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || b.i.popularity - a.i.popularity)
        .map((x) => x.i);
    }

    if (sort === "saved") {
      if (!user) {
        items = [];
      } else {
        const savedRows = db
          .prepare("SELECT site_id FROM saved_sites WHERE user_id = ? ORDER BY created_at DESC")
          .all(user.id);
        const order = new Map(savedRows.map((r, idx) => [r.site_id, idx]));
        items = items.filter((i) => order.has(i.id)).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
      }
    } else if (sort === "popular") {
      items.sort((a, b) => b.popularity - a.popularity || b.addedAt.localeCompare(a.addedAt));
    } else if (!q) {
      items.sort((a, b) => (b.publishedAt || b.createdAt).localeCompare(a.publishedAt || a.createdAt) || b.popularity - a.popularity);
    }

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const paginated = items.slice((safePage - 1) * limit, safePage * limit);

    return sendJson(res, 200, {
      items: paginated,
      total,
      page: safePage,
      limit,
      totalPages,
      counts: Object.fromEntries(getAllCategoriesWithCounts().map((c) => [c.slug, c.count])),
    });
  }

  if (pathname === "/api/sites" && method === "POST") {
    const body = await readBody(req);
    const user = getAuthUser(req);
    const isAdmin = user?.role === "admin";
    const title = String(body.title || "").trim();
    const rawUrl = String(body.url || body.liveUrl || "").trim();
    if (!title || !rawUrl) return sendError(res, 400, "Title and URL are required.");
    const validUrl = sanitizeHttpUrl(rawUrl, false);
    if (!validUrl) return sendError(res, 400, "Please enter a valid http(s) website URL.");
    const safeThumb = body.thumbnailUrl ? sanitizeHttpUrl(body.thumbnailUrl, true) : null;
    if (body.thumbnailUrl && !safeThumb) return sendError(res, 400, "Invalid thumbnail URL.");

    const baseSlug = slugify(body.slug || title);
    let slug = baseSlug;
    let suffix = 2;
    while (db.prepare("SELECT 1 FROM sites WHERE slug = ? OR id = ?").get(slug, slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const categories = Array.isArray(body.categories) && body.categories.length
      ? body.categories.filter((c) => typeof c === "string" && c !== "all")
      : ["websites"];

    const status = isAdmin && ["draft", "pending", "published"].includes(body.status) ? body.status : "pending";
    const isFeatured = isAdmin && (body.isFeatured || body.featured) ? 1 : 0;
    const meta = inferSiteMetadata(validUrl, categories, body.preview || null);
    const publishedAt = status === "published" ? new Date().toISOString() : null;

    db.prepare(
      `INSERT INTO sites (
        id, slug, title, url, description, thumbnail_url, preview_json,
        color_palette_json, tech_stack_json, fonts_json,
        is_featured, views_count, saves_count, clicks_count, status, submitted_by, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?)`,
    ).run(
      slug,
      slug,
      title,
      validUrl,
      String(body.description || "").trim(),
      safeThumb,
      JSON.stringify(
        body.preview || {
          layout: "centered",
          bg: meta.colorPalette[0] || "#0a0a0a",
          fg: meta.colorPalette[1] || "#fafafa",
          accent: meta.colorPalette[2] || "#60a5fa",
          headline: title,
          sub: String(body.description || "Curated web design example").slice(0, 80),
          logo: "square",
          ui: "terminal",
        },
      ),
      JSON.stringify(Array.isArray(body.colorPalette) && body.colorPalette.length ? body.colorPalette : meta.colorPalette),
      JSON.stringify(Array.isArray(body.techStack) && body.techStack.length ? body.techStack : meta.techStack),
      JSON.stringify(Array.isArray(body.fonts) && body.fonts.length ? body.fonts : meta.fonts),
      isFeatured,
      status,
      user?.id || null,
      publishedAt,
    );

    const insCat = db.prepare("INSERT OR IGNORE INTO site_categories (site_id, category_slug) VALUES (?, ?)");
    for (const c of categories) {
      if (db.prepare("SELECT 1 FROM categories WHERE slug = ?").get(c)) insCat.run(slug, c);
    }

    return sendJson(res, 201, {
      site: getSiteByIdOrSlug(slug, true),
      message: status === "published" ? "Site published live." : "Site submitted for admin review.",
    });
  }

  const captureMatch = pathname.match(/^\/api\/sites\/([^/]+)\/capture$/);
  if (captureMatch && method === "POST") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const siteId = decodeURIComponent(captureMatch[1]);
    try {
      const result = await captureSiteScreenshot(siteId);
      return sendJson(res, 200, result);
    } catch (err) {
      return sendError(res, 404, err.message || "Capture failed");
    }
  }

  const siteMatch = pathname.match(/^\/api\/sites\/([^/]+)$/);
  if (siteMatch) {
    const idOrSlug = decodeURIComponent(siteMatch[1]);

    if (method === "GET") {
      const user = getAuthUser(req);
      const site = getSiteByIdOrSlug(idOrSlug, Boolean(user && hasPermission(user.role, "sites:moderate")));
      if (!site) return sendError(res, 404, "Site not found");
      const related = getRelatedSites(site, 6);
      return sendJson(res, 200, { site, related });
    }

    if (method === "PATCH") {
      const actor = requirePermission(req, res, "sites:moderate");
      if (!actor) return;
      const existing = db.prepare("SELECT * FROM sites WHERE id = ? OR slug = ?").get(idOrSlug, idOrSlug);
      if (!existing) return sendError(res, 404, "Site not found");
      const body = await readBody(req);

      const nextTitle = body.title !== undefined ? String(body.title).trim() : existing.title;
      const rawNextUrl = body.url !== undefined || body.liveUrl !== undefined ? body.url ?? body.liveUrl : undefined;
      const nextUrl = rawNextUrl !== undefined ? sanitizeHttpUrl(rawNextUrl, false) : existing.url;
      if (!nextUrl) return sendError(res, 400, "Invalid http(s) website URL.");
      const nextDesc = body.description !== undefined ? String(body.description).trim() : existing.description;
      let nextThumb = existing.thumbnail_url;
      if (body.thumbnailUrl !== undefined) {
        if (!body.thumbnailUrl) nextThumb = null;
        else {
          nextThumb = sanitizeHttpUrl(body.thumbnailUrl, true);
          if (!nextThumb) return sendError(res, 400, "Invalid thumbnail URL.");
        }
      }
      const nextFeatured =
        body.isFeatured !== undefined || body.featured !== undefined
          ? (body.isFeatured ?? body.featured)
            ? 1
            : 0
          : existing.is_featured;
      const nextStatus =
        body.status && ["draft", "pending", "published"].includes(body.status) ? body.status : existing.status;
      const nextPublishedAt =
        nextStatus === "published" && !existing.published_at ? new Date().toISOString() : existing.published_at;
      const nextPalette = Array.isArray(body.colorPalette) ? JSON.stringify(body.colorPalette) : existing.color_palette_json;
      const nextTech = Array.isArray(body.techStack) ? JSON.stringify(body.techStack) : existing.tech_stack_json;
      const nextFonts = Array.isArray(body.fonts) ? JSON.stringify(body.fonts) : existing.fonts_json;

      db.prepare(
        `UPDATE sites SET
          title = ?, url = ?, description = ?, thumbnail_url = ?,
          is_featured = ?, status = ?, published_at = ?,
          color_palette_json = ?, tech_stack_json = ?, fonts_json = ?,
          updated_at = datetime('now')
         WHERE id = ?`,
      ).run(
        nextTitle,
        nextUrl,
        nextDesc,
        nextThumb,
        nextFeatured,
        nextStatus,
        nextPublishedAt,
        nextPalette,
        nextTech,
        nextFonts,
        existing.id,
      );

      if (Array.isArray(body.categories)) {
        db.prepare("DELETE FROM site_categories WHERE site_id = ?").run(existing.id);
        const insCat = db.prepare("INSERT OR IGNORE INTO site_categories (site_id, category_slug) VALUES (?, ?)");
        for (const c of body.categories) {
          if (c !== "all" && db.prepare("SELECT 1 FROM categories WHERE slug = ?").get(c)) {
            insCat.run(existing.id, c);
          }
        }
      }

      logAudit({
        actor,
        action: nextStatus === "published" && existing.status !== "published" ? "site.publish" : "site.update",
        targetType: "site",
        targetId: existing.id,
        metadata: { title: nextTitle, status: nextStatus, isFeatured: Boolean(nextFeatured) },
        ip: getClientIp(req),
      });

      return sendJson(res, 200, { site: getSiteByIdOrSlug(existing.id, true) });
    }

    if (method === "DELETE") {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const existing = db.prepare("SELECT id FROM sites WHERE id = ? OR slug = ?").get(idOrSlug, idOrSlug);
      if (!existing) return sendError(res, 404, "Site not found");
      db.prepare("DELETE FROM sites WHERE id = ?").run(existing.id);
      return sendJson(res, 200, { ok: true, id: existing.id });
    }
  }

  // ================= AUTH =================
  if (pathname === "/api/auth/signup" && method === "POST") {
    if (!checkAuthRateLimit(req, res)) return;
    const body = await readBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const name = String(body.name || email.split("@")[0] || "Designer").trim();
    if (!email || !email.includes("@")) return sendError(res, 400, "Valid email is required.");
    if (password.length < 6) return sendError(res, 400, "Password must be at least 6 characters.");

    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
    if (existing) return sendError(res, 409, "An account with this email already exists.");

    const userId = uid("usr");
    db.prepare(
      "INSERT INTO users (id, email, name, password_hash, role, subscription_status) VALUES (?, ?, ?, ?, 'user', 'free')",
    ).run(userId, email, name, hashPassword(password));

    const mergedSaved = syncGuestSavedSites(userId, body.guestSavedIds);
    const sid = createSession(userId);
    const userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    return sendJson(
      res,
      201,
      { user: publicUser(userRow), mergedSaved, ...getSavedPayloadForUser(userId) },
      { "Set-Cookie": setSessionCookie(sid, req) },
    );
  }

  if (pathname === "/api/auth/login" && method === "POST") {
    if (!checkAuthRateLimit(req, res)) return;
    const body = await readBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const userRow = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return sendError(res, 401, "Invalid email or password.");
    }
    const mergedSaved = syncGuestSavedSites(userRow.id, body.guestSavedIds);
    const sid = createSession(userRow.id);
    return sendJson(
      res,
      200,
      { user: publicUser(userRow), mergedSaved, ...getSavedPayloadForUser(userRow.id) },
      { "Set-Cookie": setSessionCookie(sid, req) },
    );
  }

  const oauthMatch = pathname.match(/^\/api\/auth\/oauth\/(google|github)$/);
  if (oauthMatch && method === "POST") {
    if (!checkAuthRateLimit(req, res)) return;
    const provider = oauthMatch[1];
    const hasProviderEnv =
      (provider === "google" && Boolean(process.env.GOOGLE_CLIENT_ID)) ||
      (provider === "github" && Boolean(process.env.GITHUB_CLIENT_ID));
    if (!hasProviderEnv && !DEMO_MODE) {
      return sendError(res, 503, `${provider} OAuth is not configured in this production environment.`);
    }
    const body = await readBody(req);
    const email = String(body.email || `${provider}.designer@praveenuxui.online`).trim().toLowerCase();
    const name = String(body.name || (provider === "google" ? "Google Designer" : "GitHub Creator")).trim();
    const providerId = `${provider}_${hashToken(email).slice(0, 16)}`;

    let userRow = db.prepare("SELECT * FROM users WHERE oauth_provider = ? AND oauth_provider_id = ?").get(provider, providerId);
    if (!userRow) {
      userRow = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      if (userRow) {
        db.prepare("UPDATE users SET oauth_provider = ?, oauth_provider_id = ? WHERE id = ?").run(provider, providerId, userRow.id);
      } else {
        const userId = uid("usr");
        db.prepare(
          "INSERT INTO users (id, email, name, oauth_provider, oauth_provider_id, role, subscription_status) VALUES (?, ?, ?, ?, ?, 'user', 'free')",
        ).run(userId, email, name, provider, providerId);
        userRow = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
      }
    }
    const mergedSaved = syncGuestSavedSites(userRow.id, body.guestSavedIds);
    const sid = createSession(userRow.id);
    return sendJson(
      res,
      200,
      {
        user: publicUser(userRow),
        mergedSaved,
        sandboxOAuth: !(process.env.GOOGLE_CLIENT_ID || process.env.GITHUB_CLIENT_ID),
        ...getSavedPayloadForUser(userRow.id),
      },
      { "Set-Cookie": setSessionCookie(sid, req) },
    );
  }

  if (pathname === "/api/auth/logout" && method === "POST") {
    const cookies = parseCookies(req);
    const sid = cookies[SESSION_COOKIE];
    if (sid) db.prepare("DELETE FROM sessions WHERE id = ?").run(sid);
    return sendJson(res, 200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
  }

  if (pathname === "/api/auth/me" && method === "GET") {
    const u = getAuthUser(req);
    if (!u) return sendJson(res, 200, { user: null, permissions: getPermissionsForRole("guest"), savedIds: [], collections: [] });
    return sendJson(res, 200, { user: publicUser(u), permissions: getPermissionsForRole(u.role), ...getSavedPayloadForUser(u.id) });
  }

  // Multi-device session manager
  if (pathname === "/api/auth/sessions" && method === "GET") {
    const u = requireUser(req, res);
    if (!u) return;
    const rows = db
      .prepare("SELECT id, created_at, expires_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC")
      .all(u.id);
    return sendJson(res, 200, {
      sessions: rows.map((s) => ({
        id: s.id,
        prefix: s.id.slice(0, 10),
        isCurrent: s.id === u.session_id,
        createdAt: s.created_at,
        expiresAt: s.expires_at,
      })),
    });
  }

  if (pathname === "/api/auth/sessions/revoke-others" && method === "POST") {
    const u = requireUser(req, res);
    if (!u) return;
    const r = db.prepare("DELETE FROM sessions WHERE user_id = ? AND id != ?").run(u.id, u.session_id);
    logAudit({ actor: u, action: "auth.revoke_other_sessions", targetType: "user", targetId: u.id, metadata: { revoked: r.changes }, ip: getClientIp(req) });
    return sendJson(res, 200, { ok: true, revoked: r.changes });
  }

  const sessDelMatch = pathname.match(/^\/api\/auth\/sessions\/([^/]+)$/);
  if (sessDelMatch && method === "DELETE") {
    const u = requireUser(req, res);
    if (!u) return;
    const sid = decodeURIComponent(sessDelMatch[1]);
    db.prepare("DELETE FROM sessions WHERE id = ? AND user_id = ?").run(sid, u.id);
    return sendJson(res, 200, { ok: true });
  }

  // Server-side RBAC gated Pro resources (/assets & /templates)
  const resMatch = pathname.match(/^\/api\/resources\/(assets|templates)$/);
  if (resMatch && method === "GET") {
    const kind = resMatch[1];
    const perm = kind === "assets" ? "assets:read" : "templates:read";
    const u = requirePermission(req, res, perm);
    if (!u) return;
    const catalog =
      kind === "assets"
        ? [
            { id: "ast_mono_ui", title: "Monochrome UI Kit v4", meta: "Figma · 420 components", tag: "UI Kit", downloadUrl: "/api/resources/assets?item=ast_mono_ui" },
            { id: "ast_icons", title: "Linear-Style Hairline Icons", meta: "SVG & React · 1,200 icons", tag: "Icons", downloadUrl: "/api/resources/assets?item=ast_icons" },
            { id: "ast_mockups", title: "Studio Mockup Pack", meta: "MacBook & iPhone · 28 scenes", tag: "Mockups", downloadUrl: "/api/resources/assets?item=ast_mockups" },
            { id: "ast_fonts", title: "Variable Sans & Mono Bundle", meta: "WOFF2 · 12 weights", tag: "Fonts", downloadUrl: "/api/resources/assets?item=ast_fonts" },
          ]
        : [
            { id: "tpl_saas", title: "SaaS Launch Framer Template", meta: "Framer · Dark + Light", tag: "Framer", downloadUrl: "/api/resources/templates?item=tpl_saas" },
            { id: "tpl_agency", title: "Agency Case Study System", meta: "Next.js + Tailwind", tag: "Code", downloadUrl: "/api/resources/templates?item=tpl_agency" },
            { id: "tpl_docs", title: "Design System Docs Template", meta: "Notion + MDX", tag: "Notion", downloadUrl: "/api/resources/templates?item=tpl_docs" },
            { id: "tpl_ai", title: "AI Product Landing Page", meta: "Figma + Webflow", tag: "Figma", downloadUrl: "/api/resources/templates?item=tpl_ai" },
          ];
    return sendJson(res, 200, { kind, role: u.role, items: catalog });
  }

  // Sponsor portal: own campaigns & analytics
  if (pathname === "/api/sponsor/ads" && method === "GET") {
    const u = requirePermission(req, res, "ads:own:read");
    if (!u) return;
    const ads = hasPermission(u.role, "ads:manage")
      ? db.prepare("SELECT * FROM ads ORDER BY created_at DESC").all()
      : db.prepare("SELECT * FROM ads WHERE lower(sponsor_email) = lower(?) ORDER BY created_at DESC").all(u.email);
    return sendJson(res, 200, {
      ads: ads.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        ctaLabel: a.cta_label,
        targetUrl: a.target_url,
        badge: a.badge,
        sponsorEmail: a.sponsor_email,
        impressions: a.impressions,
        clicks: a.clicks,
        isActive: Boolean(a.is_active),
        startsAt: a.starts_at,
        endsAt: a.ends_at,
      })),
    });
  }

  // ================= SAVED & COLLECTIONS =================
  if (pathname === "/api/saved" && method === "GET") {
    const u = requireUser(req, res);
    if (!u) return;
    return sendJson(res, 200, getSavedPayloadForUser(u.id));
  }

  if (pathname === "/api/saved/sync" && method === "POST") {
    const u = requireUser(req, res);
    if (!u) return;
    const body = await readBody(req);
    const merged = syncGuestSavedSites(u.id, body.siteIds);
    return sendJson(res, 200, { merged, ...getSavedPayloadForUser(u.id) });
  }

  const savedMatch = pathname.match(/^\/api\/saved\/([^/]+)$/);
  if (savedMatch) {
    const u = requireUser(req, res);
    if (!u) return;
    const siteId = decodeURIComponent(savedMatch[1]);
    const site = db.prepare("SELECT id FROM sites WHERE id = ? OR slug = ?").get(siteId, siteId);
    if (!site) return sendError(res, 404, "Site not found");

    if (method === "POST") {
      const r = db.prepare("INSERT OR IGNORE INTO saved_sites (user_id, site_id) VALUES (?, ?)").run(u.id, site.id);
      if (r.changes > 0) {
        db.prepare("UPDATE sites SET saves_count = saves_count + 1 WHERE id = ?").run(site.id);
        db.prepare("INSERT INTO analytics_events (event_type, site_id, user_id) VALUES ('save', ?, ?)").run(site.id, u.id);
      }
      return sendJson(res, 200, { saved: true, ...getSavedPayloadForUser(u.id) });
    }
    if (method === "DELETE") {
      const r = db.prepare("DELETE FROM saved_sites WHERE user_id = ? AND site_id = ?").run(u.id, site.id);
      if (r.changes > 0) {
        db.prepare("UPDATE sites SET saves_count = MAX(0, saves_count - 1) WHERE id = ?").run(site.id);
        db.prepare("INSERT INTO analytics_events (event_type, site_id, user_id) VALUES ('unsave', ?, ?)").run(site.id, u.id);
      }
      return sendJson(res, 200, { saved: false, ...getSavedPayloadForUser(u.id) });
    }
  }

  if (pathname === "/api/collections" && method === "POST") {
    const u = requireUser(req, res);
    if (!u) return;
    const body = await readBody(req);
    const name = String(body.name || "").trim();
    if (!name) return sendError(res, 400, "Collection name is required.");
    const id = uid("col");
    db.prepare("INSERT INTO collections (id, user_id, name, description, is_public) VALUES (?, ?, ?, ?, ?)").run(
      id,
      u.id,
      name.slice(0, 80),
      String(body.description || "").trim().slice(0, 240),
      body.isPublic ? 1 : 0,
    );
    return sendJson(res, 201, { id, ...getSavedPayloadForUser(u.id) });
  }

  const colItemMatch = pathname.match(/^\/api\/collections\/([^/]+)\/items\/([^/]+)$/);
  if (colItemMatch) {
    const u = requireUser(req, res);
    if (!u) return;
    const colId = decodeURIComponent(colItemMatch[1]);
    const siteId = decodeURIComponent(colItemMatch[2]);
    const col = db.prepare("SELECT * FROM collections WHERE id = ? AND user_id = ?").get(colId, u.id);
    if (!col) return sendError(res, 404, "Collection not found");
    if (method === "POST") {
      db.prepare("INSERT OR IGNORE INTO collection_items (collection_id, site_id) VALUES (?, ?)").run(colId, siteId);
      db.prepare("INSERT OR IGNORE INTO saved_sites (user_id, site_id) VALUES (?, ?)").run(u.id, siteId);
      return sendJson(res, 200, getSavedPayloadForUser(u.id));
    }
    if (method === "DELETE") {
      db.prepare("DELETE FROM collection_items WHERE collection_id = ? AND site_id = ?").run(colId, siteId);
      return sendJson(res, 200, getSavedPayloadForUser(u.id));
    }
  }

  const colMatch = pathname.match(/^\/api\/collections\/([^/]+)$/);
  if (colMatch) {
    const u = requireUser(req, res);
    if (!u) return;
    const colId = decodeURIComponent(colMatch[1]);
    const col = db.prepare("SELECT * FROM collections WHERE id = ? AND user_id = ?").get(colId, u.id);
    if (!col) return sendError(res, 404, "Collection not found");
    if (method === "PATCH") {
      const body = await readBody(req);
      db.prepare("UPDATE collections SET name = ?, description = ?, is_public = ? WHERE id = ?").run(
        String(body.name ?? col.name).trim(),
        String(body.description ?? col.description).trim(),
        body.isPublic !== undefined ? (body.isPublic ? 1 : 0) : col.is_public,
        colId,
      );
      return sendJson(res, 200, getSavedPayloadForUser(u.id));
    }
    if (method === "DELETE") {
      db.prepare("DELETE FROM collections WHERE id = ?").run(colId);
      return sendJson(res, 200, getSavedPayloadForUser(u.id));
    }
  }

  // ================= BILLING & PAYMENTS =================
  if (pathname === "/api/billing/checkout" && method === "POST") {
    const u = requireUser(req, res);
    if (!u) return;
    const body = await readBody(req);
    const plan = body.plan === "sponsor" ? "sponsor" : body.plan === "pro_annual" ? "pro_annual" : "pro_monthly";
    const priceMap = { pro_monthly: 1200, pro_annual: 9600, sponsor: 19900 };
    const sessionId = uid("cs");

    // Live Stripe Checkout Session creation when STRIPE_SECRET_KEY is configured
    if (process.env.STRIPE_SECRET_KEY) {
      const appUrl = (process.env.APP_URL || `http://${req.headers.host || `localhost:${PORT}`}`).replace(/\/+$/, "");
      const form = new URLSearchParams({
        mode: plan === "sponsor" ? "payment" : "subscription",
        "success_url": `${appUrl}/assets?checkout=success`,
        "cancel_url": `${appUrl}/pricing?checkout=canceled`,
        "customer_email": u.email,
        "client_reference_id": u.id,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(priceMap[plan]),
        "line_items[0][price_data][product_data][name]":
          plan === "sponsor" ? "praveenuxui.online Sponsor Slot (30 days)" : `praveenuxui.online ${plan === "pro_annual" ? "Pro Annual" : "Pro Monthly"}`,
      });
      if (plan !== "sponsor") {
        form.set("line_items[0][price_data][recurring][interval]", plan === "pro_annual" ? "year" : "month");
      }
      const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
      });
      const stripeData = await stripeRes.json();
      if (!stripeRes.ok || !stripeData.url) {
        return sendError(res, 502, stripeData?.error?.message || "Stripe checkout creation failed.");
      }
      db.prepare(
        "INSERT INTO billing_sessions (id, user_id, plan, amount_cents, status) VALUES (?, ?, ?, ?, 'open')",
      ).run(stripeData.id, u.id, plan, priceMap[plan]);
      return sendJson(res, 200, {
        sessionId: stripeData.id,
        plan,
        amountCents: priceMap[plan],
        checkoutUrl: stripeData.url,
        mode: "stripe",
      });
    }

    db.prepare(
      "INSERT INTO billing_sessions (id, user_id, plan, amount_cents, status) VALUES (?, ?, ?, ?, 'open')",
    ).run(sessionId, u.id, plan, priceMap[plan]);

    return sendJson(res, 200, {
      sessionId,
      plan,
      amountCents: priceMap[plan],
      checkoutUrl: `/billing/checkout?session=${encodeURIComponent(sessionId)}`,
      mode: "sandbox",
    });
  }

  const billingSessionMatch = pathname.match(/^\/api\/billing\/session\/([^/]+)$/);
  if (billingSessionMatch && method === "GET") {
    const u = requireUser(req, res);
    if (!u) return;
    const s = db
      .prepare("SELECT * FROM billing_sessions WHERE id = ? AND user_id = ?")
      .get(decodeURIComponent(billingSessionMatch[1]), u.id);
    if (!s) return sendError(res, 404, "Checkout session not found");
    return sendJson(res, 200, { session: s });
  }

  if (pathname === "/api/billing/webhook" && method === "POST") {
    const rawBody = await readRawBody(req);
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    let body = {};
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return sendError(res, 400, "Invalid JSON webhook payload.");
    }

    if (webhookSecret) {
      const sig = req.headers["stripe-signature"];
      if (!verifyStripeSignature(rawBody, String(sig || ""), webhookSecret)) {
        return sendError(res, 400, "Invalid Stripe webhook signature.");
      }
    }

    const sessionId = body.sessionId || body.data?.object?.id;
    const eventType = body.type || "checkout.session.completed";
    if (!sessionId) return sendError(res, 400, "Missing sessionId");

    const session = db.prepare("SELECT * FROM billing_sessions WHERE id = ?").get(sessionId);
    if (!session) return sendError(res, 404, "Checkout session not found");

    // In local sandbox mode (no Stripe secret), require authenticated owner & prevent replay
    if (!webhookSecret) {
      const authUser = requireUser(req, res);
      if (!authUser) return;
      if (session.user_id !== authUser.id && authUser.role !== "admin") {
        return sendError(res, 403, "Not authorized for this checkout session.");
      }
      if (session.status !== "open") {
        return sendError(res, 409, "Checkout session already completed.");
      }
    }

    if (eventType === "checkout.session.completed") {
      db.prepare("UPDATE billing_sessions SET status = 'completed', completed_at = datetime('now') WHERE id = ?").run(sessionId);
      const targetUser = db.prepare("SELECT * FROM users WHERE id = ?").get(session.user_id);
      const keepRole = ["admin", "moderator"].includes(targetUser?.role);
      const nextRole = keepRole ? targetUser.role : session.plan === "sponsor" ? "sponsor" : "pro";
      db.prepare(
        "UPDATE users SET role = ?, subscription_status = 'active', updated_at = datetime('now') WHERE id = ?",
      ).run(nextRole, session.user_id);
      const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(session.user_id);
      logAudit({ actor: updated, action: "billing.checkout_completed", targetType: "billing_session", targetId: sessionId, metadata: { plan: session.plan, role: nextRole }, ip: getClientIp(req) });
      return sendJson(res, 200, { received: true, user: publicUser(updated), plan: session.plan });
    }
    if (eventType === "customer.subscription.deleted" || eventType === "invoice.payment_failed") {
      const status = eventType === "invoice.payment_failed" ? "past_due" : "canceled";
      const targetUser = db.prepare("SELECT * FROM users WHERE id = ?").get(session.user_id);
      const nextRole = ["admin", "moderator"].includes(targetUser?.role) ? targetUser.role : status === "canceled" ? "user" : targetUser?.role;
      db.prepare("UPDATE users SET role = ?, subscription_status = ?, updated_at = datetime('now') WHERE id = ?").run(nextRole, status, session.user_id);
      logAudit({ actor: targetUser, action: `billing.${eventType}`, targetType: "user", targetId: session.user_id, metadata: { status, nextRole }, ip: getClientIp(req) });
      return sendJson(res, 200, { received: true, status, role: nextRole });
    }
    return sendJson(res, 200, { received: true });
  }

  if (pathname === "/api/billing/cancel" && method === "POST") {
    const u = requireUser(req, res);
    if (!u) return;
    const nextRole = u.role === "admin" ? "admin" : "user";
    db.prepare("UPDATE users SET role = ?, subscription_status = 'canceled', updated_at = datetime('now') WHERE id = ?").run(
      nextRole,
      u.id,
    );
    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(u.id);
    return sendJson(res, 200, { user: publicUser(updated) });
  }

  // ================= ADS / SPONSORS =================
  if (pathname === "/api/ads/active" && method === "GET") {
    const nowIso = new Date().toISOString();
    const activeAds = db
      .prepare(
        `SELECT * FROM ads
         WHERE is_active = 1
           AND starts_at <= ?
           AND (ends_at IS NULL OR ends_at >= ?)
         ORDER BY impressions ASC, created_at DESC`,
      )
      .all(nowIso, nowIso);
    if (!activeAds.length) return sendJson(res, 200, { ad: null });
    const ad = activeAds[0];
    db.prepare("UPDATE ads SET impressions = impressions + 1 WHERE id = ?").run(ad.id);
    db.prepare("INSERT INTO analytics_events (event_type, ad_id) VALUES ('ad_impression', ?)").run(ad.id);
    return sendJson(res, 200, {
      ad: {
        id: ad.id,
        title: ad.title,
        description: ad.description,
        ctaLabel: ad.cta_label,
        targetUrl: ad.target_url,
        badge: ad.badge,
        impressions: ad.impressions + 1,
        clicks: ad.clicks,
        endsAt: ad.ends_at,
      },
    });
  }

  if (pathname === "/api/ads" && method === "GET") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const ads = db.prepare("SELECT * FROM ads ORDER BY created_at DESC").all();
    return sendJson(res, 200, {
      ads: ads.map((a) => ({
        id: a.id,
        title: a.title,
        description: a.description,
        ctaLabel: a.cta_label,
        targetUrl: a.target_url,
        badge: a.badge,
        sponsorEmail: a.sponsor_email,
        impressions: a.impressions,
        clicks: a.clicks,
        isActive: Boolean(a.is_active),
        startsAt: a.starts_at,
        endsAt: a.ends_at,
      })),
    });
  }

  if (pathname === "/api/ads" && method === "POST") {
    const user = getAuthUser(req);
    const isAdmin = user?.role === "admin";
    const body = await readBody(req);
    const title = String(body.title || "").trim();
    const targetUrl = sanitizeHttpUrl(body.targetUrl, false);
    if (!title || !targetUrl) return sendError(res, 400, "Title and valid http(s) target URL are required.");
    const id = uid("ad");
    db.prepare(
      `INSERT INTO ads (id, title, description, cta_label, target_url, badge, sponsor_email, is_active, starts_at, ends_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      title,
      String(body.description || "").trim(),
      String(body.ctaLabel || "Learn more").trim(),
      targetUrl,
      String(body.badge || "Ad").trim(),
      body.sponsorEmail ? String(body.sponsorEmail).trim() : user?.email || null,
      isAdmin ? (body.isActive === false ? 0 : 1) : 0, // Public sponsor submissions await admin activation
      body.startsAt || new Date().toISOString(),
      body.endsAt || new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
    );
    return sendJson(res, 201, {
      id,
      message: isAdmin ? "Sponsor campaign created." : "Sponsor request submitted for review.",
    });
  }

  const adMatch = pathname.match(/^\/api\/ads\/([^/]+)$/);
  if (adMatch) {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const adId = decodeURIComponent(adMatch[1]);
    if (method === "PATCH") {
      const existing = db.prepare("SELECT * FROM ads WHERE id = ?").get(adId);
      if (!existing) return sendError(res, 404, "Ad not found");
      const body = await readBody(req);
      const nextTarget = body.targetUrl !== undefined ? sanitizeHttpUrl(body.targetUrl, false) : existing.target_url;
      if (!nextTarget) return sendError(res, 400, "Invalid http(s) target URL.");
      db.prepare(
        `UPDATE ads SET title = ?, description = ?, cta_label = ?, target_url = ?, badge = ?, is_active = ?, ends_at = ?
         WHERE id = ?`,
      ).run(
        body.title ?? existing.title,
        body.description ?? existing.description,
        body.ctaLabel ?? existing.cta_label,
        nextTarget,
        body.badge ?? existing.badge,
        body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active,
        body.endsAt !== undefined ? body.endsAt : existing.ends_at,
        adId,
      );
      return sendJson(res, 200, { ok: true });
    }
    if (method === "DELETE") {
      db.prepare("DELETE FROM ads WHERE id = ?").run(adId);
      return sendJson(res, 200, { ok: true });
    }
  }

  // ================= ANALYTICS TRACKING =================
  if (pathname === "/api/track/view" && method === "POST") {
    const body = await readBody(req);
    const siteId = String(body.siteId || "");
    const site = db.prepare("SELECT id, views_count FROM sites WHERE id = ? OR slug = ?").get(siteId, siteId);
    if (!site) return sendError(res, 404, "Site not found");
    const u = getAuthUser(req);
    db.prepare("UPDATE sites SET views_count = views_count + 1 WHERE id = ?").run(site.id);
    db.prepare("INSERT INTO analytics_events (event_type, site_id, user_id) VALUES ('view', ?, ?)").run(site.id, u?.id || null);
    return sendJson(res, 200, { ok: true, viewsCount: site.views_count + 1 });
  }

  if (pathname === "/api/track/click" && method === "POST") {
    const body = await readBody(req);
    const siteId = String(body.siteId || "");
    const site = db.prepare("SELECT id, clicks_count FROM sites WHERE id = ? OR slug = ?").get(siteId, siteId);
    if (!site) return sendError(res, 404, "Site not found");
    const u = getAuthUser(req);
    db.prepare("UPDATE sites SET clicks_count = clicks_count + 1 WHERE id = ?").run(site.id);
    db.prepare("INSERT INTO analytics_events (event_type, site_id, user_id) VALUES ('click', ?, ?)").run(site.id, u?.id || null);
    return sendJson(res, 200, { ok: true, clicksCount: site.clicks_count + 1 });
  }

  if (pathname === "/api/track/ad-click" && method === "POST") {
    const body = await readBody(req);
    const adId = String(body.adId || "");
    const ad = db.prepare("SELECT id, clicks FROM ads WHERE id = ?").get(adId);
    if (!ad) return sendError(res, 404, "Ad not found");
    db.prepare("UPDATE ads SET clicks = clicks + 1 WHERE id = ?").run(ad.id);
    db.prepare("INSERT INTO analytics_events (event_type, ad_id) VALUES ('ad_click', ?)").run(ad.id);
    return sendJson(res, 200, { ok: true, clicks: ad.clicks + 1 });
  }

  // ================= AGENT API KEYS & V1 ENDPOINT =================
  if (pathname === "/api/agent/tokens" && method === "GET") {
    const u = requireUser(req, res);
    if (!u) return;
    const rows = db
      .prepare(
        `SELECT id, label, token_prefix, scopes_json, rate_limit_per_min, requests_count, last_used_at, revoked_at, created_at
         FROM agent_tokens WHERE user_id = ? ORDER BY created_at DESC`,
      )
      .all(u.id);
    return sendJson(res, 200, {
      tokens: rows.map((t) => ({
        id: t.id,
        label: t.label,
        prefix: t.token_prefix,
        scopes: safeJsonParse(t.scopes_json, ["sites:read"]),
        rateLimitPerMin: t.rate_limit_per_min,
        requestsCount: t.requests_count,
        lastUsedAt: t.last_used_at,
        revokedAt: t.revoked_at,
        createdAt: t.created_at,
      })),
    });
  }

  if (pathname === "/api/agent/tokens" && method === "POST") {
    const u = requireUser(req, res);
    if (!u) return;
    const body = await readBody(req);
    const label = String(body.label || "AI Agent Key").trim().slice(0, 60);
    const scopes = Array.isArray(body.scopes) && body.scopes.length ? body.scopes : ["sites:read", "saved:read"];
    const secret = `pk_praveen_${crypto.randomBytes(20).toString("hex")}`;
    const prefix = secret.slice(0, 18);
    const id = uid("tok");
    const rateLimit = u.role === "pro" || u.role === "admin" ? 120 : 60;

    db.prepare(
      `INSERT INTO agent_tokens (id, user_id, label, token_prefix, token_hash, scopes_json, rate_limit_per_min)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, u.id, label, prefix, hashToken(secret), JSON.stringify(scopes), rateLimit);

    return sendJson(res, 201, {
      id,
      label,
      prefix,
      secret, // Shown ONCE upon creation
      scopes,
      rateLimitPerMin: rateLimit,
    });
  }

  const tokenMatch = pathname.match(/^\/api\/agent\/tokens\/([^/]+)$/);
  if (tokenMatch && method === "DELETE") {
    const u = requireUser(req, res);
    if (!u) return;
    const id = decodeURIComponent(tokenMatch[1]);
    db.prepare("UPDATE agent_tokens SET revoked_at = datetime('now') WHERE id = ? AND user_id = ?").run(id, u.id);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === "/api/v1/agent/mcp" && method === "GET") {
    const origin = (process.env.APP_URL || `https://${req.headers.host || `localhost:${PORT}`}`).replace(/\/+$/, "");
    return sendJson(res, 200, {
      name: "praveenuxui-siteseen",
      version: "2.0.0",
      protocol: "jsonrpc-2.0",
      description: "Curated web design inspiration directory by praveenuxui.online",
      endpoints: {
        mcp: `${origin}/api/v1/agent/mcp`,
        sites: `${origin}/api/v1/agent/sites`,
        search: `${origin}/api/search?q=`,
        openapi: `${origin}/api/openapi.json`,
      },
      tools: ["search_sites", "list_sites", "get_site"],
      auth: { type: "bearer", header: "Authorization: Bearer <pk_praveen_...>" },
    });
  }

  // Real MCP JSON-RPC 2.0 handler (initialize, tools/list, tools/call)
  if (pathname === "/api/v1/agent/mcp" && method === "POST") {
    const authCtx = authenticateAgentToken(req, res);
    if (!authCtx) return;
    const rpc = await readBody(req);
    const id = rpc.id ?? 1;
    const reply = (result) => sendJson(res, 200, { jsonrpc: "2.0", id, result }, authCtx.headers);

    if (rpc.method === "initialize") {
      return reply({
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "praveenuxui-online", version: "2.0.0" },
      });
    }
    if (rpc.method === "tools/list") {
      return reply({
        tools: [
          {
            name: "search_sites",
            description: "Search curated web design examples by keyword, category, or domain",
            inputSchema: { type: "object", properties: { q: { type: "string" }, limit: { type: "number" } }, required: ["q"] },
          },
          {
            name: "list_sites",
            description: "List published websites filtered by category",
            inputSchema: { type: "object", properties: { category: { type: "string" }, limit: { type: "number" } } },
          },
          {
            name: "get_site",
            description: "Get full metadata, color palette, tech stack, and fonts for a site slug",
            inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
          },
        ],
      });
    }
    if (rpc.method === "tools/call") {
      const toolName = rpc.params?.name;
      const args = rpc.params?.arguments || {};
      const scopes = safeJsonParse(authCtx.token.scopes_json, ["sites:read"]);
      if (!scopes.includes("sites:read")) {
        return sendJson(res, 403, { jsonrpc: "2.0", id, error: { code: -32001, message: "Token missing sites:read scope" } }, authCtx.headers);
      }
      if (toolName === "get_site") {
        const site = getSiteByIdOrSlug(String(args.slug || ""), false);
        return reply({ content: [{ type: "text", text: JSON.stringify(site || { error: "Not found" }, null, 2) }] });
      }
      const rows = db.prepare("SELECT * FROM sites WHERE status = 'published'").all();
      const catMap = getCategoriesForSiteIds(rows.map((r) => r.id));
      let items = rows.map((r) => formatSiteRow(r, catMap.get(r.id) || []));
      if (toolName === "search_sites" && args.q) {
        items = items.filter((i) => scoreSiteSearch(i, String(args.q)) > 0);
      } else if (args.category && args.category !== "all") {
        items = items.filter((i) => i.categories.includes(String(args.category)));
      }
      const limited = items.slice(0, Math.min(50, Number(args.limit) || 10)).map((s) => ({
        slug: s.slug,
        title: s.title,
        url: s.url,
        categories: s.categories,
        colorPalette: s.colorPalette,
        techStack: s.techStack,
      }));
      return reply({ content: [{ type: "text", text: JSON.stringify(limited, null, 2) }] });
    }
    return sendJson(res, 400, { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown MCP method: ${rpc.method}` } }, authCtx.headers);
  }

  if (pathname === "/api/v1/agent/sites" && method === "GET") {
    const authCtx = authenticateAgentToken(req, res);
    if (!authCtx) return;
    const tokenScopes = safeJsonParse(authCtx.token.scopes_json, ["sites:read"]);
    const category = urlObj.searchParams.get("category") || "all";
    const q = (urlObj.searchParams.get("q") || "").trim();
    const limit = Math.min(100, Math.max(1, Number(urlObj.searchParams.get("limit")) || 25));
    const savedOnly = urlObj.searchParams.get("saved") === "true";

    if (savedOnly && !tokenScopes.includes("saved:read")) {
      return sendJson(res, 403, { error: "Token missing required scope: saved:read" }, authCtx.headers);
    }
    if (!savedOnly && !tokenScopes.includes("sites:read")) {
      return sendJson(res, 403, { error: "Token missing required scope: sites:read" }, authCtx.headers);
    }

    let rows = db.prepare("SELECT * FROM sites WHERE status = 'published'").all();
    if (savedOnly) {
      const savedSet = new Set(
        db
          .prepare("SELECT site_id FROM saved_sites WHERE user_id = ?")
          .all(authCtx.token.user_id)
          .map((r) => r.site_id),
      );
      rows = rows.filter((r) => savedSet.has(r.id));
    }
    const catMap = getCategoriesForSiteIds(rows.map((r) => r.id));
    let items = rows.map((r) => formatSiteRow(r, catMap.get(r.id) || []));
    if (category && category !== "all") items = items.filter((i) => i.categories.includes(category));
    if (q) items = items.filter((i) => scoreSiteSearch(i, q) > 0);
    items = items.slice(0, limit);

    return sendJson(
      res,
      200,
      {
        source: "praveenuxui.online",
        count: items.length,
        rateLimit: {
          limit: authCtx.token.rate_limit_per_min,
          remaining: Number(authCtx.headers["X-RateLimit-Remaining"]),
        },
        items: items.map((s) => ({
          id: s.id,
          slug: s.slug,
          title: s.title,
          url: s.url,
          description: s.description,
          categories: s.categories,
          featured: s.featured,
          viewsCount: s.viewsCount,
          savesCount: s.savesCount,
          colorPalette: s.colorPalette,
          techStack: s.techStack,
          fonts: s.fonts,
        })),
      },
      authCtx.headers,
    );
  }

  // ================= ADMIN OVERVIEW, USERS, ROLES & AUDIT LOGS =================
  if (pathname === "/api/admin/overview" && method === "GET") {
    const actor = requirePermission(req, res, "sites:moderate");
    if (!actor) return;
    const siteStats = db
      .prepare(
        `SELECT
           COUNT(*) as totalSites,
           SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) as publishedSites,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pendingSites,
           SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) as draftSites,
           SUM(CASE WHEN is_featured = 1 THEN 1 ELSE 0 END) as featuredSites,
           COALESCE(SUM(views_count), 0) as totalViews,
           COALESCE(SUM(saves_count), 0) as totalSaves,
           COALESCE(SUM(clicks_count), 0) as totalClicks
         FROM sites`,
      )
      .get();
    const adStats = db
      .prepare(
        `SELECT COUNT(*) as totalAds, SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as activeAds,
                COALESCE(SUM(impressions), 0) as impressions, COALESCE(SUM(clicks), 0) as clicks
         FROM ads`,
      )
      .get();
    const userStats = db
      .prepare(
        `SELECT COUNT(*) as totalUsers, SUM(CASE WHEN role = 'pro' THEN 1 ELSE 0 END) as proUsers
         FROM users`,
      )
      .get();
    return sendJson(res, 200, {
      sites: siteStats,
      ads: adStats,
      users: userStats,
    });
  }

  if (pathname === "/api/admin/users" && method === "GET") {
    const admin = requirePermission(req, res, "users:manage");
    if (!admin) return;
    const rows = db.prepare("SELECT * FROM users ORDER BY created_at DESC").all();
    return sendJson(res, 200, { users: rows.map(publicUser), assignableRoles: ASSIGNABLE_ROLES });
  }

  const userRoleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
  if (userRoleMatch && method === "PATCH") {
    const admin = requirePermission(req, res, "users:manage");
    if (!admin) return;
    const targetId = decodeURIComponent(userRoleMatch[1]);
    const body = await readBody(req);
    if (!isValidRole(body.role)) {
      return sendError(res, 400, `Invalid role. Must be one of: ${ASSIGNABLE_ROLES.join(", ")}`);
    }
    const existing = db.prepare("SELECT * FROM users WHERE id = ?").get(targetId);
    if (!existing) return sendError(res, 404, "User not found");
    if (existing.id === admin.id && body.role !== "admin") {
      return sendError(res, 400, "Cannot demote your own active admin account.");
    }
    db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(body.role, existing.id);
    logAudit({
      actor: admin,
      action: "user.role_changed",
      targetType: "user",
      targetId: existing.id,
      metadata: { email: existing.email, from: existing.role, to: body.role },
      ip: getClientIp(req),
    });
    const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(existing.id);
    return sendJson(res, 200, { user: publicUser(updated) });
  }

  if (pathname === "/api/admin/audit-logs" && method === "GET") {
    const actor = requirePermission(req, res, "audit:read");
    if (!actor) return;
    const limit = Math.min(200, Math.max(1, Number(urlObj.searchParams.get("limit")) || 50));
    const rows = db.prepare("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?").all(limit);
    return sendJson(res, 200, {
      logs: rows.map((r) => ({
        id: r.id,
        actorEmail: r.actor_email || "system",
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        metadata: safeJsonParse(r.metadata_json, {}),
        ip: r.ip_address,
        createdAt: r.created_at,
      })),
    });
  }

  if (pathname === "/api/admin/export" && method === "GET") {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const categories = getAllCategoriesWithCounts();
    const siteRows = db.prepare("SELECT * FROM sites ORDER BY created_at DESC").all();
    const catMap = getCategoriesForSiteIds(siteRows.map((r) => r.id));
    const sites = siteRows.map((r) => formatSiteRow(r, catMap.get(r.id) || []));
    const ads = db.prepare("SELECT * FROM ads ORDER BY created_at DESC").all();
    const users = db.prepare("SELECT * FROM users ORDER BY created_at DESC").all().map(publicUser);
    return sendJson(
      res,
      200,
      {
        exportedAt: new Date().toISOString(),
        brand: "praveenuxui.online",
        categories,
        sites,
        ads,
        users,
      },
      { "Content-Disposition": 'attachment; filename="praveenuxui-backup.json"' },
    );
  }

  return sendError(res, 404, `Endpoint not found: ${method} ${pathname}`);
}

export async function handleRequest(req, res) {
  try {
    const urlObj = new URL(req.url || "/", `http://${req.headers.host || `localhost:${PORT}`}`);
    if (urlObj.pathname.startsWith("/api/")) {
      await handleApi(req, res, urlObj);
      return;
    }

    // Dynamic SEO endpoints
    if (urlObj.pathname === "/robots.txt") {
      const origin = (process.env.APP_URL || `https://${req.headers.host || "praveenuxui.online"}`).replace(/\/+$/, "");
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nSitemap: ${origin}/sitemap.xml\n`);
      return;
    }

    if (urlObj.pathname === "/sitemap.xml") {
      const origin = (process.env.APP_URL || `https://${req.headers.host || "praveenuxui.online"}`).replace(/\/+$/, "");
      const pubSites = db.prepare("SELECT slug, updated_at, published_at FROM sites WHERE status = 'published'").all();
      const staticPaths = ["/", "/pricing", "/submit", "/assets", "/templates"];
      const urls = [
        ...staticPaths.map((p) => `  <url><loc>${origin}${p}</loc><changefreq>weekly</changefreq></url>`),
        ...pubSites.map((s) => {
          const lastmod = String(s.updated_at || s.published_at || "").slice(0, 10);
          return `  <url><loc>${origin}/sites/${encodeURIComponent(s.slug)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<changefreq>monthly</changefreq></url>`;
        }),
      ];
      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>`);
      return;
    }

    // Production static serving from dist/ with SPA fallback
    if (fs.existsSync(DIST_DIR)) {
      const requested = path.join(DIST_DIR, urlObj.pathname === "/" ? "index.html" : urlObj.pathname);
      if (requested.startsWith(DIST_DIR) && fs.existsSync(requested) && fs.statSync(requested).isFile()) {
        const isAsset = urlObj.pathname.startsWith("/assets/");
        return serveStaticFile(res, requested, isAsset ? "public, max-age=31536000, immutable" : "no-cache");
      }
      const indexFile = path.join(DIST_DIR, "index.html");
      if (fs.existsSync(indexFile)) {
        return serveStaticFile(res, indexFile, "no-cache");
      }
    }

    sendJson(res, 200, {
      service: "praveenuxui.online API",
      hint: "Run `npm run dev:all` in development or `npm run build && npm start` in production.",
    });
  } catch (err) {
    console.error("[api error]", err);
    if (!res.headersSent) sendError(res, err.status || 500, err.message || "Internal server error");
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const server = http.createServer(handleRequest);
  server.listen(PORT, HOST, () => {
    console.log(`[api] praveenuxui.online server listening on http://${HOST}:${PORT}`);
  });
}
