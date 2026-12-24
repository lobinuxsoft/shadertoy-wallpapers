//! The Plasma wallpaper plugin ships inside the app: on each start the app makes sure the copy in
//! `~/.local/share/plasma/wallpapers/<id>/` (where `kpackagetool6` installs it too) is the one it
//! carries, so updating the app updates the plugin, however the app was installed.

use std::path::{Path, PathBuf};

use include_dir::{include_dir, Dir, DirEntry};
use serde::Serialize;
use sha2::{Digest, Sha256};
use tokio::fs;

use crate::error::{Error, Result};

static PACKAGE: Dir<'_> = include_dir!("$CARGO_MANIFEST_DIR/../../plasma/package");

/// Must match `KPlugin.Id` in `plasma/package/metadata.json`.
const ID: &str = "ar.lobinux.shadertoywallpaper";
/// Written next to the installed plugin: the hash of the files the app installed.
const MARKER: &str = ".shadertoy-wallpapers-installed";
const DEFAULT_SHADER: &str = "contents/shaders/default.frag";
const VERTEX_SHADER: &str = "contents/shaders/pass.vert";

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Sync {
    /// The installed plugin already is this app's.
    Current,
    /// There was none; now there is.
    Installed,
    /// There was another version (or one installed by hand); it was replaced.
    Updated,
}

fn files() -> Vec<(&'static Path, &'static [u8])> {
    fn walk(dir: &'static Dir<'static>, out: &mut Vec<(&'static Path, &'static [u8])>) {
        for entry in dir.entries() {
            match entry {
                DirEntry::Dir(d) => walk(d, out),
                // Compiled shader packs are build output; the default one is compiled on install.
                DirEntry::File(f) if f.path().extension().is_none_or(|e| e != "qsb") => {
                    out.push((f.path(), f.contents()));
                }
                DirEntry::File(_) => {}
            }
        }
    }
    let mut out = Vec::new();
    walk(&PACKAGE, &mut out);
    out.sort_by_key(|(p, _)| *p);
    out
}

/// One hash over every file's path and bytes.
pub fn fingerprint() -> String {
    let mut hash = Sha256::new();
    for (path, bytes) in files() {
        hash.update(path.to_string_lossy().as_bytes());
        hash.update([0]);
        hash.update((bytes.len() as u64).to_le_bytes());
        hash.update(bytes);
    }
    hash.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// The vertex shader every pass draws with (see `pass.vert`); the app compiles it into each saved
/// shader too, with the same GLSL versions as its passes.
pub fn vertex_source() -> &'static [u8] {
    PACKAGE.get_file(VERTEX_SHADER).map_or(&[], |f| f.contents())
}

pub fn install_dir() -> Result<PathBuf> {
    Ok(dirs::data_dir().ok_or(Error::NoDataDir)?.join("plasma/wallpapers").join(ID))
}

pub async fn sync() -> Result<Sync> {
    sync_into(&install_dir()?).await
}

/// Writes the plugin into `dir` unless the marker there already names these files. The new copy
/// is written beside it and swapped in, so Plasma never reads a half-written plugin.
pub async fn sync_into(dir: &Path) -> Result<Sync> {
    let wanted = fingerprint();
    let existed = fs::try_exists(dir.join("metadata.json")).await.unwrap_or(false);
    if existed && fs::read_to_string(dir.join(MARKER)).await.is_ok_and(|m| m.trim() == wanted) {
        return Ok(Sync::Current);
    }
    let parent = dir.parent().ok_or(Error::NoDataDir)?;
    fs::create_dir_all(parent).await?;
    let staging = parent.join(format!(".{ID}.new"));
    let _ = fs::remove_dir_all(&staging).await;
    for (path, bytes) in files() {
        let target = staging.join(path);
        if let Some(p) = target.parent() {
            fs::create_dir_all(p).await?;
        }
        fs::write(&target, bytes).await?;
    }
    // Without qsb the plugin still works with a chosen shader; only its built-in one is missing.
    for shader in [DEFAULT_SHADER, VERTEX_SHADER] {
        let source = staging.join(shader);
        let mut packed = source.clone().into_os_string();
        packed.push(".qsb");
        let _ = crate::qsb::compile(&source, Path::new(&packed)).await;
    }
    fs::write(staging.join(MARKER), format!("{wanted}\n")).await?;

    let old = parent.join(format!(".{ID}.old"));
    let _ = fs::remove_dir_all(&old).await;
    if existed {
        fs::rename(dir, &old).await?;
    }
    fs::rename(&staging, dir).await?;
    let _ = fs::remove_dir_all(&old).await;
    Ok(if existed { Sync::Updated } else { Sync::Installed })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    /// OpenGL refuses to link a vertex and a fragment shader whose blocks of one name differ, so
    /// the plugin's shaders carry the passes' block word for word.
    #[test]
    fn shaders_share_the_passes_uniform_block() {
        let block = |text: &str| {
            let start = text.find("layout(std140, binding = 0) uniform buf {").unwrap();
            text[start..start + text[start..].find("};").unwrap()].to_owned()
        };
        let passes = block(&crate::convert::to_qt6("", &crate::description::Pass {
            kind: crate::description::PassKind::Image,
            buffer: None,
            code: "void mainImage(out vec4 c, in vec2 f) { c = vec4(1); }".into(),
            qsb: None,
            glsl: None,
            vertex: None,
            inputs: Vec::new(),
        }));
        for shader in [VERTEX_SHADER, DEFAULT_SHADER] {
            let text = std::str::from_utf8(PACKAGE.get_file(shader).unwrap().contents()).unwrap();
            assert_eq!(block(text), passes, "{shader}");
        }
    }

    #[tokio::test]
    async fn installs_once_and_replaces_another_version() {
        let root = std::env::temp_dir().join(format!("plugin-sync-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let dir = root.join("plasma/wallpapers").join(ID);

        assert_eq!(sync_into(&dir).await.unwrap(), Sync::Installed);
        assert!(dir.join("metadata.json").is_file());
        assert!(dir.join("contents/ui/scene/ShadertoyScene.qml").is_file());
        assert!(!vertex_source().is_empty());
        assert_eq!(sync_into(&dir).await.unwrap(), Sync::Current);

        // A copy installed by hand (no marker) or by an older app is replaced, extra files too.
        std::fs::remove_file(dir.join(MARKER)).unwrap();
        std::fs::write(dir.join("contents/ui/Old.qml"), "old").unwrap();
        assert_eq!(sync_into(&dir).await.unwrap(), Sync::Updated);
        assert!(!dir.join("contents/ui/Old.qml").exists());
        assert!(!root.join(format!("plasma/wallpapers/.{ID}.new")).exists());
        let _ = std::fs::remove_dir_all(&root);
    }
}
