// La partida. iChannel0 = este mismo buffer, iChannel1 = teclado. Todo va por tiempo.

const int LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, SPACE = 32, KEY_A = 65, KEY_D = 68, KEY_P = 80, KEY_R = 82, KEY_W = 87;
bool held(int key) { return texelFetch(iChannel1, ivec2(key, 0), 0).x > 0.5; }
bool pressed(int key) { return texelFetch(iChannel1, ivec2(key, 1), 0).x > 0.5; }

float dt, wall;

// ------------------------------------------------------------------ vidrios
// Los golpes del cuadro anterior ya cuentan aunque el vidrio todavía no los haya anotado.
float strokes(int i)
{
    float n = 0.0;
    for (int b = 0; b < BALLS; b++) {
        vec4 h = T(ivec2(3 * b + 2, 1));
        for (int k = 0; k < 4; k++) if (int(h[k]) == i + 1) n += 1.0;
    }
    return n;
}
float left1(int i) { return T(PANES + ivec2(i % COLS, i / COLS)).x - strokes(i); }

// ------------------------------------------------------------------ bolitas
struct Ball { vec2 p, v; float on, age; vec4 hits; };

Ball loadBall(int b)
{
    vec4 q = T(ivec2(3 * b, 1)), s = T(ivec2(3 * b + 1, 1));
    return Ball(q.xy, q.zw, s.x, s.y, vec4(0));
}

// Avanza de a pasos cortos, así no se saltea ningún vidrio por rápido que vaya.
Ball roll(Ball a, Game g, float paddle, float half1)
{
    if (a.on < 0.5) return a;
    a.age += dt;
    float far = length(a.v) * dt;
    int n = int(ceil(far / 0.13)), hits = 0;
    float h = dt / float(max(n, 1));
    vec2 size = paneSize(wall), corner = vec2(-wall + 0.7, LOW);
    for (int i = 0; i < n && i < 24; i++) {
        vec2 was = a.p;
        a.p += a.v * h;
        if (abs(a.p.x) > wall - 0.35 - BALL) { a.p.x = sign(a.p.x) * (wall - 0.35 - BALL); a.v.x = -sign(a.p.x) * abs(a.v.x); }
        if (a.p.y > 17.0 - BALL) { a.p.y = 17.0 - BALL; a.v.y = -abs(a.v.y); }
        // La paleta: dónde le pega decide para dónde sale.
        if (a.v.y < 0.0 && a.p.y < PADDLE_Y + 0.22 + BALL && was.y > PADDLE_Y - 0.25 && abs(a.p.x - paddle) < half1 + BALL) {
            float s = clamp((a.p.x - paddle) / half1, -1.0, 1.0), fast = length(a.v);
            float angle = s * 1.02 + 0.05 * (hash(a.age) - 0.5);
            a.v = vec2(sin(angle), cos(angle)) * min(max(fast * 1.012, g.pace), 19.0);
            a.p.y = PADDLE_Y + 0.22 + BALL;
        }
        // Los vidrios que toca.
        if (a.p.y < LOW - BALL || a.p.y > HIGH + BALL || hits >= 4) continue;
        ivec2 c = ivec2(floor((a.p - corner) / size));
        float near = BALL * BALL;
        int pick = -1;
        vec2 push = vec2(0);
        for (int k = 0; k < 9; k++) {
            ivec2 q = c + ivec2(k % 3 - 1, k / 3 - 1);
            if (q.x < 0 || q.y < 0 || q.x >= COLS || q.y >= ROWS) continue;
            int id = q.y * COLS + q.x;
            vec2 low = corner + vec2(q) * size, d = a.p - clamp(a.p, low, low + size);
            if (dot(d, d) >= near) continue;
            float mine = 0.0;
            for (int m = 0; m < 4; m++) if (int(a.hits[m]) == id + 1) mine += 1.0;
            if (left1(id) - mine < 0.5) continue;
            near = dot(d, d); pick = id; push = d;
        }
        if (pick < 0) continue;
        a.hits[hits++] = float(pick + 1);
        vec2 low = corner + vec2(pick % COLS, pick / COLS) * size, mid = low + 0.5 * size, o = (was - mid) / size;
        bool side = abs(o.x) - 0.5 > (abs(o.y) - 0.5) * size.y / size.x && abs(o.x) > 0.5;
        if (side) a.v.x = sign(o.x) * abs(a.v.x); else a.v.y = (o.y > 0.0 ? 1.0 : -1.0) * abs(a.v.y);
        a.p = was;
        // Nunca del todo horizontal, para que vuelva.
        if (abs(a.v.y) < 2.2) a.v.y = (a.v.y < 0.0 ? -1.0 : 1.0) * 2.2;
    }
    if (a.p.y < -1.0) a.on = 0.0;
    return a;
}

Ball ball(int b, Game g)
{
    Ball a = loadBall(b);
    float half1 = paddleHalf(g, wall);
    if (g.phase == RESET || g.phase == CLEAR || g.phase == OVER) { a.on = 0.0; return a; }
    if (g.phase == SERVE) {
        bool first = b == 0;
        a = Ball(vec2(g.x + g.vx * dt + g.serveX, PADDLE_Y + 0.22 + BALL), vec2(0), first ? 1.0 : 0.0, 0.0, vec4(0));
        // La señal de largada es bounce = -1.
        if (first && g.bounce < -0.5) { float s = g.serveX * 0.35 + 0.25 * (hash(g.clock) - 0.5); a.v = vec2(sin(s), cos(s)) * g.pace; }
        return a;
    }
    // El premio de tres: las que faltan salen de la primera que esté en juego.
    if (g.give == THREE && a.on < 0.5) {
        for (int k = 0; k < BALLS; k++) {
            Ball o = loadBall(k);
            if (o.on < 0.5) continue;
            float s = (float(b) - float(k)) * 0.42;
            a = Ball(o.p, spin(s) * o.v, 1.0, 0.0, vec4(0));
            if (abs(a.v.y) < 2.2) a.v.y = a.v.y < 0.0 ? -2.2 : 2.2;
            break;
        }
    }
    return roll(a, g, g.x + g.vx * dt, half1);
}

// ------------------------------------------------------------------ partida
Game fresh(float seed, bool demo)
{
    Game g;
    g.phase = RESET; g.timer = 0.0; g.clock = 0.0; g.dt = 0.0;
    g.x = 0.0; g.vx = 0.0; g.wide = 0.0; g.lives = 3; g.points = 0; g.seed = seed;
    // La de muestra empieza por cualquiera de las cuatro ventanas.
    g.level = demo ? 1 + int(hash(seed) * 3.99) : 1; g.shake = 0.0;
    g.pilot = demo; g.demo = demo; g.paused = false; g.idle = 0.0;
    g.broken = 0; g.streak = 0; g.aim = 0.0; g.serveX = 0.3; g.pace = 12.5; g.lost = 9.0; g.give = 0; g.bounce = 9.0;
    g.gainAt = vec2(0); g.gainAge = 9.0; g.gain = 0;
    return g;
}

// A dónde va a caer la bolita más urgente, contando los rebotes en las paredes.
float forecast(Game g, out bool coming)
{
    float best = 1e9, x = g.x;
    coming = false;
    for (int b = 0; b < BALLS; b++) {
        Ball a = loadBall(b);
        if (a.on < 0.5) continue;
        float t = a.v.y < -0.1 ? (a.p.y - PADDLE_Y - 0.4) / -a.v.y : (30.0 - a.p.y) / max(a.v.y, 1.0) + 0.6;
        if (t < 0.0 || t > best) continue;
        best = t;
        float room = 2.0 * (wall - 0.35 - BALL), at = a.p.x + (a.v.y < -0.1 ? a.v.x * t : 0.0) + 0.5 * room;
        at = mod(at, 2.0 * room);
        x = (at > room ? 2.0 * room - at : at) - 0.5 * room;
        coming = a.v.y < 0.0;
    }
    // Si no hay apuro, a buscar el premio.
    if (best > 0.7) for (int i = 0; i < GIFTS; i++) { vec4 q = T(ivec2(i, 2)); if (q.z > 0.5 && q.y > PADDLE_Y) { x = q.x; coming = false; break; } }
    return x;
}

Game advance(Game g)
{
    bool hit = pressed(LEFT) || pressed(RIGHT) || pressed(UP) || pressed(SPACE) || pressed(KEY_A) || pressed(KEY_D) || pressed(KEY_W) || pressed(KEY_R);
    bool any = held(LEFT) || held(RIGHT) || held(KEY_A) || held(KEY_D);
    g.idle = any || hit ? 0.0 : g.idle + dt;
    g.dt = dt;
    g.give = 0;
    if ((hit && g.demo) || pressed(KEY_R)) return fresh(g.seed + g.clock + 1.7, false);
    // La pausa empieza en el cuadro que sigue: este ya lo está jugando todo el resto.
    bool frozen = g.paused;
    if (pressed(KEY_P) && !g.demo) g.paused = !g.paused;
    else if (hit) { g.pilot = false; g.paused = false; }
    if (frozen) { g.idle = 0.0; return g; }
    if (!g.pilot && g.idle > 25.0) g.pilot = true;

    g.clock += dt; g.timer += dt; g.gainAge += dt; g.lost += dt;
    g.shake *= exp(-dt * 7.0);
    g.wide = max(0.0, g.wide - dt);
    if (g.phase == RESET) { g.phase = SERVE; g.timer = 0.0; return g; }

    // La paleta.
    float half1 = paddleHalf(g, wall), side = float(held(RIGHT) || held(KEY_D) || pressed(RIGHT) || pressed(KEY_D)) - float(held(LEFT) || held(KEY_A) || pressed(LEFT) || pressed(KEY_A));
    if (g.pilot) {
        bool coming;
        float x = forecast(g, coming);
        // Le pega con la parte de la paleta que manda la bolita hacia el vidrio elegido.
        if (coming) {
            vec2 d = paneCenter(int(max(g.aim, 0.0)), wall) - vec2(x, PADDLE_Y);
            x -= half1 * (g.aim < 0.0 ? 1.0 + 2.0 * g.aim : clamp(atan(d.x, d.y) / 1.02, -0.97, 0.97));
        }
        side = clamp((x - g.x) * 2.2, -1.0, 1.0);
    }
    g.vx += (side * 21.0 - g.vx) * (1.0 - exp(-dt * 16.0));
    g.x += g.vx * dt;
    float edge = wall - 0.35 - half1;
    if (abs(g.x) > edge) { g.x = sign(g.x) * edge; g.vx = 0.0; }

    if (g.phase == SERVE) {
        bool go = g.pilot ? g.timer > 1.3 : (pressed(SPACE) || pressed(UP) || pressed(KEY_W)) && g.timer > 0.15;
        if (g.bounce < -0.5) { g.phase = PLAY; g.bounce = 0.0; }
        else if (go) g.bounce = -1.0; else g.bounce = 9.0;
        return g;
    }
    if (g.phase == OVER) {
        if (g.timer > 4.5 || (g.timer > 0.8 && pressed(SPACE))) return fresh(g.seed + g.clock + 2.3, !pressed(SPACE));
        return g;
    }
    if (g.phase == CLEAR) {
        if (g.timer > 2.6) { g.phase = SERVE; g.timer = 0.0; g.level++; g.broken = 0; g.pace = min(12.0 + 0.6 * float(g.level), 16.0); g.bounce = 9.0; g.wide = 0.0; }
        return g;
    }

    g.bounce += dt;
    g.pace = min(g.pace + 0.035 * dt, 18.0);
    // Lo que se rompió en el cuadro anterior.
    for (int b = 0; b < BALLS; b++) {
        vec4 h = T(ivec2(3 * b + 2, 1));
        for (int k = 0; k < 4; k++) {
            int id = int(h[k]) - 1;
            if (id < 0) continue;
            g.shake = max(g.shake, 0.045);
            if (left1(id) > 0.5) { g.points += 5; continue; }
            g.broken++; g.streak++;
            g.gain = 10 * min(1 + g.streak / 6, 8);
            g.points = min(g.points + g.gain, 999999);
            g.gainAt = paneCenter(id, wall); g.gainAge = 0.0;
        }
        // Al volver a la paleta se corta la racha, y el piloto elige otra dirección.
        vec4 q = T(ivec2(3 * b, 1));
        if (T(ivec2(3 * b + 1, 1)).x > 0.5 && q.w > 0.0 && q.y < PADDLE_Y + 0.9 && g.bounce > 0.25) {
            g.bounce = 0.0; g.streak = 0;
            g.aim = -0.02 - 0.96 * hash(g.clock);
            // Casi siempre apunta a un vidrio que queda, el primero desde uno al azar.
            int from = int(hash(g.clock + 3.0) * float(COLS * ROWS));
            if (hash(g.clock + 7.0) < 0.88) for (int n = 0; n < COLS * ROWS; n++) {
                int id = (from + n * 5) % (COLS * ROWS);
                if (left1(id) < 0.5) continue;
                g.aim = float(id);
                break;
            }
        }
    }
    for (int i = 0; i < GIFTS; i++) {
        vec4 q = T(ivec2(i, 2));
        if (q.z < 0.5 || q.y > PADDLE_Y + 0.55 || q.y < PADDLE_Y - 0.6 || abs(q.x - g.x) > half1 + 0.4) continue;
        if (int(q.z) == THREE) g.give = THREE; else g.wide = 14.0;
        g.points += 25;
    }

    bool some = false;
    for (int b = 0; b < BALLS; b++) some = some || T(ivec2(3 * b + 1, 1)).x > 0.5;
    if (g.broken >= COLS * ROWS) { g.phase = CLEAR; g.timer = 0.0; g.points += 500; g.shake = 0.25; }
    else if (!some && g.give == 0) {
        g.lives--; g.lost = 0.0; g.shake = 0.35; g.streak = 0; g.timer = 0.0; g.wide = 0.0; g.bounce = 9.0;
        g.serveX = hash(g.clock) > 0.5 ? 0.35 : -0.35;
        g.phase = g.lives <= 0 ? OVER : SERVE;
    }
    return g;
}

// ------------------------------------------------------------------ lo demás
vec4 pane(int i, Game g)
{
    vec4 v = T(PANES + ivec2(i % COLS, i / COLS));
    if (g.phase == RESET) return vec4(strength(i, g.level), 9, 0, 0);
    if (g.phase == CLEAR) return g.timer + dt * 2.0 > 2.6 ? vec4(strength(i, g.level + 1), 9, 0, 0) : vec4(0, v.y + g.dt, 0, 0);
    float n = strokes(i);
    v.y += g.dt;
    if (n > 0.0) { v.x = max(0.0, v.x - n); v.y = 0.0; }
    return v;
}

// El vidrio roto número n de este cuadro, o -1.
int breaking(int n)
{
    for (int b = 0; b < BALLS; b++) {
        vec4 h = T(ivec2(3 * b + 2, 1));
        for (int k = 0; k < 4; k++) {
            int id = int(h[k]) - 1;
            if (id < 0 || left1(id) > 0.5) continue;
            if (n-- == 0) return id;
        }
    }
    return -1;
}

vec4 broken(int i, Game g)
{
    // Una vuelta de dieciséis lugares: cada rotura usa el que sigue.
    vec4 v = T(ivec2(i, 3));
    if (g.phase == RESET) return vec4(0, 0, 9, 0);
    for (int n = 0; n < 4; n++) if ((g.broken + n) % BREAKS == i) { int id = breaking(n); if (id >= 0 && g.phase == PLAY) return vec4(paneCenter(id, wall), 0.0, hash(vec2(id, g.clock))); }
    v.z = min(v.z + g.dt, 9.0);
    return v;
}

vec4 gift(int i, Game g)
{
    vec4 v = T(ivec2(i, 2));
    if (g.phase != PLAY) return vec4(0);
    if (v.z > 0.5) {
        // La misma cuenta que hace la partida para anotarlo, con el mismo lugar.
        bool taken = v.y < PADDLE_Y + 0.55 && v.y > PADDLE_Y - 0.6 && abs(v.x - g.x) < paddleHalf(g, wall) + 0.4;
        v.y -= 4.2 * g.dt; v.w += g.dt;
        return v.y < -1.0 || taken ? vec4(0) : v;
    }
    int id = breaking(0);
    if (id >= 0 && g.broken % GIFTS == i) {
        float h = hash(vec2(float(id) + 0.5, g.seed + float(g.broken)));
        if (h < 0.11) return vec4(paneCenter(id, wall), h < 0.065 ? THREE : WIDE, 0.0);
    }
    return vec4(0);
}

vec4 tile(ivec2 t)
{
    vec2 from = vec2(t.x / 3 - 16, t.y);
    int skip = 4 * (t.x % 3), found = 0;
    vec4 o = vec4(0);
    for (int b = 0; b < BREAKS; b++) {
        vec4 q = T(ivec2(b, 3));
        if (q.z > 2.0) continue;
        for (int n = 0; n < SHARDS; n++) {
            vec2 p = shardAt(n, q, wall), d = max(abs(p - from - 0.5) - 0.5, 0.0);
            if (dot(d, d) > 0.36) continue;
            if (found >= skip && found < skip + 4) o[found - skip] = float(b * SHARDS + n + 1);
            if (++found >= skip + 4) return o;
        }
    }
    return o;
}

// Cada punto del aire junta el color de los vidrios que tiene en la dirección del sol.
vec4 beam(ivec2 t, Game g)
{
    vec2 p = vec2((float(t.x) + 0.5) / LIGHT_SIZE.x * 2.0 * wall - wall, (float(t.y) + 0.5) / LIGHT_SIZE.y * LOW);
    vec3 sum = vec3(0);
    vec2 size = paneSize(wall);
    for (int r = 0; r < ROWS; r++) for (int k = -1; k <= 1; k++) {
        float y = LOW + (float(r) + 0.5) * size.y, x = p.x - (y - p.y) * 0.34 + float(k) * (0.35 + 0.05 * (y - p.y));
        int c = int(floor((x + wall - 0.7) / size.x));
        if (c < 0 || c >= COLS) continue;
        vec4 v = T(PANES + ivec2(c, r));
        float line;
        sum += v.x < 0.5 ? vec3(1.0, 0.88, 0.66) * 0.75 : picture(toPicture(vec2(x, y), wall), g.level, line) * 0.62;
    }
    sum /= float(ROWS * 3);
    vec3 old = T(LIGHT + t).rgb;
    return vec4(mix(sum, old, exp(-g.dt * 5.0)), 1);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    ivec2 t = ivec2(fragCoord);
    fragColor = vec4(0);
    if (t.x >= 96 || t.y >= 64) return;
    dt = clamp(iTimeDelta, 0.0, 0.1);
    wall = halfWide(iResolution.xy);
    if (T(ivec2(0)).x != MAGIC || T(ivec2(4, 0)).xy != iResolution.xy) {
        if (t.y == 0 && t.x < 8) fragColor = saveGame(fresh(floor(mod(iDate.w * 7.0, 997.0)), true), t.x, iResolution.xy);
        return;
    }
    Game g = loadGame(iChannel0);
    if (t.y == 0) { if (t.x < 8) fragColor = saveGame(advance(g), t.x, iResolution.xy); return; }
    if (g.paused) { fragColor = T(t); return; }
    if (t.y == 1) {
        if (t.x >= 3 * BALLS) return;
        Ball a = ball(t.x / 3, g);
        fragColor = t.x % 3 == 0 ? vec4(a.p, a.v) : t.x % 3 == 1 ? vec4(a.on, a.age, 0, 0) : a.hits;
    }
    else if (t.y == 2) { if (t.x < GIFTS) fragColor = gift(t.x, g); }
    else if (t.y == 3) { if (t.x < BREAKS) fragColor = broken(t.x, g); }
    else if (t.y < PANES.y + ROWS) { if (t.x < COLS) fragColor = pane((t.y - PANES.y) * COLS + t.x, g); }
    else if (t.y >= LIGHT.y) { if (t.x < 64) fragColor = beam(t - LIGHT, g); }
    else if (t.y >= TILES.y && t.y < TILES.y + 18) fragColor = tile(t - TILES);
}
