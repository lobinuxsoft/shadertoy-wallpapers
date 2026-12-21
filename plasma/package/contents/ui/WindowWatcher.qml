// SPDX-License-Identifier: GPL-2.0-or-later
// SPDX-FileCopyrightText: 2018 Rog131 <samrog131@hotmail.com>
// SPDX-FileCopyrightText: 2019 adhe <adhemarks2@gmail.com>
// SPDX-FileCopyrightText: 2024 Luis Bocanegra <luisbocanegra17b@gmail.com>
// SPDX-FileCopyrightText: 2026 Lobinux
//
// Trimmed from WindowModel.qml in y4my4my4m/kde-shader-wallpaper: only the
// fullscreen and maximized checks, on the current desktop, activity and screen.

import QtQuick
import org.kde.taskmanager as TaskManager
import org.kde.kwindowsystem

Item {
    id: watcher

    property var screenGeometry
    property bool pauseOnFullscreen: true
    property bool pauseOnMaximized: false
    property bool shouldPause: false

    function refresh() {
        let fullscreen = false;
        let maximized = false;
        if (!KWindowSystem.showingDesktop) {
            for (let i = 0; i < tasks.count; i++) {
                const task = tasks.index(i, 0);
                if (!tasks.data(task, TaskManager.AbstractTasksModel.IsWindow)
                        || tasks.data(task, TaskManager.AbstractTasksModel.IsMinimized)
                        || tasks.data(task, TaskManager.AbstractTasksModel.IsHidden))
                    continue;
                fullscreen = fullscreen || !!tasks.data(task, TaskManager.AbstractTasksModel.IsFullScreen);
                maximized = maximized || !!tasks.data(task, TaskManager.AbstractTasksModel.IsMaximized);
            }
        }
        shouldPause = (pauseOnFullscreen && fullscreen) || (pauseOnMaximized && maximized);
    }

    onPauseOnFullscreenChanged: refresh()
    onPauseOnMaximizedChanged: refresh()
    onScreenGeometryChanged: refresh()

    Connections {
        target: KWindowSystem
        function onShowingDesktopChanged() {
            watcher.refresh();
        }
    }

    TaskManager.VirtualDesktopInfo {
        id: desktops
    }

    TaskManager.ActivityInfo {
        id: activities
    }

    TaskManager.TasksModel {
        id: tasks
        groupMode: TaskManager.TasksModel.GroupDisabled
        virtualDesktop: desktops.currentDesktop
        activity: activities.currentActivity
        screenGeometry: watcher.screenGeometry
        filterByVirtualDesktop: true
        filterByActivity: true
        filterByScreen: true
        filterMinimized: true
        onDataChanged: watcher.refresh()
        onCountChanged: watcher.refresh()
        onActiveTaskChanged: watcher.refresh()
    }
}
