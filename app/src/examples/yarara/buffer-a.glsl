// La partida. iChannel0 = este mismo buffer, iChannel1 = teclado. Todo va por tiempo.

const int LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, SPACE = 32, KEY_A = 65, KEY_D = 68, KEY_P = 80, KEY_R = 82, KEY_S = 83, KEY_W = 87;
bool pressed(int key) { return texelFetch(iChannel1, ivec2(key, 1), 0).x > 0.5; }

ivec2 size;

// Si el cuerpo ocupa la celda cuando la cabeza está por dar el paso step1 + 1.
bool body(ivec2 c, Game g)
{
    vec4 v = T(CELLS + c);
    return v.x > 0.5 && int(v.x) > g.step1 + 1 - g.length1;
}
bool blocked(ivec2 c, Game g) { return c.x < 0 || c.y < 0 || c.x >= size.x || c.y >= size.y || body(c, g); }

// ------------------------------------------------------------------ piloto
// El claro como una lista de filas de bits, así inundarlo entero cuesta poco.
int open1[24];

// Un paso de inundación: lo alcanzado crece una celda para cada lado, sin entrar en lo ocupado.
bool spread(inout int wet[24])
{
    int was = 0;
    bool more = false;
    for (int y = 0; y < size.y; y++) {
        int me = wet[y], up = y + 1 < size.y ? wet[y + 1] : 0;
        int now = (me | (me << 1) | (me >> 1) | was | up) & open1[y] | me;
        more = more || now != me;
        was = me;
        wet[y] = now;
    }
    return more;
}
bool has(int rows[24], ivec2 c) { return c.y >= 0 && c.y < size.y && c.x >= 0 && c.x < size.x && ((rows[c.y] >> c.x) & 1) == 1; }

// Va por el camino más corto a la comida, pero nunca a un lugar desde donde no llegue a su propia
// cola: mientras pueda seguirla, siempre tiene salida.
int choose(ivec2 from, int came, Game g)
{
    ivec2 tail = from;
    int oldest = 1 << 29;
    for (int y = 0; y < size.y; y++) {
        open1[y] = 0;
        for (int x = 0; x < size.x; x++) {
            int n = int(T(CELLS + ivec2(x, y)).x);
            if (n > g.step1 + 1 - g.length1 && n > 0) { if (n < oldest) { oldest = n; tail = ivec2(x, y); } }
            else open1[y] |= 1 << x;
        }
    }
    open1[from.y] &= ~(1 << from.x);

    // A cuántos pasos de la comida queda cada salida.
    int far[4] = int[4](999, 999, 999, 999), wet[24];
    for (int y = 0; y < 24; y++) wet[y] = 0;
    wet[g.food.y] = 1 << g.food.x;
    for (int k = 0; k < 400; k++) {
        for (int d = 0; d < 4; d++) if (far[d] == 999 && has(wet, from + way(d))) far[d] = k;
        if (!spread(wet)) break;
    }
    int best = -1, low = 1000, spare = came, most = -1;
    for (int d = 0; d < 4; d++) {
        ivec2 c = from + way(d);
        if (d == ((came + 2) & 3) || !has(open1, c)) continue;
        for (int y = 0; y < 24; y++) wet[y] = 0;
        wet[c.y] = 1 << c.x;
        int room = 0;
        bool out1 = false;
        for (int k = 0; k < 400; k++) {
            // Mientras le quede por crecer, la cola no se corre: tiene que quedar más lejos que eso.
            if (!out1 && k > g.owed + (far[d] == 0 ? 3 : 0)) for (int e = 0; e < 4; e++) out1 = out1 || has(wet, tail + way(e));
            if (!spread(wet)) { if (k <= g.owed) out1 = false; break; }
        }
        for (int y = 0; y < size.y; y++) for (int x = 0; x < size.x; x++) if (((wet[y] >> x) & 1) == 1) room++;
        if (room > most) { most = room; spare = d; }
        // Con la comida del otro lado del cuerpo, da vueltas cerca de la cola hasta que se abra.
        int cost = far[d] < 999 ? far[d] : 500 - room / 4;
        if (out1 && room > g.owed + 3 && cost < low) { low = cost; best = d; }
    }
    return best >= 0 ? best : spare;
}

// ------------------------------------------------------------------ partida
void feed(inout Game g)
{
    g.foodAge = 0.0;
    g.gold = g.eaten % 5 == 4 ? 1 : 0;
    int all = size.x * size.y, start = int(hash(vec2(g.seed + float(g.eaten), g.clock)) * float(all));
    // La primera celda libre desde una al azar; el salto de 97 las recorre a todas.
    for (int i = 0; i < all; i++) {
        int n = (start + i * 97) % all;
        ivec2 c = ivec2(n % size.x, n / size.x);
        if (!body(c, g) && c != g.head && c != g.head + way(g.out1)) { g.food = c; return; }
    }
}

Game fresh(float seed, bool demo)
{
    Game g;
    g.phase = RESET; g.timer = 0.0; g.clock = 0.0; g.dt = 0.0;
    g.head = ivec2(5, size.y / 4 * 2); g.in1 = 0; g.out1 = 0;
    g.length1 = 4; g.step1 = 10; g.part = 0.5; g.owed = 0;
    g.food = ivec2(size.x * 2 / 3, size.y / 2 + 2); g.foodAge = 0.0; g.gold = 0;
    g.points = 0; g.eaten = 0; g.shake = 0.0; g.seed = seed;
    g.pilot = demo; g.demo = demo; g.paused = false; g.idle = 0.0; g.fast = 6.5;
    g.turnA = -1; g.turnB = -1; g.eatAge = 9.0; g.eatGold = 0; g.eatAt = vec2(0); g.lumps = vec4(-99);
    return g;
}

void ask(inout Game g, int d)
{
    int last = g.turnB >= 0 ? g.turnB : g.turnA >= 0 ? g.turnA : g.out1;
    if (d == last || d == ((last + 2) & 3)) return;
    if (g.turnA < 0) g.turnA = d; else if (g.turnB < 0) g.turnB = d;
}

Game advance(Game g)
{
    float dt = clamp(iTimeDelta, 0.0, 0.1);
    bool r = pressed(RIGHT) || pressed(KEY_D), u = pressed(UP) || pressed(KEY_W), l = pressed(LEFT) || pressed(KEY_A), d = pressed(DOWN) || pressed(KEY_S);
    bool hit = r || u || l || d || pressed(SPACE) || pressed(KEY_R);
    g.idle = hit ? 0.0 : g.idle + dt;
    g.dt = dt;
    if ((hit && g.demo) || pressed(KEY_R)) return fresh(g.seed + g.clock + 1.7, false);
    if (pressed(KEY_P) && !g.demo) g.paused = !g.paused;
    else if (hit) { g.pilot = false; g.paused = false; }
    if (g.paused) { g.idle = 0.0; g.dt = 0.0; return g; }
    if (!g.pilot && g.idle > 25.0) g.pilot = true;
    if (g.phase == RESET) { g.phase = PLAY; return g; }

    g.clock += dt; g.timer += dt; g.eatAge += dt; g.foodAge += dt;
    g.shake *= exp(-dt * 6.0);
    if (g.phase == OVER) {
        float all = 1.2 + 0.03 * float(g.length1);
        if (g.timer > all + 3.5 || (g.timer > 0.8 && pressed(SPACE))) return fresh(g.seed + g.clock + 2.3, !pressed(SPACE));
        return g;
    }
    if (r) ask(g, 0);
    if (u) ask(g, 1);
    if (l) ask(g, 2);
    if (d) ask(g, 3);

    g.fast = min(6.0 + 0.11 * float(g.eaten), g.pilot ? 9.5 : 12.5);
    g.part += g.fast * dt;
    if (g.part < 1.0) return g;
    // Un paso por cuadro alcanza: a 15 cuadros por segundo da para 15 celdas por segundo.
    g.part = min(g.part - 1.0, 0.9);
    ivec2 to = g.head + way(g.out1);
    if (blocked(to, g)) { g.phase = OVER; g.timer = 0.0; g.shake = 0.6; g.part = 1.0; return g; }
    g.head = to; g.in1 = g.out1; g.step1++;
    if (g.owed > 0) { g.length1++; g.owed--; }
    if (to == g.food) {
        g.eatGold = g.gold; g.eatAt = vec2(to) + 0.5; g.eatAge = 0.0;
        g.points = min(g.points + (g.gold == 1 ? 50 : 10), 999999);
        g.owed += g.gold == 1 ? 3 : 2;
        g.lumps = vec4(float(g.step1), g.lumps.xyz);
        g.eaten++;
        feed(g);
    }
    if (g.pilot) g.out1 = choose(to, g.in1, g);
    else if (g.turnA >= 0) { g.out1 = g.turnA; g.turnA = g.turnB; g.turnB = -1; }
    // La de muestra vuelve a empezar cuando ya llenó un tercio del claro.
    if (g.demo && g.length1 > 110) { g.phase = OVER; g.timer = 0.0; }
    return g;
}

vec4 cell(ivec2 c, Game g)
{
    vec4 v = T(CELLS + c);
    if (g.phase == RESET) return c.y == g.head.y && c.x <= g.head.x && c.x > 0 ? vec4(g.step1 - g.head.x + c.x, 0, 0, 0) : vec4(0);
    // La celda de la cabeza se escribe un cuadro después de que la partida la pisó.
    if (c == g.head) return vec4(g.step1, g.in1, g.out1, 0);
    return v;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    ivec2 t = ivec2(fragCoord);
    fragColor = vec4(0);
    if (t.x >= 32 || t.y >= 32) return;
    size = field(iResolution.xy);
    if (T(ivec2(0)).x != MAGIC || T(ivec2(4, 0)).xy != iResolution.xy) {
        if (t.y == 0 && t.x < 10) fragColor = saveGame(fresh(floor(mod(iDate.w * 7.0, 997.0)), true), t.x, iResolution.xy);
        return;
    }
    Game g = loadGame(iChannel0);
    if (t.y == 0) { if (t.x < 10) fragColor = saveGame(advance(g), t.x, iResolution.xy); return; }
    t -= CELLS;
    if (t.y >= 0 && t.x < size.x && t.y < size.y) fragColor = cell(t, g);
}
