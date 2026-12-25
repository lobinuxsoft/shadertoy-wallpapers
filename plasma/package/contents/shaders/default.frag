#version 440
// Fallback used by scripts/install_plasma.sh to smoke-test the plugin without the app.
// Same uniform block as the app's adapter emits (convert.rs HEADER) and pass.vert.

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
};

void main() {
    vec2 uv = vec2(qt_TexCoord0.x, 1.0 - qt_TexCoord0.y);
    vec3 col = 0.5 + 0.5 * cos(iTime + uv.xyx + vec3(0.0, 2.0, 4.0));
    qt_FragColor = vec4(col, 1.0) * qt_Opacity;
}
