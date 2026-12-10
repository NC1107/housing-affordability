# AffordZip

Income-first housing affordability map at https://affordzip.com.
Astro 7 static site with React islands, Tailwind v4, MapLibre on OpenFreeMap tiles, and Cloudflare Pages Functions in `functions/`.
Business plan and product decisions: `docs/business-plan.md`, `docs/redesign-spec.md`, `docs/build-plan.md`.

## Commands

Node comes from `~/.local/node24/bin`, so start shells with `export PATH=~/.local/node24/bin:$PATH`.

- `npx tsc --noEmit`, `npm run build` (runs `astro check`), `npm test` (vitest).
- `E2E_PORT=<free port> npx playwright test` for e2e; pick a port no other session uses.
  `/afford` tests also start `scripts/afford-preview.ts` on the e2e port plus 100.
- Gates before any deploy: tsc clean, build clean, unit tests pass, full e2e green twice in a row.
- `npm run deploy` (`scripts/deploy.sh`) needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment; both come from `../.env` and `../CLAUDE.md`.
  It stages the site with `scripts/stage-pages.sh`, deploys branch `main` of Pages project `affordzip`, and runs a live commute smoke check with retries.
  `--dry-run` builds and compiles the functions without uploading.
- Work happens on branch `affordzip-v2`, pushed to `origin` (GitHub, public).

## Data

- Housing data: `npm run fetch-data` (Census ACS, FHFA HPI), metros via `npm run build-metros`, boundaries via `npm run build-zcta`.
- Mortgage rate: `npm run fetch-rate` writes `src/data/mortgageRate.json` from Freddie Mac's weekly PMMS history (no key); `scripts/deploy.sh` runs it before the build.
  The form asks `/api/mortgage-rate` (`functions/api/mortgage-rate.ts`, edge cached six hours) for the latest week and falls back to the bundled file.
  Static pages, metro guides and `/afford` keep the fixed 6.5 percent default on purpose, so their numbers do not move weekly.
- The average household figure in `src/services/averageHousehold.ts` is the ACS national median household income (table B19013); a test fails when the housing data moves to a newer ACS vintage, as the cue to update it.
- Commute times: `npm run precompute-commute` against a Valhalla matrix service on the home server (`npc_projects/affordzip-routing`), stopped when not in use.
  Notes on limits, snapping and run time are in `docs/build-plan.md`.
  Valhalla's default speeds run well above mapping apps' no-traffic times, so smoke reference minutes come from Valhalla itself.

## Things that are easy to get wrong

- Listing links (`src/services/listingLinks.ts`) use only URL parameters copied from searches Nick set up by hand on each site.
  One unknown Redfin parameter makes Redfin drop every filter, so never guess a new one.
- Pages Functions import app code from `src/`; `scripts/stage-pages.sh` copies only the folders they import, so a new import elsewhere must be added there.
- Work location lookups: numbered addresses go to the Census Geocoder (`functions/api/geocode.ts`), streets and as-you-type suggestions to Photon (`functions/api/suggest.ts`, 5 results, cached a day, named User-Agent, debounced client side and only for text that looks like a street).
  Photon forbids nothing about autocomplete but asks for fair use; never switch this to Nominatim, which bans autocomplete.
  Commute data is per ZIP, so a precise address only picks its ZIP (or the nearest one in our data).
- Function responses do not get `public/_headers`; set security and cache headers in code.
- Low-confidence ZIPs stay on the map and list with a flag but are left out of headline counts, judged on the figure of the chosen tenure.
- Do not port listing scraping from other projects (Redfin terms); listings are prefilled link-outs only.
- Ads stay off until AdSense approves the site.
