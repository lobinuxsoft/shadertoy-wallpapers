// The search for adding a node: type part of its name and press Enter.

import { createMemo, createSignal, For, onMount, Show } from "solid-js";
import { CATEGORIES, KINDS } from "./nodes.ts";
import type { NodeKind } from "./nodes.ts";

/** "Círculo" is found by "circulo". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** The nodes that match, those whose name starts like it first. */
export function search(text: string, fits: (kind: NodeKind) => boolean): string[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  const order = CATEGORIES.map(([category]) => category);
  return Object.entries(KINDS)
    .filter(([type, kind]) => {
      if (kind.category === "output" || !fits(kind)) return false;
      const category = CATEGORIES.find(([c]) => c === kind.category)?.[1] ?? "";
      const all = plain(`${kind.title} ${category} ${kind.also ?? ""} ${type}`);
      return words.every((w) => all.includes(w));
    })
    .map(([type, kind]) => ({ type, order: order.indexOf(kind.category), starts: words.length > 0 && plain(kind.title).startsWith(words.join(" ")) }))
    .sort((a, b) => Number(b.starts) - Number(a.starts) || a.order - b.order)
    .map(({ type }) => type);
}

export function AddMenu(props: { x: number; y: number; height: number; fits: (kind: NodeKind) => boolean; onChoose: (type: string) => void; onClose: () => void }) {
  let box!: HTMLInputElement;
  let list!: HTMLDivElement;
  const [text, setText] = createSignal("");
  const [at, setAt] = createSignal(0);
  const found = createMemo(() => search(text(), props.fits));
  onMount(() => box.focus());

  const go = (to: number) => {
    const count = found().length;
    if (!count) return;
    setAt((to + count) % count);
    list.querySelector(`[data-index="${at()}"]`)?.scrollIntoView({ block: "nearest" });
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") go(at() + 1);
    else if (e.key === "ArrowUp") go(at() - 1);
    else if (e.key === "Enter") {
      const type = found()[at()];
      if (type) props.onChoose(type);
    } else if (e.key === "Escape") props.onClose();
    else return;
    e.preventDefault();
  };
  /** The category's name goes over its first node, while nothing sorts them another way. */
  const heading = (index: number) => {
    const category = (i: number) => KINDS[found()[i]]?.category;
    return !text().trim() && category(index) !== category(index - 1) ? CATEGORIES.find(([c]) => c === category(index))?.[1] : undefined;
  };
  return (
    <div
      class="graph-menu"
      style={{ left: `${props.x}px`, top: `${props.y}px`, "max-height": `${props.height}px` }}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onFocusOut={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && props.onClose()}
    >
      <input
        ref={box}
        role="combobox"
        aria-expanded="true"
        aria-controls="graph-menu-list"
        aria-activedescendant={found().length ? `graph-menu-${at()}` : undefined}
        aria-label="Buscar un nodo"
        placeholder="Buscá un nodo…"
        value={text()}
        onInput={(e) => (setText(e.currentTarget.value), setAt(0))}
        onKeyDown={key}
      />
      <div ref={list} class="graph-menu-list" id="graph-menu-list" role="listbox" tabindex="-1">
        <For each={found()} fallback={<p class="muted">No hay un nodo que se llame así.</p>}>
          {(type, index) => (
            <>
              <Show when={heading(index())}>{(name) => <h4>{name()}</h4>}</Show>
              <div
                class="graph-menu-item"
                id={`graph-menu-${index()}`}
                role="option"
                aria-selected={at() === index()}
                data-index={index()}
                data-type={type}
                onPointerMove={() => setAt(index())}
                onClick={() => props.onChoose(type)}
              >
                <b>{KINDS[type].title}</b>
                <span>{KINDS[type].about}</span>
              </div>
            </>
          )}
        </For>
      </div>
    </div>
  );
}
