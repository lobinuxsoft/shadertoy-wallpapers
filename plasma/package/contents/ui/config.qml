// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick
import QtQuick.Controls as QQC2
import QtQuick.Layouts
import org.kde.kirigami as Kirigami

// Shader choice lives in the app; this page only tunes playback.
Kirigami.FormLayout {
    id: page

    property string cfg_ShaderScene
    property string cfg_ShaderId
    property string cfg_ShaderName
    property string cfg_ShaderAuthor
    property alias cfg_FpsLimit: fps.value
    property int cfg_RenderScale
    property alias cfg_PauseOnFullscreen: pauseFullscreen.checked
    property alias cfg_PauseOnMaximized: pauseMaximized.checked

    QQC2.Label {
        Kirigami.FormData.label: i18n("Shader:")
        textFormat: Text.PlainText
        text: page.cfg_ShaderScene.length > 0
            ? i18n("«%1» por %2", page.cfg_ShaderName, page.cfg_ShaderAuthor)
            : i18n("Ninguno. Elegilo desde la app Shadertoy Wallpapers.")
    }

    QQC2.SpinBox {
        id: fps
        Kirigami.FormData.label: i18n("Límite de FPS:")
        from: 1
        to: 144
    }

    QQC2.ComboBox {
        id: scale
        Kirigami.FormData.label: i18n("Resolución:")
        readonly property var values: [100, 75, 50, 33, 25]
        model: values.map(v => v === 100 ? i18n("Completa") : i18n("%1 %", v))
        currentIndex: Math.max(0, values.indexOf(page.cfg_RenderScale))
        onActivated: index => page.cfg_RenderScale = values[index]
    }

    QQC2.Label {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        text: i18n("El shader se dibuja con menos píxeles y se agranda: a la mitad cuesta cerca de la cuarta parte. Bajar los FPS también ayuda.")
    }

    QQC2.CheckBox {
        id: pauseFullscreen
        Kirigami.FormData.label: i18n("Pausar:")
        text: i18n("Con una ventana a pantalla completa")
    }

    QQC2.CheckBox {
        id: pauseMaximized
        text: i18n("Con una ventana maximizada")
    }
}
