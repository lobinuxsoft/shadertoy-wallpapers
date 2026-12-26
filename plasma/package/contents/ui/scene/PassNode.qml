// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// One render pass: its ShaderEffect plus the four channel inputs that feed it. The inputs are
// siblings of the effect, not children, so they never end up drawn into a buffer.
Item {
    id: node

    property var scene: null
    property var pass: null
    property string label
    /// Pixel size the pass draws at; the screen's unless set (Cube A sets one face).
    property var resolution: undefined
    readonly property alias effect: effect

    function inputFor(channel) {
        return node.pass ? (node.pass.inputs || []).find(i => i.channel === channel) || null : null;
    }

    ChannelInput { id: channel0; scene: node.scene; input: node.inputFor(0) }
    ChannelInput { id: channel1; scene: node.scene; input: node.inputFor(1) }
    ChannelInput { id: channel2; scene: node.scene; input: node.inputFor(2) }
    ChannelInput { id: channel3; scene: node.scene; input: node.inputFor(3) }

    ShaderEffect {
        id: effect

        readonly property string label: node.label

        // Names match the uniform block and samplers emitted by the app's convert.rs.
        property real iTime: node.scene ? node.scene.iTime : 0
        property real iTimeDelta: node.scene ? node.scene.iTimeDelta : 0
        property real iFrameRate: node.scene ? node.scene.iFrameRate : 0
        property int iFrame: node.scene ? node.scene.iFrame : 0
        property vector4d iMouse: node.scene ? node.scene.iMouse : Qt.vector4d(0, 0, 0, 0)
        property vector4d iDate: node.scene ? node.scene.iDate : Qt.vector4d(0, 0, 0, 0)
        property vector3d iResolution: node.resolution !== undefined
            ? node.resolution
            : node.scene ? Qt.vector3d(node.scene.pixelSize.width, node.scene.pixelSize.height, 1)
            : Qt.vector3d(1, 1, 1)
        property vector3d iChannelResolution0: channel0.resolution
        property vector3d iChannelResolution1: channel1.resolution
        property vector3d iChannelResolution2: channel2.resolution
        property vector3d iChannelResolution3: channel3.resolution
        property var iChannel0: channel0.texture
        property var iChannel1: channel1.texture
        property var iChannel2: channel2.texture
        property var iChannel3: channel3.texture

        anchors.fill: parent
        fragmentShader: node.pass && node.pass.qsb ? node.scene.fileUrl(node.pass.qsb) : ""
        // Shaders saved before the app compiled one have only GLSL 330 and go with Qt's own.
        vertexShader: node.pass && node.pass.vertex ? node.scene.fileUrl(node.pass.vertex) : ""
        blending: false
        // Without a shader Qt puts one of its own, which reads `source`. Drawing it even once leaves the
        // effect unable to take the real one when it comes ("Failed to build graphics pipeline state").
        property var source: null
        visible: fragmentShader.toString().length > 0
    }
}
