// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

// Plays a scene that needs desktop GLSL 4.20 as if the OpenGL context only had 3.3: the scene
// should draw nothing (the driver would reject the shader on every frame) and say why. Prints
// "OLD GL <failed> <log>".
//
// Arguments after the file: <scene.json>

import QtQuick
import QtQuick.Window
import "../package/contents/ui/scene"

Window {
    id: window

    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    property int steps: 0

    width: 320
    height: 160
    visible: true
    color: "black"

    function load(path) {
        const request = new XMLHttpRequest();
        request.open("GET", "file://" + path, false);
        request.send(null);
        return JSON.parse(request.responseText);
    }

    ShadertoyScene {
        id: scene
        anchors.fill: parent
        pixelRatio: 1
        glslAvailable: 330
        description: window.load(window.args[0])
    }

    Timer {
        interval: 100
        repeat: true
        running: true
        onTriggered: {
            scene.step();
            window.steps += 1;
            if (window.steps === 8) {
                console.log("OLD GL " + scene.failed + " " + scene.log + " needs " + scene.glslNeeded);
                Qt.quit();
            }
        }
    }
}
