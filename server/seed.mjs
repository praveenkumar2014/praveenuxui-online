import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, hashPassword, inferSiteMetadata, initSchema, ROOT_DIR, slugify, uid } from "./db.mjs";

const CATEGORIES_SEED = [
  { slug: "all", label: "All inspiration", short: "All", icon: "LayoutGrid", heading: "Website Inspiration and Web Design Examples", blurb: "A hand-picked library of the best websites on the internet — curated by praveenuxui.online with landing pages, product sites, portfolios and more." },
  { slug: "websites", label: "Websites", short: null, icon: "Globe", heading: "Website Design Inspiration and Examples", blurb: "Complete marketing sites and landing pages with standout layout, type and motion." },
  { slug: "sections", label: "Sections", short: null, icon: "Rows3", heading: "Website Section Inspiration and Examples", blurb: "Heroes, pricing tables, feature grids and footers you can study block by block." },
  { slug: "interface", label: "Interface", short: null, icon: "PanelsTopLeft", heading: "Interface Design Inspiration and UI Examples", blurb: "Dashboards, editors and product UI with clear hierarchy and dense, calm layouts." },
  { slug: "branding", label: "Branding", short: null, icon: "Stamp", heading: "Branding Inspiration and Identity Examples", blurb: "Sites where the identity system — type, color and voice — carries the experience." },
  { slug: "og-images", label: "OG Images", short: null, icon: "ImageIcon", heading: "OG Image Inspiration and Social Card Examples", blurb: "Open Graph and social share cards that look sharp in every feed and chat preview." },
  { slug: "agency", label: "Agency", short: null, icon: "Building", heading: "Agency Website Inspiration and Examples", blurb: "Studios and agencies showing off their craft with bold type and confident case studies." },
  { slug: "web-apps", label: "Web Apps", short: null, icon: "AppWindow", heading: "Web App Design Inspiration and Examples", blurb: "Product sites for browser-based tools, from collaborative editors to analytics suites." },
  { slug: "portfolio", label: "Portfolio", short: null, icon: "Briefcase", heading: "Portfolio Website Inspiration and Examples", blurb: "Personal and studio portfolios that put the work first without losing personality." },
  { slug: "ai", label: "Artificial Intelligence", short: "AI", icon: "Sparkles", heading: "AI Website Inspiration and Design Examples", blurb: "Model labs, copilots and generative tools explaining complex products with clarity." },
  { slug: "ecommerce", label: "E-commerce", short: null, icon: "ShoppingBag", heading: "E-commerce Website Inspiration and Examples", blurb: "Storefronts with considered product photography, merchandising and checkout flows." },
  { slug: "marketing", label: "Marketing", short: null, icon: "Megaphone", heading: "Marketing Website Inspiration and Examples", blurb: "Conversion-focused pages for newsletters, campaigns and growth tooling." },
  { slug: "assets", label: "Assets", short: null, icon: "Package", heading: "Design Asset Website Inspiration and Examples", blurb: "Marketplaces and libraries for icons, fonts, mockups, illustrations and UI kits." },
  { slug: "finance", label: "Finance", short: null, icon: "Landmark", heading: "Finance and Fintech Website Inspiration", blurb: "Banks, cards and money tools that make trust and precision feel effortless." },
  { slug: "development-tools", label: "Development Tools", short: "Dev Tools", icon: "CodeXml", heading: "Developer Tool Website Inspiration and Examples", blurb: "Infrastructure, databases and frameworks with crisp docs-first marketing." },
  { slug: "design-tools", label: "Design Tools", short: null, icon: "PenTool", heading: "Design Tool Website Inspiration and Examples", blurb: "Canvas apps, prototyping and motion tools selling creativity to creatives." },
  { slug: "productivity", label: "Productivity", short: null, icon: "ListChecks", heading: "Productivity App Website Inspiration", blurb: "Calendars, notes, task managers and launchers that sell focus and speed." },
  { slug: "mobile-apps", label: "Mobile Apps", short: null, icon: "Smartphone", heading: "Mobile App Website Inspiration and Examples", blurb: "App landing pages with device mockups, App Store badges and tight storytelling." },
  { slug: "tech", label: "Tech", short: null, icon: "Cpu", heading: "Tech Website Inspiration and Design Examples", blurb: "Hardware and deep-tech companies presenting products with precision." },
  { slug: "desktop-apps", label: "Desktop Apps", short: null, icon: "Monitor", heading: "Desktop App Website Inspiration and Examples", blurb: "Native Mac and Windows apps with keyboard-first, craft-obsessed marketing sites." },
  { slug: "web3", label: "Web3", short: null, icon: "Blocks", heading: "Web3 and Crypto Website Inspiration", blurb: "Protocols, wallets and onchain apps that ditch the hype for clean product design." },
  { slug: "education", label: "Education", short: null, icon: "GraduationCap", heading: "Education Website Inspiration and Examples", blurb: "Learning platforms and courses that make getting started feel inviting." },
  { slug: "catalog", label: "Catalog", short: null, icon: "BookOpen", heading: "Catalog Website Inspiration and Examples", blurb: "Product catalogs and collections with editorial layouts and generous whitespace." },
];

export function seedDatabase({ reset = false } = {}) {
  initSchema();

  if (reset) {
    db.exec(`
      DELETE FROM analytics_events;
      DELETE FROM billing_sessions;
      DELETE FROM agent_tokens;
      DELETE FROM collection_items;
      DELETE FROM collections;
      DELETE FROM saved_sites;
      DELETE FROM site_categories;
      DELETE FROM sites;
      DELETE FROM categories;
      DELETE FROM ads;
      DELETE FROM sessions;
      DELETE FROM users;
    `);
  }

  // 1. Categories
  const insertCat = db.prepare(`
    INSERT INTO categories (slug, label, short, icon, heading, blurb, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      label = excluded.label,
      short = excluded.short,
      icon = excluded.icon,
      heading = excluded.heading,
      blurb = excluded.blurb,
      sort_order = excluded.sort_order
  `);
  CATEGORIES_SEED.forEach((c, idx) => {
    insertCat.run(c.slug, c.label, c.short, c.icon, c.heading, c.blurb, idx);
  });

  // 2. Users (demo accounts only when DEMO_MODE=true or non-production; supports ADMIN_EMAIL/ADMIN_PASSWORD env in prod)
  const upsertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, email, name, password_hash, role, subscription_status, avatar_url)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const demoMode = process.env.DEMO_MODE === "true" || process.env.NODE_ENV !== "production";
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    upsertUser.run("usr_admin", process.env.ADMIN_EMAIL.toLowerCase(), "Admin", hashPassword(process.env.ADMIN_PASSWORD), "admin", "active", "/brand-logo.png");
  } else if (demoMode) {
    upsertUser.run("usr_admin", "admin@praveenuxui.online", "Praveen (Admin)", hashPassword("admin1234"), "admin", "active", "/brand-logo.png");
  }
  if (demoMode) {
    upsertUser.run("usr_pro", "pro@praveenuxui.online", "Aarav Mehta (Pro)", hashPassword("pro1234"), "pro", "active", null);
    upsertUser.run("usr_mod", "mod@praveenuxui.online", "Riya Kapoor (Mod)", hashPassword("mod1234"), "moderator", "active", null);
    upsertUser.run("usr_sponsor", "sponsor@praveenuxui.online", "Northwind Sponsor", hashPassword("sponsor1234"), "sponsor", "active", null);
    upsertUser.run("usr_demo", "demo@praveenuxui.online", "Maya Lin", hashPassword("demo1234"), "user", "free", null);
  }

  // 3. Sites (only seed if empty or reset)
  const siteCount = db.prepare("SELECT COUNT(*) as count FROM sites").get().count;
  if (siteCount === 0 || reset) {
    const rawPath = path.join(ROOT_DIR, "src/data/inspirations.json");
    const rawEntries = JSON.parse(fs.readFileSync(rawPath, "utf8"));
    const screenshotsDir = path.join(ROOT_DIR, "src/assets/screenshots");
    const existingShots = new Set(
      fs.existsSync(screenshotsDir)
        ? fs.readdirSync(screenshotsDir).filter((f) => /\.(webp|avif|png|jpe?g)$/i.test(f)).map((f) => f.replace(/\.[^.]+$/, ""))
        : [],
    );

    const insertSite = db.prepare(`
      INSERT OR IGNORE INTO sites (
        id, slug, title, url, description, thumbnail_url, preview_json,
        color_palette_json, tech_stack_json, fonts_json,
        is_featured, views_count, saves_count, clicks_count, status, created_at, published_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)
    `);
    const insertSiteCat = db.prepare(`INSERT OR IGNORE INTO site_categories (site_id, category_slug) VALUES (?, ?)`);

    const validCats = new Set(CATEGORIES_SEED.map((c) => c.slug));
    for (const entry of rawEntries) {
      if (!entry?.id || !entry?.title || !entry?.liveUrl) continue;
      const cats = (entry.categories || []).filter((c) => validCats.has(c));
      const meta = inferSiteMetadata(entry.liveUrl, cats, entry.preview || null);
      const basePop = Number(entry.popularity) || 5000;
      const viewsCount = Math.round(basePop * 0.85);
      const savesCount = Math.max(4, Math.round(basePop / 380));
      const clicksCount = Math.max(12, Math.round(basePop / 95));
      const thumbUrl = entry.imageUrl || (existingShots.has(entry.id) ? `/api/media/screenshots/${entry.id}.webp` : null);
      const addedIso = `${entry.addedAt || "2025-11-01"}T10:00:00.000Z`;

      insertSite.run(
        entry.id,
        slugify(entry.id),
        entry.title,
        entry.liveUrl,
        entry.description || "",
        thumbUrl,
        entry.preview ? JSON.stringify(entry.preview) : null,
        JSON.stringify(meta.colorPalette),
        JSON.stringify(meta.techStack),
        JSON.stringify(meta.fonts),
        entry.featured ? 1 : 0,
        viewsCount,
        savesCount,
        clicksCount,
        addedIso,
        addedIso,
      );

      for (const c of cats) insertSiteCat.run(entry.id, c);
    }

    // Add 2 sample pending submissions so the Admin moderation queue immediately showcases the workflow
    const demoUserExists = !!db.prepare("SELECT 1 FROM users WHERE id = 'usr_demo'").get();
    const submittedBy = demoUserExists ? "usr_demo" : null;
    const insertPending = db.prepare(`
      INSERT OR IGNORE INTO sites (
        id, slug, title, url, description, thumbnail_url, preview_json,
        color_palette_json, tech_stack_json, fonts_json,
        is_featured, views_count, saves_count, clicks_count, status, submitted_by
      ) VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, 0, 0, 0, 'pending', ?)
    `);
    insertPending.run(
      "sub_atlas-notes",
      "atlas-notes",
      "Atlas Notes",
      "https://atlasnotes.example.com",
      "Minimalist spatial knowledge base built for independent researchers and product designers.",
      JSON.stringify({ layout: "product", bg: "#0d0f14", fg: "#f4f6fb", accent: "#60a5fa", headline: "Think on an\ninfinite canvas", sub: "Spatial notes synced across devices.", logo: "square", ui: "list" }),
      JSON.stringify(["#0D0F14", "#F4F6FB", "#60A5FA", "#181C24", "#29303D"]),
      JSON.stringify(["Next.js", "TypeScript", "Tailwind CSS"]),
      JSON.stringify(["Inter", "Geist Mono"]),
      submittedBy,
    );
    insertSiteCat.run("sub_atlas-notes", "websites");
    insertSiteCat.run("sub_atlas-notes", "productivity");

    insertPending.run(
      "sub_foundry-mono",
      "foundry-mono",
      "Foundry Mono",
      "https://foundrymono.example.com",
      "Independent digital type foundry showcasing variable monospace families with live specimen testers.",
      JSON.stringify({ layout: "centered", bg: "#f5f4f0", fg: "#111111", accent: "#e11d48", headline: "Precision type\nfor modern interfaces", sub: "Variable monospace fonts built for code and UI.", logo: "diamond", ui: "terminal" }),
      JSON.stringify(["#F5F4F0", "#111111", "#E11D48", "#E6E4DE", "#C9C6BC"]),
      JSON.stringify(["WebGL / GSAP", "Framer Motion"]),
      JSON.stringify(["Foundry Mono", "Inter"]),
      submittedBy,
    );
    insertSiteCat.run("sub_foundry-mono", "websites");
    insertSiteCat.run("sub_foundry-mono", "assets");
    insertSiteCat.run("sub_foundry-mono", "branding");
  }

  // 4. Ads / Sponsors (idempotent)
  const adCount = db.prepare("SELECT COUNT(*) as count FROM ads").get().count;
  if (adCount === 0 || reset) {
    const insertAd = db.prepare(`
      INSERT INTO ads (id, title, description, cta_label, target_url, badge, sponsor_email, impressions, clicks, is_active, starts_at, ends_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertAd.run(
      "ad_northwind",
      "Northwind UI — 1,400+ components for Figma & Framer",
      "Ship marketing sites faster with auto-layout sections, dark-mode variables and lifetime updates.",
      "Get the kit",
      "https://praveenuxui.online/sponsors/northwind-ui",
      "Ad",
      "sponsor@praveenuxui.online",
      14820,
      492,
      1,
      "2026-01-01T00:00:00.000Z",
      "2028-12-31T23:59:59.000Z",
    );
    insertAd.run(
      "ad_praveen_studio",
      "praveenuxui.online Studio — Product Design & Design Systems",
      "Need a high-converting SaaS website or scalable Figma system? Book a focused 2-week sprint directly with Praveen.",
      "Book a sprint",
      "https://praveenuxui.online",
      "Sponsor",
      "praveen@praveenuxui.online",
      8340,
      361,
      1,
      "2026-01-01T00:00:00.000Z",
      "2028-12-31T23:59:59.000Z",
    );
  }

  // 5. Sample saved sites + collection for seeded demo users (only if those users exist)
  const hasAdmin = !!db.prepare("SELECT 1 FROM users WHERE id = 'usr_admin'").get();
  const hasPro = !!db.prepare("SELECT 1 FROM users WHERE id = 'usr_pro'").get();
  const colCount = db.prepare("SELECT COUNT(*) as count FROM collections").get().count;
  if ((colCount === 0 || reset) && (hasAdmin || hasPro)) {
    const insertSaved = db.prepare("INSERT OR IGNORE INTO saved_sites (user_id, site_id) VALUES (?, ?)");
    ["linear", "vercel", "raycast", "cursor", "stripe"].forEach((id) => {
      if (db.prepare("SELECT 1 FROM sites WHERE id = ?").get(id)) {
        if (hasAdmin) insertSaved.run("usr_admin", id);
        if (hasPro) insertSaved.run("usr_pro", id);
      }
    });
    if (hasAdmin) {
      const colId = uid("col");
      db.prepare("INSERT INTO collections (id, user_id, name, description, is_public) VALUES (?, ?, ?, ?, ?)").run(
        colId,
        "usr_admin",
        "Dark SaaS References",
        "High-contrast developer & AI product sites with crisp hairline borders.",
        1,
      );
      ["linear", "vercel", "raycast", "cursor"].forEach((id) => {
        if (db.prepare("SELECT 1 FROM sites WHERE id = ?").get(id)) {
          db.prepare("INSERT OR IGNORE INTO collection_items (collection_id, site_id) VALUES (?, ?)").run(colId, id);
        }
      });
    }
  }

  return {
    categories: db.prepare("SELECT COUNT(*) as c FROM categories").get().c,
    sites: db.prepare("SELECT COUNT(*) as c FROM sites").get().c,
    ads: db.prepare("SELECT COUNT(*) as c FROM ads").get().c,
    users: db.prepare("SELECT COUNT(*) as c FROM users").get().c,
  };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const reset = process.argv.includes("--reset");
  const stats = seedDatabase({ reset });
  console.log(`[db] Seeded (${reset ? "reset" : "ensure"}):`, stats);
}
