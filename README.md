# Amrit Commerce — Farm-Fresh Dairy & Commercial B2B Platform

Production-hardened full-stack e-commerce platform developed by **EVOLIX STUDIO**.

## Quick Start

Requires **Node.js >= 22.5.0** (uses built-in `node:sqlite`, zero external runtime dependencies).

```bash
npm start
```

- **B2C Storefront:** `http://localhost:4000`
- **B2B Commercial Portal:** `http://localhost:4000/#b2b`
- **Super Admin Console:** `http://localhost:4000/#admin` *(first visit prompts one-time Super Admin creation, or set `ADMIN_PASSWORD` in `.env`)*

## Automated Verification

```bash
npm test       # Node API, SQLite, security, Cashfree webhook & RBAC integration tests
npm run test:e2e  # Real Chromium Playwright E2E + 9-viewport responsive checks (320px-1920px)
```

## Documentation Suite

- [PROJECT_AUDIT.md](./PROJECT_AUDIT.md)
- [IMPLEMENTATION_REPORT.md](./IMPLEMENTATION_REPORT.md)
- [UI_UX_VERIFICATION.md](./UI_UX_VERIFICATION.md)
- [SECURITY_AUDIT.md](./SECURITY_AUDIT.md)
- [PLAYWRIGHT_TEST_REPORT.md](./PLAYWRIGHT_TEST_REPORT.md)
- [PERFORMANCE_REPORT.md](./PERFORMANCE_REPORT.md)
- [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)
- [ADMIN_USER_GUIDE.md](./ADMIN_USER_GUIDE.md)
- [PRODUCTION_READINESS_REPORT.md](./PRODUCTION_READINESS_REPORT.md)
