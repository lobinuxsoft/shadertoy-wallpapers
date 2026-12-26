// El suelo del monte: tierra, hojarasca y el follaje que rodea el claro. No se mueve, así que se
// pinta una sola vez por tamaño de pantalla. iChannel0 = Buffer A, iChannel1 = este mismo buffer.

// ------------------------------------------------------------------ monte
// Una hoja a lo largo de y, de -1 a 1. Devuelve distancia; v es de qué lado de la nervadura cae.
float leaf(vec2 q, float wide, out float v)
{
    float y = clamp(q.y * 0.5 + 0.5, 0.0, 1.0);
    float w = wide * pow(sin(3.14159 * pow(y, 0.72)), 0.85);
    v = q.x / max(w, 1e-3);
    float ends = max(abs(q.y) - 1.0, 0.0);
    return (abs(q.x) - w) * 0.75 + ends;
}

// Hojas tiradas al azar, una por casillero, de atrás hacia adelante.
void litter(inout vec3 c, vec2 p, float cell, float size, float salt, vec3 low, vec3 high, float fill, float aa)
{
    vec2 id = floor(p / cell);
    for (int k = 0; k < 9; k++) {
        vec2 i = id + vec2(k % 3 - 1, k / 3 - 1), h = hash2(i + salt);
        if (hash(i + salt + 3.3) > fill) continue;
        vec2 q = p - (i + 0.5 + 0.7 * (h - 0.5)) * cell;
        q = spin(h.x * 6.2832) * q / (size * (0.7 + 0.6 * h.y));
        float v, d = leaf(q, 0.42, v) * size;
        if (d > 0.35 * size) continue;
        c *= 1.0 - 0.45 * smoothstep(0.35 * size, 0.0, d);
        float ribs = smoothstep(0.25, 0.0, abs(fract(q.y * 5.0 - abs(v) * 1.1) - 0.5) - 0.32), spine = smoothstep(0.10, 0.02, abs(v));
        vec3 tint = mix(low, high, hash(i + salt + 8.0)) * (0.72 + 0.28 * v * (h.x > 0.5 ? 1.0 : -1.0) + 0.22 * spine - 0.10 * ribs);
        c = mix(c, tint, smoothstep(aa, -aa, d));
    }
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 screen = iResolution.xy;
    fragColor = texelFetch(iChannel1, ivec2(fragCoord), 0);
    if (fragColor.a > 0.5) return;

    vec2 p = toWorld(fragCoord, screen), all = vec2(field(screen));
    float aa = 0.8 / cellPixels(screen);
    vec2 r = spin(0.6) * p;
    float grain = 0.5 * noise(r * 2.3) + 0.3 * noise(spin(1.1) * r * 5.1) + 0.2 * noise(spin(2.0) * r * 11.7);
    vec3 c = mix(vec3(0.034, 0.080, 0.076), vec3(0.070, 0.115, 0.078), noise(p * 0.7)) * (0.55 + 0.95 * grain);
    litter(c, p, 1.7, 0.80, 11.0, vec3(0.036, 0.100, 0.092), vec3(0.120, 0.105, 0.050), 0.75, aa * 2.0);
    litter(c, p + 7.7, 2.3, 0.62, 47.0, vec3(0.055, 0.150, 0.110), vec3(0.185, 0.100, 0.050), 0.50, aa * 1.5);
    ivec2 cell = ivec2(floor(p));
    float edge = roundBox(p - 0.5 * all, 0.5 * all + 0.10, 0.5), outside = 0.0;
    // Un damero apenas marcado, para contar celdas.
    if (edge < 0.0) c *= ((cell.x + cell.y) & 1) == 0 ? 1.12 : 0.90;
    c *= 1.0 - 0.65 * smoothstep(-0.55, 0.15, edge + 0.22 * (noise(p * 1.7) - 0.5));
    if (edge > -0.3) {
        vec3 over = c;
        litter(over, p + 3.3, 1.25, 1.15, 71.0, vec3(0.012, 0.070, 0.060), vec3(0.036, 0.155, 0.105), 0.95, aa);
        litter(over, p + 9.1, 1.6, 1.10, 93.0, vec3(0.016, 0.110, 0.084), vec3(0.066, 0.220, 0.125), 0.60, aa);
        outside = smoothstep(0.02, 0.10, edge + 0.10 * sin(p.x * 3.0) * sin(p.y * 2.6));
        c = mix(c, over, outside);
    }
    fragColor = vec4(c, 1.0 + outside);
}
