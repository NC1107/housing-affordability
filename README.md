# Housing Affordability Tool

<!-- social-badges:start -->
[![Discord](https://img.shields.io/badge/Discord-5865F2?logo=discord&logoColor=white)](https://discord.gg/jUMuSxGf6q)
[![GitHub](https://img.shields.io/badge/GitHub-181717?logo=github&logoColor=white)](https://github.com/NC1107)
[![Patreon](https://img.shields.io/badge/Patreon-F96854?logo=patreon&logoColor=white)](https://patreon.com/NPC1107)
<!-- social-badges:end -->

Find affordable homes nationwide based on your income and commute preferences.

**Live Demo:** https://nc1107.github.io/housing-affordability/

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
- Color-coded affordability tiers (green = affordable, yellow = stretch, red = unaffordable)

**Commute-Based Search**
- Enter a work address to see housing within your commute zone
- Support for driving and public transit modes
- Adjustable travel time (5-60 minutes)
- Isochrone visualization showing reachable areas

**Affordability Calculator**
- Comprehensive mortgage calculator with customizable parameters
- Down payment percentage or dollar amount input
- Interest rate, loan term, property tax, and insurance settings
- DTI (debt-to-income) ratio calculations for lender approval
- Advanced settings for monthly debts, HOA fees, and discretionary spending

**Housing Data**
- Bundled static data - no database required
- Median home values by ZIP (Census ACS, brought forward with the FHFA House Price Index)
- Median gross rent and median household income by ZIP (Census ACS 5-year)
- ZIP code boundaries (ZCTA) for all 50 states
- Built only from public-domain U.S. government data

**Mobile Responsive**
- Optimized for phone and tablet access
- Collapsible sidebar with touch-friendly controls
- Works offline (except address search)

## Quick Start

1. Clone the repository
   ```bash
   git clone https://github.com/NC1107/housing-affordability.git
   cd housing-affordability
   ```

2. Install dependencies
   ```bash
   npm install
   ```

3. (Optional) Set up Geoapify API key for address search
   ```bash
   cp .env.example .env
   # Add your API key to .env
   ```
   Note: Income-based search works 100% without an API key

4. Run development server
   ```bash
   npm run dev
   ```

5. Open http://localhost:5173

## Tech Stack

- React 18 + Vite 6 + TypeScript 5
- Tailwind CSS 4
- Leaflet 1.9 + React Leaflet 4
- Turf.js for geospatial operations
- APIs: Geoapify (geocoding, isochrones), Census Bureau (ZIP boundaries)

## Data Sources

| Source | Data | Updated |
|--------|------|---------|
| Census ACS 5-year | Median home value, gross rent, household income by ZIP | Annual |
| FHFA House Price Index | Annual ZIP5 index used to adjust ACS home values to the latest year | Annual |
| Census ZCTA relationship files | State and place name per ZIP | Decennial |
| Census Gazetteer | ZIP code centroids (lat/lon) | Decennial |
| Census TIGER/Line | ZIP (ZCTA) boundaries GeoJSON | Annual |

## Deployment

This app is configured for GitHub Pages deployment.

**Build and preview locally:**
```bash
npm run build
npx vite preview
```

The `vite.config.ts` uses conditional base paths:
- Development: `base: '/'` (localhost:5173)
- Production: `base: '/housing-affordability/'` (GitHub Pages)

GitHub Actions automatically builds and deploys on push to `main` branch.

## Updating Housing Data

Refresh housing data with the latest Census and FHFA releases:

```bash
npm run fetch-data
```

This downloads and processes:
- Latest Census ACS 5-year tables B25077, B25064 and B19013 for every ZCTA (set `CENSUS_API_KEY` to use the Census Data API instead of the keyless summary files)
- FHFA annual five-digit ZIP house price index, used to scale ACS home values from the survey midpoint year to the latest index year
- Census ZIP code centroids
- Generates optimized JSON bundles in `public/data/`

## API Usage

**Geoapify free tier:** 3,000 credits/day

Isochrone cost: approximately `minutes / 5` credits
- 15 min = ~3 credits
- 30 min = ~6 credits
- 60 min = ~12 credits

Income-based search uses zero API credits - only address search requires the API.

## Development

```bash
npm install          # Install dependencies
npm run dev          # Start dev server
npm run build        # Build for production
npm run preview      # Preview production build
```

## License

[PolyForm Noncommercial 1.0.0](LICENSE).

Free for noncommercial use: personal, hobby, educational, research, nonprofit, and all that.
You can fork it, change it and redistribute it, you just can't sell it or use it commercially without asking first.
If you want to use it commercially, open an issue and ask.

Contributions are welcome. By submitting a pull request you agree that your changes are released under this same license.

## Data Credits

- [US Census Bureau ACS](https://www.census.gov/programs-surveys/acs) - median home value, rent and household income
- [FHFA House Price Index](https://www.fhfa.gov/data/hpi/datasets) - ZIP-level price trends
- [US Census Bureau](https://www.census.gov/geographies/mapping-files.html) - ZIP boundaries and centroids
- [Geoapify](https://www.geoapify.com/) - Geocoding and isochrone generation
