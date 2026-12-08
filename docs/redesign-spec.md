# AffordZip redesign spec (round 1)

Sources: desktop and mobile UX reviews, three beta-tester personas, an accessibility audit, an adversarial full-stack review, the house-tracker survey and the owner's notes, all from 2026-12-07.
Raw reports live in the session scratchpad under `review/`.

## Principles

- The user's own numbers are sacred: what they type stays exactly as typed, everywhere, including share links.
- One answer first: within seconds a visitor sees "where you stand" in plain words, then can explore.
- Numbers and labels are visible; explanations live behind info icons and a glossary, never as paragraphs in the tool.
- Every claim on the page is defensible to a reporter checking one number.
- The list and table are first-class equivalents of the map for keyboard and screen-reader users.

## A. Correctness and data (blockers first)

1. Down payment is money, not a percent.
   Add "Cash for down payment" in dollars as the source of truth; the percent is derived and displayed.
   Price limits are capped by cash: a price needs down payment plus estimated closing costs (default 3% of price, adjustable in advanced settings) within the cash entered.
   Typing an amount never gets rewritten by later changes to state, rate or tier.
2. Lender maximum uses a 43% back-end debt-to-income limit by default (qualified-mortgage line), front-end limit off by default, both adjustable in advanced settings.
   Copy calls it "Lender max (43% DTI)" with an info icon; the old 28/36 becomes a "conservative" preset.
   When debts do not change the result, the info icon says why.
3. Property tax and insurance are local.
   Property tax: county effective rate from ACS B25103 (median real estate taxes paid) divided by B25077 (median value), with a state fallback, built by the data script and shipped in the housing data.
   Insurance: a state-level average annual premium table with a cited public source (for example NAIC or state insurance department publications); flag Florida, Louisiana, Texas and California as high-variance in the info text.
   Metro pages and ZIP payments use the local figures and print the assumptions used.
4. Spending-cushion tiers are inverted: affordable must keep the larger cushion and stretch the smaller one, with a test that bands stay ordered.
5. Share links and URL state never crash: validate every param against the tax rules table, add a React error boundary that renders a friendly reset, and label Puerto Rico tax as not modeled.
6. Share links carry the user's numbers: income rounded to $1,000 (not $5,000), cash rounded to $1,000, current rent rounded to $50, and the commute filter; the copy confirmation says exactly what the link contains.
7. Counts agree: the reachable count, summary count and table count come from one selector, and labels say "with data" where that matters.
8. Data quality: drop or flag ZIP values whose ACS margin of error exceeds 30% of the estimate or whose population is tiny, never pick flagged ZIPs as "cheapest" anywhere, and show top-coded values as "$3,500+".
9. Rents are brought forward with the BLS CPI rent of primary residence index (public domain) the same way values use FHFA, with the method on the methodology page.
10. Dates render in the visitor's local date, not UTC.
11. Drive-time copy: "Estimated drive time" with an info icon explaining OpenStreetMap routing and that times run longer than mapping apps' no-traffic estimates and shorter than rush hour; the sources page names the ODbL license for the commute files.
12. Hide or disable the commute input when `data/commute/meta.json` is missing, and add a post-deploy smoke check for a few metros.

## B. New features

1. Rent vs buy: optional "Current rent" input; in a ZIP's detail and the summary show monthly cost to buy (principal and interest, local property tax, insurance, mortgage insurance) against current rent and against the ZIP's median rent.
2. "My current ZIP": optional input; it is pinned as a comparison row in the ZIP list and table.
3. ZIP search box on the main tool to jump to any ZIP.
4. Home search link-outs, in one module (`src/services/listingLinks.ts`) with unit tests and a ZIP-only fallback:
   Zillow, Redfin and Realtor.com searches prefilled with ZIP, max price (default the comfortable price), min beds, min baths and home type (house, townhome, condo, any).
   Text names only, no logos; `target=_blank rel="noopener noreferrer nofollow"`; a one-line "Not affiliated with Zillow, Redfin or Realtor.com" note; filters are sent only on an explicit click and the privacy page discloses it.
   Placement: ZIP detail panel (desktop right column, mobile ZIP sheet) as the primary next step, metro pages per highlighted ZIP, and a row action in the full table.
5. Sponsored local agent slot, empty until sold, rendering nothing when empty:
   Component accepts name, brokerage, license number and license state, optional photo and URL; it is labeled "Sponsored" next to the card, shows the equal housing opportunity statement, and links out with `rel="sponsored noopener"`.
   No lead forms, no user data passed, never changes results, never over the map.
   Placement: bottom of the ZIP detail panel, the "where you stand" summary and metro pages.
   Data comes from a static `src/data/sponsors.json` keyed by state and optional ZIP3, empty for now.
   Sales terms (flat fee, one public rate card, open to any licensee, written contract) are documented in docs/business-plan.md, not in code.

## C. Layout and interaction

Desktop (at least 1100px wide):
- Top bar: logo, a three-step progress control (You, Area, Results) that doubles as onboarding progress, ZIP search, Glossary, theme toggle (one icon button), Share.
- Left column, 320px, "You": income with filing status and state, rent or buy, cash for down payment and rate when buying, current rent, debts, work ZIP and drive time; advanced settings collapsed; a sticky take-home card at the bottom.
- Center: the map fills the remaining width; legend is a collapsed chip bottom-left; notices are a toast under the breadcrumb; no popup over the map, selection fills the right column instead.
- Right column, 360px, "Area": tabs Summary, ZIPs, Compare.
  Summary holds the verdict and three tiles; ZIPs holds the list with tier word plus dot; Compare holds the current ZIP and pinned ZIPs.
  Selecting a ZIP shows the ZIP detail card (numbers, monthly cost, rent vs buy, Search homes, sponsored slot, use as work location).
- Between 768px and 1100px the right column becomes a drawer.

Mobile:
- The map is always the base layer with one bottom sheet with three snap states: peek (one-line verdict), half (tabs You, Areas, Options) and full (table).
- Picking a state or ZIP drops the sheet to peek and flies the map; a ZIP opens a half-height ZIP sheet with a back control.
- Footer links move into an About row inside the sheet; the legend becomes an icon in the map corner.
- Only the sheet handle and header drag the sheet.

Info icons and glossary:
- Port house-tracker's Term and InfoTip pattern: a real button with an accessible name, opens on hover, focus and tap, Esc closes, stays open while hovered, at least 24px target (44px on touch), linked with aria-describedby.
- Glossary data lives in one JSON file; a `/glossary` page renders every definition as indexable text, and each popover links to its entry.
- Visible paragraphs to convert: tax footnote, monthly gross line, PMI hint, lender limit explanation, comfortable rule, stretch, property tax, insurance, HOA, appreciation, data coverage, source line, drive-time note, "based on" note, national-average hints.

Onboarding (skippable, Skip always visible, not shown again after finish or skip, not shown for share links):
1. Income, filing status and state, with take-home updating live.
2. Rent or buy; when buying, cash for down payment and rate with defaults; debts optional; current rent optional.
3. Work ZIP and drive time, optional, with "Skip, show everywhere".
4. Where you stand: take-home per month, comfortable price or rent, lender max, cash needed, share of ZIPs affordable or stretch as a bar, the top three areas for the commute, one "what changes it" line (for example +$10,000 income adds N ZIPs), and actions: See the map, Search homes, Compare areas.
It is a dialog per the accessibility constraints and stores only a finished flag in localStorage.

No placeholder income: the first view shows the national map neutrally with an income prompt, not a silent $47,000.

## D. Accessibility (from the audit, all required)

- Remove `maximum-scale=1, user-scalable=no`.
- Mobile sheet: `inert` when closed; dialog semantics when modal; Esc closes; focus moves in and returns to the trigger.
- Focus management after opening a state and closing a ZIP detail.
- Tier shown by word plus dot everywhere, never color alone; legend swatches get a 1px border; contrast fixes for gray-500 on tinted cards.
- ZIP rows expose a real button or link; one `<main>` landmark; heading order fixed.
- Target sizes 44px on touch for primary controls, 24px minimum elsewhere; footer links padded.
- Reduced motion respected for map fly-to and sheet transitions.
- Result changes announced through the existing polite status region.

## E. Content, SEO and AdSense readiness

- The home page ships about 800 words of server-rendered, genuinely useful guide content below the tool (how the budget is set, how to read the map, what affects affordability), with info-dense headings and no filler.
- `/metro/` with a trailing slash resolves; metro pages are expanded from 20 to the 50 largest metros, each with unique local sections computed from data (cheapest reachable areas, value spread, rent vs buy gap, local tax and insurance assumptions) so pages are not templated near-duplicates.
- Remove ALL-CAPS tracked eyebrows and the redundant "Notable finding" callout; use the 1440px width with a right rail holding Search homes and the sponsor slot.
- `/glossary` page as above.
- Privacy page states that ads may be personalized where consent allows, names Cloudflare Web Analytics, and discloses the link-out filters; the AdSense CSP plan includes the consent-platform hosts and Auto ads stay off the tool page.

## F. Performance

- First view without waiting for maplibre: render the summary, inputs and a static US map image or SVG first, load maplibre and the worker after first paint.
- Split the national housing file into per-state files plus a compact national summary; load a state's file when it is opened or a commute zone needs it.
- Target on a mid phone (4x CPU, slow 4G): LCP under 3 s, total transfer under 500 KB before interaction.

## Out of scope this round

- Live listings data, alerts and accounts.
- Rush-hour traffic data (no licensed source); copy is honest about it instead.
- Local income taxes (city and county) beyond a note in the info text.
