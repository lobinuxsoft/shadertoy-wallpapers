// ROMPEVITRALES, una bolita que rompe ventanas de colores. Buffer A lleva la partida; Image pinta el
// vidrio y la luz que lo atraviesa.
//
// Buffer A, en texels (x, y desde abajo):
//   0..7, 0       la partida (ver Game)
//   0..8, 1       tres bolitas: lugar y velocidad; si está en juego, edad; los vidrios que tocó
//   0..3, 2       lo que cae de premio: lugar, clase y edad
//   0..15, 3      los últimos vidrios rotos: lugar, tiempo y suerte
//   0..15, 4..12  los vidrios: cuántos golpes aguantan y hace cuánto les pegaron
//   0..95, 14..31 qué esquirlas tocan cada baldosa de 1 x 1
//   0..63, 32..63 la luz de color que cae de la ventana, borrosa

const int COLS = 16, ROWS = 9, BALLS = 3, GIFTS = 4, BREAKS = 16, SHARDS = 8;
const ivec2 PANES = ivec2(0, 4), TILES = ivec2(0, 14), LIGHT = ivec2(0, 32);
const vec2 LIGHT_SIZE = vec2(64, 32);
const float MAGIC = 47.0, PADDLE_Y = 1.35, BALL = 0.24, LOW = 10.1, HIGH = 16.7;
const int SERVE = 0, PLAY = 1, OVER = 2, CLEAR = 3, RESET = 4;
const int THREE = 1, WIDE = 2;

#define T(p) texelFetch(iChannel0, p, 0)

struct Game {
    int phase; float timer, clock, dt;
    float x, vx, wide; int lives;
    int points, level; float seed, shake;
    bool pilot, demo, paused; float idle;
    int broken, streak; float aim, serveX;
    float pace, lost; int give; float bounce;
    vec2 gainAt; float gainAge; int gain;
};

Game loadGame(sampler2D s)
{
    vec4 g[8];
    for (int i = 0; i < 8; i++) g[i] = texelFetch(s, ivec2(i, 0), 0);
    Game a;
    a.phase = int(g[0].y); a.timer = g[0].z; a.clock = g[0].w;
    a.x = g[1].x; a.vx = g[1].y; a.wide = g[1].z; a.lives = int(g[1].w);
    a.points = int(g[2].x); a.level = int(g[2].y); a.seed = g[2].z; a.shake = g[2].w;
    a.pilot = g[3].x > 0.5; a.demo = g[3].y > 0.5; a.idle = g[3].z; a.paused = g[3].w > 0.5;
    a.dt = g[4].z; a.lost = g[4].w;
    a.broken = int(g[5].x); a.streak = int(g[5].y); a.aim = g[5].z; a.pace = g[5].w;
    a.give = int(g[6].x); a.bounce = g[6].y; a.serveX = g[6].z;
    a.gainAt = g[7].xy; a.gainAge = g[7].z; a.gain = int(g[7].w);
    return a;
}

vec4 saveGame(Game a, int i, vec2 screen)
{
    if (i == 0) return vec4(MAGIC, a.phase, a.timer, a.clock);
    if (i == 1) return vec4(a.x, a.vx, a.wide, a.lives);
    if (i == 2) return vec4(a.points, a.level, a.seed, a.shake);
    if (i == 3) return vec4(a.pilot, a.demo, a.idle, a.paused);
    if (i == 4) return vec4(screen, a.dt, a.lost);
    if (i == 5) return vec4(a.broken, a.streak, a.aim, a.pace);
    if (i == 6) return vec4(a.give, a.bounce, a.serveX, 0);
    return vec4(a.gainAt, a.gainAge, a.gain);
}

float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.31)); }
mat2 spin(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float roundBox(vec2 p, vec2 size, float r) { vec2 q = abs(p) - size + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

// ------------------------------------------------------------------ pantalla
// Abajo queda libre lo que suele ocupar el panel de Plasma, así no tapa el juego.
float shelf(vec2 screen) { return 0.08 * screen.y; }
float unitPixels(vec2 screen) { return min((screen.y - shelf(screen)) / 18.0, screen.x / 11.0); }
float halfWide(vec2 screen) { return min(0.5 * screen.x / unitPixels(screen), 16.0); }
vec2 toWorld(vec2 pixel, vec2 screen) { return vec2((pixel.x - 0.5 * screen.x) / unitPixels(screen), (pixel.y - shelf(screen)) / unitPixels(screen)); }
float paddleHalf(Game g, float wall) { return (g.wide > 0.0 ? 2.3 : 1.5) * min(1.0, 0.45 + wall / 20.0); }

vec2 paneSize(float wall) { return vec2(2.0 * (wall - 0.7) / float(COLS), (HIGH - LOW) / float(ROWS)); }
vec2 paneCenter(int i, float wall) { return vec2(-wall + 0.7, LOW) + (vec2(i % COLS, i / COLS) + 0.5) * paneSize(wall); }

// ------------------------------------------------------------------ ventanas
vec3 wheel(float h) { return 0.5 + 0.5 * cos(6.2832 * (h + vec3(0.0, 0.67, 0.33))); }

// El dibujo de cada ventana. p va de -1.6 a 1.6 de ancho y de 0 a 1 de alto; line es la distancia
// al plomo más cercano del dibujo.
vec3 picture(vec2 p, int level, out float line)
{
    int which = (level - 1) % 4;
    float turn = 0.13 * float((level - 1) / 4);
    vec3 c;
    line = 9.0;
    if (which == 0) {
        // Amanecer: un sol con rayos sobre olas.
        vec2 q = p - vec2(0, 0.34);
        float r = length(q), a = atan(q.x, q.y) / 6.2832 * 22.0;
        c = mix(vec3(1.00, 0.52, 0.10), vec3(0.93, 0.20, 0.25), step(0.5, fract(a * 0.5)));
        c = mix(c, vec3(0.42, 0.16, 0.62), smoothstep(0.55, 1.35, r) * 0.8);
        line = abs(fract(a) - 0.5) * r * 0.285; line = r * 0.1428 - line;
        if (r < 0.25) c = mix(vec3(1.0, 0.93, 0.45), vec3(1.0, 0.72, 0.16), step(0.14, r));
        line = r < 0.25 ? 9.0 : line;
        line = min(line, min(abs(r - 0.25), abs(r - 0.14)));
        for (float i = 0.0; i < 3.0; i++) {
            float w = p.y - (0.36 - 0.13 * i) - 0.028 * sin(p.x * 7.0 + i * 2.1);
            if (w < 0.0) { c = i == 0.0 ? vec3(0.10, 0.66, 0.72) : i == 1.0 ? vec3(0.06, 0.42, 0.74) : vec3(0.10, 0.22, 0.60); line = abs(w); }
            line = min(line, abs(w));
        }
    } else if (which == 1) {
        // Una flor de ocho pétalos en un campo de rombos.
        vec2 q = p - vec2(0, 0.5);
        float r = length(q), a = atan(q.y, q.x), n = abs(fract(a / 6.2832 * 8.0) - 0.5), petal = 0.44 * pow(1.0 - n * 1.15, 0.8);
        vec2 d = abs(fract(vec2(p.x + p.y, p.x - p.y) * 2.6) - 0.5);
        vec2 id = floor(vec2(p.x + p.y, p.x - p.y) * 2.6);
        c = mix(vec3(0.07, 0.34, 0.62), vec3(0.08, 0.60, 0.56), hash(id));
        line = (0.5 - max(d.x, d.y)) * 0.27;
        if (r < petal) { c = mix(vec3(0.95, 0.20, 0.52), vec3(1.0, 0.58, 0.62), smoothstep(0.12, 0.42, r)); line = 9.0; }
        line = min(line, min(abs(r - petal) * 0.7, r < petal ? (0.5 - n) * r * 0.785 : 9.0));
        if (r < 0.13) c = vec3(1.0, 0.80, 0.20);
        line = r < 0.13 ? abs(r - 0.13) : min(line, abs(r - 0.13));
    } else if (which == 2) {
        // Cerros de noche con luna.
        vec2 q = p - vec2(0.62, 0.72);
        float r = length(q), ring1 = floor(r * 5.0);
        c = mix(vec3(0.10, 0.16, 0.52), vec3(0.34, 0.14, 0.56), fract(ring1 * 0.5) * 1.6);
        line = abs(fract(r * 5.0 + 0.5) - 0.5) / 5.0;
        if (r < 0.17) { c = length(q - vec2(-0.06, 0.035)) < 0.13 ? vec3(0.30, 0.24, 0.55) : vec3(1.0, 0.92, 0.62); line = min(abs(r - 0.17), abs(length(q - vec2(-0.06, 0.035)) - 0.13)); }
        for (float i = 0.0; i < 4.0; i++) {
            float peak = 0.62 - 0.15 * i, x = p.x * (1.1 + 0.35 * i) + i * 1.9;
            float w = p.y - peak + 0.30 * abs(fract(x) - 0.5) + 0.06 * abs(fract(x * 2.3) - 0.5);
            if (w < 0.0) {
                bool sun = fract(x) > 0.5;
                c = i == 0.0 ? (sun ? vec3(0.45, 0.42, 0.86) : vec3(0.30, 0.26, 0.70)) : i == 1.0 ? (sun ? vec3(0.20, 0.62, 0.78) : vec3(0.12, 0.42, 0.64))
                  : i == 2.0 ? (sun ? vec3(0.24, 0.74, 0.50) : vec3(0.12, 0.52, 0.40)) : (sun ? vec3(0.66, 0.78, 0.22) : vec3(0.36, 0.58, 0.16));
                line = min(abs(w) * 0.9, min(abs(fract(x) - 0.5), 0.5 - abs(fract(x) - 0.5)) / (1.1 + 0.35 * i));
            }
            line = min(line, abs(w) * 0.9);
        }
    } else {
        // Un remolino de brasas.
        vec2 q = p - vec2(0, 0.5);
        float r = length(q) + 1e-3, a = atan(q.y, q.x) / 6.2832 + 0.55 * log(r + 0.12);
        float n = a * 9.0, id = mod(floor(n), 9.0), band = floor(log(r) * 2.6);
        c = mix(vec3(0.98, 0.70, 0.18), vec3(0.72, 0.10, 0.30), fract(id * 0.382 + band * 0.27));
        c = mix(c, vec3(0.16, 0.44, 0.70), step(0.72, fract(id * 0.618 + band * 0.41)));
        line = min(abs(fract(n + 0.5) - 0.5) * r * 0.62, abs(fract(log(r) * 2.6 + 0.5) - 0.5) * r * 0.38);
        if (r < 0.10) { c = vec3(1.0, 0.92, 0.55); line = abs(r - 0.10); }
    }
    vec3 k = vec3(0.57735);
    float t = turn * 6.2832;
    return clamp(c * cos(t) + cross(k, c) * sin(t) + k * dot(k, c) * (1.0 - cos(t)), 0.03, 1.0);
}

// De coordenadas del mundo a las del dibujo.
vec2 toPicture(vec2 p, float wall) { return vec2(p.x / (wall - 0.7) * 1.6, (p.y - LOW) / (HIGH - LOW)); }

// Cuántos golpes aguanta al empezar cada ventana.
float strength(int i, int level)
{
    int c = i % COLS, r = i / COLS;
    float two = level < 2 ? 0.0 : 0.08 + 0.05 * float(min(level, 8));
    return hash(vec2(float(i), float(level) * 7.3)) < two ? 2.0 : 1.0;
}

// ------------------------------------------------------------------ esquirlas
vec2 shardAt(int n, vec4 b, float wall)
{
    vec2 h = hash2(vec2(float(n), b.w * 57.0)), cell = paneSize(wall);
    vec2 v = vec2((h.x - 0.5) * 7.5, 1.0 + 4.5 * h.y), at = b.xy + (vec2(float(n % 4) - 1.5, float(n / 4) - 0.5) * vec2(0.25, 0.5)) * cell;
    at += v * b.z + vec2(0, -8.5) * b.z * b.z;
    // Rebota apenas en el piso.
    if (at.y < 0.35) at.y = 0.35 + 0.0 * at.y;
    return at;
}
