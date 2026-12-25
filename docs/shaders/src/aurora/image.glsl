// Aurora sobre la laguna.

float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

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
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.07 + 13.0; a *= 0.5; }
    return v;
}

// Tres cortinas de luz: un borde de abajo marcado y rayos que se apagan hacia arriba.
vec3 aurora(vec2 p)
{
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 3; i++) {
        float n = float(i), t = iTime * (0.045 + 0.012 * n);
        float x = p.x * (1.0 + 0.25 * n) + n * 3.7;
        float fold = fbm(vec2(x * 1.15 + t * 1.6, t + n * 5.0));
        float base = 0.10 + 0.075 * n + 0.34 * (fold - 0.5) + 0.05 * sin(x * 2.3 - t * 3.0);
        float up = p.y - base;
        float rays = 0.45 + 0.85 * noise(vec2(x * 17.0 + fold * 15.0, t * 5.0)) * noise(vec2(x * 5.0 - t * 4.0, n));
        float light = smoothstep(-0.018, 0.018, up) * exp(-max(up, 0.0) * (6.2 - 0.9 * n)) * rays;
        light *= 0.35 + 0.95 * smoothstep(0.30, 0.68, fbm(vec2(x * 0.8 - t * 2.0, n * 9.0)));
        vec3 tint = mix(vec3(0.16, 0.98, 0.62), vec3(0.18, 0.62, 0.95), smoothstep(0.0, 0.20, up));
        tint = mix(tint, vec3(0.66, 0.26, 0.86), smoothstep(0.12, 0.42, up));
        sum += tint * light * (1.0 - 0.22 * n);
    }
    return sum;
}

float ridge(float x, float n)
{
    return 0.10 * fbm(vec2(x * (1.6 + n) + n * 21.0, n)) + 0.055 * abs(sin(x * 1.7 + n * 2.0)) - 0.05 * n;
}

vec3 sky(vec2 p)
{
    vec3 col = mix(vec3(0.030, 0.085, 0.135), vec3(0.010, 0.016, 0.050), smoothstep(-0.05, 0.50, p.y));
    vec2 g = p * 58.0, id = floor(g);
    float h = hash(id);
    vec2 q = fract(g) - 0.5 - 0.5 * (vec2(hash(id + 5.0), hash(id + 9.0)) - 0.5);
    float star = step(0.90, h) * smoothstep(0.09, 0.0, length(q)) * (0.55 + 0.45 * sin(iTime * (1.0 + 3.0 * h) + h * 70.0));
    vec3 a = aurora(p);
    col += vec3(0.85, 0.92, 1.0) * star * (1.0 - 0.6 * min(a.g, 1.0));
    col += a * 0.92;
    // Dos cordones de montañas.
    for (int i = 0; i < 2; i++) {
        float n = float(i);
        float y = ridge(p.x, n) - 0.055;
        vec3 rock = mix(vec3(0.030, 0.075, 0.105), vec3(0.008, 0.020, 0.036), n);
        rock += vec3(0.10, 0.42, 0.34) * 0.22 * smoothstep(-0.05, 0.0, p.y - y) * (1.0 - n);
        col = mix(col, rock, smoothstep(0.0025, -0.0025, p.y - y));
    }
    return col;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 p = (fragCoord - 0.5 * iResolution.xy) / iResolution.y;
    const float shore = -0.17;
    p.y -= shore + 0.0;
    vec3 col;
    if (p.y > 0.0) {
        col = sky(p);
    } else {
        // El agua: el mismo cielo dado vuelta, con ondas que crecen hacia el que mira.
        float near = -p.y;
        float w = noise(vec2(p.x * 7.0, near * 95.0 / (0.25 + near * 2.0) - iTime * 0.55)) - 0.5;
        vec2 q = vec2(p.x + w * near * 0.16, near * 0.92 + w * near * 0.30);
        col = sky(q) * vec3(0.52, 0.62, 0.70) * (1.0 - 0.75 * near);
        col += vec3(0.05, 0.13, 0.15) * smoothstep(0.012, 0.0, near);
    }
    col = 1.0 - exp(-col * 1.35);
    col += (hash(fragCoord + fract(iTime)) - 0.5) / 170.0;
    fragColor = vec4(col, 1.0);
}
