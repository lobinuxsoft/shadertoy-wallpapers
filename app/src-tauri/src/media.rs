//! Pictures that shaders read (textures and cubemap faces), downloaded once from Shadertoy into
//! `$XDG_DATA_HOME/shadertoy-wallpapers/media/`. Shadertoy names them by content hash, so one
//! copy serves every shader and the preview.

use std::path::{Path, PathBuf};

use reqwest::Client;
use tokio::fs;

use crate::error::{Error, Result};
use crate::shadertoy::{self, SITE};

/// Bigger than any texture Shadertoy offers; stops a bad reply from filling the disk.
const MAX_BYTES: usize = 32 * 1024 * 1024;

fn root() -> Result<PathBuf> {
    let data = dirs::data_dir().ok_or(Error::NoDataDir)?;
    Ok(data.join("shadertoy-wallpapers").join("media"))
}

/// Local file for a Shadertoy media path such as `/media/a/<hash>.png`.
pub fn local_path(media: &str) -> Result<PathBuf> {
    shadertoy::validate_media(media)?;
    let name = Path::new(media).file_name().ok_or_else(|| Error::InvalidMedia(media.to_owned()))?;
    Ok(root()?.join(name))
}

/// Downloads the file unless it is already cached, and returns where it is.
pub async fn ensure(client: &Client, media: &str) -> Result<PathBuf> {
    let path = local_path(media)?;
    if fs::try_exists(&path).await? {
        return Ok(path);
    }
    let bytes = client.get(format!("{SITE}{media}")).send().await?.error_for_status()?.bytes().await?;
    if bytes.len() > MAX_BYTES || !looks_like_picture(&bytes) {
        return Err(Error::InvalidMedia(media.to_owned()));
    }
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).await?;
    }
    // Written aside and renamed, so a cut download never looks like a cached picture.
    let partial = path.with_extension("part");
    fs::write(&partial, &bytes).await?;
    fs::rename(&partial, &path).await?;
    Ok(path)
}

pub async fn read(client: &Client, media: &str) -> Result<Vec<u8>> {
    let path = ensure(client, media).await?;
    Ok(fs::read(path).await?)
}

fn looks_like_picture(bytes: &[u8]) -> bool {
    bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.starts_with(&[0xff, 0xd8, 0xff])
}
