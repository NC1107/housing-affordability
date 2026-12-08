# AffordZip

<!-- social-badges:start -->
[![Discord](https://img.shields.io/badge/Discord-5865F2?logo=discord&logoColor=white)](https://discord.gg/jUMuSxGf6q)
[![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)](https://github.com/NC1107)
[![Patreon](https://img.shields.io/badge/Patreon-F96854?logo=patreon&logoColor=white)](https://patreon.com/NPC1107)
<!-- social-badges:end -->

Find affordable homes nationwide based on your income and commute preferences.

**Live:** https://affordzip.com

## Screenshots

### Income-Based Nationwide Search
![Income search interface](docs/screenshots/01-income-search.png)

### Affordability Choropleth Map
![Nationwide affordability results](docs/screenshots/02-nationwide-results.png)

## Features

**Income-Based Search**
- Search affordable housing nationwide based on your annual income
- Interactive state choropleth showing affordability percentages
- Drill down by state to see detailed ZIP-level data
- Color-coded tiers: affordable (within 30% of take-home pay), stretch (above that but within the lender maximum), unaffordable (above the lender maximum)
- Rent mode applies the same tiers to median rent

**Commute Filter**
- Enter a work address, city or ZIP code (addresses are looked up through `functions/api/geocode.ts` and the US Census Geocoder), or click a ZIP on the map, to keep only ZIPs within a typical off-peak drive (10-60 minutes)
- Drive times are precomputed static files (`npm run precompute-commute`), loaded lazily per work ZIP prefix
- Off-peak and rush hour drive times from OpenStreetMap routing and the Urban Mobility Report index, with a choice of which one the commute filter uses

**Affordability Calculator**
- Comprehensive mortgage calculator with customizable parameters
- Down payment percentage or dollar amount input
- Interest rate, loan term, property tax, and insurance settings
- Take-home pay estimate from filing status and state of residence (2026 federal, FICA and state tax)
- Comfortable budget on take-home pay plus a lender maximum from DTI (debt-to-income) ratios on gross income
- Advanced settings for monthly debts, HOA fees, and discretionary spending

**Housing Data**
- 7.5MB bundled static data - no database required
- Median home values by ZIP (Census ACS, brought forward with the FHFA House Price Index)
- Median gross rent and median household income by ZIP (Census ACS 5-year)
- ZIP code boundaries (ZCTA) for all 50 states
- Map tiles from OpenFreeMap (vector, no API key) rendered with MapLibre GL JS
- Built only from public-domain U.S. government data

**Mobile Responsive**
- Optimized for phone and tablet access
- Collapsible sidebar with touch-friendly controls

## Quick Start

Requires Node 22.23.4 or newer (see `.nvmrc`).

```bash
npm install
cp .env.example .env   # optional: analytics slot
npm run dev            # Astro dev server
npm run build          # type check plus static build into dist/
npm run preview        # serve dist/
npm test               # vitest unit tests
npm run test:e2e       # Playwright (builds and previews the site)
```

The site is fully static and deploys to Cloudflare Pages: build command `npm run build`, output directory `dist`.
Set `PUBLIC_ANALYTICS_SRC` and `PUBLIC_ANALYTICS_DOMAIN` at build time to enable an analytics script.
