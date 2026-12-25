#!/usr/bin/env bash
#
# Installs (or upgrades) the Plasma wallpaper plugin for the current user and
# compiles the fallback shader so the plugin can be tried without the app.
#
# Usage: scripts/install_plasma.sh
# Requires: kpackagetool6, qsb (Qt Shader Tools).

set -euo pipefail
cd "$(dirname "$0")/.."

package=plasma/package
id=$(jq -er '.KPlugin.Id' "$package/metadata.json")

qsb=$(command -v qsb || true)
for dir in /usr/lib64/qt6/bin /usr/lib/qt6/bin /usr/lib/x86_64-linux-gnu/qt6/bin; do
    [ -n "$qsb" ] && break
    [ -x "$dir/qsb" ] && qsb="$dir/qsb"
done
[ -n "$qsb" ] || { echo "qsb not found: install Qt Shader Tools" >&2; exit 1; }

# Same GLSL versions as the app's qsb.rs; the vertex shader goes with them (see pass.vert).
"$qsb" --glsl "300 es,330,420" -o "$package/contents/shaders/default.frag.qsb" "$package/contents/shaders/default.frag"
"$qsb" --glsl "300 es,330,420" -o "$package/contents/shaders/pass.vert.qsb" "$package/contents/shaders/pass.vert"

if kpackagetool6 --type Plasma/Wallpaper --show "$id" >/dev/null 2>&1; then
    kpackagetool6 --type Plasma/Wallpaper --upgrade "$package"
else
    kpackagetool6 --type Plasma/Wallpaper --install "$package"
fi
echo "Installed $id. Restart plasmashell or pick it in Configure Desktop and Wallpaper."
