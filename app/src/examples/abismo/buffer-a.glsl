// La partida. iChannel0 = este mismo buffer, iChannel1 = teclado. Todo va por tiempo.

const int LEFT = 37, RIGHT = 39, UP = 38, DOWN = 40, SPACE = 32, KEY_A = 65, KEY_D = 68, KEY_P = 80, KEY_R = 82;
bool held(int key) { return texelFetch(iChannel1, ivec2(key, 0), 0).x > 0.5; }
bool pressed(int key) { return texelFetch(iChannel1, ivec2(key, 1), 0).x > 0.5; }

float dt, wide;

// ------------------------------------------------------------------ choques
// Dos cosas chocan si en este paso llegan a estar a menos de r, por más rápido que vayan.
bool meet(vec4 a, vec4 b, float r)
{
    vec2 d = a.xy - b.xy, v = (a.zw - b.zw) * dt;
    float t = clamp(-dot(d, v) / max(dot(v, v), 1e-6), 0.0, 1.0);
    d += v * t;
    return dot(d, d) < r * r;
}

float bulk(int kind) { return kind == 3 ? 0.95 : 0.78; }
bool alive(vec4 shape) { return int(shape.z) != GONE; }

// Cuántos tiros le pegan a la criatura i en este cuadro.
int hitsOn(int i, vec4 p, vec4 s)
{
    if (!alive(s) || p.y > surface - 0.4) return 0;
    int n = 0;
    for (int j = SHOTS; j < SHOTS + MINE; j++) if (SHAPE(j).x > 0.5 && meet(PLACE(j), p, bulk(kindOf(i)))) n++;
    return n;
}

bool dies(int i, vec4 p, vec4 s) { int n = hitsOn(i, p, s); return n > 0 && float(n) + s.y >= (kindOf(i) == 3 ? 3.0 : kindOf(i) == 2 ? 2.0 : 1.0); }

vec4 ship(Game g) { return vec4(g.x, FLOOR_Y, g.vx, 0.0); }

// ------------------------------------------------------------------ piloto
// Elige a dónde ir: abajo de una presa, y lejos de lo que está por caerle encima.
float steer(Game g)
{
    float aim = 0.0, best = 1e9;
    for (int i = 0; i < FOES; i++) {
        vec4 s = SHAPE(i), p = PLACE(i);
        if (!alive(s) || p.y > surface - 1.0 || p.y < 3.5) continue;
        float reach = (p.y - FLOOR_Y) / 27.0, x = p.x + p.z * reach;
        float cost = abs(x - g.x) + 0.35 * p.y + 4.0 * hash(vec2(i, floor(g.clock * 0.7)));
        if (cost < best && abs(x) < wide - 0.8) { best = cost; aim = x; }
    }
    float goal = g.x, low = 1e9;
    for (int k = -9; k <= 9; k++) {
        float x = g.x + float(k) * 0.55;
        if (abs(x) > wide - 0.9) continue;
        float cost = abs(x - aim) + 0.12 * abs(float(k));
        for (int i = 0; i < BOLTS + THEIRS; i++) {
            if (i == SHOTS) i = BOLTS;
            vec4 s = SHAPE(i), p = PLACE(i);
            bool foe = i < FOES;
            if (foe ? (!alive(s) || int(s.z) != DIVING) : s.x < 0.5) continue;
            if (p.w > -0.5 || p.y < FLOOR_Y - 0.6) continue;
            float t = (p.y - FLOOR_Y) / -p.w;
            if (t > 0.9) continue;
            float d = abs(p.x + p.z * t - x) - (foe ? 1.5 : 0.75);
            cost += 14.0 * exp(-max(d, 0.0) * 2.4) * (1.1 - t);
        }
        if (cost < low) { low = cost; goal = x; }
    }
    return clamp((goal - g.x) * 5.0, -1.0, 1.0);
}

// ------------------------------------------------------------------ partida
Game fresh(float seed, bool demo)
{
    Game g;
    g.phase = PLAY; g.timer = 0.0; g.clock = 0.0; g.dt = 0.0;
    g.x = 0.0; g.vx = 0.0; g.cool = 0.0; g.lives = 3; g.safe = 2.0; g.points = 0; g.wave = 1; g.seed = seed;
    g.pilot = demo; g.demo = demo; g.paused = false; g.idle = 0.0;
    g.shake = 0.0; g.dive = 8.5; g.fire = 5.0; g.power = 0.0;
    g.diver = -1; g.shooter = -1; g.shots = 0; g.bolts = 0; g.streak = 0; g.gain = 0.0; g.gainAge = 9.0; g.gainAt = vec2(0); g.shot = false; g.lost = 20.0;
    return g;
}

int someFoe(Game g, float salt, bool low)
{
    int pick = -1;
    float best = -1.0;
    for (int i = 0; i < FOES; i++) {
        vec4 s = SHAPE(i);
        int what = int(s.z);
        if (what != RESTING && !(low && what == DIVING && PLACE(i).y > 6.0)) continue;
        float h = hash(vec2(float(i) + salt, g.clock)) + (what == DIVING ? 0.5 : 0.0);
        if (h > best) { best = h; pick = i; }
    }
    return pick;
}

Game advance(Game g)
{
    bool hit = pressed(LEFT) || pressed(RIGHT) || pressed(UP) || pressed(DOWN) || pressed(SPACE) || pressed(KEY_A) || pressed(KEY_D) || pressed(KEY_R);
    bool any = held(LEFT) || held(RIGHT) || held(SPACE) || held(KEY_A) || held(KEY_D);
    g.idle = any || hit ? 0.0 : g.idle + dt;
    if ((hit && g.demo) || pressed(KEY_R)) { Game n = fresh(g.seed + g.clock + 1.7, false); n.phase = RESET; return n; }
    // La pausa empieza en el cuadro que sigue: este ya lo está jugando todo el resto.
    bool frozen = g.paused;
    if (pressed(KEY_P) && !g.demo) g.paused = !g.paused;
    else if (hit) { g.pilot = false; g.paused = false; }
    if (frozen) { g.idle = 0.0; return g; }
    g.dt = dt;
    g.diver = -1; g.shooter = -1; g.shot = false;
    if (!g.pilot && g.idle > 25.0) g.pilot = true;

    // Con el reloj en 77 el cardumen entero vuelve a entrar; dura un cuadro.
    bool entering = g.timer > 70.0 || g.clock == 0.0;
    if (g.phase == PLAY) g.timer = 0.0;
    g.clock += dt; g.timer -= dt; g.gainAge += dt; g.lost += dt;
    g.shake *= exp(-dt * 6.0);
    g.safe = max(0.0, g.safe - dt);
    g.power = max(0.0, g.power - dt);
    if (g.phase == RESET) { g.phase = PLAY; g.timer = 77.0; return g; }
    if (g.phase == OVER) {
        if (g.timer <= 0.0 || (g.timer < 3.0 && pressed(SPACE))) { Game n = fresh(g.seed + g.clock + 2.3, !pressed(SPACE)); n.phase = RESET; return n; }
        return g;
    }

    // Moverse y tirar.
    float side = float(held(RIGHT) || held(KEY_D) || pressed(RIGHT) || pressed(KEY_D)) - float(held(LEFT) || held(KEY_A) || pressed(LEFT) || pressed(KEY_A));
    if (g.pilot) side = steer(g);
    g.vx += (side * 12.5 - g.vx) * (1.0 - exp(-dt * 13.0));
    g.x += g.vx * dt;
    if (abs(g.x) > wide - 0.8) { g.x = sign(g.x) * (wide - 0.8); g.vx = 0.0; }
    g.cool -= dt;
    if (g.cool <= 0.0 && (g.pilot ? g.phase == PLAY : held(SPACE) || pressed(SPACE))) {
        g.shot = true; g.shots = (g.shots + 3) % MINE; g.cool = g.power > 0.0 ? 0.17 : g.pilot ? 0.27 : 0.21;
    }

    // Lo que murió en este cuadro suma puntos.
    int left = 0;
    for (int i = 0; i < FOES; i++) {
        vec4 s = SHAPE(i), p = PLACE(i);
        if (!alive(s)) continue;
        left++;
        if (!dies(i, p, s)) continue;
        left--;
        int worth = (kindOf(i) == 3 ? 150 : kindOf(i) == 2 ? 80 : 50) * (int(s.z) == RESTING ? 1 : 2);
        g.points = min(g.points + worth, 999999);
        g.gain = float(worth); g.gainAge = 0.0; g.gainAt = p.xy;
        g.streak++;
        g.shake = max(g.shake, 0.10);
        // Cada doce seguidas, tiro triple por un rato.
        if (g.streak % 12 == 0) g.power = 7.0;
    }
    if (g.phase == PLAY && left == 0 && !entering) { g.phase = NEXT; g.timer = 2.4; }
    else if (g.phase == NEXT && g.timer <= 0.0) {
        g.wave++; g.phase = PLAY; g.dive = 8.0; g.fire = 5.0; g.safe = max(g.safe, 1.0);
        g.timer = 77.0;
    }

    // El cardumen: cada tanto una se tira y otra escupe luz.
    float rush = 1.0 + 0.16 * float(min(g.wave, 10) - 1) + 0.9 * (1.0 - float(left) / float(FOES));
    g.dive -= dt * rush; g.fire -= dt * rush;
    if (g.dive <= 0.0) { g.diver = someFoe(g, 3.0, false); g.dive = 1.5 + 1.3 * hash(g.clock); }
    if (g.fire <= 0.0) { g.shooter = someFoe(g, 9.0, true); g.bolts = (g.bolts + 1) % THEIRS; g.fire = 0.9 + 0.9 * hash(g.clock + 4.0); }

    // ¿Le pegaron?
    if (g.safe <= 0.0) {
        bool struck = false;
        vec4 me = ship(g); me.x -= g.vx * dt;
        for (int i = 0; i < FOES; i++) if (alive(SHAPE(i))) struck = struck || meet(PLACE(i), me, 1.15);
        for (int i = BOLTS; i < BOLTS + THEIRS; i++) if (SHAPE(i).x > 0.5) struck = struck || meet(PLACE(i), me, 0.72);
        if (struck) {
            g.lives--; g.safe = 2.8; g.shake = 0.7; g.streak = 0; g.power = 0.0; g.lost = 0.0;
            if (g.lives <= 0) { g.phase = OVER; g.timer = 5.0; g.safe = 9.0; }
        }
    }
    return g;
}

// ------------------------------------------------------------------ lo que se mueve
void foe(int i, Game g, inout vec4 p, inout vec4 s)
{
    int what = int(s.z);
    if (g.timer > 70.0 || (g.clock == 0.0)) { s = vec4(kindOf(i), 0.0, COMING, 0.0); p = vec4(coming(i, 0.0, g.clock, wide), 0, 0); return; }
    if (what == GONE) return;
    if (dies(i, p, s)) { s = vec4(0); p = vec4(0, -9, 0, 0); return; }
    s.y += float(hitsOn(i, p, s));
    vec2 slot = slotOf(i, g.clock + dt, wide), was = p.xy;
    s.w += dt;
    if (what == COMING) {
        p.xy = coming(i, s.w, g.clock + dt, wide);
        p.zw = (p.xy - was) / max(dt, 1e-3);
        if (s.w > comingWait(i) + comingFor(i)) { s.z = float(RESTING); s.w = 0.0; }
    } else if (what == RESTING) {
        p.xy = slot; p.zw = (slot - was) / max(dt, 1e-3);
        if (g.diver == i) { s.z = float(DIVING); s.w = 0.0; p.zw = vec2(p.x > g.x ? 7.0 : -7.0, 5.0); }
    } else if (what == DIVING) {
        // Primero un giro hacia arriba y después abajo, serpenteando hacia el submarino.
        float fast = 8.0 + 0.45 * float(min(g.wave, 9));
        vec2 to = vec2(clamp((g.x - p.x) * 1.1, -6.0, 6.0) + 4.5 * sin(s.w * 3.4 + float(i)), -fast);
        p.zw += (to - p.zw) * (1.0 - exp(-dt * 2.6));
        p.xy += p.zw * dt;
        p.x = clamp(p.x, -wide + 0.6, wide - 0.6);
        if (p.y < -2.8) { p = vec4(slot.x, surface + 2.0, 0, -3); s.z = float(BACK); s.w = 0.0; }
    } else {
        p.xy += (slot - p.xy) * (1.0 - exp(-dt * 2.8));
        p.zw = (p.xy - was) / max(dt, 1e-3);
        if (length(slot - p.xy) < 0.12) { s.z = float(RESTING); s.w = 0.0; }
    }
}

void shot(int i, Game g, inout vec4 p, inout vec4 s)
{
    int slot = i - SHOTS, set = slot - slot % 3, lane = slot % 3 - 1;
    if (g.shot && set == g.shots && (lane == 0 || g.power > 0.0)) {
        p = vec4(g.x + 0.32 * float(lane), FLOOR_Y + 0.9, 4.4 * float(lane), 27.0); s = vec4(1, 0, 0, hash(g.clock)); return;
    }
    if (s.x < 0.5) return;
    for (int j = 0; j < FOES; j++) {
        vec4 q = SHAPE(j);
        if (alive(q) && PLACE(j).y <= surface - 0.4 && meet(p, PLACE(j), bulk(kindOf(j)))) { s = vec4(0); p = vec4(0, -9, 0, 0); return; }
    }
    p.xy += p.zw * dt; s.y += dt;
    if (p.y > surface + 1.0) { s = vec4(0); p = vec4(0, -9, 0, 0); }
}

void bolt(int i, Game g, inout vec4 p, inout vec4 s)
{
    if (g.shooter >= 0 && g.bolts == i - BOLTS) {
        vec4 from = PLACE(g.shooter);
        vec2 to = normalize(vec2(g.x, FLOOR_Y) - from.xy);
        to = normalize(vec2(clamp(to.x, -0.55, 0.55), -1.0));
        p = vec4(from.xy, to * (6.4 + 0.35 * float(min(g.wave, 10)))); s = vec4(1, 0, kindOf(g.shooter), hash(g.clock)); return;
    }
    if (s.x < 0.5) return;
    p.xy += p.zw * dt; s.y += dt;
    if (p.y < -2.2 || (g.safe > 2.7 && g.lost < 0.1)) { s = vec4(0); p = vec4(0, -9, 0, 0); }
}

void burst(int i, Game g, inout vec4 p, inout vec4 s)
{
    int slot = i - FLASHES;
    if (slot == BURSTS - 1) {
        if (g.lost == 0.0) { p = vec4(g.x, FLOOR_Y, 0, 0); s = vec4(9, 0, 0, hash(g.clock)); return; }
    } else for (int j = slot; j < FOES; j += BURSTS - 1) {
        vec4 q = PLACE(j), z = SHAPE(j);
        if (alive(z) && dies(j, q, z)) { p = vec4(q.xy, q.zw * 0.25); s = vec4(kindOf(j), 0, 0, hash(vec2(j, g.clock))); return; }
    }
    if (s.x < 0.5) return;
    s.y += dt; p.xy += p.zw * dt * exp(-3.0 * s.y);
    if (s.y > 1.6) { s = vec4(0); p = vec4(0, -9, 0, 0); }
}

// Hasta 12 cosas por baldosa.
vec4 tile(ivec2 t, Game g)
{
    vec2 from = vec2(t.x / 3 - 16, t.y - DEEP);
    int skip = 4 * (t.x % 3), found = 0;
    vec4 o = vec4(0);
    for (int i = 0; i < THINGS; i++) {
        vec4 s = SHAPE(i);
        if (s.x < 0.5) continue;
        vec4 p = PLACE(i);
        float reach = (i < FOES ? 2.1 : i < BOLTS ? 1.0 : i < FLASHES ? 0.95 : s.x > 8.5 ? 6.0 : 1.2 + 2.4 * (1.0 - exp(-4.0 * s.y)));
        vec2 a = p.xy, b = p.xy + p.zw * dt;
        if (i < FOES && !g.paused) {
            // Las que llegan o vuelven no van derecho, y las que bajan aceleran: hay que saber dónde van a estar.
            int what = int(s.z);
            if (what == COMING) b = coming(i, s.w + dt, g.clock + dt, wide);
            else if (what != DIVING) b = mix(p.xy, slotOf(i, g.clock + dt, wide), what == BACK ? 1.0 - exp(-dt * 2.8) : 1.0);
            else reach += 40.0 * dt * dt;
        }
        vec2 d = max(max(min(a, b) - from - 1.0, from - max(a, b)), 0.0);
        if (dot(d, d) > reach * reach) continue;
        if (found >= skip && found < skip + 4) o[found - skip] = float(i + 1);
        if (++found >= skip + 4) break;
    }
    return o;
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    ivec2 t = ivec2(fragCoord);
    fragColor = vec4(0);
    if (t.x >= 96 || t.y >= TILES.y + 36) return;
    dt = clamp(iTimeDelta, 0.0, 0.1);
    wide = halfWide(iResolution.xy);
    surface = surfaceOf(iResolution.xy);
    if (T(ivec2(0)).x != MAGIC || T(ivec2(4, 0)).xy != iResolution.xy) {
        if (t.y == 0 && t.x < 8) fragColor = saveGame(fresh(floor(mod(iDate.w * 7.0, 997.0)), true), t.x, iResolution.xy);
        return;
    }
    Game g = loadGame(iChannel0);
    if (t.y == 0) { if (t.x < 8) fragColor = saveGame(advance(g), t.x, iResolution.xy); return; }
    if (t.y >= TILES.y) { fragColor = tile(t - TILES, g); return; }
    if (t.x >= 64 || t.y > 4) return;
    int i = t.x + 64 * ((t.y - 1) >> 1);
    if (i >= THINGS || g.phase == RESET) return;
    vec4 p = PLACE(i), s = SHAPE(i);
    if (!g.paused) {
        if (i < FOES) foe(i, g, p, s);
        else if (i < BOLTS) shot(i, g, p, s);
        else if (i < FLASHES) bolt(i, g, p, s);
        else burst(i, g, p, s);
    }
    fragColor = ((t.y - 1) & 1) == 0 ? p : s;
}
