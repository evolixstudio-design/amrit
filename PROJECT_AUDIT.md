# Project Audit — Amrit Commerce (EVOLIX STUDIO)

**Audit Date:** 2026-11-26  
**Target Workspace:** `d:\amrit`  
**Backup Created:** `backups/pre-hardening-20261126-200702`

## 1. Initial State Findings

1. **Source Baseline (`Amrit_V7.1.html` & v1 Prototype)**
   - Original drop was a `5,203.8 KB` monolithic HTML file containing 69 inline base64 WebP images and a `671 KB` base64 farm-story iframe.
   - Storefront v1 (`db.json`) lacked relational SQLite constraints, FEFO batch inventory, transactional stock locking, RBAC staff roles, and real payment/logistics integrations.
   - Admin v1 used a default hardcoded password (`amrit@2026`) and lacked inventory batch/expiry tracking, conversion funnel analytics, B2B pipeline stages, Website CMS, and backup/restore.

2. **Identified Gaps & Bugs Fixed During Audit**
   - **Hardcoded Credentials:** Removed default hardcoded credentials in favor of `ADMIN_PASSWORD` env seeding or permanent-locking one-time `/#admin` onboarding (`POST /api/admin/setup`).
   - **Payment Classification Bug:** `paymentMethod.toLowerCase().includes('cash')` matched `"Prepaid (Cashfree)"` as COD; fixed to match `'cash on delivery'` / `'cod'` only.
   - **Admin Pagination Discovery Bug:** Newly created products had `sort_order = 50` and appeared on Page 2; updated Admin product listing to sort newest-first (`created_at DESC`).
   - **Tablet Viewport Overflow (`768px`):** Desktop nav links did not collapse until `760px`, causing horizontal overflow at `768px`; updated drawer collapse breakpoint to `1100px` and 2-column grid to `820px`.
   - **Farm Animation Defects:** `farm-story.html` had a `67s` timeline with playback controls, `.actor` `z-index` (`5`) lower than `.ground` (`6`), and a mismatched element ID (`skyWeather` vs `weather`). Rebuilt to a clean `10s` automatic loop with no controls, `z-index: 7`, and zero console errors.
   - **Fake Reviews & Demo Disclaimers:** Removed fabricated review counts and demo notices; added genuine `product_reviews` table.
