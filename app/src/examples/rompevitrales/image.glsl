// La ventana de vidrio, la luz que la atraviesa y la bolita. iChannel0 = Buffer A.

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

const int PUNTOS = 410351513, VENTANA = 175469471, PAUSA = 175235737, FIN = 95375;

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

// ------------------------------------------------------------------ cielo y piedra
vec3 sky(vec2 p)
{
    float t = iTime * 0.05, h = clamp((p.y - LOW) / (HIGH - LOW), 0.0, 1.0);
    float n = 0.5 * noise(p * 0.35 + vec2(t * 3.0, 0)) + 0.3 * noise(p * 0.9 + vec2(t * 5.0, 3.0)) + 0.2 * noise(p * 2.1 + vec2(t * 7.0, 9.0));
    vec3 c = mix(vec3(1.00, 0.72, 0.42), vec3(0.62, 0.80, 0.98), h);
    return mix(c, vec3(1.0, 0.95, 0.86), smoothstep(0.42, 0.72, n)) * 1.12;
}

vec3 stone(vec2 p)
{
    // Sillares: hiladas corridas media piedra.
    vec2 q = p / vec2(1.9, 0.95);
    q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 id = floor(q), f = abs(fract(q) - 0.5);
    float joint = min((0.5 - f.x) * 1.9, (0.5 - f.y) * 0.95);
    float rough = 0.6 * noise(p * 3.1) + 0.4 * noise(p * 8.7);
    return vec3(0.105, 0.098, 0.120) * (0.70 + 0.35 * hash(id) + 0.35 * rough) * (0.62 + 0.38 * smoothstep(0.02, 0.10, joint));
}

vec3 beams(vec2 p, float wall)
{
    vec2 uv = vec2((p.x + wall) / (2.0 * wall), p.y / LOW);
    uv = clamp(uv * LIGHT_SIZE, vec2(0.5), LIGHT_SIZE - 0.5);
    return texture(iChannel0, (vec2(LIGHT) + uv) / iResolution.xy).rgb;
}

// ------------------------------------------------------------------ vidrio
vec3 glass(vec2 p, int id, vec4 pane, Game g, float wall, float show, float aa, out float cover)
{
    vec2 size = paneSize(wall), q = p - paneCenter(id, wall);
    float body = roundBox(q, size * 0.5 * show - 0.035, 0.05), line;
    cover = smoothstep(aa, -aa, body);
    vec3 c = picture(toPicture(p, wall), g.level, line);
    line *= (HIGH - LOW);
    // Vidrio soplado: ondas, burbujas y una luz de atrás que no es pareja.
    float wave = noise(p * vec2(1.7, 4.3) + float(id) * 3.7), fine = noise(p * vec2(7.0, 13.0) + float(id));
    vec2 b = p * 3.1, bi = floor(b), bh = hash2(bi + 40.0);
    float bub = length(fract(b) - 0.2 - 0.6 * bh) / (0.03 + 0.07 * bh.x * bh.y);
    vec3 back = sky(p + 0.5 * (wave - 0.5));
    float lum = 0.66 + 0.45 * wave + 0.16 * (fine - 0.5) + 0.12 * hash(float(id) * 1.7);
    c = pow(c, vec3(1.25)) * back * lum * 1.25 + c * 0.05;
    c += c * 0.55 * smoothstep(1.0, 0.75, bub) - c * 0.35 * smoothstep(0.25, 0.0, abs(bub - 1.0));
    // El plomo del dibujo.
    float lead = line - 0.030;
    vec3 metal = vec3(0.050, 0.050, 0.062);
    c *= 0.55 + 0.45 * smoothstep(0.0, 0.10, lead);
    c = mix(c, metal + vec3(0.20) * smoothstep(0.03, 0.0, abs(lead + 0.022)), smoothstep(aa, -aa, lead));
    // Dos golpes: un segundo marco; con uno encima, rajado.
    if (strength(id, g.level) > 1.5) {
        vec2 a = abs(q);
        float rim = abs(a.x / size.x + a.y / size.y - 0.40) * min(size.x, size.y) - 0.022;
        if (pane.x > 1.5) c = mix(c * 0.72, vec3(0.10, 0.095, 0.10) + vec3(0.35, 0.33, 0.30) * smoothstep(0.02, 0.0, abs(rim + 0.012)), smoothstep(aa, -aa, rim));
        else {
            float crack = 9.0;
            for (float k = 0.0; k < 5.0; k++) {
                float an = k * 1.257 + hash(float(id) + k) * 0.8;
                vec2 e = vec2(cos(an), sin(an)), n = vec2(-e.y, e.x);
                float along = dot(q, e);
                if (along > 0.0) crack = min(crack, abs(dot(q, n) + 0.05 * (abs(fract(along * 3.0 + k * 0.3) - 0.5) - 0.25)));
            }
            c = mix(c, vec3(1.0, 0.98, 0.92), smoothstep(0.022, 0.006, crack) * 0.8);
        }
    }
    c += vec3(1.0, 0.95, 0.85) * exp(-pane.y * 9.0) * 0.8;
    // Borde del vidrio, con filo de luz arriba.
    c *= 0.50 + 0.50 * smoothstep(0.0, -0.09, body);
    c += vec3(0.30) * smoothstep(0.03, 0.0, abs(body + 0.03)) * smoothstep(0.1, 0.5, q.y / size.y);
    return c;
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
    float wall = halfWide(screen), unit = unitPixels(screen), aa = 0.8 / unit;
    vec2 still = toWorld(fragCoord, screen), p = still + g.shake * vec2(sin(g.clock * 73.0), cos(g.clock * 61.0)) * 0.4;
    vec2 size = paneSize(wall);

    // La nave: piedra, columnas a los costados y el color de la ventana derramado encima.
    vec3 tint = beams(p, wall), c = stone(p);
    float near = smoothstep(-0.5, 10.0, p.y);
    c *= 0.22 + tint * vec3(3.4) * (0.25 + 0.85 * near);
    if (p.y < 0.72) {
        // Piso pulido.
        float deep = 0.72 - p.y;
        vec2 tilep = vec2(p.x / (1.0 + deep * 0.5), log(1.0 + deep * 2.2) * 2.0);
        float check = mod(floor(tilep.x * 0.8) + floor(tilep.y * 1.6), 2.0);
        c = mix(vec3(0.045, 0.042, 0.055), vec3(0.085, 0.080, 0.095), check) * (0.6 + tint * 5.0);
        c += beams(vec2(p.x, 0.72 + deep * 4.0), wall) * 0.35 * (1.0 - 0.3 * check);
        c *= smoothstep(0.0, 0.05, deep) * 0.5 + 0.5;
    }
    // Haces con polvo.
    float slant = p.x + 0.34 * -(p.y - LOW);
    float dust = 0.55 + 0.45 * noise(vec2(slant * 1.6, p.y * 0.18 + iTime * 0.06)) + 0.35 * (noise(vec2(slant * 5.0, iTime * 0.1)) - 0.5);
    if (p.y < LOW) c += tint * dust * dust * 0.95 * (0.35 + 0.65 * smoothstep(0.0, LOW, p.y));
    for (float k = 0.0; k < 2.0; k++) {
        vec2 q = p * (1.3 + 0.8 * k) + vec2(iTime * 0.09, iTime * (0.05 - 0.13 * k)), i = floor(q), h = hash2(i + k * 9.0);
        float mote = length(fract(q) - 0.15 - 0.7 * h);
        c += (tint * 3.5 + 0.02) * smoothstep(0.035, 0.0, mote) * (0.5 + 0.5 * sin(iTime * (0.7 + h.x) + h.y * 30.0)) * step(0.72, hash(i + 21.0 + k));
    }

    // La ventana.
    vec2 corner = vec2(-wall + 0.7, LOW);
    float frame = roundBox(p - vec2(0, 0.5 * (LOW + HIGH)), vec2(wall - 0.7, 0.5 * (HIGH - LOW)) + 0.10, 0.10);
    if (frame < 0.0) {
        c = sky(p);
        ivec2 q = clamp(ivec2(floor((p - corner) / size)), ivec2(0), ivec2(COLS - 1, ROWS - 1));
        int id = q.y * COLS + q.x;
        vec4 pane = T(PANES + q);
        // Al empezar, los vidrios se arman desde el centro.
        float when = length((vec2(q) + 0.5) / vec2(COLS, ROWS) - 0.5) * 1.5;
        float show = g.phase == SERVE && g.broken == 0 && g.lives == 3 || g.phase == SERVE && g.broken == 0 ? smoothstep(0.0, 0.35, g.timer - when * 0.8) : 1.0;
        if (g.lost < 1.5) show = 1.0;
        if (pane.x > 0.5 && show > 0.01) {
            float cover;
            vec3 v = glass(p, id, pane, g, wall, show, aa, cover);
            c = mix(c * 0.30, v, cover);
        } else {
            // Restos de plomo en los bordes de lo que ya no está.
            vec2 a = abs(p - paneCenter(id, wall));
            float bar = min(size.x * 0.5 - a.x, size.y * 0.5 - a.y);
            c = mix(c, vec3(0.16, 0.13, 0.12), smoothstep(0.022 + aa, 0.022 - aa, bar) * 0.75);
            if (g.phase == PLAY) c += vec3(1.0, 0.9, 0.7) * exp(-pane.y * 6.0) * 0.9;
        }
    } else {
        float rim = frame - 0.26;
        c = mix(c, vec3(0.17, 0.155, 0.17) * (0.55 + 0.45 * sin(clamp(frame / 0.26, 0.0, 1.0) * 3.14159)) * (0.8 + 0.4 * noise(p * 4.0)), smoothstep(aa, -aa, rim));
        c *= 1.0 - 0.35 * exp(-max(rim, 0.0) * 6.0);
        c += sky(vec2(0, 13.0)) * exp(-frame * 1.5) * 0.10;
    }
    // Pilares.
    float post = abs(p.x) - (wall - 0.35);
    if (post > 0.0 && 0.5 * screen.x / unit - 0.01 > wall - 0.4) {
        float s = clamp(post / 0.35, 0.0, 1.0);
        c = mix(vec3(0.07, 0.065, 0.08), vec3(0.20, 0.185, 0.20), sin(min(s, 1.0) * 3.14159) * (p.x > 0.0 ? 1.0 - 0.5 * s : 0.5 + 0.5 * s)) * (0.7 + tint * 3.0);
        c *= smoothstep(0.0, 0.05, post) * 0.6 + 0.4;
    }

    // Esquirlas.
    ivec2 t = ivec2(floor(p.x) + 16.0, floor(p.y));
    if (t.x >= 0 && t.x < 32 && t.y >= 0 && t.y < 18) for (int k = 0; k < 12; k++) {
        int i = int(T(TILES + ivec2(3 * t.x + k / 4, t.y))[k & 3]) - 1;
        if (i < 0) break;
        vec4 b = T(ivec2(i / SHARDS, 3));
        int n = i % SHARDS;
        vec2 at = shardAt(n, b, wall), h = hash2(vec2(float(n), b.w * 91.0));
        bool down = at.y < 0.36;
        float turn = down ? h.x * 6.0 : h.x * 6.0 + b.z * (h.y - 0.5) * 16.0, flip = down ? 0.5 : 0.35 + 0.65 * abs(cos(b.z * (3.0 + 5.0 * h.x) + h.y * 6.0));
        vec2 q = spin(turn) * (p - at);
        q.x /= flip;
        // Un triángulo irregular.
        float s = 0.20 + 0.18 * h.y;
        float d = max(max(dot(q, vec2(0.0, -1.0)), dot(q, normalize(vec2(0.9, 0.35 + 0.4 * h.x)))), dot(q, normalize(vec2(-0.75, 0.6)))) - s * 0.55;
        float fade = smoothstep(2.0, 1.4, b.z);
        float line;
        vec3 v = picture(toPicture(b.xy + (h - 0.5) * size, wall), g.level, line);
        v = v * (0.55 + 0.9 * tint * 3.0) + vec3(1.0, 0.98, 0.92) * pow(max(sin(b.z * 13.0 * (h.x + 0.4) + h.y * 9.0), 0.0), 14.0) * 1.4;
        c = mix(c, mix(c, v, 0.78), smoothstep(aa, -aa, d) * fade);
        c += v * smoothstep(0.03, 0.0, abs(d + 0.012)) * 0.55 * fade;
    }

    // Premios: gotas de vidrio con un dibujo adentro.
    for (int i = 0; i < GIFTS; i++) {
        vec4 q = T(ivec2(i, 2));
        vec2 f = p - q.xy - vec2(0.12 * sin(q.w * 3.0), 0);
        if (q.z < 0.5 || dot(f, f) > 3.0) continue;
        float d = length(f) - 0.46;
        vec3 v = int(q.z) == THREE ? vec3(1.0, 0.55, 0.20) : vec3(0.25, 0.80, 1.0);
        c += v * exp(-max(d, 0.0) * 4.0) * 0.35;
        float dome = sqrt(max(1.0 - pow((d + 0.46) / 0.46, 2.0), 0.0));
        vec3 body = v * (0.30 + 0.60 * smoothstep(0.4, -0.45, f.y)) + v * pow(1.0 - dome, 2.0) * 0.7;
        float icon = 9.0;
        if (int(q.z) == THREE) for (float k = -1.0; k <= 1.0; k++) icon = min(icon, length(f - vec2(k * 0.17, -0.04 + 0.11 * (1.0 - abs(k)))) - 0.075);
        else icon = min(seg(f, vec2(-0.24, 0), vec2(0.24, 0)), min(min(seg(f, vec2(-0.24, 0), vec2(-0.14, 0.10)), seg(f, vec2(-0.24, 0), vec2(-0.14, -0.10))), min(seg(f, vec2(0.24, 0), vec2(0.14, 0.10)), seg(f, vec2(0.24, 0), vec2(0.14, -0.10))))) - 0.035;
        body = mix(body, vec3(1.0, 0.99, 0.95), smoothstep(aa, -aa, icon));
        body += smoothstep(0.12, 0.04, length((f - vec2(-0.15, 0.25)) * vec2(0.8, 1.4))) * 0.8;
        c = mix(c, body, smoothstep(aa, -aa, d));
    }

    // La paleta: madera lustrada con punteras de bronce y una veta de vidrio.
    float half1 = paddleHalf(g, wall);
    vec2 q = p - vec2(g.x, PADDLE_Y);
    float slab = roundBox(q, vec2(half1, 0.22), 0.22);
    c *= 1.0 - 0.45 * smoothstep(0.35, -0.1, roundBox(q + vec2(-0.08, 0.28), vec2(half1, 0.2), 0.2));
    if (slab < aa) {
        float y = q.y / 0.22, nz = sqrt(max(1.0 - y * y, 0.0)), tip1 = abs(q.x) - half1 + 0.42;
        vec3 wood = mix(vec3(0.34, 0.13, 0.05), vec3(0.62, 0.29, 0.10), noise(vec2(q.x * 1.6, q.y * 16.0) + 3.0));
        vec3 brass = vec3(1.0, 0.72, 0.30);
        vec3 v = (tip1 > 0.0 ? brass : wood) * (0.22 + 0.75 * smoothstep(-1.0, 0.8, y)) * (0.8 + tint * 3.0);
        v += (tip1 > 0.0 ? brass : vec3(1.0, 0.85, 0.7)) * smoothstep(0.22, 0.05, abs(y - 0.45)) * (tip1 > 0.0 ? 0.65 : 0.28);
        v *= 1.0 - 0.6 * smoothstep(0.035, 0.015, abs(tip1));
        float vein = abs(q.y + 0.01) - 0.045;
        vec3 inlay = g.wide > 0.0 ? vec3(0.25, 0.85, 1.0) * (0.7 + 0.3 * sin(g.clock * 6.0) * step(g.wide, 3.0)) : vec3(1.0, 0.80, 0.40);
        if (tip1 < -0.12) v = mix(v, inlay * (0.75 + 0.9 * exp(-max(g.bounce, 0.0) * 6.0)), smoothstep(aa, -aa, vein));
        c = mix(c, v, smoothstep(aa, -aa, slab));
    }
    c += vec3(1.0, 0.8, 0.45) * exp(-max(slab, 0.0) * 5.0) * exp(-max(g.bounce, 0.0) * 9.0) * 0.5 * step(0.0, g.bounce) * float(g.phase == PLAY);

    // Las bolitas, con su estela.
    for (int b = 0; b < BALLS; b++) {
        vec4 o = T(ivec2(3 * b, 1)), s = T(ivec2(3 * b + 1, 1));
        if (s.x < 0.5) continue;
        vec2 f = p - o.xy;
        float r = length(f), fast = length(o.zw);
        if (r > 5.0) continue;
        if (fast > 0.1) {
            vec2 back = -o.zw / fast;
            float along = dot(f, back), len = min(fast * 0.13, s.y * fast);
            float off = length(f - back * clamp(along, 0.0, len));
            float w = BALL * (1.0 - 0.85 * clamp(along / max(len, 0.01), 0.0, 1.0));
            c += vec3(1.0, 0.66, 0.26) * smoothstep(w, w * 0.2, off) * (1.0 - clamp(along / max(len, 0.01), 0.0, 1.0)) * 0.75;
        }
        c += vec3(1.0, 0.72, 0.36) * (0.42 * exp(-r * 1.9) + 0.9 * exp(-r * 5.5));
        float d = r - BALL;
        c = mix(c, mix(vec3(1.0, 0.99, 0.94) * 1.5, vec3(1.0, 0.74, 0.32) * 1.25, smoothstep(0.35, 1.0, r / BALL)), smoothstep(aa, -aa, d));
    }

    // Al completar la ventana entra todo el sol.
    if (g.phase == CLEAR) c += vec3(1.0, 0.85, 0.6) * exp(-pow((g.timer - 0.5) * 1.9, 2.0)) * 0.55 * smoothstep(0.0, 16.0, p.y + 6.0);
    if (g.lost < 0.8 && g.phase != PLAY) c *= 1.0 - 0.5 * exp(-g.lost * 5.0);

    // Números y vidas.
    vec3 ink = vec3(1.0, 0.97, 0.90), faint = vec3(0.86, 0.74, 0.56);
    float s = 0.30, side = -wall + 0.75;
    vec2 u = still - vec2(side, 17.33);
    c = textured(c, faint, s * word(PUNTOS, 28, 6, u / s), 0.024, aa);
    c = textured(c, ink, 0.52 * number(g.points, (u - vec2(1.95, -0.09)) / 0.52, false, false), 0.040, aa);
    float right = wall - 0.75;
    u = still - vec2(right - 2.75, 17.33);
    c = textured(c, faint, s * word(VENTANA, 663, 7, u / s), 0.024, aa);
    c = textured(c, ink, 0.52 * number(g.level, (u - vec2(2.2, -0.09)) / 0.52, false, false), 0.040, aa);
    vec2 l = still - vec2(0.0, 17.45);
    for (float k = 0.0; k < 3.0; k++) {
        float r = length(l - vec2((k - 1.0) * 0.62, 0));
        float on = k < float(g.lives) ? 1.0 : 0.12;
        c = mix(c, vec3(1.0, 0.80, 0.42) * (0.5 + 0.7 * smoothstep(0.19, 0.0, r)), smoothstep(0.17 + aa, 0.17 - aa, r) * on);
        c += vec3(1.0, 0.7, 0.3) * exp(-r * 7.0) * 0.25 * on;
    }
    if (g.gainAge < 0.7 && g.gain > 10) {
        vec2 at = g.gainAt + vec2(0, g.gainAge * 1.4);
        c = mix(c, textured(c, ink, 0.44 * number(g.gain, (still - at) / 0.44, true, true), 0.040, aa), smoothstep(0.7, 0.35, g.gainAge));
    }
    if (g.phase == OVER || g.paused) {
        c *= 0.42;
        vec2 m = still - vec2(0, 7.6);
        float d = g.paused ? 1.2 * word(PAUSA, 0, 5, (m + vec2(2.45, 0.6)) / 1.2) : 2.0 * word(FIN, 0, 3, (m + vec2(2.32, 0.2)) / 2.0);
        c = textured(c, ink, d, g.paused ? 0.085 : 0.145, aa);
        if (!g.paused) c = textured(c, ink, 0.8 * number(g.points, (m + vec2(0, 2.0)) / 0.8, true, false), 0.055, aa);
    }

    vec2 w = fragCoord / screen - 0.5;
    c *= 1.0 - 0.75 * dot(w, w);
    c = c * (1.0 + 0.10 * c) / (1.0 + 0.55 * c) * 1.36;
    c = pow(max(c, 0.0), vec3(0.80));
    c += (hash(fragCoord + fract(iTime) * 61.0) - 0.5) / 170.0;
    fragColor = vec4(c, 1.0);
}
