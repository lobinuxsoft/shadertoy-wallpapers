// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick
import QtMultimedia

// A Shadertoy video input: the video loops without sound, drawn into a texture.
Item {
    id: root

    property var scene: null
    property var input: null
    // The sampler settings, read through an empty object while the input is gone: Qt clears
    // `input` before it destroys this item when the scene changes shader.
    readonly property var sampler: root.input || ({})
    readonly property alias texture: source
    readonly property size frame: output.sourceRect.width > 0
        ? Qt.size(output.sourceRect.width, output.sourceRect.height) : Qt.size(640, 360)
    readonly property vector3d resolution: Qt.vector3d(frame.width, frame.height, 1)

    MediaPlayer {
        id: player
        source: root.scene && root.input ? root.scene.fileUrl(root.input.media[0]) : ""
        videoOutput: output
        loops: MediaPlayer.Infinite
        // The source arrives after creation; play whenever it is set.
        onSourceChanged: if (player.source.toString().length > 0) player.play()
        Component.onCompleted: if (player.source.toString().length > 0) player.play()
    }

    VideoOutput {
        id: output
        width: root.frame.width
        height: root.frame.height
        fillMode: VideoOutput.Stretch
    }

    ShaderEffectSource {
        id: source
        visible: false
        sourceItem: output
        hideSource: true
        live: true
        textureSize: root.frame
        smooth: root.sampler.filter !== "nearest"
        mipmap: root.sampler.filter === "mipmap"
        wrapMode: root.sampler.wrap === "repeat" ? ShaderEffectSource.Repeat : ShaderEffectSource.ClampToEdge
        textureMirroring: root.sampler.vflip ? ShaderEffectSource.NoMirroring : ShaderEffectSource.MirrorVertically
    }
}
