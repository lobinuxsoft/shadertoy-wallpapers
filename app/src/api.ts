import { invoke } from "@tauri-apps/api/core";

// Mirrors app/src-tauri/src/description.rs: one description for the preview and the plugin.
export type BufferName = "A" | "B" | "C" | "D";

export interface Input {
  channel: number;
  kind: "buffer" | "texture" | "cubemap" | "cubebuffer" | "volume" | "volumebuffer" | "video" | "keyboard" | "audio" | "blank";
  buffer?: BufferName;
  /** Shadertoy media paths: one for a texture, volume or video, six for a cubemap. */
  media?: string[];
  filter: "nearest" | "linear" | "mipmap";
  wrap: "clamp" | "repeat";
  vflip: boolean;
}

export interface Pass {
  kind: "buffer" | "cubemap" | "volume" | "image";
  buffer?: BufferName;
  code?: string;
  inputs: Input[];
}

export interface Program {
  version: number;
  common?: string;
  passes: Pass[];
}

export interface Shader {
  id: string;
  name: string;
  author: string;
  description: string;
  /** Page on Shadertoy; empty for pasted code without a link. */
  url: string;
  program: Program;
  /** Why it cannot be a wallpaper yet (keyboard, video, sound…), or null. */
  unsupported: string | null;
  /** The nodes of one made in the editor, to be read with graph/model.ts's `parseGraph`. */
  graph?: unknown;
}

export interface CachedShader {
  id: string;
  name: string;
  author: string;
  description: string;
  url: string;
  scene: string;
  /** Made in the editor, so it can be opened there. */
  graph: boolean;
}

export const searchShaders = (query: string, from: number, num: number) =>
  invoke<Shader[]>("search_shaders", { query, from, num });
export const saveShader = (shader: Shader) => invoke<CachedShader>("save_shader", { shader });
/** Facts about the machine's graphics, and what to try, for when the preview gets no WebGL2. */
export interface GraphicsReport {
  facts: string[];
  hint: string | null;
}
export const graphicsReport = () => invoke<GraphicsReport>("graphics_report");
/** Starts the app again with WebKit's DMA-BUF renderer off; false if it already was. */
export const retryWithoutDmabuf = () => invoke<boolean>("retry_without_dmabuf");
export const importJson = (text: string) => invoke<Shader[]>("import_json", { text });
/** Opens Shadertoy in the user's default browser. */
export const openBrowser = () => invoke<void>("open_browser");
/** The shader a problem is about: only its id goes out, as a link, never its code. */
export interface ShaderRef {
  id: string;
  /** What it uses ("3 pasadas · texturas"), or empty. */
  summary: string;
}
/** What a GitHub issue starts with, without personal data. */
export interface Report {
  error: string;
  shader: string;
  system: string;
  /** The error is too long for the address: GitHub gets its start. */
  cut: boolean;
}
export const prepareReport = (error: string, shader: ShaderRef | null) => invoke<Report>("prepare_report", { error, shader });
/** Opens the repo's issue form in the user's default browser, filled in with `report`. */
export const openReport = (form: "error" | "idea", report: Report) => invoke<void>("open_report", { form, report });
/** Stores a PNG or JPEG the user chose and returns its media path (`/local/…`). */
export const addPicture = (bytes: ArrayBuffer) => invoke<string>("add_picture", new Uint8Array(bytes));
/** Six pictures already added, in +X, -X, +Y, -Y, +Z, -Z order; returns face 0's path. */
export const addCubemap = (faces: string[]) => invoke<string>("add_cubemap", { faces });

/** Shadertoy's naming for cubemap faces 1 to 5, next to face 0 (same rule as the app's Rust side). */
export const cubeFaces = (first: string) => {
  const dot = first.lastIndexOf(".");
  const stem = first.slice(0, dot);
  const ext = first.slice(dot);
  return [first, ...[1, 2, 3, 4, 5].map((i) => `${stem}_${i}${ext}`)];
};
export const media = (path: string) => invoke<ArrayBuffer>("media", { path });
export const listCached = () => invoke<CachedShader[]>("list_cached");
/** A Plasma screen with a desktop, numbered and placed as Plasma does. */
export interface Screen {
  screen: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** It already shows this app's wallpaper. */
  ours: boolean;
}
export interface Playback {
  fps: number;
  /** Percent of the screen's pixels the shader draws at. */
  scale: number;
}
export const applyWallpaper = (id: string, screens: number[], playback: Playback) =>
  invoke<void>("apply_wallpaper", { id, screens, playback });
export const listScreens = () => invoke<Screen[]>("list_screens");
export const deleteShader = (id: string) => invoke<void>("delete_shader", { id });
/** A saved shader with its passes, for the preview. */
export const cachedShader = (id: string) => invoke<Shader>("cached_shader", { id });
export const setApiKey = (key: string) => invoke<void>("set_api_key", { key });
export const clearApiKey = () => invoke<void>("clear_api_key");
export const hasApiKey = () => invoke<boolean>("has_api_key");
export const qsbAvailable = () => invoke<boolean>("qsb_available");

/** Puts the app's Plasma plugin in place when the installed one differs. */
export const syncPlugin = () => invoke<"current" | "installed" | "updated">("sync_plugin");
