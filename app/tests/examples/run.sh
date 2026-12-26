#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# The shaders that come with the app (app/src/examples/): their files; each one compiled with qsb
# and with the OpenGL driver, as the wallpaper does; and drawn by the preview in WebKitGTK.
# With THUMBS=1 it also makes their pictures. ONLY="Dunas,Agua" draws just those, and WAIT=8000
# lets each run that many milliseconds more before its picture.
# Needs npm deps installed, cargo, qsb and the qml tool (Qt 6), python3-gi with WebKit2 4.1,
# Pillow, and xvfb-run when there is no display.

set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
screen=()
[ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] || screen=(xvfb-run -a -s "-screen 0 640x480x24")

draw() {
    EXAMPLES_TEST_OUT="$out/page" npx vite build --config tests/examples/vite.config.ts --logLevel error
    local python=python3
    for candidate in /usr/bin/python3 /usr/bin/python3.12; do
        if "$candidate" -c 'import gi' 2>/dev/null; then python=$candidate; break; fi
    done
    "${screen[@]}" "$python" tests/examples/run_examples_test.py "$out/page" "${SHOTS:-$out/shots}" ${THUMBS:+--thumbs}
}

# The pictures first: the check on the files looks for them.
if [ -n "${THUMBS:-}" ]; then draw; else draw & drawing=$!; fi

EXAMPLES_OUT="$out/shaders" node --test --test-reporter=dot --disable-warning=ExperimentalWarning tests/examples/examples.test.ts
echo "ok: the files of the examples"

(cd src-tauri && EXAMPLES_DIR="$out/shaders" cargo test --quiet examples_compile_with_qsb -- --ignored --nocapture) | grep BUILT
qml=$(command -v qml || true)
for candidate in /usr/lib64/qt6/bin/qml /usr/lib/qt6/bin/qml; do
    [ -n "$qml" ] || { [ -x "$candidate" ] && qml=$candidate; }
done
scenes=("$out"/shaders/*/scene.json)
log=$(QSG_RENDER_LOOP=basic QML_XHR_ALLOW_FILE_READ=1 "${screen[@]}" "$qml" ../plasma/tests/SwitchTest.qml -- "${scenes[@]}" 2>&1 || true)
if ! grep -q "SWITCHED ${#scenes[@]}" <<<"$log" || grep -qE "Failed to (compile|link|build)|TypeError|ReferenceError" <<<"$log"; then
    echo "the driver or the scene rejected an example:"
    grep -E "^qml: SCENE|SCENE|Failed|rror" <<<"$log" | head -20
    exit 1
fi
echo "ok: the ${#scenes[@]} examples compile with qsb and with the driver"
[ -z "${drawing:-}" ] || wait "$drawing"
