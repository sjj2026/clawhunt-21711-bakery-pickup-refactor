#!/usr/bin/env bash
# Usage: bash verifier/verify.sh [variant_dir]
# variant_dir may be solution (default), workspace, a repo-relative fixture dir, or any external directory.
set -euo pipefail
cd "$(dirname "$0")/.."
VARIANT="${1:-solution}"
if [ ! -f "$VARIANT/miniprogram/utils/schedule.cjs" ]; then
  echo "invalid variant (missing miniprogram/utils/schedule.cjs): $VARIANT" >&2
  exit 2
fi
mkdir -p artifacts
VERIFY_VARIANT="$VARIANT" node --test verifier/verify.test.mjs
