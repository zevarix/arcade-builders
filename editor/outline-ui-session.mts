import type { CabinetGeometry } from './cabinet-geometry.mjs';
import { errorMessage, units } from './dom.mjs';
import { Geo } from './outline-math.mjs';
import { booleanOutline, offsetOutline } from './outline-ops.mjs';
import {
  OutlineHistory,
  active,
  cornerMode,
  layers,
  point,
  primary,
  removeAnchors,
  shapeCorners,
  splitEdge,
  symmetric,
  translate,
  validateEdit,
  type Layer,
  type Locks,
  type Point,
  type Snapshot,
  type Operation,
} from './outline-ui-model.mjs';
import { OutlineScene, type Overlay } from './outline-ui-scene.mjs';

export const modes = {
  select: [
    'Select',
    'A',
    'Drag points or handles. Shift-click selects more than one.',
    'M5 3 20 13l-7 1-3 7z',
  ],
  multi: [
    'Multi',
    'M',
    'Tap points to select a group. Drag any selected point to move them.',
    'M9 4H4v5m11-5h5v5M4 15v5h5m1-10 12 6-6 1-1 5z',
  ],
  pen: [
    'Pen',
    'P',
    'Start a new path. Click for corners or drag for curves.',
    'M3 21 7 8l8-3 4 4-3 8zM3 21l8-8m0-2a1 1 0 1 0 2 2 1 1 0 1 0-2-2M15 5l3-3 4 4-3 3',
  ],
  add: ['Add', '+', 'Click any edge to add an anchor.', 'M2 12h6m6 0h8M8 9h6v6H8zM15 5h6m-3-3v6'],
  remove: [
    'Remove',
    '−',
    'Click an anchor to remove it and join the neighboring edges.',
    'M2 12h6m6 0h8M8 9h6v6H8zM15 5h6',
  ],
  curve: [
    'Curve',
    'C',
    'Click to switch corner type. Drag to set a tangent.',
    'M2 18Q5 4 12 12t10-6M6 6l12 12M4 4h3v3H4zM17 17h3v3h-3z',
  ],
  measure: [
    'Measure',
    'R',
    'Select two positions to measure their distance.',
    'M2 15 15 2l7 7L9 22ZM6 11l3.5 3.5M9 8l2 2m1-5 3.5 3.5',
  ],
  pan: [
    'Pan',
    'H',
    'Drag the canvas. Fit recenters the active outline.',
    'M8 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 7-7 7H9L3 13q-1-4 5 0z',
  ],
} as const;
export type Mode = keyof typeof modes;
export const operations = {
  replace: 'Replace',
  union: 'Unite',
  subtract: 'Subtract',
  intersect: 'Intersect',
} as const;

export class OutlineSession {
  state: Snapshot;
  readonly history: OutlineHistory;
  readonly overlay: Overlay = {
    hover: null,
    alignment: {},
    guides: true,
    controls: true,
    measure: [],
  };
  readonly locks: Record<Layer, Locks> = {
    box: { width: false, height: false },
    top: { width: false, height: false },
    side: { width: false, height: false },
  };
  mode: Mode = 'select';
  operation: Operation = 'replace';
  mirrorEnabled = true;
  snap = units() === 'in' ? 0.125 : 1 / 25.4;
  dragging = false;
  message = '';
  problem = false;
  refresh: () => void = () => undefined;
  constructor(
    readonly scene: OutlineScene,
    readonly original: CabinetGeometry,
    layer: Layer,
  ) {
    this.state = { geometry: structuredClone(original), layer, draft: null, selected: [0] };
    this.history = new OutlineHistory(this.state);
  }
  get points() {
    return active(this.state);
  }
  // Keep the user's preference separate from whether the current outline supports it.
  mirrors(s = this.state) {
    return this.mirrorEnabled && s.layer !== 'side' && !s.draft && symmetric(active(s));
  }
  get current() {
    return point(this.points, primary(this.state));
  }
  get changed() {
    return JSON.stringify(this.state.geometry) !== JSON.stringify(this.original);
  }
  get dirty() {
    return this.changed || !!this.state.draft;
  }
  get hint() {
    const stroke = this.state.draft;
    return stroke
      ? operations[stroke.operation] +
          ' · ' +
          stroke.points.length +
          (stroke.points.length === 1 ? ' point' : ' points') +
          '. Click the first point or press Enter to close.'
      : modes[this.mode][2];
  }
  select(i: number) {
    this.state.selected = [i];
    this.tool('select');
  }
  show(message = '', problem = false) {
    this.problem = problem;
    this.message = message;
    this.scene.paint(this.state, this.overlay);
    this.refresh();
  }
  tool(mode: Mode) {
    if (this.dragging || (this.state.draft && mode !== 'pen' && mode !== 'pan')) return;
    this.overlay.hover = null;
    this.overlay.alignment = {};
    this.overlay.measure = [];
    this.mode = mode;
    this.show();
  }
  target(layer: Layer) {
    if (this.dragging || this.state.draft || layer === this.state.layer) return;
    this.state.layer = layer;
    this.state.selected = [0];
    this.scene.fit(this.state);
    this.tool('select');
  }
  // Preview uses clones. Only validated pointer releases or explicit numeric
  // changes are recorded, and invalid gestures leave the redo stack intact.
  commit(before: Snapshot, title: string, refit = false) {
    try {
      validateEdit(before, this.state, this.locks[this.state.layer], this.mirrors(before));
      if (
        JSON.stringify([before.geometry, before.draft]) !==
        JSON.stringify([this.state.geometry, this.state.draft])
      ) {
        this.history.record(before, this.state, title);
      }
    } catch (e) {
      this.state = before;
      this.show(errorMessage(e), true);
      return false;
    }
    if (refit) this.scene.fit(this.state);
    this.show(title);
    return true;
  }
  edit(title: string, fn: (s: Snapshot) => void, refit = false) {
    if (this.dragging) return false;
    const before = structuredClone(this.state);
    try {
      fn(this.state);
    } catch (err) {
      this.state = before;
      this.show(errorMessage(err), true);
      return false;
    }
    return this.commit(before, title, refit);
  }
  jump(index: number) {
    if (index < 0 || index >= this.history.entries.length || this.dragging) return;
    const from = this.state.layer;
    this.state = this.history.jump(index);
    const stroke = this.state.draft;
    this.overlay.hover = null;
    this.overlay.measure = [];
    this.overlay.alignment = {};
    this.mode = stroke ? 'pen' : 'select';
    if (stroke) this.operation = stroke.operation;
    if (from !== this.state.layer || !this.onScreen()) this.scene.fit(this.state);
    this.show('History · ' + point(this.history.entries, index).name);
  }
  onScreen() {
    const p = this.scene.screen(this.current);
    return (
      p.x >= 0 &&
      p.y >= 0 &&
      p.x <= this.scene.svg.clientWidth &&
      p.y <= this.scene.svg.clientHeight
    );
  }
  travel(direction: -1 | 1) {
    this.jump(this.history.index + direction);
  }
  move(delta: Point) {
    this.edit('Move anchors', (s) => translate(active(s), s.selected, this.mirrors(), delta));
  }
  add(index: number, t = 0.5) {
    if (this.state.draft) return;
    this.overlay.hover = null;
    if (this.edit('Add anchor', (s) => splitEdge(s, this.mirrors(), index, t))) this.tool('select');
  }
  remove() {
    if (!this.state.draft) this.edit('Remove anchors', (s) => removeAnchors(s, this.mirrors()));
  }
  smooth(smooth: boolean) {
    this.edit(smooth ? 'Make smooth' : 'Make corner', (s) =>
      cornerMode(active(s), s.selected, this.mirrors(), smooth),
    );
  }
  round(kind: 'round' | 'chamfer', size: number) {
    this.edit(kind === 'round' ? 'Round corners' : 'Chamfer corners', (s) =>
      shapeCorners(s, this.mirrors(), kind, size),
    );
  }
  offset(amount: number) {
    this.edit(
      'Offset path',
      (s) => {
        s.geometry[s.layer] = offsetOutline(active(s), amount);
        s.selected = [0];
      },
      true,
    );
  }
  close() {
    const d = this.state.draft;
    if (!d || this.dragging) return;
    const problem = Geo.valid(d.points);
    if (problem) {
      this.show(problem, true);
      return;
    }
    if (
      d.operation === 'replace' &&
      !confirm(
        'Replace the ' +
          layers[this.state.layer].toLowerCase() +
          ' with this Pen outline? Undo restores the previous path. The cabinet stays unchanged until you apply.',
      )
    )
      return;
    this.overlay.hover = null;
    const ok = this.edit(
      operations[d.operation] + ' outline',
      (s) => {
        s.geometry[s.layer] =
          d.operation === 'replace' ? d.points : booleanOutline(active(s), d.points, d.operation);
        s.draft = null;
        s.selected = [0];
      },
      true,
    );
    if (ok) {
      this.operation = 'replace';
      this.tool('select');
    }
  }
  abandon() {
    if (!this.state.draft) return;
    if (
      this.edit('Cancel Pen stroke', (s) => {
        s.draft = null;
      })
    ) {
      this.operation = 'replace';
      this.tool('select');
    }
  }
}
