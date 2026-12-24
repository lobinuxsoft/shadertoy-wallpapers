//! One description of a shader and its passes, shared by the app's WebGL preview and the
//! Plasma plugin. The app builds it from the Shadertoy API; the cache rewrites it with local
//! paths (`qsb` per pass, files per input) and hands that version to the plugin.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PassKind {
    Buffer,
    /// Shadertoy's "Cube A": draws the six faces of a cubemap each frame, read by other passes.
    Cubemap,
    /// Shadertoy's "Volume A": draws a 3D texture each frame (`mainVolume`), read by other
    /// passes as a volume. The preview and the plugin draw it at 64 voxels on each side
    /// (`VOLUME_SIZE` in preview.ts, `volumeSize` in ShadertoyScene.qml); shaders read the
    /// size from `iResolution` / `iChannelResolution`, so they scale with it.
    Volume,
    Image,
}

/// Shadertoy's four offscreen buffers. They render in this order, before the image pass.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum Buffer {
    A,
    B,
    C,
    D,
}

impl Buffer {
    pub const ALL: [Buffer; 4] = [Buffer::A, Buffer::B, Buffer::C, Buffer::D];

    pub fn letter(self) -> char {
        match self {
            Buffer::A => 'A',
            Buffer::B => 'B',
            Buffer::C => 'C',
            Buffer::D => 'D',
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum InputKind {
    /// One of the buffers A to D, read as it was last rendered.
    Buffer,
    /// A 2D picture.
    Texture,
    /// Six pictures, one per face, in the order +X, -X, +Y, -Y, +Z, -Z.
    Cubemap,
    /// The output of the "Cube A" pass.
    Cubebuffer,
    /// A 3D texture: one Shadertoy `.bin` volume file.
    Volume,
    /// The output of the "Volume A" pass.
    Volumebuffer,
    /// A looping video, without sound.
    Video,
    /// Shadertoy's keyboard texture (256 x 3). A wallpaper gets no keys, so it stays at rest.
    Keyboard,
    /// Music, a sound stream or the microphone: a wallpaper plays no sound, so the spectrum
    /// and wave texture (512 x 2) stay silent.
    Audio,
    /// The webcam: a black picture.
    Blank,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Filter {
    Nearest,
    Linear,
    Mipmap,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Wrap {
    Clamp,
    Repeat,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Input {
    /// `iChannel0` to `iChannel3`.
    pub channel: u8,
    pub kind: InputKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub buffer: Option<Buffer>,
    /// Shadertoy media paths (`/media/a/….png`) in a description from the API, absolute file
    /// paths once cached. One entry for a texture, six for a cubemap, none for a buffer.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub media: Vec<String>,
    pub filter: Filter,
    pub wrap: Wrap,
    /// Shadertoy's "vflip": the picture's bottom row is at v = 0.
    pub vflip: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pass {
    pub kind: PassKind,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub buffer: Option<Buffer>,
    /// GLSL ES source as written on Shadertoy; left out of the plugin's copy.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub code: String,
    /// Compiled shader pack, only in the plugin's copy.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub qsb: Option<String>,
    /// Lowest desktop GLSL version the pass runs on (330 or 420), only in the plugin's copy: the
    /// plugin shows an error instead of drawing on an older OpenGL, where the driver would reject
    /// the shader on every frame.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub glsl: Option<u32>,
    /// Compiled vertex shader the pass draws with (the plugin's `pass.vert`), only in the
    /// plugin's copy. Saved shaders from before it use Qt's own.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub vertex: Option<String>,
    pub inputs: Vec<Input>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Description {
    pub version: u32,
    /// Shadertoy's "Common" tab, prepended to every pass.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub common: String,
    /// Buffers A to D that exist, in that order, then the image pass last.
    pub passes: Vec<Pass>,
}

pub const VERSION: u32 = 1;

impl Description {
    /// Every media path any pass reads, without repeats.
    pub fn media(&self) -> Vec<&str> {
        let mut all: Vec<&str> = Vec::new();
        for path in self.passes.iter().flat_map(|p| &p.inputs).flat_map(|i| &i.media) {
            if !all.contains(&path.as_str()) {
                all.push(path);
            }
        }
        all
    }
}
