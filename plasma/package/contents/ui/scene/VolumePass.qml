// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// Shadertoy's Volume A: the pass draws its 3D texture into one float texture with the slices
// side by side (n * n wide, n high), which the other passes read as a volume (VOLUME_HELPERS
// in the app's convert.rs). `recursive` lets it read its own last frame, like a buffer.
Item {
    id: volume

    property var scene: null
    readonly property int size: scene ? scene.volumeSize : 1
    readonly property alias output: output
    readonly property alias effect: node.effect

    PassNode {
        id: node
        width: volume.size * volume.size
        height: volume.size
        scene: volume.scene
        pass: volume.scene ? volume.scene.volumePass : null
        label: "Volume A"
        resolution: Qt.vector3d(volume.size, volume.size, volume.size)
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
        textureSize: Qt.size(volume.size * volume.size, volume.size)
        format: ShaderEffectSource.RGBA32F
        // Row 0 is fragCoord.y = 0, as for buffers; reads use texelFetch, so no filtering.
        textureMirroring: ShaderEffectSource.NoMirroring
        smooth: false
        wrapMode: ShaderEffectSource.ClampToEdge
    }
}
