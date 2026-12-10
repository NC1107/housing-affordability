# AffordZip backlog

Newest feedback first.
Move an item to "Done" with the date and commit when it ships.

## Nick's end-user pass (2026-12-09)

### Setup and inputs

- [ ] Bring back the "average American" option: a first screen that asks "Use your own numbers" or "Start with an average American household", instead of only personalized.
- [ ] The "Estimated take-home" box shows "Enter your income" before any income is typed; hide it, or show a dash, until the user starts typing an income.
- [ ] Income fields format only on blur; format live while typing (thousands separators).
- [ ] Down payment: allow zero; default to 20%; consider a percent slider (or percent and dollar toggle) if that is the better UX.
- [ ] Mortgage rate: people don't know it; prefill from a live source (for example the weekly Freddie Mac PMMS 30-year average), show "as of" date, keep it editable.
- [ ] Home type: make it a dropdown.
- [ ] Look for other optional inputs that would sharpen results (for example credit score band, HOA, first-time buyer, household size); only add ones that change the numbers.

### Work location

- [ ] Nothing appears until Enter or "Set"; show suggestions while typing.
- [ ] It reads as an address field but works like city or ZIP; "K Street, Washington DC" fails. Either accept street addresses (geocode precisely) or label it clearly; prefer accepting addresses.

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

- [ ] Total blocking time: about 1 s of MapLibre work on state links.
- [ ] Rent-vs-buy break-even.
- [ ] Married-filing-jointly metro tables.
- [ ] Nick to check Realtor.com link-out URLs.
- [ ] Longer off-peak commute ranges (needs a Valhalla rerun at concurrency 1-2 with a memory watch; only if wanted).
- [ ] AdSense: waiting on Google review; ad slots stay off until approval.

## Done
