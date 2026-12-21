//! Shadertoy GLSL ES -> Vulkan-style GLSL 440 that `qsb` compiles for Qt 6 `ShaderEffect`.
//! Header and cleanups ported from y4my4my4m/kde-shader-wallpaper (GPL-3.0-or-later).

/// Uniform names must match the `ShaderEffect` properties in the Plasma plugin's `main.qml`.
const HEADER: &str = r"#version 440

layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 qt_FragColor;

layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float iTime;
    float iTimeDelta;
    int iFrame;
    vec4 iMouse;
    vec4 iDate;
    vec3 iResolution;
} ubuf;

#define iTime ubuf.iTime
#define iTimeDelta ubuf.iTimeDelta
#define iFrame ubuf.iFrame
#define iMouse ubuf.iMouse
#define iDate ubuf.iDate
#define iResolution ubuf.iResolution

";

// Shadertoy ignores alpha on screen, so it is forced to 1 to match the preview.
const FOOTER: &str = r"

void main() {
    vec2 fragCoord = vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y) * ubuf.iResolution.xy;
    vec4 color = vec4(0.0, 0.0, 0.0, 1.0);
    mainImage(color, fragCoord);
    qt_FragColor = vec4(color.rgb, 1.0) * ubuf.qt_Opacity;
}
";

const RENAMED_CALLS: &[(&str, &str)] = &[
    ("texture2D", "texture"),
    ("texture2DLod", "textureLod"),
    ("texture2DProj", "textureProj"),
    ("textureCube", "texture"),
    ("textureCubeLod", "textureLod"),
];

pub fn to_qt6(code: &str) -> String {
    let mut body = strip_directives(code);
    for (from, to) in RENAMED_CALLS {
        body = rename_call(&body, from, to);
    }
    let mut out = String::with_capacity(HEADER.len() + body.len() + FOOTER.len());
    out.push_str(HEADER);
    out.push_str(&body);
    out.push_str(FOOTER);
    out
}

/// Drops `#version` and `precision` lines: the header owns the version and desktop GLSL has no precision.
fn strip_directives(code: &str) -> String {
    code.lines()
        .filter(|line| {
            let t = line.trim_start();
            !(t.starts_with("#version") || (t.starts_with("precision ") && t.trim_end().ends_with(';')))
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
        let is_call = after.trim_start().starts_with('(');
        out.push_str(before);
        out.push_str(if starts_word && is_call { to } else { from });
        rest = after;
    }
    out.push_str(rest);
    out
}
