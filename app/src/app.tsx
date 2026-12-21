import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import * as api from "./api";
import type { CachedShader, Shader } from "./api";
import { Preview } from "./preview";

const PAGE = 12;

export default function App() {
  const [hasKey, { refetch: recheckKey }] = createResource(api.hasApiKey);
  const [qsbOk] = createResource(api.qsbAvailable);
  const [cached, { refetch: refreshCache }] = createResource(api.listCached);
  const [tab, setTab] = createSignal<"search" | "cache">("search");
  const [query, setQuery] = createSignal("");
  const [results, setResults] = createSignal<Shader[]>([]);
  const [from, setFrom] = createSignal(0);
  const [selected, setSelected] = createSignal<Shader | null>(null);
  const [busy, setBusy] = createSignal(false);
  const [status, setStatus] = createSignal("");

  let canvas!: HTMLCanvasElement;
  let preview: Preview | null = null;

  onMount(() => {
    try {
      preview = new Preview(canvas);
    } catch (e) {
      setStatus(String(e));
    }
  });
  onCleanup(() => preview?.dispose());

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

  const search = (offset: number) =>
    run(async () => {
      const page = await api.searchShaders(query(), offset, PAGE);
      setFrom(offset);
      setResults(page);
      if (page.length === 0) setStatus("No hay más resultados.");
    });

  const select = async (shader: Shader) => {
    setSelected(shader);
    setStatus("");
    if (shader.unsupported) {
      preview?.clear();
      setStatus(`«${shader.name}» no se puede usar de fondo todavía: ${shader.unsupported}.`);
      return;
    }
    const log = await preview?.load(shader.program, api.media);
    if (selected()?.id !== shader.id) return;
    setStatus(log ? `La vista previa no compila: ${log}` : "");
  };

  const save = (apply: boolean) =>
    run(async () => {
      const shader = selected();
      if (!shader) return;
      const entry = await api.saveShader(shader.id);
      await refreshCache();
      if (apply) await api.applyWallpaper(entry.id);
      setStatus(apply ? `«${entry.name}» de ${entry.author} ya es tu fondo.` : `«${entry.name}» quedó guardado.`);
    });

  const applyCached = (entry: CachedShader) =>
    run(async () => {
      await api.applyWallpaper(entry.id);
      setStatus(`«${entry.name}» de ${entry.author} ya es tu fondo.`);
    });

  return (
    <div class="layout">
      <header>
        <nav>
          <button classList={{ active: tab() === "search" }} onClick={() => setTab("search")}>Buscar</button>
          <button classList={{ active: tab() === "cache" }} onClick={() => setTab("cache")}>Mis shaders</button>
        </nav>
        <Show when={tab() === "search" && hasKey()}>
          <form onSubmit={(e) => { e.preventDefault(); search(0); }}>
            <input placeholder="Buscá en Shadertoy…" value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
            <button type="submit" disabled={busy()}>Buscar</button>
          </form>
        </Show>
      </header>

      <Show when={qsbOk() === false}>
        <p class="warning">No encontré <code>qsb</code>: instalá Qt Shader Tools para poder guardar shaders.</p>
      </Show>

      <Show when={hasKey() === false}>
        <ApiKeyForm onSaved={recheckKey} />
      </Show>

      <main>
        <section class="list">
          <Show when={tab() === "search"} fallback={
            <For each={cached()} fallback={<p class="muted">Todavía no guardaste ningún shader.</p>}>
              {(entry) => (
                <article class="card">
                  <h3>{entry.name}</h3>
                  <p class="author">por {entry.author}</p>
                  <button onClick={() => applyCached(entry)} disabled={busy()}>Usar de fondo</button>
                </article>
              )}
            </For>
          }>
            <For each={results()}>
              {(shader) => (
                <article
                  class="card"
                  classList={{ selected: selected()?.id === shader.id, unsupported: !!shader.unsupported }}
                  onClick={() => select(shader)}
                >
                  <h3>{shader.name}</h3>
                  <p class="author">por {shader.author}</p>
                  <p class="tags">
                    <Show when={shader.unsupported} fallback={<span>{passSummary(shader)}</span>}>
                      <span class="warning">No disponible: {shader.unsupported}</span>
                    </Show>
                  </p>
                </article>
              )}
            </For>
            <Show when={results().length > 0}>
              <div class="pager">
                <button disabled={busy() || from() === 0} onClick={() => search(Math.max(0, from() - PAGE))}>Anterior</button>
                <button disabled={busy()} onClick={() => search(from() + PAGE)}>Siguiente</button>
              </div>
            </Show>
          </Show>
        </section>

        <section class="preview">
          <canvas ref={canvas} />
          <Show when={selected()}>
            {(shader) => (
              <div class="details">
                <h2>{shader().name}</h2>
                <p class="author">
                  por {shader().author} · <span class="muted">shadertoy.com/view/{shader().id}</span>
                </p>
                <p class="description">{shader().description}</p>
                <div class="actions">
                  <button disabled={busy() || !qsbOk() || !!shader().unsupported} onClick={() => save(false)}>
                    Guardar
                  </button>
                  <button disabled={busy() || !qsbOk() || !!shader().unsupported} onClick={() => save(true)}>
                    Guardar y usar de fondo
                  </button>
                </div>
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
        Pegá tu API key de Shadertoy (la sacás en shadertoy.com → tu perfil → Apps). Queda en el llavero del
        sistema, no en un archivo.
      </p>
      <input type="password" autocomplete="off" value={key()} onInput={(e) => setKey(e.currentTarget.value)} />
      <button type="submit">Guardar</button>
      <Show when={error()}>
        <p class="warning">{error()}</p>
      </Show>
    </form>
  );
}
