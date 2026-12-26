// Las formas: a qué distancia está cada píxel del borde de la gelatina más cercana y de la gota
// más cercana. Image saca de acá los volúmenes. iChannel0 = Buffer A.
//
// Sale: x distancia a la gelatina, y sabor + calor + burbujas, z distancia a las gotas, w su color.

float soft(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

// Qué tan afuera del lado a-b está p; el lado se arquea si la gelatina está aplastada.
float side(vec2 p, vec2 a, vec2 b, float bulge)
{
    vec2 e = b - a;
    float l = max(length(e), 1e-3), u = clamp(dot(p - a, e) / (l * l), 0.0, 1.0);
    return dot(p - a, vec2(e.y, -e.x)) / l - bulge * 4.0 * u * (1.0 - u);
}

const float ROUND = 0.30, SKIN = 0.032;

// Una celda deformada. Los lados unidos a otra celda no cuentan como borde: la forma sigue.
float jelly(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d, int links, out vec2 uv)
{
    float wide = 0.5 * (length(b - a) + length(c - d)), tall = 0.5 * (length(d - a) + length(c - b));
    float sides = clamp((1.0 - tall) * 0.55, -0.10, 0.20), ends = clamp((1.0 - wide) * 0.55, -0.10, 0.20);
    vec4 e = vec4(side(p, b, c, sides), side(p, c, d, ends), side(p, d, a, sides), side(p, a, b, ends));
    uv = vec2(e.z / min(e.z + e.x, -1e-3), e.w / min(e.w + e.y, -1e-3));
    if ((links & 1) != 0) e.x -= 0.62;
    if ((links & 2) != 0) e.y -= 0.62;
    if ((links & 4) != 0) e.z -= 0.62;
    if ((links & 8) != 0) e.w -= 0.62;
    vec2 q = vec2(max(e.x, e.z), max(e.y, e.w)) + SKIN + ROUND;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ROUND;
}

// Burbujas de aire que viajan con la celda.
float bubbles(vec2 uv, float seed)
{
    float b = 0.0;
    for (int i = 0; i < 3; i++) {
        vec2 h = hash2(vec2(seed, float(i) * 7.7));
        float r = 0.035 + 0.06 * hash(vec2(seed + 3.0, float(i)));
        float d = length(uv - 0.2 - 0.6 * h) / r;
        if (d < 1.0) b = max(b, sqrt(1.0 - d * d));
    }
    return b;
}

vec2 best;         // distancia y cuerpo más cercanos
float mark;        // lo que se guarda de ese cuerpo
vec2 warmth;       // el calor de todas las celdas cercanas, según la distancia
float ds[32];
float bodies[32];
int total;

void add(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d, int links, float body, float kind, float heat, float seed)
{
    vec2 uv;
    float dist = jelly(p, a, b, c, d, links, uv);
    if (dist > 0.9 || total >= 32) return;
    ds[total] = dist; bodies[total++] = body;
    if (dist < best.x) {
        best = vec2(dist, body);
        float bub = dist < -0.06 ? bubbles(uv, seed) : 0.0;
        mark = kind + 512.0 * floor(bub * 31.0);
    }
    float w = exp(-9.0 * max(dist, -0.5));
    warmth += vec2(heat, 1.0) * w;
}

// La pieza que sigue y la que cae.
vec2 loose(Game g, int kind, int i, int corner, vec2 at, float time)
{
    vec2 q = vec2(cellOf(kind, i) + ivec2(corner & 1, corner >> 1) * 2 - 1) * 0.5;
    float a = 0.10 * sin(time * 1.3);
    q = vec2(cos(a) * q.x - sin(a) * q.y, sin(a) * q.x + cos(a) * q.y);
    float pop = g.phase == FALL ? exp(-3.5 * g.think) : 0.0;
    q *= 0.82 * (1.0 + 0.045 * vec2(sin(time * 2.6), -sin(time * 2.6)));
    return at + q + 0.035 * sin(time * 2.1 + q.yx * 2.3 + vec2(0, 1.7));
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    Game g = loadGame(iChannel0);
    vec2 p = toWorld(fragCoord, iResolution.xy);
    fragColor = vec4(9.0, 0.0, 9.0, 0.0);
    vec2 aside = nextPlace(iResolution.xy);
    bool nextHere = abs(p.x - aside.x) < 2.6 && abs(p.y - aside.y) < 2.2;
    if (!nextHere && (p.x < -0.6 || p.x > float(COLS) + 0.6 || p.y < -0.6 || p.y > float(STORE) + 3.0)) return;
    best = vec2(9.0, -1.0); mark = 0.0; total = 0; warmth = vec2(0);

    if (nextHere) {
        vec2 off = g.next <= 2 ? vec2(0) : g.next == 8 ? vec2(0) : vec2(g.next == 9 ? -0.4 : 0.0, -0.4);
        for (int i = 0; i < cellCount(g.next); i++)
            add(p, loose(g, g.next, i, 0, aside + off, iTime), loose(g, g.next, i, 1, aside + off, iTime), loose(g, g.next, i, 3, aside + off, iTime),
                loose(g, g.next, i, 2, aside + off, iTime), linksOf(g.next, 0, i), 2001.0, float(g.next), 0.0, float(g.count) * 3.1 + float(i));
    } else {
        ivec2 home = ivec2(floor(p));
        // Después de una explosión hay filas todavía lejos de su lugar, cayendo.
        int under = g.blast < 1.4 ? 5 : 1;
        for (int y = home.y - under; y <= home.y + 1; y++) for (int x = home.x - 1; x <= home.x + 1; x++) {
            if (x < 0 || x >= COLS || y < 0 || y >= STORE) continue;
            ivec2 c = ivec2(x, y);
            vec4 me = T(CELLS + c);
            if (me.x < 0.5) continue;
            ivec2 n = NODES + 2 * c;
            vec2 at = vec2(c);
            vec2 a = T(n).xy;
            if (abs(at.y + a.y + 0.5 - p.y) > 1.7) continue;
            add(p, at + a, at + vec2(1, 0) + T(n + ivec2(1, 0)).xy, at + vec2(1, 1) + T(n + ivec2(1, 1)).xy, at + vec2(0, 1) + T(n + ivec2(0, 1)).xy,
                int(me.y), me.z, me.x, me.w, me.z + float(x) * 0.71 + float(y & 1));
        }
        // Recién salida, sus esquinas todavía son las de la pieza anterior: se dibuja desde el cuadro que sigue.
        if ((g.phase == FALL && g.event != 1) || g.phase == LOCK) {
            bool slammed = g.phase == LOCK && g.streakAge == 0.0;
            for (int i = 0; i < cellCount(g.kind); i++) {
                vec2 q[4];
                for (int k = 0; k < 4; k++) {
                    ivec2 corner = cellOf(g.kind, i) + ivec2(k & 1, k >> 1) * 2 - 1;
                    q[k] = slammed ? vec2(g.at + turned(corner, g.turn)) * 0.5 + 0.5 : T(BODY + ivec2(4 * i + k, 0)).xy;
                }
                add(p, q[0], q[1], q[3], q[2], linksOf(g.kind, 0, i), 2000.0, float(g.kind), 0.0, float(g.count) * 3.1 - 3.1 + float(i));
            }
        }
    }
    // Las celdas de un mismo cuerpo se funden; las de otro solo se tocan.
    float d = best.x;
    for (int i = 0; i < total; i++) if (bodies[i] == best.y) d = soft(d, ds[i], 0.16);
    float heat = warmth.y > 0.0 ? warmth.x / warmth.y : 0.0;
    fragColor.xy = vec2(d, mark + 16.0 * floor(clamp(heat, 0.0, 1.0) * 31.0));

    // Las gotas que tocan esta baldosa, estiradas hacia donde van y fundidas entre sí.
    if (nextHere || g.blast > 6.0) return;
    ivec2 t = clamp(ivec2(floor(p)), ivec2(0), ivec2(COLS - 1, 23));
    float dd = 9.0, sum = 0.0;
    vec3 tint = vec3(0);
    for (int i = 0; i < 32; i++) {
        float id = T(TILES + ivec2(8 * t.x + i / 4, t.y))[i & 3];
        if (id < 0.5) break;
        int k = int(id) - 1;
        ivec2 at = DROPS + ivec2(k & 63, 2 * (k >> 6));
        vec4 o = T(at), s = T(at + ivec2(0, 1));
        if (s.x <= 0.0) continue;
        float speed = length(o.zw);
        vec2 way = speed > 0.01 ? o.zw / speed : vec2(0, 1), q = p - o.xy;
        float tail = s.x * clamp(speed * 0.07, 0.0, 1.6), along = dot(q, way);
        q -= way * clamp(along, -tail, 0.0);
        float one = length(q) - s.x * (1.0 + 0.5 * clamp(min(along, 0.0) / max(tail, 1e-3), -1.0, 0.0) * step(0.02, tail));
        dd = soft(dd, one, 0.26);
        float w = exp(-9.0 * one);
        tint += w * flavor(int(s.y), g.level); sum += w;
    }
    fragColor.zw = vec2(dd, sum > 0.0 ? pack(tint / sum) : 0.0);
}
