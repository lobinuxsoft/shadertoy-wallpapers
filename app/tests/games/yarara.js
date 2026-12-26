// The rules of Yarará, played with keys in the app's preview (see bench.ts).
const LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, SPACE = 32, P = 80;
const PLAY = 0, OVER = 1;

const game = () => {
  const a = bench.texels("A", 0, 0, 10, 1);
  const g = (i) => Array.from(a.slice(i * 4, i * 4 + 4));
  return {
    phase: g(0)[1], clock: g(0)[3], x: g(1)[0], y: g(1)[1], came: g(1)[2], goes: g(1)[3], length: g(2)[0], step: g(2)[1], owed: g(2)[3],
    food: g(3).slice(0, 2), gold: g(3)[3], paused: g(4)[3], points: g(5)[0], eaten: g(5)[1], pilot: g(6)[0], demo: g(6)[1],
  };
};
/** Moves on until the head has taken `n` more steps, or the game stops. */
const steps = (dt, n) => {
  const goal = game().step + n;
  for (let i = 0; i < 400 && game().step < goal && game().phase === PLAY; i++) bench.step(dt);
};
const food = (x, y, gold = 0) => bench.poke("A", 3, 0, 1, [x, y, 0, gold]);
/** Eats a firefly `ahead` cells in front, and sends the next one, which falls anywhere, to a far corner. Returns where it fell. */
const eat = (dt, ahead, gold = 0) => {
  const g = game();
  food(g.x + ahead, g.y, gold);
  for (let i = 0; i < 400 && game().eaten === g.eaten && game().phase === PLAY; i++) bench.step(dt);
  const next = game().food;
  food(20, 12);
  return next;
};
/** Cells the body holds. */
const cells = () => {
  const a = bench.texels("A", 0, 2, 24, 14), g = game();
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] > 0 && a[i] > g.step - g.length) n++;
  return n;
};
const failures = [];
const check = (what, ok, seen) => {
  if (!ok) failures.push(`${what}${seen === undefined ? "" : `: ${JSON.stringify(seen)}`}`);
};
const start = async (dt) => {
  bench.size(320, 180);
  await bench.load(program);
  bench.step(dt, 3);
  bench.tap(SPACE, dt);
  bench.step(dt, 3);
  food(20, 12);
};

for (const fps of [15, 30, 60]) {
  const dt = 1 / fps, at = `${fps} FPS`;
  await start(dt);
  check(`${at}: a key takes the control and starts a new game`, game().phase === PLAY && !game().demo && !game().pilot && game().length === 4, game());

  // Six cells a second at the start, whatever the frame rate.
  const from = game().step;
  bench.step(dt, fps);
  const run = game().step - from;
  check(`${at}: six cells a second`, run >= 5 && run <= 7, run);

  // Turning: the asked way is taken in the next cell, and going back is not a turn.
  let g = game();
  bench.tap(LEFT, dt);
  steps(dt, 2);
  check(`${at}: it cannot turn back on itself`, game().goes === 0 && game().phase === PLAY, game());
  bench.tap(UP, dt);
  steps(dt, 2);
  check(`${at}: up goes up`, game().goes === 1, game());
  // Two quick turns are both kept.
  bench.tap(LEFT, dt);
  bench.tap(DOWN, dt);
  steps(dt, 3);
  check(`${at}: two quick turns are both kept`, game().goes === 3, game());

  // Eating.
  await start(dt);
  const next = eat(dt, 3);
  g = game();
  check(`${at}: the next one is not on the body`, !(next[1] === g.y && next[0] <= g.x && next[0] > g.x - 6), [next, g]);
  check(`${at}: a firefly gives ten points`, game().points === 10 && game().eaten === 1, game());
  steps(dt, 3);
  // The cell under the head is written one frame later.
  bench.step(dt);
  check(`${at}: and two cells`, game().length === 6 && cells() === 6, [game(), cells()]);
  eat(dt, 2, 1);
  check(`${at}: a golden one gives fifty`, game().points === 60, game());

  // Its own body: a tight loop.
  await start(dt);
  // Long enough to close even a loose loop: stepping on the cell the tail is leaving is allowed.
  for (let i = 0; i < 3; i++) eat(dt, 1);
  steps(dt, 5);
  check(`${at}: grown for the loop`, game().length === 10, game());
  bench.tap(UP, dt);
  steps(dt, 1);
  bench.tap(LEFT, dt);
  steps(dt, 1);
  bench.tap(DOWN, dt);
  steps(dt, 4);
  check(`${at}: biting itself ends the game`, game().phase === OVER, game());

  // The edge.
  await start(dt);
  steps(dt, 30);
  check(`${at}: the edge ends the game`, game().phase === OVER && game().x === 23, game());
  bench.step(dt, fps * 1.5);
  bench.tap(SPACE, dt);
  bench.step(dt, 3);
  check(`${at}: space starts again`, game().phase === PLAY && !game().demo && game().points === 0 && game().length === 4, game());

  bench.tap(P, dt);
  const clock = game().clock;
  bench.step(dt, fps);
  check(`${at}: P stops everything`, game().paused === 1 && game().clock === clock, game());
}

// The one that plays alone finds its way: it grows well past its first corners before it ends.
bench.size(160, 90);
await bench.load(program);
bench.step(1 / 20, 3);
for (let i = 0; i < 20 * 100 && game().phase === PLAY; i += 5) bench.step(1 / 20, 5);
check("the pilot eats", game().eaten > 15, game());

if (failures.length) throw new Error(failures.join("\n"));
bench.log("ok: Yarará's rules hold at 15, 30 and 60 FPS");
