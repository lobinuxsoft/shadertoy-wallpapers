#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# The node editor: the graph and the GLSL it writes; every node and choice compiled with qsb and
# with the OpenGL driver, as the wallpaper does; and the editor itself used in WebKitGTK.
# Needs npm deps installed, cargo, qsb and the qml tool (Qt 6), python3-gi with WebKit2 4.1, and
# xvfb-run when there is no display. The parts run at the same time.

set -euo pipefail
cd "$(dirname "$0")/../.."

out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

GRAPH_OUT="$out/shaders" node --test --test-reporter=dot --disable-warning=ExperimentalWarning tests/graph/graph.test.ts
echo "ok: the graph and the GLSL it writes"

editor() {
    EDITOR_TEST_OUT="$out/page" npx vite build --config tests/graph/vite.config.ts --logLevel error
    local python=python3
    for candidate in /usr/bin/python3 /usr/bin/python3.12; do
        if "$candidate" -c 'import gi' 2>/dev/null; then python=$candidate; break; fi
    done
    local run=("$python" tests/graph/run_editor_test.py "$out/page" ${SHOT:+"$SHOT"})
    if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
        run=(xvfb-run -a -s "-screen 0 1500x900x24" "${run[@]}")
    fi
    "${run[@]}"
}

editor &
editing=$!
compiled=$(tests/corpus/run.sh "$out/shaders") || true
wait "$editing"

total=$(find "$out/shaders" -name '*.frag' | wc -l)
if ! grep -qx "CORPUS $total of $total compile" <<<"$compiled" || ! grep -qx "DRIVER $total of $total compile and link" <<<"$compiled"; then
    echo "$compiled"
    exit 1
fi
echo "ok: the $total sample graphs compile with qsb and with the driver"
