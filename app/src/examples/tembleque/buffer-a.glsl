// La partida, la física de las gelatinas y las gotas. iChannel0 = este mismo buffer, iChannel1 = teclado.
//
// Todo va por tiempo: con pocos cuadros por segundo cada paso es más largo, no más lento.

const int LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, SPACE = 32;
const int KEY_A = 65, KEY_D = 68, KEY_P = 80, KEY_R = 82, KEY_S = 83, KEY_W = 87, KEY_X = 88, KEY_Z = 90;

bool held(int key) { return texelFetch(iChannel1, ivec2(key, 0), 0).x > 0.5; }
bool pressed(int key) { return texelFetch(iChannel1, ivec2(key, 1), 0).x > 0.5; }

// ------------------------------------------------------------------ tablero
bool solid(ivec2 c)
{
    if (c.x < 0 || c.x >= COLS || c.y < 0) return true;
    return c.y < STORE && T(CELLS + c).x > 0.5;
}

bool fits(int kind, int turn, ivec2 at)
{
    for (int i = 0; i < cellCount(kind); i++)
        if (solid(cellAt(kind, turn, i, at))) return false;
    return true;
}

ivec2 landing(int kind, int turn, ivec2 at)
{
    for (int i = 0; i < STORE + 2; i++) {
        if (!fits(kind, turn, at - ivec2(0, 2))) break;
        at.y -= 2;
    }
    return at;
}

ivec2 entrance(int kind) { return kind <= 2 ? ivec2(kind == 1 ? 9 : 7, 2 * ROWS - 1) : ivec2(8, 2 * ROWS - 2); }

// ------------------------------------------------------------------ partida
int draw(inout Game g)
{
    if (g.bag == 0) g.bag = 511;
    int left = 0;
    for (int i = 0; i < 9; i++) left += (g.bag >> i) & 1;
    int pick = int(hash(g.seed + float(g.count) * 1.618 + float(g.bag) * 0.137) * float(left));
    for (int i = 0; i < 9; i++) {
        if (((g.bag >> i) & 1) == 0) continue;
        if (pick-- == 0) { g.bag &= ~(1 << i); return i + 1; }
    }
    return 1;
}

Game freshGame(float seed, bool demo)
{
    Game g;
    g.phase = SPAWN; g.timer = 0.5; g.clock = 0.0; g.dt = 0.0;
    g.kind = 1; g.turn = 0; g.at = ivec2(8, 30); g.part = 0.0; g.still = 0.0; g.speed = 0.0; g.nudges = 0;
    g.lag = vec2(0); g.spin = 0.0; g.event = 0;
    g.bag = 0; g.count = 0; g.seed = seed; g.next = draw(g);
    g.points = 0; g.lines = 0; g.level = 1; g.combo = 0;
    g.pilot = demo; g.demo = demo; g.paused = false; g.idle = 0.0;
    g.hold = 0.0; g.side = 0; g.wait = 0.0; g.floorAt = 0;
    g.plan = ivec2(0); g.planned = false; g.think = 0.0;
    g.rowsLow = 0; g.rowsHigh = 0; g.cleared = 0; g.blast = 9.0;
    g.gain = 0; g.gainAge = 9.0; g.shake = 0.0; g.blastAt = 0.0;
    g.streak = 0; g.streakAge = 9.0; g.streakTop = 0; g.streakKind = 1;
    return g;
}

bool shift(inout Game g, int side)
{
    ivec2 to = g.at + ivec2(2 * side, 0);
    if (!fits(g.kind, g.turn, to)) return false;
    g.at = to;
    g.lag.x -= float(side);
    if (g.nudges < 14) { g.still = 0.0; g.nudges++; }
    return true;
}

bool rotate(inout Game g, int way)
{
    int turn = (g.turn + way) & 3;
    for (int i = 0; i < 8; i++) {
        ivec2 kick = i == 0 ? ivec2(0) : i == 1 ? ivec2(-2, 0) : i == 2 ? ivec2(2, 0) : i == 3 ? ivec2(0, 2)
                   : i == 4 ? ivec2(-2, 2) : i == 5 ? ivec2(2, 2) : i == 6 ? ivec2(-4, 0) : ivec2(4, 0);
        if (!fits(g.kind, turn, g.at + kick)) continue;
        g.at += kick; g.turn = turn;
        g.lag -= vec2(kick) * 0.5;
        g.spin += float(way) * 1.5707963;
        if (g.nudges < 14) { g.still = 0.0; g.nudges++; }
        return true;
    }
    return false;
}

void slam(inout Game g)
{
    ivec2 to = landing(g.kind, g.turn, g.at);
    g.streak = (g.at.y - to.y) / 2;
    g.points += 2 * g.streak;
    g.streakTop = g.at.y; g.streakAge = 0.0; g.streakKind = g.kind;
    g.at = to; g.part = 0.0; g.lag = vec2(0); g.spin = 0.0;
    g.shake = max(g.shake, 0.10 + 0.018 * float(g.streak));
    g.event = 2; g.phase = LOCK;
}

void play(inout Game g, float dt)
{
    float speed = min(1.1 * pow(1.27, float(g.level - 1)), 24.0);
    if (g.pilot) {
        // El piloto espera, gira y corre de a un paso, y recién ahí la suelta.
        speed = g.demo ? min(speed, 3.2) : speed;
        g.think += dt;
        if (!g.planned && g.think > 0.05) {
            float best = -1e8;
            for (int y = 0; y < 4; y++) for (int x = 0; x < 12; x++) {
                vec4 p = T(PLANS + ivec2(x, y));
                if (int(p.y) == g.count && p.x > best) { best = p.x; g.plan = ivec2(p.z, y); g.planned = true; }
            }
            g.think = 0.0;
        }
        float pace = g.demo ? 0.13 : 0.07;
        for (int i = 0; i < 2; i++) {
            if (!g.planned || g.think < (g.demo ? 0.30 : 0.10) + pace) break;
            if (g.turn != g.plan.y) { rotate(g, ((g.plan.y - g.turn) & 3) == 3 ? -1 : 1); g.think -= pace; }
            else if (g.at.x != g.plan.x) { if (!shift(g, g.plan.x > g.at.x ? 1 : -1)) g.plan.x = g.at.x; g.think -= pace; }
            else { if (g.think > 0.55 && g.at.y < 2 * ROWS - 4) { if (hash(g.seed + float(g.count)) > 0.35) { slam(g); return; } speed = 15.0; } break; }
        }
    } else {
        int side = int(held(RIGHT) || held(KEY_D)) - int(held(LEFT) || held(KEY_A));
        bool right = pressed(RIGHT) || pressed(KEY_D), left = pressed(LEFT) || pressed(KEY_A);
        if (right) { shift(g, 1); g.hold = 0.0; }
        if (left) { shift(g, -1); g.hold = 0.0; }
        // Con la tecla apretada repite después de un momento.
        if (side != 0 && side == g.side && !right && !left) {
            g.hold += dt;
            for (int i = 0; i < 4 && g.hold > 0.17; i++) { g.hold -= 0.045; if (!shift(g, side)) g.hold = min(g.hold, 0.17); }
        } else if (side != g.side) g.hold = 0.0;
        g.side = side;
        if (pressed(UP) || pressed(KEY_X) || pressed(KEY_W)) rotate(g, 1);
        if (pressed(KEY_Z)) rotate(g, -1);
        if (pressed(SPACE)) { slam(g); return; }
        if (held(DOWN) || held(KEY_S) || pressed(DOWN) || pressed(KEY_S)) speed = max(speed, 19.0);
    }

    g.speed = speed;
    g.part += speed * dt;
    int before = g.at.y;
    for (int i = 0; i < STORE && g.part >= 1.0; i++) {
        if (!fits(g.kind, g.turn, g.at - ivec2(0, 2))) break;
        g.at.y -= 2; g.part -= 1.0;
        if (speed > 14.0) g.points += 1;
    }
    if (g.at.y < before) { g.still = 0.0; g.nudges = 0; }
    if (!fits(g.kind, g.turn, g.at - ivec2(0, 2))) {
        g.part = 0.0;
        g.still += dt;
        if (g.still > LOCK_TIME || (g.pilot && speed > 14.0 && g.still > 0.06)) { g.phase = LOCK; g.event = 0; }
    }
    g.floorAt = landing(g.kind, g.turn, g.at).y;
}

Game advance(Game g)
{
    float dt = clamp(iTimeDelta, 0.0, 0.1);
    int last = g.phase;

    // Cualquier tecla del juego toma el control. Si la partida era de muestra, empieza una nueva.
    bool any = false;
    any = any || held(LEFT) || held(RIGHT) || held(UP) || held(DOWN) || held(SPACE);
    any = any || held(KEY_A) || held(KEY_D) || held(KEY_W) || held(KEY_S) || held(KEY_X) || held(KEY_Z);
    bool hit = pressed(LEFT) || pressed(RIGHT) || pressed(UP) || pressed(DOWN) || pressed(SPACE) || pressed(KEY_R);
    hit = hit || pressed(KEY_A) || pressed(KEY_D) || pressed(KEY_W) || pressed(KEY_S) || pressed(KEY_X) || pressed(KEY_Z);
    g.idle = any || hit ? 0.0 : g.idle + dt;
    if (hit && g.demo) { Game n = freshGame(g.seed + 3.7 + g.clock, false); n.phase = RESET; return n; }
    if (hit && g.pilot) { g.pilot = false; return g; }
    if (pressed(KEY_R) && !g.demo) { Game n = freshGame(g.seed + 5.1 + g.clock, false); n.phase = RESET; return n; }
    // La pausa empieza en el cuadro que sigue: este ya lo está jugando todo el resto.
    bool frozen = g.paused;
    if (pressed(KEY_P) && !g.demo) g.paused = !g.paused;
    else if (hit) g.paused = false;
    if (frozen) { g.idle = 0.0; return g; }
    g.event = 0;
    g.dt = dt;
    if (!g.pilot && g.idle > 25.0 && g.phase != FINISH) { g.pilot = true; g.planned = false; g.think = 0.0; }

    g.clock += dt;
    g.timer -= dt;
    g.blast += dt; g.gainAge += dt; g.streakAge += dt;
    g.shake *= exp(-dt * 7.0);
    g.lag *= exp(-dt * 26.0);
    g.spin *= exp(-dt * 19.0);

    if (last == RESET) { g.phase = SPAWN; g.timer = 0.35; }
    else if (last == SPAWN) {
        if (g.timer <= 0.0) {
            g.kind = g.next; g.turn = 0; g.at = entrance(g.kind); g.count++;
            g.next = draw(g);
            g.part = 0.0; g.still = 0.0; g.nudges = 0; g.lag = vec2(0); g.spin = 0.0;
            g.planned = false; g.think = 0.0; g.event = 1;
            g.floorAt = landing(g.kind, g.turn, g.at).y;
            g.phase = FALL;
            // La partida de muestra termina a propósito cada tanto, para volver a empezar.
            if (!fits(g.kind, 0, g.at) || (g.demo && g.lines >= 160)) { g.phase = OVER; g.timer = 0.5; g.cleared = STORE; }
        }
    }
    else if (last == FALL) play(g, dt);
    else if (last == LOCK) g.phase = CHECK;
    else if (last == CHECK) {
        g.rowsLow = 0; g.rowsHigh = 0; g.cleared = 0;
        float middle = 0.0;
        for (int y = 0; y < STORE; y++) {
            bool full = true;
            for (int x = 0; x < COLS; x++) full = full && solid(ivec2(x, y));
            if (!full) continue;
            if (y < 9) g.rowsLow |= 1 << y; else g.rowsHigh |= 1 << (y - 9);
            g.cleared++; middle += float(y) + 0.5;
        }
        if (g.cleared > 0) { g.phase = CHARGE; g.timer = CHARGE_TIME; g.blastAt = middle / float(g.cleared); g.combo++; }
        else { g.phase = SPAWN; g.timer = 0.04; g.combo = 0; }
    }
    else if (last == CHARGE) {
        g.shake = max(g.shake, 0.05 * (1.0 - g.timer / CHARGE_TIME));
        if (g.timer <= 0.0) {
            g.phase = BURST;
            int n = g.cleared;
            g.gain = (n == 1 ? 100 : n == 2 ? 300 : n == 3 ? 600 : 1000) * g.level + 50 * (g.combo - 1);
            g.points = min(g.points + g.gain, 999999);
            g.lines += n;
            g.level = 1 + g.lines / 8;
            g.gainAge = 0.0; g.blast = 0.0;
            g.shake = 0.22 + 0.13 * float(n);
        }
    }
    else if (last == BURST) { g.phase = SPAWN; g.timer = 0.34; }
    else if (last == OVER) {
        // Revientan todas, fila por fila y de arriba abajo.
        g.rowsLow = 0; g.rowsHigh = 0;
        if (g.timer <= 0.0) {
            g.cleared--;
            for (int i = 0; i < STORE && g.cleared >= 0; i++) {
                bool some = false;
                for (int x = 0; x < COLS; x++) some = some || solid(ivec2(x, g.cleared));
                if (some) break;
                g.cleared--;
            }
            if (g.cleared < 0) { g.phase = FINISH; g.timer = 4.5; }
            else {
                if (g.cleared < 9) g.rowsLow = 1 << g.cleared; else g.rowsHigh = 1 << (g.cleared - 9);
                g.timer = OVER_STEP; g.blast = 0.0; g.blastAt = float(g.cleared) + 0.5; g.shake = 0.16; g.gainAge = 9.0;
            }
        }
    }
    else if (last == FINISH) {
        if (pressed(SPACE) || pressed(KEY_R) || g.timer <= 0.0) {
            bool demo = !(pressed(SPACE) || pressed(KEY_R)) || g.demo;
            Game n = freshGame(g.seed + 1.3 + g.clock, demo); n.phase = RESET; return n;
        }
    }
    return g;
}

// ------------------------------------------------------------------ celdas
// De qué fila viene lo que queda en y después de reventar las marcadas.
int sourceRow(Game g, int y)
{
    int left = y;
    for (int s = 0; s < STORE; s++) {
        if (rowMarked(g, s)) continue;
        if (left-- == 0) return s;
    }
    return STORE;
}

vec4 cell(ivec2 c, Game g)
{
    vec4 me = T(CELLS + c);
    if (g.phase == LOCK) {
        for (int i = 0; i < cellCount(g.kind); i++)
            if (cellAt(g.kind, g.turn, i, g.at) == c)
                return vec4(g.kind, linksOf(g.kind, g.turn, i), g.count % 512, 0.45);
    }
    if (g.phase == BURST) {
        int s = sourceRow(g, c.y);
        if (s >= STORE) return vec4(0);
        me = T(CELLS + ivec2(c.x, s));
        int links = int(me.y);
        if (rowMarked(g, s + 1)) links &= ~2;
        if (s > 0 && rowMarked(g, s - 1)) links &= ~8;
        // Lo que quedó arriba ya es otro cuerpo, aunque vuelva a tocar a su otra mitad.
        if (s != c.y && me.x > 0.5) me.z = mod(me.z + 512.0, 1024.0);
        me.y = float(links);
        return me;
    }
    if (g.phase == OVER) {
        if (rowMarked(g, c.y)) return vec4(0);
        int links = int(me.y);
        if (rowMarked(g, c.y + 1)) links &= ~2;
        me.y = float(links);
    }
    float heat = g.phase == CHARGE && rowMarked(g, c.y) ? 1.0 : 0.0;
    me.w = me.x < 0.5 ? 0.0 : heat + (me.w - heat) * exp(-g.dt * (heat > 0.5 ? 7.0 : 5.0));
    return me;
}

// ------------------------------------------------------------------ gelatina
// Paso exacto de un resorte con freno, cada eje por su lado: no explota aunque el paso sea largo.
void spring(inout vec2 x, inout vec2 v, vec2 goal, vec2 k, float c, float dt)
{
    vec2 w = sqrt(max(k - 0.25 * c * c, 1.0)), d = x - goal;
    vec2 co = cos(w * dt), si = sin(w * dt);
    float e = exp(-0.5 * c * dt);
    vec2 to = goal + e * (d * co + (v + 0.5 * c * d) / w * si);
    v = e * (v * co - (k * d + 0.5 * c * v) / w * si);
    x = to;
}

ivec2 nodeAt(ivec2 c, ivec2 corner) { return NODES + 2 * c + corner; }

const float EDGE = 210.0, DIAGONAL = 110.0, HOME = 95.0, PRESS = 620.0, STICK = 75.0, BRAKE = 4.2, THICK = 7.0, GRAVITY = 62.0;

// Lo que tiran de una esquina las otras tres de su celda, y la presión de adentro.
void squash(vec2 me, vec2 a, vec2 b, vec2 opposite, vec2 corner, float area, inout vec2 pull, inout vec2 k, inout vec2 push)
{
    pull += EDGE * (a + b) + DIAGONAL * opposite;
    k += 2.0 * EDGE + DIAGONAL;
    push += corner * (area - 1.0) * -230.0;
}

float quadArea(vec2 a, vec2 b, vec2 c, vec2 d) { vec2 p = c - a, q = d - b; return 0.5 * (p.x * q.y - p.y * q.x); }

vec4 node(ivec2 t, Game g)
{
    ivec2 c = t >> 1, corner = t & 1;
    vec4 me = T(NODES + t);
    float dt = g.dt;

    if (g.phase == LOCK) {
        for (int i = 0; i < cellCount(g.kind); i++) {
            if (cellAt(g.kind, g.turn, i, g.at) != c) continue;
            if (g.streakAge == 0.0) return vec4(0.0, 0.30, 0.0, -min(9.0 + 0.9 * float(g.streak), 24.0));
            ivec2 own = (turned(corner * 2 - 1, 4 - g.turn) + 1) >> 1;
            vec4 w = T(BODY + ivec2(4 * i + own.x + 2 * own.y, 0));
            return vec4(w.xy - vec2(c + corner), w.zw);
        }
        // El golpe se siente alrededor, más fuerte abajo.
        vec2 d = vec2(c + corner) - (vec2(g.at) * 0.5 + 0.5);
        float hit = g.streakAge == 0.0 ? 5.0 + 0.45 * float(g.streak) : min(0.35 * g.speed, 4.0);
        me.zw += normalize(d + vec2(0.0, -0.8)) * hit * exp(-dot(d, d) * 0.13);
    }
    if (g.phase == BURST) {
        int s = sourceRow(g, c.y);
        if (s >= STORE) return vec4(0);
        me = T(nodeAt(ivec2(c.x, s), corner));
        me.y += float(s - c.y);
        float d = float(s) + 0.5 - g.blastAt;
        me.zw += vec2(hash(vec2(c)) - 0.5, d > 0.0 ? 1.0 : -1.0) * 7.0 * exp(-abs(d) * 0.35);
        return me;
    }
    vec4 own = T(CELLS + c);
    if (own.x < 0.5) return vec4(0);

    // Las celdas unidas comparten la esquina: se suman las fuerzas de las cuatro que la rodean y
    // todas llegan al mismo resultado, así que nunca se despegan.
    ivec2 other = c + corner * 2 - 1;
    ivec2 around[4] = ivec2[4](c, ivec2(other.x, c.y), other, ivec2(c.x, other.y));
    ivec2 corners[4] = ivec2[4](corner, ivec2(1 - corner.x, corner.y), 1 - corner, ivec2(corner.x, 1 - corner.y));
    vec4 cells[4];
    for (int i = 0; i < 4; i++) {
        ivec2 a = around[i];
        cells[i] = a.x < 0 || a.x >= COLS || a.y < 0 || a.y >= STORE ? vec4(0) : T(CELLS + a);
    }
    int sideLink = corner.x == 1 ? 1 : 4, upLink = corner.y == 1 ? 2 : 8;
    bool mine[4];
    mine[0] = true;
    mine[1] = (int(own.y) & sideLink) != 0;
    mine[3] = (int(own.y) & upLink) != 0;
    mine[2] = (mine[1] && (int(cells[1].y) & upLink) != 0) || (mine[3] && (int(cells[3].y) & sideLink) != 0);
    if (mine[2] && !mine[1]) mine[1] = cells[1].x > 0.5 && (int(cells[1].y) & upLink) != 0;
    if (mine[2] && !mine[3]) mine[3] = cells[3].x > 0.5 && (int(cells[3].y) & sideLink) != 0;

    vec2 x = me.xy, v = me.zw, pull = vec2(0), k = vec2(0), push = vec2(0);
    float members = 0.0;
    vec2 meanX = vec2(0), meanV = vec2(0), flow = vec2(0);
    for (int i = 0; i < 4; i++) if (mine[i]) {
        ivec2 a = around[i], q = corners[i];
        vec4 n = T(nodeAt(a, q)), h = T(nodeAt(a, ivec2(1 - q.x, q.y))), u = T(nodeAt(a, ivec2(q.x, 1 - q.y))), o = T(nodeAt(a, 1 - q));
        meanX += n.xy; meanV += n.zw; members += 1.0;
        flow += h.zw + u.zw + o.zw;
        vec2 n0 = T(nodeAt(a, ivec2(0, 0))).xy, n1 = T(nodeAt(a, ivec2(1, 0))).xy + vec2(1, 0);
        vec2 n2 = T(nodeAt(a, ivec2(1, 1))).xy + vec2(1, 1), n3 = T(nodeAt(a, ivec2(0, 1))).xy + vec2(0, 1);
        float full = 1.0 + 0.30 * cells[i].w * float(g.phase == CHARGE);
        squash(n.xy, h.xy + h.zw * dt * 0.5, u.xy + u.zw * dt * 0.5, o.xy + o.zw * dt * 0.5, vec2(q * 2 - 1), quadArea(n0, n1, n2, n3) / full, pull, k, push);
    }
    x = meanX / members; v = meanV / members;
    pull /= members; k /= members; push /= members;
    v += (flow / (3.0 * members) - v) * (1.0 - exp(-THICK * dt));

    // Las vecinas de otro cuerpo empujan si se meten encima y se pegan un poco si no.
    for (int i = 1; i < 4; i++) {
        if (mine[i] || cells[i].x < 0.5) continue;
        vec4 n = T(nodeAt(around[i], corners[i]));
        vec2 goal = n.xy + n.zw * dt * 0.5, r = x - goal;
        vec2 away = i == 1 ? vec2(corner.x == 1 ? -1 : 1, 0) : i == 3 ? vec2(0, corner.y == 1 ? -1 : 1) : vec2(0);
        float gap = dot(r, away);
        vec2 stick = vec2(STICK * exp(-3.0 * dot(r, r)));
        vec2 f = i == 2 ? stick * 0.4 : stick + (gap < 0.0 ? PRESS : 0.0) * abs(away);
        pull += f * goal; k += f;
    }
    // Con pasos largos los resortes entre vecinas se ablandan: más duros, se pasarían de largo.
    vec2 soft = min(vec2(1.0), 0.60 / (dt * dt * max(k, 1.0)));
    k *= soft; pull *= soft; push *= soft;
    // Su lugar en el tablero tira siempre; de lejos, nunca más que la gravedad.
    float home = HOME * min(1.0, GRAVITY / HOME / max(length(x), 1e-3));
    k += home;
    if (g.phase == CHARGE && own.w > 0.1) push += (hash2(vec2(t) + floor(g.clock * 40.0)) - 0.5) * 330.0 * own.w * own.w;
    // La pieza que pasa al lado las hace temblar.
    if (g.phase == FALL) {
        vec2 d = vec2(c + corner) - (vec2(g.at) * 0.5 + 0.5 - vec2(0, g.part));
        push += vec2(-sign(d.x), 0.4) * exp(-dot(d, d) * 0.55) * 16.0 * sin(g.clock * 31.0 + d.y * 3.0);
    }
    spring(x, v, (pull + push) / k, k, BRAKE, dt);

    // Piso y paredes.
    if (c.y == 0 && corner.y == 0 && x.y < 0.0) { x.y = 0.0; v.y = max(v.y, 0.0); v.x *= exp(-dt * 12.0); }
    if (c.x == 0 && corner.x == 0 && x.x < 0.0) { x.x = 0.0; v.x = max(v.x, 0.0); }
    if (c.x == COLS - 1 && corner.x == 1 && x.x > 0.0) { x.x = 0.0; v.x = min(v.x, 0.0); }
    return vec4(clamp(x, vec2(-0.55, -0.55), vec2(0.55, 5.0)), clamp(v, -30.0, 30.0));
}

// Las esquinas de la pieza que cae: persiguen su lugar y se atrasan, como un flan.
vec2 poseOf(Game g, ivec2 half2)
{
    float a = -float(g.turn) * 1.5707963 + g.spin;
    vec2 p = vec2(half2) * 0.5;
    p = vec2(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y);
    return vec2(g.at) * 0.5 + 0.5 + g.lag - vec2(0, g.part) + p;
}

vec4 bodyNode(int t, Game g)
{
    int i = t / 4, n = cellCount(g.kind);
    if (i >= n || g.phase != FALL) return T(BODY + ivec2(t, 0));
    ivec2 at = cellOf(g.kind, i) + ivec2(t & 1, (t >> 1) & 1) * 2 - 1;
    vec2 goal = poseOf(g, at);
    if (g.event == 1) {
        vec2 middle = poseOf(g, ivec2(0));
        return vec4(middle + (goal - middle) * 0.40, (goal - middle) * 5.0);
    }
    vec4 me = T(BODY + ivec2(t, 0));
    vec2 x = me.xy, v = me.zw, pull = vec2(0), k = vec2(0);
    // Resortes con las demás esquinas de la pieza: juntas tiemblan como un solo cuerpo.
    for (int j = 0; j < 4 * n; j++) {
        ivec2 b = cellOf(g.kind, j / 4) + ivec2(j & 1, (j >> 1) & 1) * 2 - 1;
        ivec2 d = b - at;
        if (abs(d.x) > 2 || abs(d.y) > 2) continue;
        vec4 o = T(BODY + ivec2(j, 0));
        float f = d == ivec2(0) ? 160.0 : 55.0;
        pull += f * (o.xy + o.zw * g.dt * 0.5 + goal - poseOf(g, b)); k += f;
    }
    k += 330.0; pull += 330.0 * goal;
    v.y += g.speed; // el freno es respecto de la caída, no del vaso
    vec2 fall = vec2(0, -g.speed * g.dt);
    spring(x, v, pull / k, k, 9.0, g.dt);
    v.y -= g.speed;
    if (dot(x - goal, x - goal) > 4.0) { x = goal; v = vec2(0); }
    return vec4(x, clamp(v, -40.0, 40.0));
}

// ------------------------------------------------------------------ piloto
// Prueba soltar la pieza en cada columna y giro y le pone nota al tablero que queda: filas
// llenas, altura, agujeros, pozos y cuántas veces cambia de lleno a vacío.
vec4 plan(ivec2 t, Game g)
{
    vec4 old = T(PLANS + t);
    if (g.phase != FALL || !g.pilot || int(old.y) == g.count) return old;
    bool odd = g.kind <= 2;
    ivec2 at = ivec2(odd ? 2 * t.x - 1 : 2 * t.x, entrance(g.kind).y);
    vec4 no = vec4(-1e9, g.count, at.x, 0);
    if (!fits(g.kind, t.y, at) || (g.kind == 2 && t.y > 0)) return no;
    at = landing(g.kind, t.y, at);
    int n = cellCount(g.kind);
    ivec2 piece[4];
    for (int i = 0; i < 4; i++) piece[i] = i < n ? cellAt(g.kind, t.y, i, at) : ivec2(-9);

    bool full[STORE];
    int lines = 0, eroded = 0;
    float low = 99.0, high = 0.0;
    int columns[COLS];
    for (int x = 0; x < COLS; x++) columns[x] = 0;
    for (int y = 0; y < STORE; y++) {
        int filled = 0, ours = 0;
        for (int x = 0; x < COLS; x++) {
            ivec2 c = ivec2(x, y);
            bool our = c == piece[0] || c == piece[1] || c == piece[2] || c == piece[3];
            if (our) { ours++; low = min(low, float(y)); high = max(high, float(y)); }
            if (our || solid(c)) { filled++; columns[x] |= 1 << y; }
        }
        full[y] = filled == COLS;
        if (full[y]) { lines++; eroded += ours; }
    }
    if (high >= float(ROWS)) return vec4(-1e6 - high, g.count, at.x, 0);
    // Saca las filas llenas de cada columna.
    for (int x = 0; x < COLS; x++) {
        int packed = 0, to = 0;
        for (int y = 0; y < STORE; y++) { if (full[y]) continue; packed |= ((columns[x] >> y) & 1) << to; to++; }
        columns[x] = packed;
    }
    float rows = 0.0, cols = 0.0, holes = 0.0, wells = 0.0;
    for (int x = 0; x < COLS; x++) {
        int c = columns[x], l = x > 0 ? columns[x - 1] : -1, r = x < COLS - 1 ? columns[x + 1] : -1;
        bool covered = false;
        float depth = 0.0;
        for (int y = STORE - 1; y >= 0; y--) {
            bool here = ((c >> y) & 1) == 1, a = ((l >> y) & 1) == 1, b = ((r >> y) & 1) == 1;
            if (here != a) rows += 1.0;
            if (x == COLS - 1 && !here) rows += 1.0;
            bool under = y == 0 || ((c >> (y - 1)) & 1) == 1;
            if (here != under) cols += 1.0;
            if (here) covered = true; else if (covered) holes += 1.0;
            if (!here && a && b) { depth += 1.0; wells += depth; } else depth = 0.0;
        }
    }
    float grade = -4.500 * (low + high) * 0.5 + 3.418 * float(lines * eroded) - 3.218 * rows - 9.349 * cols - 7.899 * holes - 3.386 * wells;
    return vec4(grade - 0.01 * float(t.y), g.count, at.x, 0);
}

// ------------------------------------------------------------------ gotas
vec4 dropPlace(int i) { return T(DROPS + ivec2(i & 63, 2 * (i >> 6))); }
vec4 dropShape(int i) { return T(DROPS + ivec2(i & 63, 2 * (i >> 6) + 1)); }

vec4 drop(int i, bool shape, Game g)
{
    vec4 p = dropPlace(i), s = dropShape(i);
    if (g.phase == BURST || (g.phase == OVER && g.rowsLow + g.rowsHigh > 0)) {
        // Cada fila que revienta usa 45 gotas, cinco por celda.
        int slot = i / PER_ROW, seen = 0, row = -1;
        for (int y = 0; y < STORE; y++) if (rowMarked(g, y)) { if (seen == slot || g.phase == OVER) row = y; seen++; }
        if (g.phase == OVER && slot != row % 4) row = -1;
        if (row >= 0) {
            int col = (i % PER_ROW) / PER_CELL;
            vec4 c = T(CELLS + ivec2(col, row));
            vec2 seed = vec2(float(i) * 1.7, g.clock);
            vec2 a = hash2(seed), b = hash2(seed + 5.5);
            float far = 0.65 + 0.35 * float(g.phase == BURST ? g.cleared : 1);
            vec2 at = vec2(col, row) + 0.15 + 0.7 * a;
            vec2 v = vec2((b.x - 0.5) * 15.0 + (at.x - 4.5) * 0.7, (b.y - 0.28) * 17.0) * far;
            if (c.x < 0.5) return vec4(0);
            return shape ? vec4(0.14 + 0.20 * a.y * a.x + 0.05 * b.x, c.x, 0.0, hash(seed + 9.0)) : vec4(at, v);
        }
    }
    if (s.x <= 0.0) return vec4(0);
    float h = g.dt / 4.0;
    float r = s.x;
    // Una de cada cuatro salpica el vidrio de adelante y chorrea despacio.
    bool glass = s.w > 0.76 && s.z > 0.10 + 0.25 * s.w;
    for (int q = 0; q < 4; q++) {
        s.z += h;
        if (glass) {
            float slide = 1.1 + 1.6 * hash(vec2(s.w, floor(s.z * 3.0)));
            p.zw += (vec2(0, -slide) - p.zw) * (1.0 - exp(-14.0 * h));
            p.xy += p.zw * h;
            s.x -= h * (p.y < 0.0 ? 0.6 : 0.085);
            continue;
        }
        p.w -= 36.0 * h;
        p.zw *= exp(-0.35 * h);
        vec2 to = p.xy + p.zw * h;
        if (to.x < r) { to.x = r; p.z = abs(p.z) * 0.45; }
        if (to.x > float(COLS) - r) { to.x = float(COLS) - r; p.z = -abs(p.z) * 0.45; }
        bool rest = false;
        if (to.y < r * 0.7) { to.y = r * 0.7; p.w = abs(p.w) * 0.36; p.z *= 0.8; rest = true; }
        else if (p.w < 0.0 && to.y < float(STORE)) {
            ivec2 c = ivec2(floor(to - vec2(0, r * 0.7)));
            if (c.y >= 0 && solid(c) && !solid(c + ivec2(0, 1)) && p.y > float(c.y) + 0.6) {
                to.y = float(c.y) + 1.0 + r * 0.7; p.w = abs(p.w) * 0.36; p.z *= 0.8; rest = true;
            }
        }
        p.xy = to;
        s.x -= h * (rest ? 0.20 : s.z > 1.2 ? 0.16 : 0.02);
    }
    if (s.x < 0.03 || p.y < -2.0) return vec4(0);
    return shape ? s : p;
}

// Hasta 32 gotas por baldosa, para que cada píxel mire solo las que le tocan.
vec4 tile(ivec2 t, Game g)
{
    if (g.blast > 6.0) return vec4(0);
    vec2 from = vec2(t.x / 8, t.y);
    int skip = 4 * (t.x & 7), found = 0;
    vec4 o = vec4(0);
    for (int i = 0; i < DROP_COUNT; i++) {
        vec4 s = dropShape(i);
        if (s.x <= 0.0) continue;
        vec4 p = dropPlace(i);
        vec2 d = max(abs(p.xy + p.zw * g.dt * 0.5 - from - 0.5) - 0.5, 0.0);
        float speed = length(p.zw), reach = s.x * (1.0 + min(speed * 0.07, 1.6)) + 0.34 + speed * g.dt * 0.6;
        if (dot(d, d) > reach * reach) continue;
        if (found >= skip && found < skip + 4) o[found - skip] = float(i + 1);
        found++;
        if (found >= skip + 4) break;
    }
    return o;
}

// ------------------------------------------------------------------ luz
vec4 glow(ivec2 t, Game g)
{
    vec2 p = LIGHT_FROM + (vec2(t) + 0.5) / LIGHT_SIZE * LIGHT_SPAN;
    vec3 sum = vec3(0);
    for (int y = 0; y < STORE; y++) for (int x = 0; x < COLS; x++) {
        vec4 c = T(CELLS + ivec2(x, y));
        if (c.x < 0.5) continue;
        vec2 d = p - vec2(x, y) - 0.5;
        sum += flavor(int(c.x), g.level) * (0.055 + 0.32 * c.w * c.w) / (1.0 + 0.55 * dot(d, d));
    }
    if (g.phase == FALL) {
        vec2 d = p - (vec2(g.at) * 0.5 + 0.5);
        sum += flavor(g.kind, g.level) * 0.42 / (1.0 + 0.40 * dot(d, d));
    }
    if (g.blast < 1.5) {
        vec2 d = p - vec2(clamp(p.x, 1.0, 8.0), g.blastAt);
        sum += vec3(1.0, 0.82, 0.62) * exp(-g.blast * 6.5) * 0.75 / (1.0 + 0.30 * dot(d, d));
    }
    vec3 old = T(LIGHT + t).rgb;
    return vec4(mix(sum, old, exp(-g.dt * 16.0)), 1.0);
}

bool inside(ivec2 t, ivec2 from, ivec2 size) { return t.x >= from.x && t.y >= from.y && t.x < from.x + size.x && t.y < from.y + size.y; }

void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    ivec2 t = ivec2(fragCoord);
    fragColor = vec4(0);
    if (t.x >= 96 || t.y >= 80) return;

    // Sin partida guardada para este tamaño de pantalla, empieza una.
    if (T(ivec2(0)).x != MAGIC || T(ivec2(12, 0)).xy != iResolution.xy) {
        if (t.y == 0 && t.x < 14) {
            Game g = freshGame(floor(mod(iDate.w * 7.0 + iDate.z * 31.0, 997.0)), true);
            fragColor = saveGame(g, t.x, iResolution.xy);
        }
        return;
    }
    Game g = loadGame(iChannel0);
    if (g.phase == RESET && t.y > 0 && !inside(t, LIGHT, ivec2(32))) return;

    if (t.y == 0 && t.x < 14) fragColor = saveGame(advance(g), t.x, iResolution.xy);
    else if (g.paused) fragColor = T(t);
    else if (inside(t, CELLS, ivec2(COLS, STORE))) fragColor = cell(t - CELLS, g);
    else if (inside(t, NODES, ivec2(2 * COLS, 2 * STORE))) fragColor = node(t - NODES, g);
    else if (inside(t, BODY, ivec2(16, 1))) fragColor = bodyNode(t.x - BODY.x, g);
    else if (inside(t, PLANS, ivec2(12, 4))) fragColor = plan(t - PLANS, g);
    else if (inside(t, DROPS, ivec2(64, 6))) {
        ivec2 d = t - DROPS;
        int i = d.x + 64 * (d.y >> 1);
        if (i < DROP_COUNT) fragColor = drop(i, (d.y & 1) == 1, g);
    }
    else if (inside(t, TILES, ivec2(8 * COLS, 24))) fragColor = tile(t - TILES, g);
    else if (inside(t, LIGHT, ivec2(32))) fragColor = glow(t - LIGHT, g);
}
