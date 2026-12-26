#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# The rules of the games that come with the app (app/src/examples/, group "Juegos"), played with
# keys in the app's own preview, in WebKitGTK, at 15, 30 and 60 frames per second of a clock the test
# moves; and where the preview's keys go. One at a time: run.sh tembleque
# Needs npm deps installed, python3-gi with WebKit2 4.1, and xvfb-run when there is no display.

set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
GAMES_TEST_OUT="$out/page" npx vite build --config tests/games/vite.config.ts --logLevel error

# The system Python carries the GObject bindings; a newer python3 on PATH may not.
python=python3
for candidate in /usr/bin/python3 /usr/bin/python3.12; do
    if "$candidate" -c 'import gi' 2>/dev/null; then python=$candidate; break; fi
done
screen=()
[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] || screen=(xvfb-run -a -s "-screen 0 640x480x24")

names=("$@")
[ ${#names[@]} -gt 0 ] || names=(keys tembleque abismo yarara rompevitrales)
running=()
for name in "${names[@]}"; do
    if [ -f "tests/games/$name.json" ]; then cp "tests/games/$name.json" "$out/$name.json"
    else node tests/games/program.mjs "src/examples/$name" > "$out/$name.json"; fi
    "${screen[@]}" "$python" tests/games/play.py "$out/page" "$out/$name.json" "tests/games/$name.js" &
    running+=($!)
done
failed=0
for pid in "${running[@]}"; do wait "$pid" || failed=1; done
exit "$failed"
