//! Pictures that shaders read (textures and cubemap faces), downloaded once from Shadertoy into
//! `$XDG_DATA_HOME/shadertoy-wallpapers/media/`. Shadertoy names them by content hash, so one
//! copy serves every shader and the preview.

use std::path::{Path, PathBuf};

use reqwest::Client;
use sha2::{Digest, Sha256};
use tokio::fs;

use crate::error::{Error, Result};
use crate::shadertoy::{self, SITE};

/// Bigger than any picture, volume or video Shadertoy offers; stops a bad reply from filling
/// the disk.
const MAX_BYTES: usize = 256 * 1024 * 1024;

fn root() -> Result<PathBuf> {
    Ok(crate::paths::data_root()?.join("media"))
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

/// Keeps a picture the user's browser already had, so the app does not download it again.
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
    let ext = if bytes.starts_with(b"\x89PNG") {
        "png"
    } else if bytes.len() > 12 && &bytes[8..12] == b"WEBP" {
        "webp"
    } else {
        "jpg"
    };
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

/// PNG, JPEG or WebP; a Shadertoy volume (see [`Volume`]); a WebM, Ogg or MP4 video.
fn looks_like_picture(bytes: &[u8]) -> bool {
    let webp = bytes.len() > 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP";
    let mp4 = bytes.len() > 8 && &bytes[4..8] == b"ftyp";
    bytes.starts_with(b"\x89PNG\r\n\x1a\n")
        || bytes.starts_with(&[0xff, 0xd8, 0xff])
        || webp
        || bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3])
        || bytes.starts_with(b"OggS")
        || mp4
        || Volume::parse(bytes).is_ok()
}

/// A Shadertoy volume file: a 20-byte header (signature, width, height, depth as u32; channel
/// count u8; layout u8; format u16: 0 for bytes, 10 for f32) and the voxels, x fastest.
pub struct Volume<'a> {
    pub size: [usize; 3],
    pub channels: usize,
    float: bool,
    data: &'a [u8],
}

impl<'a> Volume<'a> {
    pub fn parse(bytes: &'a [u8]) -> Result<Self> {
        let bad = || Error::InvalidMedia("volumen con un encabezado que no reconozco".into());
        if bytes.len() < 20 {
            return Err(bad());
        }
        let u32_at = |i: usize| {
            u32::from_le_bytes([bytes[i], bytes[i + 1], bytes[i + 2], bytes[i + 3]]) as usize
        };
        let size = [u32_at(4), u32_at(8), u32_at(12)];
        let channels = usize::from(bytes[16]);
        let format = u16::from_le_bytes([bytes[18], bytes[19]]);
        let float = match format {
            0 => false,
            10 => true,
            _ => return Err(bad()),
        };
        let voxel = channels * if float { 4 } else { 1 };
        let expected = size.iter().try_fold(voxel, |acc, &n| acc.checked_mul(n)).ok_or_else(bad)?;
        let cube = size[0] == size[1] && size[1] == size[2] && size[0] > 0 && size[0] <= 256;
        if !(1..=4).contains(&channels) || !cube || bytes.len() - 20 != expected {
            return Err(bad());
        }
        Ok(Self { size, channels, float, data: &bytes[20..] })
    }

    /// Channel `c` of voxel `i`, as a byte.
    fn byte(&self, i: usize, c: usize) -> u8 {
        if self.float {
            let at = (i * self.channels + c) * 4;
            let v = f32::from_le_bytes([self.data[at], self.data[at + 1], self.data[at + 2], self.data[at + 3]]);
            (v.clamp(0.0, 1.0) * 255.0).round() as u8
        } else {
            self.data[i * self.channels + c]
        }
    }

    /// The slices side by side as an RGBA PNG: slice z fills x in z*n .. (z+1)*n. Channels the
    /// volume lacks read as 0, alpha as 1, as Shadertoy's WebGL textures give them.
    pub fn atlas_png(&self) -> Result<Vec<u8>> {
        let n = self.size[0];
        let width = n * n;
        let mut rgba = vec![0u8; width * n * 4];
        for z in 0..n {
            for y in 0..n {
                for x in 0..n {
                    let voxel = (z * n + y) * n + x;
                    let at = (y * width + z * n + x) * 4;
                    for c in 0..4 {
                        rgba[at + c] = if c < self.channels { self.byte(voxel, c) } else if c == 3 { 255 } else { 0 };
                    }
                }
            }
        }
        let mut out = Vec::new();
        let mut encoder = png::Encoder::new(&mut out, width as u32, n as u32);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder.write_header().map_err(|e| Error::InvalidMedia(e.to_string()))?;
        writer.write_image_data(&rgba).map_err(|e| Error::InvalidMedia(e.to_string()))?;
        writer.finish().map_err(|e| Error::InvalidMedia(e.to_string()))?;
        Ok(out)
    }
}

/// The plugin's copy of a volume, written into `dir` (the shader's cache folder) once.
pub async fn volume_atlas(volume: &Path, dir: &Path) -> Result<PathBuf> {
    let stem = volume.file_stem().and_then(|s| s.to_str()).unwrap_or("volume");
    let atlas = dir.join(format!("{stem}.atlas.png"));
    if fs::try_exists(&atlas).await? {
        return Ok(atlas);
    }
    let bytes = fs::read(volume).await?;
    let png = Volume::parse(&bytes)?.atlas_png()?;
    fs::write(&atlas, png).await?;
    Ok(atlas)
}
