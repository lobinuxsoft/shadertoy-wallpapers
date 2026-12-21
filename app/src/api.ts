import { invoke } from "@tauri-apps/api/core";

export interface Shader {
  id: string;
  name: string;
  author: string;
  description: string;
  code: string;
}

export interface CachedShader {
  id: string;
  name: string;
  author: string;
  description: string;
  url: string;
  qsb_path: string;
}

export const searchShaders = (query: string, from: number, num: number) =>
  invoke<Shader[]>("search_shaders", { query, from, num });
export const saveShader = (id: string) => invoke<CachedShader>("save_shader", { id });
export const listCached = () => invoke<CachedShader[]>("list_cached");
export const applyWallpaper = (id: string) => invoke<void>("apply_wallpaper", { id });
export const setApiKey = (key: string) => invoke<void>("set_api_key", { key });
export const clearApiKey = () => invoke<void>("clear_api_key");
export const hasApiKey = () => invoke<boolean>("has_api_key");
export const qsbAvailable = () => invoke<boolean>("qsb_available");
