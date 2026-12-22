#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Builds the multipass, inputs and Volume A fixtures with the app's converter and qsb, renders it with the plugin's
# scene components in a plain Qt Quick window, and checks the pixels. The inputs fixture needs
# Qt Multimedia for its video.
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
render() {
    local run=("$qml" plasma/tests/SceneTest.qml -- "$1" "$frames" "$2")
    if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
        run=(xvfb-run -a -s "-screen 0 640x480x24" "${run[@]}")
    fi
    QML_XHR_ALLOW_FILE_READ=1 "${run[@]}"
}
render "$out/multipass/scene.json" "$out/shot.png"
python3 plasma/tests/check_scene.py "$out/shot.png" "$frames"
render "$out/inputs/scene.json" "$out/inputs.png"
python3 plasma/tests/check_inputs.py "$out/inputs.png"
render "$out/volume/scene.json" "$out/volume.png"
python3 plasma/tests/check_volume.py "$out/volume.png"
