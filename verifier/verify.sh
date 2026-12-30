#!/usr/bin/env bash
# Usage: bash /path/to/repo/verifier/verify.sh [variant_dir]
# variant_dir 支持相对路径（相对本脚本所在的仓库根目录解析）或绝对路径（任意外部目录）。
set -euo pipefail
PKG_DIR="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$PKG_DIR"
VARIANT="${1:-solution}"
case "$VARIANT" in
  /*) ABS_VARIANT="$VARIANT" ;;
  *) ABS_VARIANT="$PKG_DIR/$VARIANT" ;;
esac
if [ ! -f "$ABS_VARIANT/miniprogram/utils/schedule.cjs" ]; then
  echo "invalid variant (missing miniprogram/utils/schedule.cjs): $VARIANT (resolved: $ABS_VARIANT)" >&2
  exit 2
fi
ABS_VARIANT="$(cd "$ABS_VARIANT" && pwd -P)"
echo "VERIFY_VARIANT_ABS=$ABS_VARIANT"
mkdir -p "$PKG_DIR/artifacts"
VERIFY_VARIANT="$ABS_VARIANT" node --test --test-reporter=tap "$PKG_DIR/verifier/verify.test.mjs"
