# AdSense CSP rollout plan

AdSense is not enabled.
This page is the plan for the day it is.
The current policy lives in `public/_headers` and in the Astro `security.csp` meta tag.

## Principles

Roll out the new policy as `Content-Security-Policy-Report-Only` first.
Keep the enforced policy unchanged until the report-only policy has run clean on real traffic.
Never add `*` or broad wildcards to `script-src`.
Add a host only after a report shows it is needed.

## Delta over the current policy

Google documents these hosts for AdSense with a strict CSP.
Verify the list against the current Google guidance before the rollout, because Google changes it.

- script-src: `https://pagead2.googlesyndication.com`, `https://googleads.g.doubleclick.net`, `https://www.googletagservices.com`, `https://tpc.googlesyndication.com`, `https://ep2.adtrafficquality.google`
- frame-src: `https://googleads.g.doubleclick.net`, `https://tpc.googlesyndication.com`, `https://*.safeframe.googlesyndication.com`, `https://www.google.com`
- img-src: `https://pagead2.googlesyndication.com`, `https://googleads.g.doubleclick.net`, `https://*.google.com`, `https://*.gstatic.com`
- connect-src: `https://pagead2.googlesyndication.com`, `https://googleads.g.doubleclick.net`, `https://ep1.adtrafficquality.google`
- style-src: no change, the ad frames carry their own policy

The current policy has `child-src 'self' blob:` and no `frame-src`, so frames fall back to `child-src`.
Add an explicit `frame-src` with the hosts above and keep `blob:` for the map worker under `worker-src`.

## Steps

1. Add the delta to a second header named `Content-Security-Policy-Report-Only` in `public/_headers`, together with a `report-uri` or `report-to` endpoint.
2. Load the ad script behind the publisher ID environment variable, so nothing changes while the variable is unset.
3. Register the script origin with `Astro.csp.insertScriptResource` so the meta policy allows it, as `Analytics.astro` does.
4. Browse the tool page, the metro pages and the static pages with ads loading, and collect the reports for a week.
5. Remove hosts that never appear in reports, then move the delta into the enforced header.
6. Re-run the browser check for zero violations on the map, hover and all pages.

## Consent and privacy

Serve ads to the EEA, the UK and Switzerland only after a Google-certified consent platform records consent, or serve non-personalized ads only.
Update `src/pages/privacy.astro` in the same change that enables ads.
The share-link parameters must not reach ad scripts, so the page must clear them from the address bar before any third-party script runs.
