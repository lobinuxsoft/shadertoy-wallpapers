// Undo and redo: the sheets the editor went through. A continuous edit (dragging a node, scrubbing
// a number) is many small changes and one step: changes with the same key join the step that is
// open, until `seal` closes it when the pointer or the field is let go.

const DEEPEST = 200;

export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private open: string | null = null;
  private current: T;

  constructor(start: T) {
    this.current = start;
  }

  get now(): T {
    return this.current;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(next: T, key: string | null = null) {
    if (next === this.current) return;
    if (key === null || key !== this.open) {
      this.past.push(this.current);
      if (this.past.length > DEEPEST) this.past.shift();
    }
    this.open = key;
    this.future = [];
    this.current = next;
  }

  seal() {
    this.open = null;
  }

  undo(): T {
    this.open = null;
    const before = this.past.pop();
    if (before !== undefined) {
      this.future.push(this.current);
      this.current = before;
    }
    return this.current;
  }

  redo(): T {
    this.open = null;
    const after = this.future.pop();
    if (after !== undefined) {
      this.past.push(this.current);
      this.current = after;
    }
    return this.current;
  }
}
