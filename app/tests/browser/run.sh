#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Runs the Shadertoy window's page script against a fake Shadertoy on localhost in WebKitGTK.
# Needs python3-gi with WebKit2 4.1, and xvfb-run when there is no display.

set -euo pipefail
cd "$(dirname "$0")"

python=python3
for candidate in /usr/bin/python3 /usr/bin/python3.12; do
    if "$candidate" -c 'import gi' 2>/dev/null; then python=$candidate; break; fi
done
run=("$python" run_browser_test.py)
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    run=(xvfb-run -a -s "-screen 0 640x480x24" "${run[@]}")
fi
"${run[@]}"
