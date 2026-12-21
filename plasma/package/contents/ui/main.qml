// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick
import QtQuick.Window
import org.kde.kirigami as Kirigami
import org.kde.plasma.plasmoid

WallpaperItem {
    id: root

    readonly property string shaderPath: configuration.ShaderPath
    readonly property string shaderName: configuration.ShaderName
    readonly property string shaderAuthor: configuration.ShaderAuthor
    readonly property string shaderId: configuration.ShaderId
    readonly property int fpsLimit: Math.max(1, configuration.FpsLimit)
    readonly property bool shaderReady: shader.status !== ShaderEffect.Error
    readonly property bool running: shaderReady && visible && !windows.shouldPause

    WindowWatcher {
        id: windows
        screenGeometry: root.parent ? root.parent.screenGeometry : undefined
        pauseOnFullscreen: root.configuration.PauseOnFullscreen
        pauseOnMaximized: root.configuration.PauseOnMaximized
    }

    Rectangle {
        anchors.fill: parent
        color: "black"
    }

    ShaderEffect {
        id: shader

        // Names match the uniform block emitted by the app's GLSL adapter.
        property real iTime: 0
        property real iTimeDelta: 0
        property int iFrame: 0
        property vector3d iResolution: Qt.vector3d(width * Screen.devicePixelRatio,
                                                   height * Screen.devicePixelRatio, 1)
        property vector4d iMouse: Qt.vector4d(0, 0, 0, 0)
        property vector4d iDate: Qt.vector4d(0, 0, 0, 0)

        anchors.fill: parent
        // Without a chosen shader the bundled one plays, so the plugin works before the app is used.
        fragmentShader: root.shaderPath.length > 0
            ? "file://" + encodeURI(root.shaderPath)
            : Qt.resolvedUrl("../shaders/default.frag.qsb")
        blending: false
    }

    Timer {
        id: clock

        property double last: 0

        interval: Math.round(1000 / root.fpsLimit)
        repeat: true
        running: root.running
        // Resuming restarts the delta so a long pause does not jump the animation.
        onRunningChanged: last = 0
        onTriggered: {
            const now = Date.now();
            const dt = last > 0 ? (now - last) / 1000 : 0;
            last = now;
            const d = new Date(now);
            shader.iTimeDelta = dt;
            shader.iTime += dt;
            shader.iFrame += 1;
            shader.iDate = Qt.vector4d(d.getFullYear(), d.getMonth(), d.getDate(),
                                       d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()
                                       + d.getMilliseconds() / 1000);
        }
    }

    // Shadertoy's origin is bottom-left; zw stays positive while a button is held.
    HoverHandler {
        id: hover
        onPointChanged: {
            const dpr = Screen.devicePixelRatio;
            const p = point.position;
            const held = tap.pressed;
            shader.iMouse = Qt.vector4d(p.x * dpr, (root.height - p.y) * dpr,
                                        held ? shader.iMouse.z : -Math.abs(shader.iMouse.z),
                                        held ? shader.iMouse.w : -Math.abs(shader.iMouse.w));
        }
    }

    TapHandler {
        id: tap
        acceptedButtons: Qt.LeftButton
        gesturePolicy: TapHandler.WithinBounds
        onPressedChanged: {
            if (!pressed)
                return;
            const dpr = Screen.devicePixelRatio;
            const x = point.position.x * dpr;
            const y = (root.height - point.position.y) * dpr;
            shader.iMouse = Qt.vector4d(x, y, x, y);
        }
    }

    Text {
        anchors.centerIn: parent
        visible: shader.status === ShaderEffect.Error
        width: parent.width * 0.6
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        color: "white"
        text: i18n("No se pudo cargar el shader:\n%1", shader.log)
    }

    AuthorBadge {
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: Kirigami.Units.largeSpacing * 2
        visible: root.shaderPath.length > 0
        shaderName: root.shaderName
        shaderAuthor: root.shaderAuthor
        shaderId: root.shaderId
    }
}
