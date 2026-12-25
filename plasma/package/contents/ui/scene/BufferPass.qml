// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// A Shadertoy buffer: the pass is drawn offscreen into a float texture at the screen's pixel
// size. `recursive` keeps last frame's texture readable while the new one is drawn, which is
// what lets a buffer read itself (feedback).
Item {
    id: buffer

    property var scene: null
    property string letter
    readonly property var sampler: (scene && scene.bufferSampler(letter)) || ({})
    readonly property alias output: output
    readonly property alias effect: node.effect

    PassNode {
        id: node
        width: buffer.scene ? buffer.scene.width : 1
        height: buffer.scene ? buffer.scene.height : 1
        scene: buffer.scene
        pass: buffer.scene ? buffer.scene.bufferPass(buffer.letter) : null
        label: "Buffer " + buffer.letter
    }

    ShaderEffectSource {
        id: output

        visible: false
        sourceItem: node.effect
        hideSource: true
        // Drawn only when the scene steps (ShadertoyScene.step()): a live recursive source
        // redraws on every frame the screen shows, far above the FPS limit.
        live: false
        recursive: true
        textureSize: buffer.scene ? buffer.scene.pixelSize : Qt.size(1, 1)
        format: ShaderEffectSource.RGBA32F
        // Shadertoy's convention: v = 0 is the bottom row, the same row as fragCoord.y = 0.
        textureMirroring: ShaderEffectSource.NoMirroring
        smooth: buffer.sampler.filter !== "nearest"
        mipmap: buffer.sampler.filter === "mipmap"
        wrapMode: buffer.sampler.wrap === "repeat" ? ShaderEffectSource.Repeat : ShaderEffectSource.ClampToEdge
    }
}
