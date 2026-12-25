#version 440
// The vertex shader of every pass, Qt's own default written out. Qt picks one GLSL version per
// shader, the highest the OpenGL context has: with only a fragment shader, Qt's built-in vertex
// shader (GLSL 1.50) meets a GLSL 4.20 fragment shader, and the driver refuses to link them
// (explicit varying locations on one side only). Compiled with the same versions as the passes,
// both sides get the same one. The uniform block is the passes' own, word for word (convert.rs
// HEADER; a test compares them): OpenGL refuses to link two blocks of one name that differ.

layout(location = 0) in vec4 qt_Vertex;
layout(location = 1) in vec2 qt_MultiTexCoord0;
layout(location = 0) out vec2 qt_TexCoord0;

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

out gl_PerVertex { vec4 gl_Position; };

void main() {
    qt_TexCoord0 = qt_MultiTexCoord0;
    gl_Position = qt_Matrix * qt_Vertex;
}
