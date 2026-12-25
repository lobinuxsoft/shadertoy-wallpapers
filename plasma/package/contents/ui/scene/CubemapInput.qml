// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// Qt Quick has no cubemap textures, so the six faces go into one picture, three across and
// two down (+X, -X, +Y on top; -Y, +Z, -Z below). The shader side (CUBE_HELPERS in the app's
// convert.rs) turns a direction into a spot in this picture.
Item {
    id: root

    property var scene: null
    property var input: null
    // The sampler settings, read through an empty object while the input is gone: Qt clears
    // `input` before it destroys this item when the scene changes shader.
    readonly property var sampler: root.input || ({})
    readonly property int face: Math.max(1, first.implicitWidth)
    readonly property alias texture: source
    readonly property vector3d resolution: Qt.vector3d(face, face, 1)

    // Sized from face 0; Shadertoy's faces are square and all the same size.
    Image {
        id: first
        visible: false
        source: root.scene && root.input ? root.scene.fileUrl(root.input.media[0]) : ""
        asynchronous: true
    }

    Item {
        id: atlas
        width: root.face * 3
        height: root.face * 2

        Repeater {
            model: root.input ? root.input.media : []

            Image {
                required property int index
                required property string modelData
                x: (index % 3) * root.face
                y: Math.floor(index / 3) * root.face
                width: root.face
                height: root.face
                source: root.scene ? root.scene.fileUrl(modelData) : ""
                asynchronous: true
                // OpenGL reads a face's first row at t = 0; vflip asks for the bottom row there.
                mirrorVertically: root.sampler.vflip
            }
        }
    }

    ShaderEffectSource {
        id: source

        visible: false
        sourceItem: atlas
        hideSource: true
        live: true
        textureSize: Qt.size(root.face * 3, root.face * 2)
        smooth: root.sampler.filter !== "nearest"
        mipmap: root.sampler.filter === "mipmap"
        wrapMode: ShaderEffectSource.ClampToEdge
    }
}
