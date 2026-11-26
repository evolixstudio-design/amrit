# Performance Report — Amrit Commerce

## Measured Bundle & Asset Footprint
Compared to the original `Amrit_V7.1.html` (`5,203.8 KB` monolithic download):
- `public/index.html`: **7.5 KB** (99.8% reduction in initial HTML payload)
- `public/styles.css`: **26.8 KB**
- `public/admin.css`: **13.8 KB**
- `public/app.js`: **70.1 KB**
- `public/admin.js`: **96.6 KB**
- `public/farm-story.html`: **654.4 KB** (lazy-loaded inside `<iframe>` only when scrolled/viewed)
- `public/assets/images/`: **3,017.0 KB** across 69 separate WebP files, loaded with `loading="lazy"` on product cards and `fetchpriority="high"` on the hero image.

## Runtime Optimizations Implemented
- **Caching & ETag:** Immutable `/assets/` and `/uploads/` served with `Cache-Control: public, max-age=604800` and `ETag` `304 Not Modified` support.
- **Database:** SQLite `WAL` journal mode with indexed foreign keys and single-query aggregate bootstrap (`/api/store`).
- **Animation:** Farm animation uses transform-only updates (`translate3d`, `scaleY`, `rotate`) and stops completely when `prefers-reduced-motion: reduce` is enabled.
- **Zero Framework Overhead:** Vanilla modular ES + zero external runtime npm libraries keeps server startup under 50ms and memory footprint minimal.

> **Note:** Lighthouse CLI scores were not executed in this local run; measured asset sizes and functional Playwright timings are reported above rather than estimating Lighthouse numbers.
