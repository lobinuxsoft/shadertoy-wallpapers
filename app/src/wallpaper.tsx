// Where and how the wallpaper plays: which Plasma screens get it, its FPS limit and the share
// of the screen's pixels it draws at. Each screen runs its own copy of the shader, so every
// extra screen costs as much as the first.

import { createSignal, For, Show } from "solid-js";
import * as api from "./api";

const FPS = [15, 24, 30, 60];
const SCALES = [100, 75, 50, 33];

const stored = (key: string, fallback: number, allowed: number[]) => {
  const value = Number(localStorage.getItem(key));
  return allowed.includes(value) ? value : fallback;
};

const [screens, setScreens] = createSignal<api.Screen[]>([]);
const [chosen, setChosen] = createSignal<number[]>([]);
const [screensError, setScreensError] = createSignal("");
const [fps, setFps] = createSignal(stored("wallpaper.fps", 30, FPS));
const [scale, setScale] = createSignal(stored("wallpaper.scale", 100, SCALES));

/** Asks Plasma for its screens; keeps the choice, or starts with the ones that show it now. */
export async function loadScreens() {
  try {
    const list = await api.listScreens();
    setScreens(list);
    setScreensError("");
    const known = chosen().filter((s) => list.some((l) => l.screen === s));
    const ours = list.filter((s) => s.ours).map((s) => s.screen);
    setChosen(known.length > 0 ? known : ours.length > 0 ? ours : list.slice(0, 1).map((s) => s.screen));
  } catch (e) {
    setScreens([]);
    setScreensError(String(e));
  }
}

export const wallpaperChoice = () => ({ screens: chosen(), playback: { fps: fps(), scale: scale() } });

const toggle = (screen: number, on: boolean) =>
  setChosen((list) => (on ? [...new Set([...list, screen])].sort((a, b) => a - b) : list.filter((s) => s !== screen)));

export function WallpaperOptions() {
  return (
    <div class="wallpaper-options">
      <Show
        when={screens().length > 0}
        fallback={
          <p class="muted">
            {screensError() ? `No pude preguntarle a Plasma por las pantallas: ${screensError()}` : "Buscando pantallas…"}{" "}
            <button onClick={loadScreens}>Volver a buscar</button>
          </p>
        }
      >
        <div class="row">
          <span>Pantallas:</span>
          <For each={screens()}>
            {(s) => (
              <label>
                <input
                  type="checkbox"
                  checked={chosen().includes(s.screen)}
                  onChange={(e) => toggle(s.screen, e.currentTarget.checked)}
                />
                {s.screen + 1} · {Math.round(s.width)}×{Math.round(s.height)}
                {s.ours ? " (ya tiene un shader)" : ""}
              </label>
            )}
          </For>
        </div>
      </Show>
      <div class="row">
        <label>
          FPS:{" "}
          <select
            value={fps()}
            onChange={(e) => {
              setFps(Number(e.currentTarget.value));
              localStorage.setItem("wallpaper.fps", e.currentTarget.value);
            }}
          >
            <For each={FPS}>{(v) => <option value={v}>{v}</option>}</For>
          </select>
        </label>
        <label>
          Resolución:{" "}
          <select
            value={scale()}
            onChange={(e) => {
              setScale(Number(e.currentTarget.value));
              localStorage.setItem("wallpaper.scale", e.currentTarget.value);
            }}
          >
            <For each={SCALES}>{(v) => <option value={v}>{v === 100 ? "completa" : `${v} %`}</option>}</For>
          </select>
        </label>
      </div>
      <p class="muted">
        Cada pantalla dibuja el shader por su cuenta. Con la resolución a la mitad cuesta cerca de la cuarta parte.
      </p>
    </div>
  );
}
