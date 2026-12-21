// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

// Renders a scene.json outside Plasma, for a given number of frames, and saves a screenshot.
// Run through plasma/tests/run_scene_test.sh, which builds the fixtures and checks the pixels.
//
// Arguments after the file: <scene.json> <frames> <output.png>

import QtQuick
import QtQuick.Window
import "../package/contents/ui/scene"

Window {
    id: window

    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    property int rendered: 0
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
        id: scene
        anchors.fill: parent
        pixelRatio: 1
        description: window.load(window.args[0])
    }

    onFrameSwapped: {
        rendered += 1;
        if (rendered < Number(args[1])) {
            const now = Date.now();
            if (started === 0)
                started = now;
            scene.iTimeDelta = 1 / 60;
            scene.iTime = (now - started) / 1000;
            scene.iFrame += 1;
            return;
        }
        if (rendered === Number(args[1])) {
            if (scene.failed)
                console.log("SCENE ERROR " + scene.log);
            console.log("FRAMES " + scene.iFrame);
            contentItem.grabToImage(result => {
                result.saveToFile(args[2]);
                Qt.quit();
            });
        }
    }
}
