// The rules of Abismo, played with keys in the app's preview (see bench.ts).
const LEFT = 37, UP = 38, RIGHT = 39, SPACE = 32, P = 80;
const PLAY = 0, OVER = 1, FLOOR = 1.9;
const FOES = 40, SHOTS = 40, BOLTS = 64;

const game = () => {
  const a = bench.texels("A", 0, 0, 8, 1);
  const g = (i) => Array.from(a.slice(i * 4, i * 4 + 4));
  return { phase: g(0)[1], clock: g(0)[3], x: g(1)[0], lives: g(1)[3], safe: g(2)[0], points: g(2)[1] + 1000 * g(2)[2], wave: g(2)[3], pilot: g(3)[1], demo: g(3)[2], paused: g(4)[3] < 0 };
};
const thing = (i) => ({ place: bench.texel("A", i % 64, 1 + 2 * (i >> 6)), shape: bench.texel("A", i % 64, 2 + 2 * (i >> 6)) });
const put = (i, place, shape) => {
  bench.poke("A", i % 64, 1 + 2 * (i >> 6), 1, place);
  bench.poke("A", i % 64, 2 + 2 * (i >> 6), 1, shape);
};
const none = [[0, -9, 0, 0], [0, 0, 0, 0]];
const left = () => {
  const a = bench.texels("A", 0, 2, 40, 1);
  let n = 0;
  for (let i = 0; i < FOES; i++) if (a[i * 4 + 2] > 0) n++;
  return n;
};
/** An empty sea but for one creature at rest, which holds no danger. */
const alone = () => {
  for (let i = 0; i < BOLTS + 16; i++) put(i, ...none);
  put(39, [0, 10, 0, 0], [1, 0, 2, 0]);
  bench.poke("A", 5, 0, 1, [0, 99, 99, 0]);
};
/** Nobody hurts the submarine for a while, or anybody can right now. */
const safe = (seconds) => {
  const t = bench.texel("A", 2, 0);
  bench.poke("A", 2, 0, 1, [seconds, t[1], t[2], t[3]]);
};
const until = (dt, seconds, done) => {
  for (let i = 0; i < seconds / dt; i++) {
    if (done(game())) return true;
    bench.step(dt);
  }
  return false;
};
const failures = [];
const check = (what, ok, seen) => {
  if (!ok) failures.push(`${what}${seen === undefined ? "" : `: ${JSON.stringify(seen)}`}`);
};

for (const fps of [15, 30, 60]) {
  const dt = 1 / fps, at = `${fps} FPS`;
  bench.size(320, 180);
  await bench.load(program);
  bench.step(dt, 3);
  bench.tap(UP, dt);
  bench.step(dt, 3);
  check(`${at}: a key takes the control and starts a new game`, game().phase === PLAY && !game().demo && !game().pilot && game().points === 0 && game().lives === 3, game());
  safe(60);
  bench.step(dt, Math.round(9 / dt));
  check(`${at}: the shoal comes in, forty strong, and waits in its place`, left() === FOES && thing(0).shape[2] >= 2, [left(), thing(0)]);

  // Moving: the same distance at any frame rate, and the edges stop it.
  alone();
  safe(60);
  const from = game().x;
  bench.key(RIGHT, true);
  bench.step(dt, fps / 2 | 0);
  bench.key(RIGHT, false);
  const moved = game().x - from;
  check(`${at}: right moves for as long as it is held`, moved > 4.4 && moved < 6.2, moved);
  bench.key(LEFT, true);
  bench.step(dt, fps * 4);
  bench.key(LEFT, false);
  check(`${at}: the edge of the sea stops it`, Math.abs(game().x + 14.7) < 0.1, game().x);

  // A torpedo sinks what it meets, even a fast one that skips over it between frames.
  bench.step(dt, fps);
  alone();
  safe(60);
  put(38, [0, 10, 0, 0], [1, 0, 2, 0]);
  bench.step(dt);
  bench.poke("A", 1, 0, 1, [thing(38).place[0], 0, 0, 3]);
  const before = game().points;
  bench.key(SPACE, true);
  bench.step(dt, 1);
  bench.key(SPACE, false);
  bench.step(dt, fps);
  check(`${at}: a torpedo sinks a creature and scores`, left() === 1 && game().points - before === 50, [left(), game().points - before]);

  // Light bolts hurt, once; the last life ends the game.
  alone();
  safe(0);
  put(BOLTS, [game().x, 4, 0, -7], [1, 0, 1, 0]);
  bench.step(dt, fps);
  check(`${at}: a bolt takes a life`, game().lives === 2 && game().safe > 0, game());
  put(BOLTS + 1, [game().x, 4, 0, -7], [1, 0, 1, 0]);
  bench.step(dt, fps);
  check(`${at}: right after a hit nothing hurts`, game().lives === 2, game());

  // Pause.
  bench.tap(P, dt);
  const clock = game().clock;
  bench.step(dt, fps);
  check(`${at}: P stops everything`, game().paused && game().clock === clock, game());
  bench.tap(P, dt);

  // No creature left: the next wave.
  for (let i = 0; i < FOES; i++) put(i, ...none);
  safe(60);
  check(`${at}: with none left the next wave comes in`, until(dt, 6, (g) => g.wave === 2) && until(dt, 1, () => left() === FOES), [game(), left()]);

  for (let life = 0; life < 2; life++) {
    alone();
    safe(0);
    put(BOLTS + 2, [game().x, 3.5, 0, -7], [1, 0, 1, 0]);
    bench.step(dt, fps);
  }
  check(`${at}: without lives it ends`, game().phase === OVER, game());
  bench.step(dt, fps * 3);
  bench.tap(SPACE, dt);
  check(`${at}: space starts again`, until(dt, 2, (g) => g.phase === PLAY && g.lives === 3) && !game().demo && game().points === 0, game());
}
// Every creature is on the list of each tile it touches, however long the frame: the image draws a tile only with
// what is on its list, so one that is missing shows cut in a straight line.
for (const fps of [10, 15, 30]) {
  await bench.load(program);
  let cut = 0;
  for (let f = 0; f < fps * 12; f++) {
    // Uneven frames, as a busy computer gives.
    bench.step((f % 3 === 0 ? 1.4 : 0.8) / fps);
    const things = bench.texels("A", 0, 1, FOES, 2), tiles = bench.texels("A", 0, 8, 96, 36);
    for (let i = 0; i < FOES; i++) {
      const [x, y] = things.slice(i * 4), state = things[(FOES + i) * 4 + 2];
      if (state < 1 || y > 21) continue; // gone, or waiting above the screen
      for (const [dx, dy] of [[-0.9, 0], [0.9, 0], [0, -0.9], [0, 0.9]]) {
        const tx = Math.floor(x + dx) + 16, ty = Math.floor(y + dy) + 3;
        if (tx < 0 || tx > 31 || ty < 0 || ty > 35) continue;
        const list = Array.from(tiles.slice((ty * 96 + tx * 3) * 4, (ty * 96 + tx * 3 + 3) * 4));
        if (!list.includes(i + 1) && list.some((v) => v === 0)) cut++;
      }
    }
  }
  check(`${fps} FPS: no creature is cut at the edge of a tile`, cut === 0, cut);
}

if (failures.length) throw new Error(failures.join("\n"));
bench.log("ok: Abismo's rules hold at 15, 30 and 60 FPS");
