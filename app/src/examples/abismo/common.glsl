// ABISMO, un submarino contra un cardumen de criaturas de las profundidades. Buffer A lleva la
// partida; Image dibuja el mar.
//
// Buffer A, en texels (x, y desde abajo):
//   0..7, 0       la partida (ver Game)
//   0..63, 1..4   las cosas que se mueven, dos texels cada una: lugar y velocidad; clase, edad, dato y suerte
//   0..95, 8..43  qué cosas tocan cada baldosa de 1 x 1, desde DEEP por debajo del cero

const int FOES = 40, MINE = 24, THEIRS = 16, BURSTS = 17;
const int SHOTS = FOES, BOLTS = FOES + MINE, FLASHES = BOLTS + THEIRS, THINGS = FLASHES + BURSTS;
const ivec2 TILES = ivec2(0, 8);
const float MAGIC = 84.0, FLOOR_Y = 1.9;
const int DEEP = 3;
const int PLAY = 0, OVER = 1, NEXT = 2, RESET = 3;
// Qué anda haciendo una criatura (el dato de su segundo texel, parte entera).
const int GONE = 0, COMING = 1, RESTING = 2, DIVING = 3, BACK = 4;

#define T(p) texelFetch(iChannel0, p, 0)
#define PLACE(i) T(ivec2((i) & 63, 1 + 2 * ((i) >> 6)))
#define SHAPE(i) T(ivec2((i) & 63, 2 + 2 * ((i) >> 6)))

struct Game {
    int phase; float timer, clock, dt;
    float x, vx, cool; int lives;
    float safe; int points; int wave; float seed;
    bool pilot, demo, paused; float idle;
    float shake, dive, fire, power;
    int diver, shooter, shots, bolts;   // sucesos de este cuadro: quién baja, quién tira, qué tiro sale
    int streak; float gain, gainAge; vec2 gainAt; bool shot; float lost;
};

Game loadGame(sampler2D s)
{
    vec4 g[8];
    for (int i = 0; i < 8; i++) g[i] = texelFetch(s, ivec2(i, 0), 0);
    Game a;
    a.phase = int(g[0].y); a.timer = g[0].z; a.clock = g[0].w;
    a.x = g[1].x; a.vx = g[1].y; a.cool = g[1].z; a.lives = int(g[1].w);
    a.safe = g[2].x; a.points = int(g[2].y) + 1000 * int(g[2].z); a.wave = int(g[2].w);
    a.seed = g[3].x; a.pilot = g[3].y > 0.5; a.demo = g[3].z > 0.5; a.idle = g[3].w;
    a.dt = g[4].z; a.paused = g[4].w < 0.0; a.lost = abs(g[4].w) - 1.0;
    a.shake = g[5].x; a.dive = g[5].y; a.fire = g[5].z; a.power = g[5].w;
    a.diver = int(g[6].x); a.shooter = int(g[6].y); a.shots = int(g[6].z); a.bolts = int(g[6].w);
    a.streak = int(g[7].x) & 255; a.shot = int(g[7].x) >= 256; a.gain = g[7].y; a.gainAge = g[7].z;
    a.gainAt = vec2(mod(g[7].w, 64.0) - 32.0, floor(g[7].w / 64.0) * 0.25);
    return a;
}

vec4 saveGame(Game a, int i, vec2 screen)
{
    if (i == 0) return vec4(MAGIC, a.phase, a.timer, a.clock);
    if (i == 1) return vec4(a.x, a.vx, a.cool, a.lives);
    if (i == 2) return vec4(a.safe, a.points % 1000, a.points / 1000, a.wave);
    if (i == 3) return vec4(a.seed, a.pilot, a.demo, a.idle);
    if (i == 4) return vec4(screen, a.dt, (1.0 + min(a.lost, 60.0)) * (a.paused ? -1.0 : 1.0));
    if (i == 5) return vec4(a.shake, a.dive, a.fire, a.power);
    if (i == 6) return vec4(a.diver, a.shooter, a.shots, a.bolts);
    return vec4(float(min(a.streak, 255) + (a.shot ? 256 : 0)), a.gain, a.gainAge,
                clamp(floor(a.gainAt.x * 2.0) * 0.5 + 32.0, 0.0, 63.5) + 64.0 * floor(clamp(a.gainAt.y, 0.0, 20.0) * 4.0));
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

// ------------------------------------------------------------------ pantalla
// El mar mide 20 de alto y de ancho lo que dé la pantalla; en una pantalla alta es más hondo.
// Abajo queda libre lo que suele ocupar el panel de Plasma, así no tapa el juego.
float shelf(vec2 screen) { return 0.08 * screen.y; }
float unitPixels(vec2 screen) { float tall = screen.y - shelf(screen); return max(min(tall / 20.0, screen.x / 16.0), tall / 32.0); }
float halfWide(vec2 screen) { return clamp(0.5 * screen.x / unitPixels(screen), 4.0, 15.5); }
// Hasta dónde se ve. Cada pasada lo pone antes que nada.
float surface = 20.0;
float surfaceOf(vec2 screen) { return (screen.y - shelf(screen)) / unitPixels(screen); }
vec2 toWorld(vec2 pixel, vec2 screen) { return vec2((pixel.x - 0.5 * screen.x) / unitPixels(screen), (pixel.y - shelf(screen)) / unitPixels(screen)); }

// ------------------------------------------------------------------ cardumen
int kindOf(int i) { int row = i / 8; return row == 0 ? 3 : row < 3 ? 2 : 1; }

vec2 slotOf(int i, float clock, float wide)
{
    vec2 c = vec2(i % 8, i / 8);
    float gap = min(2.35, (2.0 * wide - 2.6) / 7.9);
    float breath = 1.0 + 0.07 * sin(clock * 0.9);
    return vec2((c.x - 3.5) * gap * breath + min(0.9, 0.09 * wide) * sin(clock * 0.45), surface - (surface > 21.0 ? 4.6 : 2.4) - c.y * 1.85 * breath + 0.18 * sin(clock * 1.7 + c.x * 0.8));
}

// Entran de a ocho, por turnos, dando una vuelta larga.
float comingFor(int i) { return 2.6; }
float comingWait(int i) { return float(i / 8) * 1.25 + float(i % 8) * 0.17; }

vec2 coming(int i, float age, float clock, float wide)
{
    float u = clamp((age - comingWait(i)) / comingFor(i), 0.0, 1.0), v = 1.0 - u;
    u = u * u * (3.0 - 2.0 * u) * 0.35 + u * 0.65; v = 1.0 - u;
    float s = (i / 8) % 2 == 0 ? 1.0 : -1.0;
    vec2 a = vec2(s * (wide + 2.5), 8.0 + float(i / 8)), b = vec2(-s * wide * 1.15, 1.5), c = vec2(-s * wide * 0.95, surface + 1.0);
    return a * v * v * v + b * 3.0 * v * v * u + c * 3.0 * v * u * u + slotOf(i, clock, wide) * u * u * u;
}
float roundBox(vec2 p, vec2 size, float r) { vec2 q = abs(p) - size + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
