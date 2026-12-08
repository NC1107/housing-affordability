# AdSense launch checklist

Use this with `docs/adsense-csp.md`, which holds the report-only rollout steps.
Verify every host below against Google's current guidance on the day of launch, because Google changes them.

## Before applying

- [ ] The home page server-renders the guide (about 800 words) and `/metro` lists 50 metro pages, each with unique computed sections.
- [ ] `/privacy` says ads may be personalized where consent allows, names Cloudflare Web Analytics and discloses the link-out filters.
- [ ] `/sources` and `/terms` carry the ODbL, NAIC and BLS attributions.
- [ ] `public/ads.txt` matches `SITE.adsensePublisherId` in `src/data/site.ts`.
- [ ] `sitemap-index.xml` lists the home page, `/glossary` and all 50 metro pages, and each has a canonical URL without a trailing slash.
- [ ] `/metro/` redirects to `/metro` through `public/_redirects`.

## Consent (EEA, UK, Switzerland)

- [ ] Publish a Google-certified consent message with Funding Choices (Privacy and messaging in the AdSense account) or another certified CMP.
- [ ] Until a choice is recorded, load no ad script for visitors in those regions.
- [ ] Add a privacy settings link to the footer that reopens the consent message.
- [ ] Add a US state privacy message for opt-out of personalized ads, and honor the Global Privacy Control signal.
- [ ] The share-link parameters are cleared from the address bar before any third-party script runs (already done by the capture script on the tool page).

## CSP hosts

Start from the delta in `docs/adsense-csp.md`, in report-only mode.
The consent platform needs these additions:

- script-src: `https://fundingchoicesmessages.google.com`, `https://pagead2.googlesyndication.com`
- frame-src: `https://fundingchoicesmessages.google.com`
- connect-src: `https://fundingchoicesmessages.google.com`, `https://*.google.com`
- img-src: `https://fundingchoicesmessages.google.com`

Keep `'self'` first and add no `*` wildcard to `script-src`.
Register each script origin with `Astro.csp.insertScriptResource` so the meta policy and the `_headers` policy agree.
Remove any host that never shows up in the reports before enforcing.

## Ad placement rules

- [ ] Auto ads are off for the whole account's tool page: turn off Auto ads in AdSense, or use URL exclusions for `https://affordzip.com/`, and place manual `<ins class="adsbygoogle">` units only.
- [ ] No ad on the tool page inside the map region, the results panel, the inputs panel or the table modals.
- [ ] No ad adjacent to, above or below the sponsored agent card, and at least 300px of content between them.
- [ ] No ad in the right rail on metro pages, which holds Search homes and the sponsor card.
- [ ] Allowed slots: after the home guide, between sections of a metro page's main column, and the end of static pages.
- [ ] Reserve each slot's height so ads cause no layout shift.
- [ ] Never label or style an ad to look like a result, a link-out button or the sponsored card.
- [ ] No ads on `/404`.

## After launch

- [ ] Browse every page type with the report-only policy for a week and fix reports.
- [ ] Re-run the map, hover and all pages with zero console violations after enforcing.
- [ ] Check Core Web Vitals on a throttled phone: ads must load after the first view.
