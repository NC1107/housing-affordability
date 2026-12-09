# Build plan: AffordZip demand test (v2 plan, days 1-14)

Goal: put the income-first affordability map live on affordzip.com with no paid APIs, no license-gray data, SEO-crawlable pages and shareable links, so the day-60 gate can be measured.

## Technical decisions

- **Framework: Astro with the existing React app as an island.**
  Metro, methodology and about pages must ship as static HTML for search engines, which a Vite SPA cannot do without a custom prerenderer.
  Astro keeps the React components as they are and deploys as static files to Cloudflare Pages.
- **Data: public-domain sources only.**
  Census ACS 5-year at ZCTA level (median home value B25077, median gross rent B25064, median household income B19013) replaces Zillow ZHVI/ZORI.
  FHFA annual ZIP5 house price index brings ACS home values forward to the current year, because ACS values lag the market by about two years.
  AEI land data is removed.
- **Basemap: OpenFreeMap vector tiles with MapLibre GL.**
  Free, no API key, commercial use allowed, so there is no tile-server policy problem and no key in the bundle.
  Self-hosted PMTiles on R2 stays an option if OpenFreeMap ever becomes unreliable.
- **No Geoapify.**
  Work location is entered as a ZIP code or picked on the map, using the existing ZIP centroids.
  Commute zones come from isochrones precomputed per ZIP by a Valhalla batch job on the home server and served as static files (milestone 4).
- **Take-home pay.**
  A pure TypeScript module computes 2026 federal income tax, FICA and state income tax from income, filing status and state, so the budget starts from take-home pay instead of gross.
- **Privacy.**
  No user input is stored or logged; share links carry only state, metro or ZIP, an income band and toggles, never exact income or an address.

## Milestones

1. **Data pipeline** (parallel): `scripts/fetch-housing-data.ts` rewritten for ACS plus FHFA, same `HousingDataEntry` shape, per-source vintage in `DataMeta`.
2. **Take-home pay module** (parallel): `src/services/tax/` with 2026 federal, FICA and all 50 states plus DC, fully unit tested, cited sources per state.
3. **Astro migration** (parallel): Astro app hosting the React tool, URL-state share links, methodology, sources, about, privacy and terms pages, disclaimers, Plausible-ready analytics slot.
4. **Map and commute** (after 3, done): MapLibre with OpenFreeMap, Geoapify removed, ZIP-based work location, precomputed free-flow drive times loaded from static per-prefix files, take-home pay wired into the budget.
5. **Metro pages** (after 1-3): the 20 largest metros as static pages with computed findings from the data, sitemap, robots, structured data.
6. **Deploy** (live 2026-12-07): Cloudflare Pages project `affordzip` serves affordzip.com, and www redirects to the apex with a 301.
   Cloudflare Web Analytics runs through the beacon Pages injects.
   Deploy with `npm run deploy` after `npm run precompute-commute`; it needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
   Still open and needing Nick: Search Console verification, and the AdSense application, which his home network's DNS blocker currently prevents.

## Commute precompute

- Valhalla runs on the home server in `npc_projects/affordzip-routing` and is stopped when not in use.
- `thor.source_to_target_algorithm` is `timedistancematrix`, because costmatrix ran out of 36 GB with eight one-to-many requests.
- `service_limits.auto.max_matrix_distance` is 135 km, because unreachable targets otherwise make every search expand to 400 km and the run takes days.
  The search radius is 110 km: the longest 60 minute pair spans 93 km.
- A full US run takes about 2-3 hours at concurrency 8.
- The precompute keeps route times up to 60 minutes, so off-peak drive times are complete up to 40 minutes and rush hour times up to 60 x index / 1.4 minutes.
  An 85 minute run was tried and abandoned: it exhausted the server's memory and stalled.
- Valhalla's routes run about 1.4 times slower than mapping apps' no-traffic times (`RUSH_HOUR_BIAS`), so the app divides route minutes by 1.4 for the off-peak estimate and multiplies that by the Travel Time Index for rush hour.

## Done means

- `npm run build`, `npm test`, lint and Playwright e2e all pass.
- Lighthouse SEO and accessibility at 95 or higher on the home page and a metro page.
- Screenshots at desktop and phone widths reviewed for pixel-level issues.
