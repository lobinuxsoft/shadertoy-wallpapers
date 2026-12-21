//! Converted shaders on disk: `$XDG_DATA_HOME/shadertoy-wallpapers/shaders/<id>/`.
//! `meta.json` is written last, so a failed compile never shows up as a cached shader.

use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::convert;
use crate::error::{Error, Result};
use crate::qsb;
use crate::shadertoy::{self, Shader};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub url: String,
    pub qsb_path: PathBuf,
}

fn root() -> Result<PathBuf> {
    let data = dirs::data_dir().ok_or(Error::NoDataDir)?;
    Ok(data.join("shadertoy-wallpapers").join("shaders"))
}

pub async fn store(shader: &Shader) -> Result<Entry> {
    shadertoy::validate_id(&shader.id)?;
    let dir = root()?.join(&shader.id);
    fs::create_dir_all(&dir).await?;

    fs::write(dir.join("source.glsl"), &shader.code).await?;
    let adapted = dir.join("qt6.frag");
    fs::write(&adapted, convert::to_qt6(&shader.code)).await?;
    let qsb_path = dir.join("shader.frag.qsb");
    qsb::compile(&adapted, &qsb_path).await?;

    let entry = Entry {
        id: shader.id.clone(),
        name: shader.name.clone(),
        author: shader.author.clone(),
        description: shader.description.clone(),
        url: format!("https://www.shadertoy.com/view/{}", shader.id),
        qsb_path,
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
