// The preview's keyboard, for any shader that reads it: who gets each key, and when.
const SPACE = 32, RIGHT = 39;
const failures = [];
const check = (what, ok) => ok || failures.push(what);
const held = (code) => { bench.step(1 / 30, 1); return bench.texel("A", code, 0)[0] === 1; };

bench.size(300, 100);
await bench.load(program);
check("the picture takes the focus", document.activeElement === document.querySelector("canvas"));
check("an arrow does not scroll the page", bench.key(RIGHT, true).defaultPrevented);
check("an arrow reaches the shader", held(RIGHT));
window.dispatchEvent(new Event("blur"));
check("leaving the window lets every key go", !held(RIGHT));

const button = document.body.appendChild(document.createElement("button"));
button.focus();
check("space on a button is the button's", !bench.key(SPACE, true).defaultPrevented && !held(SPACE));
bench.key(SPACE, false);
check("an arrow on a button is still a move", bench.key(RIGHT, true).defaultPrevented && held(RIGHT));
bench.key(RIGHT, false);

const field = document.body.appendChild(document.createElement("input"));
field.focus();
check("a text field keeps its keys", !bench.key(RIGHT, true).defaultPrevented && !held(RIGHT));
await bench.load(program);
check("and its focus", document.activeElement === field);

if (failures.length) throw new Error(failures.join("\n"));
bench.log("ok: the preview's keys go where they should");
