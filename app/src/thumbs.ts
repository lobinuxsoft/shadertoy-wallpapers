// Small pictures of the saved shaders, for their cards. The preview takes one the first time it
// shows a saved shader; until then the card keeps the app's own sunset. They live in the
// window's localStorage: losing them only means taking them again.

import { createSignal } from "solid-js";

const key = (id: string) => `thumb.${id}`;
const [version, setVersion] = createSignal(0);

export const thumb = (id: string) => {
  version();
  return localStorage.getItem(key(id));
};

export function keepThumb(id: string, picture: string) {
  try {
    localStorage.setItem(key(id), picture);
  } catch {
    // Storage full: that card just stays without its picture.
  }
  setVersion((v) => v + 1);
}

export function dropThumb(id: string) {
  localStorage.removeItem(key(id));
  setVersion((v) => v + 1);
}
