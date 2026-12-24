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
# One thread for the GUI and the rendering: the test steps the scene on each shown frame, and
# with a render thread two steps can land before one render, which merges them.
export QSG_RENDER_LOOP=basic

render() {
    local run=("$qml" plasma/tests/SceneTest.qml -- "$1" "$frames" "$2" "${3:-1}")
    if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
        run=(xvfb-run -a -s "-screen 0 640x480x24" "${run[@]}")
    fi
    QML_XHR_ALLOW_FILE_READ=1 "${run[@]}"
}
render "$out/multipass/scene.json" "$out/shot.png"
python3 plasma/tests/check_scene.py "$out/shot.png" "$frames"
# The same at half resolution, as the plugin's "Resolución" setting draws it.
render "$out/multipass/scene.json" "$out/half.png" 0.5
python3 plasma/tests/check_scene.py "$out/half.png" "$frames"
render "$out/inputs/scene.json" "$out/inputs.png"
python3 plasma/tests/check_inputs.py "$out/inputs.png"
render "$out/volume/scene.json" "$out/volume.png"
python3 plasma/tests/check_volume.py "$out/volume.png"
render "$out/glsl/scene.json" "$out/glsl.png"
python3 plasma/tests/check_glsl.py "$out/glsl.png"

# Changing shader, as picking another one does, prints no warnings (a binding reading the old
# shader's input after it is gone).
switch=("$qml" plasma/tests/SwitchTest.qml -- "$out/inputs/scene.json" "$out/multipass/scene.json" "$out/volume/scene.json" "$out/glsl/scene.json")
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    switch=(xvfb-run -a -s "-screen 0 640x480x24" "${switch[@]}")
fi
log=$(QML_XHR_ALLOW_FILE_READ=1 "${switch[@]}" 2>&1 || true)
warnings=$(grep -E "TypeError|ReferenceError|Cannot read property|Unable to assign" <<<"$log" || true)
if ! grep -q "SWITCHED 4" <<<"$log" || [ -n "$warnings" ]; then
    echo "changing shader went wrong:"
    echo "${warnings:-$log}" | head -20
    exit 1
fi
echo "ok: changing shader four times prints no warnings"

# Left alone, a scene with buffers must not redraw: the plugin steps it at its FPS limit.
idle=("$qml" plasma/tests/IdleTest.qml -- "$out/multipass/scene.json")
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    idle=(xvfb-run -a -s "-screen 0 640x480x24" "${idle[@]}")
fi
fps=$(QML_XHR_ALLOW_FILE_READ=1 "${idle[@]}" 2>&1 | sed -n 's/.*IDLE FPS //p')
if [ -z "$fps" ] || [ "${fps%.*}" -gt 2 ]; then
    echo "an idle scene redraws by itself: ${fps:-no reading} frames per second"
    exit 1
fi
echo "ok: an idle scene stays still ($fps frames per second)"
