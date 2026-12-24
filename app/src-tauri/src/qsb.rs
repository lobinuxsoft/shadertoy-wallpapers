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
    // the time (uint, bit operations, texelFetch). SPIR-V (Vulkan) is always generated; 300 es,
    // 330 and 420 cover Qt's OpenGL ES and OpenGL back ends, the only others Plasma runs on
    // Linux. Qt picks the highest version the OpenGL context has: 420 where it can, since GLSL
    // ES functions such as packHalf2x16 only exist from desktop GLSL 4.20 (the 330 copy calls
    // them all the same and the driver rejects it). Below OpenGL 4.2 it takes 330, and the
    // plugin refuses a pass that needs 420 (convert::desktop_glsl) before the driver sees it.
    let result = Command::new(qsb)
        .args(["--glsl", "300 es,330,420"])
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
