//! Shadertoy GLSL ES -> Vulkan-style GLSL 440 that `qsb` compiles for Qt 6 `ShaderEffect`.
//! Header and cleanups ported from y4my4my4m/kde-shader-wallpaper (GPL-3.0-or-later).
//!
//! Each pass becomes one fragment shader. The uniform names must match the `ShaderEffect`
//! properties in the plugin's `ShaderPass.qml`, and the sampler names its `iChannel0..3`.

use std::fmt::Write as _;

use crate::builtins::BUILTINS_440;
use crate::description::{Input, InputKind, Pass, PassKind};

const HEADER: &str = r"#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 qt_FragColor;

// No instance name and no #define: the members are plain global names, so a shader may still
// use iTime or iResolution as a parameter or local name (`float map(vec3 p, float iTime)`), or
// #define one of them itself, as it can on Shadertoy.
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float iTime;
    float iTimeDelta;
    float iFrameRate;
    int iFrame;
    vec4 iMouse;
    vec4 iDate;
    vec3 iResolution;
    vec3 iChannelResolution0;
    vec3 iChannelResolution1;
    vec3 iChannelResolution2;
    vec3 iChannelResolution3;
};

// Qt Quick cannot pass uniform arrays, so these are filled in main() before mainImage runs.
vec3 iChannelResolution[4];
float iChannelTime[4];
vec4 shadertoy_FragCoord;
const float iSampleRate = 44100.0;
";

/// Qt Quick has no cubemap textures. The plugin lays the six faces out in one 2D texture,
/// three across and two down in +X, -X, +Y / -Y, +Z, -Z order, and these overloads pick the
/// face the way OpenGL does (OpenGL 4.6, table 8.19). Shader code keeps calling `texture()`.
const CUBE_HELPERS: &str = r"
vec2 shadertoy_cube_uv(sampler2D atlas, vec3 d, out float scale) {
    vec3 a = abs(d);
    float face;
    vec2 st;
    float ma;
    if (a.x >= a.y && a.x >= a.z) {
        ma = a.x;
        face = d.x > 0.0 ? 0.0 : 1.0;
        st = vec2(d.x > 0.0 ? -d.z : d.z, -d.y);
    } else if (a.y >= a.z) {
        ma = a.y;
        face = d.y > 0.0 ? 2.0 : 3.0;
        st = vec2(d.x, d.y > 0.0 ? d.z : -d.z);
    } else {
        ma = a.z;
        face = d.z > 0.0 ? 4.0 : 5.0;
        st = vec2(d.z > 0.0 ? d.x : -d.x, -d.y);
    }
    st = st / max(ma, 1e-6) * 0.5 + 0.5;
    vec2 cell = vec2(textureSize(atlas, 0)) / vec2(3.0, 2.0);
    // Half a texel in from each edge, so linear filtering never reads the next face.
    st = clamp(st, 0.5 / cell, 1.0 - 0.5 / cell);
    scale = cell.x * 0.5 / max(ma, 1e-6);
    return (vec2(mod(face, 3.0), floor(face / 3.0)) + st) / vec2(3.0, 2.0);
}

vec4 textureLod(sampler2D atlas, vec3 d, float lod) {
    float scale;
    return textureLod(atlas, shadertoy_cube_uv(atlas, d, scale), lod);
}

// The face seams break the hardware's own level choice, so it is worked out from the direction.
vec4 texture(sampler2D atlas, vec3 d, float bias) {
    float scale;
    vec2 uv = shadertoy_cube_uv(atlas, d, scale);
    float footprint = max(length(dFdx(d)), length(dFdy(d))) * scale;
    return textureLod(atlas, uv, max(log2(max(footprint, 1e-6)) + bias, 0.0));
}

vec4 texture(sampler2D atlas, vec3 d) {
    return texture(atlas, d, 0.0);
}

#define samplerCube sampler2D
";

/// Qt Quick has no 3D textures either. The cache turns each Shadertoy volume into a 2D picture
/// with its slices side by side (slice z at x = z * size), and these read it with wrap-around
/// trilinear filtering, as Shadertoy's volumes are sampled. `PREFIX` is replaced with
/// `texture` when the pass reads no cubemap (so shader code keeps calling `texture()`), and
/// with `shadertoy_volume` when it does, since both overloads would take a sampler2D and a vec3.
const VOLUME_HELPERS: &str = r"
vec4 shadertoy_volume_texel(sampler2D atlas, ivec3 p) {
    int n = textureSize(atlas, 0).y;
    ivec3 q = ((p % n) + n) % n;
    return texelFetch(atlas, ivec2(q.z * n + q.x, q.y), 0);
}

vec4 PREFIX(sampler2D atlas, vec3 uvw) {
    float n = float(textureSize(atlas, 0).y);
    vec3 q = uvw * n - 0.5;
    ivec3 i = ivec3(floor(q));
    vec3 f = q - floor(q);
    vec4 c000 = shadertoy_volume_texel(atlas, i);
    vec4 c100 = shadertoy_volume_texel(atlas, i + ivec3(1, 0, 0));
    vec4 c010 = shadertoy_volume_texel(atlas, i + ivec3(0, 1, 0));
    vec4 c110 = shadertoy_volume_texel(atlas, i + ivec3(1, 1, 0));
    vec4 c001 = shadertoy_volume_texel(atlas, i + ivec3(0, 0, 1));
    vec4 c101 = shadertoy_volume_texel(atlas, i + ivec3(1, 0, 1));
    vec4 c011 = shadertoy_volume_texel(atlas, i + ivec3(0, 1, 1));
    vec4 c111 = shadertoy_volume_texel(atlas, i + ivec3(1, 1, 1));
    return mix(mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y),
               mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y), f.z);
}

vec4 PREFIX(sampler2D atlas, vec3 uvw, float bias) {
    return PREFIX(atlas, uvw);
}

vec4 PREFIXLod(sampler2D atlas, vec3 uvw, float lod) {
    return PREFIX(atlas, uvw);
}

vec4 texelFetch(sampler2D atlas, ivec3 p, int lod) {
    return shadertoy_volume_texel(atlas, p);
}

#define sampler3D sampler2D
";

/// The Cube A pass draws all six faces at once into a 3 x 2 picture laid out like the cubemap
/// textures (see CUBE_HELPERS): each cell gets the direction OpenGL would give that texel.
const FOOTER_CUBE: &str = r"

void main() {
    iChannelResolution[0] = iChannelResolution0;
    iChannelResolution[1] = iChannelResolution1;
    iChannelResolution[2] = iChannelResolution2;
    iChannelResolution[3] = iChannelResolution3;
    iChannelTime[0] = iChannelTime[1] = iChannelTime[2] = iChannelTime[3] = 0.0;
    vec2 grid = qt_TexCoord0 * vec2(3.0, 2.0);
    vec2 cell = min(floor(grid), vec2(2.0, 1.0));
    float face = cell.x + cell.y * 3.0;
    vec2 st = grid - cell;
    shadertoy_FragCoord = vec4(st * iResolution.xy, 0.5, 1.0);
    vec2 c = st * 2.0 - 1.0;
    vec3 dir;
    if (face < 0.5) dir = vec3(1.0, -c.y, -c.x);
    else if (face < 1.5) dir = vec3(-1.0, -c.y, c.x);
    else if (face < 2.5) dir = vec3(c.x, 1.0, c.y);
    else if (face < 3.5) dir = vec3(c.x, -1.0, -c.y);
    else if (face < 4.5) dir = vec3(c.x, -c.y, 1.0);
    else dir = vec3(-c.x, -c.y, -1.0);
    vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
    mainCubemap(color, st * iResolution.xy, vec3(0.0), normalize(dir));
    qt_FragColor = color;
}
";

/// The Volume A pass draws its 3D texture as one 2D picture with the slices side by side, the
/// same layout the volume reads use (see VOLUME_HELPERS): texel (z * n + x, y) is voxel
/// (x, y, z). Row 0 is fragCoord.y = 0, as for buffers. `iResolution` is (n, n, n).
const FOOTER_VOLUME: &str = r"

void main() {
    iChannelResolution[0] = iChannelResolution0;
    iChannelResolution[1] = iChannelResolution1;
    iChannelResolution[2] = iChannelResolution2;
    iChannelResolution[3] = iChannelResolution3;
    iChannelTime[0] = iChannelTime[1] = iChannelTime[2] = iChannelTime[3] = 0.0;
    float n = iResolution.z;
    vec2 texel = floor(vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y) * vec2(n * n, n));
    float slice = floor(texel.x / n);
    vec3 fragCoord = vec3(texel.x - slice * n, texel.y, slice) + 0.5;
    shadertoy_FragCoord = vec4(fragCoord.xy, 0.5, 1.0);
    vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
    mainVolume(color, fragCoord);
    qt_FragColor = color;
}
";

const FOOTER_START: &str = r"

void main() {
    iChannelResolution[0] = iChannelResolution0;
    iChannelResolution[1] = iChannelResolution1;
    iChannelResolution[2] = iChannelResolution2;
    iChannelResolution[3] = iChannelResolution3;
    iChannelTime[0] = iChannelTime[1] = iChannelTime[2] = iChannelTime[3] = 0.0;
    vec2 fragCoord = vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y) * iResolution.xy;
    shadertoy_FragCoord = vec4(fragCoord, 0.5, 1.0);
    vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
    mainImage(color, fragCoord);
";

// Shadertoy ignores alpha on screen, so the image pass forces it to 1 to match the preview.
const FOOTER_IMAGE: &str = "    qt_FragColor = vec4(color.rgb, 1.0) * qt_Opacity;\n}\n";
// Buffers keep all four channels: shaders store state in alpha too.
const FOOTER_BUFFER: &str = "    qt_FragColor = color;\n}\n";

const RENAMED_CALLS: &[(&str, &str)] = &[
    ("texture2D", "texture"),
    ("texture2DLod", "textureLod"),
    ("texture2DProj", "textureProj"),
    ("textureCube", "texture"),
    ("textureCubeLod", "textureLod"),
];

pub fn to_qt6(common: &str, pass: &Pass) -> String {
    let mut out = String::with_capacity(HEADER.len() + common.len() + pass.code.len() + 4096);
    out.push_str(HEADER);
    out.push_str(&samplers(&pass.inputs));
    let cube = pass.inputs.iter().any(|i| matches!(i.kind, InputKind::Cubemap | InputKind::Cubebuffer));
    let volumes: Vec<u8> = pass
        .inputs
        .iter()
        .filter(|i| matches!(i.kind, InputKind::Volume | InputKind::Volumebuffer))
        .map(|i| i.channel)
        .collect();
    if cube {
        out.push_str(CUBE_HELPERS);
    }
    if !volumes.is_empty() {
        out.push_str(&VOLUME_HELPERS.replace("PREFIX", if cube { "shadertoy_volume" } else { "texture" }));
    }
    let own = own_functions(common, &pass.code);
    let clean_pass = |code: &str| {
        let mut code = clean(code, &own);
        // With both kinds of 3D lookups in one pass, calls on a volume channel by name go to
        // the volume functions; the texture() overload belongs to the cubemap.
        if cube {
            for channel in &volumes {
                let name = format!("iChannel{channel}");
                code = rename_sampler_call(&code, "texture", &name, "shadertoy_volume");
                code = rename_sampler_call(&code, "textureLod", &name, "shadertoy_volumeLod");
            }
        }
        code
    };
    if !common.trim().is_empty() {
        out.push_str("\n// ---- Common ----\n");
        out.push_str(&clean_pass(common));
    }
    // Errors then point at the same lines as the Shadertoy editor.
    out.push_str("\n#line 1\n");
    out.push_str(&clean_pass(&pass.code));
    match pass.kind {
        PassKind::Cubemap => out.push_str(FOOTER_CUBE),
        PassKind::Volume => out.push_str(FOOTER_VOLUME),
        PassKind::Image => {
            out.push_str(FOOTER_START);
            out.push_str(FOOTER_IMAGE);
        }
        PassKind::Buffer => {
            out.push_str(FOOTER_START);
            out.push_str(FOOTER_BUFFER);
        }
    }
    out
}

/// `texture( iChannel1,` → `shadertoy_volume( iChannel1,`: only calls whose first argument is
/// that channel by name.
fn rename_sampler_call(code: &str, function: &str, sampler: &str, to: &str) -> String {
    let is_ident = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let mut out = String::with_capacity(code.len());
    let mut rest = code;
    while let Some(pos) = rest.find(function) {
        let (before, tail) = rest.split_at(pos);
        let after = &tail[function.len()..];
        let starts_word = !before.chars().next_back().is_some_and(is_ident)
            && !(before.is_empty() && out.chars().next_back().is_some_and(is_ident));
        let args = after.trim_start();
        let matches = starts_word
            && args.strip_prefix('(').is_some_and(|a| {
                let a = a.trim_start();
                a.strip_prefix(sampler).is_some_and(|r| !r.chars().next().is_some_and(is_ident))
            });
        out.push_str(before);
        out.push_str(if matches { to } else { function });
        rest = after;
    }
    out.push_str(rest);
    out
}

/// All four channels get a sampler, as on Shadertoy, where code may read a channel with
/// nothing connected (it reads black; the plugin feeds it a blank texture).
/// Binding 0 is the uniform block, so channel N uses binding N + 1.
fn samplers(_inputs: &[Input]) -> String {
    let mut out = String::from("\n");
    for channel in 0..4u32 {
        let _ = writeln!(out, "layout(binding = {}) uniform sampler2D iChannel{channel};", channel + 1);
    }
    out
}

/// Free names in Shadertoy's GLSL ES 3.00 that are keywords in the GLSL 4.40 (Vulkan) that `qsb`
/// reads, such as a parameter called `sampler` or a variable called `buffer`. Each is renamed
/// wherever it appears as a whole word.
const KEYWORDS_440: &[&str] = &[
    "buffer",
    "shared",
    "precise",
    "sampler",
    "samplerShadow",
    "texture1D",
    "texture2D",
    "texture3D",
    "textureCube",
    "texture2DArray",
    "subpassInput",
    "subroutine",
];

/// GLSL ES 3.00 functions that desktop GLSL only has from 4.10 or 4.20.
const NEEDS_420: &[&str] = &[
    "packHalf2x16",
    "unpackHalf2x16",
    "packSnorm2x16",
    "unpackSnorm2x16",
    "packUnorm2x16",
    "unpackUnorm2x16",
];

/// Lowest desktop GLSL version a pass's compiled shader runs on: 420 when it calls a function
/// of [`NEEDS_420`], in Common or in the pass, else 330.
pub fn desktop_glsl(common: &str, pass: &str) -> u32 {
    // A call is there when renaming the calls changes the code.
    let calls = |code: &str, name: &str| rename_call(code, name, "") != code;
    if NEEDS_420.iter().any(|name| calls(common, name) || calls(pass, name)) { 420 } else { 330 }
}

/// The names in [`BUILTINS_440`] that the shader declares or defines itself, in Common or in
/// the pass. glslang reads such a function as a second declaration of its built-in and stops
/// ("overloaded functions must have the same parameter precision qualifiers"), so each is renamed
/// in both, calls included: GLSL ES has no such built-in, so every call means the shader's own.
fn own_functions(common: &str, pass: &str) -> Vec<&'static str> {
    BUILTINS_440.iter().copied().filter(|name| defines_function(common, name) || defines_function(pass, name)).collect()
}

/// Whether `code` declares or defines a function called `name`: the name, then `(`, right after a
/// type (any identifier but a keyword that can stand before a call).
fn defines_function(code: &str, name: &str) -> bool {
    let is_ident = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let mut from = 0;
    while let Some(found) = code[from..].find(name) {
        let pos = from + found;
        from = pos + name.len();
        let before = &code[..pos];
        let after = &code[from..];
        if before.chars().next_back().is_some_and(is_ident)
            || after.chars().next().is_some_and(is_ident)
            || !after.trim_start().starts_with('(')
        {
            continue;
        }
        let head = before.trim_end();
        let word_start = head.rfind(|c: char| !is_ident(c)).map_or(0, |i| i + 1);
        let word = &head[word_start..];
        if !word.is_empty() && !matches!(word, "return" | "else" | "case" | "do") {
            return true;
        }
    }
    false
}

fn clean(code: &str, own: &[&str]) -> String {
    let mut body = fix_defines(&strip_directives(code));
    for (from, to) in RENAMED_CALLS {
        body = rename_call(&body, from, to);
    }
    for word in KEYWORDS_440 {
        body = rename_word(&body, word, &format!("{word}_"));
    }
    for name in own {
        body = rename_word(&body, name, &format!("{name}_"));
    }
    // Qt's gl_FragCoord counts from the top on Vulkan and from the window, not the pass;
    // shadertoy_FragCoord is Shadertoy's, set in main().
    rename_word(&body, "gl_FragCoord", "shadertoy_FragCoord")
}

/// `#define EPS.001` is a macro named EPS for WebGL, but glslang reads `EPS.` as one token and
/// fails; a space after the name keeps both happy.
fn fix_defines(code: &str) -> String {
    code.lines()
        .map(|line| {
            let t = line.trim_start();
            let Some(rest) = t.strip_prefix('#') else { return line.to_owned() };
            let rest = rest.trim_start();
            let Some(after) = rest.strip_prefix("define") else { return line.to_owned() };
            let name_start = after.len() - after.trim_start().len();
            if name_start == 0 {
                return line.to_owned();
            }
            let name_len = after[name_start..]
                .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
                .unwrap_or(after.len() - name_start);
            let tail = &after[name_start + name_len..];
            match tail.chars().next() {
                Some(c) if !c.is_whitespace() && c != '(' && name_len > 0 => {
                    let cut = line.len() - tail.len();
                    format!("{} {}", &line[..cut], tail)
                }
                _ => line.to_owned(),
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Renames `word` wherever it stands as a whole identifier.
fn rename_word(code: &str, word: &str, to: &str) -> String {
    let is_ident = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let mut out = String::with_capacity(code.len());
    let mut rest = code;
    while let Some(pos) = rest.find(word) {
        let (before, tail) = rest.split_at(pos);
        let after = &tail[word.len()..];
        let starts_word = !before.chars().next_back().is_some_and(is_ident)
            && !(before.is_empty() && out.chars().next_back().is_some_and(is_ident));
        let ends_word = !after.chars().next().is_some_and(is_ident);
        out.push_str(before);
        out.push_str(if starts_word && ends_word { to } else { word });
        rest = after;
    }
    out.push_str(rest);
    out
}

/// Drops `#version` and `precision` lines: the header owns the version and desktop GLSL has no precision.
fn strip_directives(code: &str) -> String {
    code.lines()
        .map(|line| {
            let t = line.trim_start();
            let drop = t.starts_with("#version")
                || t.starts_with("#extension")
                || (t.starts_with("precision ") && t.trim_end().ends_with(';'));
            // Kept as blank lines so `#line 1` still matches the editor.
            if drop { "" } else { line }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Renames `from(` to `to(` only when `from` is a whole identifier.
fn rename_call(code: &str, from: &str, to: &str) -> String {
    let is_ident = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let mut out = String::with_capacity(code.len());
    let mut rest = code;
    while let Some(pos) = rest.find(from) {
        let (before, tail) = rest.split_at(pos);
        let after = &tail[from.len()..];
        let starts_word = !before.chars().next_back().is_some_and(is_ident)
            && !(out.chars().next_back().is_some_and(is_ident) && before.is_empty());
        let ends_word = !after.chars().next().is_some_and(is_ident);
        let is_call = after.trim_start().starts_with('(');
        out.push_str(before);
        out.push_str(if starts_word && ends_word && is_call { to } else { from });
        rest = after;
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used)]
mod tests {
    use super::*;

    fn clean_alone(code: &str) -> String {
        clean(code, &own_functions("", code))
    }

    #[test]
    fn renames_only_whole_calls() {
        assert_eq!(rename_call("texture2D(a, b)", "texture2D", "texture"), "texture(a, b)");
        assert_eq!(rename_call("my_texture2D(a)", "texture2D", "texture"), "my_texture2D(a)");
        assert_eq!(rename_call("texture2Dx(a)", "texture2D", "texture"), "texture2Dx(a)");
        assert_eq!(rename_call("texture2DLod(a, b, 0.)", "texture2D", "texture"), "texture2DLod(a, b, 0.)");
    }

    #[test]
    fn renames_calls_on_one_sampler_only() {
        let code = "texture(iChannel1, p) + texture( iChannel10, p) + textureLod(iChannel1,p,0.) + mytexture(iChannel1, p)";
        assert_eq!(
            rename_sampler_call(code, "texture", "iChannel1", "vol"),
            "vol(iChannel1, p) + texture( iChannel10, p) + textureLod(iChannel1,p,0.) + mytexture(iChannel1, p)"
        );
    }

    #[test]
    fn fixes_what_glsl_440_reads_differently() {
        assert_eq!(fix_defines("#define EPS.001\n  # define R(a) a\n#define X 1"), "#define EPS .001\n  # define R(a) a\n#define X 1");
        let code = clean_alone("float hf(sampler2D sampler, vec2 p) { float buffer = 1.; return texture(sampler, p).x + buffer + my_sampler; }");
        assert_eq!(code, "float hf(sampler2D sampler_, vec2 p) { float buffer_ = 1.; return texture(sampler_, p).x + buffer_ + my_sampler; }");
    }

    #[test]
    fn renames_functions_that_are_built_in_only_in_glsl_440() {
        let code = clean_alone("float fma(float a, float b, float c) { return a * b + c; }\nfloat f() { return fma(1., 2., 3.); }");
        assert_eq!(code, "float fma_(float a, float b, float c) { return a * b + c; }\nfloat f() { return fma_(1., 2., 3.); }");
        let code = clean_alone("highp uint bitCount (uint x);\nvoid g() { uint n = bitCount(7u); }");
        assert_eq!(code, "highp uint bitCount_ (uint x);\nvoid g() { uint n = bitCount_(7u); }");
        // A call alone, or a field, is left as it is.
        assert_eq!(clean_alone("float h() { return fma(1., 2., 3.) + s.fma; }"), "float h() { return fma(1., 2., 3.) + s.fma; }");
        // Defined in Common, called in the pass: both sides are renamed.
        assert_eq!(own_functions("float max3(float a, float b, float c) { return max(a, max(b, c)); }", "x = max3(1., 2., 3.);"), ["max3"]);
    }

    #[test]
    fn knows_which_shaders_need_glsl_420() {
        assert_eq!(desktop_glsl("", "o = vec4(unpackHalf2x16(u), 0., 1.);"), 420);
        assert_eq!(desktop_glsl("uint p(vec2 v) { return packHalf2x16 (v); }", "o = vec4(1);"), 420);
        assert_eq!(desktop_glsl("", "float mypackHalf2x16 = 1.; o = vec4(floatBitsToUint(1.));"), 330);
    }

    #[test]
    fn keeps_line_numbers() {
        assert_eq!(strip_directives("#version 300 es\nprecision highp float;\nvoid x();"), "\n\nvoid x();");
    }
}

/// Converts and compiles every Shadertoy image shader (`*.frag`, the code of the Image tab) in
/// `CORPUS_DIR` with the real `qsb`, and prints how many compile and why the rest fail. Not run
/// by default: `CORPUS_DIR=… cargo test corpus -- --ignored --nocapture`. app/tests/corpus/run.sh
/// gathers such a folder.
#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::expect_used, clippy::print_stdout)]
mod corpus {
    use std::collections::BTreeMap;
    use std::path::PathBuf;

    use crate::description::{Filter, Input, InputKind, Pass, PassKind, Wrap};

    #[tokio::test(flavor = "multi_thread", worker_threads = 8)]
    #[ignore = "needs CORPUS_DIR and qsb"]
    async fn corpus() {
        let dir = PathBuf::from(std::env::var("CORPUS_DIR").expect("CORPUS_DIR"));
        let out = std::env::temp_dir().join("corpus-out");
        std::fs::create_dir_all(&out).unwrap();
        let mut files: Vec<PathBuf> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok().map(|e| e.path()))
            .filter(|p| p.extension().is_some_and(|e| e == "frag"))
            // Files already adapted for some other player bring their own main(); they are not
            // Shadertoy code.
            .filter(|p| {
                let code = std::fs::read_to_string(p).unwrap_or_default();
                !code.contains("void main(") && !code.contains("mainImage()")
            })
            .collect();
        files.sort();
        let mut jobs = Vec::new();
        for file in files {
            let out = out.clone();
            jobs.push(tokio::spawn(async move {
                let code = std::fs::read_to_string(&file).unwrap_or_default();
                let inputs = (0..4u8)
                    .filter(|c| code.contains(&format!("iChannel{c}")))
                    .map(|channel| Input {
                        channel,
                        kind: InputKind::Texture,
                        buffer: None,
                        media: Vec::new(),
                        filter: Filter::Linear,
                        wrap: Wrap::Clamp,
                        vflip: true,
                    })
                    .collect();
                let pass = Pass { kind: PassKind::Image, buffer: None, code, qsb: None, glsl: None, vertex: None, inputs };
                let name = file.file_stem().unwrap().to_string_lossy().into_owned();
                let adapted = out.join(format!("{name}.frag"));
                std::fs::write(&adapted, super::to_qt6("", &pass)).unwrap();
                let result = crate::qsb::compile(&adapted, &out.join(format!("{name}.frag.qsb"))).await;
                (name, result.err().map(|e| e.to_string()))
            }));
        }
        let mut failures = BTreeMap::new();
        let mut total = 0;
        for job in jobs {
            let (name, error) = job.await.unwrap();
            total += 1;
            if let Some(error) = error {
                failures.insert(name, error);
            }
        }
        for (name, error) in &failures {
            let line = error.lines().find(|l| l.contains("ERROR")).unwrap_or(error).trim();
            println!("FAIL {name}: {}", line.chars().take(220).collect::<String>());
        }
        println!("CORPUS {} of {total} compile", total - failures.len());
    }
}
