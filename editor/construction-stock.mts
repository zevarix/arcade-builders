import { cabinetSpans, spanLength } from './shell-spans.mjs';
import { customLayer } from './cabinet-geometry.mjs';
import { Geo, type Anchor } from './outline-math.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { names, type Face } from './surface-model.mjs';

export function shellSchedule(c: Cabinet) {
  const { height, depth, profile, inside } = inspectShell(c.shell);
  // Segments follow the same perimeter and face IDs as Artwork. Report
  // nominal panel spans even where a real cover or insert will be fitted.
  const sides = (['left', 'right'] as const).map((key) => ({
    key,
    label: names[key],
    width: depth,
    span: height,
    thickness: c.shell[key],
  }));
  const spans = cabinetSpans(c);
  const perimeter: Face[] = [
    'base',
    'front',
    ...(c.shell.returns ?? []).map(() => 'front' as const),
    'deck',
    'display',
    'underside',
    'marquee',
    'top',
    'back',
  ];
  return [
    ...sides,
    ...perimeter.map((key, i) => {
      const segment = spans?.[i];
      const a = segment?.start ?? profile[i],
        b = segment?.end ?? profile[(i + 1) % perimeter.length];
      return {
        key,
        label: key === 'front' && i > 1 ? 'Front return ' + (i - 1) : names[key],
        width: inside,
        span: a && b ? spanLength(a, b) : null,
        ...(customLayer(c, 'side') && (!spans || segment?.changed)
          ? {
              disposition: 'unresolved' as const,
              explanation: 'Custom side · confirm mating ends and corner closure before cutting.',
            }
          : {}),
        thickness: key === 'front' && i > 1 ? null : (c.construction?.stock[key] ?? null),
      };
    }),
  ];
}

export interface Blank {
  material?: string;
  external?: boolean;
  grain?: 'locked' | 'free';
  disposition?: 'make' | 'unresolved' | 'resolved';
  explanation?: string;
  key: Face;
  label: string;
  width: number | null;
  span: number | null;
  thickness: number | null;
  outline?: 'box' | 'top' | 'side';
  separate?: boolean;
}

// Keep the perimeter indexes used by the named connections. A removable
// panel sits on the cabinet ledge. An integral panel replaces that blank.
export function stockSchedule(c: Cabinet): Blank[] {
  const rows: Blank[] = shellSchedule(c);
  const g = c.geometry;
  if (!g?.custom.length) return rows;
  function size(path: Anchor[]) {
    const { w, h } = Geo.bounds(path);
    return { width: w, span: h };
  }
  if (customLayer(c, 'side'))
    for (const r of rows.slice(0, 2)) Object.assign(r, size(g.side), { outline: 'side' });
  if (customLayer(c, 'top')) {
    const separate = !!c.mount || c.players?.mode === 'removable';
    const top: Blank = {
      key: 'deck',
      label: 'Controller top',
      ...size(g.top),
      thickness: g.thickness,
      outline: 'top',
    };
    const ledge = rows.findIndex((r) => r.key === 'deck');
    if (separate) {
      const original = rows[ledge];
      if (original) original.label = 'Cabinet ledge';
      rows.push({ ...top, separate: true });
    } else rows[ledge] = top;
  }
  if (customLayer(c, 'box'))
    rows.push({
      key: 'deck',
      label: 'Box bottom · verify construction',
      ...size(g.box),
      thickness: null,
      outline: 'box',
      separate: true,
    });
  return rows;
}
