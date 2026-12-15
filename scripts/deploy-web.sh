#!/usr/bin/env bash
# Syncs a built web app to the site bucket and invalidates CloudFront.
# Usage: deploy-web.sh <dist-dir>
# Env: S3_BUCKET, CLOUDFRONT_DISTRIBUTION_ID. DRY_RUN=1 prints the commands instead of running them.
set -euo pipefail

dist="${1:?usage: deploy-web.sh <dist-dir>}"
: "${S3_BUCKET:?S3_BUCKET is not set}"
: "${CLOUDFRONT_DISTRIBUTION_ID:?CLOUDFRONT_DISTRIBUTION_ID is not set}"
dist="${dist%/}"

run() {
  if [ "${DRY_RUN:-}" = "1" ]; then
    printf '+ %s\n' "$*"
  else
    "$@"
  fi
}

if [ "${DRY_RUN:-}" != "1" ] && [ ! -d "$dist" ]; then
  echo "dist directory not found: $dist" >&2
  exit 1
fi

# Hashed assets are immutable and never deleted: an open tab may still load an old chunk.
run aws s3 sync "$dist/assets" "s3://$S3_BUCKET/assets" \
  --cache-control "public, max-age=31536000, immutable"
# Everything else must be revalidated so a new index.html is picked up at once.
run aws s3 sync "$dist" "s3://$S3_BUCKET" \
  --exclude "assets/*" --delete --cache-control "no-cache"
run aws cloudfront create-invalidation \
  --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" --paths "/*"
