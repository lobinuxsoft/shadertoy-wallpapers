#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Builds the fixtures' descriptions (multipass, inputs, Volume A) and renders it with the app's WebGL preview in
# WebKitGTK, then checks the pixels. Needs npm deps installed (npm ci), python3-gi with
# WebKit2 4.1, and xvfb-run when there is no display.

set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

(cd src-tauri && SCENE_OUT="$out" cargo test --quiet fixtures_compile_with_qsb)
PREVIEW_TEST_OUT="$out/page" npx vite build --config tests/preview/vite.config.ts --logLevel warn

# The system Python carries the GObject bindings; a newer python3 on PATH may not.
python=python3
for candidate in /usr/bin/python3 /usr/bin/python3.12; do
    if "$candidate" -c 'import gi' 2>/dev/null; then python=$candidate; break; fi
done
run=("$python" tests/preview/run_preview_test.py "$out/page" "$out/multipass/program.json"
     src-tauri/tests/fixtures/media "${FRAMES:-60}" "$out/inputs/program.json"
     "$out/volume/program.json" "$out/glsl/program.json")
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    run=(xvfb-run -a -s "-screen 0 640x480x24" "${run[@]}")
fi
"${run[@]}"
