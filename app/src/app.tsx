import { createEffect, createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import * as api from "./api";
import { About } from "./about";
import { ReportDialog, reportProblem } from "./report";
import { checkForUpdate, updateError, Updates } from "./updates";
import { loadScreens, screensError, wallpaperChoice, WallpaperOptions } from "./wallpaper";
import type { CachedShader, Input, Shader, ShaderRef } from "./api";
import { BOOKMARKLET } from "./bookmarklet";
import { EXAMPLE_GROUPS, EXAMPLES, exampleOf } from "./examples/index.ts";
import { GraphCanvas } from "./graph/canvas.tsx";
import { blame } from "./graph/generate.ts";
import { createEditor } from "./graph/state.ts";
import PasteForm from "./paste";
import { Preview } from "./preview";
import { dropThumb, keepThumb, thumb } from "./thumbs";
import icon from "../src-tauri/icons/icon.svg";

const PAGE = 12;

/** The ways of bringing a shader; the other sections are Mis shaders and the node editor. */
type Way = "shadertoy" | "paste" | "file" | "search";
type Tab = Way | "cache" | "examples" | "editor";

/** How long the graph has to stay still before the preview compiles it again. */
const LIVE_AFTER = 60;

const WAYS: [Way, string][] = [
  ["shadertoy", "Shadertoy"],
  ["paste", "Pegar código"],
  ["file", "Archivo"],
  ["search", "Buscar (API)"],
];

export default function App() {
  const [hasKey, { refetch: recheckKey }] = createResource(api.hasApiKey);
  const [qsbOk] = createResource(api.qsbAvailable);
  const [cached, { refetch: refreshCache }] = createResource(api.listCached);
  const [tab, setTab] = createSignal<Tab>("cache");
  /** The way Traer un shader goes back to. */
  const [way, setWay] = createSignal<Way>("shadertoy");
  /** The side Mis shaders goes back to: what was saved, or what comes with the app. */
  const [shelf, setShelf] = createSignal<"cache" | "examples">("cache");
  const [query, setQuery] = createSignal("");
  const [results, setResults] = createSignal<Shader[]>([]);
  /** Shaders brought from a JSON file (the bookmark's included) or the paste form. */
  const [imported, setImported] = createSignal<Shader[]>([]);
  const [from, setFrom] = createSignal(0);
  const [selected, setSelected] = createSignal<Shader | null>(null);
  const [busy, setBusy] = createSignal(false);
  /** The line at the bottom. A failure keeps the shader it is about, for the report. */
  const [status, show] = createSignal<{ text: string; failed?: boolean; shader?: ShaderRef | null }>({ text: "" });
  const setStatus = (text: string) => show({ text });
  const fail = (text: string, shader = selectedRef()) => show({ text, failed: true, shader });
  const [keyError, setKeyError] = createSignal("");
  /** Shown over the preview whenever it has nothing to draw, so it never sits there black. */
  const [previewNote, setPreviewNote] = createSignal("Elegí un shader para verlo acá.");

  /** Whether a section was already picked, by the user or by the first look at the cache. */
  let picked = false;
  const go = (next: Tab) => {
    picked = true;
    if (next === "cache" || next === "examples") setShelf(next);
    else if (next !== "editor") setWay(next);
    setTab(next);
  };
  const collection = () => tab() === "cache" || tab() === "examples";
  const bringing = () => !collection() && tab() !== "editor";
  // The app opens on the collection once there is one, and on the examples before that.
  createEffect(() => {
    if (cached.state !== "ready" || picked) return;
    go(cached().length ? "cache" : "examples");
    if (!cached().length && preview) void select(EXAMPLES[0].shader);
  });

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
      (e) => fail(`No pude instalar el fondo de Plasma: ${e}`),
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
      fail(`Sin vista previa: ${previewError}. El fondo de Plasma no usa WebGL: se puede guardar y usar igual.`);
      setPreviewNote(`Sin vista previa: ${reason}`);
    }
  });
  onCleanup(() => preview?.dispose());

  const editor = createEditor();
  /** What the preview shows of the editor's graph; empty when it shows something else. */
  let live = "";
  let liveRun = 0;
  // The preview follows the graph: every change that alters the shader compiles it again.
  createEffect(() => {
    if (tab() !== "editor") return;
    const { code, inputs, problems } = editor.generated();
    const timer = setTimeout(() => void follow(), LIVE_AFTER);
    onCleanup(() => clearTimeout(timer));
    const follow = async () => {
      const shader = editor.shader();
      const first = live === "";
      setSelected(shader);
      const now = JSON.stringify([code, inputs]);
      if (now === live || !preview) return;
      if (problems.some((p) => p.error)) {
        // What was there last stays while something is being fixed, if it was this shader's.
        if (first) preview.clear();
        if (first) setPreviewNote("El shader tiene un error: está marcado en el grafo.");
        return;
      }
      const run = ++liveRun;
      live = now;
      let log: string | null;
      try {
        log = await preview.load(shader.program, api.media, !first);
      } catch (e) {
        log = String(e);
      }
      if (run !== liveRun) return;
      editor.setCompileProblems(log ? blame(log, editor.generated().lines) : preview.missing.map((m) => ({ text: `No se pudo leer una imagen: ${m}`, error: false })));
      if (!log) setPreviewNote("");
      else if (first) setPreviewNote("El shader no compila: el nodo está marcado en el grafo.");
    };
  });

  /** Another graph, or a new one, that waits for a yes to drop changes that are not saved. */
  const [replacing, setReplacing] = createSignal<{ what: string; go: () => void } | null>(null);
  const replaceGraph = (what: string, open: () => void) => {
    const start = () => {
      setReplacing(null);
      live = "";
      open();
    };
    go("editor");
    if (editor.dirty()) setReplacing({ what, go: start });
    else start();
  };
  const editSaved = (entry: CachedShader) =>
    run(async () => {
      // The one already open keeps what was changed in it.
      if (editor.info.id === entry.id && editor.dirty()) return go("editor");
      const example = exampleOf(entry.id);
      if (example) return editExample(example.shader);
      const shader = await api.cachedShader(entry.id);
      replaceGraph(`abrir «${entry.name}»`, () => {
        try {
          editor.openSaved(shader);
        } catch (e) {
          fail(`No pude abrir «${entry.name}» en el editor: ${e instanceof Error ? e.message : e}.`);
        }
      });
    }, entry);

  /** Opens a copy: the example itself stays as it came, also where it is already saved. */
  const editExample = (shader: Shader) => replaceGraph(`abrir una copia de «${shader.name}»`, () => editor.openCopy(shader));

  const editLabel = (id: string) => (exampleOf(id) ? "Editar una copia" : "Editar");

  const applyExample = (shader: Shader) =>
    run(async () => {
      const entry = await api.saveShader(shader);
      setShelf("cache");
      await refreshCache();
      await applyEntry(entry);
    }, shader);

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
      if (editor.info.id === entry.id) editor.markUnsaved();
      dropThumb(entry.id);
      await refreshCache();
      setStatus(`«${entry.name}» quedó borrado.`);
    }, entry);

  const run = async (task: () => Promise<void>, about?: { id: string }) => {
    setBusy(true);
    setStatus("");
    try {
      await task();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e), about && { id: about.id, summary: "" });
    } finally {
      setBusy(false);
    }
  };

  /** Adds a shader to the imported list (replacing an older copy) and shows it. */
  const bring = (shader: Shader) => {
    setImported((list) => [shader, ...list.filter((s) => s.id !== shader.id)]);
    select(shader);
  };

  const pictureOf = (id: string) => thumb(id) ?? exampleOf(id)?.picture;

  /** Shows a saved shader in the preview, with its passes read back from the cache. */
  const showCached = (entry: CachedShader) =>
    run(async () => {
      if (selected()?.id === entry.id) return;
      await select(await api.cachedShader(entry.id));
    }, entry);

  /** The selected shader is already saved: its page offers using it, not saving it again. */
  const savedEntry = () => cached()?.find((e) => e.id === selected()?.id);

  const search = (offset: number) =>
    run(async () => {
      const page = await api.searchShaders(query(), offset, PAGE);
      setFrom(offset);
      setResults(page);
      if (page.length === 0) setStatus("No hay más resultados.");
    });

  const selectedRef = (): ShaderRef | null => {
    const shader = selected();
    return shader && { id: shader.id, summary: passSummary(shader) };
  };

  /** Starts a report with every error on screen and the shader it is about. */
  const report = () => {
    const { text, failed, shader } = status();
    const errors = [failed ? text : "", updateError(), screensError(), keyError()].filter((e) => e);
    if (previewError && !text.includes(previewError)) errors.push(`Sin vista previa: ${previewError}`);
    reportProblem({ error: errors.join("\n"), shader: failed && shader ? shader : selectedRef() });
  };

  /** The picture of the shader in the preview, kept until it is saved. */
  let picture: { id: string; data: string } | null = null;
  const takePicture = async (id: string) => {
    const data = await preview?.picture();
    if (!data) return;
    picture = { id, data };
    if (cached()?.some((e) => e.id === id)) keepThumb(id, data);
  };

  const select = async (shader: Shader) => {
    live = "";
    liveRun++;
    setSelected(shader);
    setStatus(shader.unsupported ? `«${shader.name}» no se puede usar de fondo todavía: ${shader.unsupported}.` : "");
    if (!preview) {
      fail(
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
      if (!shader.unsupported) fail(`La vista previa no compila: ${log}`);
    } else {
      setPreviewNote("");
      void takePicture(shader.id);
      if (preview.missing.length > 0 && !shader.unsupported)
        fail(`La vista previa dibuja sin ${preview.missing.join(", ")}: ese canal queda en negro. Podés elegir una imagen propia abajo.`);
    }
  };

  const save = (apply: boolean) =>
    run(async () => {
      const editing = tab() === "editor";
      const shader = editing ? editor.shader() : selected();
      if (!shader) return;
      if (editing) {
        if (!shader.author) throw new Error("Poné tu nombre como autor: el fondo siempre lo muestra.");
        if (editor.problems().some((p) => p.error)) throw new Error("El shader tiene un error: arreglalo antes de guardar.");
      }
      const made = editor.now();
      const entry = await api.saveShader(shader);
      // The next look at Mis shaders is for this one.
      setShelf("cache");
      // From the cards' page too: it may be the same shader the editor has open.
      if (editing || (shader.graph && editor.info.id === entry.id)) editor.markSaved(made);
      if (editing) setSelected(shader);
      if (picture?.id === entry.id) keepThumb(entry.id, picture.data);
      await refreshCache();
      if (editing) void takePicture(entry.id);
      if (apply) await applyEntry(entry);
      else setStatus(`«${entry.name}» quedó guardado.`);
    });

  const applyCached = (entry: CachedShader) => run(() => applyEntry(entry), entry);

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

  /** What was brought since the app opened, whichever way it came. */
  const broughtList = () => (
    <Show when={imported().length > 0}>
      <h3>Recién traídos</h3>
      {shaderList(imported, "")}
    </Show>
  );

  return (
    <div class="layout">
      <header>
        <div class="brand">
          <img src={icon} alt="" width="36" height="36" />
          <div>
            <span>Ñandutí</span>
            <small>inspirado en Shadertoy</small>
          </div>
        </div>
        <nav aria-label="Secciones">
          <button aria-pressed={collection()} onClick={() => go(shelf())}>Mis shaders</button>
          <button aria-pressed={bringing()} onClick={() => go(way())}>Traer<span> un shader</span></button>
          <button aria-pressed={tab() === "editor"} onClick={() => go("editor")}>Crear<span> un shader</span></button>
        </nav>
        <Updates />
        <About onReport={report} />
      </header>

      <Show when={qsbOk() === false}>
        <p class="notice">No encontré <code>qsb</code>: instalá Qt Shader Tools para poder guardar shaders.</p>
      </Show>

      <main classList={{ pasting: tab() === "paste", editing: tab() === "editor" }}>
        <Show when={tab() === "editor"}>
          <section class="graph-side">
            <Show when={replacing()}>
              {(next) => (
                <p class="graph-ask">
                  <span>«{editor.info.name.trim() || "Sin nombre"}» tiene cambios sin guardar. ¿Los descarto para {next().what}?</span>
                  <button class="danger" onClick={() => next().go()}>Sí, descartar</button>
                  <button onClick={() => setReplacing(null)}>No</button>
                </p>
              )}
            </Show>
            <GraphCanvas
              editor={editor}
              onError={fail}
              onSave={() => save(false)}
              onNew={() => replaceGraph("empezar uno nuevo", editor.startNew)}
            />
          </section>
        </Show>
        <section class="list" hidden={tab() === "editor"}>
          <Show when={bringing()}>
            <h2>Traé un shader</h2>
            <div class="ways" role="group" aria-label="De dónde">
              <For each={WAYS}>
                {([id, name]) => (
                  <button aria-pressed={tab() === id} onClick={() => go(id)}>{name}</button>
                )}
              </For>
            </div>
          </Show>
          <Show when={tab() === "shadertoy"}>
            <ol class="steps">
              <li>
                <p>Arrastrá este marcador a la barra de tu navegador:</p>
                <a class="bookmarklet" href={BOOKMARKLET} onClick={(e) => e.preventDefault()} draggable="true">
                  Shadertoy → fondo
                </a>
                <p class="muted">
                  Si no se deja arrastrar, copialo y creá un marcador a mano con eso como dirección.
                </p>
                <button onClick={copyBookmarklet}>Copiar marcador</button>
              </li>
              <li>
                <p>Abrí Shadertoy en tu navegador de siempre y entrá a la página de un shader.</p>
                <button onClick={() => run(api.openBrowser)}>Abrir Shadertoy</button>
              </li>
              <li>
                <p>
                  Ahí tocá el marcador: baja un archivo <code>.shadertoy-wallpapers.json</code>. Cargalo acá y aparece con
                  su vista previa.
                </p>
                <input type="file" accept=".json,application/json" onChange={(e) => importFile(e.currentTarget.files)} />
              </li>
            </ol>
            {broughtList()}
          </Show>
          <Show when={tab() === "paste"}>
            <PasteForm onImported={bring} onMissing={setStatus} onError={fail} />
          </Show>
          <Show when={tab() === "file"}>
            <div class="intro">
              <p>
                Cargá el JSON que baja el botón <b>Export</b> de tu perfil de Shadertoy (trae todos tus shaders), o una
                respuesta guardada de la API.
              </p>
              <input type="file" accept=".json,.txt,application/json" onChange={(e) => importFile(e.currentTarget.files)} />
            </div>
            {broughtList()}
          </Show>
          <Show when={tab() === "search"}>
            <Show when={hasKey() === false}>
              <ApiKeyForm onSaved={recheckKey} error={keyError()} onError={setKeyError} />
            </Show>
            <Show when={hasKey()}>
              <form class="search" onSubmit={(e) => { e.preventDefault(); search(0); }}>
                <input placeholder="Buscá en Shadertoy…" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
                <button type="submit" class="primary" disabled={busy()}>Buscar</button>
              </form>
              {shaderList(results, "Buscá algo para ver resultados.")}
              <Show when={results().length > 0}>
                <div class="actions">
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
          <Show when={collection()}>
            <h2>Mis shaders</h2>
            <div class="ways" role="group" aria-label="Cuáles">
              <button aria-pressed={tab() === "cache"} onClick={() => go("cache")}>Guardados</button>
              <button aria-pressed={tab() === "examples"} onClick={() => go("examples")}>Ejemplos</button>
            </div>
          </Show>
          <Show when={tab() === "examples"}>
            <p class="muted">Vienen con la app. Usalos como están, o editá una copia y hacela tuya.</p>
            <For each={EXAMPLE_GROUPS}>
              {(group) => (
                <>
                  <h3 class="group">{group}</h3>
                  <For each={EXAMPLES.filter((e) => e.group === group)}>
                    {({ shader, picture }) => (
                      <article class="card saved" classList={{ selected: selected()?.id === shader.id }} onClick={() => select(shader)}>
                        <img class="thumb" src={picture || icon} classList={{ none: !picture }} alt="" />
                        <div class="who">
                          <h3>{shader.name}</h3>
                          <p class="author">por {shader.author}</p>
                        </div>
                        <div class="actions">
                          <button onClick={(e) => { e.stopPropagation(); applyExample(shader); }} disabled={busy() || !qsbOk()}>
                            Usar de fondo
                          </button>
                          <Show when={shader.graph}>
                            <button onClick={(e) => { e.stopPropagation(); editExample(shader); }}>Editar una copia</button>
                          </Show>
                        </div>
                      </article>
                    )}
                  </For>
                </>
              )}
            </For>
          </Show>
          <Show when={tab() === "cache"}>
            <For
              each={cached()}
              fallback={
                <Show when={cached()}>
                  <div class="intro">
                    <p class="muted">Todavía no guardaste ningún shader.</p>
                    <button class="primary" onClick={() => go("examples")}>Ver los ejemplos</button>
                    <button onClick={() => go(way())}>Traer un shader</button>
                    <button onClick={() => go("editor")}>Crear un shader</button>
                  </div>
                </Show>
              }
            >
              {(entry) => (
                <article
                  class="card saved"
                  classList={{ selected: selected()?.id === entry.id }}
                  onClick={() => showCached(entry)}
                >
                  <img class="thumb" src={pictureOf(entry.id) ?? icon} classList={{ none: !pictureOf(entry.id) }} alt="" />
                  <div class="who">
                    <h3>{entry.name}</h3>
                    <p class="author">por {entry.author}</p>
                  </div>
                  <Show
                    when={confirmDelete() === entry.id}
                    fallback={
                      <div class="actions">
                        <button onClick={(e) => { e.stopPropagation(); applyCached(entry); }} disabled={busy()}>
                          Usar de fondo
                        </button>
                        <Show when={entry.graph}>
                          <button onClick={(e) => { e.stopPropagation(); editSaved(entry); }} disabled={busy()}>
                            {editLabel(entry.id)}
                          </button>
                        </Show>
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
          {/* The icon's monitor, as on the project's page. */}
          <div class="screen">
            <div class="canvas" classList={{ empty: !selected() }}>
              <canvas ref={canvas} />
              <Show when={previewNote()}>
                <p class="note"><span>{previewNote()}</span></p>
              </Show>
            </div>
          </div>
          <div class="details">
            <Show when={tab() === "editor"}>
              <div class="title">
                <div class="naming">
                  <label>
                    Nombre
                    <input value={editor.info.name} placeholder="Sin nombre" onInput={(e) => editor.rename("name", e.currentTarget.value)} />
                  </label>
                  <label>
                    Autor
                    <input value={editor.info.author} placeholder="Tu nombre" onInput={(e) => editor.rename("author", e.currentTarget.value)} />
                  </label>
                </div>
                <div class="actions">
                  <button class="primary" disabled={busy() || !qsbOk()} onClick={() => save(true)}>
                    Guardar y usar de fondo
                  </button>
                  <button disabled={busy() || !qsbOk()} onClick={() => save(false)}>
                    Guardar
                  </button>
                  <span class="muted state">{editor.dirty() ? "Tiene cambios sin guardar." : cached()?.some((e) => e.id === editor.info.id) ? "Está en Mis shaders." : ""}</span>
                </div>
              </div>
            </Show>
            <Show when={tab() !== "editor" && selected()}>
              {(shader) => (
                <div class="title">
                  <div class="who">
                    <h2>{shader().name}</h2>
                    <p class="author">
                      por {shader().author || "autor desconocido"}
                      <Show when={shader().url}>
                        {" · "}<span class="muted">{shader().url.replace(/^https:\/\/www\./, "")}</span>
                      </Show>
                    </p>
                  </div>
                  <Show
                    when={savedEntry()}
                    fallback={
                      <div class="actions">
                        <button class="primary" disabled={busy() || !qsbOk() || !!shader().unsupported} onClick={() => save(true)}>
                          Guardar y usar de fondo
                        </button>
                        <button disabled={busy() || !qsbOk() || !!shader().unsupported} onClick={() => save(false)}>
                          Guardar
                        </button>
                        <Show when={shader().graph}>
                          <button onClick={() => editExample(shader())}>Editar una copia</button>
                        </Show>
                      </div>
                    }
                  >
                    {(entry) => (
                      <div class="actions">
                        <button class="primary" disabled={busy()} onClick={() => applyCached(entry())}>
                          Usar de fondo
                        </button>
                        <Show when={entry().graph}>
                          <button disabled={busy()} onClick={() => editSaved(entry())}>
                            {editLabel(entry().id)}
                          </button>
                        </Show>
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
            <WallpaperOptions />
            <Show when={tab() !== "editor" && selected()}>
              {(shader) => (
                <>
                  <Show when={shader().description}>
                    <p class="description">{shader().description}</p>
                  </Show>
                  <Show when={pictureInputs(shader()).length > 0}>
                    <div class="pictures">
                      <h3>Imágenes del shader</h3>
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
                </>
              )}
            </Show>
          </div>
        </section>
      </main>

      <footer classList={{ busy: busy() }}>
        <p>{busy() ? "Trabajando…" : status().text}</p>
        <button classList={{ failed: !busy() && status().failed }} onClick={report}>Reportar un problema</button>
      </footer>
      <ReportDialog />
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
  if (shader.graph) parts.push("hecho en el editor");
  return parts.join(" · ");
}

function ApiKeyForm(props: { onSaved: () => void; error: string; onError: (message: string) => void }) {
  const [key, setKey] = createSignal("");
  onCleanup(() => props.onError(""));
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    try {
      await api.setApiKey(key());
      setKey("");
      props.onSaved();
    } catch (err) {
      props.onError(String(err));
    }
  };
  return (
    <form class="api-key" onSubmit={submit}>
      <p>
        Si tenés API key de Shadertoy (shadertoy.com → tu perfil → Apps), pegala acá para buscar desde la app. Queda en el
        llavero del sistema, no en un archivo.
      </p>
      <input type="password" autocomplete="off" aria-label="API key" value={key()} onInput={(e) => setKey(e.currentTarget.value)} />
      <button type="submit" class="primary">Guardar</button>
      <Show when={props.error}>
        <p class="warning">{props.error}</p>
      </Show>
    </form>
  );
}
