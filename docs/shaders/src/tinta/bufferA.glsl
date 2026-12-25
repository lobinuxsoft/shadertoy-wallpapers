// La tinta: cada cuadro lee el anterior un poco más atrás en la corriente (iChannel0 = Buffer A).

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 p = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
    float dt = clamp(iTimeDelta, 0.004, 0.05);
    vec2 v = flow(p, iTime) * 0.13;
    vec2 back = fragCoord - v * dt * iResolution.y;
    vec2 uv = back / iResolution.xy, px = 1.0 / iResolution.xy;
    vec4 ink = texture(iChannel0, uv);
    // Un poco de difusión, para que los remolinos cerrados no dejen dientes.
    vec4 near = texture(iChannel0, uv + vec2(px.x, 0)) + texture(iChannel0, uv - vec2(px.x, 0))
              + texture(iChannel0, uv + vec2(0, px.y)) + texture(iChannel0, uv - vec2(0, px.y));
    ink = mix(ink, 0.25 * near, 0.10);
    ink *= 1.0 - 0.02 * dt;

    // Tres gotas que pasean y van soltando color.
    for (int i = 0; i < 3; i++) {
        float n = float(i), t = iTime * 0.21 + n * 2.094;
        vec2 c = vec2(0.62 * sin(t * 1.10 + n), 0.31 * cos(t * 1.63 + n * 1.7));
        float drop = exp(-dot(p - c, p - c) * 95.0) * dt * 6.0;
        vec4 tint = i == 0 ? vec4(1, 0, 0, 0) : i == 1 ? vec4(0, 1, 0, 0) : vec4(0, 0, 1, 0);
        ink = mix(ink, tint, clamp(drop, 0.0, 1.0));
    }

    if (iFrame < 2) {
        float a = potential(p * 1.3, 3.0), b = potential(p * 1.3 + 9.0, 8.0);
        ink = vec4(smoothstep(0.75, 1.15, a), smoothstep(0.80, 1.20, b), smoothstep(0.95, 0.55, a), 0.0);
    }
    fragColor = ink;
}
