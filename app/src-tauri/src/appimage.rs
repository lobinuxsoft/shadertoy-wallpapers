//! Run as an AppImage, the app starts with the AppImage's own libraries and GTK files in its
//! environment: `LD_LIBRARY_PATH`, `XDG_DATA_DIRS`, `GTK_PATH` and others point inside the mounted
//! image. A system program the app runs, such as `qsb` or the browser, must not inherit them: it would load the
//! AppImage's older copies of glib, ICU or zstd instead of its own and can fail to start.

use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// Where the AppImage is mounted while it runs, if the app runs from one.
pub fn appdir() -> Option<PathBuf> {
    std::env::var_os("APPDIR").filter(|d| !d.is_empty()).map(PathBuf::from)
}

/// The file to run to start this app again: the AppImage itself (its mount goes away when this
/// process ends), or else this executable.
pub fn self_path() -> std::io::Result<PathBuf> {
    match std::env::var_os("APPIMAGE").filter(|p| !p.is_empty()) {
        Some(path) => Ok(PathBuf::from(path)),
        None => std::env::current_exe(),
    }
}

/// The environment changes that give a system program the system's own: each variable that
/// points inside `appdir` loses those entries, and goes when none is left. `GTK_THEME` goes too:
/// the AppImage's start script always sets it, and a GTK browser would drop the user's theme.
fn host_env(vars: impl Iterator<Item = (OsString, OsString)>, appdir: &Path) -> Vec<(OsString, Option<OsString>)> {
    let inside = |entry: &str| !entry.is_empty() && Path::new(entry).starts_with(appdir);
    let mut changes = Vec::new();
    for (name, value) in vars {
        if name == "APPDIR" || name == "GTK_THEME" {
            changes.push((name, None));
            continue;
        }
        let Some(text) = value.to_str() else { continue };
        if !text.split(':').any(inside) {
            continue;
        }
        let kept: Vec<&str> = text.split(':').filter(|e| !e.is_empty() && !inside(e)).collect();
        changes.push((name, if kept.is_empty() { None } else { Some(kept.join(":").into()) }));
    }
    changes
}

/// A command for a program of the system, with the system's environment when the app runs from
/// an AppImage.
pub fn host_command(program: impl AsRef<std::ffi::OsStr>) -> tokio::process::Command {
    let mut command = tokio::process::Command::new(program);
    if let Some(dir) = appdir() {
        for (name, value) in host_env(std::env::vars_os(), &dir) {
            match value {
                Some(v) => command.env(name, v),
                None => command.env_remove(name),
            };
        }
    }
    command
}

/// Whether `dir` is part of the mounted AppImage, so not a folder of the system.
pub fn is_inside(dir: &Path) -> bool {
    appdir().is_some_and(|app| dir.starts_with(app))
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn system_programs_lose_the_appimage_paths() {
        let app = Path::new("/tmp/.mount_abc");
        let vars = [
            ("LD_LIBRARY_PATH", "/tmp/.mount_abc/usr/lib/:/tmp/.mount_abc/lib64/:"),
            ("XDG_DATA_DIRS", "/tmp/.mount_abc/usr/share:/usr/local/share:/usr/share"),
            ("GTK_PATH", "/tmp/.mount_abc//usr/lib/gtk-3.0"),
            ("APPDIR", "/tmp/.mount_abc"),
            ("GTK_THEME", "Adwaita:light"),
            ("HOME", "/home/me"),
            ("PATH", "/usr/bin:/bin"),
        ]
        .map(|(k, v)| (OsString::from(k), OsString::from(v)));
        let changes = host_env(vars.into_iter(), app);
        let get = |name: &str| changes.iter().find(|(k, _)| k == name).map(|(_, v)| v.clone());
        assert_eq!(get("LD_LIBRARY_PATH"), Some(None));
        assert_eq!(get("XDG_DATA_DIRS"), Some(Some("/usr/local/share:/usr/share".into())));
        assert_eq!(get("GTK_PATH"), Some(None));
        assert_eq!(get("APPDIR"), Some(None));
        assert_eq!(get("GTK_THEME"), Some(None));
        assert_eq!(get("HOME"), None);
        assert_eq!(get("PATH"), None);
    }
}
