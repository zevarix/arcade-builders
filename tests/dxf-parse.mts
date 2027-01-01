import assert from 'node:assert/strict';
import { required } from './tooling-helpers.mts';

export interface ParsedCircle {
  handle: string;
  layer: string;
  cx: number;
  cy: number;
  r: number;
}
export interface ParsedPoly {
  handle: string;
  layer: string;
  closed: boolean;
  vertices: [number, number, number][];
}
export interface ParsedDxf {
  insunits: number | null;
  measurement: number | null;
  layers: Set<string>;
  handles: string[];
  circles: ParsedCircle[];
  polylines: ParsedPoly[];
}

export function parseDxf(content: string): ParsedDxf {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number(lines[i]?.trim());
    const val = lines[i + 1]?.trim() ?? '';
    if (Number.isFinite(code)) pairs.push([code, val]);
  }
  let insunits: number | null = null;
  let measurement: number | null = null;
  const layers = new Set<string>();
  for (let i = 0; i + 1 < pairs.length; i++) {
    const [c, v] = required(pairs[i]);
    const [nc, nv] = required(pairs[i + 1]);
    if (c === 9 && v === '$INSUNITS' && nc === 70) insunits = Number(nv);
    if (c === 9 && v === '$MEASUREMENT' && nc === 70) measurement = Number(nv);
    if (c === 0 && v === 'LAYER') {
      for (let j = i + 1; j < pairs.length && pairs[j]?.[0] !== 0; j++)
        if (pairs[j]?.[0] === 2) layers.add(required(pairs[j])[1]);
    }
  }
  const handles: string[] = [];
  const circles: ParsedCircle[] = [];
  const polylines: ParsedPoly[] = [];
  let inEntities = false;
  let i = 0;
  while (i < pairs.length) {
    const [c, v] = required(pairs[i]);
    if (c === 2 && v === 'ENTITIES') {
      inEntities = true;
      i++;
      continue;
    }
    if (inEntities && c === 0 && v === 'ENDSEC') break;
    if (inEntities && c === 0 && (v === 'CIRCLE' || v === 'LWPOLYLINE')) {
      const kind = v;
      i++;
      let handle = '';
      let layer = '';
      let cx = 0;
      let cy = 0;
      let r = 0;
      let closed = false;
      const vertices: [number, number, number][] = [];
      let vx: number | null = null;
      while (i < pairs.length && pairs[i]?.[0] !== 0) {
        const [ec, ev] = required(pairs[i]);
        if (ec === 5) handle = ev;
        else if (ec === 8) layer = ev;
        else if (ec === 70 && kind === 'LWPOLYLINE') closed = (Number(ev) & 1) === 1;
        else if (ec === 10) {
          if (kind === 'CIRCLE') cx = Number(ev);
          else vx = Number(ev);
        } else if (ec === 20) {
          if (kind === 'CIRCLE') cy = Number(ev);
          else if (vx !== null) {
            vertices.push([vx, Number(ev), 0]);
            vx = null;
          }
        } else if (ec === 42 && kind === 'LWPOLYLINE' && vertices.length) {
          required(vertices.at(-1))[2] = Number(ev);
        } else if (ec === 40 && kind === 'CIRCLE') r = Number(ev);
        i++;
      }
      handles.push(handle);
      if (kind === 'CIRCLE') circles.push({ handle, layer, cx, cy, r });
      else polylines.push({ handle, layer, closed, vertices });
      continue;
    }
    i++;
  }
  return { insunits, measurement, layers, handles, circles, polylines };
}

export function assertValidDxfMeta(parsed: ParsedDxf, units: 'in' | 'mm', label = '') {
  const tag = label ? label + ': ' : '';
  assert.equal(parsed.insunits, units === 'in' ? 1 : 4, tag + '$INSUNITS');
  assert.equal(parsed.measurement, units === 'in' ? 0 : 1, tag + '$MEASUREMENT');
  const nums = parsed.handles.map((h) => Number.parseInt(h, 16));
  assert.equal(new Set(parsed.handles).size, parsed.handles.length, tag + 'unique handles');
  for (let i = 1; i < nums.length; i++)
    assert.ok(required(nums[i]) > required(nums[i - 1]), tag + 'handles strictly monotonic');
  for (const c of parsed.circles) assert.ok(parsed.layers.has(c.layer), tag + 'circle layer');
  for (const p of parsed.polylines) {
    assert.ok(parsed.layers.has(p.layer), tag + 'polyline layer');
    assert.equal(p.closed, true, tag + 'closed LWPOLYLINE');
  }
}

export function assertParity254(dxfIn: ParsedDxf, dxfMm: ParsedDxf, label = '') {
  const tag = label ? label + ': ' : '';
  assertValidDxfMeta(dxfIn, 'in', label);
  assertValidDxfMeta(dxfMm, 'mm', label);
  assert.equal(dxfIn.circles.length, dxfMm.circles.length, tag + 'circle count');
  assert.equal(dxfIn.polylines.length, dxfMm.polylines.length, tag + 'polyline count');
  const mmCircles = new Map(dxfMm.circles.map((c) => [c.handle, c]));
  const mmPolys = new Map(dxfMm.polylines.map((p) => [p.handle, p]));
  for (const cIn of dxfIn.circles) {
    const cMm = required(mmCircles.get(cIn.handle), tag + 'missing mm circle ' + cIn.handle);
    assert.equal(cIn.layer, cMm.layer, tag + 'circle layer ' + cIn.handle);
    assert.ok(Math.abs(cMm.cx / 25.4 - cIn.cx) < 1e-4, tag + 'circle cx 25.4x ' + cIn.handle);
    assert.ok(Math.abs(cMm.cy / 25.4 - cIn.cy) < 1e-4, tag + 'circle cy 25.4x ' + cIn.handle);
    assert.ok(Math.abs(cMm.r / 25.4 - cIn.r) < 1e-4, tag + 'circle r 25.4x ' + cIn.handle);
  }
  for (const pIn of dxfIn.polylines) {
    const pMm = required(mmPolys.get(pIn.handle), tag + 'missing mm polyline ' + pIn.handle);
    assert.equal(pIn.layer, pMm.layer, tag + 'polyline layer ' + pIn.handle);
    assert.equal(pIn.closed, pMm.closed, tag + 'polyline closed ' + pIn.handle);
    assert.equal(pIn.vertices.length, pMm.vertices.length, tag + 'vertex count ' + pIn.handle);
    for (const [vi, vIn] of pIn.vertices.entries()) {
      const vMm = required(pMm.vertices[vi]);
      assert.ok(Math.abs(vMm[0] / 25.4 - vIn[0]) < 1e-4, tag + 'polyline X 25.4x ' + pIn.handle);
      assert.ok(Math.abs(vMm[1] / 25.4 - vIn[1]) < 1e-4, tag + 'polyline Y 25.4x ' + pIn.handle);
      assert.ok(Math.abs(vMm[2] - vIn[2]) < 1e-6, tag + 'polyline bulge ' + pIn.handle);
    }
  }
}
