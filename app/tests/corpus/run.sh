#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Converts and compiles a folder of real Shadertoy image shaders with qsb and prints how many
# compile and why the rest fail. Then it plays each compiled one with the plugin's scene for a
# moment, so the OpenGL driver compiles and links it too (qsb alone does not catch a function
# the driver's GLSL version lacks), and prints how many the driver takes. With no folder given, it borrows the Shadertoy shaders that
# kde-shader-wallpaper ships (single-pass, without textures), cloned into a temporary folder;
# they are not part of this repository.
#
# Usage: app/tests/corpus/run.sh [folder with *.frag files]
# The driver step needs the qml tool (Qt 6); without a display it runs under xvfb-run.

set -euo pipefail
cd "$(dirname "$0")/../.."

dir=${1:-}
if [ -z "$dir" ]; then
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    git clone --depth 1 -q https://github.com/y4my4my4m/kde-shader-wallpaper "$tmp/repo"
    dir="$tmp/repo/package/contents/ui/Shaders"
fi
(cd src-tauri && CORPUS_DIR="$(realpath "$dir")" cargo test --quiet corpus -- --ignored --nocapture) \
    | grep -E '^(FAIL|CORPUS)'

# The driver's turn: each compiled shader as a one-pass scene, with the plugin's vertex shader.
out=/tmp/corpus-out
scenes=$(mktemp -d)
qsb=$(command -v qsb || true)
for candidate in /usr/lib64/qt6/bin/qsb /usr/lib/qt6/bin/qsb; do
    [ -n "$qsb" ] || { [ -x "$candidate" ] && qsb=$candidate; }
done
"$qsb" --glsl "300 es,330,420" -o "$scenes/pass.vert.qsb" ../plasma/package/contents/shaders/pass.vert
for packed in "$out"/*.frag.qsb; do
    name=$(basename "$packed" .frag.qsb)
    printf '{"version":1,"passes":[{"kind":"image","qsb":"%s","vertex":"%s","inputs":[]}]}' \
        "$packed" "$scenes/pass.vert.qsb" > "$scenes/$name.json"
done
qml=$(command -v qml || true)
for candidate in /usr/lib64/qt6/bin/qml /usr/lib/qt6/bin/qml; do
    [ -n "$qml" ] || { [ -x "$candidate" ] && qml=$candidate; }
done
run=("$qml" ../plasma/tests/SwitchTest.qml -- "$scenes"/*.json)
if [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    run=(xvfb-run -a -s "-screen 0 640x480x24" "${run[@]}")
fi
QSG_RENDER_LOOP=basic QML_XHR_ALLOW_FILE_READ=1 "${run[@]}" > "$scenes/log" 2>&1 || true
# A driver error belongs to the scene loaded last before it.
python3 - "$scenes/log" <<'PY'
import os, re, sys
current, failed, seen = None, {}, set()
for line in open(sys.argv[1], errors="replace"):
    m = re.search(r"SCENE (\S+)", line)
    if m:
        current = os.path.basename(m.group(1))[:-len(".json")]
        seen.add(current)
    elif current and re.search(r"Failed to (compile|link)|error:", line):
        failed.setdefault(current, line.strip())
total = len(seen)
for name, line in sorted(failed.items()):
    print(f"DRIVER FAIL {name}: {line}")
print(f"DRIVER {total - len(failed)} of {total} compile and link")
PY
rm -rf "$scenes"
