// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// What one `iChannelN` reads: a buffer's output, a picture or a cubemap.
Item {
    id: channel

    property var scene: null
    property var input: null
    readonly property string kind: input ? input.kind : ""

    readonly property var texture: kind === "buffer"
        ? (scene && scene.buffers[input.buffer]) || null
        : (loader.item ? loader.item.texture : null)
    readonly property vector3d resolution: kind === "buffer" && scene
        ? Qt.vector3d(scene.pixelSize.width, scene.pixelSize.height, 1)
        : (loader.item ? loader.item.resolution : Qt.vector3d(0, 0, 0))

    width: 1
    height: 1
    visible: false

    Loader {
        id: loader
        active: channel.kind === "texture" || channel.kind === "cubemap"
        sourceComponent: channel.kind === "cubemap" ? cubemapComponent : textureComponent
    }

    Component {
        id: textureComponent
        TextureInput { scene: channel.scene; input: channel.input }
    }

    Component {
        id: cubemapComponent
        CubemapInput { scene: channel.scene; input: channel.input }
    }
}
