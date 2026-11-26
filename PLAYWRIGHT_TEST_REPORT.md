# Playwright & API Test Report

## 1. Automated API Integration Suite (`npm test` -> `test/api.test.js`)
**Command:** `npm test`  
**Result:** **5 / 5 Passed** (`794ms`–`966ms`, 0 failed, 0 skipped)
- Security headers, `/api/health`, `/robots.txt`, `/sitemap.xml`, `/feeds/google-merchant.xml`, and path-traversal block.
- First-time Super Admin setup, permanent setup lock (`403`), unauthenticated rejection (`401`), and RBAC `support` restriction (`403`).
- Storefront bootstrap (11 B2C + 10 B2B SKUs), synonym search (`buttermilk` -> `Chhas`), and local cold-chain PIN enforcement (`110001` rejected for chilled dairy, `380015` accepted).
- Cashfree sandbox order creation, server verification, invalid coupon handling, overselling guard (`409`), signed webhook verification, duplicate webhook idempotency (`deduplicated: true`), and invalid webhook signature rejection (`401`).
- Spoofed PNG upload rejection (`400`), valid PNG upload (`201`), and full DB backup export (`200`).

## 2. Playwright Real-Chrome E2E Suite (`npm run test:e2e` -> `test/e2e.playwright.js`)
**Browser:** Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`) via `playwright-core`  
**Result:** **PASSED** (0 console errors, 0 page errors)
- Completed first-time Super Admin onboarding at `/#admin` and rendered Dashboard + all 10 admin modules.
- Created & published `A2 Cultured Heritage Ghee` (`₹2,800`, `PURE15`, `15` stock) in Admin.
- Switched to mobile viewport (`390x844`), verified new product on `#shop`, opened PDP gallery, added to bag, applied `PURE15` coupon (`₹2,309` net total), and completed Cashfree Sandbox Simulator checkout (`AM0485504494`).
- Verified order appeared in Customer Order History (`#orders`), Admin Orders table, Admin Inventory deducted (`15 -> 14`), and Customer Behaviour Analytics funnel updated (`5` page views, `2` product views, `1` add to cart, `1` checkout, `1` purchase).
- Verified separate B2B storefront and RFQ submission (`Kisan Agro Distributors`).
- Verified zero horizontal overflow across all 9 viewports (`320px` through `1920px`).
- Verified `farm-story.html` automatic animation loop with no controls and zero scrollbars.

## 3. Evidence Screenshots (`screenshots/`)
- `admin-dashboard-1280.png`, `admin-390.png`, `admin-768.png`, `admin-1440.png`
- `home-320.png`, `home-390.png`, `home-768.png`, `home-1440.png`
- `storefront-shop-390.png`, `storefront-pdp-390.png`, `storefront-cart-390.png`
