# AffordZip backlog

Newest feedback first.
Move an item to "Done" with the date and commit when it ships.

## Nick's end-user pass (2026-12-09)

### Setup and inputs

- [x] Bring back the "average American" option: a first screen that asks "Use your own numbers" or "Start with an average American household", instead of only personalized.
- [x] The "Estimated take-home" box shows "Enter your income" before any income is typed; hide it, or show a dash, until the user starts typing an income.
- [x] Income fields format only on blur; format live while typing (thousands separators).
- [x] Down payment: allow zero; default to 20%; consider a percent slider (or percent and dollar toggle) if that is the better UX.
- [x] Mortgage rate: people don't know it; prefill from a live source (for example the weekly Freddie Mac PMMS 30-year average), show "as of" date, keep it editable.
- [x] Home type: make it a dropdown.
- [x] Look for other optional inputs that would sharpen results (for example credit score band, HOA, first-time buyer, household size); only add ones that change the numbers.

### Work location

- [x] Nothing appears until Enter or "Set"; show suggestions while typing. Done: ARIA combobox with debounced city (local) and street (Photon via /api/suggest) suggestions.
- [x] It reads as an address field but works like city or ZIP; "K Street, Washington DC" fails. Either accept street addresses (geocode precisely) or label it clearly; prefer accepting addresses. Done: street names with no number resolve through Photon, numbered addresses through the Census Geocoder first.

### Results panel and navigation

- [x] The right panel feels busy; it is unclear where to look first. Establish one focal point (the summary) and demote the rest.
- [x] After finishing setup the summary is not visible right away; land the user on it.
- [x] Compare is hard to discover (Nick only found it late).
- [x] Compare with more than two ZIPs does not fit.
- [x] Clicking the ZIPs tab jumps the scroll position away from the top.

### ZIPs list

- [x] The ZIPs view is cluttered; the expanded full table was the best view but hard to find.
- [x] "All 151 ZIPs shown" wording: prefer "151 results" or just the count.
- [x] The table layout is not the best fit for ZIPs; clean it up.

## Earlier open follow-ups

- [x] Total blocking time: about 1 s of MapLibre work on state links (2026-12-10: basemap held back until rest, no camera flight under the static map, nationwide tiers only for the nation view; lab TBT on a Colorado link about 1.35 s to about 0.3 s; Texas about 1.6 s to about 0.5 s, floor is the first WebGL frame).
- [x] Rent-vs-buy break-even (ZIP card line since c48589d; 2026-12-10 added the summary line, renter investing the monthly gap, assumptions tip linking to the methodology).
- [x] Married-filing-jointly metro tables (shipped in c48589d: Single / Married switch, server-rendered tables, MFJ copy and JSON-LD; hand-checked figures test added).
- [x] Nick to check Realtor.com link-out URLs (2026-12-10: all five test links kept every filter: price, type, beds, baths, HOA, sq ft, age, garage, lot, single story).
- [ ] Longer off-peak commute ranges (needs a Valhalla rerun at concurrency 1-2 with a memory watch; only if wanted).
- [ ] AdSense: waiting on Google review; ad slots stay off until approval.

## Done

- 2026-12-10, all 17 items from Nick's 2026-12-09 pass deployed to affordzip.com (merge 28440ce, follow-ups 6645be9 and the Photon busy retry). Watch: Photon's public instance sheds bursts with 503, now retried once; if suggestions fail often under real traffic, consider self-hosting Photon on the home server.
- 2026-12-10, setup and inputs (all seven items above): first screen asks own numbers or average household (Census ACS 2020-2024 median income, `src/services/averageHousehold.ts`); take-home shows a dash until an income is typed; dollar fields group thousands live with the caret kept; down payment is a percent slider (0 to 50, default 20) or cash on hand; mortgage rate prefills from the weekly Freddie Mac average through `/api/mortgage-rate` with a bundled fallback (`npm run fetch-rate`, run by deploy.sh); listing search home type is a dropdown; HOA dues and loan term sit under More options in the guided setup. Rejected: credit score band, first-time buyer, household size (no data behind a number we could defend).
