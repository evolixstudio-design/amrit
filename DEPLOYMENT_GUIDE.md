# Deployment Guide — Amrit Commerce (EVOLIX STUDIO)

## 1. Prerequisites
- **Node.js `>= 22.5.0`** (uses built-in `node:sqlite` `DatabaseSync`; verified on `v26.4.0`).
- Zero external production `npm` dependencies (`npm ci --omit=dev` or `npm install --omit=dev` installs nothing extra).

## 2. Environment Variables (`.env`)
Copy `.env.example` to `.env` and configure:
- `NODE_ENV=production`
- `PORT=4000` (or platform-assigned `PORT`)
- `APP_BASE_URL=https://yourdomain.com`
- `SESSION_SECRET=<64-char random hex>`
- `AMRIT_SQLITE_PATH=/persistent-disk/amrit.sqlite`
- `CASHFREE_ENV=sandbox` (switch to `production` only after staging sign-off)
- `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_WEBHOOK_SECRET`
- `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `SHIPROCKET_PICKUP_PIN`
- `ALLOW_SANDBOX_SIMULATOR=false` (MUST remain `false` in production)

## 3. Staging -> Production Rollout
1. **Upload Code:** Deploy `server.js`, `package.json`, `src/`, `data/seed.json`, and `public/` to Render, Railway, Fly.io, or VPS/PM2.
2. **Mount Persistent Disks:** Mount persistent storage to `data/` (for `amrit.sqlite`) and `public/uploads/` (for merchant-uploaded images).
3. **HTTPS & Domain:** Terminate TLS/HTTPS via Nginx, Cloudflare, or platform reverse proxy; set `APP_BASE_URL` to the HTTPS origin.
4. **Initial Super Admin:** Open `https://yourdomain.com/#admin` and complete the one-time Super Admin onboarding (or pre-seed via `ADMIN_PASSWORD` env var).
5. **Configure Webhooks:** Set Cashfree PG Webhook URL to `https://yourdomain.com/api/webhooks/cashfree` (enable `PAYMENT_SUCCESS_WEBHOOK` and `PAYMENT_FAILED_WEBHOOK`).
6. **Health Check:** Point uptime monitoring to `GET /api/health` (returns `{ ok: true }`).

## 4. Backup, Restoration & Rollback
- **Automated Backup:** Schedule `GET /api/admin/backup` (or snapshot `data/amrit.sqlite` via `sqlite3 .backup` / cron) daily.
- **Restore:** Restore `amrit.sqlite` on disk, or use **Admin -> Administration -> Backup** to restore CMS & coupons JSON.
- **Rollback:** Keep previous release artifact + `backups/pre-hardening-*`; revert code and restart Node process while preserving `amrit.sqlite`.
