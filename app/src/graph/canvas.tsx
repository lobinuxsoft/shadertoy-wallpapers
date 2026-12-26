// The editor's canvas: nodes, wires, and what the mouse and the keys do on them. The gestures
// are Kóoch's: drag the background to pan, the wheel zooms, Shift drags a box.

import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { arrange } from "./arrange.ts";
import { ColorBox, FieldBox, NumberBox } from "./controls.tsx";
import type { Problem } from "./generate.ts";
import { bounds, FOOT, HEADER, NODE_WIDTH, nodeHeight, pinPoint, ROW } from "./layout.ts";
import type { Point } from "./layout.ts";
import { AddMenu } from "./menu.tsx";
import { addNode, connect, disconnect, moveNodes, nodeById, setField, setPin, wireInto } from "./model.ts";
import type { End, GraphNode } from "./model.ts";
import { KINDS } from "./nodes.ts";
import type { InputPin, Width } from "./nodes.ts";
import type { Editor } from "./state.ts";

const ZOOMS = { least: 0.2, most: 1.6 };
const MENU = { width: 300, height: 380 };
/** How far from an input's row a wire still lands on it, on the canvas. */
const REACH = 22;

/** What the pointer is doing between down and up. */
type Gesture =
  | { kind: "pan"; x: number; y: number; from: Point; moved: boolean }
  | { kind: "move"; at: Point; from: Map<number, Point>; moved: boolean; /** Alone if it was only a click. */ alone: number | null }
  | { kind: "box"; at: Point; to: Point; before: number[]; remove: boolean }
  | { kind: "wire"; from: End | null; to: End | null; at: Point; /** Picked up from this input. */ taken: End | null };

const SHORTCUTS: [string, string][] = [
  ["Clic derecho o Espacio", "Agregar un nodo"],
  ["Arrastrar de un pin a otro", "Conectar; si lo soltás en el fondo, elegís qué nodo va"],
  ["Arrastrar el cable de una entrada", "Desconectar"],
  ["Arrastrar el fondo · rueda", "Moverse · acercar y alejar"],
  ["Mayús + arrastrar el fondo", "Elegir varios"],
  ["Mayús + clic en un nodo", "Sumarlo a los elegidos"],
  ["Ctrl + C, X, V, D", "Copiar, cortar, pegar, duplicar"],
  ["Supr", "Borrar los elegidos"],
  ["Ctrl + Z · Ctrl + Mayús + Z", "Deshacer · rehacer"],
  ["Ctrl + A · F", "Elegir todos · ver los elegidos"],
];

const widthClass = (width: Width) => `w${width}`;

export function GraphCanvas(props: { editor: Editor; onError: (message: string) => void; onSave: () => void; onNew: () => void }) {
  const editor = props.editor;
  let root!: HTMLDivElement;
  const [size, setSize] = createSignal({ width: 0, height: 0 });
  const [gesture, setGesture] = createSignal<Gesture | null>(null);
  /** The menu, where the node goes, and the pin waiting for it when a wire was let go there. */
  const [menu, setMenu] = createSignal<{ at: Point; from: End | null; to: End | null } | null>(null);
  const [help, setHelp] = createSignal(false);
  /** Where the pointer was last, for pasting there. */
  let pointer: Point | null = null;

  const view = () => editor.view() ?? { x: 0, y: 0, zoom: 1 };
  const toCanvas = (e: { clientX: number; clientY: number }): Point => {
    const r = root.getBoundingClientRect();
    const v = view();
    return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom };
  };
  const toScreen = (p: Point): Point => ({ x: p.x * view().zoom + view().x, y: p.y * view().zoom + view().y });

  /** Looks at some nodes, or at all of them. */
  const fit = (ids: number[] = []) => {
    const nodes = editor.now().nodes;
    const box = bounds(ids.length ? nodes.filter((n) => ids.includes(n.id)) : nodes);
    const { width, height } = size();
    if (!box || !width || !height) return;
    const room = 40;
    const zoom = Math.min(1, Math.max(ZOOMS.least, Math.min((width - room) / (box.right - box.left), (height - room - 60) / (box.bottom - box.top))));
    // The toolbar is over the top of the canvas.
    editor.setView({ x: width / 2 - ((box.left + box.right) / 2) * zoom, y: (height + 50) / 2 - ((box.top + box.bottom) / 2) * zoom, zoom });
  };

  onMount(() => {
    const observer = new ResizeObserver(() => {
      setSize({ width: root.clientWidth, height: root.clientHeight });
      if (!editor.view()) fit();
    });
    observer.observe(root);
    onCleanup(() => observer.disconnect());
  });
  // A graph just opened has no view yet.
  const settle = () => {
    if (!editor.view() && size().width) queueMicrotask(() => !editor.view() && fit());
    return view();
  };

  const zoomAt = (at: Point, factor: number) => {
    const v = view();
    const zoom = Math.min(ZOOMS.most, Math.max(ZOOMS.least, v.zoom * factor));
    editor.setView({ x: at.x - ((at.x - v.x) * zoom) / v.zoom, y: at.y - ((at.y - v.y) * zoom) / v.zoom, zoom });
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = root.getBoundingClientRect();
    // Lines, not pixels, in some set-ups.
    const amount = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
    zoomAt({ x: e.clientX - r.left, y: e.clientY - r.top }, Math.exp(-Math.max(-200, Math.min(200, amount)) * 0.0015));
  };

  const openMenu = (at: Point, from: End | null = null, to: End | null = null) => setMenu({ at, from, to });
  const middle = (): Point => ({ x: (size().width / 2 - view().x) / view().zoom - NODE_WIDTH / 2, y: (size().height / 2 - view().y) / view().zoom - 60 });
  /** The menu stays inside the canvas even when it was asked for near an edge. */
  const menuPlace = (at: Point) => {
    const p = toScreen(at);
    const height = Math.min(MENU.height, size().height - 16);
    return { x: Math.max(8, Math.min(p.x, size().width - MENU.width - 8)), y: Math.max(8, Math.min(p.y, size().height - height - 8)), height };
  };

  const choose = (type: string) => {
    const wanted = menu();
    if (!wanted) return;
    setMenu(null);
    const kind = KINDS[type];
    // With a wire waiting, the new node's pin lands where the wire was let go.
    const at = wanted.to ? { x: wanted.at.x - NODE_WIDTH, y: wanted.at.y - HEADER - ROW / 2 } : wanted.at;
    let [next, id] = addNode(editor.now(), type, at.x, at.y);
    if (wanted.from) next = connect(next, wanted.from, [id, kind.inputs[0].key]) ?? next;
    if (wanted.to) next = connect(next, [id, kind.outputs[0].key], wanted.to) ?? next;
    editor.edit(next);
    editor.setSelection([id]);
    root.focus({ preventScroll: true });
  };

  // ---- Pointer ----
  const begin = (e: PointerEvent, next: Gesture) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu(null);
    root.focus({ preventScroll: true });
    root.setPointerCapture(e.pointerId);
    setGesture(next);
  };

  const downBackground = (e: PointerEvent) => {
    if (e.button === 0 && e.shiftKey) {
      const at = toCanvas(e);
      begin(e, { kind: "box", at, to: at, before: editor.selection(), remove: e.ctrlKey });
    } else if (e.button === 0 || e.button === 1) {
      begin(e, { kind: "pan", x: e.clientX, y: e.clientY, from: { x: view().x, y: view().y }, moved: false });
    }
  };

  const downNode = (e: PointerEvent, node: GraphNode) => {
    if (e.button !== 0) return;
    const chosen = editor.selection();
    const has = chosen.includes(node.id);
    if (e.ctrlKey) editor.setSelection(chosen.filter((id) => id !== node.id));
    else if (e.shiftKey) editor.setSelection(has ? chosen : [...chosen, node.id]);
    else if (!has) editor.setSelection([node.id]);
    const from = new Map(editor.now().nodes.filter((n) => editor.selection().includes(n.id)).map((n) => [n.id, { x: n.x, y: n.y }]));
    begin(e, { kind: "move", at: toCanvas(e), from, moved: false, alone: has && !e.shiftKey && !e.ctrlKey ? node.id : null });
  };

  const downPin = (e: PointerEvent, node: GraphNode, side: "in" | "out", key: string) => {
    if (e.button !== 0) return;
    const at = toCanvas(e);
    const end: End = [node.id, key];
    if (side === "out") return begin(e, { kind: "wire", from: end, to: null, at, taken: null });
    // Taking a wire by its input unplugs it, and it can go to another one.
    const wire = wireInto(editor.now(), node.id, key);
    begin(e, wire ? { kind: "wire", from: wire.from, to: null, at, taken: end } : { kind: "wire", from: null, to: end, at, taken: null });
  };

  /** The pin a wire would land on: the row under the pointer, on the side the wire needs. */
  const target = (g: Gesture & { kind: "wire" }): End | null => {
    const side = g.from ? "in" : "out";
    const own = (g.from ?? g.to)?.[0];
    let best: { end: End; far: number } | null = null;
    for (const node of [...editor.now().nodes].reverse()) {
      if (node.id === own || g.at.x < node.x - REACH || g.at.x > node.x + NODE_WIDTH + REACH) continue;
      for (const { key } of KINDS[node.type][side === "in" ? "inputs" : "outputs"]) {
        const far = Math.abs(pinPoint(node, side, key).y - g.at.y);
        if (far <= ROW / 2 && (!best || far < best.far)) best = { end: [node.id, key], far };
      }
      if (best) break;
    }
    return best?.end ?? null;
  };

  const move = (e: PointerEvent) => {
    pointer = toCanvas(e);
    const g = gesture();
    if (!g) return;
    if (g.kind === "pan") {
      const [dx, dy] = [e.clientX - g.x, e.clientY - g.y];
      if (!g.moved && Math.hypot(dx, dy) < 3) return;
      setGesture({ ...g, moved: true });
      editor.setView({ ...view(), x: g.from.x + dx, y: g.from.y + dy });
    } else if (g.kind === "move") {
      const [dx, dy] = [pointer.x - g.at.x, pointer.y - g.at.y];
      if (!g.moved && Math.hypot(dx, dy) * view().zoom < 3) return;
      setGesture({ ...g, moved: true });
      editor.edit(moveNodes(editor.now(), new Map([...g.from].map(([id, p]) => [id, { x: p.x + dx, y: p.y + dy }]))), "move");
    } else if (g.kind === "box") {
      setGesture({ ...g, to: pointer });
      const [left, right] = [Math.min(g.at.x, pointer.x), Math.max(g.at.x, pointer.x)];
      const [top, bottom] = [Math.min(g.at.y, pointer.y), Math.max(g.at.y, pointer.y)];
      const inside = editor
        .now()
        .nodes.filter((n) => n.x < right && n.x + NODE_WIDTH > left && n.y < bottom && n.y + nodeHeight(n.type) > top)
        .map((n) => n.id);
      editor.setSelection(g.remove ? g.before.filter((id) => !inside.includes(id)) : [...new Set([...g.before, ...inside])]);
    } else setGesture({ ...g, at: pointer });
  };

  const drop = (g: Gesture & { kind: "wire" }) => {
    const sheet = editor.now();
    const end = target(g);
    if (!end) {
      if (g.taken) editor.edit(disconnect(sheet, g.taken));
      else if (!overNode(g.at)) openMenu(g.at, g.from, g.to);
      return;
    }
    if (g.taken && end[0] === g.taken[0] && end[1] === g.taken[1]) return;
    const [from, to] = g.from ? [g.from, end] : [end, g.to as End];
    const next = connect(g.taken ? disconnect(sheet, g.taken) : sheet, from, to);
    if (next) editor.edit(next);
    else props.onError("Ese cable haría que un nodo dependa de sí mismo, y eso no se puede calcular.");
  };
  const overNode = (p: Point) => editor.now().nodes.some((n) => p.x >= n.x && p.x <= n.x + NODE_WIDTH && p.y >= n.y && p.y <= n.y + nodeHeight(n.type));

  const up = (e: PointerEvent) => {
    const g = gesture();
    if (!g) return;
    setGesture(null);
    if (g.kind === "pan" && !g.moved && e.button === 0) editor.setSelection([]);
    if (g.kind === "move" && !g.moved && g.alone !== null) editor.setSelection([g.alone]);
    if (g.kind === "wire") drop({ ...g, at: toCanvas(e) });
    editor.seal();
  };

  // ---- Keys ----
  const key = (e: KeyboardEvent) => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;
    const control = e.ctrlKey || e.metaKey;
    const name = e.key.toLowerCase();
    const at = pointer ?? middle();
    if (control && name === "z") e.shiftKey ? editor.redo() : editor.undo();
    else if (control && name === "y") editor.redo();
    else if (control && name === "c") editor.copy();
    else if (control && name === "x") (editor.copy(), editor.remove());
    else if (control && name === "v") editor.paste(at.x, at.y);
    else if (control && name === "d") editor.duplicate();
    else if (control && name === "a") editor.setSelection(editor.now().nodes.map((n) => n.id));
    else if (control && name === "s") props.onSave();
    else if (control) return;
    else if (name === "delete" || name === "backspace") editor.remove();
    else if (name === "escape") {
      setGesture(null);
      editor.setSelection([]);
    } else if (name === "f") fit(editor.selection());
    else if (name === " " && e.target === root) openMenu(at);
    else return;
    e.preventDefault();
  };

  // ---- Drawing ----
  const curve = (a: Point, b: Point) => {
    const pull = Math.max(40, Math.min(160, Math.abs(b.x - a.x) / 2));
    return `M${a.x} ${a.y}C${a.x + pull} ${a.y} ${b.x - pull} ${b.y} ${b.x} ${b.y}`;
  };
  const wireEnds = (from: End, to: End): [Point, Point] | null => {
    const [a, b] = [nodeById(editor.sheet, from[0]), nodeById(editor.sheet, to[0])];
    return a && b ? [pinPoint(a, "out", from[1]), pinPoint(b, "in", to[1])] : null;
  };
  const outputWidth = (end: End) => KINDS[nodeById(editor.sheet, end[0])?.type ?? ""]?.outputs.find((o) => o.key === end[1])?.width ?? 0;
  const dragged = () => {
    const g = gesture();
    if (g?.kind !== "wire") return null;
    const end = target(g);
    const fixed = g.from ?? g.to;
    const node = fixed && nodeById(editor.sheet, fixed[0]);
    if (!fixed || !node) return null;
    const start = pinPoint(node, g.from ? "out" : "in", fixed[1]);
    const other = end && nodeById(editor.sheet, end[0]);
    const free = end && other ? pinPoint(other, g.from ? "in" : "out", end[1]) : g.at;
    return { path: g.from ? curve(start, free) : curve(free, start), end };
  };
  const isTarget = (id: number, side: "in" | "out", pin: string) => {
    const g = gesture();
    if (g?.kind !== "wire" || (g.from ? "in" : "out") !== side) return false;
    const end = target(g);
    return !!end && end[0] === id && end[1] === pin;
  };
  const taken = (to: End) => {
    const g = gesture();
    return g?.kind === "wire" && !!g.taken && g.taken[0] === to[0] && g.taken[1] === to[1];
  };
  const box = () => {
    const g = gesture();
    return g?.kind === "box" ? { left: Math.min(g.at.x, g.to.x), top: Math.min(g.at.y, g.to.y), width: Math.abs(g.at.x - g.to.x), height: Math.abs(g.at.y - g.to.y) } : null;
  };

  const errors = () => editor.problems().filter((p) => p.error);
  /** One line for what stops the shader; pressing it goes to the node. */
  const summary = () => {
    const [first] = errors();
    if (!first) return null;
    const title = first.node === undefined ? null : KINDS[nodeById(editor.sheet, first.node)?.type ?? ""]?.title;
    return { text: `${title ? `«${title}»: ` : ""}${first.text}`, node: first.node };
  };

  return (
    <div class="graph" classList={{ panning: gesture()?.kind === "pan" }}>
      <div
        ref={root}
        class="graph-canvas"
        tabindex="0"
        role="application"
        aria-label="Lienzo de nodos"
        style={{
          "background-position": `${settle().x}px ${view().y}px`,
          "background-size": `${28 * view().zoom}px ${28 * view().zoom}px`,
          "--node-width": `${NODE_WIDTH}px`,
          "--node-header": `${HEADER}px`,
          "--node-row": `${ROW}px`,
          "--node-foot": `${FOOT}px`,
        }}
        onPointerDown={downBackground}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => (setGesture(null), editor.seal())}
        on:wheel={{ handleEvent: wheel, passive: false }}
        onKeyDown={key}
        onContextMenu={(e) => {
          if (/^(INPUT|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
          e.preventDefault();
          openMenu(toCanvas(e));
        }}
      >
        <div class="graph-world" style={{ transform: `translate(${view().x}px, ${view().y}px) scale(${view().zoom})` }}>
          <svg class="graph-wires" width="1" height="1" aria-hidden="true">
            <For each={editor.sheet.wires}>
              {(wire) => (
                <Show when={!taken(wire.to) && wireEnds(wire.from, wire.to)}>
                  {(ends) => (
                    <path
                      class={widthClass(outputWidth(wire.from))}
                      classList={{ lit: editor.selection().includes(wire.from[0]) || editor.selection().includes(wire.to[0]) }}
                      d={curve(...ends())}
                    />
                  )}
                </Show>
              )}
            </For>
          </svg>
          <For each={editor.sheet.nodes}>
            {(node) => (
              <NodeBox
                node={node}
                editor={editor}
                selected={editor.selection().includes(node.id)}
                problem={editor.problems().find((p) => p.node === node.id)}
                isTarget={(side, pin) => isTarget(node.id, side, pin)}
                wired={(pin) => !!wireInto(editor.sheet, node.id, pin) && !taken([node.id, pin])}
                feeds={(pin) => editor.sheet.wires.some((w) => w.from[0] === node.id && w.from[1] === pin)}
                onDown={(e) => downNode(e, node)}
                onPin={(e, side, pin) => downPin(e, node, side, pin)}
                onError={props.onError}
              />
            )}
          </For>
          <Show when={dragged()}>
            {(wire) => (
              <svg class="graph-wires over" width="1" height="1" aria-hidden="true">
                <path class="dragged" classList={{ lands: !!wire().end }} d={wire().path} />
              </svg>
            )}
          </Show>
          <Show when={box()}>
            {(b) => <div class="graph-box" style={{ left: `${b().left}px`, top: `${b().top}px`, width: `${b().width}px`, height: `${b().height}px` }} />}
          </Show>
        </div>
      </div>

      <div class="graph-tools" role="toolbar" aria-label="Editor de nodos">
        <button class="primary" onClick={() => openMenu(middle())}>Agregar nodo</button>
        <button disabled={!editor.canUndo()} title="Ctrl + Z" onClick={() => editor.undo()}>Deshacer</button>
        <button disabled={!editor.canRedo()} title="Ctrl + Mayús + Z" onClick={() => editor.redo()}>Rehacer</button>
        <button title="Acomoda los nodos en columnas" onClick={() => (editor.edit(arrange(editor.now())), fit())}>Ordenar</button>
        <button title="Muestra el grafo entero" onClick={() => fit()}>Ver todo</button>
        <button onClick={props.onNew}>Nuevo</button>
        <button aria-expanded={help()} onClick={() => setHelp(!help())}>Atajos</button>
      </div>
      <Show when={help()}>
        <dl class="graph-help">
          <For each={SHORTCUTS}>
            {([keys, does]) => (
              <div>
                <dt>{keys}</dt>
                <dd>{does}</dd>
              </div>
            )}
          </For>
        </dl>
      </Show>
      <Show when={menu()}>
        {(wanted) => {
          const place = menuPlace(wanted().at);
          return (
            <AddMenu
              {...place}
              fits={(kind) => (wanted().from ? kind.inputs.length > 0 : true) && (wanted().to ? kind.outputs.length > 0 : true)}
              onChoose={choose}
              onClose={() => setMenu(null)}
            />
          );
        }}
      </Show>
      <Show when={summary()}>
        {(first) => (
          <button class="graph-error" onClick={() => first().node !== undefined && (editor.setSelection([first().node as number]), fit([first().node as number]))}>
            {first().text}
          </button>
        )}
      </Show>
    </div>
  );
}

function NodeBox(props: {
  node: GraphNode;
  editor: Editor;
  selected: boolean;
  problem: Problem | undefined;
  isTarget: (side: "in" | "out", pin: string) => boolean;
  wired: (pin: string) => boolean;
  feeds: (pin: string) => boolean;
  onDown: (e: PointerEvent) => void;
  onPin: (e: PointerEvent, side: "in" | "out", pin: string) => void;
  onError: (message: string) => void;
}) {
  const { editor } = props;
  const id = props.node.id;
  const kind = KINDS[props.node.type];
  const pinValue = (pin: InputPin) => props.node.pins?.[pin.key] ?? pin.value ?? [];
  const change = (pin: InputPin, value: number[]) => editor.edit(setPin(editor.now(), id, pin.key, value), `pin ${id} ${pin.key}`);
  /** Three numbers that are a colour show as one. */
  const isColor = (pin: InputPin) => pin.width === 3 && kind.category !== "vector";
  return (
    <div
      class={`node ${kind.category}`}
      classList={{ selected: props.selected, failed: props.problem?.error, told: props.problem && !props.problem.error }}
      data-node={id}
      data-type={props.node.type}
      style={{ transform: `translate(${props.node.x}px, ${props.node.y}px)` }}
      onPointerDown={props.onDown}
    >
      <h4 title={kind.about}>{kind.title}</h4>
      <For each={kind.outputs}>
        {(pin) => (
          <div class="row out">
            <span>{pin.name}</span>
            <i
              class={`pin ${widthClass(pin.width)}`}
              classList={{ full: props.feeds(pin.key), target: props.isTarget("out", pin.key) }}
              data-pin={`out:${pin.key}`}
              onPointerDown={(e) => props.onPin(e, "out", pin.key)}
            />
          </div>
        )}
      </For>
      <For each={kind.fields}>
        {(field) => (
          <div class="row field">
            <span>{field.name}</span>
            <div class="values" onPointerDown={(e) => e.stopPropagation()}>
              <FieldBox
                field={field}
                value={props.node.fields?.[field.key] ?? field.value}
                onChange={(value) => editor.edit(setField(editor.now(), id, field.key, value), `field ${id} ${field.key}`)}
                onDone={editor.seal}
                onError={props.onError}
              />
            </div>
          </div>
        )}
      </For>
      <For each={kind.inputs}>
        {(pin) => (
          <div class="row in" classList={{ target: props.isTarget("in", pin.key) }}>
            <i
              class={`pin ${widthClass(pin.width)}`}
              classList={{ full: props.wired(pin.key), target: props.isTarget("in", pin.key) }}
              data-pin={`in:${pin.key}`}
              onPointerDown={(e) => props.onPin(e, "in", pin.key)}
            />
            <span title={pin.about}>{pin.name}</span>
            <Show when={pin.value && !props.wired(pin.key)}>
              <div class="values" onPointerDown={(e) => e.stopPropagation()}>
                <Show
                  when={isColor(pin)}
                  fallback={
                    <For each={pin.value}>
                      {(_, i) => (
                        <NumberBox
                          value={pinValue(pin)[i()]}
                          label={pin.value && pin.value.length > 1 ? `${pin.name} ${"xyz"[i()]}` : pin.name}
                          onChange={(value) => change(pin, pinValue(pin).map((v, at) => (at === i() ? value : v)))}
                          onDone={editor.seal}
                        />
                      )}
                    </For>
                  }
                >
                  <ColorBox value={pinValue(pin)} label={pin.name} onChange={(value) => change(pin, value)} onDone={editor.seal} />
                </Show>
              </div>
            </Show>
          </div>
        )}
      </For>
      <Show when={props.problem}>{(problem) => <p class="node-problem">{problem().text}</p>}</Show>
    </div>
  );
}
