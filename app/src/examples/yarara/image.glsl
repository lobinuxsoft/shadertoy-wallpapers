// El claro del monte de noche: hojarasca, luciérnagas y la víbora con sus escamas.
// iChannel0 = Buffer A, iChannel1 = Buffer B (el suelo).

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
    if (c == 27) return min(min(seg(p, vec2(0), vec2(0, 1)), seg(p, vec2(0.30, 0.4), vec2(0.58, 0))), p.x > 0.3 ? ring(p, vec2(0.3, 0.70), vec2(0.3, 0.30), 0.30) : min(seg(p, vec2(0, 1), vec2(0.3, 1)), seg(p, vec2(0, 0.4), vec2(0.3, 0.4))));
    if (c == 28) { vec2 q = p.y > 0.5 ? p : vec2(0.6 - p.x, 1.0 - p.y); return q.x > 0.3 && q.y < 0.80 ? min(length(q - vec2(0.55, 0.84)), seg(q, vec2(0.28, 0.515), vec2(0.32, 0.5))) : ring(q, vec2(0.3, 0.757), vec2(0.3, 0.243), 0.243); }
    if (c == 29) return min(seg(p, vec2(0.3, 0), vec2(0.3, 1)), seg(p, vec2(0, 1), vec2(0.6, 1)));
    if (c == 30) return p.y > 0.4 ? min(seg(p, vec2(0, 0.4), vec2(0, 1)), seg(m, vec2(0, 0.4), vec2(0, 1))) : O;
    if (c == 31) return min(seg(p, vec2(0.3, 0), vec2(0, 1)), seg(m, vec2(0.3, 0), vec2(0, 1)));
    if (c == 36) return min(seg(p, vec2(0.08, 0.5), vec2(0.52, 0.5)), seg(p, vec2(0.3, 0.28), vec2(0.3, 0.72)));
    return 9.0;
}

const int PUNTOS = 410351513, LARGO = 406958741, PAUSA = 175235737, FIN = 95375;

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

// ------------------------------------------------------------------ luz
vec3 GLOW(int gold) { return gold == 1 ? vec3(1.0, 0.52, 0.16) : vec3(0.80, 1.0, 0.28); }

// ------------------------------------------------------------------ víbora
float headAt(Game g) { return float(g.step1) - 0.5 + g.part; }

float thick(float u, Game g, float tip, float end)
{
    float back = u - end, front = tip - u;
    float r = 0.355 * smoothstep(-0.4, 5.5, back) + 0.045 * smoothstep(-0.2, 0.6, back);
    r *= 1.0 - 0.20 * exp(-pow((front - 0.75) * 1.7, 2.0));
    vec4 e = u - g.lumps;
    e = exp(-e * e * 1.1) * step(vec4(0.5), vec4(front));
    r += 0.105 * min(e.x + e.y + e.z + e.w, 1.2);
    return r + 0.012 * sin(u * 2.2 - iTime * 3.0);
}

// La parte del cuerpo más cercana: x distancia al borde, y lugar a lo largo, z de qué lado (-1 a 1).
vec3 snake(vec2 p, Game g, ivec2 size, float tip, float end)
{
    vec3 best = vec3(9.0, 0.0, 0.0);
    ivec2 home = ivec2(floor(p));
    for (int k = 0; k < 9; k++) {
        ivec2 c = home + ivec2(k % 3 - 1, k / 3 - 1);
        if (c.x < 0 || c.y < 0 || c.x >= size.x || c.y >= size.y) continue;
        vec4 v = T(CELLS + c);
        if (c == g.head) v = vec4(g.step1, g.in1, g.out1, 0);
        float from = v.x - 0.5;
        if (v.x < 0.5 || from > tip || from + 1.0 < end) continue;
        int in1 = int(v.y), out1 = int(v.z);
        vec2 a = vec2(way(in1)), b = vec2(way(out1)), q = p - vec2(c) - 0.5;
        float u, side;
        if (in1 == out1) { u = dot(q, a) + 0.5; side = a.x * q.y - a.y * q.x; }
        else {
            vec2 e = q + 0.5 * a - 0.5 * b;
            u = atan(dot(e, a), -dot(e, b)) / 1.5707963;
            float left = a.x * b.y - a.y * b.x;
            side = left * (0.5 - length(e));
            if (u < -1.0) u += 4.0;
            u = u > 2.5 ? -0.01 : u;
        }
        float t = clamp(u, max(0.0, end - from), min(1.0, tip - from));
        if (t != u) { vec2 w = pathWay(in1, out1, t), o = p - pathAt(c, in1, out1, t); side = sign(w.x * o.y - w.y * o.x) * length(o); }
        float r = thick(from + t, g, tip, end);
        float d = abs(side) - r;
        if (d < best.x) best = vec3(d, from + t, side / r);
    }
    return best;
}

// Triángulo redondeado, ancho en las mandíbulas, como el de una yarará.
float skull(vec2 q)
{
    float jaw = length((vec2(abs(q.y), q.x) - vec2(0.20, -0.10)) * vec2(1.0, 0.85)) - 0.24;
    float nose = length(q - vec2(0.33, 0)) - 0.155;
    float h = clamp(0.5 + 0.5 * (nose - jaw) / 0.34, 0.0, 1.0);
    return mix(nose, jaw, h) - 0.34 * h * (1.0 - h);
}

vec3 textured(vec3 c, vec3 ink, float d, float w, float aa)
{
    c *= 1.0 - 0.45 * exp(-max(d - w, 0.0) * 6.0);
    return mix(c, ink, smoothstep(aa, -aa, d - w));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 screen = iResolution.xy;
    Game g = loadGame(iChannel0);
    ivec2 size = field(screen);
    vec2 all = vec2(size);
    float aa = 0.8 / cellPixels(screen), t = iTime;
    vec2 still = toWorld(fragCoord, screen), p = still + g.shake * vec2(sin(g.clock * 71.0), cos(g.clock * 59.0)) * 0.35;

    float tip = headAt(g), end = tip - float(g.length1) + 0.6 - (g.owed > 0 ? g.part : 0.0) * 0.0;
    vec2 nose = pathAt(g.head, g.in1, g.out1, min(g.part, 1.0)), front = pathWay(g.in1, g.out1, min(g.part, 1.0));
    // Al morir se apaga desde la cabeza.
    float gone = g.phase == OVER ? g.timer * 33.0 - 6.0 : -1.0;
    float shown = gone > 0.0 ? tip - gone : tip;
    vec2 food = vec2(g.food) + 0.5 + 0.13 * vec2(sin(t * 2.3), cos(t * 1.9));
    float born = 1.0 - exp(-g.foodAge * 6.0) * cos(g.foodAge * 16.0);

    // El suelo y las hojas de alrededor ya vienen pintados; w dice cuánto son de afuera.
    vec4 ground = texture(iChannel1, ((p - still) * cellPixels(screen) + fragCoord) / screen);
    vec3 c = ground.rgb;
    float outside = clamp(ground.a - 1.0, 0.0, 1.0);

    // Luz: la luna entre las copas, la luciérnaga y la cabeza.
    float moon = 0.80 + 1.05 * smoothstep(0.35, 0.8, noise(p * 0.23 + vec2(t * 0.03, 0)) * 0.7 + noise(p * 0.6 - vec2(0, t * 0.04)) * 0.4);
    vec3 light = vec3(0.70, 0.95, 1.10) * moon;
    vec2 f = p - food;
    float flick = 0.80 + 0.20 * sin(t * 5.0) * sin(t * 3.1 + 1.0);
    vec3 fire = GLOW(g.gold) * flick * born;
    light += fire * (4.2 / (1.0 + 1.3 * dot(f, f)));
    if (g.eatAge < 1.0) { vec2 e = p - g.eatAt; light += GLOW(g.eatGold) * 5.0 * exp(-g.eatAge * 5.0) / (1.0 + 0.4 * dot(e, e)); }
    c *= mix(light, 0.50 + 0.42 * light, outside);

    // La sombra de la víbora.
    vec3 s = snake(p + vec2(-0.13, 0.20), g, size, shown, end);
    vec2 hq = p - nose;
    hq = vec2(dot(hq, front), front.x * hq.y - front.y * hq.x);
    float sway = 0.10 * sin(t * 2.4);
    bool face = gone < 0.0;
    vec2 hs = p + vec2(-0.13, 0.20) - nose;
    float shade = face ? min(s.x, skull(vec2(dot(hs, front), front.x * hs.y - front.y * hs.x) - vec2(0.02, 0))) : s.x;
    c *= 1.0 - 0.62 * smoothstep(0.20, -0.16, shade);

    // El cuerpo: tubo con escamas y las manchas en medialuna de la yarará, en verde y oro.
    s = snake(p, g, size, shown, end);
    if (s.x < aa) {
        float v = clamp(s.z, -1.0, 1.0), nz = sqrt(1.0 - v * v), u = s.y;
        vec2 grid = vec2(u * 7.0, v * 4.5);
        grid.x += 0.5 * mod(floor(grid.y), 2.0);
        vec2 q = fract(grid) - 0.5;
        float scale = length(q * vec2(0.95, 1.05) + vec2(0.12, 0));
        float belly = abs(v);
        vec3 base = mix(vec3(0.10, 0.50, 0.36), vec3(0.42, 0.66, 0.22), 0.5 + 0.5 * sin(u * 0.35));
        // Una medialuna oscura con borde claro de cada lado, corridas media vuelta.
        float beat = fract(u * 0.62 + (v > 0.0 ? 0.5 : 0.0)) - 0.5;
        float blot = length(vec2(beat * 1.9, (belly - 0.88) * 0.95)) - 0.62;
        base = mix(base, vec3(0.96, 0.84, 0.42), smoothstep(0.10, 0.04, abs(blot)));
        base = mix(base, vec3(0.05, 0.16, 0.15), smoothstep(0.02, -0.04, blot));
        base *= 0.78 + 0.42 * smoothstep(0.62, 0.18, scale);
        vec2 across = vec2(-1.0, 1.0);
        // Normal en pantalla: de costado sale el lado del camino.
        vec2 g1 = vec2(snake(p + vec2(0.03, 0), g, size, shown, end).x - s.x, snake(p + vec2(0, 0.03), g, size, shown, end).x - s.x) / 0.03;
        vec3 n = normalize(vec3(g1 * belly + 0.18 * q * nz, nz + 0.12));
        float sun = max(dot(n, normalize(vec3(-0.45, 0.65, 0.62))), 0.0);
        vec3 body = base * (0.16 + 0.95 * sun) * (0.45 + 0.55 * light);
        body += vec3(0.75, 1.0, 0.95) * pow(max(dot(n, normalize(vec3(-0.30, 0.48, 0.83))), 0.0), 26.0) * 0.55 * (0.4 + 0.6 * smoothstep(0.6, 0.2, scale));
        body += vec3(0.12, 0.42, 0.50) * pow(1.0 - nz, 2.0) * 0.8;
        vec2 to = food - p;
        body += fire * max(dot(n.xy, normalize(to)), 0.0) * 1.6 / (1.0 + dot(to, to) * 0.7);
        if (gone > -6.0 && g.phase == OVER) body = mix(body, vec3(1.0, 0.75, 0.35) * 1.8, exp(-max(shown - u, 0.0) * 0.9));
        c = mix(c, body, smoothstep(aa, -aa, s.x));
    }

    if (face) {
        // Lengua, cabeza y ojos.
        float flickIt = smoothstep(0.86, 0.93, fract(t * 0.55)) * smoothstep(1.0, 0.95, fract(t * 0.55));
        if (flickIt > 0.0) {
            float len = 0.42 * flickIt;
            vec2 q = hq - vec2(0.46, 0);
            float d = min(seg(q, vec2(0), vec2(len, 0.03 * sin(t * 40.0))), min(seg(q, vec2(len, 0), vec2(len + 0.12, 0.09)), seg(q, vec2(len, 0), vec2(len + 0.12, -0.09)))) - 0.018;
            c = mix(c, vec3(0.95, 0.16, 0.28), smoothstep(aa, -aa, d));
        }
        vec2 q = hq - vec2(0.02, 0);
        float d = skull(q);
        if (d < aa) {
            float e = 0.02;
            vec2 g1 = vec2(skull(q + vec2(e, 0)) - d, skull(q + vec2(0, e)) - d) / e;
            g1 = g1.x * front + g1.y * vec2(-front.y, front.x);
            float dome = clamp(-d / 0.26, 0.0, 1.0);
            vec3 n = normalize(vec3(g1 * (1.0 - dome), 0.35 + dome));
            vec3 base = mix(vec3(0.12, 0.52, 0.36), vec3(0.52, 0.72, 0.24), smoothstep(-0.2, 0.4, q.x));
            float band = abs(abs(q.y) - 0.13 - 0.22 * (0.30 - q.x)) - 0.035;
            base = mix(base, vec3(0.05, 0.16, 0.15), smoothstep(0.03, -0.01, band) * smoothstep(0.34, 0.1, q.x));
            base = mix(base, vec3(0.96, 0.84, 0.42), smoothstep(0.018, 0.0, abs(band - 0.02)) * smoothstep(0.30, 0.1, q.x) * 0.8);
            float sun = max(dot(n, normalize(vec3(-0.45, 0.65, 0.62))), 0.0);
            vec3 body = base * (0.20 + 0.95 * sun) * (0.45 + 0.55 * light);
            body += vec3(0.75, 1.0, 0.95) * pow(max(dot(n, normalize(vec3(-0.30, 0.48, 0.83))), 0.0), 22.0) * 0.6;
            vec2 eye = vec2(q.x - 0.13, abs(q.y) - 0.205);
            float r = length(eye);
            body = mix(body, vec3(0.02, 0.05, 0.04), smoothstep(0.105, 0.085, r));
            body = mix(body, mix(vec3(1.0, 0.74, 0.12), vec3(1.0, 0.95, 0.5), smoothstep(0.08, 0.0, r)), smoothstep(0.082, 0.066, r));
            body = mix(body, vec3(0.03), smoothstep(0.020, 0.008, abs(eye.y) + 0.12 * abs(eye.x)) * smoothstep(0.075, 0.06, r));
            body += smoothstep(0.03, 0.01, length(eye - vec2(0.02, 0.025))) * 0.9;
            body = mix(body, vec3(0.02, 0.05, 0.04), smoothstep(0.022, 0.010, length(vec2(q.x - 0.42, abs(q.y) - 0.055))));
            c = mix(c, body, smoothstep(aa, -aa, d));
        }
    }

    // La luciérnaga.
    if (dot(f, f) < 9.0) {
        float size1 = (g.gold == 1 ? 1.25 : 1.0) * born, flap = 0.6 + 0.4 * sin(t * 38.0);
        vec2 q = spin(0.5 * sin(t * 1.4)) * f / max(size1, 0.05);
        float wings = length((vec2(abs(q.x) - 0.15, q.y - 0.10)) * vec2(1.0 / flap, 1.0) * spin(0.5)) / 0.15 - 1.0;
        c = mix(c, c * 0.6 + vec3(0.65, 0.85, 0.9) * 0.45, smoothstep(0.1, -0.1, wings));
        float bug = length(q * vec2(1.5, 1.0) - vec2(0, 0.05)) - 0.15;
        c = mix(c, vec3(0.09, 0.05, 0.04) + vec3(0.25, 0.2, 0.15) * smoothstep(0.1, 0.0, length(q - vec2(-0.03, 0.12))), smoothstep(aa, -aa, bug));
        float lamp = length((q - vec2(0, -0.11)) * vec2(1.15, 1.0)) - 0.10;
        c = mix(c, mix(GLOW(g.gold), vec3(1.0, 1.0, 0.86), 0.65) * 1.25, smoothstep(aa * 2.0, -aa, lamp));
        c += fire * (exp(-max(lamp, 0.0) * 5.5) * 0.75 + exp(-max(lamp, 0.0) * 1.7) * 0.16) * smoothstep(3.0, 1.5, length(f));
    }
    // Al comer, chispas.
    if (g.eatAge < 1.1) {
        vec2 q = p - g.eatAt;
        float a = g.eatAge;
        if (dot(q, q) < 12.0) for (float j = 0.0; j < 16.0; j++) {
            vec2 h = hash2(vec2(j, float(g.eaten)));
            float an = (j + h.x) * 0.3927, far = (0.7 + 2.3 * h.y) * (1.0 - exp(-4.0 * a));
            float e = length(q - vec2(cos(an), sin(an)) * far - vec2(0.1 * sin(a * 8.0 + j), a * 0.5));
            c += GLOW(g.eatGold) * exp(-e * e * 190.0) * 1.6 * smoothstep(1.1, 0.3, a);
        }
        c += GLOW(g.eatGold) * exp(-pow((length(q) - 3.2 * (1.0 - exp(-4.0 * a))) * 5.0, 2.0)) * exp(-a * 5.0) * 0.5;
    }
    if (g.phase == OVER && gone > 0.0 && shown > end) {
        // Las chispas salen de donde se está apagando.
        for (int k = 0; k < 9; k++) {
            ivec2 at = ivec2(floor(p)) + ivec2(k % 3 - 1, k / 3 - 1);
            if (at.x < 0 || at.y < 0 || at.x >= size.x || at.y >= size.y) continue;
            vec4 v = T(CELLS + at);
            float a = (tip - v.x) < gone && v.x > end ? (gone - (tip - v.x)) / 33.0 : -1.0;
            if (a < 0.0 || a > 0.9 || v.x < 0.5) continue;
            for (float j = 0.0; j < 5.0; j++) {
                vec2 h = hash2(vec2(at) + j * 3.1) - 0.5;
                float e = length(p - vec2(at) - 0.5 - h * (0.6 + 2.4 * a) - vec2(0, a * a));
                c += mix(vec3(0.5, 1.0, 0.3), vec3(1.0, 0.7, 0.2), h.x + 0.5) * exp(-e * e * 260.0) * 1.4 * (1.0 - a / 0.9);
            }
        }
    }

    // Bichitos de luz a lo lejos, por encima de todo.
    for (float j = 0.0; j < 12.0; j++) {
        vec2 h = hash2(vec2(j, 5.0)), at = (h * 1.2 - 0.1) * all + 1.3 * vec2(sin(t * (0.2 + 0.2 * h.y) + j), cos(t * (0.17 + 0.2 * h.x) + j * 2.0));
        float e = length(p - at);
        c += vec3(0.75, 1.0, 0.35) * (exp(-e * e * 420.0) + 0.16 * exp(-e * 7.0)) * smoothstep(0.1, 0.9, sin(t * (0.6 + h.x) + j * 2.4)) * 0.6;
    }

    // Números.
    vec3 ink = vec3(0.98, 1.0, 0.90), faint = vec3(0.62, 0.82, 0.60);
    vec2 q = still - vec2(0.15, all.y + 0.62);
    c = textured(c, faint, 0.34 * word(PUNTOS, 28, 6, q / 0.34), 0.026, aa);
    c = textured(c, ink, 0.66 * number(g.points, (q - vec2(2.25, -0.12)) / 0.66, false, false), 0.048, aa);
    q.x -= all.x - 4.4;
    c = textured(c, faint, 0.34 * word(LARGO, 0, 5, q / 0.34), 0.026, aa);
    c = textured(c, ink, 0.66 * number(g.length1, (q - vec2(1.95, -0.12)) / 0.66, false, false), 0.048, aa);
    if (g.phase == OVER && g.timer > 0.9 || g.paused) {
        c *= 0.5;
        vec2 m = still - 0.5 * all;
        float d = g.paused ? 1.2 * word(PAUSA, 0, 5, (m + vec2(2.45, 0.6)) / 1.2) : 2.0 * word(FIN, 0, 3, (m + vec2(2.32, 0.2)) / 2.0);
        c = textured(c, ink, d, g.paused ? 0.085 : 0.145, aa);
        if (!g.paused) c = textured(c, ink, 0.8 * number(g.points, (m + vec2(0, 2.0)) / 0.8, true, false), 0.055, aa);
    }

    vec2 w = fragCoord / screen - 0.5;
    c *= 1.0 - 0.9 * dot(w, w);
    c = c * (1.0 + 0.15 * c) / (1.0 + 0.60 * c) * 1.45;
    c = pow(max(c, 0.0), vec3(0.76));
    c += (hash(fragCoord + fract(iTime) * 61.0) - 0.5) / 170.0;
    fragColor = vec4(c, 1.0);
}
