// "Acerca de": what the app is, its license, and whose the shaders are.

import { getVersion } from "@tauri-apps/api/app";
import { createSignal, onMount, Show } from "solid-js";

export function About() {
  const [open, setOpen] = createSignal(false);
  const [version, setVersion] = createSignal("");
  onMount(async () => {
    try {
      setVersion(await getVersion());
    } catch {
      // Only shown when known.
    }
  });

  return (
    <>
      <button onClick={() => setOpen(true)}>Acerca de</button>
      <Show when={open()}>
        <div class="about-backdrop" onClick={() => setOpen(false)}>
          <section class="about" role="dialog" aria-label="Acerca de" onClick={(e) => e.stopPropagation()}>
            <h2>Shadertoy Wallpapers{version() ? ` ${version()}` : ""}</h2>
            <p>Fondos animados para KDE Plasma a partir de shaders de Shadertoy.</p>
            <p>
              Esta app no es oficial de Shadertoy ni está afiliada a Shadertoy. Shadertoy es de sus
              autores, Beautypi (Iñigo Quilez y Pol Jeremias).
            </p>
            <p>
              Cada shader es de su autor y conserva la licencia que eligió en Shadertoy. Si no dice
              nada, es CC BY-NC-SA 3.0. Por eso el autor se muestra siempre, en la app y en el fondo.
            </p>
            <p>
              El código de la app es software libre bajo GPL-3.0-or-later, con partes portadas de
              kde-shader-wallpaper (el detalle está en ATTRIBUTION.md). Las tipografías son Unbounded y
              Figtree, bajo la SIL Open Font License 1.1.
            </p>
            <p class="muted">github.com/lobinuxsoft/shadertoy-wallpapers</p>
            <button class="primary" onClick={() => setOpen(false)}>Cerrar</button>
          </section>
        </div>
      </Show>
    </>
  );
}
