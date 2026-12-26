// The rules of Rompevitrales, played with keys in the app's preview (see bench.ts).
const LEFT = 37, UP = 38, RIGHT = 39, SPACE = 32, P = 80;
const SERVE = 0, PLAY = 1, OVER = 2, CLEAR = 3;
const COLS = 16, ROWS = 9;

const game = () => {
  const a = bench.texels("A", 0, 0, 8, 1);
  const g = (i) => Array.from(a.slice(i * 4, i * 4 + 4));
  return {
    phase: g(0)[1], clock: g(0)[3], x: g(1)[0], wide: g(1)[2], lives: g(1)[3], points: g(2)[0], level: g(2)[1],
    pilot: g(3)[0], demo: g(3)[1], paused: g(3)[3], broken: g(5)[0], pace: g(5)[3],
  };
};
const ball = (b = 0) => ({ at: bench.texel("A", 3 * b, 1), on: bench.texel("A", 3 * b + 1, 1)[0] });
const setBall = (b, x, y, vx, vy) => {
  bench.poke("A", 3 * b, 1, 1, [x, y, vx, vy]);
  bench.poke("A", 3 * b + 1, 1, 1, [1, 1, 0, 0]);
  bench.poke("A", 3 * b + 2, 1, 1, [0, 0, 0, 0]);
};
const panes = () => Array.from(bench.texels("A", 0, 4, COLS, ROWS)).filter((_, i) => i % 4 === 0);
/** Leaves only the panes listed, with the strokes each one takes. */
const setPanes = (left) => {
  const cells = [];
  for (let i = 0; i < COLS * ROWS; i++) cells.push(left[i] ?? 0, 9, 0, 0);
  bench.poke("A", 0, 4, COLS, cells);
  const g = bench.texel("A", 5, 0);
  bench.poke("A", 5, 0, 1, [COLS * ROWS - Object.keys(left).length, 0, g[2], g[3]]);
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
  bench.tap(SPACE, dt);
  bench.step(dt, 4);
  check(`${at}: a key takes the control and starts a new game`, game().phase === SERVE && !game().demo && !game().pilot && game().lives === 3, game());
  check(`${at}: the window is whole`, panes().every((n) => n === 1) && panes().length === 144, panes().length);

  // The paddle, with the ball on it, and the wall.
  bench.key(RIGHT, true);
  bench.step(dt, fps * 2);
  bench.key(RIGHT, false);
  check(`${at}: the wall stops the paddle`, game().x > 13 && game().x < 14.6 && Math.abs(ball().at[0] - game().x) < 0.6, [game().x, ball()]);
  bench.step(dt, fps * 2);
  check(`${at}: the ball waits on the paddle`, game().phase === SERVE && ball().at[1] < 2, ball());
  bench.tap(SPACE, dt);
  bench.step(dt, 4);
  check(`${at}: space sends it up`, game().phase === PLAY && ball().at[3] > 5, ball());

  // One pane, met from below at full speed: it breaks, and the ball comes back down.
  setPanes({ 5: 1, 20: 1 });
  let g = game();
  const x5 = -15.3 + (5.5 * 30.6) / 16;
  setBall(0, x5, 8.5, 0, 17);
  bench.step(dt, Math.round(0.3 / dt));
  check(`${at}: a pane breaks at one stroke`, panes()[5] === 0 && panes()[20] === 1 && ball().at[3] < 0, [panes()[5], ball()]);
  check(`${at}: and scores ten`, game().points - g.points === 10 && game().broken === 143, game());

  // Double glass takes two.
  setPanes({ 5: 2, 20: 1 });
  g = game();
  setBall(0, x5, 8.5, 0, 15);
  bench.step(dt, Math.round(0.3 / dt));
  check(`${at}: double glass cracks first`, panes()[5] === 1 && game().points - g.points === 5, [panes()[5], game().points - g.points]);
  setBall(0, x5, 8.5, 0, 15);
  bench.step(dt, Math.round(0.3 / dt));
  check(`${at}: and breaks after`, panes()[5] === 0, panes()[5]);

  // Where it meets the paddle decides where it goes.
  g = game();
  setBall(0, g.x - 1.0, 3, 0, -12);
  bench.step(dt, Math.round(0.35 / dt));
  check(`${at}: the paddle's left side sends it left`, ball().at[3] > 0 && ball().at[2] < -3, ball());

  // Pause.
  bench.tap(P, dt);
  bench.step(dt);
  const still = [game().clock, ball().at.join()];
  bench.step(dt, fps);
  check(`${at}: P stops everything`, game().paused === 1 && game().clock === still[0] && ball().at.join() === still[1], [game(), ball()]);
  bench.tap(P, dt);

  // A gift of three balls.
  g = game();
  setBall(0, g.x, 6, 0.5, 8);
  bench.poke("A", 0, 2, 1, [g.x, 2.4, 1, 1]);
  bench.step(dt, Math.round(0.3 / dt));
  check(`${at}: the gift of three gives three balls`, [0, 1, 2].every((b) => ball(b).on === 1), [ball(0), ball(1), ball(2)]);
  bench.poke("A", 1, 2, 1, [game().x, 2.4, 2, 1]);
  bench.step(dt, Math.round(0.3 / dt));
  check(`${at}: the other one widens the paddle`, game().wide > 10, game());

  // The last pane.
  setPanes({ 5: 1 });
  setBall(0, x5, 8.5, 0, 15);
  check(`${at}: the last pane clears the window`, until(dt, 1, (s) => s.phase === CLEAR), game());
  check(`${at}: and the next one comes whole`, until(dt, 5, (s) => s.level === 2 && s.phase === SERVE) && panes().every((n) => n > 0) && game().broken === 0, [game(), panes().filter((n) => n <= 0).length]);

  // Losing.
  for (let life = 3; life > 0; life--) {
    bench.tap(SPACE, dt);
    bench.step(dt, 4);
    if (game().phase === SERVE) { bench.step(dt, 6); bench.tap(SPACE, dt); bench.step(dt, 4); }
    for (const b of [0, 1, 2]) if (ball(b).on) setBall(b, game().x > 0 ? -10 : 10, 0.5, 0, -12);
    bench.step(dt, Math.round(0.4 / dt));
    check(`${at}: a lost ball takes a life (${life})`, game().lives === life - 1, game());
  }
  check(`${at}: without lives it ends`, game().phase === OVER, game());
  bench.step(dt, fps);
  bench.tap(SPACE, dt);
  check(`${at}: space starts again`, until(dt, 1, (s) => s.phase === SERVE && s.lives === 3) && game().points === 0 && !game().demo, game());
}
if (failures.length) throw new Error(failures.join("\n"));
bench.log("ok: Rompevitrales' rules hold at 15, 30 and 60 FPS");
