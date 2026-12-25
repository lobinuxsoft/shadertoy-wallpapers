// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick
import QtQuick.Window
import org.kde.kirigami as Kirigami
import org.kde.plasma.plasmoid

import "scene"

WallpaperItem {
    id: root

    readonly property string sceneText: configuration.ShaderScene
    readonly property string shaderName: configuration.ShaderName
    readonly property string shaderAuthor: configuration.ShaderAuthor
    readonly property string shaderId: configuration.ShaderId
    readonly property int fpsLimit: Math.max(1, configuration.FpsLimit)
    /// Fraction of the screen's pixels the shader draws at (RenderScale is a percent).
    readonly property real renderScale: Math.min(1, Math.max(0.25, (configuration.RenderScale || 100) / 100))
    /// Shader pixels per item unit: the screen's scale times the render scale.
    readonly property real pixelFactor: Screen.devicePixelRatio * renderScale
    // Without a chosen shader the bundled one plays, so the plugin works before the app is used.
    readonly property var description: {
        if (sceneText.length === 0)
            return { "passes": [{ "kind": "image", "qsb": Qt.resolvedUrl("../shaders/default.frag.qsb").toString(),
                                 "vertex": Qt.resolvedUrl("../shaders/pass.vert.qsb").toString(), "inputs": [] }] };
        try {
            return JSON.parse(sceneText);
        } catch (e) {
            return null;
        }
    }
    /// What this screen's panels leave free, as the desktop reports it. An auto-hide panel takes
    /// nothing; without a desktop behind (the lock screen) it is the whole wallpaper.
    readonly property rect freeArea: {
        const area = parent ? parent.availableScreenRect : undefined;
        return area && area.width > 0 && area.height > 0 ? area : Qt.rect(0, 0, width, height);
    }
    readonly property bool running: description !== null && !scene.failed && visible && !windows.shouldPause
    // The pointer is copied into the scene once per tick: changing a uniform redraws every
    // buffer, so moving the mouse would otherwise run them faster than the FPS limit.
    property vector4d mouse: Qt.vector4d(0, 0, 0, 0)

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

    // At a lower render scale the whole scene, image pass included, draws into a smaller texture
    // that is then stretched over the screen; buffers follow the scene's pixel size.
    Item {
        id: frame
        anchors.fill: parent
        layer.enabled: root.renderScale < 1
        layer.textureSize: Qt.size(Math.max(1, Math.round(width * root.pixelFactor)),
                                   Math.max(1, Math.round(height * root.pixelFactor)))
        layer.smooth: true

        ShadertoyScene {
            id: scene
            anchors.fill: parent
            description: root.description
            pixelRatio: root.pixelFactor
            iFrameRate: root.fpsLimit
            // A new shader starts from frame 0, as on Shadertoy; buffers are created anew with it.
            onDescriptionChanged: {
                iTime = 0;
                iFrame = 0;
                clock.last = 0;
            }
        }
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
            scene.iMouse = root.mouse;
            scene.iTimeDelta = dt;
            scene.iTime += dt;
            scene.iFrame += 1;
            scene.iDate = Qt.vector4d(d.getFullYear(), d.getMonth(), d.getDate(),
                                      d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()
                                      + d.getMilliseconds() / 1000);
            scene.step();
        }
    }

    // Shadertoy's origin is bottom-left; zw stays positive while a button is held.
    HoverHandler {
        id: hover
        onPointChanged: {
            const dpr = root.pixelFactor;
            const p = point.position;
            const held = tap.pressed;
            root.mouse = Qt.vector4d(p.x * dpr, (root.height - p.y) * dpr,
                                     held ? root.mouse.z : -Math.abs(root.mouse.z),
                                     held ? root.mouse.w : -Math.abs(root.mouse.w));
        }
    }

    TapHandler {
        id: tap
        acceptedButtons: Qt.LeftButton
        gesturePolicy: TapHandler.WithinBounds
        onPressedChanged: {
            if (!pressed)
                return;
            const dpr = root.pixelFactor;
            const x = point.position.x * dpr;
            const y = (root.height - point.position.y) * dpr;
            root.mouse = Qt.vector4d(x, y, x, y);
        }
    }

    Text {
        anchors.centerIn: parent
        visible: root.description === null || scene.failed
        width: parent.width * 0.6
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        color: "white"
        textFormat: Text.PlainText
        text: root.description === null
            ? i18n("La configuración del shader está dañada. Volvé a elegirlo desde la app.")
            : i18n("No se pudo cargar el shader:\n%1", scene.log)
    }

    // Panels are drawn over the wallpaper, so the badge keeps to the part they leave free.
    Item {
        x: root.freeArea.x
        y: root.freeArea.y
        width: root.freeArea.width
        height: root.freeArea.height

        AuthorBadge {
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            anchors.margins: Kirigami.Units.largeSpacing * 2
            visible: root.sceneText.length > 0
            shaderName: root.shaderName
            shaderAuthor: root.shaderAuthor
            shaderId: root.shaderId
        }
    }
}
