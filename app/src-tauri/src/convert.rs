//! Shadertoy GLSL ES -> Vulkan-style GLSL 440 that `qsb` compiles for Qt 6 `ShaderEffect`.
//! Header and cleanups ported from y4my4my4m/kde-shader-wallpaper (GPL-3.0-or-later).
//!
//! Each pass becomes one fragment shader. The uniform names must match the `ShaderEffect`
//! properties in the plugin's `ShaderPass.qml`, and the sampler names its `iChannel0..3`.

use std::fmt::Write as _;

use crate::description::{Input, InputKind, Pass, PassKind};

const HEADER: &str = r"#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 qt_FragColor;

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
} ubuf;

#define iTime ubuf.iTime
#define iTimeDelta ubuf.iTimeDelta
#define iFrameRate ubuf.iFrameRate
#define iFrame ubuf.iFrame
#define iMouse ubuf.iMouse
#define iDate ubuf.iDate
#define iResolution ubuf.iResolution

// Qt Quick cannot pass uniform arrays, so these are filled in main() before mainImage runs.
vec3 iChannelResolution[4];
float iChannelTime[4];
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

const FOOTER_START: &str = r"

void main() {
    iChannelResolution[0] = ubuf.iChannelResolution0;
    iChannelResolution[1] = ubuf.iChannelResolution1;
    iChannelResolution[2] = ubuf.iChannelResolution2;
    iChannelResolution[3] = ubuf.iChannelResolution3;
    iChannelTime[0] = iChannelTime[1] = iChannelTime[2] = iChannelTime[3] = 0.0;
    // Not ubuf.iResolution: the #define above would expand it twice.
    vec2 fragCoord = vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y) * iResolution.xy;
    vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
    mainImage(color, fragCoord);
";

// Shadertoy ignores alpha on screen, so the image pass forces it to 1 to match the preview.
const FOOTER_IMAGE: &str = "    qt_FragColor = vec4(color.rgb, 1.0) * ubuf.qt_Opacity;\n}\n";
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
    let mut out = String::with_capacity(HEADER.len() + common.len() + pass.code.len() + 2048);
    out.push_str(HEADER);
    out.push_str(&samplers(&pass.inputs));
    if pass.inputs.iter().any(|i| i.kind == InputKind::Cubemap) {
        out.push_str(CUBE_HELPERS);
    }
    if !common.trim().is_empty() {
        out.push_str("\n// ---- Common ----\n");
        out.push_str(&clean(common));
    }
    // Errors then point at the same lines as the Shadertoy editor.
    out.push_str("\n#line 1\n");
    out.push_str(&clean(&pass.code));
    out.push_str(FOOTER_START);
    out.push_str(match pass.kind {
        PassKind::Image => FOOTER_IMAGE,
        PassKind::Buffer => FOOTER_BUFFER,
    });
    out
}

/// Only connected channels get a sampler: Qt warns about samplers it cannot feed.
/// Binding 0 is the uniform block, so channel N uses binding N + 1.
fn samplers(inputs: &[Input]) -> String {
    let mut out = String::from("\n");
    for input in inputs {
        let _ = writeln!(
            out,
            "layout(binding = {}) uniform sampler2D iChannel{};",
            u32::from(input.channel) + 1,
            input.channel
        );
    }
    out
}

fn clean(code: &str) -> String {
    let mut body = strip_directives(code);
    for (from, to) in RENAMED_CALLS {
        body = rename_call(&body, from, to);
    }
    body
}

/// Drops `#version` and `precision` lines: the header owns the version and desktop GLSL has no precision.
fn strip_directives(code: &str) -> String {
    code.lines()
        .map(|line| {
            let t = line.trim_start();
            let drop = t.starts_with("#version") || (t.starts_with("precision ") && t.trim_end().ends_with(';'));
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

    #[test]
    fn renames_only_whole_calls() {
        assert_eq!(rename_call("texture2D(a, b)", "texture2D", "texture"), "texture(a, b)");
        assert_eq!(rename_call("my_texture2D(a)", "texture2D", "texture"), "my_texture2D(a)");
        assert_eq!(rename_call("texture2Dx(a)", "texture2D", "texture"), "texture2Dx(a)");
        assert_eq!(rename_call("texture2DLod(a, b, 0.)", "texture2D", "texture"), "texture2DLod(a, b, 0.)");
    }

    #[test]
    fn keeps_line_numbers() {
        assert_eq!(strip_directives("#version 300 es\nprecision highp float;\nvoid x();"), "\n\nvoid x();");
    }
}
