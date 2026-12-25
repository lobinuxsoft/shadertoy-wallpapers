//! Wayland desktops (KDE included) take a window's icon and name from the `.desktop` file named
//! after the window's app id. GTK announces this app by its program name, `shadertoy-wallpapers`,
//! and the .deb/.rpm install `shadertoy-wallpapers.desktop` (the bundle's `productName`), so the
//! two match. Run from a build folder (`tauri dev`), or from a copy no package installed, nothing
//! matches and the window gets a generic icon: the app then writes a hidden entry of its own,
//! with the icon, and takes it away again once a package provides the real one.

use std::io;
use std::path::{Path, PathBuf};

/// The app id GTK announces, and the name of the `.desktop` file that goes with it.
pub const APP_ID: &str = "shadertoy-wallpapers";
/// Marks the entry the app wrote, so it never touches one the user made.
const MARKER: &str = "X-Shadertoy-Wallpapers-Written-By-App=true";
static ICON: &[u8] = include_bytes!("../icons/128x128@2x.png");

/// Sets the program name GTK turns into the Wayland app id, whatever the executable is called.
pub fn announce() {
    glib::set_prgname(Some(APP_ID));
}

/// Writes or removes the app's own hidden entry; see the module comment.
pub fn ensure_entry() -> io::Result<()> {
    let Some(data_home) = dirs::data_dir() else { return Ok(()) };
    let exe = crate::appimage::self_path()?;
    sync_entry(&data_home, &system_data_dirs(), &exe)
}

fn system_data_dirs() -> Vec<PathBuf> {
    let dirs = std::env::var("XDG_DATA_DIRS").ok().filter(|d| !d.is_empty());
    let dirs = dirs.as_deref().unwrap_or("/usr/local/share:/usr/share");
    // From an AppImage, its own share/ comes first and holds this app's entry: not the system's.
    std::env::split_paths(dirs).filter(|d| !crate::appimage::is_inside(d)).collect()
}

fn entry_name() -> String {
    format!("{APP_ID}.desktop")
}

fn sync_entry(data_home: &Path, system: &[PathBuf], exe: &Path) -> io::Result<()> {
    let own = data_home.join("applications").join(entry_name());
    let icon = data_home.join("icons/hicolor/256x256/apps").join(format!("{APP_ID}.png"));
    let ours = std::fs::read_to_string(&own).ok().map(|text| text.contains(MARKER));
    let installed = system.iter().any(|dir| dir.join("applications").join(entry_name()).is_file());
    if installed {
        // A package has the real entry; the user's copy, if any, would hide it from the menu.
        if ours == Some(true) {
            std::fs::remove_file(&own)?;
            let _ = std::fs::remove_file(&icon);
        }
        return Ok(());
    }
    if ours == Some(false) {
        return Ok(());
    }
    let text = format!(
        "[Desktop Entry]\nType=Application\nName=Shadertoy Wallpapers\nExec={exe}\nIcon={icon}\n\
         StartupWMClass={APP_ID}\nNoDisplay=true\nTerminal=false\n{MARKER}\n",
        exe = exe.display(),
        icon = icon.display(),
    );
    if std::fs::read(&icon).ok().as_deref() != Some(ICON) {
        if let Some(dir) = icon.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(&icon, ICON)?;
    }
    if std::fs::read_to_string(&own).ok().as_deref() != Some(text.as_str()) {
        if let Some(dir) = own.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(&own, text)?;
    }
    Ok(())
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn writes_a_hidden_entry_until_a_package_brings_one() {
        let root = std::env::temp_dir().join(format!("desktop-entry-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let home = root.join("home");
        let system = root.join("usr/share");
        let exe = Path::new("/build/target/debug/shadertoy-wallpapers");
        let own = home.join("applications/shadertoy-wallpapers.desktop");

        // From a build folder: a hidden entry with the icon, named after the app id.
        sync_entry(&home, std::slice::from_ref(&system), exe).unwrap();
        let text = std::fs::read_to_string(&own).unwrap();
        assert!(text.contains("NoDisplay=true") && text.contains("Exec=/build/target/debug/shadertoy-wallpapers"));
        assert!(home.join("icons/hicolor/256x256/apps/shadertoy-wallpapers.png").is_file());

        // Once a package installs the real one, the app's own goes, so the menu shows the package's.
        std::fs::create_dir_all(system.join("applications")).unwrap();
        std::fs::write(system.join("applications/shadertoy-wallpapers.desktop"), "[Desktop Entry]\n").unwrap();
        sync_entry(&home, std::slice::from_ref(&system), exe).unwrap();
        assert!(!own.exists());

        // An entry the user wrote is never touched.
        std::fs::remove_file(system.join("applications/shadertoy-wallpapers.desktop")).unwrap();
        std::fs::write(&own, "[Desktop Entry]\nName=Mine\n").unwrap();
        sync_entry(&home, std::slice::from_ref(&system), exe).unwrap();
        assert_eq!(std::fs::read_to_string(&own).unwrap(), "[Desktop Entry]\nName=Mine\n");
        let _ = std::fs::remove_dir_all(&root);
    }
}
