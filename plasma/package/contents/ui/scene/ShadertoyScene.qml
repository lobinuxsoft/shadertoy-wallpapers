// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick

// Plays one Shadertoy shader: Volume A, buffers A to D, Cube A, then the image pass, as the app's `root.json`
// describes them. Nothing here depends on Plasma, so plasma/tests/ can run it on its own.
//
// Ordering: a buffer renders when something that reads it is drawn, so a buffer read by a
// later one is fresh that frame, as on Shadertoy. A buffer that reads a later buffer (A reads
// B) can see B one frame newer than Shadertoy would show it.
Item {
    id: root

    /// Parsed scene description; see app/src-tauri/src/description.rs.
    property var description: null
    property real pixelRatio: 1

    property real iTime: 0
    property real iTimeDelta: 0
    property real iFrameRate: 0
    property int iFrame: 0
    property vector4d iMouse: Qt.vector4d(0, 0, 0, 0)
    property vector4d iDate: Qt.vector4d(0, 0, 0, 0)

    readonly property size pixelSize: Qt.size(Math.max(1, Math.round(width * pixelRatio)),
                                              Math.max(1, Math.round(height * pixelRatio)))
    readonly property var passes: description && Array.isArray(description.passes) ? description.passes : []
    readonly property var imagePass: passes.find(p => p.kind === "image") || null
    readonly property var cubePass: passes.find(p => p.kind === "cubemap") || null
    /// Shadertoy draws Cube A at 1024 x 1024 per face.
    property int cubeFaceSize: 1024
    readonly property var cubeBuffer: cubeLoader.item ? cubeLoader.item.output : null
    readonly property var volumePass: passes.find(p => p.kind === "volume") || null
    /// Voxels on each side of Volume A. Shadertoy does not publish its own; shaders read it from
    /// iResolution / iChannelResolution. The app's preview uses the same (VOLUME_SIZE).
    property int volumeSize: 64
    readonly property var volumeBuffer: volumeLoader.item ? volumeLoader.item.output : null

    /// Output of each buffer that exists, by letter.
    readonly property var buffers: ({
        "A": bufferA.item ? bufferA.item.output : null,
        "B": bufferB.item ? bufferB.item.output : null,
        "C": bufferC.item ? bufferC.item.output : null,
        "D": bufferD.item ? bufferD.item.output : null
    })

    readonly property var effects: [volumeLoader.item ? volumeLoader.item.effect : null,
                                    bufferA.item ? bufferA.item.effect : null,
                                    bufferB.item ? bufferB.item.effect : null,
                                    bufferC.item ? bufferC.item.effect : null,
                                    bufferD.item ? bufferD.item.effect : null,
                                    cubeLoader.item ? cubeLoader.item.effect : null,
                                    image.effect].filter(e => e !== null)
    /// Desktop GLSL version the passes need (the app writes 330 or 420 for each), and the one this
    /// OpenGL context has. On an older context the driver would reject a pass on every frame,
    /// which ShaderEffect.status does not report, so the scene draws nothing and says why.
    readonly property int glslNeeded: Math.max(330, ...passes.map(p => p.glsl || 330))
    readonly property bool desktopGL: GraphicsInfo.api === GraphicsInfo.OpenGL
                                      && GraphicsInfo.renderableType !== GraphicsInfo.SurfaceFormatOpenGLES
    /// 0 while unknown (before the scene is in a window, or not desktop OpenGL). Tests set it.
    property int glslAvailable: desktopGL && GraphicsInfo.majorVersion > 0
        ? GraphicsInfo.majorVersion * 100 + GraphicsInfo.minorVersion * 10 : 0
    readonly property bool tooOld: glslAvailable > 0 && glslAvailable < glslNeeded
    readonly property bool failed: tooOld || effects.some(e => e.status === ShaderEffect.Error)
    readonly property string log: tooOld
        ? "Este shader necesita OpenGL " + (glslNeeded / 100).toFixed(1) + " y la placa da OpenGL "
          + (glslAvailable / 100).toFixed(1) + "."
        : effects.filter(e => e.status === ShaderEffect.Error).map(e => e.label + ": " + e.log).join("\n")

    /// Draws every offscreen pass once with the current uniforms. Call it after each change of
    /// iTime / iFrame: the passes' textures are not live, so nothing redraws between steps.
    function step() {
        for (const loader of [volumeLoader, bufferA, bufferB, bufferC, bufferD, cubeLoader]) {
            if (loader.item)
                loader.item.output.scheduleUpdate();
        }
    }

    function bufferPass(letter) {
        return passes.find(p => p.kind === "buffer" && p.buffer === letter) || null;
    }

    /// One buffer texture has one sampler, so the reader that sets it is chosen: the buffer
    /// itself if it reads itself, else the first pass that reads it.
    function bufferSampler(letter) {
        const own = bufferPass(letter);
        const readers = (own ? [own] : []).concat(passes);
        for (const pass of readers) {
            const input = (pass.inputs || []).find(i => i.kind === "buffer" && i.buffer === letter);
            if (input)
                return input;
        }
        return { "filter": "linear", "wrap": "clamp" };
    }

    /// Absolute path to a file URL; URLs (the bundled default shader) pass through.
    function fileUrl(path) {
        if (!path)
            return "";
        if (/^[a-z]+:/.test(path))
            return path;
        return "file://" + path.split("/").map(encodeURIComponent).join("/");
    }

    Loader {
        id: bufferA
        active: !root.tooOld && root.bufferPass("A") !== null
        sourceComponent: Component {
            BufferPass { scene: root; letter: "A" }
        }
    }
    Loader {
        id: bufferB
        active: !root.tooOld && root.bufferPass("B") !== null
        sourceComponent: Component {
            BufferPass { scene: root; letter: "B" }
        }
    }
    Loader {
        id: bufferC
        active: !root.tooOld && root.bufferPass("C") !== null
        sourceComponent: Component {
            BufferPass { scene: root; letter: "C" }
        }
    }
    Loader {
        id: bufferD
        active: !root.tooOld && root.bufferPass("D") !== null
        sourceComponent: Component {
            BufferPass { scene: root; letter: "D" }
        }
    }

    Loader {
        id: volumeLoader
        active: !root.tooOld && root.volumePass !== null
        sourceComponent: Component {
            VolumePass { scene: root }
        }
    }

    Loader {
        id: cubeLoader
        active: !root.tooOld && root.cubePass !== null
        sourceComponent: Component {
            CubePass { scene: root }
        }
    }

    PassNode {
        id: image
        anchors.fill: parent
        scene: root
        pass: root.tooOld ? null : root.imagePass
        visible: !root.tooOld
        label: "Image"
    }
}
