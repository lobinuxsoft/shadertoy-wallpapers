// La luz: gelatina translúcida con reflejos, el vaso, el fondo y los números.
// iChannel0 = Buffer A (partida y luz), iChannel1 = Buffer B (formas).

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

const int PUNTOS = 410351513, NIVEL = 356119703, FILAS = 472470671, SIGUE = 242812060, PAUSA = 175235737, FIN = 95375;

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

// ------------------------------------------------------------------ fondo
vec3 haze(vec2 p)
{
    vec2 uv = clamp((p - LIGHT_FROM) / LIGHT_SPAN, 0.5 / LIGHT_SIZE, 1.0 - 0.5 / LIGHT_SIZE);
    return texture(iChannel0, (vec2(LIGHT) + uv * LIGHT_SIZE) / iResolution.xy).rgb;
}

float blob(vec2 p, vec2 c, float r) { vec2 d = (p - c) / r; return exp(-dot(d, d)); }

vec3 room(vec2 p, vec3 light, Game g)
{
    float t = iTime * 0.13;
    // Cada nivel cambia los dos colores del ambiente.
    float hue = 0.86 + 0.13 * float(g.level - 1);
    vec3 warm = 0.5 + 0.5 * cos(6.2832 * (hue + vec3(0.0, 0.67, 0.33))), cold = 0.5 + 0.5 * cos(6.2832 * (hue - 0.30 + vec3(0.0, 0.67, 0.33)));
    warm = mix(warm, vec3(0.45, 0.2, 0.8), 0.25); cold = mix(cold, vec3(0.1, 0.35, 0.8), 0.25);
    vec3 c = mix(vec3(0.016, 0.014, 0.050), vec3(0.055, 0.028, 0.115), smoothstep(-3.0, 20.0, p.y));
    c += warm * 0.17 * blob(p, vec2(-7.0 + 3.0 * sin(t), 14.0 + 2.5 * cos(t * 1.3)), 8.5);
    c += cold * 0.18 * blob(p, vec2(16.5 + 3.0 * cos(t * 0.8), 5.0 + 3.0 * sin(t * 1.1)), 9.0);
    c += mix(warm, cold, 0.5) * 0.05 * blob(p, vec2(4.5, -3.0), 7.0);
    // Discos fuera de foco que suben despacio.
    for (int i = 0; i < 9; i++) {
        float n = float(i), r = 0.45 + 1.1 * hash(n * 3.3);
        vec2 at = vec2(-13.0 + 35.0 * hash(n + 0.5), mod(hash(n * 7.1) * 26.0 + iTime * (0.10 + 0.16 * hash(n)), 27.0) - 4.5);
        float d = length(p - at) / r;
        c += mix(warm, cold, hash(n * 5.1)) * smoothstep(1.0, 0.86, d) * (0.022 + 0.040 * smoothstep(0.55, 1.0, d));
    }
    return c + light * 0.16;
}

// ------------------------------------------------------------------ gelatina
const vec3 SUN = vec3(-0.424, 0.742, 0.519);

vec3 gelatin(vec3 tint, vec3 n, float thick, float heat, float bubble, vec3 light, vec3 behind)
{
    // Lo que se ve a través: cuanto más gruesa, más saturada.
    vec3 deep = pow(tint, vec3(0.70 + 1.10 * thick));
    float wrap = 0.5 + 0.5 * dot(n, SUN);
    // La luz entra por arriba a la izquierda y se junta del otro lado, como en un caramelo.
    float focus = pow(clamp(0.55 - 0.62 * n.y + 0.30 * n.x, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.55, thick);
    vec3 c = deep * (0.16 + 0.60 * wrap * wrap) + mix(tint, vec3(1), 0.10) * focus * 0.80;
    c += deep * light * 0.55 + behind * tint * (1.0 - thick) * 1.1;
    c += tint * (bubble * 0.30 - 0.45 * bubble * (1.0 - bubble));
    // Un tubo de luz largo arriba, una ventana a la izquierda y un rebote abajo.
    float tube = smoothstep(0.17, 0.05, abs(n.y - 0.60)) * smoothstep(0.62, 0.30, abs(n.x + 0.04));
    float pane = smoothstep(0.16, 0.07, length(n.xy - vec2(-0.56, 0.52)));
    float bounce = smoothstep(0.16, 0.02, abs(n.y + 0.80)) * smoothstep(0.7, 0.2, abs(n.x - 0.15));
    float rim = pow(1.0 - n.z, 2.5);
    c += (tube * 0.62 + pane * 0.85) * vec3(0.95, 0.98, 1.0);
    c += bounce * mix(tint, vec3(1), 0.25) * 0.40;
    c += rim * (mix(tint, vec3(0.8, 0.85, 1.0), 0.35) * 0.45 + light * 0.45);
    return mix(c, c * 0.8 + tint * 0.75 + vec3(0.42, 0.38, 0.32), heat * heat);
}

vec3 textured(vec3 c, vec3 ink, float d, float w, float aa)
{
    c += ink * 0.16 * exp(-max(d - w, 0.0) * 9.0);
    return mix(c, ink, smoothstep(aa, -aa, d - w));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 screen = iResolution.xy;
    Game g = loadGame(iChannel0);
    float unit = cellPixels(screen), px = 1.0 / unit;
    vec2 still = toWorld(fragCoord, screen);

    // La sacudida, y la onda de la explosión que tuerce todo a su paso.
    vec2 p = still + g.shake * vec2(sin(g.clock * 71.0), cos(g.clock * 57.0)) * 0.55;
    float wave = 0.0;
    if (g.blast < 0.9 && g.phase != OVER) {
        vec2 d = (p - vec2(4.5, g.blastAt)) * vec2(0.62, 1.0);
        float r = length(d), front = g.blast * 21.0;
        wave = exp(-pow((r - front) * 0.95, 2.0)) * exp(-g.blast * 4.2);
        p -= d / max(r, 0.1) * wave * 0.75;
    }
    vec2 at = (p - still) * unit + fragCoord;

    vec3 light = haze(p);
    vec3 c = room(p, light, g);

    // Piso espejado.
    float ground = -0.42;
    vec2 middle = vec2(4.5, 0.5 * float(ROWS));
    float vessel = roundBox(p - middle, vec2(4.5, 0.5 * float(ROWS)) + 0.30, 0.55);
    if (p.y < ground && !upright(screen)) {
        float deep = ground - p.y;
        vec2 mirror = fragCoord + vec2(sin(p.y * 9.0 + iTime * 0.9) * 0.05 * deep, 2.0 * deep) * unit;
        vec4 f = texture(iChannel1, mirror / screen);
        float body = smoothstep(0.10 + 0.25 * deep, -0.10, min(f.x, f.z));
        vec3 seen = light * 0.9;
        int kind = int(texelFetch(iChannel1, ivec2(mirror), 0).y) & 15;
        if (kind > 0) seen = flavor(kind, g.level) * 0.42;
        c = mix(c, seen, body * exp(-deep * 1.1) * 0.55 * smoothstep(5.2, 4.2, abs(p.x - 4.5)));
        c += light * 0.30 * exp(-deep * 0.8);
    }

    // El vaso.
    float aa = 0.75 * px;
    vec3 warm = mix(vec3(0.75, 0.82, 1.0), light * 1.6, 0.35);
    if (vessel < 0.0) {
        c = c * 0.42 + vec3(0.010, 0.010, 0.022) + light * 0.050;
        vec2 q = abs(fract(p + 0.5) - 0.5);
        if (p.x > 0.5 && p.x < 8.5 && p.y > 0.5 && p.y < float(ROWS) - 0.3) c += vec3(0.055, 0.060, 0.085) * smoothstep(0.050 + aa, 0.050 - aa, length(q));
    }
    c *= 1.0 - 0.45 * smoothstep(0.9, 0.0, vessel) * step(0.0, vessel);
    c += warm * 0.42 * smoothstep(0.045 + aa, 0.045 - aa, abs(vessel)) * (0.35 + 0.65 * smoothstep(-2.0, 18.0, p.y + 0.5 * p.x));
    c += light * 0.35 * exp(-abs(vessel) * 5.0);
    float shine = smoothstep(0.10, 0.0, abs(vessel + 0.17)) * smoothstep(0.5, 1.0, sin(p.y * 0.35 + 1.1 + 0.2 * p.x));
    c += vec3(0.30, 0.34, 0.45) * shine * 0.35;

    // Sombra de color de las gelatinas contra el fondo del vaso.
    if (vessel < 0.0) {
        vec2 away = at + vec2(-0.20, 0.30) * unit;
        vec4 f = texture(iChannel1, away / screen);
        float shade = smoothstep(0.30, -0.25, f.x);
        int kind = int(texelFetch(iChannel1, ivec2(away), 0).y) & 15;
        c = mix(c, c * 0.35 + (kind > 0 ? flavor(kind, g.level) * 0.055 : vec3(0)), shade * 0.85);
    }

    // Dónde va a caer.
    if (g.phase == FALL) {
        float d = 9.0;
        vec3 tint = flavor(g.kind, g.level);
        for (int i = 0; i < cellCount(g.kind); i++) {
            vec2 q = p - vec2(cellAt(g.kind, g.turn, i, ivec2(g.at.x, g.floorAt))) - 0.5;
            int links = linksOf(g.kind, g.turn, i);
            vec2 size = vec2(0.42), off = vec2(0);
            if ((links & 1) != 0) { size.x += 0.25; off.x += 0.25; }
            if ((links & 4) != 0) { size.x += 0.25; off.x -= 0.25; }
            if ((links & 2) != 0) { size.y += 0.25; off.y += 0.25; }
            if ((links & 8) != 0) { size.y += 0.25; off.y -= 0.25; }
            d = min(d, roundBox(q - off, size, 0.22));
        }
        float high = float(g.at.y - g.floorAt) * 0.5;
        float fade = smoothstep(0.4, 2.0, high);
        c += tint * fade * (0.30 * smoothstep(0.05 + aa, 0.05 - aa, abs(d + 0.05)) + 0.07 * smoothstep(0.0, -0.1, d));
    }
    // La estela de una caída de golpe.
    if (g.streakAge < 0.45 && g.streak > 0) {
        float top = float(g.streakTop) * 0.5 + 0.5, low = float(g.at.y) * 0.5 + 0.5, half1 = 0.0;
        for (int i = 0; i < cellCount(g.streakKind); i++) {
            ivec2 q = turned(cellOf(g.streakKind, i), g.turn);
            half1 = max(half1, smoothstep(0.52, 0.30, abs(p.x - float(g.at.x + q.x) * 0.5 - 0.5)));
        }
        float along = clamp((p.y - low) / max(top - low, 0.1), 0.0, 1.0);
        if (g.phase == LOCK || g.phase == CHECK || g.phase == SPAWN || g.phase == CHARGE)
            c += flavor(g.streakKind, g.level) * half1 * (1.0 - along) * step(low, p.y) * step(p.y, top) * 0.55 * exp(-g.streakAge * 9.0);
    }

    // Gelatinas y gotas.
    float e = max(1.0, 0.045 * unit);
    vec4 f = texture(iChannel1, at / screen);
    vec2 ex = vec2(e, 0) / screen, ey = vec2(0, e) / screen;
    if (min(f.x, f.z) < 0.6) {
        vec4 r = texture(iChannel1, at / screen + ex), l = texture(iChannel1, at / screen - ex);
        vec4 u = texture(iChannel1, at / screen + ey), d = texture(iChannel1, at / screen - ey);
        int code = int(texelFetch(iChannel1, ivec2(at), 0).y + 0.5);
        int kind = code & 15;
        float heat = float((code >> 4) & 31) / 31.0, bubble = float(code >> 9) / 31.0;
        if (kind > 0) {
            vec3 tint = flavor(kind, g.level);
            c += tint * heat * heat * 0.7 * exp(-max(f.x, 0.0) * 5.0) * smoothstep(0.6, 0.2, f.x);
            if (f.x < aa) {
                // El perfil es un domo; una ondulación lenta le saca lo perfecto.
                float t = clamp(-f.x / 0.47, 0.0, 1.0), lean = pow(1.0 - t, 0.85);
                vec2 way = vec2(r.x - l.x, u.x - d.x);
                way *= min(1.0, 2.0 * length(way) * unit / (2.0 * e)) / max(length(way), 1e-4);
                vec2 tilt = way * lean + 0.10 * vec2(sin(p.y * 3.1 + iTime * 0.9 + p.x * 1.3), sin(p.x * 2.7 - iTime * 0.7 + p.y * 1.9)) * t;
                float nz = sqrt(max(1.0 - dot(tilt, tilt), 0.0));
                vec3 n = normalize(vec3(tilt, nz + 0.02));
                vec3 body = gelatin(tint, n, nz, heat, bubble, haze(p - n.xy * 0.8), room(p - n.xy, light, g) * 1.4);
                c = mix(c, body, smoothstep(aa, -aa, f.x));
            }
        }
        if (f.z < aa) {
            vec3 tint = unpack(texelFetch(iChannel1, ivec2(at), 0).w);
            float t = clamp(-f.z / 0.24, 0.0, 1.0), nz = sqrt(max(1.0 - (1.0 - t) * (1.0 - t), 0.0));
            vec2 way = vec2(r.z - l.z, u.z - d.z);
            vec3 n = normalize(vec3(way / max(length(way), 1e-4) * (1.0 - t), nz + 0.02));
            vec3 body = gelatin(tint, n, nz * 0.7, 0.35 * exp(-g.blast * 4.0), 0.0, light, c);
            c = mix(c, body, smoothstep(aa, -aa, f.z) * 0.94);
        }
    }

    // El destello.
    if (g.blast < 0.6) {
        float flash = exp(-g.blast * 13.0) * exp(-abs(p.y - g.blastAt) * 0.75) * smoothstep(6.5, 4.0, abs(p.x - 4.5));
        c += vec3(1.0, 0.86, 0.70) * flash * (g.phase == OVER ? 0.18 : 0.42);
        c += light * wave * 1.2 + wave * 0.10;
    }

    // Números.
    vec3 ink = vec3(0.93, 0.95, 1.0), faint = vec3(0.50, 0.53, 0.68);
    bool tall = upright(screen);
    float S = 1.15, s = 0.40;
    vec2 q = still - (tall ? vec2(0.0, 21.6) : vec2(-6.6, 14.9));
    if (q.x < 7.0 && q.y > -8.0) {
        c = textured(c, faint, s * word(PUNTOS, 28, 6, q / s - vec2(0.05, 0)), 0.030, aa);
        c = textured(c, ink, S * number(g.points, (q + vec2(0, 1.75)) / S, false, false), 0.075, aa);
        vec2 q2 = q + (tall ? vec2(0.0, 0.0) : vec2(0, 4.2)), q3 = q + (tall ? vec2(-3.1, 0.0) : vec2(-3.1, 4.2));
        if (!tall) {
            c = textured(c, faint, s * word(NIVEL, 0, 5, q2 / s - vec2(0.05, 0)), 0.030, aa);
            c = textured(c, ink, 0.8 * number(g.level, (q2 + vec2(0, 1.35)) / 0.8, false, false), 0.058, aa);
            c = textured(c, faint, s * word(FILAS, 0, 5, q3 / s - vec2(0.05, 0)), 0.030, aa);
            c = textured(c, ink, 0.8 * number(g.lines, (q3 + vec2(0, 1.35)) / 0.8, false, false), 0.058, aa);
            // Lo que falta para el nivel que viene.
            vec2 b = q2 + vec2(-2.35, 2.35);
            float bar = roundBox(b, vec2(2.35, 0.055), 0.055), full = (float(g.lines % 8)) / 8.0;
            c = mix(c, faint * 0.35, smoothstep(aa, -aa, bar));
            c = mix(c, mix(flavor(1 + g.level % 9, g.level), ink, 0.25), smoothstep(aa, -aa, bar) * step(b.x + 2.35, 4.7 * full));
        }
    }
    vec2 place = nextPlace(screen);
    c = textured(c, faint, s * word(SIGUE, 0, 5, (still - place - vec2(-0.80, tall ? 1.45 : 2.0)) / s), 0.030, aa);

    if (g.gainAge < 1.3) {
        float a = g.gainAge, size = 0.95 + 0.5 * float(g.gain > 500) + 0.35 * exp(-a * 9.0) * cos(a * 30.0);
        float d = size * number(g.gain, (still - vec2(4.5, clamp(g.blastAt + 0.6 + 2.2 * (1.0 - exp(-a * 3.0)), 1.0, 16.0))) / size, true, true);
        float show = smoothstep(1.3, 0.9, a);
        c = mix(c, textured(c * (1.0 - 0.5 * exp(-max(d, 0.0) * 3.0)), vec3(1.0, 0.97, 0.90), d, 0.085 * size, aa), show);
    }
    if (g.phase == FINISH || g.paused) {
        c *= mix(1.0, 0.55, smoothstep(0.0, -0.1, vessel));
        float d = g.paused ? 1.2 * word(PAUSA, 0, 5, (still - vec2(1.92, 9.0)) / 1.2) : 2.1 * word(FIN, 0, 3, (still - vec2(1.95, 9.6)) / 2.1);
        c = textured(c, ink, d, g.paused ? 0.085 : 0.15, aa);
        if (g.phase == FINISH && !g.paused) c = textured(c, ink, 0.8 * number(g.points, (still - vec2(4.5, 7.8)) / 0.8, true, false), 0.058, aa);
    }

    // Curva suave en los brillos, viñeta y un grano mínimo contra las bandas.
    c *= 1.0 - 0.32 * dot(fragCoord / screen - 0.5, fragCoord / screen - 0.5) * 2.0;
    c = c * (1.0 + 0.12 * c) / (1.0 + 0.55 * c) * 1.35;
    c = pow(max(c, 0.0), vec3(0.80));
    c += (hash(fragCoord + fract(iTime) * 61.0) - 0.5) / 160.0;
    fragColor = vec4(c, 1.0);
}
