//! What the app can tell about the machine's graphics when the preview gets no WebGL2: the
//! WebKit settings that turn it off, a container without the GPU, an NVIDIA driver.
//!
//! WebKitGTK's DMA-BUF renderer leaves many machines (NVIDIA above all) without WebGL. It can
//! only be turned off before WebKit starts, with `WEBKIT_DISABLE_DMABUF_RENDERER=1`, so when the
//! preview gets no WebGL2 the app starts itself again with it, once, and keeps doing so on later
//! starts (a marker file in the data folder). Setting the variable in this process would need
//! `unsafe`, which the crate forbids.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Report {
    /// Short facts, as found.
    pub facts: Vec<String>,
    /// What to try first, if something points to a cause.
    pub hint: Option<String>,
}

/// Environment variables that change how WebKitGTK draws.
const VARIABLES: &[&str] = &[
    "WEBKIT_DISABLE_COMPOSITING_MODE",
    "WEBKIT_DISABLE_DMABUF_RENDERER",
    "LIBGL_ALWAYS_SOFTWARE",
    "GDK_BACKEND",
    "XDG_SESSION_TYPE",
    "__NV_PRIME_RENDER_OFFLOAD",
    "__GLX_VENDOR_LIBRARY_NAME",
];

const DMABUF: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";

fn marker() -> Option<PathBuf> {
    crate::paths::data_root().ok().map(|d| d.join("webkit-dmabuf-off"))
}

fn dmabuf_off() -> bool {
    std::env::var_os(DMABUF).is_some_and(|v| !v.is_empty() && v != "0")
}

/// The same program with the same arguments, and the DMA-BUF renderer off.
fn relaunch() -> std::io::Result<std::process::Child> {
    // From an AppImage, the AppImage itself: its mount is gone once this process ends.
    Command::new(crate::appimage::self_path()?).args(std::env::args_os().skip(1)).env(DMABUF, "1").spawn()
}

/// On start: if an earlier run found WebGL2 only with the DMA-BUF renderer off, runs the app
/// again that way and returns its exit code.
pub fn relaunch_if_marked() -> Option<i32> {
    if !cfg!(target_os = "linux") || dmabuf_off() || !marker().is_some_and(|m| m.exists()) {
        return None;
    }
    let status = relaunch().ok()?.wait().ok()?;
    Some(status.code().unwrap_or(1))
}

/// After the preview found no WebGL2: starts the app again with the DMA-BUF renderer off and
/// remembers that. False when it is already off, so there is nothing left to try this way.
pub fn retry_without_dmabuf() -> crate::error::Result<bool> {
    if !cfg!(target_os = "linux") || dmabuf_off() {
        return Ok(false);
    }
    if let Some(marker) = marker() {
        if let Some(dir) = marker.parent() {
            std::fs::create_dir_all(dir)?;
        }
        std::fs::write(&marker, b"WebGL2 only works here with WEBKIT_DISABLE_DMABUF_RENDERER=1\n")?;
    }
    relaunch()?;
    Ok(true)
}

pub fn report() -> Report {
    let env = |name: &str| std::env::var(name).ok().filter(|v| !v.is_empty());
    let render_nodes = std::fs::read_dir("/dev/dri")
        .map(|dir| {
            dir.filter_map(|e| e.ok())
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|n| n.starts_with("renderD") || n.starts_with("card"))
                .count()
        })
        .unwrap_or(0);
    let container = Path::new("/run/.containerenv").exists() || Path::new("/.dockerenv").exists() || env("CONTAINER_ID").is_some();
    let nvidia = Path::new("/proc/driver/nvidia/version").exists();
    build(
        VARIABLES.iter().map(|name| (*name, env(name))).collect(),
        container,
        env("CONTAINER_ID").or_else(|| env("TOOLBOX_PATH").map(|_| "toolbox".to_owned())),
        render_nodes,
        nvidia,
    )
}

fn build(
    variables: Vec<(&str, Option<String>)>,
    container: bool,
    container_name: Option<String>,
    render_nodes: usize,
    nvidia: bool,
) -> Report {
    let mut facts = Vec::new();
    let set = |name: &str| variables.iter().find(|(n, _)| *n == name).and_then(|(_, v)| v.clone());
    for (name, value) in &variables {
        if let Some(value) = value {
            facts.push(format!("{name}={value}"));
        }
    }
    if container {
        facts.push(match &container_name {
            Some(name) => format!("la app corre dentro de un contenedor ({name})"),
            None => "la app corre dentro de un contenedor".to_owned(),
        });
    }
    facts.push(if render_nodes == 0 { "no ve ninguna GPU en /dev/dri".to_owned() } else { "ve la GPU en /dev/dri".to_owned() });
    if nvidia {
        facts.push("driver de NVIDIA".to_owned());
    }

    let off = |v: Option<String>| v.is_some_and(|v| v != "0");
    let hint = if off(set("WEBKIT_DISABLE_COMPOSITING_MODE")) {
        Some("Probá abrir la app sin WEBKIT_DISABLE_COMPOSITING_MODE: puede dejar a WebKitGTK sin WebGL.".to_owned())
    } else if off(set("LIBGL_ALWAYS_SOFTWARE")) {
        Some("LIBGL_ALWAYS_SOFTWARE puede dejar a WebKitGTK sin WebGL2: probá abrir la app sin esa variable.".to_owned())
    } else if container && nvidia {
        Some(
            "La app corre en un contenedor y la PC usa NVIDIA: el contenedor necesita los drivers de NVIDIA \
             (por ejemplo, distrobox create --nvidia), o compilá y abrí la app fuera de él."
                .to_owned(),
        )
    } else if render_nodes == 0 {
        Some(if container {
            "El contenedor no tiene acceso a la GPU: compilá o abrí la app fuera de él, o dale /dev/dri.".to_owned()
        } else {
            "No se ve ninguna GPU en /dev/dri.".to_owned()
        })
    } else if !off(set("WEBKIT_DISABLE_DMABUF_RENDERER")) {
        Some(
            "Probá abrir la app con WEBKIT_DISABLE_DMABUF_RENDERER=1 adelante; arregla WebGL en muchos equipos, sobre todo con NVIDIA."
                .to_owned(),
        )
    } else {
        None
    };
    Report { facts, hint }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::build;

    #[test]
    fn hints_follow_the_likeliest_cause() {
        let report = build(vec![("WEBKIT_DISABLE_COMPOSITING_MODE", Some("1".into()))], false, None, 2, false);
        assert!(report.hint.unwrap().contains("WEBKIT_DISABLE_COMPOSITING_MODE"));
        assert!(report.facts.contains(&"WEBKIT_DISABLE_COMPOSITING_MODE=1".to_owned()));

        let report = build(vec![], true, Some("fedora".into()), 0, false);
        assert!(report.hint.unwrap().starts_with("El contenedor"));
        assert!(report.facts.iter().any(|f| f.contains("(fedora)")));

        let report = build(vec![], true, None, 2, true);
        assert!(report.hint.unwrap().contains("--nvidia"));

        let report = build(vec![], false, None, 2, true);
        assert!(report.hint.unwrap().contains("WEBKIT_DISABLE_DMABUF_RENDERER=1"));

        let report = build(vec![("WEBKIT_DISABLE_DMABUF_RENDERER", Some("1".into()))], false, None, 2, false);
        assert_eq!(report.hint, None);
    }
}
