import { invoke } from "@tauri-apps/api/core";

// Mirrors app/src-tauri/src/description.rs: one description for the preview and the plugin.
export type BufferName = "A" | "B" | "C" | "D";

export interface Input {
  channel: number;
  kind: "buffer" | "texture" | "cubemap";
  buffer?: BufferName;
  /** Shadertoy media paths: one for a texture, six for a cubemap. */
  media?: string[];
  filter: "nearest" | "linear" | "mipmap";
  wrap: "clamp" | "repeat";
  vflip: boolean;
}

export interface Pass {
  kind: "buffer" | "image";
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
  program: Program;
  /** Why it cannot be a wallpaper yet (keyboard, video, sound…), or null. */
  unsupported: string | null;
}

export interface CachedShader {
  id: string;
  name: string;
  author: string;
  description: string;
  url: string;
  scene: string;
}

export const searchShaders = (query: string, from: number, num: number) =>
  invoke<Shader[]>("search_shaders", { query, from, num });
export const saveShader = (id: string) => invoke<CachedShader>("save_shader", { id });
export const media = (path: string) => invoke<ArrayBuffer>("media", { path });
export const listCached = () => invoke<CachedShader[]>("list_cached");
export const applyWallpaper = (id: string) => invoke<void>("apply_wallpaper", { id });
export const setApiKey = (key: string) => invoke<void>("set_api_key", { key });
export const clearApiKey = () => invoke<void>("clear_api_key");
export const hasApiKey = () => invoke<boolean>("has_api_key");
export const qsbAvailable = () => invoke<boolean>("qsb_available");
