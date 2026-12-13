import type { Design } from '../model.mjs';

export class DesignHistory {
  private readonly past: Design[] = [];
  private readonly future: Design[] = [];
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  remember(before: Design): void {
    this.past.push(before);
    if (this.past.length > 100) this.past.shift();
    this.future.length = 0;
  }
  undo(current: Design): Design | undefined {
    const next = this.past.pop();
    if (next) this.future.push(current);
    return next;
  }
  redo(current: Design): Design | undefined {
    const next = this.future.pop();
    if (next) this.past.push(current);
    return next;
  }
}
