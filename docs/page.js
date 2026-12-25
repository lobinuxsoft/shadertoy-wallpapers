// SPDX-License-Identifier: GPL-3.0-or-later
import { Player } from "./player.js";

const still = matchMedia("(prefers-reduced-motion: reduce)");
const hero = document.querySelector(".hero");
const canvas = document.getElementById("wallpaper");
const badge = document.getElementById("badge");
const pause = document.getElementById("pause");
const picks = [...document.querySelectorAll("[data-shader]")];

// Without motion, the recordings show one frame instead.
if (still.matches) document.querySelectorAll("img[data-still]").forEach((img) => (img.src = img.dataset.still));

let player = null;
let paused = still.matches;
let visible = true;

try {
  player = new Player(canvas, 1);
} catch {
  // The hero keeps its picture; choosing another shader changes it.
  canvas.hidden = true;
  pause.hidden = true;
}

const update = () => {
  pause.textContent = paused ? "Animar" : "Pausar";
  pause.setAttribute("aria-pressed", String(paused));
  if (paused || !visible || document.hidden) player?.pause();
  else player?.play();
};

async function choose(name) {
  picks.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.shader === name)));
  hero.style.backgroundImage = `url(img/${name}.jpg)`;
  const shader = await (await fetch(`shaders/${name}.json`)).json();
  badge.textContent = `«${shader.info.name}» por ${shader.info.username}`;
  if (!player) return;
  try {
    player.load(shader);
    // A paused page still shows the shader a few seconds in.
    player.time = 6;
    player.render(1 / 30);
    canvas.hidden = false;
  } catch (e) {
    console.error(e);
    canvas.hidden = true;
  }
  update();
}

picks.forEach((b) => b.addEventListener("click", () => choose(b.dataset.shader)));
pause.addEventListener("click", () => {
  paused = !paused;
  update();
});
new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  update();
}).observe(hero);
document.addEventListener("visibilitychange", update);

for (const button of document.querySelectorAll(".copy")) {
  button.addEventListener("click", async () => {
    const text = button.previousElementSibling.textContent;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copiado";
    } catch {
      getSelection().selectAllChildren(button.previousElementSibling);
      button.textContent = "Seleccionado: copialo con Ctrl+C";
    }
    setTimeout(() => (button.textContent = "Copiar"), 2500);
  });
}

choose("olas");
