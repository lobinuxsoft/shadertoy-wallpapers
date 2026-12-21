// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Lobinux

import QtQuick
import org.kde.kirigami as Kirigami

// Always on: crediting the shader's author is a project rule, not a setting.
Rectangle {
    id: badge

    property string shaderName
    property string shaderAuthor
    property string shaderId

    implicitWidth: label.implicitWidth + Kirigami.Units.largeSpacing * 2
    implicitHeight: label.implicitHeight + Kirigami.Units.smallSpacing * 2
    radius: Kirigami.Units.cornerRadius
    color: Qt.rgba(0, 0, 0, 0.45)

    Text {
        id: label
        anchors.centerIn: parent
        color: "white"
        textFormat: Text.PlainText
        font.pointSize: Kirigami.Theme.smallFont.pointSize
        text: {
            const name = badge.shaderName || i18n("Sin nombre");
            const author = badge.shaderAuthor || i18n("autor desconocido");
            const link = badge.shaderId ? "  ·  shadertoy.com/view/" + badge.shaderId : "";
            return i18n("«%1» por %2", name, author) + link;
        }
    }
}
