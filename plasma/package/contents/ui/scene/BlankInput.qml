// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// An all-zero texture of a given size. The keyboard (256 x 3: no key down), sound (512 x 2:
// silence) and webcam inputs read it, since a wallpaper has no keys, plays no sound and has no
// camera.
Item {
    id: root

    property size size: Qt.size(1, 1)
    readonly property alias texture: source
    readonly property vector3d resolution: Qt.vector3d(size.width, size.height, 1)

    Rectangle {
        id: empty
        width: root.size.width
        height: root.size.height
        color: "transparent"
    }

    ShaderEffectSource {
        id: source
        visible: false
        sourceItem: empty
        hideSource: true
        live: false
        textureSize: root.size
        smooth: false
    }
}
