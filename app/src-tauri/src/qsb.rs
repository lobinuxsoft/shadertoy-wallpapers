//! Compiles the adapted GLSL into a `.qsb` pack with Qt Shader Tools.

use std::path::{Path, PathBuf};

use tokio::process::Command;

use crate::error::{Error, Result};

/// Distros ship qsb outside PATH (Fedora: /usr/lib64/qt6/bin), so known spots are probed too.
const NAMES: &[&str] = &["qsb", "qsb-qt6", "qsb6"];
const DIRS: &[&str] = &["/usr/lib64/qt6/bin", "/usr/lib/qt6/bin", "/usr/lib/x86_64-linux-gnu/qt6/bin"];

pub fn locate() -> Option<PathBuf> {
    let path_dirs = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).collect::<Vec<_>>())
        .unwrap_or_default();
    path_dirs
        .into_iter()
        .chain(DIRS.iter().map(PathBuf::from))
        .flat_map(|dir| NAMES.iter().map(move |name| dir.join(name)))
        .find(|candidate| candidate.is_file())
}

pub async fn compile(source: &Path, output: &Path) -> Result<()> {
    let qsb = locate().ok_or(Error::QsbMissing)?;
    // Not `--qt6`: it also targets GLSL 100 es / 120, which reject what Shadertoy code uses all
    // the time (uint, bit operations, texelFetch). SPIR-V (Vulkan) is always generated; 330 and
    // 300 es cover Qt's OpenGL and OpenGL ES back ends, the only others Plasma runs on Linux.
    let result = Command::new(qsb)
        .args(["--glsl", "300 es,330"])
        .arg("-o")
        .arg(output)
        .arg(source)
        .output()
        .await?;
    if result.status.success() {
        Ok(())
    } else {
        Err(Error::Qsb(String::from_utf8_lossy(&result.stderr).trim().to_owned()))
    }
}
