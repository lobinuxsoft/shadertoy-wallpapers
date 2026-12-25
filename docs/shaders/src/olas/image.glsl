// Olas al atardecer: los colores del ícono de la app, en movimiento.

float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
               mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

float fbm(vec2 p)
{
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
    return v;
}

// Altura de la ola n en x.
float wave(float x, float n)
{
    float t = iTime * (0.16 + 0.05 * n);
    return 0.090 * sin(x * (1.5 + 0.22 * n) + t + n * 2.1)
         + 0.034 * sin(x * (3.1 + 0.30 * n) - t * 1.3 + n * 4.7)
         + 0.012 * sin(x * 6.7 + t * 2.0 + n);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    vec2 p = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;

    // Cielo.
    vec3 col = mix(vec3(0.76, 0.27, 0.42), vec3(0.29, 0.12, 0.43), smoothstep(0.30, 0.68, uv.y));
    col = mix(col, vec3(0.085, 0.060, 0.235), smoothstep(0.58, 1.05, uv.y));

    // Estrellas, solo arriba.
    vec2 g = p * 46.0, id = floor(g);
    float h = hash(id);
    if (h > 0.93) {
        vec2 q = fract(g) - 0.5 - 0.6 * (vec2(hash(id + 3.0), hash(id + 7.0)) - 0.5);
        float blink = 0.6 + 0.4 * sin(iTime * (0.5 + 2.0 * h) + h * 90.0);
        col += vec3(1.0, 0.92, 0.82) * smoothstep(0.075, 0.0, length(q)) * blink * smoothstep(0.62, 0.95, uv.y);
    }

    // Sol.
    vec2 s = vec2(0.42, 0.115 + 0.012 * sin(iTime * 0.11));
    float d = length(p - s);
    col += vec3(1.0, 0.46, 0.26) * 0.42 * exp(-3.6 * d);
    col += vec3(1.0, 0.70, 0.36) * 0.50 * exp(-11.0 * d);

    // Nubes finas, encendidas cerca del sol.
    float c = fbm(vec2(p.x * 1.5 - iTime * 0.018, p.y * 7.5) + 5.0);
    float cloud = smoothstep(0.50, 0.80, c) * smoothstep(-0.12, 0.10, p.y) * smoothstep(0.46, 0.14, p.y);
    vec3 lit = mix(vec3(0.55, 0.20, 0.48), vec3(1.0, 0.60, 0.42), exp(-1.9 * d));
    col = mix(col, vec3(1.0, 0.93, 0.76), smoothstep(0.128, 0.122, d));
    col = mix(col, lit, cloud * 0.62);

    // Olas, de atrás para adelante.
    for (int i = 0; i < 6; i++) {
        float n = float(i), k = n / 5.0;
        float y = -0.015 - 0.083 * n + wave(p.x + n * 0.7, n);
        float depth = y - p.y;
        vec3 left  = mix(vec3(1.00, 0.70, 0.30), vec3(0.09, 0.76, 0.79), smoothstep(0.10, 0.52, k));
        vec3 right = mix(vec3(1.00, 0.38, 0.49), vec3(0.22, 0.42, 0.94), smoothstep(0.10, 0.52, k));
        vec3 body = mix(left, right, smoothstep(-0.85, 0.85, p.x + 0.12 * sin(iTime * 0.1 + n)));
        body = mix(body, vec3(0.045, 0.150, 0.390), smoothstep(0.55, 1.0, k) * 0.88);
        body *= 1.0 - 0.42 * smoothstep(0.0, 0.30, depth);
        // Vetas de luz dentro del agua.
        float grain = fbm(vec2(p.x * 3.2 + n * 9.0 + iTime * 0.05, depth * 20.0 - iTime * 0.08));
        body += body * 0.42 * (smoothstep(0.52, 0.80, grain) - 0.10);
        // Cresta encendida del lado del sol, y sombra sobre la ola de atrás.
        float facing = exp(-2.4 * abs(p.x - s.x));
        body += (vec3(1.0, 0.80, 0.58) * (0.20 + 0.60 * facing)) * exp(-95.0 * max(depth, 0.0));
        col *= 1.0 - 0.34 * exp(-26.0 * max(-depth, 0.0)) * step(0.5, n);
        float edge = 1.2 / iResolution.y;
        col = mix(col, body, smoothstep(-edge, edge, depth));
    }

    col *= 1.0 - 0.30 * dot(p, p) * 0.75;
    col += (hash(fragCoord + fract(iTime)) - 0.5) / 160.0;
    fragColor = vec4(col, 1.0);
}
