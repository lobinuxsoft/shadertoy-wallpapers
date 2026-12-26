// The rules of Tembleque, played with keys in the app's preview (see bench.ts).
const LEFT = 37, UP = 38, RIGHT = 39, DOWN = 40, SPACE = 32, P = 80, Z = 90;
const FALL = 1, OVER = 6, FINISH = 7;

const game = () => {
  const a = bench.texels("A", 0, 0, 14, 1);
  const g = (i) => Array.from(a.slice(i * 4, i * 4 + 4));
  return {
    phase: g(0)[1], kind: g(1)[0], turn: g(1)[1], x: g(1)[2], y: g(1)[3], next: g(4)[0], count: g(4)[2],
    points: g(5)[0] + 1000 * g(5)[1], lines: g(5)[2], level: g(5)[3], pilot: g(6)[0], demo: g(6)[1], paused: g(6)[2], clock: g(0)[3],
  };
};
/** The board from the top row down, one digit per cell. */
const board = () => {
  const a = bench.texels("A", 0, 1, 9, 20);
  return Array.from({ length: 20 }, (_, r) => Array.from({ length: 9 }, (_, x) => a[((19 - r) * 9 + x) * 4] || ".").join(""));
};
const filled = () => board().join("").replace(/\./g, "").length;
/** Puts a stack on the floor, its rows given from the top one down. */
const setBoard = (rows) => {
  const at = (x, y) => +(rows[rows.length - 1 - y]?.[x] ?? 0) || 0;
  const cells = [];
  for (let y = 0; y < 20; y++)
    for (let x = 0; x < 9; x++) {
      const c = at(x, y);
      const links = c ? (at(x + 1, y) === c ? 1 : 0) | (at(x, y + 1) === c ? 2 : 0) | (at(x - 1, y) === c ? 4 : 0) | (y && at(x, y - 1) === c ? 8 : 0) : 0;
      cells.push(c, links, c * 40, 0);
    }
  bench.poke("A", 0, 1, 9, cells);
  bench.poke("A", 16, 1, 18, new Array(18 * 40 * 4).fill(0));
};
const setPiece = (kind, turn, x, y) => {
  bench.poke("A", 1, 0, 1, [kind, turn, x, y]);
  bench.poke("A", 2, 0, 1, [0, 0, 0, 0]);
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

/** A game of the player's own with its first piece falling. */
const start = async (dt) => {
  bench.size(200, 120);
  await bench.load(program);
  bench.step(dt, 3);
  bench.tap(UP, dt);
  check("a key takes the control and starts a new game", until(dt, 3, (g) => g.phase === FALL) && game().demo === 0 && game().pilot === 0 && game().points === 0, game());
};

for (const fps of [15, 30, 60]) {
  const dt = 1 / fps;
  await start(dt);
  const at = `${fps} FPS`;

  // Moving, the walls, turning.
  setPiece(3, 0, 8, 30);
  const x = game().x;
  bench.tap(LEFT, dt);
  check(`${at}: left moves one cell`, game().x === x - 2, game());
  bench.tap(RIGHT, dt);
  check(`${at}: right moves back`, game().x === x, game());
  bench.key(LEFT, true);
  bench.step(dt, Math.round(0.8 / dt));
  bench.key(LEFT, false);
  bench.step(dt);
  check(`${at}: held left stops at the wall`, game().x === 2, game());
  setPiece(1, 1, 1, 27);
  bench.tap(UP, dt);
  check(`${at}: turning at the wall pushes the piece in`, game().turn === 2 && game().x >= 3, game());
  bench.tap(Z, dt);
  check(`${at}: Z turns back`, game().turn === 1, game());

  // The fall goes by time: one second at level 1 is about one row, two with a key held are many.
  setBoard([]);
  setPiece(2, 0, 7, 33);
  bench.step(dt, fps * 2);
  const slow = (33 - game().y) / 2;
  check(`${at}: two seconds of level 1 fall two rows`, slow === 2, slow);
  bench.key(DOWN, true);
  bench.step(dt, Math.round(0.5 / dt));
  bench.key(DOWN, false);
  check(`${at}: down falls fast`, (33 - game().y) / 2 >= 10, game());

  // A drop lands at once, and stays where it fell.
  setBoard([]);
  setPiece(2, 0, 7, 33);
  let before = game().points;
  bench.tap(SPACE, dt);
  until(dt, 1, (g) => g.phase === FALL);
  check(`${at}: space drops the piece on the floor`, board().slice(-2).every((r) => r === "...22...."), board().slice(-3));
  check(`${at}: a drop scores two points a row`, game().points - before === 32, game().points - before);

  // One row, then four at once.
  setBoard(["7........", "77.......", "3333.3333"]);
  setPiece(3, 2, 8, 20);
  before = game().points;
  bench.step(dt);
  bench.tap(SPACE, dt);
  // Pointing down, its tip fills the hole and its bar stays above.
  until(dt, 2, (g) => g.phase === FALL && g.lines === 1);
  check(`${at}: a full row bursts and the rest comes down`, game().lines === 1 && board().slice(-3).join() === ".........,7........,77.333...", board().slice(-3));
  check(`${at}: one row scores 100`, game().points - before >= 100 && game().points - before < 140, game().points - before);
  setBoard(["4........", "22233355.", "11144466.", "55566677.", "88811122."]);
  setPiece(1, 1, 15, 25);
  bench.step(dt);
  before = game();
  bench.tap(SPACE, dt);
  until(dt, 2, (g) => g.phase === FALL && g.count > before.count);
  check(`${at}: four rows at once`, game().lines === 5 && filled() === 1 && board()[19] === "4........", [game().lines, board().slice(-3)]);
  check(`${at}: four rows score more than four times one`, game().points - before.points >= 1000, game().points - before.points);

  // Pause.
  bench.tap(P, dt);
  before = game();
  bench.step(dt, fps);
  check(`${at}: P stops everything`, game().clock === before.clock && game().paused === 1, game());
  bench.tap(P, dt);
  bench.step(dt, 3);
  check(`${at}: P again goes on`, game().clock > before.clock, game());

  // The end: the stack reaches the top, everything bursts, a key starts over.
  setBoard(Array.from({ length: 18 }, (_, i) => (i % 2 ? "1234.6712" : "3.5671234")));
  setPiece(2, 0, 7, 37);
  bench.tap(SPACE, dt);
  check(`${at}: a full stack ends the game`, until(dt, 3, (g) => g.phase === OVER), game());
  check(`${at}: at the end every row bursts`, until(dt, 5, (g) => g.phase === FINISH) && filled() === 0, filled());
  bench.tap(SPACE, dt);
  check(`${at}: space starts again`, until(dt, 3, (g) => g.phase === FALL) && game().points === 0 && game().demo === 0, game());

  // Nobody at the keys: the pilot goes on with the same game, and gives it back.
  bench.tap(LEFT, dt);
  setPiece(2, 0, 7, 33);
  until(dt, 40, (g) => g.pilot === 1);
  check(`${at}: left alone, the pilot takes over`, game().pilot === 1 && game().demo === 0, game());
  before = game();
  bench.tap(LEFT, dt);
  check(`${at}: a key takes the same game back`, game().pilot === 0 && game().points >= before.points && game().count >= before.count, [before, game()]);
}

// Another screen size starts a new game instead of reading a broken one.
bench.size(260, 420);
bench.step(1 / 30, 60);
check("a new size starts over", game().phase === FALL && game().demo === 1, game());

if (failures.length) throw new Error(failures.join("\n"));
bench.log("ok: Tembleque's rules hold at 15, 30 and 60 FPS");
