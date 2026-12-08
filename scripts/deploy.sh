#!/usr/bin/env bash
# Builds the site and uploads it to the affordzip Cloudflare Pages project.
# Needs CLOUDFLARE_API_TOKEN (Pages edit) and CLOUDFLARE_ACCOUNT_ID in the environment.
set -euo pipefail

cd "$(dirname "$0")/.."

: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"

# meta.json only exists after every shard is done, and the check also rejects the test fixture and old data.
if ! npm run smoke -- --dir public; then
  echo "public/data/commute is missing, incomplete or not real routing data: run npm run precompute-commute first" >&2
  exit 1
fi

npm run build

# Wrangler's auto-setup rewrites an Astro project for Workers when it runs inside one, so upload from a bare copy.
staging="$(mktemp -d)"
trap 'rm -rf "$staging"' EXIT
cp -r dist "$staging/dist"
# Wrangler looks for Pages Functions in ./functions next to the directory it uploads, so the address lookup ships only if it is copied too.
cp -r functions "$staging/functions"
# The functions import code shared with the app from src/shared, so it has to sit at the same relative path.
mkdir -p "$staging/src"
cp -r src/shared "$staging/src/shared"

cd "$staging"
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
