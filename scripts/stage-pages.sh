#!/usr/bin/env bash
# Copies what Cloudflare Pages needs into a bare directory: the built site, the Pages Functions and the source they import.
# Usage: stage-pages.sh <staging dir>. Run from anywhere; the built site must already be in dist.
set -euo pipefail

cd "$(dirname "$0")/.."

staging="${1:?usage: stage-pages.sh <staging dir>}"

cp -r dist "$staging/dist"
# Wrangler looks for Pages Functions in ./functions next to the directory it uploads, so the functions ship only if they are copied too.
cp -r functions "$staging/functions"
# The functions import app code by relative path, so each folder they reach has to sit at the same place.
# Only what they import is copied; a new import from elsewhere in src fails the functions build instead of shipping the whole tree.
mkdir -p "$staging/src/data"
for dir in afford services shared types utils; do
  cp -r "src/$dir" "$staging/src/$dir"
done
for file in attribution.ts site.ts dataManifest.json; do
  cp "src/data/$file" "$staging/src/data/$file"
done
