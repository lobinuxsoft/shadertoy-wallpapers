// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// What one `iChannelN` reads: a pass's output (buffer, Cube A, Volume A), a picture, a
// cubemap, a volume, a video or a fixed blank texture.
Item {
    id: channel

    property var scene: null
    property var input: null
    /// "none" for a channel with nothing connected: it reads black, as on Shadertoy.
    readonly property string kind: input ? input.kind : "none"

    readonly property var texture: kind === "buffer"
        ? (scene && input && scene.buffers[input.buffer]) || null
        : kind === "cubebuffer"
            ? (scene && scene.cubeBuffer) || null
            : kind === "volumebuffer"
                ? (scene && scene.volumeBuffer) || null
                : (loader.item ? loader.item.texture : null)
    readonly property vector3d resolution: kind === "buffer" && scene
        ? Qt.vector3d(scene.pixelSize.width, scene.pixelSize.height, 1)
        : kind === "cubebuffer" && scene
            ? Qt.vector3d(scene.cubeFaceSize, scene.cubeFaceSize, 1)
            : kind === "volumebuffer" && scene
                ? Qt.vector3d(scene.volumeSize, scene.volumeSize, scene.volumeSize)
                : kind === "none"
                    ? Qt.vector3d(0, 0, 0)
                    : (loader.item ? loader.item.resolution : Qt.vector3d(0, 0, 0))

    /// Fixed textures with nothing in them: what a wallpaper gets from inputs it cannot have.
    readonly property var blankSize: ({ "keyboard": Qt.size(256, 3), "audio": Qt.size(512, 2), "blank": Qt.size(1, 1),
                                        "none": Qt.size(1, 1) })

    width: 1
    height: 1
    visible: false

    Loader {
        id: loader
        active: ["texture", "volume", "cubemap", "video", "keyboard", "audio", "blank", "none"].includes(channel.kind)
        sourceComponent: channel.kind === "cubemap" ? cubemapComponent
            : channel.kind === "video" ? videoComponent
            : channel.kind in channel.blankSize ? blankComponent
            : textureComponent
    }

    Component {
        id: textureComponent
        TextureInput { scene: channel.scene; input: channel.input }
    }

    Component {
        id: cubemapComponent
        CubemapInput { scene: channel.scene; input: channel.input }
    }

    // Kept in its own file and loaded only when used: Qt Multimedia may be missing, and then
    // only shaders with a video fail.
    Component {
        id: videoComponent
        Loader {
            readonly property var texture: item ? item.texture : null
            readonly property vector3d resolution: item ? item.resolution : Qt.vector3d(0, 0, 0)
            source: "VideoInput.qml"
            onLoaded: { item.scene = channel.scene; item.input = channel.input; }
        }
    }

    Component {
        id: blankComponent
        BlankInput { size: channel.blankSize[channel.kind] }
    }
}
