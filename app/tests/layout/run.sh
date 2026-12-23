#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Opens the app's UI with the backend mocked in WebKitGTK at several window sizes, and fails if
# anything spills out of the window or overlaps. Screenshots go to $SHOTS (default: a temp dir).
# Needs npm deps installed, python3-gi with WebKit2 4.1, ImageMagick for the screenshots, and
# xvfb-run when there is no display.

set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
LAYOUT_TEST_OUT="$out/page" npx vite build --config tests/layout/vite.config.ts --logLevel error

python=python3
for candidate in /usr/bin/python3 /usr/bin/python3.12; do
    if "$candidate" -c 'import gi' 2>/dev/null; then python=$candidate; break; fi
done
run=("$python" tests/layout/run_layout_test.py "$out/page" "${SHOTS:-$out/shots}")
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    run=(xvfb-run -a -s "-screen 0 1600x1200x24" "${run[@]}")
fi
"${run[@]}"
