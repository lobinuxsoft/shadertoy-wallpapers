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
/** Why Plasma did not say its screens; shown here and part of a report. */
export const [screensError, setScreensError] = createSignal("");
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
    setScreensError(`No pude preguntarle a Plasma por las pantallas: ${e}`);
  }
}

export const wallpaperChoice = () => ({ screens: chosen(), playback: { fps: fps(), scale: scale() } });

const toggle = (screen: number, on: boolean) =>
  setChosen((list) => (on ? [...new Set([...list, screen])].sort((a, b) => a - b) : list.filter((s) => s !== screen)));

/** A row of options where the chosen one shows without opening anything. */
function Choice(props: { name: string; values: number[]; value: number; text: (v: number) => string; onChoose: (v: number) => void }) {
  return (
    <fieldset class="choice">
      <legend>{props.name}</legend>
      <div class="segments">
        <For each={props.values}>
          {(v) => (
            <label>
              <input type="radio" name={props.name} checked={props.value === v} onChange={() => props.onChoose(v)} />
              <span>{props.text(v)}</span>
            </label>
          )}
        </For>
      </div>
    </fieldset>
  );
}

export function WallpaperOptions() {
  return (
    <section class="wallpaper-options">
      <div class="about-it">
        <h3>En tu escritorio</h3>
        <p class="muted">
          Cada pantalla dibuja el shader por su cuenta. Con la resolución a la mitad cuesta cerca de la cuarta parte.
        </p>
      </div>
      <Show
        when={screens().length > 0}
        fallback={
          <p class="muted">
            {screensError() || "Buscando pantallas…"}{" "}
            <button onClick={loadScreens}>Volver a buscar</button>
          </p>
        }
      >
        <fieldset class="choice">
          <legend>Pantallas</legend>
          <div class="screens">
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
        </fieldset>
      </Show>
      <Choice
        name="FPS"
        values={FPS}
        value={fps()}
        text={String}
        onChoose={(v) => {
          setFps(v);
          localStorage.setItem("wallpaper.fps", String(v));
        }}
      />
      <Choice
        name="Resolución"
        values={SCALES}
        value={scale()}
        text={(v) => (v === 100 ? "Completa" : `${v} %`)}
        onChoose={(v) => {
          setScale(v);
          localStorage.setItem("wallpaper.scale", String(v));
        }}
      />
    </section>
  );
}
