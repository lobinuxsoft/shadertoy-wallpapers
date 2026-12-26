// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

// Changes the scene from one shader to the next, as the wallpaper does when another shader is
// picked, and prints "SCENE <file>" as each one loads and "SWITCHED <n>" at the end. The script fails on any warning printed meanwhile, such as
// a binding that reads the old shader's input after it is gone.
//
// Arguments after the file: <scene.json> <scene.json> ... ("none" is a wallpaper with no shader to draw)

import QtQuick
import QtQuick.Window
import "../package/contents/ui/scene"

Window {
    id: window

    readonly property var args: Qt.application.arguments.slice(Qt.application.arguments.indexOf("--") + 1)
    property int index: 0

    width: 320
    height: 160
    visible: true
    color: "black"

    function load(path) {
        if (path === "none")
            return null;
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
        Component.onCompleted: console.log("SCENE " + window.args[0])
    }

    Timer {
        interval: 400
        repeat: true
        running: true
        onTriggered: {
            scene.step();
            window.index += 1;
            if (window.index > window.args.length) {
                console.log("SWITCHED " + (window.index - 1));
                Qt.quit();
                return;
            }
            const next = window.args[window.index % window.args.length];
            console.log("SCENE " + next);
            scene.description = window.load(next);
        }
    }
}
