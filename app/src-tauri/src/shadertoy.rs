//! Client for the public Shadertoy REST API (`/api/v1`).
//! Only shaders published as "Public + API" are reachable through it.

use futures::future::join_all;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::description::{Buffer, Description, Filter, Input, InputKind, Pass, PassKind, VERSION, Wrap};
use crate::error::{Error, Result};

const API: &str = "https://www.shadertoy.com/api/v1";
pub const SITE: &str = "https://www.shadertoy.com";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Shader {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    /// Every pass with its inputs, ready for the preview and the cache.
    pub program: Description,
    /// Why this shader cannot be used as a wallpaper yet; `None` when it can.
    pub unsupported: Option<String>,
}

#[derive(Deserialize)]
struct QueryReply {
    #[serde(rename = "Results", default)]
    results: Vec<String>,
    #[serde(rename = "Error")]
    error: Option<String>,
}

#[derive(Deserialize)]
struct ShaderReply {
    #[serde(rename = "Shader")]
    shader: Option<RawShader>,
    #[serde(rename = "Error")]
    error: Option<String>,
}

#[derive(Deserialize)]
pub(crate) struct RawShader {
    info: Info,
    renderpass: Vec<RenderPass>,
}

#[derive(Deserialize)]
struct Info {
    id: String,
    name: String,
    username: String,
    #[serde(default)]
    description: String,
}

#[derive(Deserialize)]
struct RenderPass {
    #[serde(default)]
    inputs: Vec<RawInput>,
    #[serde(default)]
    outputs: Vec<RawOutput>,
    code: String,
    #[serde(default)]
    name: String,
    #[serde(rename = "type")]
    kind: String,
}

#[derive(Deserialize)]
struct RawInput {
    #[serde(default)]
    id: Value,
    /// The API calls it `src`; the site's own JSON export calls it `filepath`.
    #[serde(default, alias = "filepath")]
    src: String,
    ctype: String,
    channel: u8,
    #[serde(default)]
    sampler: RawSampler,
}

#[derive(Deserialize, Default)]
struct RawSampler {
    #[serde(default)]
    filter: Value,
    #[serde(default)]
    wrap: Value,
    #[serde(default)]
    vflip: Value,
}

#[derive(Deserialize)]
struct RawOutput {
    #[serde(default)]
    id: Value,
}

/// Shadertoy ids are six alphanumerics; checking keeps them safe as URL and path segments.
pub fn validate_id(id: &str) -> Result<()> {
    if id.len() == 6 && id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        Ok(())
    } else {
        Err(Error::InvalidId(id.to_owned()))
    }
}

/// Media live under `/media/a/` (content-hashed) or, for very old shaders, `/presets/`.
/// Anything else is refused so a crafted reply cannot point the download elsewhere.
pub fn validate_media(path: &str) -> Result<()> {
    let name = path
        .strip_prefix("/media/a/")
        .or_else(|| path.strip_prefix("/presets/"))
        .ok_or_else(|| Error::InvalidMedia(path.to_owned()))?;
    let (stem, ext) = name.rsplit_once('.').ok_or_else(|| Error::InvalidMedia(path.to_owned()))?;
    let stem_ok = !stem.is_empty() && stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let ext_ok = matches!(ext.to_ascii_lowercase().as_str(), "png" | "jpg" | "jpeg");
    if stem_ok && ext_ok { Ok(()) } else { Err(Error::InvalidMedia(path.to_owned())) }
}

pub async fn search(client: &Client, key: &str, query: &str, from: u32, num: u32) -> Result<Vec<String>> {
    let mut url = Url::parse(API).map_err(|e| Error::Api(e.to_string()))?;
    url.path_segments_mut()
        .map_err(|()| Error::Api("URL base inválida".into()))?
        .extend(["shaders", "query", query]);
    let reply: QueryReply = client
        .get(url)
        .query(&[("key", key), ("sort", "popular")])
        .query(&[("from", from), ("num", num)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    match reply.error {
        Some(e) => Err(Error::Api(e)),
        None => Ok(reply.results),
    }
}

pub async fn fetch(client: &Client, key: &str, id: &str) -> Result<Shader> {
    validate_id(id)?;
    let reply: ShaderReply = client
        .get(format!("{API}/shaders/{id}"))
        .query(&[("key", key)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    if let Some(e) = reply.error {
        return Err(Error::Api(e));
    }
    let raw = reply.shader.ok_or_else(|| Error::Api("respuesta sin shader".into()))?;
    from_raw(raw)
}

/// One page of results. Shaders the wallpaper cannot play come back marked, not dropped,
/// so the app can say why.
pub async fn search_shaders(client: &Client, key: &str, query: &str, from: u32, num: u32) -> Result<Vec<Shader>> {
    let ids = search(client, key, query, from, num).await?;
    join_all(ids.iter().map(|id| fetch(client, key, id))).await.into_iter().collect()
}

pub(crate) fn from_raw(raw: RawShader) -> Result<Shader> {
    validate_id(&raw.info.id)?;
    let (program, unsupported) = build(&raw.renderpass);
    Ok(Shader {
        id: raw.info.id,
        name: raw.info.name,
        author: raw.info.username,
        description: raw.info.description,
        program,
        unsupported,
    })
}

/// Output ids Shadertoy gives each buffer, in its current numeric form and its older string form.
fn known_buffer(id: &str) -> Option<Buffer> {
    match id {
        "257" | "4dXGR8" => Some(Buffer::A),
        "258" | "XsXGR8" => Some(Buffer::B),
        "259" | "4sXGR8" => Some(Buffer::C),
        "260" | "XdfGR8" => Some(Buffer::D),
        _ => None,
    }
}

fn id_string(id: &Value) -> String {
    match id {
        Value::String(s) => s.clone(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

/// Sampler fields arrive as strings ("true", "linear") or, in some exports, as booleans.
fn text(value: &Value) -> String {
    match value {
        Value::String(s) => s.to_ascii_lowercase(),
        Value::Bool(b) => b.to_string(),
        _ => String::new(),
    }
}

fn buffer_from_name(name: &str) -> Option<Buffer> {
    match name.trim().strip_prefix("Buffer ")? {
        "A" => Some(Buffer::A),
        "B" => Some(Buffer::B),
        "C" => Some(Buffer::C),
        "D" => Some(Buffer::D),
        _ => None,
    }
}

/// Inputs show buffers as placeholder pictures `/media/previz/buffer00.png` to `buffer03.png`.
fn buffer_from_src(src: &str) -> Option<Buffer> {
    let digit = src.strip_prefix("/media/previz/buffer0")?.strip_suffix(".png")?;
    Buffer::ALL.get(digit.parse::<usize>().ok()?).copied()
}

/// Shadertoy stores face N of a cubemap next to face 0 as `name_N.ext`.
pub fn cube_faces(src: &str) -> Vec<String> {
    let (stem, ext) = src.rsplit_once('.').unwrap_or((src, ""));
    std::iter::once(src.to_owned()).chain((1..6).map(|i| format!("{stem}_{i}.{ext}"))).collect()
}

/// Turns the API's render passes into a [`Description`]. The second value says why the
/// shader cannot be played, if so; the description is still filled as far as possible.
fn build(passes: &[RenderPass]) -> (Description, Option<String>) {
    let mut unsupported: Option<String> = None;
    let mut flag = |reason: &str| {
        if unsupported.is_none() {
            unsupported = Some(reason.to_owned());
        }
    };

    // First pass: name every buffer, so inputs can be matched to them by output id.
    let mut outputs: Vec<(String, Buffer)> = Vec::new();
    let mut free: Vec<Buffer> = Buffer::ALL.to_vec();
    let mut named: Vec<(usize, Buffer)> = Vec::new();
    for (index, pass) in passes.iter().enumerate().filter(|(_, p)| p.kind == "buffer") {
        let out_id = pass.outputs.first().map(|o| id_string(&o.id)).unwrap_or_default();
        let letter = known_buffer(&out_id)
            .or_else(|| buffer_from_name(&pass.name))
            .filter(|b| free.contains(b))
            .or_else(|| free.first().copied());
        let Some(letter) = letter else {
            flag("tiene más de cuatro buffers");
            continue;
        };
        free.retain(|b| *b != letter);
        if !out_id.is_empty() {
            outputs.push((out_id, letter));
        }
        named.push((index, letter));
    }

    let mut common = String::new();
    let mut image: Option<Pass> = None;
    let mut buffers: Vec<Pass> = Vec::new();
    for (index, pass) in passes.iter().enumerate() {
        let kind = match pass.kind.as_str() {
            "common" => {
                common = pass.code.clone();
                continue;
            }
            // Sound plays on its own on Shadertoy and never feeds the picture; a wallpaper skips it.
            "sound" => continue,
            "image" => PassKind::Image,
            "buffer" => PassKind::Buffer,
            "cubemap" => {
                flag("usa un buffer cubemap (Cube A)");
                continue;
            }
            _ => {
                flag("tiene una pasada de un tipo desconocido");
                continue;
            }
        };
        let mut inputs = Vec::new();
        for raw in &pass.inputs {
            match input(raw, &outputs) {
                Ok(i) => inputs.push(i),
                Err(reason) => flag(reason),
            }
        }
        inputs.sort_by_key(|i| i.channel);
        inputs.dedup_by_key(|i| i.channel);
        let built = Pass {
            kind,
            buffer: named.iter().find(|(i, _)| *i == index).map(|(_, b)| *b),
            code: pass.code.clone(),
            qsb: None,
            inputs,
        };
        match kind {
            PassKind::Image if image.is_none() => image = Some(built),
            PassKind::Image => flag("tiene más de una pasada Image"),
            PassKind::Buffer if built.buffer.is_some() => buffers.push(built),
            PassKind::Buffer => {}
        }
    }

    buffers.sort_by_key(|p| p.buffer);
    // A buffer nobody reads is still drawn on Shadertoy, so it is kept: it may read itself.
    for pass in buffers.iter().chain(image.as_ref()) {
        for i in &pass.inputs {
            if let Some(b) = i.buffer
                && !buffers.iter().any(|p| p.buffer == Some(b))
            {
                flag("lee un buffer que no existe");
            }
        }
    }
    if image.is_none() {
        flag("no tiene pasada Image");
    }
    let passes = buffers.into_iter().chain(image).collect();
    (Description { version: VERSION, common, passes }, unsupported)
}

fn input(raw: &RawInput, outputs: &[(String, Buffer)]) -> std::result::Result<Input, &'static str> {
    if raw.channel > 3 {
        return Err("usa un canal de entrada inválido");
    }
    let filter = match text(&raw.sampler.filter).as_str() {
        "nearest" => Filter::Nearest,
        "mipmap" => Filter::Mipmap,
        _ => Filter::Linear,
    };
    let wrap = if text(&raw.sampler.wrap) == "repeat" { Wrap::Repeat } else { Wrap::Clamp };
    let vflip_text = text(&raw.sampler.vflip);
    let id = id_string(&raw.id);
    let (kind, buffer, media, default_vflip) = match raw.ctype.as_str() {
        "buffer" => {
            let letter = outputs
                .iter()
                .find(|(out, _)| *out == id)
                .map(|(_, b)| *b)
                .or_else(|| known_buffer(&id))
                .or_else(|| buffer_from_src(&raw.src))
                .ok_or("lee un buffer que no existe")?;
            (InputKind::Buffer, Some(letter), Vec::new(), true)
        }
        "texture" => {
            validate_media(&raw.src).map_err(|_| "usa una textura que no se puede bajar")?;
            (InputKind::Texture, None, vec![raw.src.clone()], true)
        }
        "cubemap" => {
            if raw.src.starts_with("/media/previz/") || id == "41" || id == "4dX3Rr" {
                return Err("usa un buffer cubemap (Cube A)");
            }
            validate_media(&raw.src).map_err(|_| "usa un cubemap que no se puede bajar")?;
            let faces = cube_faces(&raw.src);
            if faces.iter().any(|f| validate_media(f).is_err()) {
                return Err("usa un cubemap que no se puede bajar");
            }
            (InputKind::Cubemap, None, faces, false)
        }
        "keyboard" => return Err("usa el teclado"),
        "video" => return Err("usa video"),
        "music" | "musicstream" => return Err("usa música"),
        "webcam" => return Err("usa la cámara"),
        "mic" => return Err("usa el micrófono"),
        "volume" => return Err("usa texturas 3D"),
        _ => return Err("usa una entrada desconocida"),
    };
    let vflip = match vflip_text.as_str() {
        "true" => true,
        "false" => false,
        _ => default_vflip,
    };
    Ok(Input { channel: raw.channel, kind, buffer, media, filter, wrap, vflip })
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
pub(crate) mod tests {
    use super::*;

    pub(crate) fn parse(json: &str) -> Shader {
        let reply: ShaderReply = serde_json::from_str(json).expect("fixture is API JSON");
        from_raw(reply.shader.expect("fixture has a shader")).unwrap()
    }

    #[test]
    fn single_pass_has_only_image() {
        let s = parse(include_str!("../tests/fixtures/single.json"));
        assert!(s.unsupported.is_none());
        assert_eq!(s.program.passes.len(), 1);
        assert_eq!(s.program.passes[0].kind, PassKind::Image);
    }

    #[test]
    fn buffers_are_named_and_ordered() {
        let s = parse(include_str!("../tests/fixtures/multipass.json"));
        assert_eq!(s.unsupported, None);
        let kinds: Vec<_> = s.program.passes.iter().map(|p| (p.kind, p.buffer)).collect();
        assert_eq!(
            kinds,
            vec![
                (PassKind::Buffer, Some(Buffer::A)),
                (PassKind::Buffer, Some(Buffer::B)),
                (PassKind::Image, None)
            ]
        );
        assert!(!s.program.common.is_empty());
        let a = &s.program.passes[0];
        assert_eq!(a.inputs[0].kind, InputKind::Buffer);
        assert_eq!(a.inputs[0].buffer, Some(Buffer::A));
        let image = &s.program.passes[2];
        let cube = image.inputs.iter().find(|i| i.kind == InputKind::Cubemap).unwrap();
        assert_eq!(cube.media.len(), 6);
        assert!(cube.media[1].ends_with("fixturecube_1.png"));
        assert!(!cube.vflip);
        let tex = image.inputs.iter().find(|i| i.kind == InputKind::Texture).unwrap();
        assert_eq!(tex.wrap, Wrap::Repeat);
        assert_eq!(tex.filter, Filter::Mipmap);
        assert!(tex.vflip);
    }

    #[test]
    fn keyboard_is_flagged() {
        let s = parse(include_str!("../tests/fixtures/keyboard.json"));
        assert_eq!(s.unsupported.as_deref(), Some("usa el teclado"));
    }

    #[test]
    fn media_paths_are_checked() {
        assert!(validate_media("/media/a/0c7bf5fe9462d5bf.png").is_ok());
        assert!(validate_media("/presets/tex00.jpg").is_ok());
        assert!(validate_media("/media/a/../../etc/passwd.png").is_err());
        assert!(validate_media("https://evil.example/x.png").is_err());
        assert!(validate_media("/media/a/x.gif").is_err());
    }
}
