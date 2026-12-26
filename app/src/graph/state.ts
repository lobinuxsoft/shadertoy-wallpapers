// What the editor is working on. It lives outside the view, so going to another section and back
// loses nothing, and a copy stays in the window's storage in case the app closes before saving.

import { createMemo, createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { Shader } from "../api";
import { generate } from "./generate.ts";
import type { Problem } from "./generate.ts";
import { History } from "./history.ts";
import { copy, newShaderId, parseGraph, paste, removeNodes, VERSION } from "./model.ts";
import type { Clip, Graph, Sheet } from "./model.ts";
import { starterGraph } from "./starter.ts";

const DRAFT = "graph.draft";
const AUTHOR = "graph.author";
const DRAFT_AFTER = 400;

interface Draft {
  id: string;
  name: string;
  author: string;
  description: string;
  graph: Graph;
  /** Has changes that Mis shaders does not. */
  dirty: boolean;
}

const fresh = (): Draft => ({
  id: newShaderId(),
  name: "",
  author: localStorage.getItem(AUTHOR) ?? "",
  description: "",
  graph: starterGraph(),
  dirty: false,
});

function readDraft(): Draft {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT) ?? "") as Draft;
    if (![draft.id, draft.name, draft.author, draft.description].every((t) => typeof t === "string")) return fresh();
    return { ...draft, graph: parseGraph(draft.graph) };
  } catch {
    // None yet, or one this version cannot read: start a new one.
    return fresh();
  }
}

/** Copied nodes, for this graph or the next one that is opened. */
let clipboard: Clip | null = null;

export type Editor = ReturnType<typeof createEditor>;

export function createEditor() {
  const start = readDraft();
  let history = new History(start.graph.passes[0]);
  /** The sheet as it was last saved or opened: back at it there is nothing to save. */
  let saved: unknown = start.dirty ? null : history.now;

  // The view reads a copy that changes in place, so a node being dragged or typed in keeps its
  // elements. History keeps the originals: `reconcile` writes on what it is given.
  const [sheet, setSheet] = createStore<Sheet>(structuredClone(history.now));
  const [info, setInfo] = createStore({ id: start.id, name: start.name, author: start.author, description: start.description });
  const [named, setNamed] = createSignal(start.dirty);
  const [edits, setEdits] = createSignal(0);
  const [selection, setSelection] = createSignal<number[]>([]);
  const [compileProblems, setCompileProblems] = createSignal<Problem[]>([]);
  /** Where the canvas is looking; null until it is first shown, and then it fits the graph. */
  const [view, setView] = createSignal<{ x: number; y: number; zoom: number } | null>(null);

  const now = () => {
    edits();
    return history.now;
  };
  const dirty = () => named() || now() !== saved;

  let timer = 0;
  const keepDraft = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const draft: Draft = { ...info, graph: { version: VERSION, passes: [history.now] }, dirty: dirty() };
      try {
        localStorage.setItem(DRAFT, JSON.stringify(draft));
      } catch {
        // Storage full: only the copy in case the app closes is lost.
      }
    }, DRAFT_AFTER);
  };

  const sync = () => {
    setSheet(reconcile(structuredClone(history.now), { key: "id" }));
    setSelection((ids) => ids.filter((id) => history.now.nodes.some((n) => n.id === id)));
    setEdits((n) => n + 1);
    keepDraft();
  };

  const generated = createMemo(() => generate(now()));

  const open = (draft: Draft) => {
    history = new History(draft.graph.passes[0]);
    saved = draft.dirty ? null : history.now;
    setInfo({ id: draft.id, name: draft.name, author: draft.author, description: draft.description });
    setNamed(draft.dirty);
    setCompileProblems([]);
    setSelection([]);
    setView(null);
    // Emptied first: a node of the other graph with the same id is another node, not this one.
    setSheet(reconcile<Sheet, Sheet>({ kind: "image", nodes: [], wires: [] }));
    sync();
  };

  const edit = (next: Sheet, key: string | null = null) => {
    if (next === history.now) return;
    history.push(next, key);
    sync();
  };

  return {
    sheet,
    info,
    now,
    generated,
    dirty,
    selection,
    setSelection,
    view,
    setView,
    edit,
    /** Ends a drag or a number being changed: the next change is another step to undo. */
    seal: () => history.seal(),
    canUndo: () => (edits(), history.canUndo),
    canRedo: () => (edits(), history.canRedo),
    undo: () => (history.undo(), sync()),
    redo: () => (history.redo(), sync()),
    /** What stops the shader or has to be said, from the graph and from the compiler. */
    problems: () => {
      const own = generated().problems;
      return own.some((p) => p.error) ? own : [...own, ...compileProblems()];
    },
    setCompileProblems,
    copy: () => (clipboard = copy(history.now, selection()) ?? clipboard),
    remove: () => edit(removeNodes(history.now, selection())),
    paste: (x: number, y: number) => {
      if (!clipboard) return;
      const [next, ids] = paste(history.now, clipboard, x, y);
      edit(next);
      setSelection(ids);
    },
    duplicate: () => {
      const clip = copy(history.now, selection());
      if (!clip) return;
      const chosen = history.now.nodes.filter((n) => selection().includes(n.id) && n.type !== "output");
      const [next, ids] = paste(history.now, clip, Math.min(...chosen.map((n) => n.x)) + 40, Math.min(...chosen.map((n) => n.y)) + 60);
      edit(next);
      setSelection(ids);
    },
    rename: (field: "name" | "author", value: string) => {
      setInfo(field, value);
      if (field === "author") localStorage.setItem(AUTHOR, value.trim());
      setNamed(true);
      keepDraft();
    },
    startNew: () => open(fresh()),
    /** Opens a saved shader. Throws when its nodes cannot be read. */
    openSaved: (shader: Shader) =>
      open({ id: shader.id, name: shader.name, author: shader.author, description: shader.description, graph: parseGraph(shader.graph), dirty: false }),
    /** Opens a copy of a shader that stays as it is, to be saved as another one. */
    openCopy: (shader: Shader) =>
      open({
        ...fresh(),
        name: `${shader.name} (copia)`,
        author: localStorage.getItem(AUTHOR) || shader.author,
        description: shader.description,
        graph: parseGraph(shader.graph),
      }),
    markSaved: (as: Sheet) => {
      saved = as;
      setNamed(false);
      setEdits((n) => n + 1);
      keepDraft();
    },
    /** Its saved copy was deleted: what is here is the only one. */
    markUnsaved: () => {
      setNamed(true);
      keepDraft();
    },
    /** The graph as a shader like any other, for the preview, Mis shaders and the wallpaper. */
    shader: (): Shader => {
      const { code, inputs } = generated();
      return {
        id: info.id,
        name: info.name.trim() || "Sin nombre",
        author: info.author.trim(),
        description: info.description,
        url: "",
        program: { version: 1, passes: [{ kind: "image", code, inputs }] },
        unsupported: null,
        graph: { version: VERSION, passes: [now()] },
      };
    },
  };
}
