// TEMBLEQUE, bloques de gelatina. Todo el juego vive en la placa: Buffer A guarda la partida y la
// física, Buffer B dibuja las formas y Image les pone luz.
//
// Buffer A, en texels (x, y desde abajo):
//   0..15, 0         la partida (ver Game)
//   0..8,  1..20     una celda por texel: sabor, uniones, cuerpo, calor
//   16..33, 1..40    las 4 esquinas de cada celda: cuánto se corrió de su lugar y a qué velocidad
//   40..55, 1        las esquinas de la pieza que cae: lugar y velocidad
//   40..51, 4..7     lo que piensa el piloto automático: una caída por texel
//   0..63, 44..49    las gotas: lugar y velocidad, y debajo tamaño, sabor, edad y suerte
//   0..71, 50..73    qué gotas tocan cada baldosa de 1 x 1
//   64..95, 0..31    la luz que echan las gelatinas, borrosa

const int COLS = 9, ROWS = 18, STORE = 20;
const ivec2 CELLS = ivec2(0, 1), NODES = ivec2(16, 1), BODY = ivec2(40, 1), PLANS = ivec2(40, 4);
const ivec2 DROPS = ivec2(0, 44), TILES = ivec2(0, 50), LIGHT = ivec2(64, 0);
const int DROP_COUNT = 180, PER_CELL = 5, PER_ROW = 45;
const float LIGHT_SIZE = 32.0;
const vec2 LIGHT_FROM = vec2(-7.5, -3.0), LIGHT_SPAN = vec2(24.0);
const float MAGIC = 71.0;

// Fases de la partida. LOCK, CHECK, BURST y RESET duran un solo cuadro.
const int SPAWN = 0, FALL = 1, LOCK = 2, CHECK = 3, CHARGE = 4, BURST = 5, OVER = 6, FINISH = 7, RESET = 8;
const float CHARGE_TIME = 0.46, LOCK_TIME = 0.42, OVER_STEP = 0.11;

// Buffer A está siempre en iChannel0.
#define T(p) texelFetch(iChannel0, p, 0)

struct Game {
    int phase; float timer, clock, dt;
    int kind, turn; ivec2 at;             // pieza que cae; el centro va en medias celdas
    float part, still, speed; int nudges; // fracción de celda bajada, tiempo apoyada, velocidad, prórrogas
    vec2 lag; float spin; int event;      // lo que le falta a la imagen para llegar a su lugar
    int next, bag, count; float seed;
    int points, lines, level, combo;
    bool pilot, demo, paused; float idle;
    float hold; int side; float wait; int floorAt;
    ivec2 plan; bool planned; float think;
    int rowsLow, rowsHigh, cleared; float blast;
    int gain; float gainAge, shake; float blastAt;
    int streak; float streakAge; int streakTop, streakKind;
};

Game loadGame(sampler2D s)
{
    vec4 g[14];
    for (int i = 0; i < 14; i++) g[i] = texelFetch(s, ivec2(i, 0), 0);
    Game a;
    a.phase = int(g[0].y); a.timer = g[0].z; a.clock = g[0].w;
    a.kind = int(g[1].x); a.turn = int(g[1].y); a.at = ivec2(g[1].zw);
    a.part = g[2].x; a.still = g[2].y; a.speed = g[2].z; a.nudges = int(g[2].w);
    a.lag = g[3].xy; a.spin = g[3].z; a.event = int(g[3].w);
    a.next = int(g[4].x); a.bag = int(g[4].y); a.count = int(g[4].z); a.seed = g[4].w;
    a.points = int(g[5].x) + 1000 * int(g[5].y); a.lines = int(g[5].z); a.level = int(g[5].w);
    a.pilot = g[6].x > 0.5; a.demo = g[6].y > 0.5; a.paused = g[6].z > 0.5; a.idle = g[6].w;
    a.hold = g[7].x; a.side = int(g[7].y); a.wait = g[7].z; a.floorAt = int(g[7].w);
    a.plan = ivec2(g[8].xy); a.planned = g[8].z > 0.5; a.think = g[8].w;
    a.rowsLow = int(g[9].x); a.rowsHigh = int(g[9].y); a.cleared = int(g[9].z); a.blast = g[9].w;
    a.gain = int(g[10].x); a.gainAge = g[10].y; a.shake = g[10].z; a.blastAt = g[10].w;
    a.streak = int(g[11].x); a.streakAge = g[11].y; a.streakTop = int(g[11].z); a.streakKind = int(g[11].w);
    a.combo = int(g[12].z); a.dt = g[12].w;
    return a;
}

vec4 saveGame(Game a, int i, vec2 screen)
{
    if (i == 0) return vec4(MAGIC, a.phase, a.timer, a.clock);
    if (i == 1) return vec4(a.kind, a.turn, a.at);
    if (i == 2) return vec4(a.part, a.still, a.speed, a.nudges);
    if (i == 3) return vec4(a.lag, a.spin, a.event);
    if (i == 4) return vec4(a.next, a.bag, a.count, a.seed);
    if (i == 5) return vec4(a.points % 1000, a.points / 1000, a.lines, a.level);
    if (i == 6) return vec4(a.pilot, a.demo, a.paused, a.idle);
    if (i == 7) return vec4(a.hold, a.side, a.wait, a.floorAt);
    if (i == 8) return vec4(a.plan, a.planned, a.think);
    if (i == 9) return vec4(a.rowsLow, a.rowsHigh, a.cleared, a.blast);
    if (i == 10) return vec4(a.gain, a.gainAge, a.shake, a.blastAt);
    if (i == 11) return vec4(a.streak, a.streakAge, a.streakTop, a.streakKind);
    if (i == 12) return vec4(screen, a.combo, a.dt);
    return vec4(0);
}

// ------------------------------------------------------------------ azar
float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.31)); }

// ------------------------------------------------------------------ piezas
// Siete de cuatro celdas y dos de tres. Los lugares van en medias celdas desde el centro.
int cellCount(int kind) { return kind >= 8 ? 3 : 4; }

ivec2 cellOf(int kind, int i)
{
    if (kind == 1) return ivec2(2 * i - 3, 1);
    if (kind == 2) return ivec2((i & 1) * 2 - 1, (i >> 1) * 2 - 1);
    if (kind == 3) return i < 3 ? ivec2(2 * i - 2, 0) : ivec2(0, 2);
    if (kind == 4) return i < 2 ? ivec2(2 * i - 2, 0) : ivec2(2 * i - 4, 2);
    if (kind == 5) return i < 2 ? ivec2(2 * i - 2, 2) : ivec2(2 * i - 4, 0);
    if (kind == 6) return i < 3 ? ivec2(2 * i - 2, 0) : ivec2(-2, 2);
    if (kind == 7) return i < 3 ? ivec2(2 * i - 2, 0) : ivec2(2, 2);
    if (kind == 8) return ivec2(2 * i - 2, 0);
    return i == 0 ? ivec2(0, 2) : ivec2(2 * i - 2, 0);
}

// Un cuarto de vuelta en el sentido del reloj por cada giro.
ivec2 turned(ivec2 v, int turn)
{
    turn &= 3;
    return turn == 0 ? v : turn == 1 ? ivec2(v.y, -v.x) : turn == 2 ? -v : ivec2(-v.y, v.x);
}

ivec2 cellAt(int kind, int turn, int i, ivec2 at) { return (at + turned(cellOf(kind, i), turn)) >> 1; }

// Con qué vecinas de la misma pieza está unida una celda: 1 derecha, 2 arriba, 4 izquierda, 8 abajo.
int linksOf(int kind, int turn, int i)
{
    ivec2 me = turned(cellOf(kind, i), turn);
    int links = 0;
    for (int j = 0; j < cellCount(kind); j++) {
        ivec2 d = turned(cellOf(kind, j), turn) - me;
        if (d == ivec2(2, 0)) links |= 1;
        if (d == ivec2(0, 2)) links |= 2;
        if (d == ivec2(-2, 0)) links |= 4;
        if (d == ivec2(0, -2)) links |= 8;
    }
    return links;
}

bool rowMarked(Game g, int y)
{
    return y < 9 ? ((g.rowsLow >> y) & 1) == 1 : y < STORE && ((g.rowsHigh >> (y - 9)) & 1) == 1;
}

// ------------------------------------------------------------------ colores
// Un sabor por pieza; el nivel los corre de a poco por la rueda de color.
vec3 flavor(int kind, int level)
{
    vec3 c = kind == 1 ? vec3(0.10, 0.80, 0.98) : kind == 2 ? vec3(1.00, 0.70, 0.12)
           : kind == 3 ? vec3(0.98, 0.26, 0.62) : kind == 4 ? vec3(0.32, 0.88, 0.36)
           : kind == 5 ? vec3(1.00, 0.27, 0.24) : kind == 6 ? vec3(0.36, 0.40, 1.00)
           : kind == 7 ? vec3(1.00, 0.45, 0.14) : kind == 8 ? vec3(0.66, 0.34, 1.00) : vec3(0.08, 0.86, 0.68);
    float a = 0.16 * sin(float(level - 1) * 1.7);
    vec3 k = vec3(0.57735);
    return clamp(c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - cos(a)), 0.02, 1.0);
}

float pack(vec3 c) { ivec3 i = ivec3(clamp(c, 0.0, 1.0) * 63.0 + 0.5); return float(i.r + 64 * i.g + 4096 * i.b); }
vec3 unpack(float f) { int i = int(f + 0.5); return vec3(i & 63, (i >> 6) & 63, (i >> 12) & 63) / 63.0; }

// ------------------------------------------------------------------ pantalla
// El vaso mide 9 x 18 celdas y (0, 0) es su esquina de abajo a la izquierda.
bool upright(vec2 screen) { return screen.x < screen.y * 1.12; }
float cellPixels(vec2 screen) { return upright(screen) ? min(screen.x / 10.6, screen.y / 25.5) : min(screen.y / 20.6, screen.x / 23.5); }
vec2 toWorld(vec2 pixel, vec2 screen)
{
    vec2 middle = upright(screen) ? vec2(4.5, 11.0) : vec2(4.5, 9.05);
    return (pixel - 0.5 * screen) / cellPixels(screen) + middle;
}
// Dónde va el centro de la pieza que sigue.
vec2 nextPlace(vec2 screen) { return upright(screen) ? vec2(7.4, 20.6) : vec2(12.6, 14.6); }

float roundBox(vec2 p, vec2 size, float r) { vec2 q = abs(p) - size + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
