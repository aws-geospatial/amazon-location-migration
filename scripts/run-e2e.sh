#!/usr/bin/env bash
# Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
# SPDX-License-Identifier: Apache-2.0
#
# Runs the e2e suite in a real browser against the package's browser bundle,
# loaded with a script tag the way the README shows.
#
# Usage: scripts/run-e2e.sh [bundle] [node --test options...]
#   bundle is either the path to an `npm pack` tarball, whose dist folder is
#   served locally, or a version or tag (default: latest) loaded from
#   https://cdn.jsdelivr.net/npm/@aws/amazon-location-migration-sdk@<bundle>/dist/amazonLocationMigrationSDK.min.js.
#   Further arguments go to `node --test`, e.g. --test-name-pattern=Places.
#
# BROWSER picks chromium (default), firefox or webkit. Playwright and the
# browser are installed into a temp directory and Playwright's browser cache,
# not into this repo. The test file is copied there because ES module imports
# resolve only from node_modules folders above the importing file.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BUNDLE="${1:-latest}"
shift || true
export BROWSER="${BROWSER:-chromium}"

TMP_DIR="$(mktemp -d -t migration-e2e-XXXXXXXX)"
trap 'rm -rf "$TMP_DIR"' EXIT

if [[ -f "$BUNDLE" ]]; then
  tar -xzf "$BUNDLE" -C "$TMP_DIR" package/dist package/package.json
  export BUNDLE_DIR="$TMP_DIR/package/dist"
  echo "Testing the bundle from $(basename "$BUNDLE") (version $(node -p "require('$TMP_DIR/package/package.json').version")) in $BROWSER"
else
  export BUNDLE_URL="https://cdn.jsdelivr.net/npm/@aws/amazon-location-migration-sdk@$BUNDLE/dist/amazonLocationMigrationSDK.min.js"
  echo "Testing $BUNDLE_URL in $BROWSER"
fi

echo "Installing Playwright and $BROWSER"
(
  cd "$TMP_DIR"
  npm init -y >/dev/null
  # --ignore-scripts: no dependency install script runs in a job that may hold
  # test credentials. The browser is downloaded by the explicit step below.
  npm install --silent --no-audit --no-fund --ignore-scripts playwright@1
  # On CI, also install the browser's system libraries.
  ./node_modules/.bin/playwright install ${CI:+--with-deps} "$BROWSER"
)

# Headless Firefox on Linux has no WebGL, which MapLibre needs to draw the map,
# so on Linux CI run Firefox headed on an Xvfb virtual display instead.
if [[ "$BROWSER" == firefox && -n "${CI:-}" && "$(uname)" == Linux && -z "${DISPLAY:-}" ]]; then
  Xvfb :99 -screen 0 1280x1024x24 >/dev/null 2>&1 &
  XVFB_PID=$!
  trap 'kill "$XVFB_PID" 2>/dev/null || true; rm -rf "$TMP_DIR"' EXIT
  export DISPLAY=:99 HEADED=1
  sleep 2
fi

cp "$REPO_ROOT/e2e/migration.e2e.mjs" "$TMP_DIR/"
# --test-force-exit: exit as soon as the tests finish, even if a handle such as
# a keep-alive socket is still open.
node --test --test-force-exit "$@" "$TMP_DIR/migration.e2e.mjs"
