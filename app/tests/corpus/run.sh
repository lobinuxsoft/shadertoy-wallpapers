#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Converts and compiles a folder of real Shadertoy image shaders with qsb and prints how many
# compile and why the rest fail. With no folder given, it borrows the Shadertoy shaders that
# kde-shader-wallpaper ships (single-pass, without textures), cloned into a temporary folder;
# they are not part of this repository.
#
# Usage: app/tests/corpus/run.sh [folder with *.frag files]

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
