#!/usr/bin/env bash
# Asserts the commands deploy-web.sh would run (DRY_RUN=1), so the cache and delete rules
# are checked without AWS. Resolves paths from its own location: works from any directory.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
script="$here/deploy-web.sh"

out="$(DRY_RUN=1 S3_BUCKET=b CLOUDFRONT_DISTRIBUTION_ID=D "$script" web/dist)"

fail() { echo "FAIL: $1" >&2; echo "$out" >&2; exit 1; }

assets='+ aws s3 sync web/dist/assets s3://b/assets --cache-control public, max-age=31536000, immutable'
rest='+ aws s3 sync web/dist s3://b --exclude assets/* --delete --cache-control no-cache'
invalidate='+ aws cloudfront create-invalidation --distribution-id D --paths /*'

for line in "$assets" "$rest" "$invalidate"; do
  grep -qxF -- "$line" <<<"$out" || fail "missing line: $line"
done

# Order: assets sync, then the rest, then the invalidation.
expected="$(printf '%s\n%s\n%s' "$assets" "$rest" "$invalidate")"
[ "$(grep -F -- '+ aws ' <<<"$out")" = "$expected" ] || fail "commands are not in the expected order"

# Hashed assets must never be deleted (an open tab may still load an old chunk).
if grep -F -- 's3 sync' <<<"$out" | grep -F -- '/assets s3://' | grep -qF -- '--delete'; then
  fail "assets sync must not use --delete"
fi

if (unset S3_BUCKET; DRY_RUN=1 CLOUDFRONT_DISTRIBUTION_ID=D "$script" web/dist >/dev/null 2>&1); then
  fail "unset S3_BUCKET must exit non-zero"
fi

echo "deploy-web tests ok"
