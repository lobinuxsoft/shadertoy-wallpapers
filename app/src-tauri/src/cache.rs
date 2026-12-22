//! Converted shaders on disk: `$XDG_DATA_HOME/shadertoy-wallpapers/shaders/<id>/`.
//!
//! - `shader.json`: the description as Shadertoy gave it, with every pass's source.
//! - `<pass>.frag` and `<pass>.frag.qsb`: each pass adapted to Qt 6 and compiled.
//! - `scene.json`: the copy the plugin reads, with local paths and without sources.
//! - `meta.json`: name, author and link; written last, so a failed compile never shows up
//!   as a cached shader.

use std::path::{Path, PathBuf};

use reqwest::Client;
use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::convert;
use crate::description::{Description, InputKind, Pass, PassKind};
use crate::error::{Error, Result};
use crate::media;
use crate::qsb;
use crate::shadertoy::{self, Shader};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub url: String,
    /// The plugin's copy of the description (`scene.json`).
    pub scene: PathBuf,
}

fn root() -> Result<PathBuf> {
    Ok(crate::paths::data_root()?.join("shaders"))
}

/// File stem for a pass: `image`, `cubeA`, `volumeA`, `bufferA` … `bufferD`.
pub fn pass_stem(pass: &Pass) -> String {
    match (pass.kind, pass.buffer) {
        (PassKind::Buffer, Some(b)) => format!("buffer{}", b.letter()),
        (PassKind::Cubemap, _) => "cubeA".to_owned(),
        (PassKind::Volume, _) => "volumeA".to_owned(),
        _ => "image".to_owned(),
    }
}

/// Name a person reads in an error: `Image`, `Cube A`, `Buffer A` …
pub fn pass_label(pass: &Pass) -> String {
    match (pass.kind, pass.buffer) {
        (PassKind::Buffer, Some(b)) => format!("Buffer {}", b.letter()),
        (PassKind::Cubemap, _) => "Cube A".to_owned(),
        (PassKind::Volume, _) => "Volume A".to_owned(),
        _ => "Image".to_owned(),
    }
}

fn path_text(path: &Path) -> Result<String> {
    path.to_str().map(str::to_owned).ok_or_else(|| Error::NonUtf8Path(path.to_path_buf()))
}

/// Adapts and compiles every pass into `dir`, and returns the plugin's copy of the
/// description. `local` maps a Shadertoy media path to the file on disk.
pub async fn build_scene(
    program: &Description,
    dir: &Path,
    local: impl Fn(&str) -> Result<PathBuf>,
) -> Result<Description> {
    let mut passes = Vec::with_capacity(program.passes.len());
    for pass in &program.passes {
        let stem = pass_stem(pass);
        let adapted = dir.join(format!("{stem}.frag"));
        fs::write(&adapted, convert::to_qt6(&program.common, pass)).await?;
        let compiled = dir.join(format!("{stem}.frag.qsb"));
        qsb::compile(&adapted, &compiled)
            .await
            .map_err(|e| match e {
                Error::Qsb(log) => Error::Qsb(format!("{}: {log}", pass_label(pass))),
                other => other,
            })?;
        let mut inputs = pass.inputs.clone();
        for input in &mut inputs {
            let mut files = Vec::with_capacity(input.media.len());
            for m in &input.media {
                let path = local(m)?;
                // The plugin reads a volume as a 2D picture of its slices (see convert.rs).
                let path = if input.kind == InputKind::Volume { media::volume_atlas(&path, dir).await? } else { path };
                files.push(path_text(&path)?);
            }
            input.media = files;
        }
        passes.push(Pass {
            kind: pass.kind,
            buffer: pass.buffer,
            code: String::new(),
            qsb: Some(path_text(&compiled)?),
            inputs,
        });
    }
    Ok(Description { version: program.version, common: String::new(), passes })
}

pub async fn store(client: &Client, shader: &Shader) -> Result<Entry> {
    shadertoy::validate_id(&shader.id)?;
    if let Some(reason) = &shader.unsupported {
        return Err(Error::Unsupported(reason.clone()));
    }
    let dir = root()?.join(&shader.id);
    fs::create_dir_all(&dir).await?;
    fs::write(dir.join("shader.json"), serde_json::to_vec_pretty(&shader.program)?).await?;

    for path in shader.program.media() {
        media::ensure(client, path).await?;
    }
    let scene = build_scene(&shader.program, &dir, media::local_path).await?;
    let scene_path = dir.join("scene.json");
    fs::write(&scene_path, serde_json::to_vec(&scene)?).await?;

    let entry = Entry {
        id: shader.id.clone(),
        name: shader.name.clone(),
        author: shader.author.clone(),
        description: shader.description.clone(),
        url: shader.url.clone(),
        scene: scene_path,
    };
    fs::write(dir.join("meta.json"), serde_json::to_vec_pretty(&entry)?).await?;
    Ok(entry)
}

/// Unreadable entries are skipped: one broken folder must not hide the rest.
pub async fn list() -> Result<Vec<Entry>> {
    let root = root()?;
    let mut entries = Vec::new();
    let mut dirs = match fs::read_dir(&root).await {
        Ok(d) => d,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(entries),
        Err(e) => return Err(e.into()),
    };
    while let Some(dir) = dirs.next_entry().await? {
        let Ok(bytes) = fs::read(dir.path().join("meta.json")).await else {
            continue;
        };
        if let Ok(entry) = serde_json::from_slice::<Entry>(&bytes) {
            entries.push(entry);
        }
    }
    entries.sort_by_key(|e| e.name.to_lowercase());
    Ok(entries)
}

pub async fn find(id: &str) -> Result<Entry> {
    shadertoy::validate_id(id)?;
    let bytes = fs::read(root()?.join(id).join("meta.json")).await?;
    Ok(serde_json::from_slice(&bytes)?)
}

/// The plugin's copy, as compact JSON for its configuration.
pub async fn scene_json(entry: &Entry) -> Result<String> {
    let bytes = fs::read(&entry.scene).await?;
    let scene: Description = serde_json::from_slice(&bytes)?;
    Ok(serde_json::to_string(&scene)?)
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::panic)]
mod tests {
    use super::*;
    use crate::shadertoy::tests::parse;

    /// Compiles the fixtures with the real `qsb` when it is installed. With `SCENE_OUT` set,
    /// the result stays there for the QML test in `plasma/tests/`.
    #[tokio::test]
    async fn fixtures_compile_with_qsb() {
        if qsb::locate().is_none() {
            eprintln!("qsb not installed; skipping");
            return;
        }
        let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
        let out = std::env::var_os("SCENE_OUT")
            .map(PathBuf::from)
            .unwrap_or_else(|| std::env::temp_dir().join("shadertoy-wallpapers-test"));
        // SCENE_EXTRA: one more shader file (any format the app imports, such as a bookmark
        // file), built as `extra`, for trying a real shader by hand.
        let extra = std::env::var_os("SCENE_EXTRA").map(PathBuf::from);
        for name in ["single", "multipass", "inputs", "volume"].into_iter().chain(extra.as_ref().map(|_| "extra")) {
            let shader = if name == "extra" {
                let text = std::fs::read_to_string(extra.as_ref().unwrap()).unwrap();
                let value: serde_json::Value = serde_json::from_str(&text).unwrap();
                let inner = value.get("shader").map_or(text.clone(), ToString::to_string);
                crate::shadertoy::parse_json(&inner).unwrap().remove(0)
            } else {
                parse(&std::fs::read_to_string(fixtures.join(format!("{name}.json"))).unwrap())
            };
            if let Some(reason) = &shader.unsupported {
                panic!("{name}: {reason}");
            }
            let dir = out.join(name);
            fs::create_dir_all(&dir).await.unwrap();
            let media_dir = fixtures.join("media");
            let scene = build_scene(&shader.program, &dir, |m| {
                Ok(media_dir.join(Path::new(m).file_name().expect("file name")))
            })
            .await
            .unwrap_or_else(|e| panic!("{name}: {e}"));
            assert!(scene.passes.iter().all(|p| p.code.is_empty() && p.qsb.is_some()));
            fs::write(dir.join("scene.json"), serde_json::to_vec_pretty(&scene).unwrap()).await.unwrap();
            // The app's own copy, for the WebGL preview test in app/tests/preview/.
            fs::write(dir.join("program.json"), serde_json::to_vec_pretty(&shader.program).unwrap()).await.unwrap();
        }
    }
}
