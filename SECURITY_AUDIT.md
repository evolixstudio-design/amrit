# Security Audit Report — Amrit Commerce

## Implemented Controls (Verified)
1. **Zero Hardcoded Credentials:** No default admin passwords exist in source code. Initial setup requires either `ADMIN_PASSWORD` env var or the one-time `/#admin` onboarding form (`POST /api/admin/setup`), which permanently locks (`403`) once the first `super_admin` exists.
2. **Password & Token Security:** `crypto.scryptSync` with 16-byte random salt and `crypto.timingSafeEqual`; HMAC-SHA256 signed session tokens with persisted server secret (`SESSION_SECRET` or `data/.session-secret`).
3. **RBAC & Server-Side Authorization:** Four staff roles (`super_admin`, `manager`, `support`, `warehouse`) enforced on every `/api/admin/*` route via `hasPermission()`.
4. **Rate Limiting & Brute-Force Protection:** Sliding-window `RateLimiter` protects `/api/admin/login` (8 attempts / 15 min), `/api/customer/login`, `/api/orders`, `/api/leads`, and `/api/analytics/event`.
5. **CSRF & Security Headers:** Same-origin `Origin`/`Referer` + `X-Requested-With` verification on API mutations; `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, and `Content-Security-Policy` headers applied on all responses.
6. **SQL Injection & XSS Prevention:** 100% parameterized `node:sqlite` prepared statements; strict HTML escaping (`esc()`) and URL protocol validation (`sanitizeImageUrl()`).
7. **Secure File Uploads:** `validateImageMagicBytes()` inspects binary headers (PNG, JPEG, WebP, GIF only; blocks SVG/HTML/script spoofing) and caps upload size.
8. **Webhook & Payment Integrity:** Cashfree webhook verifies `x-webhook-timestamp` + `x-webhook-signature` with HMAC-SHA256 and deduplicates events in `webhook_events`; server validates all prices, discounts, and FEFO stock before payment creation.
9. **Audit Logging:** Staff logins, setup, product CRUD, inventory batches, order status changes, refunds, CMS edits, and settings updates are recorded in `audit_logs`.
10. **Dependency Hygiene:** Zero external production runtime dependencies (`0` runtime packages to audit/compromise); `playwright-core` is dev-only.
