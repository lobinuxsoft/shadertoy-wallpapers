void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    fragColor = react(iChannel0, fragCoord, iResolution.xy, iTime);
}
