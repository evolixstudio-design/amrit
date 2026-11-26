# AMRIT COMMERCE — FINAL PRODUCTION HARDENING REPORT

**Prepared by:** EVOLIX STUDIO  
**Target Platform:** Amrit Commerce (`Amrit Dairy & Agro Products` Retail D2C + B2B Wholesale Platform)  
**Runtime Stack:** Node.js (`v26.4.0`), Built-in SQLite (`node:sqlite` with WAL mode & schema migrations), Zero external framework bloat (`http` server + Vanilla SPA + Super Admin Control Centre)  

---

## 1. Executive Summary & Release Verdict

### Final Release Verdict: **CONDITIONAL GO**

All core software engineering, UX refinement, data integrity, admin control centre, delivery rule engine, anti-AI-slop visual polish, 40-second farm animation, API test suite (`6/6` pass), Playwright end-to-end tests (`Tests A–F`), and multi-viewport responsiveness checks (`320px` through `1920px`, `0` horizontal overflow, `0` console/page errors) are implemented and verified.

The release verdict is **CONDITIONAL GO** because external third-party merchant credentials (Cashfree production keys, Shiprocket courier credentials, SMTP/SMS/WhatsApp provider credentials, Meta Pixel/CAPI token, TLS termination via reverse proxy, and merchant legal text review for GSTIN/FSSAI/policies) are environment-specific secrets that must be supplied by the client at deployment time. Live Cashfree transactions and Shiprocket courier dispatches are not claimed as tested in live production mode without real credentials; server reconciliation was verified using `ALLOW_SANDBOX_SIMULATOR=true` and HMAC-SHA256 signed webhook unit tests.

---

## 2. Backup & Safety

- Full pre-refinement snapshot saved at `backups/pre-refinement-20261126-202753/` (`server.js`, `package.json`, `README.md`, `src/`, `data/`, `public/`, `test/`).
- No hardcoded default Super Admin credentials exist anywhere in the codebase; `/api/admin/setup` creates the initial `super_admin` and locks permanently once a staff record exists.

---

## 3. Summary of Major Changes & Defects Fixed

### A. 40-Second Farm Storytelling Animation (`public/farm-story.html`)
- Extended full lifecycle duration from `10s` to `40.0s` (`DURATION = 40.0`) with exact non-overlapping stages:
  - `0–3s`: Empty sunlit field rests quietly.
  - `3–13s`: Farmer and oxen plough smoothly across the full field entering/exiting outside scene bounds.
  - `13–19s`: Storm clouds gather gently and rainfall begins/fades (`svg#rain`).
  - `19–27s`: Rainfall stops and wheat stalks grow gradually from the soil.
  - `27–30s`: Mature wheat sways softly in the breeze.
  - `30–38s`: Cow and calf graze across the field while crops disappear progressively behind them.
  - `38–40s`: Field clears back to its quiet resting state and restarts automatically.
- **Bugs Caught & Fixed During Visual QA:**
  1. Original `#rain` layer used `<canvas id="rain">` while `drawRain()` injected SVG `<line>` markup (`rain.innerHTML = ...`). Converted `#rain` to `<svg id="rain" class="rain">` so rain drops render properly.
  2. Plant SVG nodes referenced missing `#stalk-1/2/3` symbols instead of `#lf-wheat`. Fixed `<use href="#lf-wheat"/>` so all 54 wheat stalks render crisply.
  3. Reduced-motion fallback (`prefers-reduced-motion: reduce`) now sets `t = 28.5` before rendering the static mature wheat frame.
- Implemented `IntersectionObserver` and `visibilitychange` pausing when offscreen/hidden, zero playback controls, zero timeline bar, and zero internal scrollbars.

### B. Anti-AI-Slop UI/UX Polish (`public/styles.css`, `public/app.js`, `public/admin.css`, `public/admin.js`, `public/admin-ops.js`)
- Standardized `.prod-media` cards onto clean white `#ffffff` product backdrops, restrained borders, clean SVG line icons, and consistent typographic hierarchy.
- Removed hardcoded/static business assumptions in storefront headers, footers, checkout receipts, confirmation screen, invoices, and `#contact` page.
- Fixed desktop header horizontal overflow at `1280px` and `1440px` when custom multi-word brand names are saved by tightening desktop `.nav`, `.brand`, `.navlinks`, and `.search-wrap` spacing inside `1240px` `.wrap`.
- Fixed mobile Admin sidebar brand clipping (`text-overflow: ellipsis` on `.sa-logo-text`).

### C. Super Admin Business Control Centre (`public/admin.js`, `public/admin-ops.js`)
- Built complete SaaS Control Centre modeled after Shopify Admin, Stripe Dashboard, and Linear with collapsible sidebar, global search (`orders`, `products`, `leads`, `enquiries`), breadcrumb bar, date range filter (`all`, `7d`, `30d`, `90d`), notification popover, audit logs, and responsive mobile drawer:
  - **Overview:** Revenue, Net Sales, Delivered/Total/Pending/Cancelled orders, AOV, Customer Repeat Rate, Returns, Refunds, B2B Qualified/Quotations, Daily Sales chart, Top-Selling Products, Stock/Expiry Alerts, Revenue by Category & Payment Method.
  - **Commerce:** `Orders`, `Customers`, `Returns`, `Refunds`, `Abandoned carts`.
  - **Catalogue:** `Products`, `Categories`, `Variants`, `Inventory` (FEFO batches & stock movement audit ledger), `Product media`, `A+ content`.
  - **B2B:** `Business enquiries` (with CSV export), `Leads` (`New -> Contacted -> Qualified -> Sample Requested -> Quotation Sent -> Negotiation -> Won / Lost`), `Quotations`, `Distributors`, `Wholesale orders`.
  - **Marketing:** `Coupons`, `Discounts` (Prepaid bonus %), `Campaign banners`, `Customer analytics` (real event funnel & search queries), `Recommendations`.
  - **Website (Live CMS):** `Homepage`, `Header & nav`, `Footer`, `Contact info`, `About us`, `FAQs`, `Policies` (Shipping, Returns, Cancellation, Refund, Privacy, Terms), `SEO`.
  - **Operations:** `Delivery methods`, `Delivery zones`, `Shipping`, `Payments`, `Taxes`, `Warehouses`, `Notifications` (templates & provider settings).
  - **Settings:** `Business profile`, `Staff management`, `Roles & permissions` (RBAC matrix), `Integrations`, `Audit logs`, `Backup & recovery` (JSON snapshot export & CMS/coupon restore).

### D. Backend, Database, & Functional Bugs Fixed
- **Database Migration v2 (`src/db.js`):** Added tables `delivery_methods`, `enquiries`, `return_requests`, `abandoned_carts`, `warehouses`, `distributors`, `wholesale_orders`, `notification_templates`, plus delivery columns on `orders`. Fixed `delivery_methods` seed parameter count so active (`1`) and `dm_shiprocket` (`0`) seed deterministically.
- **Image Upload Path Bug (`src/routes/admin.js:16`):** Fixed `UPLOADS_DIR` from `path.join(__dirname, '..', 'public', 'uploads')` (which wrote into `src/public/uploads`) to `path.join(__dirname, '..', '..', 'public', 'uploads')` so uploaded product photos actually serve at `/uploads/...`.
- **Oversell vs Delivery Weight Validation Ordering (`src/routes/public.js`):** Moved `409` inventory stock check ahead of delivery weight/method rules in `POST /api/orders` so out-of-stock or excessive quantity errors report stock limits accurately.
- **Checkout Draft Loss on Async PIN Quote (`public/app.js`):** Added `saveCheckoutDraft()` and explicit `Check PIN` control + route-level quote hydration so typing in Name/Phone/Address is never cleared when PIN verification re-renders delivery options, and `checkout_start` analytics events are counted once per checkout load rather than on every field re-render.
- **Dairy-Specific Fulfilment & Mixed Cart Rules (`src/delivery.js`):** Enforced PIN serviceability, category restrictions (`Ghee`, `Fresh Dairy`, `Butter & Cream`, `Ritual`), cold-chain vs ambient cart validation, min-order thresholds, max weight, flat/per-kg/handling charges, free-shipping thresholds, cut-off time warnings, daily order capacity, and COD eligibility per delivery method.

---

## 4. Automated Test & Browser Verification Results

### A. Backend API & Security Suite (`npm test` — `test/api.test.js`)
Executed on clean SQLite database via Node.js built-in test runner (`6/6` passed, `0` failed, `0` skipped):
1. `Security headers, health check, SEO routes, and path traversal block` — **PASS** (`nosniff`, `/robots.txt`, `/sitemap.xml`, `/feeds/google-merchant.xml`, traversal protection).
2. `First-time Super Admin setup, permanent setup lock, and RBAC` — **PASS** (first-run setup `201`, repeat setup `403`, unauthenticated admin `401`, `support` role blocked from product creation `403`).
3. `Storefront bootstrap, typo-tolerant search, and cold-chain serviceability` — **PASS** (`11` B2C + `10` B2B seeded items, synonym match `"buttermilk"` -> `Chhas`, PIN `110001` cold-chain rejected, `380015` allowed).
4. `Cashfree checkout, server verification, duplicate webhook idempotency, and oversell guard` — **PASS** (invalid coupon rejected, `409` oversell guard, Cashfree sandbox verify, HMAC-SHA256 webhook success + duplicate deduplication + invalid signature `401`).
5. `Admin upload magic-bytes validation, product/batch/CMS/backup workflows` — **PASS** (fake script PNG rejected `400`, real PNG uploaded `201` and fetched `200 image/png`, backup `.json` exported).
6. `Delivery method rules, mixed chilled/ambient cart enforcement, enquiries anti-spam, and returns` — **PASS** (mixed `Ghee + Paneer` cart blocked on ambient-only method, COD blocked on COD-ineligible method, honeypot silent drop without DB persistence, `ENQ...` CSV export, delivered-order return submission & admin approval).

### B. Playwright Headless Chromium E2E & Multi-Viewport Suite (`npm run test:e2e` — `test/e2e.playwright.js`)
Executed against live HTTP/SQLite server in headless Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`):
- **Test A (Business Profile Live Synchronization):** Updated Brand Name (`Amrit Pure Dairy`), Support Phone (`+91 79 4000 5555`), Registered Office (`24 Dairy Guild House, Bopal, Ahmedabad`) in Admin -> verified immediate reflection in Storefront Header, Footer, and `#contact` page. — **PASS**
- **Test B (Delivery Method Rules & Checkout PIN Verification):** Created `Mumbai Cold Express` (PINs `400001,400002`, ambient `Ghee` only, flat ₹120, min ₹500, no COD) -> verified `Paneer` rejected at `110001` with cold-chain message and `Ghee` at `400001` offered `Mumbai Cold Express`. — **PASS**
- **Test C (Complete Retail Order Flow at 390px Mobile):** Uploaded packshot PNG, created `A2 Cultured Heritage Ghee` (stock `15`, price ₹2,800), browsed `#shop` -> PDP -> Bag -> applied `PURE15` -> Cashfree Sandbox payment -> verified confirmation & `#orders` history -> verified Admin Order `Confirmed`/`Paid`, inventory stock deducted (`15 -> 14`), and Analytics funnel `Purchases = 1`. — **PASS**
- **Test D (B2B Enquiry & RFQ Pipeline):** Submitted B2B enquiry via `#contact` + RFQ on `Sieved Vermicompost` via `#b2b` -> assigned lead owner, updated stage to `Quotation Sent` (₹75,000) in Admin CRM. — **PASS**
- **Test E (40-Second Farm Animation):** Verified `/farm-story.html` `duration === 40`, zero controls/timeline, zero horizontal/vertical overflow, visible wheat stalks, and `prefers-reduced-motion` static frame at `28.5s`. — **PASS**
- **Test F (Mobile Admin Usability at 390px):** Opened mobile drawer (`.sa-mobile-burger`), navigated Orders, opened order management modal cleanly. — **PASS**
- **Multi-Viewport Layout Check (36 Checks across 9 Viewports):** Verified `document.documentElement.scrollWidth <= window.innerWidth` across `#home`, `#shop`, `#contact`, `#admin` at `320px`, `360px`, `390px`, `414px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px`. — **PASS** (`0` console errors, `0` page errors).

### C. Generated Visual QA Screenshots (`screenshots/`)
- Desktop Storefront & Contact: `screenshots/home-1440.png`, `screenshots/storefront-contact-1280.png`, `screenshots/farm-animation-1280.png`
- Tablet & Mobile Storefront: `screenshots/home-768.png`, `screenshots/home-390.png`, `screenshots/home-320.png`, `screenshots/storefront-shop-390.png`, `screenshots/storefront-pdp-390.png`, `screenshots/storefront-cart-390.png`
- Admin Control Centre (Desktop, Tablet, Mobile): `screenshots/admin-dashboard-1280.png`, `screenshots/admin-1440.png`, `screenshots/admin-768.png`, `screenshots/admin-390.png`, `screenshots/admin-sidebar-390.png`, `screenshots/admin-320.png`

---

## 5. Security Checklist Summary
- **CSRF Protection:** Cookie-less token bearer header + `X-Requested-With` / `Origin` check (`src/security.js`).
- **Password Hashing:** Salted `scrypt` (`crypto.scryptSync` with timing-safe equality).
- **Rate Limiting:** Applied on admin login, customer auth, analytics events, B2B RFQ submissions, and Contact Us enquiries (plus silent honeypot trap).
- **File Uploads:** Magic-byte binary inspection (`PNG`, `JPEG`, `WebP`, `GIF` only); spoofed script/SVG payloads rejected with `400`.
- **SQLite Safety:** Parameterized prepared statements (`node:sqlite`), transactional FEFO stock allocation preventing overselling, masked API secrets in dashboard responses.

---

## 6. Deployment & Operations Guide

1. **Install Dependencies:** `npm install` (uses `node:sqlite` built into Node `>= 22.5`; tested on Node `v26.4.0`).
2. **Environment Variables (Production):**
   - `PORT=4000` (or reverse-proxy upstream port)
   - `AMRIT_SQLITE_PATH=./data/amrit.sqlite`
   - `ALLOW_SANDBOX_SIMULATOR=false` in live production
   - `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_WEBHOOK_SECRET`, `CASHFREE_ENV=production` (or set securely via Admin -> `Integrations`)
3. **Start Server:** `node server.js` behind Nginx/Caddy/Cloudflare with HTTPS/TLS enabled.
4. **First-Time Onboarding:**
   - Open `https://<domain>/#admin` immediately after deployment and create the permanent Super Admin account.
   - Update `Business profile` (GSTIN, FSSAI, registered office, support phone, WhatsApp, social URLs) and `Policies`.
   - Configure `Delivery methods` and cold-chain PIN zones before launching paid ads.
