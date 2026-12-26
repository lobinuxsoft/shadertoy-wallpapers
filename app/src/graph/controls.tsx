// The values edited on a node: numbers that change by dragging, colours, choices and pictures.

import { createSignal, For, Match, Show, Switch } from "solid-js";
import * as api from "../api";
import type { FieldValue } from "./model.ts";
import type { Field } from "./nodes.ts";

/** Without the tail floating point leaves (0.30000000000000004). */
const tidy = (value: number) => Number(value.toFixed(4));

/** A number: drag it sideways, or click and type. Shift goes slower. */
export function NumberBox(props: { value: number; label: string; onChange: (value: number) => void; onDone: () => void }) {
  let box!: HTMLInputElement;
  /** What is being typed, before it is a number. */
  const [text, setText] = createSignal<string | null>(null);
  let drag: { x: number; value: number; moved: boolean } | null = null;

  const finish = () => {
    const typed = Number((text() ?? "").trim().replace(",", "."));
    if (text()?.trim() && Number.isFinite(typed) && typed !== props.value) props.onChange(typed);
    setText(null);
    props.onDone();
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || document.activeElement === box) return;
    // Not focused until the button is up without having moved: that is a click, to type.
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, value: props.value, moved: false };
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const distance = e.clientX - drag.x;
    if (!drag.moved && Math.abs(distance) < 3) return;
    drag.moved = true;
    // In keeping with the number: a softness of 0.005 and a scale of 40 both move at a good pace.
    const step = Math.max((Math.abs(drag.value) || 1) * 0.005, 0.0001) * (e.shiftKey ? 0.1 : 1);
    props.onChange(tidy(drag.value + distance * step));
  };
  const up = () => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    if (moved) props.onDone();
    else box.focus();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Enter") box.blur();
    else if (e.key === "Escape") {
      setText(null);
      box.blur();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      setText(null);
      props.onChange(tidy(props.value + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 0.01 : 0.1)));
    }
  };
  return (
    <input
      ref={box}
      class="number"
      type="text"
      inputmode="decimal"
      spellcheck={false}
      aria-label={props.label}
      title={`${props.label}: arrastrá para los costados o hacé clic para escribir`}
      value={text() ?? String(tidy(props.value))}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => (drag = null)}
      onFocus={() => (setText(String(tidy(props.value))), box.select())}
      onInput={(e) => setText(e.currentTarget.value)}
      onBlur={finish}
      onKeyDown={key}
    />
  );
}

const hex = (color: readonly number[]) =>
  `#${color
    .slice(0, 3)
    .map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0"))
    .join("")}`;

export function ColorBox(props: { value: readonly number[]; label: string; onChange: (value: number[]) => void; onDone: () => void }) {
  return (
    <input
      class="swatch"
      type="color"
      aria-label={props.label}
      title={props.label}
      value={hex(props.value)}
      onInput={(e) => {
        const value = parseInt(e.currentTarget.value.slice(1), 16);
        props.onChange([value >> 16, (value >> 8) & 255, value & 255].map((c) => Number((c / 255).toFixed(3))));
      }}
      onChange={props.onDone}
    />
  );
}

export function FieldBox(props: { field: Field; value: FieldValue; onChange: (value: FieldValue) => void; onDone: () => void; onError: (message: string) => void }) {
  const choosePicture = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      props.onChange(await api.addPicture(await file.arrayBuffer()));
      props.onDone();
    } catch (e) {
      props.onError(String(e));
    }
  };
  return (
    <Switch>
      <Match when={props.field.kind === "number"}>
        <NumberBox value={props.value as number} label={props.field.name} onChange={props.onChange} onDone={props.onDone} />
      </Match>
      <Match when={props.field.kind === "color"}>
        <ColorBox value={props.value as number[]} label={props.field.name} onChange={props.onChange} onDone={props.onDone} />
      </Match>
      <Match when={props.field.kind === "choice"}>
        <select aria-label={props.field.name} onChange={(e) => (props.onChange(e.currentTarget.value), props.onDone())}>
          <For each={props.field.options}>
            {([value, name]) => (
              <option value={value} selected={value === props.value}>
                {name}
              </option>
            )}
          </For>
        </select>
      </Match>
      <Match when={props.field.kind === "pattern"}>
        <input
          class="pattern"
          type="text"
          maxlength="4"
          spellcheck={false}
          aria-label={props.field.name}
          value={props.value as string}
          onInput={(e) => props.onChange(e.currentTarget.value)}
          onBlur={props.onDone}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </Match>
      <Match when={props.field.kind === "image"}>
        <label class="pick">
          <Show when={props.value} fallback="Elegir…">
            Cambiar…
          </Show>
          <input type="file" accept="image/png,image/jpeg" aria-label={props.field.name} onChange={(e) => choosePicture(e.currentTarget.files)} />
        </label>
      </Match>
    </Switch>
  );
}
