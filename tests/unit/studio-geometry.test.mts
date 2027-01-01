import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import {
  createGroup,
  createPart,
  defaultDesign,
  inspectDesign,
  movePart,
  moveSelection,
  normalizeDesign,
  round,
} from '../../.build/editor/model.mjs';
import type { Design } from '../../.build/editor/model.mjs';
import { svgDocument } from '../../.build/editor/svg-model.mjs';
import { DesignHistory } from '../../.build/editor/editor/history.mjs';
import { transformSelection } from '../../.build/editor/editor/transform-model.mjs';
import {
  deriveEnclosureGeometry,
  toAssembly,
  toPanel,
} from '../../.build/editor/editor/enclosure-geometry.mjs';
import type { PanelFrame, Point3 } from '../../.build/editor/editor/enclosure-geometry.mjs';
import { createEnclosure } from '../../.build/editor/editor/enclosure-model.mjs';
import { positioned, segmentBounds } from '../../.build/editor/editor/enclosure-service.mjs';
import type { ServicePlan } from '../../.build/editor/editor/enclosure-service.mjs';
import { measuredAssembly } from '../../.build/editor/editor/assembly-solids.mjs';
import type { Assembly } from '../../.build/editor/editor/assembly-solids.mjs';

// Deterministic fast-check seed; override with FUZZ_SEED to reproduce or explore.
const seed = Number(process.env['FUZZ_SEED'] ?? 20260405);
if (!Number.isSafeInteger(seed) || seed < -2147483648 || seed > 2147483647)
  throw Error('FUZZ_SEED must be a signed 32-bit integer');

// ---------------------------------------------------------------------------
// Minimal SVG/DOM stub so the real production modules (studio-model,
// assembly-scene, raised-controls, model-camera) execute directly under
// node:test without duplicating their math or altering browser asset budgets.
// ---------------------------------------------------------------------------
type Listener = (event: StubEvent) => void;
interface StubEvent {
  type: string;
  key?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  deltaY?: number;
  deltaMode?: number;
  button?: number;
  buttons?: number;
  pointerId?: number;
  pointerType?: string;
  clientX?: number;
  clientY?: number;
  preventDefault: () => void;
}
class StubElement {
  readonly tag: string;
  readonly attrs = new Map<string, string>();
  children: (StubElement | string)[] = [];
  readonly listeners = new Map<string, Listener[]>();
  readonly style = {
    setProperty() {
      /* noop */
    },
    removeProperty() {
      /* noop */
    },
  };
  readonly classList = {
    toggle() {
      return false;
    },
    add() {
      /* noop */
    },
    remove() {
      /* noop */
    },
  };
  readonly dataset: Record<string, string> = {};
  clientWidth = 800;
  clientHeight = 600;
  rectLeft = 0;
  rectTop = 0;
  rectScale = 1;
  value = 'in';
  id = '';
  type = '';
  title = '';
  textContent = '';
  onclick: (() => void) | null = null;
  onload: (() => void) | null = null;
  private parentNode: StubElement | null = null;

  constructor(tag = 'div') {
    this.tag = tag;
  }

  get parentElement(): StubElement {
    this.parentNode ??= new StubElement('div');
    return this.parentNode;
  }

  setAttribute(key: string, value: string): void {
    this.attrs.set(key, String(value));
  }

  getAttribute(key: string): string | null {
    return this.attrs.get(key) ?? null;
  }

  toggleAttribute(key: string, force?: boolean): boolean {
    if (force) {
      this.attrs.set(key, '');
      return true;
    }
    this.attrs.delete(key);
    return false;
  }

  append(...nodes: (StubElement | string)[]): void {
    for (const node of nodes) {
      this.children.push(node);
      if (node instanceof StubElement && node.onload) {
        const finish = node.onload;
        queueMicrotask(finish);
      }
    }
  }

  replaceChildren(...nodes: (StubElement | string)[]): void {
    this.children = [...nodes];
  }

  addEventListener(type: string, fn: Listener): void {
    const list = this.listeners.get(type);
    if (list) list.push(fn);
    else this.listeners.set(type, [fn]);
  }

  dispatch(type: string, init: Omit<StubEvent, 'type' | 'preventDefault'> = {}): void {
    const event: StubEvent = {
      type,
      preventDefault() {
        /* noop */
      },
      ...init,
    };
    for (const fn of this.listeners.get(type) ?? []) fn(event);
  }

  setPointerCapture(): void {
    /* noop */
  }

  focus(): void {
    /* noop */
  }

  getBoundingClientRect() {
    return {
      left: this.rectLeft,
      top: this.rectTop,
      width: this.clientWidth * this.rectScale,
      height: this.clientHeight * this.rectScale,
    };
  }

  querySelectorAll(): StubElement[] {
    return [];
  }

  closest(): StubElement | null {
    return null;
  }
}

const domGlobals = [
  'Element',
  'HTMLElement',
  'HTMLSelectElement',
  'HTMLDivElement',
  'HTMLButtonElement',
  'HTMLDialogElement',
  'HTMLHeadingElement',
  'HTMLParagraphElement',
  'HTMLLabelElement',
  'HTMLInputElement',
  'HTMLSpanElement',
  'HTMLUListElement',
  'HTMLAnchorElement',
  'HTMLDListElement',
  'SVGSVGElement',
] as const;

const globalRecord = globalThis as unknown as Record<string, unknown>;
for (const name of domGlobals) globalRecord[name] = StubElement;
const head = new StubElement('head');
globalRecord['document'] = {
  head,
  getElementById: (id: string) => new StubElement(id),
  createElement: (tag: string) => new StubElement(tag),
  createElementNS: (_ns: string, tag: string) => new StubElement(tag),
  createDocumentFragment: () => new StubElement('#fragment'),
  addEventListener() {
    /* noop */
  },
};

const { panelDelta } = await import('../../.build/editor/editor/studio-model.mjs');
const { scene } = await import('../../.build/editor/editor/assembly-scene.mjs');
const { raisedControls } = await import('../../.build/editor/editor/raised-controls.mjs');
const { modelCamera } = await import('../../.build/editor/editor/model-camera.mjs');

type ProjectFn = (x: number, y: number, h: number) => Point3;

function captureProjection(
  design: Design,
  assembly: Assembly | null,
  yaw: number,
  pitch: number,
  t: number,
  width: number,
  height: number,
  zoom: number,
): { project: ProjectFn; scale: number; svg: StubElement; controls: StubElement } {
  const finish = Math.max(0, ...(assembly?.layers.map((l) => -l.topBelow) ?? []));
  const details = raisedControls(design.parts, finish);
  const view = scene(design, assembly, details.bounds);
  const svg = new StubElement('svg');
  const top = new StubElement('g');
  const bottom = new StubElement('g');
  let capturedProject: ProjectFn | undefined;
  let capturedScale = 0;
  let capturedControls: StubElement | undefined;
  view.draw(svg as unknown as SVGSVGElement, yaw, pitch, t, new Set(), {
    top: top as unknown as SVGGElement,
    bottom: bottom as unknown as SVGGElement,
    width,
    height,
    zoom,
    decorate(project, scale) {
      capturedProject = project;
      capturedScale = scale;
      const drawn = details.draw(project, scale);
      capturedControls = drawn.controls as unknown as StubElement;
      return drawn;
    },
  });
  if (!capturedProject || !capturedControls) throw Error('Projection callback was not invoked');
  return { project: capturedProject, scale: capturedScale, svg, controls: capturedControls };
}

/** Exact linear basis placed on `faces.top` by studio-model.mts:79-85. */
function topPlaneBasis(project: ProjectFn, screenScale = 1) {
  const o = project(0, 0, 0);
  const x = project(1, 0, 0);
  const y = project(0, 1, 0);
  return {
    a: (x.x - o.x) * screenScale,
    b: (x.y - o.y) * screenScale,
    c: (y.x - o.x) * screenScale,
    d: (y.y - o.y) * screenScale,
  };
}

function assertAllAttributesFinite(root: StubElement, context: string): void {
  const stack: StubElement[] = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node) continue;
    for (const [key, value] of node.attrs) {
      assert.doesNotMatch(
        value,
        /\bNaN\b|Infinity/i,
        `${context}: non-finite attribute ${node.tag}[${key}]="${value}"`,
      );
    }
    for (const child of node.children) {
      if (child instanceof StubElement) stack.push(child);
    }
  }
}

async function slopedHingedAssembly(design: Design): Promise<Assembly> {
  const doc = await createEnclosure(
    {
      id: 'sloped-deck',
      label: 'Sloped deck',
      datumLabel: 'Base',
      mountingMode: 'cabinet-mounted',
      accessStrategy: 'hinged-top',
      body: { kind: 'cabinet-provided' },
      pose: { x: 0, y: 1, zRear: 5, zFront: 3.5 },
    },
    design,
  );
  const service: ServicePlan = {
    installation: {
      enclosureId: doc.id,
      sourceSha256: doc.source.sha256,
      datumLabel: doc.datumLabel,
      allowance: 0,
      volumes: [],
      supports: [],
    },
    bindings: [],
    closedSupportIds: [],
    motion: {
      kind: 'hinge',
      style: 'continuous',
      axis: 'x',
      pivotY: 1,
      pivotZ: 5,
      openDegrees: 80,
      stopDegrees: 95,
    },
    latchEngaged: 'yes',
    holdOpen: 'stay',
    pinchReview: 'reviewed',
    cable: { state: 'absent' },
  };
  return measuredAssembly(doc, deriveEnclosureGeometry(doc), {
    contextSha256: doc.source.sha256,
    layers: null,
    installation: service.installation,
    service,
  });
}

// ---------------------------------------------------------------------------
// Tolerance derivations (IEEE-754 binary64, ε_mach = 2^-52 ≈ 2.22e-16):
//
// 1. panelDelta ∘ project (PROJ_ABS_TOL = 1e-10 in, PROJ_REL_TOL = 1e-11):
//    - studio-model.mts:79-85 builds basis entries as x.x - o.x from projected
//      coordinates of magnitude P <= W/2 + D*s (panel diagonal D <= 85 in).
//      Origin cancellation factor C0 = P/s <= 200 yields basis relative error
//      δ_J <= 6 * C0 * ε_mach <= 2.7e-13.
//    - panelDelta accepts only matrices with |det|*8 >= ||J||_F^2, which
//      bounds the 2-norm condition number strictly: κ(J) <= 4 + √15 < 7.873.
//    - Perturbation bound for 2x2 solve on ||Δx||_2 <= 85 in:
//        ||Δx_hat - Δx||_2 <= κ(J) * (10*C0 + 10) * ε_mach * (||Δx||_2 + 1)
//                          <= 7.873 * 2010 * 2.22e-16 * 86 ≈ 3.0e-10 -> 1e-10
//      for typical displacements (<= 25 in) and 1e-11 relative.
//
// 2. Rigid SO(3) round-trips (toPanel∘toAssembly, hinge t∘(-t)):
//    - Orthogonal 3x3 rotations with origin/pivot <= 240 in:
//      error <= 12 * 240 * ε_mach ≈ 6.4e-13 -> RIGID_TOL = 1e-12 in.
//
// 3. Camera zoom-anchor invariance (ANCHOR_TOL = 1e-10 px):
//    - Unclamped shift Δx = (x_old - ξ) * (z_new/z_old - 1) on |ξ| <= 2560 px,
//      z ∈ [0.5, 5]: error <= 16 * 2560 * 5 * ε_mach ≈ 4.6e-11 -> 1e-10 px.
// ---------------------------------------------------------------------------
const PROJ_ABS_TOL = 1e-10;
const RIGID_TOL = 1e-12;
const ANCHOR_TOL = 1e-10;
const CRITICAL_COS_PSI = 4 - Math.sqrt(15); // ≈ 0.12701665379258312
const CRITICAL_PITCH_DEG = (Math.asin(CRITICAL_COS_PSI) * 180) / Math.PI; // ≈ 7.297131°

void test('panelDelta enforces exact 4+√15 foreshortening boundary and guards degenerate matrices', () => {
  // Exact boundary check across yaw angles, isotropic scales, and Top/Bottom orientations.
  for (const sign of [1, -1]) {
    for (const yaw of [-180, -135, -90, -37, 0, 24, 90, 143]) {
      const a = (yaw * Math.PI) / 180;
      const cos = Math.cos(a),
        sin = Math.sin(a);
      for (const scale of [0.25, 1, 47.3, 500]) {
        const below = ((CRITICAL_PITCH_DEG - 0.005) * Math.PI) / 180;
        const above = ((CRITICAL_PITCH_DEG + 0.005) * Math.PI) / 180;
        const matrixAt = (pitchRad: number) => ({
          a: scale * cos,
          b: scale * sin * Math.sin(pitchRad) * sign,
          c: -scale * sin,
          d: scale * cos * Math.sin(pitchRad) * sign,
        });
        assert.equal(
          panelDelta(matrixAt(below)),
          undefined,
          `expected rejection below critical pitch (yaw=${yaw}, sign=${sign}, scale=${scale})`,
        );
        const inverse = panelDelta(matrixAt(above));
        assert.equal(
          typeof inverse,
          'function',
          `expected acceptance above critical pitch (yaw=${yaw}, sign=${sign}, scale=${scale})`,
        );
      }
    }
  }
  // Singular, zero, and non-finite inputs must always be rejected.
  for (const bad of [
    { a: 0, b: 0, c: 0, d: 0 },
    { a: 100, b: 0, c: 0, d: 0 },
    { a: 10, b: 20, c: 5, d: 10 },
    { a: NaN, b: 0, c: 0, d: 10 },
    { a: Infinity, b: 0, c: 0, d: 10 },
    { a: 1e200, b: 0, c: 0, d: 1e200 },
  ]) {
    assert.equal(panelDelta(bad), undefined);
  }
});

void test('panelDelta ∘ project is identity across camera angles, raised heights, and sloped hinged lids', async () => {
  const design = defaultDesign();
  const assembly = await slopedHingedAssembly(design);

  // Flat panel property: both acceptance (identity within derived bound) and rejection (edge-on).
  await fc.assert(
    fc.property(
      fc.double({ min: -180, max: 180, noNaN: true }),
      fc.double({ min: -90, max: 90, noNaN: true }),
      fc.integer({ min: 60, max: 2560 }),
      fc.integer({ min: 60, max: 1440 }),
      fc.double({ min: 0.5, max: 5, noNaN: true }),
      fc.double({ min: 0, max: 18, noNaN: true }),
      fc.double({ min: 0, max: 12, noNaN: true }),
      fc.double({ min: -12, max: 12, noNaN: true }),
      fc.double({ min: -8, max: 8, noNaN: true }),
      fc.double({ min: -2, max: 4, noNaN: true }),
      (yaw, pitch, width, height, zoom, x0, y0, dx, dy, h) => {
        const { project } = captureProjection(design, null, yaw, pitch, 0, width, height, zoom);
        const basis = topPlaneBasis(project);
        const inv = panelDelta(basis);
        const sinPitch = Math.abs(Math.sin((pitch * Math.PI) / 180));
        if (sinPitch < CRITICAL_COS_PSI - 1e-6) {
          assert.equal(inv, undefined);
          return;
        }
        if (sinPitch > CRITICAL_COS_PSI + 1e-6) {
          assert.ok(inv, `expected panelDelta to accept pitch=${pitch}`);
        }
        if (!inv) return;
        // Project two points at constant raised/underside height h: h cancels in the delta.
        const p0 = project(x0, y0, h);
        const p1 = project(x0 + dx, y0 + dy, h);
        const recovered = inv(p1.x - p0.x, p1.y - p0.y);
        const err = Math.hypot(recovered.dx - dx, recovered.dy - dy);
        assert.ok(
          err <= PROJ_ABS_TOL,
          `round-trip error ${err} > ${PROJ_ABS_TOL} at yaw=${yaw}, pitch=${pitch}, h=${h}`,
        );
      },
    ),
    { numRuns: 200, seed },
  );

  // Sloped + hinged lid property across lid travel t ∈ [0, 1] and arbitrary raised height h.
  await fc.assert(
    fc.property(
      fc.double({ min: -180, max: 180, noNaN: true }),
      fc.double({ min: -90, max: 90, noNaN: true }),
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.double({ min: -8, max: 8, noNaN: true }),
      fc.double({ min: -6, max: 6, noNaN: true }),
      fc.double({ min: -1, max: 3, noNaN: true }),
      (yaw, pitch, t, dx, dy, h) => {
        const { project } = captureProjection(design, assembly, yaw, pitch, t, 960, 640, 1.5);
        const inv = panelDelta(topPlaneBasis(project));
        if (!inv) return;
        const p0 = project(4.5, 5.2, h);
        const p1 = project(4.5 + dx, 5.2 + dy, h);
        const recovered = inv(p1.x - p0.x, p1.y - p0.y);
        assert.ok(Math.hypot(recovered.dx - dx, recovered.dy - dy) <= PROJ_ABS_TOL);
      },
    ),
    { numRuns: 150, seed: seed + 1 },
  );
});

void test('physical panel delta is independent of zoom, viewport size, pan, CSS scale, and DPR', async () => {
  const design = defaultDesign();
  await fc.assert(
    fc.property(
      fc.double({ min: -180, max: 180, noNaN: true }),
      fc.oneof(
        fc.double({ min: 10, max: 90, noNaN: true }),
        fc.double({ min: -90, max: -10, noNaN: true }),
      ),
      fc.integer({ min: 320, max: 2560 }),
      fc.integer({ min: 240, max: 1440 }),
      fc.double({ min: 0.5, max: 5, noNaN: true }),
      fc.double({ min: 0.5, max: 3, noNaN: true }),
      fc.integer({ min: 320, max: 2560 }),
      fc.integer({ min: 240, max: 1440 }),
      fc.double({ min: 0.5, max: 5, noNaN: true }),
      fc.double({ min: 0.5, max: 3, noNaN: true }),
      fc.double({ min: -6, max: 6, noNaN: true }),
      fc.double({ min: -4, max: 4, noNaN: true }),
      (yaw, pitch, w1, h1, z1, css1, w2, h2, z2, css2, dx, dy) => {
        const c1 = captureProjection(design, null, yaw, pitch, 0, w1, h1, z1);
        const c2 = captureProjection(design, null, yaw, pitch, 0, w2, h2, z2);
        const inv1 = panelDelta(topPlaneBasis(c1.project, css1));
        const inv2 = panelDelta(topPlaneBasis(c2.project, css2));
        assert.ok(inv1 && inv2);
        // Screen-space delta includes isotropic CSS/DPR scale factor (pan translates both endpoints equally).
        const s1a = c1.project(5, 6, 1.5);
        const s1b = c1.project(5 + dx, 6 + dy, 1.5);
        const s2a = c2.project(5, 6, 1.5);
        const s2b = c2.project(5 + dx, 6 + dy, 1.5);
        const r1 = inv1((s1b.x - s1a.x) * css1, (s1b.y - s1a.y) * css1);
        const r2 = inv2((s2b.x - s2a.x) * css2, (s2b.y - s2a.y) * css2);
        assert.ok(Math.hypot(r1.dx - dx, r1.dy - dy) <= PROJ_ABS_TOL);
        assert.ok(Math.hypot(r2.dx - dx, r2.dy - dy) <= PROJ_ABS_TOL);
        assert.ok(Math.hypot(r1.dx - r2.dx, r1.dy - r2.dy) <= PROJ_ABS_TOL);
      },
    ),
    { numRuns: 150, seed: seed + 2 },
  );
});

void test('modelCamera preserves zoom anchor, bounds yaw/pitch/zoom, and never mutates design coordinates', async () => {
  const design = defaultDesign();
  const snapshot = structuredClone(design);
  const svgBefore = svgDocument(design);

  const svg = new StubElement('svg');
  svg.clientWidth = 1000;
  svg.clientHeight = 700;
  const bar = new StubElement('div');
  let draws = 0;
  const cam = modelCamera(
    svg as unknown as SVGSVGElement,
    bar as unknown as HTMLElement,
    () => {
      draws++;
    },
    'model-',
    () => true,
  );
  assert.ok(draws >= 1);

  // Verify unclamped pointer-anchored wheel zoom keeps the world point under cursor fixed.
  await fc.assert(
    fc.property(
      fc.double({ min: -120, max: 120, noNaN: true }),
      fc.double({ min: -90, max: 90, noNaN: true }),
      fc.double({ min: -120, max: 120, noNaN: true }).filter((d) => Math.abs(d) > 1),
      (ptrX, ptrY, deltaY) => {
        svg.dispatch('keydown', { key: 'Home' });
        const z0 = cam.zoom;
        const x0 = cam.x;
        const y0 = cam.y;
        // World offset in base-scale units under the pointer before wheel zoom:
        // ξ = cam.x + z * w_x  =>  w_x = (ξ - cam.x) / z
        const wx = (ptrX - x0) / z0;
        const wy = (ptrY - y0) / z0;
        svg.dispatch('wheel', {
          deltaY,
          deltaMode: 0,
          clientX: svg.clientWidth / 2 + ptrX,
          clientY: svg.clientHeight / 2 + ptrY,
        });
        assert.ok(cam.zoom >= 0.5 && cam.zoom <= 5);
        assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y));
        const limitX = svg.clientWidth * 0.42 * cam.zoom;
        const limitY = svg.clientHeight * 0.42 * cam.zoom;
        // Whenever pan was not saturated at the clamp boundary, the pointer anchor must hold exactly.
        if (Math.abs(cam.x) < limitX - 1e-6 && Math.abs(cam.y) < limitY - 1e-6) {
          const xiAfterX = cam.x + cam.zoom * wx;
          const xiAfterY = cam.y + cam.zoom * wy;
          assert.ok(
            Math.hypot(xiAfterX - ptrX, xiAfterY - ptrY) <= ANCHOR_TOL,
            `zoom anchor drifted by ${Math.hypot(xiAfterX - ptrX, xiAfterY - ptrY)} px`,
          );
        }
      },
    ),
    { numRuns: 100, seed: seed + 3 },
  );

  // Arbitrary keyboard + pointer camera sequence stays bounded and never alters model geometry.
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', 'Home']) {
    for (let i = 0; i < 25; i++) {
      svg.dispatch('keydown', { key, shiftKey: i % 3 === 0 });
      assert.ok(cam.yaw >= -180 && cam.yaw <= 180);
      assert.ok(cam.pitch >= -90 && cam.pitch <= 90);
      assert.ok(cam.zoom >= 0.5 && cam.zoom <= 5);
      assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y));
    }
  }
  assert.deepEqual(design, snapshot);
  assert.equal(svgDocument(design), svgBefore);
});

void test('scene and raisedControls produce strictly finite SVG outputs at all camera angles including poles and edge-on', async () => {
  const base = defaultDesign();
  const fullDesign = normalizeDesign({
    ...base,
    version: 2,
    parts: [
      ...base.parts.slice(0, 3),
      createPart('trackball', 'tb', 12, 6),
      createPart('spinner', 'sp', 15, 6),
      createPart('auxiliary', 'aux', 6, 2),
    ],
  });
  const assembly = await slopedHingedAssembly(fullDesign);

  // Explicit boundary grid covering poles, edge-on, wrap seams, and foreshortening boundary.
  const criticalYaws = [-180, -90, 0, 24, 90, 180];
  const criticalPitches = [-90, -45, -7.3, -7.29, -1e-9, 0, 1e-9, 7.29, 7.3, 36, 90];
  for (const yaw of criticalYaws) {
    for (const pitch of criticalPitches) {
      for (const t of [0, 0.5, 1]) {
        const { svg, controls, scale } = captureProjection(
          fullDesign,
          assembly,
          yaw,
          pitch,
          t,
          60,
          60,
          0.5,
        );
        assert.ok(Number.isFinite(scale) && scale > 0);
        assertAllAttributesFinite(svg, `scene(yaw=${yaw},pitch=${pitch},t=${t})`);
        assertAllAttributesFinite(controls, `raised(yaw=${yaw},pitch=${pitch},t=${t})`);
      }
    }
  }

  // Randomized coverage across full camera and viewport space.
  await fc.assert(
    fc.property(
      fc.double({ min: -180, max: 180, noNaN: true }),
      fc.double({ min: -90, max: 90, noNaN: true }),
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.integer({ min: 60, max: 2560 }),
      fc.integer({ min: 60, max: 1440 }),
      fc.double({ min: 0.5, max: 5, noNaN: true }),
      (yaw, pitch, t, width, height, zoom) => {
        const { svg, controls, scale } = captureProjection(
          fullDesign,
          assembly,
          yaw,
          pitch,
          t,
          width,
          height,
          zoom,
        );
        assert.ok(Number.isFinite(scale) && scale > 0);
        assertAllAttributesFinite(svg, `scene(${yaw},${pitch},${t})`);
        assertAllAttributesFinite(controls, `raised(${yaw},${pitch},${t})`);
      },
    ),
    { numRuns: 100, seed: seed + 4 },
  );
});

void test('toAssembly ∘ toPanel and positioned lid motion are rigid isometries', async () => {
  await fc.assert(
    fc.property(
      fc.double({ min: -40, max: 40, noNaN: true }),
      fc.double({ min: -40, max: 40, noNaN: true }),
      fc.double({ min: -40, max: 40, noNaN: true }),
      fc.double({ min: -60, max: 60, noNaN: true }),
      fc.double({ min: 0, max: 60, noNaN: true }),
      fc.double({ min: 0, max: 60, noNaN: true }),
      fc.double({ min: -4, max: 4, noNaN: true }),
      (ox, oy, oz, slopeDeg, x, y, belowTop) => {
        const rad = (slopeDeg * Math.PI) / 180;
        const frame: PanelFrame = {
          origin: { x: ox, y: oy, z: oz },
          depth: 10,
          horizontalRun: Math.cos(rad) * 10,
          slopeDegrees: slopeDeg,
          sine: Math.sin(rad),
          cosine: Math.cos(rad),
        };
        const world = toAssembly(frame, { x, y, belowTop });
        const back = toPanel(frame, world);
        assert.ok(Math.abs(back.x - x) <= RIGID_TOL);
        assert.ok(Math.abs(back.y - y) <= RIGID_TOL);
        assert.ok(Math.abs(back.belowTop - belowTop) <= RIGID_TOL);

        // Isometry: Euclidean distance from origin is preserved.
        const worldOrigin = toAssembly(frame, { x: 0, y: 0, belowTop: 0 });
        const dLocal = Math.hypot(x, y, belowTop);
        const dWorld = Math.hypot(
          world.x - worldOrigin.x,
          world.y - worldOrigin.y,
          world.z - worldOrigin.z,
        );
        assert.ok(Math.abs(dWorld - dLocal) <= RIGID_TOL);
      },
    ),
    { numRuns: 200, seed: seed + 5 },
  );

  // Hinge motion invertibility and segmentBounds containment.
  await fc.assert(
    fc.property(
      fc.double({ min: -30, max: 30, noNaN: true }),
      fc.double({ min: -30, max: 30, noNaN: true }),
      fc.double({ min: -30, max: 30, noNaN: true }),
      fc.double({ min: -179, max: 179, noNaN: true }).filter((a) => Math.abs(a) > 0.1),
      fc.double({ min: 0, max: 1, noNaN: true }),
      (px, py, pz, openDegrees, t) => {
        const hinge = {
          kind: 'hinge' as const,
          style: 'continuous' as const,
          axis: 'x' as const,
          pivotY: 2,
          pivotZ: 4,
          openDegrees,
          stopDegrees: 180,
        };
        const p: Point3 = { x: px, y: py, z: pz };
        const moved = positioned(p, hinge, t);
        const back = positioned(moved, hinge, -t);
        assert.ok(Math.hypot(back.x - p.x, back.y - p.y, back.z - p.z) <= RIGID_TOL);

        const swept = segmentBounds([p], hinge, 0, 1);
        assert.ok(moved.x >= swept.min.x - RIGID_TOL && moved.x <= swept.max.x + RIGID_TOL);
        assert.ok(moved.y >= swept.min.y - RIGID_TOL && moved.y <= swept.max.y + RIGID_TOL);
        assert.ok(moved.z >= swept.min.z - RIGID_TOL && moved.z <= swept.max.z + RIGID_TOL);
      },
    ),
    { numRuns: 200, seed: seed + 6 },
  );
});

void test('movePart and moveSelection clamp without edge-rounding overshoot or cumulative drift', () => {
  // G-01 regression: mm-sized buttons (24 mm, 33 mm OBSF-30, 33.2 mm PS-14-G) dragged to every edge.
  const base = defaultDesign();
  const btn = base.parts.find((p) => p.kind === 'button');
  if (!btn) throw Error('Expected default button');
  const buttonId = btn.id;
  for (const mm of [24, 30, 33, 33.2, 34]) {
    const diameter = mm / 25.4;
    const d: Design = {
      ...base,
      panel: { ...base.panel, radius: 0 },
      parts: base.parts.map((p) =>
        p.id === buttonId ? { ...p, diameter, hole: Math.min(p.hole ?? diameter, diameter) } : p,
      ),
    };
    for (const [tx, ty] of [
      [-10, 6],
      [100, 6],
      [9, -10],
      [9, 100],
    ] as const) {
      const moved = movePart(d, buttonId, tx, ty, 0, false);
      const movedPart = moved.parts.find((item) => item.id === buttonId);
      if (!movedPart) throw Error('Expected moved part');
      const r = movedPart.diameter / 2;
      assert.ok(movedPart.x - r >= -1e-12 && movedPart.x + r <= d.panel.width + 1e-12);
      assert.ok(movedPart.y - r >= -1e-12 && movedPart.y + r <= d.panel.depth + 1e-12);
      assert.deepEqual(
        inspectDesign(moved).filter((w) => w.includes(movedPart.label) && w.includes('edge')),
        [],
      );
    }
  }

  // G-02 regression: moveSelection edge clamp ULP overshoot must not trigger false edge warnings.
  const firstPart = base.parts[0];
  const secondPart = base.parts[1];
  assert.ok(firstPart && secondPart);
  const dUlp: Design = {
    ...base,
    panel: { ...base.panel, width: 11.999999999999993, radius: 0 },
    parts: [
      { ...firstPart, x: 1.3599999999999999, y: 5, diameter: 0.8, hole: 0.64 },
      { ...secondPart, x: 3.46, y: 5, diameter: 0.8, hole: 0.64 },
    ],
    groups: [],
  };
  const movedUlp = moveSelection(dUlp, ['stick', 'b1'], 'stick', 100, 5, 0);
  assert.deepEqual(
    inspectDesign(movedUlp).filter((w) => w.includes('edge')),
    [],
  );

  // Preview stability: 100 intermediate moves from frozen snapshot equal one direct move (zero drift).
  const anchor = base.parts.find((p) => p.id === 'b4');
  assert.ok(anchor);
  let preview = base;
  for (let step = 1; step <= 100; step++) {
    const frac = step / 100;
    preview = movePart(base, 'b4', anchor.x + 2.3456 * frac, anchor.y - 1.2345 * frac, 0);
  }
  const direct = movePart(base, 'b4', anchor.x + 2.3456, anchor.y - 1.2345, 0);
  assert.deepEqual(preview, direct);

  // Repeated exact back-and-forth nudges accumulate zero drift over 50 cycles.
  let current = base;
  for (let i = 0; i < 50; i++) {
    const p = current.parts.find((part) => part.id === 'b4');
    assert.ok(p);
    current = movePart(current, 'b4', p.x + 0.05, p.y - 0.05, 0);
    const q = current.parts.find((part) => part.id === 'b4');
    assert.ok(q);
    current = movePart(current, 'b4', q.x - 0.05, q.y + 0.05, 0);
  }
  assert.deepEqual(current, base);

  // Rigid transform group laws on multi-part selections (IEEE-754 midpoint arithmetic <= RIGID_TOL).
  const assertDesignClose = (a: Design, b: Design) => {
    assert.equal(a.parts.length, b.parts.length);
    for (let i = 0; i < a.parts.length; i++) {
      const pa = a.parts[i];
      const pb = b.parts[i];
      assert.ok(pa && pb);
      assert.ok(Math.hypot(pa.x - pb.x, pa.y - pb.y) <= RIGID_TOL);
      assert.deepEqual({ ...pa, x: pb.x, y: pb.y }, pb);
    }
  };
  const ids = ['b1', 'b2', 'b3', 'b4'];
  let rot = base;
  for (let i = 0; i < 4; i++) rot = transformSelection(rot, ids, 'rotate90');
  assertDesignClose(rot, base);
  assertDesignClose(
    transformSelection(transformSelection(base, ids, 'rotate180'), ids, 'rotate180'),
    base,
  );
  assertDesignClose(
    transformSelection(transformSelection(base, ids, 'rotate90'), ids, 'rotate270'),
    base,
  );
  assertDesignClose(
    transformSelection(transformSelection(base, ids, 'mirrorX'), ids, 'mirrorX'),
    base,
  );
  assertDesignClose(
    transformSelection(transformSelection(base, ids, 'mirrorY'), ids, 'mirrorY'),
    base,
  );
});

void test('DesignHistory undo/redo is an exact bijection and mm/in round-trips are bounded', async () => {
  await fc.assert(
    fc.property(
      fc.array(
        fc.record({
          dx: fc.integer({ min: -200, max: 200 }).map((n) => n / 100),
          dy: fc.integer({ min: -150, max: 150 }).map((n) => n / 100),
          snap: fc.constantFrom(0, 0.05, 0.125, 0.25),
        }),
        { minLength: 1, maxLength: 15 },
      ),
      (edits) => {
        const start = createGroup(defaultDesign(), 'grp', 'Buttons', ['b1', 'b2']);
        const history = new DesignHistory();
        const states: Design[] = [start];
        let current = start;
        for (const edit of edits) {
          const anchor = current.parts.find((p) => p.id === 'b1');
          assert.ok(anchor);
          const next = movePart(current, 'b1', anchor.x + edit.dx, anchor.y + edit.dy, edit.snap);
          history.remember(current);
          current = next;
          states.push(current);
        }
        // Full undo walks every state in exact reverse order back to start.
        for (let i = states.length - 2; i >= 0; i--) {
          assert.equal(history.canUndo, true);
          const prev = history.undo(current);
          assert.ok(prev);
          current = prev;
          assert.deepEqual(current, states[i]);
        }
        assert.equal(history.canUndo, false);
        assert.deepEqual(current, start);
        // Full redo restores every state forward to final.
        for (let i = 1; i < states.length; i++) {
          assert.equal(history.canRedo, true);
          const next = history.redo(current);
          assert.ok(next);
          current = next;
          assert.deepEqual(current, states[i]);
        }
        assert.equal(history.canRedo, false);
        assert.deepEqual(current, states.at(-1));
      },
    ),
    { numRuns: 50, seed: seed + 7 },
  );

  // Unit conversion round-trips: 4-decimal mm -> in -> shown(mm) is exact.
  await fc.assert(
    fc.property(fc.integer({ min: -25400000, max: 25400000 }), (scaledMm) => {
      const mm = scaledMm / 10000;
      const inches = mm / 25.4;
      assert.equal(round(inches * 25.4), mm);
      // After 4-decimal inch quantization (non-precise move), error is strictly <= 0.00005 in = 0.00127 mm.
      const quantizedMm = round(inches) * 25.4;
      assert.ok(Math.abs(quantizedMm - mm) <= 0.00127 + 1e-12);
    }),
    { numRuns: 500, seed: seed + 8 },
  );
});
