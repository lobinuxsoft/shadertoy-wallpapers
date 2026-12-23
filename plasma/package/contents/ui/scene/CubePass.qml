// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// Shadertoy's Cube A: the pass draws the six faces into one float texture, three across and
// two down, which the other passes read as a cubemap (CUBE_HELPERS in the app's convert.rs).
// `recursive` lets it read its own last frame, like a buffer.
Item {
    id: cube

    property var scene: null
    readonly property int face: scene ? scene.cubeFaceSize : 1
    readonly property alias output: output
    readonly property alias effect: node.effect

    PassNode {
        id: node
        width: cube.face * 3
        height: cube.face * 2
        scene: cube.scene
        pass: cube.scene ? cube.scene.cubePass : null
        label: "Cube A"
        resolution: Qt.vector3d(cube.face, cube.face, 1)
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
        textureSize: Qt.size(cube.face * 3, cube.face * 2)
        format: ShaderEffectSource.RGBA16F
        smooth: true
        wrapMode: ShaderEffectSource.ClampToEdge
    }
}
