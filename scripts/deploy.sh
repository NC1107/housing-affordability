#!/usr/bin/env bash
# Builds the site and uploads it to the affordzip Cloudflare Pages project.
# Needs CLOUDFLARE_API_TOKEN (Pages edit) and CLOUDFLARE_ACCOUNT_ID in the environment.
set -euo pipefail

cd "$(dirname "$0")/.."

# --dry-run builds, stages and compiles the functions exactly as a deploy would, then stops before anything is uploaded.
dry_run=false
[ "${1:-}" = "--dry-run" ] && dry_run=true

if ! $dry_run; then
  : "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
  : "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"
fi

# meta.json only exists after every shard is done, and the check also rejects the test fixture and old data.
if ! $dry_run && ! npm run smoke -- --dir public; then
  echo "public/data/commute is missing, incomplete or not real routing data: run npm run precompute-commute first" >&2
  exit 1
fi

# The form falls back to this figure when the live endpoint is down; a failed download keeps the previous one.
npm run fetch-rate || echo "Mortgage rate refresh failed; shipping the previous figure" >&2

npm run build

# Wrangler's auto-setup rewrites an Astro project for Workers when it runs inside one, so upload from a bare copy.
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
bash scripts/stage-pages.sh "$staging"

cd "$staging"
if $dry_run; then
  npx -y wrangler@4 pages functions build functions --outdir "$staging/functions-out" --minify
  echo "Dry run: staged $(find dist -type f | wc -l) site files and compiled the functions ($(du -sk functions-out | cut -f1) KB); nothing was uploaded."
  exit 0
fi
npx -y wrangler@4 pages deploy dist --project-name affordzip --branch main --commit-dirty=true

# A missing commute file does not fail the build, so check the live site for it.
# New files can answer 404 for a minute or two while Cloudflare propagates the deployment, so only a check that keeps failing counts.
cd - >/dev/null
for wait in 30 60 120 0; do
  npm run smoke -- "${SMOKE_URL:-https://affordzip.com}" && exit 0
  [ "$wait" -eq 0 ] && exit 1
  echo "Live smoke check failed, retrying in ${wait}s" >&2
  sleep "$wait"
done
