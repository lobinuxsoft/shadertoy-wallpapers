// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

// Loads a scene with buffers and never steps it: nothing should redraw. A pass texture that
// redraws on its own (a live recursive ShaderEffectSource) keeps the GPU busy at the screen's
// refresh rate, whatever the FPS limit says. Prints "IDLE FPS <n>".
//
// Arguments after the file: <scene.json>

import QtQuick
import QtQuick.Window
import "../package/contents/ui/scene"

Window {
    id: window

    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    property int swapped: 0
    property double started: 0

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
        anchors.fill: parent
        pixelRatio: 1
        description: window.load(window.args[0])
    }

    onFrameSwapped: swapped += 1

    Timer {
        interval: 1000
        running: true
        onTriggered: {
            window.swapped = 0;
            window.started = Date.now();
            measure.start();
        }
    }

    Timer {
        id: measure
        interval: 2000
        onTriggered: {
            console.log("IDLE FPS " + (window.swapped * 1000 / (Date.now() - window.started)).toFixed(1));
            Qt.quit();
        }
    }
}
