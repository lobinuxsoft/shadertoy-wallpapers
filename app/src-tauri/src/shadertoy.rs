//! Client for the public Shadertoy REST API (`/api/v1`).
//! Only shaders published as "Public + API" are reachable through it.

use futures::future::join_all;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use sha2::{Digest, Sha256};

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
    /// The shader's page on Shadertoy; empty for code pasted without a link.
    #[serde(default)]
    pub url: String,
    /// Every pass with its inputs, ready for the preview and the cache.
    pub program: Description,
    /// Why this shader cannot be used as a wallpaper yet; `None` when it can.
    pub unsupported: Option<String>,
    /// The nodes it was made with, for one made in the app's editor. Only the editor reads it
    /// (app/src/graph/model.ts); here it is kept next to the shader as it came.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub graph: Option<Value>,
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

/// One shader as the API, the site's own pages and the profile's JSON export all write it.
#[derive(Deserialize)]
pub(crate) struct RawShader {
    info: Info,
    renderpass: Vec<RenderPass>,
}

#[derive(Deserialize)]
struct Info {
    /// Empty for code pasted without a link; a local id is made from the code.
    #[serde(default)]
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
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
    #[serde(default)]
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
    /// `ctype` in the API, `type` in the site's own JSON.
    #[serde(alias = "type")]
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
pub fn is_remote_id(id: &str) -> bool {
    id.len() == 6 && id.bytes().all(|b| b.is_ascii_alphanumeric())
}

/// A shader id the cache accepts: a Shadertoy id, or `local-` and 12 hex digits for code
/// pasted without a link.
pub fn validate_id(id: &str) -> Result<()> {
    let local = id
        .strip_prefix("local-")
        .is_some_and(|h| h.len() == 12 && h.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase()));
    if is_remote_id(id) || local { Ok(()) } else { Err(Error::InvalidId(id.to_owned())) }
}

/// Media live under `/media/a/` (content-hashed) or, for very old shaders, `/presets/`.
/// `/local/` names a picture the user chose, already copied into the media cache.
/// Anything else is refused so a crafted reply cannot point the download elsewhere.
pub fn validate_media(path: &str) -> Result<()> {
    let name = path
        .strip_prefix("/media/a/")
        .or_else(|| path.strip_prefix("/presets/"))
        .or_else(|| path.strip_prefix("/local/"))
        .ok_or_else(|| Error::InvalidMedia(path.to_owned()))?;
    let (stem, ext) = name.rsplit_once('.').ok_or_else(|| Error::InvalidMedia(path.to_owned()))?;
    let stem_ok = !stem.is_empty() && stem.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-');
    let ext_ok = matches!(
        ext.to_ascii_lowercase().as_str(),
        "png" | "jpg" | "jpeg" | "webp" | "bin" | "webm" | "ogv" | "mp4" | "m4v"
    );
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
    if !is_remote_id(id) {
        return Err(Error::InvalidId(id.to_owned()));
    }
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

/// The shader's page; empty for one that has none (pasted code without a link).
pub fn page_url(id: &str) -> String {
    if is_remote_id(id) { format!("{SITE}/view/{id}") } else { String::new() }
}

pub(crate) fn from_raw(raw: RawShader) -> Result<Shader> {
    let (program, unsupported) = build(&raw.renderpass);
    let id = if raw.info.id.is_empty() { local_id(&raw.renderpass) } else { raw.info.id };
    validate_id(&id)?;
    let url = page_url(&id);
    Ok(Shader {
        name: if raw.info.name.trim().is_empty() { id.clone() } else { raw.info.name },
        id,
        url,
        author: raw.info.username,
        description: raw.info.description,
        program,
        unsupported,
        graph: None,
    })
}

/// Pasted code without a link gets an id from its own text, so pasting it again reuses the
/// same cache folder instead of piling up copies.
fn local_id(passes: &[RenderPass]) -> String {
    let mut hash = Sha256::new();
    for pass in passes {
        hash.update(pass.kind.as_bytes());
        hash.update([0]);
        hash.update(pass.code.as_bytes());
        hash.update([0]);
    }
    let digest = hash.finalize();
    let hex: String = digest.iter().take(6).map(|b| format!("{b:02x}")).collect();
    format!("local-{hex}")
}

/// Shaders from JSON: the API's `{"Shader": …}`, one `{info, renderpass}` object, or the list
/// the profile's Export button writes. Every entry must parse; a broken file is an error.
pub fn parse_json(text: &str) -> Result<Vec<Shader>> {
    let value: Value = serde_json::from_str(text)?;
    let entries = match value {
        Value::Array(items) => items,
        other => vec![other],
    };
    let mut shaders = Vec::with_capacity(entries.len());
    for mut entry in entries {
        if let Some(inner) = entry.get_mut("Shader").map(Value::take) {
            entry = inner;
        }
        let raw: RawShader = serde_json::from_value(entry)?;
        shaders.push(from_raw(raw)?);
    }
    if shaders.is_empty() {
        return Err(Error::Api("el archivo no tiene shaders".into()));
    }
    Ok(shaders)
}

/// A shader the bookmark read from a Shadertoy page.
pub fn parse_page_shader(value: Value) -> Result<Shader> {
    let raw: RawShader = serde_json::from_value(value)?;
    if !is_remote_id(&raw.info.id) {
        return Err(Error::InvalidId(raw.info.id));
    }
    from_raw(raw)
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

    // Volume A's output id, which a "volume" input can name instead of a .bin file.
    let volume_outputs: Vec<String> = passes
        .iter()
        .filter(|p| p.kind == "volume")
        .flat_map(|p| p.outputs.iter().map(|o| id_string(&o.id)))
        .filter(|id| !id.is_empty())
        .collect();

    let mut common = String::new();
    let mut image: Option<Pass> = None;
    let mut volume: Option<Pass> = None;
    let mut buffers: Vec<Pass> = Vec::new();
    let mut cube: Option<Pass> = None;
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
            "cubemap" => PassKind::Cubemap,
            "volume" => PassKind::Volume,
            _ => {
                flag("tiene una pasada de un tipo desconocido");
                continue;
            }
        };
        let mut inputs = Vec::new();
        for raw in &pass.inputs {
            match input(raw, &outputs, &volume_outputs) {
                Ok(i) => inputs.push(i),
                Err(reason) => flag(&reason),
            }
        }
        inputs.sort_by_key(|i| i.channel);
        inputs.dedup_by_key(|i| i.channel);
        let built = Pass {
            kind,
            buffer: named.iter().find(|(i, _)| *i == index).map(|(_, b)| *b),
            code: pass.code.clone(),
            qsb: None,
            glsl: None,
            vertex: None,
            inputs,
        };
        match kind {
            PassKind::Image if image.is_none() => image = Some(built),
            PassKind::Image => flag("tiene más de una pasada Image"),
            PassKind::Buffer if built.buffer.is_some() => buffers.push(built),
            PassKind::Buffer => {}
            PassKind::Cubemap if cube.is_none() => cube = Some(built),
            PassKind::Cubemap => flag("tiene más de un buffer cubemap"),
            PassKind::Volume if volume.is_none() => volume = Some(built),
            PassKind::Volume => flag("tiene más de un buffer de volumen"),
        }
    }

    buffers.sort_by_key(|p| p.buffer);
    let all = || volume.iter().chain(buffers.iter()).chain(cube.iter()).chain(image.iter());
    let reads = |kind: InputKind| all().flat_map(|p| &p.inputs).any(|i| i.kind == kind);
    if reads(InputKind::Cubebuffer) && cube.is_none() {
        flag("lee un buffer cubemap que no existe");
    }
    if reads(InputKind::Volumebuffer) && volume.is_none() {
        flag("lee un buffer de volumen que no existe");
    }
    // A buffer nobody reads is still drawn on Shadertoy, so it is kept: it may read itself.
    for pass in all() {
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
    // Volume A first, so buffers read this frame's volume; then Buffer A to D, Cube A and Image.
    let passes = volume.into_iter().chain(buffers).chain(cube).chain(image).collect();
    (Description { version: VERSION, common, passes }, unsupported)
}

/// A media path as the app keeps it: the site's own address turned into its path, and checked.
/// The error names the path, so a report shows which file the app could not take.
fn media_src(src: &str, what: &str) -> std::result::Result<String, String> {
    let path = src
        .strip_prefix("https://www.shadertoy.com")
        .or_else(|| src.strip_prefix("https://shadertoy.com"))
        .unwrap_or(src);
    validate_media(path).map(|()| path.to_owned()).map_err(|_| {
        let shown = if path.is_empty() { "sin ruta".to_owned() } else { path.chars().take(80).collect() };
        format!("usa {what} que no se puede bajar ({shown})")
    })
}

/// The kind of an input. Shadertoy's own page can list a buffer, Cube A or the keyboard as a
/// "texture" whose file is a placeholder picture under `/media/previz/` (`buffer00.png` is
/// Buffer A, `buffer01.png` Buffer B…), so those placeholders and the buffers' fixed ids say
/// what the input really is, whatever its type says.
fn effective_type<'a>(raw: &'a RawInput, id: &str) -> std::result::Result<&'a str, String> {
    if let Some(name) = raw.src.rsplit('/').next().filter(|_| raw.src.contains("/media/previz/")) {
        let stem = name.split('.').next().unwrap_or_default();
        return match stem.trim_end_matches(|c: char| c.is_ascii_digit()) {
            "buffer" => Ok("buffer"),
            "cubemap" => Ok("cubemap"),
            "keyboard" => Ok("keyboard"),
            "webcam" => Ok("webcam"),
            "mic" | "music" | "musicstream" | "sound" => Ok("music"),
            "volume" => Ok("volume"),
            _ => Err(format!("usa una entrada de Shadertoy desconocida ({})", name.chars().take(40).collect::<String>())),
        };
    }
    if raw.ctype == "texture" && known_buffer(id).is_some() {
        return Ok("buffer");
    }
    Ok(raw.ctype.as_str())
}

fn input(
    raw: &RawInput,
    outputs: &[(String, Buffer)],
    volume_outputs: &[String],
) -> std::result::Result<Input, String> {
    if raw.channel > 3 {
        return Err("usa un canal de entrada inválido".into());
    }
    let filter = match text(&raw.sampler.filter).as_str() {
        "nearest" => Filter::Nearest,
        "mipmap" => Filter::Mipmap,
        _ => Filter::Linear,
    };
    let wrap = if text(&raw.sampler.wrap) == "repeat" { Wrap::Repeat } else { Wrap::Clamp };
    let vflip_text = text(&raw.sampler.vflip);
    let id = id_string(&raw.id);
    let ctype = effective_type(raw, &id)?;
    let (kind, buffer, media, default_vflip) = match ctype {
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
            let src = media_src(&raw.src, "una textura")?;
            (InputKind::Texture, None, vec![src], true)
        }
        "cubemap" if raw.src.starts_with("/media/previz/") || id == "41" || id == "4dX3Rr" => {
            (InputKind::Cubebuffer, None, Vec::new(), false)
        }
        "cubemap" => {
            let src = media_src(&raw.src, "un cubemap")?;
            let faces = cube_faces(&src);
            for face in &faces {
                media_src(face, "un cubemap")?;
            }
            (InputKind::Cubemap, None, faces, false)
        }
        "keyboard" => (InputKind::Keyboard, None, Vec::new(), false),
        "music" | "musicstream" | "mic" => (InputKind::Audio, None, Vec::new(), false),
        "webcam" => (InputKind::Blank, None, Vec::new(), true),
        "video" => {
            let src = media_src(&raw.src, "un video")?;
            (InputKind::Video, None, vec![src], true)
        }
        "volume" if raw.src.contains("/media/previz/") || volume_outputs.contains(&id) => {
            (InputKind::Volumebuffer, None, Vec::new(), false)
        }
        "volume" => {
            let src = media_src(&raw.src, "una textura 3D")?;
            (InputKind::Volume, None, vec![src], false)
        }
        other => return Err(format!("usa una entrada desconocida ({})", other.chars().take(20).collect::<String>())),
    };
    // Shadertoy never flips a 3D texture, whatever its sampler says.
    let vflip = match vflip_text.as_str() {
        _ if matches!(kind, InputKind::Volume | InputKind::Volumebuffer) => false,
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
    fn keyboard_is_an_input() {
        let s = parse(include_str!("../tests/fixtures/keyboard.json"));
        assert_eq!(s.unsupported, None);
        assert_eq!(s.program.passes[0].inputs[0].kind, InputKind::Keyboard);
    }

    #[test]
    fn site_format_and_export_list_parse() {
        // The site's own JSON says `type` and `filepath` where the API says `ctype` and `src`.
        let api = include_str!("../tests/fixtures/multipass.json");
        let site = api.replace("\"ctype\"", "\"type\"").replace("\"src\"", "\"filepath\"");
        let value: Value = serde_json::from_str(&site).unwrap();
        let list = serde_json::to_string(&vec![value["Shader"].clone(), value["Shader"].clone()]).unwrap();
        let shaders = parse_json(&list).unwrap();
        assert_eq!(shaders.len(), 2);
        assert_eq!(shaders[0].program, parse(api).program);
        assert_eq!(shaders[0].url, "https://www.shadertoy.com/view/tstMPS");
    }

    /// Shadertoy's page can list buffers, Cube A and the keyboard as textures whose file is a
    /// placeholder under /media/previz/; they read the same as their real types.
    #[test]
    fn previz_placeholders_are_their_real_inputs() {
        let api = include_str!("../tests/fixtures/multipass.json");
        let value: Value = serde_json::from_str(api).unwrap();
        let mut site = value["Shader"].clone();
        for pass in site["renderpass"].as_array_mut().unwrap() {
            for input in pass["inputs"].as_array_mut().unwrap() {
                if input["ctype"] == "buffer" {
                    let letter = match input["id"].to_string().trim_matches('"') {
                        "257" | "4dXGR8" => 0,
                        "258" | "XsXGR8" => 1,
                        "259" | "4sXGR8" => 2,
                        _ => 3,
                    };
                    input["ctype"] = "texture".into();
                    input["src"] = format!("/media/previz/buffer0{letter}.png").into();
                    input["id"] = format!("x{letter}").into();
                }
            }
        }
        let shader = parse_json(&site.to_string()).unwrap().remove(0);
        assert_eq!(shader.unsupported, None);
        assert_eq!(shader.program, parse(api).program);

        let keyboard = |src: &str| {
            let raw = RawInput {
                id: Value::Null,
                src: src.to_owned(),
                ctype: "texture".into(),
                channel: 0,
                sampler: RawSampler::default(),
            };
            input(&raw, &[], &[]).map(|i| i.kind)
        };
        assert_eq!(keyboard("/media/previz/keyboard.png"), Ok(InputKind::Keyboard));
        assert_eq!(keyboard("/media/previz/cubemap00.png"), Ok(InputKind::Cubebuffer));
        assert_eq!(keyboard("/media/previz/volume00.png"), Ok(InputKind::Volumebuffer));
    }

    #[test]
    fn pasted_code_gets_a_stable_local_id() {
        let json = r#"{"info": {"name": "Mío", "username": "yo"},
            "renderpass": [{"type": "image", "code": "void mainImage(out vec4 o, in vec2 f) { o = vec4(1.0); }"}]}"#;
        let a = parse_json(json).unwrap().remove(0);
        let b = parse_json(json).unwrap().remove(0);
        assert!(a.id.starts_with("local-"));
        assert_eq!(a.id, b.id);
        assert!(a.url.is_empty());
        assert!(validate_id(&a.id).is_ok());
        assert!(validate_id("local-ZZ").is_err());
    }

    /// The shape the app's paste form writes (app/src/paste.tsx).
    #[test]
    fn paste_form_json_parses() {
        let json = r#"{"info": {"id": "", "name": "Pegado", "username": "alguien", "description": ""},
            "renderpass": [
              {"type": "common", "name": "Common", "code": "float k() { return 1.0; }", "inputs": [], "outputs": []},
              {"type": "buffer", "name": "Buffer A", "code": "void mainImage(out vec4 o, in vec2 f) { o = vec4(k()); }",
               "inputs": [{"ctype": "buffer", "id": 257, "channel": 0, "sampler": {"filter": "linear", "wrap": "clamp", "vflip": "true"}}],
               "outputs": [{"id": 257, "channel": 0}]},
              {"type": "image", "name": "Image", "code": "void mainImage(out vec4 o, in vec2 f) { o = texture(iChannel0, f); }",
               "inputs": [{"ctype": "buffer", "id": 257, "channel": 0, "sampler": {"filter": "linear", "wrap": "clamp", "vflip": "true"}},
                          {"ctype": "texture", "src": "/local/00112233445566778899aabbccddeeff.png", "channel": 1,
                           "sampler": {"filter": "mipmap", "wrap": "repeat", "vflip": "true"}}],
               "outputs": [{"id": 37, "channel": 0}]}]}"#;
        let shader = parse_json(json).unwrap().remove(0);
        assert_eq!(shader.unsupported, None);
        assert_eq!(shader.author, "alguien");
        assert_eq!(shader.program.passes.len(), 2);
        assert_eq!(shader.program.passes[0].buffer, Some(Buffer::A));
        assert_eq!(shader.program.passes[1].inputs[1].media, vec!["/local/00112233445566778899aabbccddeeff.png"]);
    }

    #[test]
    fn media_paths_are_checked() {
        assert!(validate_media("/media/a/0c7bf5fe9462d5bf.png").is_ok());
        assert!(validate_media("/presets/tex00.jpg").is_ok());
        assert!(validate_media("/local/0123abcd_1.png").is_ok());
        assert!(validate_media("/media/a/../../etc/passwd.png").is_err());
        assert!(validate_media("https://evil.example/x.png").is_err());
        assert!(validate_media("/media/a/x.gif").is_err());
        assert!(validate_media("/media/a/0c7b.bin").is_ok());
        assert!(validate_media("/media/a/0c7b.webm").is_ok());
        assert_eq!(media_src("https://www.shadertoy.com/media/a/0c7b.png", "una textura").unwrap(), "/media/a/0c7b.png");
        assert_eq!(
            media_src("/media/b/x.gif", "una textura").unwrap_err(),
            "usa una textura que no se puede bajar (/media/b/x.gif)"
        );
    }
}
