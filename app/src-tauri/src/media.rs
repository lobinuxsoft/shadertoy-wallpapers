//! Pictures that shaders read (textures and cubemap faces), downloaded once from Shadertoy into
//! `$XDG_DATA_HOME/shadertoy-wallpapers/media/`. Shadertoy names them by content hash, so one
//! copy serves every shader and the preview.

use std::path::{Path, PathBuf};

use reqwest::Client;
use sha2::{Digest, Sha256};
use tokio::fs;

use crate::error::{Error, Result};
use crate::shadertoy::{self, SITE};

/// Bigger than any texture Shadertoy offers; stops a bad reply from filling the disk.
const MAX_BYTES: usize = 32 * 1024 * 1024;

fn root() -> Result<PathBuf> {
    let data = dirs::data_dir().ok_or(Error::NoDataDir)?;
    Ok(data.join("shadertoy-wallpapers").join("media"))
}

/// Local file for a media path: `/media/a/<hash>.png` keeps its name, a picture the user
/// chose (`/local/<hash>.png`) is stored as `local-<hash>.png`.
pub fn local_path(media: &str) -> Result<PathBuf> {
    shadertoy::validate_media(media)?;
    let name = Path::new(media)
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| Error::InvalidMedia(media.to_owned()))?;
    let name = if media.starts_with("/local/") { format!("local-{name}") } else { name.to_owned() };
    Ok(root()?.join(name))
}

/// Downloads the file unless it is already cached, and returns where it is.
pub async fn ensure(client: &Client, media: &str) -> Result<PathBuf> {
    let path = local_path(media)?;
    if fs::try_exists(&path).await? {
        return Ok(path);
    }
    if media.starts_with("/local/") {
        return Err(Error::MissingPicture(media.to_owned()));
    }
    let bytes = client
        .get(format!("{SITE}{media}"))
        .send()
        .await?
        .error_for_status()
        .map_err(|e| Error::Download(media.to_owned(), e.to_string()))?
        .bytes()
        .await?;
    write(&path, media, &bytes).await?;
    Ok(path)
}

async fn write(path: &Path, media: &str, bytes: &[u8]) -> Result<()> {
    if bytes.len() > MAX_BYTES || !looks_like_picture(bytes) {
        return Err(Error::InvalidMedia(media.to_owned()));
    }
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).await?;
    }
    // Written aside and renamed, so a cut write never looks like a cached picture.
    let partial = path.with_extension("part");
    fs::write(&partial, bytes).await?;
    fs::rename(&partial, path).await?;
    Ok(())
}

/// Keeps a picture the in-app browser already had, so the app does not download it again.
/// Shadertoy names pictures by content, so one that is already cached is left alone.
pub async fn seed(media: &str, bytes: &[u8]) -> Result<()> {
    if !media.starts_with("/media/a/") {
        return Err(Error::InvalidMedia(media.to_owned()));
    }
    let path = local_path(media)?;
    if fs::try_exists(&path).await? {
        return Ok(());
    }
    write(&path, media, bytes).await
}

/// Stores a picture the user chose for a channel and returns its media path.
pub async fn add_picture(bytes: &[u8]) -> Result<String> {
    let ext = if bytes.starts_with(b"\x89PNG") { "png" } else { "jpg" };
    let digest = Sha256::digest(bytes);
    let hex: String = digest.iter().take(16).map(|b| format!("{b:02x}")).collect();
    let media = format!("/local/{hex}.{ext}");
    let path = local_path(&media)?;
    if !fs::try_exists(&path).await? {
        write(&path, &media, bytes).await?;
    }
    Ok(media)
}

/// Turns six pictures the user chose (+X, -X, +Y, -Y, +Z, -Z) into one cubemap: faces 1 to 5
/// are copied next to face 0 under Shadertoy's `name_N` scheme, so the rest of the app reads
/// it like any Shadertoy cubemap. Returns face 0's media path.
pub async fn add_cubemap(faces: &[String]) -> Result<String> {
    let [first, rest @ ..] = faces else {
        return Err(Error::CubemapFaces);
    };
    if rest.len() != 5 || !faces.iter().all(|f| f.starts_with("/local/")) {
        return Err(Error::CubemapFaces);
    }
    for (target, source) in shadertoy::cube_faces(first).iter().skip(1).zip(rest) {
        let from = local_path(source)?;
        let to = local_path(target)?;
        if !fs::try_exists(&from).await? {
            return Err(Error::MissingPicture(source.clone()));
        }
        fs::copy(&from, &to).await?;
    }
    Ok(first.clone())
}

pub async fn read(client: &Client, media: &str) -> Result<Vec<u8>> {
    let path = ensure(client, media).await?;
    Ok(fs::read(path).await?)
}

fn looks_like_picture(bytes: &[u8]) -> bool {
    bytes.starts_with(b"\x89PNG\r\n\x1a\n") || bytes.starts_with(&[0xff, 0xd8, 0xff])
}
