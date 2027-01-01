# praveenuxui.online — Full-Stack Website Inspiration Platform

A full-stack web design inspiration platform upgraded from the local-first Siteseen gallery into a production-ready application with a real relational database, REST API, authentication, guest-to-user bookmark sync, site submissions & admin moderation CMS, Stripe-ready billing sandbox, dynamic rotating sponsor ads, server-side search, individual site detail pages, and authenticated AI Agent / MCP API keys.

## Quick Start

```bash
npm install
npm run db:reset     # (optional) seed/reset db/siteseen.sqlite
npm run dev:all      # runs API (:3001) + Vite (:5173) together
```

Or run separately:

```bash
npm run server       # API server on http://127.0.0.1:3001
npm run dev          # Vite dev server on http://localhost:5173 (proxies /api)
```

Production build & single-server start:

```bash
npm run build
npm start            # serves dist/ + /api/* on http://127.0.0.1:3001
```

## Demo Accounts (seeded automatically)

| Role | Email | Password | Access |
| --- | --- | --- | --- |
| **Admin** | `admin@praveenuxui.online` | `admin1234` | Full `/admin` CMS, moderation queue, categories, ads, users |
| **Pro** | `pro@praveenuxui.online` | `pro1234` | Unlocked `/assets` & `/templates`, custom moodboards, 120 req/min API |
| **User** | `demo@praveenuxui.online` | `demo1234` | Cloud bookmarks, submissions, 60 req/min API |

> Quick one-click demo buttons are also built right into the **Sign in** modal.

## Backend Architecture

- **Database (Zero-config local + Production SQL):**
  - Local runtime uses **Node 24 built-in `node:sqlite`** (`db/siteseen.sqlite`) with WAL mode, foreign keys, and automatic seeding on startup (83 published sites, 2 pending submissions, 23 categories, 2 rotating sponsor banners, 3 demo users).
  - Production PostgreSQL / Supabase schema is provided in [`db/schema.sql`](db/schema.sql) including `tsvector` full-text search indexes, trigram matching, and all relational tables (`sites`, `categories`, `site_categories`, `users`, `sessions`, `saved_sites`, `collections`, `collection_items`, `ads`, `agent_tokens`, `billing_sessions`, `analytics_events`).
- **API Server (`server/index.mjs`):**
  - **Sites:** `GET /api/sites`, `GET /api/sites/:idOrSlug`, `POST /api/sites`, `PATCH /api/sites/:id`, `DELETE /api/sites/:id`, `POST /api/sites/:id/capture`
  - **Categories:** `GET /api/categories`, `POST /api/categories`, `DELETE /api/categories/:slug`
  - **Search:** `GET /api/search?q=&limit=8` (server-side ranked full-text + fuzzy search)
  - **Auth:** `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/oauth/:provider`, `POST /api/auth/logout`, `GET /api/auth/me`
  - **Bookmarks & Collections:** `GET /api/saved`, `POST /api/saved/sync`, `POST/DELETE /api/saved/:siteId`, `POST/PATCH/DELETE /api/collections`
  - **Billing:** `POST /api/billing/checkout`, `GET /api/billing/session/:id`, `POST /api/billing/webhook`, `POST /api/billing/cancel`
  - **Ads & Analytics:** `GET /api/ads/active`, `GET/POST/PATCH/DELETE /api/ads`, `POST /api/track/view`, `POST /api/track/click`, `POST /api/track/ad-click`
  - **Agent API & MCP:** `GET/POST /api/agent/tokens`, `DELETE /api/agent/tokens/:id`, `GET /api/v1/agent/sites` (rate-limited Bearer / `X-API-Key` endpoint), `GET /api/v1/agent/mcp`
  - **Admin:** `GET /api/admin/overview`, `GET /api/admin/users`
  - **Media:** `GET /api/media/screenshots/:filename`
- **Screenshot Pipeline (`server/screenshot-worker.mjs`):**
  - Supports existing WebP assets, Playwright headless Chromium capture (when installed), Firecrawl API capture (when `FIRECRAWL_API_KEY` is set), and optional S3/Cloudflare R2 public URL hooks via `.env` (see `.env.example`).

## Frontend Routes

| Route | Purpose |
| --- | --- |
| `/` | Main inspiration gallery with dynamic URL sync (`?category=&sort=&page=&q=`), rotating sponsor banner, server-side pagination & skeletons |
| `/sites/:slug` | Individual detail page with browser preview, copyable color palette swatches, detected tech stack & fonts, live stats, add-to-moodboard, and related sites |
| `/submit` | Public website submission form feeding the Admin moderation queue (`pending`) |
| `/pricing` | Free / Pro / Sponsor tiers wired to `/api/billing/checkout` and sponsor submission |
| `/billing/checkout` | Checkout sandbox firing `/api/billing/webhook` to upgrade `users.role` |
| `/assets` & `/templates` | Pro-gated resource libraries unlocked automatically upon Pro/Admin subscription |
| `/collections` | Synced cloud bookmarks and custom moodboard CRUD |
| `/admin` | Protected CMS dashboard for KPIs, moderation queue, featured toggles, screenshots, categories, sponsor ads, and users |
