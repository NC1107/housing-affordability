# Business plan: AffordZip, "where can I actually afford to live?"

Status: v2, revised 2026-12-07 after an adversarial review by six agents (skeptic, SEO, monetization, legal, infrastructure, domain).
Not yet launched.

## The pick

A public site that answers: "I earn X, have Y in debts and Z saved. Which ZIP codes can I afford to rent or buy in, and how far is that from work?"
The product is income-first: take-home pay after state and local tax, a debt-to-income (DTI) budget, and a ZIP-level map.
Commute time is a secondary filter, not the headline.

## What changed from v1, and why

- **Repositioned away from commute.**
  Zillow (since June 2024), Apartments.com, Realtor.com and Walk Score already have commute filters on real listings, so "commute + price" is not a gap.
  What portals do not do is turn income, state tax and debts into a budget and show where that budget works.
- **Test demand before building infrastructure.**
  v1 spent 90 days building routing infrastructure with no feedback, the most likely way this project dies.
  v2 ships the existing static app first and sets a kill gate at day 60.
- **Government data first.**
  Zillow's research data is "free for public use" with attribution, but commercial ad-supported use is not stated.
  Census ACS and HUD Fair Market Rents (public domain) become the primary sources; Zillow stays only if Zillow Research confirms commercial use in writing.
- **Precomputed commute zones instead of live routing.**
  Commute zones are computed per ZIP in batch jobs and served as static files, instead of a live Valhalla plus OpenTripPlanner (OTP) service.
- **Fewer, stronger SEO pages.**
  Google's scaled-content policy targets 300 near-identical "metro x income" pages.
  v2 uses about 50 metro pages, each with unique computed findings, and launches 20 first.
- **B2B added.**
  Local sponsorships and paid embeds are the most likely first $1,000, ahead of ads.
- **Lower revenue numbers.**
  The reviewers put v1's traffic forecast 2-3x too high.

## Competitors to beat

- Portals (Zillow, Redfin, Apartments.com, Realtor.com): commute and price filters on listings, but no income, tax or DTI budget.
- Affordability calculators (NerdWallet, SmartAsset, Zillow, Chase): budget only, no "where".
- Cost-of-living and relocation sites (BestPlaces, Niche, AreaVibes, Livability, watchpennies, ShelterScope, zipcostmap, Relocation Genius, SalaryExpert, MoveIndex): city or metro level, mostly no DTI, no per-ZIP map tied to your own numbers.
- Before more building, write a one-page feature matrix against the top 6 with rough traffic estimates.

## Product

Launch scope, mostly existing code:

1. Income, filing status and state to take-home pay; debts and savings to a DTI-bound rent and buy budget.
2. Nationwide ZIP map colored by what you can afford, with drill-down by state.
3. Commute filter from precomputed per-ZIP drive and walk zones (30 and 60 minutes); transit later.
4. Shareable URLs that encode only metro, ZIP and income band, never an exact address or exact income.
5. Methodology, data sources (with refresh dates), about page with a named author, corrections contact.

Later, if the demand gate passes:

- Rent vs buy per ZIP, and "salary needed to live in {ZIP}" pages.
- Transit commute zones for the top metros from monthly r5py/R5 batch runs over GTFS feeds.
- Remote-worker mode: no commute, just where your income goes furthest.
- Embeddable widget with a "powered by" link.

Hard rules (Fair Housing):

- No demographic, crime or school overlays or rankings, and no words like "safe" or "family friendly".
- No ad targeting by ZIP or neighborhood; contextual ads only.

## Architecture

- Cloudflare Pages: static frontend.
- Cloudflare R2 (free egress): housing data split by state, precomputed per-ZIP commute zones, a US PMTiles basemap extract at maxzoom 12-13 (about 3-6 GB, estimated).
- Home server, batch only: a Valhalla build from the US OSM extract to precompute about 130k ZIP isochrones (about one hour, estimated), and monthly R5 transit runs later.
- Home server, live and optional: a small API behind Cloudflare Tunnel for arbitrary-address commute queries, rate-limited and cached on rounded coordinates.
  If it goes down, everything ZIP-level still works.
- Geocoding: US Census Geocoder (free) or ZIP-only input.
- Remove Geoapify entirely; its key currently ships in the browser bundle.
- Optional $5-15/month VPS fallback for the API once traffic justifies it.
- Check the home ISP's terms on servers; Tunnel hides the IP but does not make it compliant.
- Expected cost: about $1-5/month, plus $10-20 with the VPS.

## Legal and compliance (before launch)

- Zillow: email Zillow Research for written permission, or ship without Zillow data.
- AEI land data: ask AEI in writing, or drop it (not core).
- Privacy: compute income, debts and address per request; never store or log them; short retention on Cloudflare and server logs; IP-masked analytics (Plausible or Umami); privacy policy.
- Ads consent: Google-certified CMP for EEA/UK/CH traffic (AdSense's built-in one is free) or non-personalized ads only.
- Finance: "Estimates only, not financial, lending or legal advice. Not a lender or broker." on every result and in the footer.
- Affiliates: FTC disclosure next to each link; neutral "compare lenders" placement; never rank lenders by payout (RESPA Section 8); collect no borrower data or phone numbers ourselves.
- Get a one-hour lawyer review of the affiliate setup before turning it on.
- Attribution: "© OpenStreetMap contributors" with license link, Protomaps, Census, HUD, and Zillow if used; keep a license table for each GTFS feed.
- Entity: start as a sole proprietor with a free EIN and a separate bank account.
  Form a single-member LLC only when signing B2B contracts, turning on mortgage affiliates, or once revenue is steady, and check the state's annual fee first (California's is $800/year minimum).

## Monetization

In the order the money is likely to arrive:

1. **B2B sponsorships and embeds:** a flat "Sponsored" slot on a metro page, ZIP detail panel or results summary for a local lender or realtor ($100-500/month), and hosted embeds for relocation firms, HR relocation teams, local news and apartment communities ($50-300/month).
   Flat fees only, never per lead, to avoid RESPA referral-fee exposure.
   Validate with 20 cold emails once the first metro pages are live.
2. **Affiliates:** mortgage comparison (Credible, LendingTree), renters insurance (Lemonade), moving quotes.
   Payouts in directories are unverified; expect manual review and some rejections until traffic exists.
3. **Display ads:** AdSense first (needs real explanatory text to avoid "low value content" rejection), then Mediavine Journey at 1,000 tier-1 sessions/month, Raptive at 25k pageviews.
   Ezoic is likely closed to new sites (reported 250k-user minimum since February 2026).
   Ads go in the sidebar and below-map results, never over the map.
   Plan on $8-18 RPM at first.
4. **Email capture:** a free emailed affordability report in exchange for an address, feeding a moving and mortgage sequence.
   The v1 $5-9 paid report is dropped.

## Sponsorship terms (local agent slot)

These are the rules for selling the Sponsored local agent slot described in section B5 of the redesign spec.
The slot renders nothing until a contract is signed and the sponsor is added to `src/data/sponsors.json`.
They exist to keep the product on the right side of RESPA Section 8, state license law and the Fair Housing Act.
Have a lawyer review the contract and rate card before the first sale.

- **Flat fee per area and period.**
  The price is one fixed amount for one area (a state, or a ZIP3 inside a state) for one calendar month or quarter.
  It never depends on clicks, leads, contacts, referrals or closings, and it does not rise or fall with them.
  This is the RESPA Section 8 (12 CFR 1024.14(g)) line: a fee for advertising at fair market value, never a payment for referrals.
- **One public rate card.**
  The same price list is published on the site for every area and is the only price list.
  No negotiated discounts, no bundles tied to volume, and no price that varies by the sponsor's expected business.
- **Open to any licensee.**
  Any agent in good standing who holds an active license in the area and meets the content rules below may buy the slot.
  There is one sponsor per area and period, sold first come first served, and a waiting list opens when an area is taken.
  No demographic targeting of any kind (Fair Housing Act Section 3604(c): the publisher is liable too).
- **Written contract with indemnity.**
  Each sale has a signed agreement that states the area, period and fee, requires an active license, and makes the sponsor responsible for the accuracy and legality of their content.
  The sponsor indemnifies AffordZip against claims arising from their content and conduct.
  Either side can end it for cause, with a pro rata refund when AffordZip ends it.
- **Ad copy review.**
  AffordZip reviews every card before it goes live and on every change.
  It rejects unsubstantiated claims, reviews or testimonials the sponsor cannot document (FTC 16 CFR 255 and 465), and any language that states a preference or limitation on a protected class.
  The equal housing opportunity statement is always shown.
- **License disclosures by state.**
  The card must show the agent's name, the brokerage's name, the license number and the license state, and the sponsor must supply whatever else their state requires.
  Examples to check per state: California B&P 10140.6, Texas TREC rule 535.155 with the Information About Brokerage Services notice, New York 19 NYCRR 175.25.
  A lender sponsor would additionally need its NMLS ID, Equal Housing Lender, and Regulation Z 1026.24 compliant APR statements, and lender ads stay apart from site payment figures.
  That is a separate product and not covered by this slot.
- **No per-lead pricing, no lead forms, no data.**
  The card has no form and no field for visitor data, and nothing the visitor typed is passed to the sponsor.
  The only outbound path is a plain link marked `rel="sponsored noopener"`.
  The sponsor never changes any result, ranking or tier, and never appears over the map.
- **Labeling.**
  The card carries a visible "Sponsored" label next to it, never "Presented by" or "Recommended".
  AffordZip takes no transaction-contingent pay of any kind, because that would be an unlicensed referral fee under most state real estate laws.

## Distribution

1. **Data-journalism study** (main channel): one citable ranking each quarter, for example "Where a $75k salary still buys a home within 30 minutes of downtown", pitched to local news, personal finance newsletters and relocation writers, with free embeds.
   This is the best source of authority backlinks.
2. **About 50 metro pages**, income as sections or parameters, each with its own qualifying ZIPs, DTI math, tax and insurance differences, and one surprising finding.
   Launch 20, confirm indexing in Search Console, then expand; noindex any combination without a distinct result.
3. **Reddit:** build a real comment history first, answer questions fully, link only when it directly helps, and follow each sidebar.
   Treat Reddit as a source of real queries more than traffic.
4. **Short video:** animated map clips for TikTok, Shorts and Reels.
5. **Show HN** once the self-hosted routing pipeline is a story worth telling.

## Plan and kill gates

- **Days 1-14, demand test:** register the domain, Cloudflare Pages deploy of the existing app, remove Geoapify, Census/HUD data, shareable URLs, trust pages, Plausible, 20 metro pages, Search Console.
  Post in 3-4 subreddits where the rules allow it.
- **Days 15-45:** precomputed drive and walk zones, PMTiles on R2, the first data study and press outreach, 20 B2B cold emails, AdSense application.
- **Day 60 gate:** continue only if at least one holds:
  - 500+ weekly users;
  - most metro pages indexed with rising impressions;
  - at least one B2B yes or a serious reply.
  Otherwise, pivot to remote-worker mode or stop; total sunk cost is a few weeks and about $12.
- **Days 61-90:** expand to 50 metros, apply to Journey at 1,000 sessions, add affiliates after the lawyer review, start transit for the top 5 metros if traffic justifies it.

## Revenue expectations (low confidence)

| Months | Sessions/month | Revenue/month | Mostly from |
| --- | --- | --- | --- |
| 1-3 | 0-300 | $0-40 | nothing yet |
| 4-6 | 300-3,000 | $50-500 | first sponsorships, a few leads |
| 7-9 | 1,500-10,000 | $150-1,200 | sponsors, affiliates, Journey ads |
| 10-12 | 3,000-20,000 | $300-2,500 | mixed; the top end needs press backlinks |
| Downside | under 1,000 | under $150 | mostly B2B, if any |

Ads alone at month 12 would be roughly $50-400.
The upside depends on B2B sales and press, not on passive SEO.

## Domain

Registered: **affordzip.com** at Cloudflare on 2026-12-07, auto-renews at $11.17/year.
Cloudflare Registrar charges $11.17/year at cost, with no renewal increase.
No .com is under $10 at any registrar checked.
The only sub-$10 option is affordzip.app ($8.20 the first year, then $14.20), which costs more by year two and reads less trustworthy for finance.
Backups: affordmove.com, zipafford.com.
Run a USPTO search before registering.

## Decisions needed from Nick

- Register affordzip.com ($11.17) or affordzip.app ($8.20, then $14.20).
- Get a free EIN as a sole proprietor; defer the LLC until B2B contracts or steady revenue.
- AdSense, affiliate and Cloudflare account signups (identity and tax info).
- Send the Zillow Research and AEI permission emails, or drop those sources.
- Repo visibility: keep the code public, but never commit Zillow or AEI data files.
