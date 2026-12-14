#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
: "${CAPTURE_URL:?Set CAPTURE_URL to the exact preview URL to capture.}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR to the evidence output directory.}"
: "${RUNTIME_DIR:?RUNTIME_DIR must point to the worker runtime scripts.}"

run_timed() {
  /usr/bin/time -p "$@"
}

case "$(cd "$CAPTURE_DIR" 2>/dev/null && pwd || true)" in
  "$PROJECT_DIR"|"$PROJECT_DIR"/*)
    echo "CAPTURE_DIR must be outside the project source tree." >&2
    exit 1
    ;;
esac

run_timed mkdir -p "$CAPTURE_DIR"
run_timed bash -n "$PROJECT_DIR/capture.sh"
# The runtime capture helper opens CAPTURE_URL verbatim in its own browser,
# waits for page/fonts, saves desktop and mobile PNGs, and always closes the browser.
export CAPTURE_STRICT=1
export CAPTURE_READY_SELECTOR="${CAPTURE_READY_SELECTOR:-body}"
run_timed node "$RUNTIME_DIR/scripts/default-capture.mjs"
