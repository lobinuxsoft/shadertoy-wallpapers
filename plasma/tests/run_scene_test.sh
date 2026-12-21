#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Builds the multipass fixture with the app's converter and qsb, renders it with the plugin's
# scene components in a plain Qt Quick window, and checks the pixels.
#
# Requires: cargo, qsb and the qml tool (Qt 6), python3 with Pillow. Without a display it
# runs under xvfb-run.

set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
frames=${FRAMES:-60}

(cd app/src-tauri && SCENE_OUT="$out" cargo test --quiet fixtures_compile_with_qsb)

qml=$(command -v qml || true)
[ -n "$qml" ] || qml=/usr/lib/qt6/bin/qml
run=("$qml" plasma/tests/SceneTest.qml -- "$out/multipass/scene.json" "$frames" "$out/shot.png")
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    run=(xvfb-run -a -s "-screen 0 640x480x24" "${run[@]}")
fi
QML_XHR_ALLOW_FILE_READ=1 "${run[@]}"
python3 plasma/tests/check_scene.py "$out/shot.png" "$frames"
