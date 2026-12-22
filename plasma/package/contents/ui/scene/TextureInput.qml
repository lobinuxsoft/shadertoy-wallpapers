// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// A picture as a texture, with Shadertoy's sampler settings (filter, wrap, vflip).
Item {
    id: root

    property var scene: null
    property var input: null
    readonly property alias texture: source
    // A volume comes as its slices side by side, as many as it is high.
    readonly property vector3d resolution: root.input && root.input.kind === "volume"
        ? Qt.vector3d(picture.implicitHeight, picture.implicitHeight, picture.implicitHeight)
        : Qt.vector3d(picture.implicitWidth, picture.implicitHeight, 1)

    Image {
        id: picture
        width: implicitWidth
        height: implicitHeight
        source: root.scene && root.input ? root.scene.fileUrl(root.input.media[0]) : ""
        asynchronous: true
        cache: false
    }

    ShaderEffectSource {
        id: source

        visible: false
        sourceItem: picture
        hideSource: true
        live: true
        textureSize: Qt.size(Math.max(1, picture.implicitWidth), Math.max(1, picture.implicitHeight))
        smooth: root.input.filter !== "nearest"
        mipmap: root.input.filter === "mipmap"
        wrapMode: root.input.wrap === "repeat" ? ShaderEffectSource.Repeat : ShaderEffectSource.ClampToEdge
        // vflip puts the picture's bottom row at v = 0, as WebGL's UNPACK_FLIP_Y does.
        textureMirroring: root.input.vflip ? ShaderEffectSource.NoMirroring : ShaderEffectSource.MirrorVertically
    }
}
