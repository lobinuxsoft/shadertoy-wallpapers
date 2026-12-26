// El mar: rayos de sol que no llegan al fondo, plancton, y las criaturas con su propia luz.
// iChannel0 = Buffer A.

// ------------------------------------------------------------------ letras
// Trazos redondos en una caja de 0.6 x 1, hechos con segmentos y óvalos.
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, e = b - a; return length(q - e * clamp(dot(q, e) / dot(e, e), 0.0, 1.0)); }
float ring(vec2 p, vec2 c, vec2 h, float r) { return abs(roundBox(p - c, h, r)); }

float letter(int c, vec2 p)
{
    vec2 m = vec2(0.6 - p.x, p.y), u = vec2(p.x, 1.0 - p.y);
    float O = ring(p, vec2(0.3, 0.5), vec2(0.3, 0.5), 0.3);
    if (c == 0 || c == 24) return O;
    if (c == 1) return min(seg(p, vec2(0.36, 0), vec2(0.36, 1)), seg(p, vec2(0.36, 1), vec2(0.12, 0.80)));
    if (c == 2) return p.y > 0.70 || (p.x > 0.3 && p.y > 0.55) ? ring(p, vec2(0.3, 0.71), vec2(0.3, 0.29), 0.29) : min(min(seg(p, vec2(0.53, 0.53), vec2(0, 0)), seg(p, vec2(0), vec2(0.6, 0))), length(p - vec2(0.01, 0.70)));
    if (c == 3 || c == 8) {
        float up = ring(p, vec2(0.3, 0.76), vec2(0.26, 0.24), 0.24), low = ring(p, vec2(0.3, 0.27), vec2(0.3, 0.27), 0.27);
        if (c == 3 && p.x < 0.22) { up = p.y > 0.76 ? up : length(p - vec2(0.22, 0.52)); low = p.y < 0.24 ? low : length(p - vec2(0.22, 0.54)); }
        return min(up, low);
    }
    if (c == 4) return min(min(seg(p, vec2(0.42, 0), vec2(0.42, 1)), seg(p, vec2(0.42, 1), vec2(0, 0.28))), seg(p, vec2(0, 0.28), vec2(0.6, 0.28)));
    if (c == 5) return min(min(seg(p, vec2(0.06, 1), vec2(0.55, 1)), seg(p, vec2(0.06, 1), vec2(0.03, 0.56))), p.x > 0.24 || p.y < 0.16 ? ring(p, vec2(0.3, 0.31), vec2(0.3, 0.31), 0.29) : min(seg(p, vec2(0.03, 0.56), vec2(0.24, 0.62)), length(p - vec2(0.03, 0.16))));
    if (c == 6 || c == 9) { vec2 q = c == 6 ? p : vec2(0.6 - p.x, 1.0 - p.y); return min(ring(q, vec2(0.3, 0.30), vec2(0.3, 0.30), 0.29), q.y > 0.3 ? (q.x < 0.3 || q.y > 0.84 ? ring(q, vec2(0.3, 0.5), vec2(0.3, 0.5), 0.3) : length(q - vec2(0.55, 0.84))) : 9.0); }
    if (c == 7) return min(seg(p, vec2(0, 1), vec2(0.6, 1)), seg(p, vec2(0.6, 1), vec2(0.2, 0)));
    if (c == 10) return min(min(seg(p, vec2(0), vec2(0.3, 1)), seg(m, vec2(0), vec2(0.3, 1))), seg(p, vec2(0.11, 0.32), vec2(0.49, 0.32)));
    if (c == 13) return p.x > 0.3 ? O : min(seg(p, vec2(0), vec2(0, 1)), min(seg(p, vec2(0), vec2(0.3, 0)), seg(u, vec2(0), vec2(0.3, 0))));
    if (c == 14 || c == 15 || c == 21) {
        float e = min(seg(p, vec2(0), vec2(0, 1)), c == 15 ? 9.0 : seg(p, vec2(0), vec2(0.54, 0)));
        return c == 21 ? e : min(e, min(seg(p, vec2(0, 1), vec2(0.54, 1)), seg(p, vec2(0, 0.52), vec2(0.46, 0.52))));
    }
    if (c == 16) return min(p.x > 0.3 && p.y > 0.42 && p.y < 0.80 ? length(p - vec2(0.56, 0.80)) : O, min(seg(p, vec2(0.34, 0.46), vec2(0.6, 0.46)), seg(p, vec2(0.6, 0.46), vec2(0.6, 0.3))));
    if (c == 18) return seg(p, vec2(0.3, 0), vec2(0.3, 1));
    if (c == 22) return min(min(seg(p, vec2(0), vec2(0, 1)), seg(m, vec2(0), vec2(0, 1))), min(seg(p, vec2(0, 1), vec2(0.3, 0.42)), seg(m, vec2(0, 1), vec2(0.3, 0.42))));
    if (c == 23) return min(min(seg(p, vec2(0), vec2(0, 1)), seg(m, vec2(0), vec2(0, 1))), seg(p, vec2(0, 1), vec2(0.6, 0)));
    if (c == 25) return min(seg(p, vec2(0), vec2(0, 1)), p.x > 0.3 ? ring(p, vec2(0.3, 0.70), vec2(0.3, 0.30), 0.30) : min(seg(p, vec2(0, 1), vec2(0.3, 1)), seg(p, vec2(0, 0.4), vec2(0.3, 0.4))));
    if (c == 28) { vec2 q = p.y > 0.5 ? p : vec2(0.6 - p.x, 1.0 - p.y); return q.x > 0.3 && q.y < 0.80 ? min(length(q - vec2(0.55, 0.84)), seg(q, vec2(0.28, 0.515), vec2(0.32, 0.5))) : ring(q, vec2(0.3, 0.757), vec2(0.3, 0.243), 0.243); }
    if (c == 29) return min(seg(p, vec2(0.3, 0), vec2(0.3, 1)), seg(p, vec2(0, 1), vec2(0.6, 1)));
    if (c == 30) return p.y > 0.4 ? min(seg(p, vec2(0, 0.4), vec2(0, 1)), seg(m, vec2(0, 0.4), vec2(0, 1))) : O;
    if (c == 31) return min(seg(p, vec2(0.3, 0), vec2(0, 1)), seg(m, vec2(0.3, 0), vec2(0, 1)));
    if (c == 36) return min(seg(p, vec2(0.08, 0.5), vec2(0.52, 0.5)), seg(p, vec2(0.3, 0.28), vec2(0.3, 0.72)));
    return 9.0;
}

const int PUNTOS = 410351513, OLEADA = 220783960, PAUSA = 175235737, FIN = 95375;

// Hasta cinco letras de seis bits por entero. p va en alturas de letra desde el principio de la palabra.
float word(int a, int b, int n, vec2 p)
{
    if (p.y < -0.6 || p.y > 1.6) return 9.0;
    float d = 9.0;
    int i = int(floor((p.x + 0.13) / 0.86));
    for (int k = i - 1; k <= i + 1; k++)
        if (k >= 0 && k < n) d = min(d, letter(((k < 5 ? a >> (6 * k) : b >> (6 * (k - 5))) & 63), p - vec2(0.86 * float(k), 0)));
    return d;
}

// Un número alineado a la izquierda, o al centro si mid.
float number(int v, vec2 p, bool mid, bool plus)
{
    int n = 1;
    for (int t = v / 10; t > 0; t /= 10) n++;
    int all = plus ? n + 1 : n;
    if (mid) p.x += 0.43 * float(all) - 0.13;
    if (p.y < -0.6 || p.y > 1.6) return 9.0;
    int i = int(floor((p.x + 0.13) / 0.86));
    float d = 9.0;
    for (int k = i - 1; k <= i + 1; k++) {
        if (k < 0 || k >= all) continue;
        int c = 36;
        if (!plus || k > 0) { int e = all - 1 - k, w = v; for (int j = 0; j < e; j++) w /= 10; c = w % 10; }
        d = min(d, letter(c, p - vec2(0.86 * float(k), 0)));
    }
    return d;
}

// ------------------------------------------------------------------ mar
vec3 tone(int kind) { return kind == 1 ? vec3(0.16, 0.92, 0.86) : kind == 2 ? vec3(0.98, 0.36, 0.74) : kind == 3 ? vec3(1.00, 0.66, 0.20) : vec3(0.55, 0.75, 1.0); }

float dune(float x, float n) { return noise(vec2(x * 0.22 + n * 7.3, n)) * 1.6 + noise(vec2(x * 0.9 + n * 3.1, n + 4.0)) * 0.35; }

vec3 sea(vec2 p, Game g, float wide)
{
    float h = p.y / 20.0, t = iTime;
    vec3 c = mix(vec3(0.004, 0.016, 0.045), vec3(0.010, 0.130, 0.215), smoothstep(-0.1, 1.15, h));
    c = mix(c, vec3(0.030, 0.255, 0.330), smoothstep(0.75, 1.35, h) * 0.8);
    c += vec3(0.05, 0.015, 0.09) * exp(-pow((h - 0.28) * 3.4, 2.0));
    // Rayos de luz desde la superficie.
    float a = (p.x * 0.9 + 6.0) / (31.0 - p.y);
    float rays = noise(vec2(a * 17.0 + t * 0.10, t * 0.13)) * noise(vec2(a * 39.0 - t * 0.14, 3.0 + t * 0.09));
    c += vec3(0.10, 0.42, 0.46) * smoothstep(0.12, 0.85, rays) * smoothstep(0.05, 1.05, h) * 0.75;
    // Plancton en tres distancias.
    for (int k = 0; k < 3; k++) {
        float z = 0.8 + 0.75 * float(k);
        vec2 q = p * z + vec2(t * 0.10 * z - g.x * 0.05 * z, -t * 0.16 * z + float(k) * 9.0), i = floor(q), r = hash2(i + float(k) * 31.0);
        float d = length(fract(q) - 0.15 - 0.7 * r), size = 0.018 + 0.05 * r.x * r.y;
        c += vec3(0.35, 0.85, 0.85) * smoothstep(size, 0.0, d) * (0.15 + 0.45 * hash(i + 5.0)) * (0.6 + 0.4 * sin(t * 1.3 + r.x * 30.0));
    }
    return c;
}

// Fondo marino: tres lomas y algas que se hamacan.
void seabed(inout vec3 c, vec2 p, Game g, float aa)
{
    for (int k = 0; k < 3; k++) {
        float n = float(k), x = p.x + g.x * (0.02 + 0.03 * n) + n * 17.0, top = dune(x, n) + 1.15 - 0.72 * n;
        vec3 tint = mix(vec3(0.010, 0.070, 0.105), vec3(0.003, 0.014, 0.026), n * 0.5);
        if (k > 0) {
            // Una mata por casillero.
            float cell = 2.6, id = floor(x / cell);
            for (float j = -1.0; j <= 1.0; j++) {
                float s = hash(vec2(id + j, n)), tall = (1.0 + 2.6 * s) * (k == 2 ? 0.8 : 1.0), base = (id + j + 0.5 + 0.35 * (s - 0.5)) * cell;
                if (s < 0.30) continue;
                float y = (p.y - dune(base, n) - 1.0 + 0.72 * n) / tall;
                if (y < 0.0 || y > 1.0) continue;
                for (float b = -1.0; b <= 1.0; b++) {
                    float sway = b * 0.28 * y + 0.24 * y * y * sin(iTime * 0.8 + s * 9.0 + y * 2.2 + b);
                    float leaf = abs(x - base - sway) - 0.085 * (1.0 - y) * (0.72 + 0.28 * sin(y * 24.0 + b));
                    c = mix(c, tint + vec3(0.0, 0.035, 0.03) * y, smoothstep(aa, -aa, leaf));
                }
            }
        }
        float edge = p.y - top;
        c = mix(c, tint + vec3(0.02, 0.10, 0.11) * exp(-max(-edge, 0.0) * 5.0) * (1.0 - 0.4 * n), smoothstep(aa, -aa, edge));
    }
}

// ------------------------------------------------------------------ criaturas
// Cada una devuelve su color ya con luz y cuánto tapa. q va en su propio marco, mirando abajo.
vec4 medusa(vec2 q, vec3 tint, float beat, float seed)
{
    float pump = 0.5 + 0.5 * sin(beat);
    vec2 b = q - vec2(0, 0.12);
    float w = 0.62 + 0.09 * pump, h = 0.56 - 0.06 * pump;
    float bell = b.y > 0.0 ? length(b / vec2(w, h)) - 1.0 : abs(b.x) / w - 1.0 + smoothstep(0.0, -0.26, b.y) * 0.25;
    float rim = -0.17 - 0.045 * cos(b.x * 17.0) * (1.0 - pump * 0.5);
    float inside = smoothstep(0.05, -0.05, bell) * smoothstep(rim - 0.03, rim + 0.03, b.y);
    float edge = exp(-abs(bell) * 9.0) * step(rim, b.y);
    vec3 c = tint * (0.34 + 0.80 * edge + 0.55 * exp(-dot(b - vec2(0, 0.1), b - vec2(0, 0.1)) * 12.0));
    c += tint * 0.5 * smoothstep(0.55, 1.0, cos(atan(b.x, b.y + 0.25) * 9.0)) * smoothstep(-0.9, 0.0, bell) * 0.5;
    c += vec3(1) * smoothstep(0.13, 0.03, length((b - vec2(-0.24, 0.27)) * vec2(0.8, 1.5))) * 0.55;
    // Ojos, dos puntos claros.
    float eyes = smoothstep(0.075, 0.045, length(vec2(abs(b.x) - 0.17, b.y - 0.03)));
    c = mix(c, vec3(1.0, 0.98, 0.9), eyes);
    c = mix(c, vec3(0.01, 0.02, 0.05), smoothstep(0.045, 0.02, length(vec2(abs(b.x) - 0.17, b.y - 0.015))));
    float a = inside * 0.88;
    // Tentáculos.
    if (b.y < -0.05 && b.y > -1.15) {
        float y = -0.12 - b.y;
        for (float i = -2.0; i <= 2.0; i++) {
            float x = i * 0.19 * (1.0 - 0.25 * y) + 0.12 * y * sin(beat - y * 6.0 + i * 1.3 + seed), len = 1.0 - 0.13 * abs(i);
            float line = smoothstep(0.055, 0.012, abs(b.x - x)) * smoothstep(len, len * 0.3, y) * step(0.0, y) * (1.0 - inside);
            c = mix(c, tint * (0.65 + 0.5 * sin(y * 22.0 - beat * 2.0)), line * (1.0 - a)); a = max(a, line * 0.75);
        }
    }
    return vec4(c, a);
}

vec4 pez(vec2 q, vec3 tint, float beat, float seed)
{
    // Un pez farol visto de frente: cuerpo redondo, aletas y un farol colgando.
    float flap = sin(beat * 1.6);
    float body = length(q / vec2(0.56, 0.50)) - 1.0;
    vec2 f = vec2(abs(q.x) - 0.52, q.y - 0.02 - 0.12 * flap * (abs(q.x) - 0.4));
    float fin = max(abs(f.y) - 0.32 * smoothstep(-0.12, 0.45, f.x), max(-f.x - 0.12, f.x - 0.42 + 0.10 * cos(f.y * 21.0)));
    float a = max(smoothstep(0.03, -0.03, body), smoothstep(0.02, -0.02, fin) * 0.82);
    float dome = sqrt(max(1.0 - pow(body + 1.0, 2.0), 0.0));
    vec3 c = body < 0.0 ? tint * (0.16 + 0.50 * dome * (0.5 + 0.5 * q.y / 0.5)) : tint * (0.55 + 0.22 * cos(f.y * 42.0));
    c += tint * 0.75 * smoothstep(0.24, 0.0, abs(body + 0.04)) * step(body, 0.02);
    float eyes = length((vec2(abs(q.x) - 0.22, q.y - 0.10)) / vec2(1.0, 1.15));
    c = mix(c, vec3(1.0, 0.96, 0.82), smoothstep(0.17, 0.145, eyes));
    c = mix(c, vec3(0.03, 0.01, 0.06), smoothstep(0.095, 0.07, length(vec2(abs(q.x) - 0.20, q.y - 0.07))));
    // Sonrisa con dientes.
    float smile = abs(q.y + 0.17 - 0.45 * q.x * q.x) - 0.055 * smoothstep(0.34, 0.1, abs(q.x));
    c = mix(c, mix(vec3(0.05, 0.0, 0.04), vec3(1.0, 0.95, 0.9), smoothstep(0.2, 0.6, abs(sin(q.x * 27.0)))), smoothstep(0.02, 0.0, smile) * step(abs(q.x), 0.34) * step(body, 0.0));
    vec2 lure = vec2(0.16 * sin(beat * 0.7 + seed), 0.86);
    float stalk = seg(q, vec2(0, 0.45), lure * vec2(0.6, 0.93)) - 0.018;
    c = mix(c, tint * 0.5, smoothstep(0.02, 0.0, stalk) * (1.0 - a)); a = max(a, smoothstep(0.02, 0.0, stalk));
    float light = length(q - lure);
    c = mix(c, vec3(1.0, 0.97, 0.8), smoothstep(0.11, 0.07, light)); a = max(a, smoothstep(0.11, 0.07, light));
    return vec4(c, a);
}

vec4 erizo(vec2 q, vec3 tint, float beat, float hurt)
{
    // Una corona de púas con un núcleo que late.
    float r = length(q), an = atan(q.y, q.x) + 0.35 * sin(beat * 0.35);
    float spikes = 0.56 + 0.30 * pow(0.5 + 0.5 * cos(an * 11.0), 3.0) * (0.85 + 0.15 * sin(beat));
    float d = r - spikes, core = r - 0.36 - 0.03 * sin(beat);
    float dome = sqrt(max(1.0 - r * r / 0.33, 0.0));
    vec3 c = mix(tint * vec3(0.62, 0.22, 0.30), tint * 0.95, smoothstep(0.52, 0.86, r));
    c += tint * dome * (0.35 + 0.35 * q.y);
    c = mix(c, vec3(1.0, 0.92, 0.66) * (0.85 + 0.3 * dome), smoothstep(0.03, -0.03, core));
    float lids = max(abs(q.y) - 0.24 * (1.0 - 5.0 * q.x * q.x), -1.0);
    c = mix(c, vec3(0.16, 0.02, 0.10), smoothstep(0.02, -0.01, length(q * vec2(1.9, 1.0)) - 0.24) * step(lids, 0.02));
    c += vec3(1) * smoothstep(0.07, 0.03, length(q - vec2(-0.13, 0.17))) * 0.8;
    c = mix(c, c * vec3(1.15, 0.45, 0.40), min(hurt, 2.0) * 0.38);
    return vec4(c, smoothstep(0.025, -0.025, d));
}

vec4 submarine(vec2 q, float tilt, float thrust)
{
    q = spin(tilt) * q;
    vec2 m = vec2(abs(q.x), q.y);
    float hull = roundBox(q - vec2(0, -0.08), vec2(0.66, 0.40), 0.38);
    float tank = roundBox(m - vec2(0.72, -0.22), vec2(0.17, 0.34), 0.16);
    float gun = roundBox(q - vec2(0, 0.52), vec2(0.13, 0.26), 0.07);
    float glass = length(q - vec2(0, 0.10)) - 0.33;
    float all = min(min(hull, tank), gun);
    float a = smoothstep(0.025, -0.02, all);
    vec3 c = mix(vec3(0.98, 0.62, 0.16), vec3(0.62, 0.20, 0.10), smoothstep(0.35, -0.5, q.y));
    if (gun < hull) c = vec3(0.55, 0.66, 0.74) * (0.8 + 1.4 * smoothstep(0.1, 0.0, abs(q.x + 0.05)));
    if (tank < min(hull, gun)) c = mix(vec3(0.80, 0.86, 0.90), vec3(0.24, 0.32, 0.40), smoothstep(0.62, 0.88, m.x));
    c *= 0.75 + 0.45 * smoothstep(0.0, -0.16, all);
    c += vec3(1.0, 0.85, 0.6) * smoothstep(0.05, 0.0, abs(length((q - vec2(0, -0.08)) / vec2(0.60, 0.34)) - 1.0)) * smoothstep(0.0, 0.4, q.y) * 0.5;
    // La cabina de vidrio, con luz adentro.
    float dome = sqrt(max(1.0 - pow((glass + 0.33) / 0.33, 2.0), 0.0));
    vec3 cabin = vec3(0.06, 0.32, 0.40) + vec3(0.35, 0.95, 0.90) * pow(1.0 - dome, 1.6) + vec3(0.9, 0.8, 0.4) * smoothstep(0.22, 0.0, length(q - vec2(0, 0.0))) * 0.7;
    cabin += vec3(1) * smoothstep(0.10, 0.03, length((q - vec2(-0.12, 0.24)) * vec2(0.8, 1.3))) * 0.85;
    c = mix(c, vec3(0.40, 0.18, 0.08), smoothstep(0.065, 0.045, glass));
    c = mix(c, cabin, smoothstep(0.015, -0.015, glass));
    return vec4(c, a);
}

vec3 textured(vec3 c, vec3 ink, float d, float w, float aa)
{
    c = c * (1.0 - 0.35 * exp(-max(d - w, 0.0) * 5.0)) + ink * vec3(0.10, 0.22, 0.24) * exp(-max(d - w, 0.0) * 8.0);
    return mix(c, ink, smoothstep(aa, -aa, d - w));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 screen = iResolution.xy;
    Game g = loadGame(iChannel0);
    float wide = halfWide(screen), aa = 0.8 / unitPixels(screen);
    vec2 still = toWorld(fragCoord, screen);
    vec2 p = still + g.shake * vec2(sin(g.clock * 73.0), cos(g.clock * 61.0)) * 0.5;

    // Un golpe manda una onda por el agua.
    if (g.lost < 1.0) {
        vec2 d = p - vec2(g.x, FLOOR_Y);
        float r = length(d);
        p -= d / max(r, 0.1) * exp(-pow((r - g.lost * 22.0) * 0.8, 2.0)) * 0.8 * (1.0 - g.lost);
    }

    vec3 c = sea(p, g, wide);
    // El farol del submarino.
    vec2 b = p - vec2(g.x, FLOOR_Y + 0.5);
    if (b.y > 0.0 && g.phase != OVER)
        c += vec3(0.32, 0.62, 0.55) * smoothstep(0.30, 0.0, abs(b.x - g.vx * 0.012 * b.y) / (0.9 + b.y) ) * exp(-b.y * 0.16) * 0.30 * (0.8 + 0.4 * noise(p * 1.3 - vec2(0, iTime * 0.5)));
    seabed(c, p, g, aa);

    // Las cosas de esta baldosa. Primero las luces, después los cuerpos.
    ivec2 t = ivec2(floor(p.x) + 16.0, floor(p.y));
    vec3 lights = vec3(0);
    vec4 front = vec4(0);
    if (t.x >= 0 && t.x < 32 && t.y >= 0 && t.y < 20) for (int k = 0; k < 12; k++) {
        int i = int(T(TILES + ivec2(3 * t.x + k / 4, t.y))[k & 3]) - 1;
        if (i < 0) break;
        vec4 o = PLACE(i), s = SHAPE(i);
        if (s.x < 0.5) continue;
        vec2 q = p - o.xy;
        float r = length(q);
        if (i < FOES) {
            int kind = int(s.x);
            vec3 tint = tone(kind);
            float seed = float(i) * 1.7, beat = iTime * (kind == 3 ? 3.0 : 4.2) + seed;
            bool diving = int(s.z) == DIVING;
            float lean = int(s.z) == RESTING ? 0.12 * sin(beat * 0.5) : clamp(o.z * 0.07, -1.1, 1.1);
            lights += tint * (exp(-r * r * 1.1) * 0.24 + exp(-r * 3.0) * 0.14) * (diving ? 2.0 : 1.0) * smoothstep(2.1, 1.2, r);
            vec2 w = spin(lean) * q / 1.12;
            vec4 body = kind == 1 ? medusa(w, tint, beat, seed) : kind == 2 ? pez(w, tint, beat, seed) : erizo(w, tint, beat, s.y);
            if (kind == 2) { vec2 l = w - vec2(0.16 * sin(beat * 0.7 + seed), 0.86); lights += vec3(1.0, 0.85, 0.5) * exp(-dot(l, l) * 14.0) * 0.6; }
            front = mix(front, vec4(body.rgb, 1.0), body.a);
        } else if (i < BOLTS) {
            // Un torpedo de luz, con cola.
            vec2 way = normalize(o.zw), l = vec2(dot(q, vec2(way.y, -way.x)), dot(q, way));
            float d = seg(l, vec2(0, -0.55), vec2(0, 0.15));
            lights += vec3(0.45, 1.0, 0.80) * (exp(-d * d * 260.0) * 1.5 + exp(-d * 8.0) * 0.40) * smoothstep(1.0, 0.6, r) * smoothstep(-0.9, 0.1, l.y);
        } else if (i < FLASHES) {
            vec3 tint = mix(tone(int(s.z)), vec3(1.0, 0.35, 0.25), 0.35);
            float pulse = 1.0 + 0.18 * sin(s.y * 26.0);
            lights += tint * exp(-r * 6.0) * 1.1 * smoothstep(0.95, 0.5, r);
            front = mix(front, vec4(mix(vec3(1.0, 0.95, 0.88), tint, smoothstep(0.06, 0.20, r)), 1.0), smoothstep(0.23 * pulse + aa, 0.23 * pulse - aa, r));
        } else {
            // La criatura se deshace en chispas y burbujas.
            float age = s.y, big = s.x > 8.5 ? 2.0 : 1.0;
            vec3 tint = s.x > 8.5 ? vec3(1.0, 0.55, 0.2) : tone(int(s.x));
            float out1 = big * 2.1 * (1.0 - exp(-4.5 * age));
            lights += tint * exp(-pow((r - out1 * 1.05) * 5.0, 2.0)) * exp(-age * 5.0) * 0.8 + vec3(1.0, 0.95, 0.85) * exp(-r * r * 3.0 / big) * exp(-age * 9.0) * 1.6;
            for (float j = 0.0; j < 14.0; j++) {
                vec2 h = hash2(vec2(s.w * 91.0, j));
                float an = (j + h.x) * 0.449, far = out1 * (0.35 + 0.75 * h.y);
                vec2 at = vec2(cos(an), sin(an)) * far + vec2(0.08 * sin(age * 9.0 + j), age * age * (h.x > 0.5 ? 1.1 : -0.5));
                float size = big * (0.05 + 0.09 * h.x * h.y) * smoothstep(1.6, 0.4, age), e = length(q - at);
                if (h.x > 0.5) lights += mix(tint, vec3(0.8, 1.0, 1.0), 0.5) * (smoothstep(0.035, 0.0, abs(e - size * 1.3)) * 0.55 + smoothstep(size, 0.0, length(q - at - size * vec2(-0.4, 0.5))) * 0.5) * smoothstep(1.6, 0.8, age);
                else lights += tint * exp(-e * e / (size * size * 0.8 + 1e-4)) * 1.3 * smoothstep(1.3, 0.2, age);
            }
        }
    }
    c += lights;
    c = mix(c, front.rgb, front.a);

    if (g.phase != OVER) {
        vec2 q = p - vec2(g.x, FLOOR_Y + 0.08 * sin(iTime * 1.6));
        float blink = g.safe > 0.0 && g.lives < 3 ? 0.55 + 0.45 * sin(g.clock * 22.0) : 1.0;
        if (dot(q, q) < 9.0) {
            // Burbujas de la hélice.
            for (float j = 0.0; j < 5.0; j++) {
                float a = fract(iTime * 0.9 + j * 0.2), h = hash(vec2(j, floor(iTime * 0.9 + j * 0.2)));
                vec2 at = vec2((h > 0.5 ? 0.72 : -0.72) - g.vx * 0.05 * a + 0.1 * sin(a * 12.0 + j), -0.55 - a * 0.9);
                c += vec3(0.6, 0.95, 1.0) * smoothstep(0.03, 0.0, abs(length(q - at) - 0.06 - 0.05 * h)) * (1.0 - a) * 0.6 * blink;
            }
            vec4 s = submarine(q, clamp(-g.vx * 0.022, -0.3, 0.3), abs(g.vx));
            if (g.power > 0.0) c += vec3(0.3, 1.0, 0.75) * exp(-abs(length(q) - 1.15) * 9.0) * 0.6 * min(g.power, 1.0);
            c = mix(c, s.rgb, s.a * blink);
            float flash = g.cool > 0.10 ? exp(-dot(q - vec2(0, 0.95), q - vec2(0, 0.95)) * 9.0) : 0.0;
            c += vec3(0.6, 1.0, 0.85) * flash * 0.5;
        }
    }

    // Números y vidas.
    vec3 ink = vec3(0.90, 1.0, 0.98), faint = vec3(0.42, 0.72, 0.74);
    bool slim = wide < 9.0;
    vec2 q = still - vec2(-wide * screen.x / screen.y / max(screen.x / screen.y, 1e-3) + 0.9, slim ? 19.1 : 18.6);
    if (!slim) q = still - vec2(-0.5 * screen.x / unitPixels(screen) + 1.0, 18.7);
    c = textured(c, faint, 0.36 * word(PUNTOS, 28, 6, q / 0.36), 0.026, aa);
    c = textured(c, ink, 0.86 * number(g.points, (q + vec2(0, 1.25)) / 0.86, false, false), 0.058, aa);
    vec2 r = still - vec2(0.5 * screen.x / unitPixels(screen) - 2.9, slim ? 19.1 : 18.7);
    c = textured(c, faint, 0.36 * word(OLEADA, 10, 6, r / 0.36), 0.026, aa);
    c = textured(c, ink, 0.86 * number(g.wave, (r + vec2(0, 1.25)) / 0.86, false, false), 0.058, aa);
    vec2 l = still - vec2(-0.5 * screen.x / unitPixels(screen) + 1.0, 0.75);
    int n = int(floor(l.x / 0.95 + 0.5));
    if (n >= 0 && n < g.lives - 1 && abs(l.y) < 0.6) { vec4 s = submarine((l - vec2(float(n) * 0.95, 0)) * 2.4, 0.0, 0.0); c = mix(c, s.rgb, s.a * 0.9); }
    if (g.gainAge < 0.9) {
        vec2 at = g.gainAt + vec2(0, 0.9 + g.gainAge * 1.3);
        c = mix(c, textured(c, vec3(1.0, 0.95, 0.72), 0.42 * number(int(g.gain), (still - at) / 0.42, true, true), 0.036, aa), smoothstep(0.9, 0.5, g.gainAge));
    }
    if (g.phase == OVER || g.paused) {
        c *= 0.55;
        float d = g.paused ? 1.3 * word(PAUSA, 0, 5, (still - vec2(-2.7, 9.6)) / 1.3) : 2.2 * word(FIN, 0, 3, (still - vec2(-2.6, 10.0)) / 2.2);
        c = textured(c, ink, d, g.paused ? 0.09 : 0.16, aa);
        if (!g.paused) c = textured(c, ink, 0.9 * number(g.points, (still - vec2(0, 8.0)) / 0.9, true, false), 0.062, aa);
    }

    vec2 v = fragCoord / screen - 0.5;
    c *= 1.0 - 0.8 * dot(v, v);
    c = c * (1.0 + 0.10 * c) / (1.0 + 0.50 * c) * 1.32;
    c = pow(max(c, 0.0), vec3(0.82));
    c += (hash(fragCoord + fract(iTime) * 61.0) - 0.5) / 160.0;
    fragColor = vec4(c, 1.0);
}
