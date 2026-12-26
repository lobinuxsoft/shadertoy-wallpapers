// Backup for when Shadertoy's pages cannot be read: the user pastes each tab from the editor
// and says what each channel reads. The form writes the same JSON the API gives, so the app
// imports it like any other shader.

import { createSignal, For, Index, Show } from "solid-js";
import { createStore } from "solid-js/store";
import * as api from "./api";
import type { BufferName, Shader } from "./api";

type ChannelKind = "none" | "buffer" | "texture" | "cubemap";

interface Channel {
  kind: ChannelKind;
  buffer: BufferName;
  media: string[];
  filter: "nearest" | "linear" | "mipmap";
  wrap: "clamp" | "repeat";
  vflip: boolean;
}

interface PassForm {
  name: string;
  /** Buffers start off; Image is always on. */
  enabled: boolean;
  code: string;
  channels: Channel[];
}

const BUFFERS: BufferName[] = ["A", "B", "C", "D"];
/** Output ids Shadertoy gives buffers A to D. */
const BUFFER_IDS: Record<BufferName, number> = { A: 257, B: 258, C: 259, D: 260 };

const emptyChannel = (): Channel => ({
  kind: "none",
  buffer: "A",
  media: [],
  filter: "linear",
  wrap: "clamp",
  vflip: true,
});

/** Shadertoy's own defaults when a channel is set to that kind. */
const defaults: Record<ChannelKind, Partial<Channel>> = {
  none: {},
  buffer: { filter: "linear", wrap: "clamp", vflip: true },
  texture: { filter: "mipmap", wrap: "repeat", vflip: true },
  cubemap: { filter: "mipmap", wrap: "clamp", vflip: false },
};

const STARTER = `void mainImage(out vec4 fragColor, in vec2 fragCoord)
{
    vec2 uv = fragCoord / iResolution.xy;
    fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);
}
`;

/** "https://www.shadertoy.com/view/XsXXDn", "XsXXDn" or nothing. */
export function shaderIdFromLink(text: string): string | null {
  const trimmed = text.trim();
  const fromUrl = trimmed.match(/shadertoy\.com\/(?:view|embed)\/([A-Za-z0-9]{6})/);
  if (fromUrl) return fromUrl[1];
  return /^[A-Za-z0-9]{6}$/.test(trimmed) ? trimmed : null;
}

async function pictures(files: FileList | null): Promise<string[]> {
  const list = [...(files ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return Promise.all(list.map(async (file) => api.addPicture(await file.arrayBuffer())));
}

export default function PasteForm(props: { onImported: (shader: Shader) => void; onMissing: (message: string) => void; onError: (message: string) => void }) {
  const [name, setName] = createSignal("");
  const [author, setAuthor] = createSignal("");
  const [link, setLink] = createSignal("");
  const [common, setCommon] = createSignal("");
  const [passes, setPasses] = createStore<PassForm[]>([
    ...BUFFERS.map((b) => ({ name: `Buffer ${b}`, enabled: false, code: STARTER, channels: [0, 1, 2, 3].map(emptyChannel) })),
    { name: "Image", enabled: true, code: STARTER, channels: [0, 1, 2, 3].map(emptyChannel) },
  ]);

  const setKind = (pass: number, channel: number, kind: ChannelKind) =>
    setPasses(pass, "channels", channel, { ...defaults[kind], kind, media: [] });

  const choosePictures = async (pass: number, channel: number, files: FileList | null) => {
    try {
      const kind = passes[pass].channels[channel].kind;
      const paths = await pictures(files);
      if (kind === "cubemap") {
        if (paths.length !== 6) throw new Error("elegí las seis caras juntas (+X, -X, +Y, -Y, +Z, -Z)");
        const first = await api.addCubemap(paths);
        setPasses(pass, "channels", channel, "media", api.cubeFaces(first));
      } else {
        setPasses(pass, "channels", channel, "media", paths.slice(0, 1));
      }
    } catch (e) {
      props.onError(String(e));
    }
  };

  const build = () => {
    const id = shaderIdFromLink(link()) ?? "";
    const renderpass: object[] = [];
    if (common().trim()) renderpass.push({ type: "common", name: "Common", code: common(), inputs: [], outputs: [] });
    passes.forEach((pass, index) => {
      if (!pass.enabled) return;
      const buffer = index < 4 ? BUFFERS[index] : null;
      const inputs = pass.channels.flatMap((c, channel): object[] => {
        const sampler = { filter: c.filter, wrap: c.wrap, vflip: String(c.vflip) };
        if (c.kind === "buffer") return [{ ctype: "buffer", id: BUFFER_IDS[c.buffer], channel, sampler }];
        if ((c.kind === "texture" || c.kind === "cubemap") && c.media.length > 0) {
          return [{ ctype: c.kind, src: c.media[0], channel, sampler }];
        }
        return [];
      });
      renderpass.push({
        type: buffer ? "buffer" : "image",
        name: pass.name,
        code: pass.code,
        inputs,
        outputs: buffer ? [{ id: BUFFER_IDS[buffer], channel: 0 }] : [{ id: 37, channel: 0 }],
      });
    });
    return { info: { id, name: name().trim(), username: author().trim(), description: "" }, renderpass };
  };

  const missingPictures = () =>
    passes.some((p) => p.enabled && p.channels.some((c) => (c.kind === "texture" || c.kind === "cubemap") && c.media.length === 0));

  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    if (!author().trim()) return props.onMissing("Poné el autor: el fondo siempre lo muestra.");
    if (missingPictures()) return props.onMissing("Hay un canal de textura o cubemap sin imagen elegida.");
    try {
      const [shader] = await api.importJson(JSON.stringify(build()));
      props.onImported(shader);
    } catch (err) {
      props.onError(String(err));
    }
  };

  return (
    <form class="paste" onSubmit={submit}>
      <p class="muted">
        Copiá cada pestaña del editor de Shadertoy. Los canales (iChannel0 a 3) los ves abajo del código en el
        editor; elegí lo mismo acá.
      </p>
      <label>Nombre <input value={name()} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <label>Autor <input required value={author()} onInput={(e) => setAuthor(e.currentTarget.value)} /></label>
      <label>
        Enlace o id (opcional)
        <input placeholder="https://www.shadertoy.com/view/…" value={link()} onInput={(e) => setLink(e.currentTarget.value)} />
      </label>

      <details>
        <summary>Common</summary>
        <textarea spellcheck={false} value={common()} onInput={(e) => setCommon(e.currentTarget.value)} />
      </details>

      <Index each={passes}>
        {(pass, index) => (
          <fieldset classList={{ off: !pass().enabled }}>
            <legend>
              <Show when={index < 4} fallback={pass().name}>
                <label class="inline">
                  <input
                    type="checkbox"
                    checked={pass().enabled}
                    onChange={(e) => setPasses(index, "enabled", e.currentTarget.checked)}
                  />
                  {pass().name}
                </label>
              </Show>
            </legend>
            <Show when={pass().enabled}>
              <textarea spellcheck={false} value={pass().code} onInput={(e) => setPasses(index, "code", e.currentTarget.value)} />
              <div class="channels">
                <Index each={pass().channels}>
                  {(channel, c) => (
                    <div class="channel">
                      <span>iChannel{c}</span>
                      <select value={channel().kind} onChange={(e) => setKind(index, c, e.currentTarget.value as ChannelKind)}>
                        <option value="none">Nada</option>
                        <option value="buffer">Buffer</option>
                        <option value="texture">Imagen</option>
                        <option value="cubemap">Cubemap</option>
                      </select>
                      <Show when={channel().kind === "buffer"}>
                        <select value={channel().buffer} onChange={(e) => setPasses(index, "channels", c, "buffer", e.currentTarget.value as BufferName)}>
                          <For each={BUFFERS}>{(b) => <option value={b}>{b}</option>}</For>
                        </select>
                      </Show>
                      <Show when={channel().kind === "texture" || channel().kind === "cubemap"}>
                        <input
                          type="file"
                          accept="image/png,image/jpeg"
                          multiple={channel().kind === "cubemap"}
                          title={channel().kind === "cubemap" ? "Las seis caras: +X, -X, +Y, -Y, +Z, -Z (por nombre de archivo)" : ""}
                          onChange={(e) => choosePictures(index, c, e.currentTarget.files)}
                        />
                        <span class="muted">{channel().media.length > 0 ? "elegida" : "sin imagen"}</span>
                      </Show>
                      <Show when={channel().kind !== "none"}>
                        <select value={channel().filter} onChange={(e) => setPasses(index, "channels", c, "filter", e.currentTarget.value as Channel["filter"])}>
                          <option value="nearest">nearest</option>
                          <option value="linear">linear</option>
                          <option value="mipmap">mipmap</option>
                        </select>
                        <select value={channel().wrap} onChange={(e) => setPasses(index, "channels", c, "wrap", e.currentTarget.value as Channel["wrap"])}>
                          <option value="clamp">clamp</option>
                          <option value="repeat">repeat</option>
                        </select>
                        <label class="inline">
                          <input type="checkbox" checked={channel().vflip} onChange={(e) => setPasses(index, "channels", c, "vflip", e.currentTarget.checked)} />
                          vflip
                        </label>
                      </Show>
                    </div>
                  )}
                </Index>
              </div>
            </Show>
          </fieldset>
        )}
      </Index>

      <button type="submit" class="primary">Ver en la vista previa</button>
    </form>
  );
}
