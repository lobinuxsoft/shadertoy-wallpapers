// The grid, smoothed by hand: its corner of the buffer has other cells next to it.
float height(vec2 uv) {
    vec2 size = grid(iResolution.xy);
    vec2 at = clamp(uv * size, vec2(1.0), size - 1.0);
    return smoothstep(0.08, 0.34, texture(iChannel0, at / iResolution.xy).y);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
    vec2 uv = fragCoord / iResolution.xy;
    vec2 e = 1.0 / grid(iResolution.xy);
    float h = height(uv);
    vec3 normal = normalize(vec3(height(uv - vec2(e.x, 0.0)) - height(uv + vec2(e.x, 0.0)),
                                 height(uv - vec2(0.0, e.y)) - height(uv + vec2(0.0, e.y)), 0.9));
    vec3 sun = normalize(vec3(-0.5, 0.7, 0.6));

    vec3 sea = mix(vec3(0.03, 0.05, 0.16), vec3(0.04, 0.26, 0.38), uv.y);
    vec3 coral = mix(vec3(0.80, 0.16, 0.36), vec3(1.0, 0.62, 0.40), uv.y * 0.8 + 0.2 * sin(uv.x * 5.0 + iTime * 0.2));
    vec3 color = mix(sea, coral, h);
    color *= 0.45 + 0.75 * max(dot(normal, sun), 0.0);
    color += h * 0.35 * pow(max(dot(reflect(-sun, normal), vec3(0.0, 0.0, 1.0)), 0.0), 24.0);
    // The coral shades the water next to it.
    color *= 1.0 - 0.35 * (1.0 - h) * height(uv + e * vec2(-3.0, 4.0));
    fragColor = vec4(color, 1.0);
}
