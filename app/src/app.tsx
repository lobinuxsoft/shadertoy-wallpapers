import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import * as api from "./api";
import { About } from "./about";
import { checkForUpdate, Updates } from "./updates";
import { loadScreens, wallpaperChoice, WallpaperOptions } from "./wallpaper";
import type { BrowserLog, CachedShader, Input, Shader } from "./api";
import { BOOKMARKLET } from "./bookmarklet";
import PasteForm from "./paste";
import { Preview } from "./preview";

const PAGE = 12;

type Tab = "shadertoy" | "paste" | "file" | "search" | "cache";

export default function App() {
  const [hasKey, { refetch: recheckKey }] = createResource(api.hasApiKey);
  const [qsbOk] = createResource(api.qsbAvailable);
  const [cached, { refetch: refreshCache }] = createResource(api.listCached);
  const [tab, setTab] = createSignal<Tab>("shadertoy");
  const [query, setQuery] = createSignal("");
  const [results, setResults] = createSignal<Shader[]>([]);
  /** Shaders brought from the Shadertoy window, a JSON file or the paste form. */
  const [imported, setImported] = createSignal<Shader[]>([]);
  const [from, setFrom] = createSignal(0);
  const [selected, setSelected] = createSignal<Shader | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [status, setStatus] = createSignal("");
  /** Shown over the preview whenever it has nothing to draw, so it never sits there black. */
  const [previewNote, setPreviewNote] = createSignal("Elegí un shader para verlo acá.");
  /** Errors from the Shadertoy window, newest first. */
  const [browserLog, setBrowserLog] = createSignal<BrowserLog[]>([]);

  let canvas!: HTMLCanvasElement;
  let preview: Preview | null = null;
  /** Why the preview has no WebGL2, with what the app found about the machine's graphics. */
  let previewError = "";

  onMount(async () => {
    void loadScreens();
    void checkForUpdate(true);
    // The app carries the Plasma plugin: a new app version puts its plugin in place.
    void api.syncPlugin().then(
      (sync) => {
        if (sync !== "current")
          setStatus(
            `${sync === "installed" ? "Instalé" : "Actualicé"} el fondo de Plasma. Plasma lo toma después de reiniciarse: cerrá sesión o corré plasmashell --replace.`,
          );
      },
      (e) => setStatus(`No pude instalar el fondo de Plasma: ${e}`),
    );
    try {
      preview = new Preview(canvas);
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      console.error(`preview: ${reason}`);
      // The usual fix needs WebKit restarted, so the app opens itself again that way, once.
      setPreviewNote("Sin WebGL2: reabriendo la app con otro modo de dibujo de WebKit…");
      try {
        if (await api.retryWithoutDmabuf()) return;
      } catch (retryError) {
        console.error(`preview: could not restart: ${retryError}`);
      }
      let report: api.GraphicsReport | null = null;
      try {
        report = await api.graphicsReport();
      } catch {
        // Only a better message is lost.
      }
      previewError = [reason, report?.facts.join(", "), report?.hint].filter((p) => p).join(". ");
      // The wallpaper itself draws with Qt, not WebKit, so it does not depend on this.
      setStatus(`Sin vista previa: ${previewError}. El fondo de Plasma no usa WebGL: se puede guardar y usar igual.`);
      setPreviewNote(`Sin vista previa: ${reason}`);
    }
    const unlisten = await listen<Shader>(api.IMPORTED, (event) => {
      setTab("shadertoy");
      bring(event.payload);
    });
    const unlistenLog = await listen<BrowserLog>(api.LOGGED, (event) => {
      setBrowserLog((list) => [event.payload, ...list].slice(0, 30));
    });
    onCleanup(() => {
      unlisten();
      unlistenLog();
    });
  });
  onCleanup(() => preview?.dispose());

  /** The saved shader whose deletion waits for a second press. */
  const [confirmDelete, setConfirmDelete] = createSignal<string | null>(null);

  const applyEntry = async (entry: CachedShader) => {
    const { screens, playback } = wallpaperChoice();
    await api.applyWallpaper(entry.id, screens, playback);
    const where = screens.length === 1 ? `la pantalla ${screens[0] + 1}` : `las pantallas ${screens.map((s) => s + 1).join(", ")}`;
    setStatus(`«${entry.name}» de ${entry.author} ya es tu fondo en ${where}.`);
    await loadScreens();
  };

  const remove = (entry: CachedShader) =>
    run(async () => {
      setConfirmDelete(null);
      await api.deleteShader(entry.id);
      await refreshCache();
      setStatus(`«${entry.name}» quedó borrado.`);
    });

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setStatus("");
    try {
      await task();
    } catch (e) {
      setStatus(String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Adds a shader to the imported list (replacing an older copy) and shows it. */
  const bring = (shader: Shader) => {
    setImported((list) => [shader, ...list.filter((s) => s.id !== shader.id)]);
    select(shader);
  };

  /** Shows a saved shader in the preview, with its passes read back from the cache. */
  const showCached = (entry: CachedShader) =>
    run(async () => {
      if (selected()?.id === entry.id) return;
      await select(await api.cachedShader(entry.id));
    });

  /** The selected shader is already saved: its page offers using it, not saving it again. */
  const savedEntry = () => cached()?.find((e) => e.id === selected()?.id);

  const search = (offset: number) =>
    run(async () => {
      const page = await api.searchShaders(query(), offset, PAGE);
      setFrom(offset);
      setResults(page);
      if (page.length === 0) setStatus("No hay más resultados.");
    });

  const select = async (shader: Shader) => {
    setSelected(shader);
    setStatus(shader.unsupported ? `«${shader.name}» no se puede usar de fondo todavía: ${shader.unsupported}.` : "");
    if (!preview) {
      setStatus(
        `${shader.unsupported ? `«${shader.name}» no se puede usar de fondo todavía: ${shader.unsupported}. ` : ""}Sin vista previa: ${previewError}.`,
      );
      return;
    }
    setPreviewNote("Cargando la vista previa…");
    // Even a shader that can't be a wallpaper yet is tried: what it can draw still shows.
    let log: string | null;
    try {
      log = await preview.load(shader.program, api.media);
    } catch (e) {
      log = String(e);
    }
    if (selected() !== shader) return;
    if (log) {
      preview?.clear();
      setPreviewNote(`Sin vista previa: ${shader.unsupported ?? log}`);
      if (!shader.unsupported) setStatus(`La vista previa no compila: ${log}`);
    } else {
      setPreviewNote("");
      if (preview.missing.length > 0 && !shader.unsupported)
        setStatus(`La vista previa dibuja sin ${preview.missing.join(", ")}: ese canal queda en negro. Podés elegir una imagen propia abajo.`);
    }
  };

  const save = (apply: boolean) =>
    run(async () => {
      const shader = selected();
      if (!shader) return;
      const entry = await api.saveShader(shader);
      await refreshCache();
      if (apply) await applyEntry(entry);
      else setStatus(`«${entry.name}» quedó guardado.`);
    });

  const applyCached = (entry: CachedShader) => run(() => applyEntry(entry));

  const copyBookmarklet = () =>
    run(async () => {
      await navigator.clipboard.writeText(BOOKMARKLET);
      setStatus("Marcador copiado: pegalo como dirección de un marcador nuevo.");
    });

  const importFile = (files: FileList | null) =>
    run(async () => {
      const file = files?.[0];
      if (!file) return;
      const shaders = await api.importJson(await file.text());
      shaders.reverse().forEach((s) => setImported((list) => [s, ...list.filter((o) => o.id !== s.id)]));
      setStatus(`${shaders.length === 1 ? "Se importó 1 shader" : `Se importaron ${shaders.length} shaders`} de ${file.name}.`);
      if (shaders.length > 0) await select(shaders[shaders.length - 1]);
    });

  /** Swaps the picture(s) of one input everywhere the shader reads them, and reloads the preview. */
  const replacePictures = (input: Input, files: FileList | null) =>
    run(async () => {
      const shader = selected();
      if (!shader || !files?.length) return;
      const list = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const paths = await Promise.all(list.map(async (f) => api.addPicture(await f.arrayBuffer())));
      let media: string[];
      if (input.kind === "cubemap") {
        if (paths.length !== 6) throw new Error("Un cubemap necesita las seis caras juntas: +X, -X, +Y, -Y, +Z, -Z.");
        media = api.cubeFaces(await api.addCubemap(paths));
      } else {
        media = paths.slice(0, 1);
      }
      const old = input.media?.[0];
      const program = {
        ...shader.program,
        passes: shader.program.passes.map((p) => ({
          ...p,
          inputs: p.inputs.map((i) => (i.kind === input.kind && i.media?.[0] === old ? { ...i, media } : i)),
        })),
      };
      const updated = { ...shader, program };
      setImported((l) => l.map((s) => (s.id === shader.id ? updated : s)));
      setResults((l) => l.map((s) => (s.id === shader.id ? updated : s)));
      await select(updated);
    });

  const pictureInputs = (shader: Shader) => {
    const seen = new Set<string>();
    return shader.program.passes
      .flatMap((p) => p.inputs.map((i) => ({ pass: p.kind === "buffer" ? `Buffer ${p.buffer}` : "Image", input: i })))
      .filter(({ input }) => {
        const key = input.media?.[0];
        if (input.kind === "buffer" || !key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  };

  const shaderList = (list: () => Shader[], empty: string) => (
    <For each={list()} fallback={<p class="muted">{empty}</p>}>
      {(shader) => (
        <article
          class="card"
          classList={{ selected: selected()?.id === shader.id, unsupported: !!shader.unsupported }}
          onClick={() => select(shader)}
        >
          <h3>{shader.name}</h3>
          <p class="author">por {shader.author || "autor desconocido"}</p>
          <p class="tags">
            <Show when={shader.unsupported} fallback={<span>{passSummary(shader)}</span>}>
              <span class="warning">No disponible: {shader.unsupported}</span>
            </Show>
          </p>
        </article>
      )}
    </For>
  );

  return (
    <div class="layout">
      <header>
        <nav>
          <button classList={{ active: tab() === "shadertoy" }} onClick={() => setTab("shadertoy")}>Shadertoy</button>
          <button classList={{ active: tab() === "paste" }} onClick={() => setTab("paste")}>Pegar código</button>
          <button classList={{ active: tab() === "file" }} onClick={() => setTab("file")}>Archivo</button>
          <button classList={{ active: tab() === "search" }} onClick={() => setTab("search")}>Buscar (API)</button>
          <button classList={{ active: tab() === "cache" }} onClick={() => setTab("cache")}>Mis shaders</button>
        </nav>
        <Show when={tab() === "search" && hasKey()}>
          <form onSubmit={(e) => { e.preventDefault(); search(0); }}>
            <input placeholder="Buscá en Shadertoy…" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
            <button type="submit" disabled={busy()}>Buscar</button>
          </form>
        </Show>
        <Updates />
        <About />
      </header>

      <Show when={qsbOk() === false}>
        <p class="warning">No encontré <code>qsb</code>: instalá Qt Shader Tools para poder guardar shaders.</p>
      </Show>

      <Show when={tab() === "search" && hasKey() === false}>
        <ApiKeyForm onSaved={recheckKey} />
      </Show>

      <main>
        <section class="list">
          <Show when={tab() === "shadertoy"}>
            <div class="intro">
              <h3>Desde tu navegador</h3>
              <p>
                Arrastrá este enlace a la barra de marcadores de tu navegador:{" "}
                <a class="bookmarklet" href={BOOKMARKLET} onClick={(e) => e.preventDefault()} draggable="true">
                  Shadertoy → fondo
                </a>
              </p>
              <p class="muted">
                Si no se deja arrastrar, tocá Copiar y creá un marcador a mano con eso como dirección.
              </p>
              <div class="actions">
                <button onClick={copyBookmarklet}>Copiar marcador</button>
              </div>
              <p>
                Después, en la página de un shader de shadertoy.com, tocá el marcador: baja un archivo{" "}
                <code>.shadertoy-wallpapers.json</code>. Cargalo acá y aparece con su vista previa.
              </p>
              <input type="file" accept=".json,application/json" onChange={(e) => importFile(e.currentTarget.files)} />
            </div>
            <div class="intro">
              <h3>Ventana de Shadertoy en la app</h3>
              <p class="muted">
                Shadertoy puede rechazar esta ventana (errores 403 al cargar un shader o al entrar a tu cuenta). Si te pasa,
                usá el marcador de arriba.
              </p>
              <div class="actions">
                <button onClick={() => run(api.openBrowser)}>Abrir Shadertoy</button>
                <button onClick={() => run(api.browserDevtools)} title="Consola y red de la ventana de Shadertoy">
                  Abrir inspector
                </button>
              </div>
              <Show when={browserLog().length > 0}>
                <details class="browser-log" open>
                  <summary>Errores de la ventana de Shadertoy ({browserLog().length})</summary>
                  <p class="muted">También quedan en ~/.local/share/shadertoy-wallpapers/browser.log.</p>
                  <For each={browserLog()}>
                    {(entry) => (
                      <pre>
                        [{entry.kind}] {entry.message}
                        {entry.source ? `\n${entry.source}` : ""}
                        {entry.page ? `\n${entry.page}` : ""}
                      </pre>
                    )}
                  </For>
                </details>
              </Show>
            </div>
            {shaderList(imported, "Todavía no trajiste ningún shader.")}
          </Show>
          <Show when={tab() === "paste"}>
            <PasteForm onImported={bring} onError={setStatus} />
          </Show>
          <Show when={tab() === "file"}>
            <div class="intro">
              <p>
                Cargá el JSON que baja el botón <b>Export</b> de tu perfil de Shadertoy (trae todos tus shaders), o una
                respuesta guardada de la API.
              </p>
              <input type="file" accept=".json,.txt,application/json" onChange={(e) => importFile(e.currentTarget.files)} />
            </div>
            {shaderList(imported, "Todavía no importaste ningún shader.")}
          </Show>
          <Show when={tab() === "search"}>
            <Show when={hasKey()}>
              {shaderList(results, "Buscá algo para ver resultados.")}
              <Show when={results().length > 0}>
                <div class="pager">
                  <button disabled={busy() || from() === 0} onClick={() => search(Math.max(0, from() - PAGE))}>Anterior</button>
                  <button disabled={busy()} onClick={() => search(from() + PAGE)}>Siguiente</button>
                </div>
              </Show>
            </Show>
            <p class="muted">
              Shadertoy sólo da API keys a cuentas Plata u Oro, con 1000 consultas por mes. Sin key, usá Shadertoy, pegá el
              código o cargá un archivo.
            </p>
          </Show>
          <Show when={tab() === "cache"}>
            <WallpaperOptions />
            <For each={cached()} fallback={<p class="muted">Todavía no guardaste ningún shader.</p>}>
              {(entry) => (
                <article
                  class="card"
                  classList={{ selected: selected()?.id === entry.id }}
                  onClick={() => showCached(entry)}
                >
                  <h3>{entry.name}</h3>
                  <p class="author">por {entry.author}</p>
                  <Show
                    when={confirmDelete() === entry.id}
                    fallback={
                      <div class="actions">
                        <button onClick={(e) => { e.stopPropagation(); applyCached(entry); }} disabled={busy()}>
                          Usar de fondo
                        </button>
                        <button onClick={(e) => { e.stopPropagation(); setConfirmDelete(entry.id); }} disabled={busy()}>
                          Borrar
                        </button>
                      </div>
                    }
                  >
                    <div class="actions">
                      <span>¿Borrar «{entry.name}»?</span>
                      <button class="danger" onClick={(e) => { e.stopPropagation(); remove(entry); }} disabled={busy()}>
                        Sí, borrar
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); setConfirmDelete(null); }}>No</button>
                    </div>
                  </Show>
                </article>
              )}
            </For>
          </Show>
        </section>

        <section class="preview">
          <div class="canvas">
            <canvas ref={canvas} />
            <Show when={previewNote()}>
              <p class="note">{previewNote()}</p>
            </Show>
          </div>
          <Show when={selected()}>
            {(shader) => (
              <div class="details">
                <h2>{shader().name}</h2>
                <p class="author">
                  por {shader().author || "autor desconocido"}
                  <Show when={shader().url}>
                    {" · "}<span class="muted">{shader().url.replace(/^https:\/\/www\./, "")}</span>
                  </Show>
                </p>
                <p class="description">{shader().description}</p>
                <Show when={pictureInputs(shader()).length > 0}>
                  <div class="pictures">
                    <p class="muted">
                      Si una imagen no se ve (Shadertoy no la dejó bajar), elegí una propia. Para un cubemap, elegí las seis
                      caras juntas, nombradas en orden +X, -X, +Y, -Y, +Z, -Z.
                    </p>
                    <For each={pictureInputs(shader())}>
                      {({ pass, input }) => (
                        <label class="picture">
                          {pass} · iChannel{input.channel} · {input.kind === "cubemap" ? "cubemap" : "imagen"}
                          <input
                            type="file"
                            accept="image/png,image/jpeg"
                            multiple={input.kind === "cubemap"}
                            disabled={busy()}
                            onChange={(e) => replacePictures(input, e.currentTarget.files)}
                          />
                        </label>
                      )}
                    </For>
                  </div>
                </Show>
                {/* On Mis shaders the list already shows these options. */}
                <Show when={tab() !== "cache"}>
                  <WallpaperOptions />
                </Show>
                <Show
                  when={savedEntry()}
                  fallback={
                    <div class="actions">
                      <button disabled={busy() || !qsbOk() || !!shader().unsupported} onClick={() => save(false)}>
                        Guardar
                      </button>
                      <button disabled={busy() || !qsbOk() || !!shader().unsupported} onClick={() => save(true)}>
                        Guardar y usar de fondo
                      </button>
                    </div>
                  }
                >
                  {(entry) => (
                    <div class="actions">
                      <button disabled={busy()} onClick={() => applyCached(entry())}>
                        Usar de fondo
                      </button>
                      <button disabled={busy() || !qsbOk()} onClick={() => save(false)}>
                        Guardar de nuevo
                      </button>
                      <span class="muted">Ya está en Mis shaders.</span>
                    </div>
                  )}
                </Show>
              </div>
            )}
          </Show>
        </section>
      </main>

      <footer classList={{ busy: busy() }}>{busy() ? "Trabajando…" : status()}</footer>
    </div>
  );
}

/** "1 pasada", "3 pasadas · texturas" … so complex shaders are visible at a glance. */
function passSummary(shader: Shader) {
  const passes = shader.program.passes.length;
  const inputs = shader.program.passes.flatMap((p) => p.inputs);
  const parts = [passes === 1 ? "1 pasada" : `${passes} pasadas`];
  if (inputs.some((i) => i.kind === "texture")) parts.push("texturas");
  if (inputs.some((i) => i.kind === "cubemap")) parts.push("cubemap");
  if (shader.program.passes.some((p) => p.kind === "cubemap")) parts.push("Cube A");
  if (shader.program.passes.some((p) => p.kind === "volume")) parts.push("Volume A");
  if (inputs.some((i) => i.kind === "volume")) parts.push("volumen");
  if (inputs.some((i) => i.kind === "video")) parts.push("video");
  if (inputs.some((i) => i.kind === "keyboard")) parts.push("teclado");
  return parts.join(" · ");
}

function ApiKeyForm(props: { onSaved: () => void }) {
  const [key, setKey] = createSignal("");
  const [error, setError] = createSignal("");
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    try {
      await api.setApiKey(key());
      setKey("");
      props.onSaved();
    } catch (err) {
      setError(String(err));
    }
  };
  return (
    <form class="api-key" onSubmit={submit}>
      <p>
        Si tenés API key de Shadertoy (shadertoy.com → tu perfil → Apps), pegala acá para buscar desde la app. Queda en el
        llavero del sistema, no en un archivo.
      </p>
      <input type="password" autocomplete="off" value={key()} onInput={(e) => setKey(e.currentTarget.value)} />
      <button type="submit">Guardar</button>
      <Show when={error()}>
        <p class="warning">{error()}</p>
      </Show>
    </form>
  );
}
