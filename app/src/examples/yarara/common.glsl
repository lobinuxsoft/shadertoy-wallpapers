// YARARÁ, una víbora que caza luciérnagas. Buffer A lleva la partida; Image dibuja el monte.
//
// Buffer A, en texels (x, y desde abajo):
//   0..9, 0     la partida (ver Game)
//   0..25, 2..  una celda por texel: en qué paso entró la cabeza, por dónde entró y por dónde sale
//
// El cuerpo es un camino: cada celda guarda su número de paso, y está ocupada mientras ese número
// no quede más atrás que el largo de la víbora. No hay nada que correr al avanzar.

const ivec2 CELLS = ivec2(0, 2);
const float MAGIC = 59.0;
const int PLAY = 0, OVER = 1, RESET = 2;

#define T(p) texelFetch(iChannel0, p, 0)

struct Game {
    int phase; float timer, clock, dt;
    ivec2 head; int in1, out1;           // celda de la cabeza, por dónde entró y por dónde va a salir
    int length1, step1; float part; int owed; // largo, paso actual, cuánto recorrió de la celda, lo que falta crecer
    ivec2 food; float foodAge; int gold;
    int points, eaten; float shake, seed;
    bool pilot, demo, paused; float idle;
    int turnA, turnB; float eatAge; int eatGold;
    vec2 eatAt; float fast;
    vec4 lumps;                          // en qué pasos comió las últimas cuatro
};

Game loadGame(sampler2D s)
{
    vec4 g[10];
    for (int i = 0; i < 10; i++) g[i] = texelFetch(s, ivec2(i, 0), 0);
    Game a;
    a.phase = int(g[0].y); a.timer = g[0].z; a.clock = g[0].w;
    a.head = ivec2(g[1].xy); a.in1 = int(g[1].z); a.out1 = int(g[1].w);
    a.length1 = int(g[2].x); a.step1 = int(g[2].y); a.part = g[2].z; a.owed = int(g[2].w);
    a.food = ivec2(g[3].xy); a.foodAge = g[3].z; a.gold = int(g[3].w);
    a.dt = g[4].z; a.paused = g[4].w > 0.5;
    a.points = int(g[5].x); a.eaten = int(g[5].y); a.shake = g[5].z; a.seed = g[5].w;
    a.pilot = g[6].x > 0.5; a.demo = g[6].y > 0.5; a.idle = g[6].z; a.fast = g[6].w;
    a.turnA = int(g[7].x); a.turnB = int(g[7].y); a.eatAge = g[7].z; a.eatGold = int(g[7].w);
    a.eatAt = g[8].xy;
    a.lumps = g[9];
    return a;
}

vec4 saveGame(Game a, int i, vec2 screen)
{
    if (i == 0) return vec4(MAGIC, a.phase, a.timer, a.clock);
    if (i == 1) return vec4(a.head, a.in1, a.out1);
    if (i == 2) return vec4(a.length1, a.step1, a.part, a.owed);
    if (i == 3) return vec4(a.food, a.foodAge, a.gold);
    if (i == 4) return vec4(screen, a.dt, a.paused);
    if (i == 5) return vec4(a.points, a.eaten, a.shake, a.seed);
    if (i == 6) return vec4(a.pilot, a.demo, a.idle, a.fast);
    if (i == 7) return vec4(a.turnA, a.turnB, a.eatAge, a.eatGold);
    if (i == 8) return vec4(a.eatAt, 0, 0);
    return a.lumps;
}

float hash(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.31)); }
float noise(vec2 p)
{
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
mat2 spin(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float roundBox(vec2 p, vec2 size, float r) { vec2 q = abs(p) - size + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

// 0 derecha, 1 arriba, 2 izquierda, 3 abajo.
ivec2 way(int d) { return d == 0 ? ivec2(1, 0) : d == 1 ? ivec2(0, 1) : d == 2 ? ivec2(-1, 0) : ivec2(0, -1); }

// ------------------------------------------------------------------ pantalla
// El claro mide 24 x 14 celdas, o 14 x 24 si la pantalla es alta.
ivec2 field(vec2 screen) { return screen.x > screen.y ? ivec2(24, 14) : ivec2(14, 24); }
// Abajo queda libre lo que suele ocupar el panel de Plasma, así no tapa el juego.
float cellPixels(vec2 screen) { vec2 f = vec2(field(screen)); return min(screen.x / (f.x + 1.8), screen.y / (f.y + 3.1)); }
vec2 toWorld(vec2 pixel, vec2 screen) { return (pixel - 0.5 * screen) / cellPixels(screen) + 0.5 * vec2(field(screen)) + vec2(0, 0.15); }

// Un punto del camino dentro de su celda: u de 0 (entrada) a 1 (salida). Dobla en un cuarto de círculo.
vec2 pathAt(ivec2 c, int in1, int out1, float u)
{
    vec2 a = vec2(way(in1)), b = vec2(way(out1)), middle = vec2(c) + 0.5;
    if (in1 == out1) return middle + a * (u - 0.5);
    float t = u * 1.5707963;
    return middle - 0.5 * a + 0.5 * b + 0.5 * (a * sin(t) - b * cos(t));
}
vec2 pathWay(int in1, int out1, float u)
{
    vec2 a = vec2(way(in1)), b = vec2(way(out1));
    float t = u * 1.5707963;
    return in1 == out1 ? a : normalize(a * cos(t) + b * sin(t));
}
