// The app's own updates: a quiet check on start and a "Buscar actualización" button. Where the
// app lives in an image-based system's /usr (YaguareteOS), the system brings new versions, so
// the app only says one exists.

import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { createSignal, Show } from "solid-js";

const [update, setUpdate] = createSignal<Update | null>(null);
const [message, setMessage] = createSignal("");
/** The last check or update the user asked for failed: why, for a report. */
export const [updateError, setUpdateError] = createSignal("");
const [working, setWorking] = createSignal(false);
const [mode, setMode] = createSignal<"self" | "system">("self");

const fail = (text: string) => {
  setMessage(text);
  setUpdateError(text);
};

/** Looks for a newer release; `quiet` keeps "no hay" and errors out of sight (the start check). */
export async function checkForUpdate(quiet: boolean) {
  setWorking(true);
  setUpdateError("");
  try {
    setMode(await invoke<"self" | "system">("update_mode"));
    const found = await check();
    setUpdate(found);
    if (!found && !quiet) setMessage("Tenés la última versión.");
    if (found) setMessage("");
  } catch (e) {
    if (!quiet) fail(`No pude buscar actualizaciones: ${e}`);
  } finally {
    setWorking(false);
  }
}

async function install() {
  const found = update();
  if (!found) return;
  setWorking(true);
  setUpdateError("");
  try {
    setMessage(`Bajando la versión ${found.version}…`);
    await found.downloadAndInstall();
    setMessage("Listo, reiniciando la app…");
    await relaunch();
  } catch (e) {
    fail(`No se pudo actualizar: ${e}`);
  } finally {
    setWorking(false);
  }
}

export function Updates() {
  return (
    <div class="updates">
      <Show
        when={update()}
        fallback={
          <button disabled={working()} onClick={() => checkForUpdate(false)}>
            Buscar actualización
          </button>
        }
      >
        {(found) => (
          <Show
            when={mode() === "self"}
            fallback={<span class="muted">Versión {found().version} disponible: llega con la próxima actualización del sistema.</span>}
          >
            <button class="primary" disabled={working()} onClick={install}>
              Actualizar a {found().version}
            </button>
          </Show>
        )}
      </Show>
      <Show when={message()}>
        <span class="muted">{message()}</span>
      </Show>
    </div>
  );
}
