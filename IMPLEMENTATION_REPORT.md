# Implementation Report — Amrit Commerce (EVOLIX STUDIO)

## Architecture Overview

- **Runtime:** Node.js `v26.4.0` using built-in `http`, `crypto`, and `node:sqlite` (`DatabaseSync`) with zero external runtime npm dependencies.
- **Database (`src/db.js`):** Relational SQLite (`data/amrit.sqlite`) with WAL mode, foreign keys, versioned `schema_migrations`, and atomic `BEGIN IMMEDIATE` transactions.
- **Backend Modules:**
  - `server.js` — Static file server with ETag/Cache-Control, `/api/health`, `/robots.txt`, `/sitemap.xml`, `/feeds/google-merchant.xml`, security headers, and CSRF check.
  - `src/auth.js` — `scrypt` password hashing, HMAC-SHA256 tokens, and RBAC (`super_admin`, `manager`, `support`, `warehouse`).
  - `src/security.js` — Sliding-window `RateLimiter`, CSRF validation, image magic-byte validation, URL sanitization.
  - `src/integrations/cashfree.js` — Cashfree PG v2023-08-01 order creation, server-side verification, HMAC-SHA256 webhook signature verification, refunds, and gated sandbox simulator.
  - `src/integrations/shiprocket.js` — Token-cached Shiprocket API client with retries, local cold-chain PIN enforcement, live courier serviceability, shipment creation, AWB assignment, and tracking.
  - `src/seo.js` — Dynamic sitemap, robots.txt, Google Merchant Center XML feed, and Meta CAPI helper.
  - `src/routes/public.js` & `src/routes/admin.js` — Full public storefront, checkout, customer account, and 10-module admin APIs.
- **Frontend (`public/`):**
  - Storefront (`index.html`, `styles.css`, `app.js`): Anveshan-inspired B2C cards, separate B2B portal (`#b2b`, `#b2b/:slug`), Gir Cow Ghee flagship spotlight, Blinkit-inspired search/recommendations/PIN checker, mobile swipe PDP gallery, Cashfree checkout, order tracking, and printable invoices.
  - Super Admin (`admin.css`, `admin.js`): Corporate SaaS console with collapsible sidebar, global search, breadcrumbs, date-range filters, notification centre, and all 10 modules (Dashboard, Products, Inventory, Orders, Customers, Analytics, B2B CRM, Marketing, Website CMS, Administration).
  - Farm Animation (`farm-story.html`): 10-second loop (`Empty field -> Ploughing -> Rain -> Growth -> Mature crop -> Two cattle grazing -> Empty field`) with reduced-motion support.
