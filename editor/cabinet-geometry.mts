import { cabinetStructure, inspectShell, type Cabinet } from './cabinet-model.mjs';
import { validateCornerConstructions, type CornerConstruction } from './corner-model.mjs';
import { choice, list, record } from './enclosure-input.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import { cabinetSpans } from './shell-spans.mjs';
import { Geo, readOutline, type Anchor } from './outline-math.mjs';

export const geometryLayers = ['side', 'box', 'top'] as const;
export type GeometryLayer = (typeof geometryLayers)[number];
export interface CabinetGeometry {
  // Physical dimensions in inches. The named shell stations still locate the
  // ledge, display, trim, joinery and cabinet faces when a path is reshaped.
  side: Anchor[];
  box: Anchor[];
  top: Anchor[];
  height: number;
  thickness: number;
  custom: GeometryLayer[];
  corners?: CornerConstruction[];
}

export function readGeometry(value: unknown): CabinetGeometry {
  const hasCorners = !!value && typeof value === 'object' && Object.hasOwn(value, 'corners');
  const data = record(value, [
    'side',
    'box',
    'top',
    'height',
    'thickness',
    'custom',
    ...(hasCorners ? ['corners'] : []),
  ]);
  const custom = list(data['custom'], geometryLayers.length).map((v) => choice(v, geometryLayers));
  const { height, thickness } = data;
  if (
    new Set(custom).size !== custom.length ||
    typeof height !== 'number' ||
    typeof thickness !== 'number' ||
    !Number.isFinite(height) ||
    !Number.isFinite(thickness) ||
    height > 120 ||
    thickness <= 0 ||
    height < thickness
  )
    throw Error('Check the outline layers, box height and top thickness.');
  const corners = hasCorners ? validateCornerConstructions(data['corners']) : [];
  return {
    side: readOutline(data['side']),
    box: readOutline(data['box']),
    top: readOutline(data['top']),
    height,
    thickness,
    custom,
    ...(corners.length ? { corners } : {}),
  };
}
function rectangle(width: number, depth: number): Anchor[] {
  return [
    { x: -width / 2, y: 0 },
    { x: width / 2, y: 0 },
    { x: width / 2, y: depth },
    { x: -width / 2, y: depth },
  ];
}

export function customLayer(c: Cabinet, layer: GeometryLayer): boolean {
  return c.geometry?.custom.includes(layer) ?? false;
}

// Each source keeps its own placement. Never resize a case, its artwork or the
// other player's controls to make them match a new surround. The initial skirt
// is an editable study, not a measurement of the enclosure or a framing claim.
export function referenceGeometry(c: Cabinet): CabinetGeometry | null {
  const { profile, inside, length } = inspectShell(c.shell);
  if (!profile.length || !inside || !length) return null;
  const mount = c.mount?.source;
  const dock = mount?.kind === 'arcade-builders-dock' ? mount.receiver : null;
  const fixed = mount?.kind === 'arcade-builders-enclosure' ? mount : null;
  const body = fixed?.body.kind === 'rectangular' ? fixed.body : null;
  const panel =
    fixed?.source.design.panel ?? (c.surfaces?.preview ? c.source?.design.panel : undefined);
  const width = dock?.width ?? panel?.width ?? c.players?.width ?? inside;
  const depth = dock?.depth ?? panel?.depth ?? c.players?.depth ?? length;
  const thickness = panel?.thickness ?? c.players?.thickness ?? c.construction?.stock.deck ?? 0.75;
  const height = Math.max(
    thickness,
    body ? Math.max(body.frontTop, body.rearTop) + thickness : Math.min(4, depth / 3),
  );
  if (height > 120) return null;
  return {
    side: profile.map((p) => ({ x: p.y, y: p.z })),
    box: rectangle(
      body?.width ?? dock?.width ?? (c.players?.mode === 'removable' ? inside : width),
      body?.depth ?? dock?.depth ?? (c.players?.mode === 'removable' ? length : depth),
    ),
    top: rectangle(width, depth),
    height,
    thickness,
    custom: [],
  };
}
export function cabinetGeometry(c: Cabinet): CabinetGeometry | null {
  const stored = c.geometry,
    ref = referenceGeometry(c);
  if (!stored || !ref) return stored ?? ref;
  for (const layer of stored.custom) ref[layer] = stored[layer];
  if (stored.custom.includes('box')) ref.height = stored.height;
  if (stored.custom.includes('top')) ref.thickness = stored.thickness;
  ref.height = Math.max(ref.height, ref.thickness);
  ref.custom = stored.custom;
  if (stored.corners?.length) ref.corners = stored.corners;
  return ref;
}
export function geometryChange(c: Cabinet, value: CabinetGeometry): Cabinet {
  const g = readGeometry(value),
    ref = referenceGeometry(c);
  g.custom = geometryLayers.filter(
    (k) =>
      !ref ||
      canonicalJson(g[k]) !== canonicalJson(ref[k]) ||
      (k === 'box' && g.height !== ref.height) ||
      (k === 'top' && g.thickness !== ref.thickness),
  );
  const result: Cabinet = { ...c, schemaVersion: 13, geometry: g };
  // The surrounding geometry changed but the pinned source cases did not.
  if (c.mount && canonicalJson(cabinetGeometry(c)) !== canonicalJson(g))
    result.mount = { ...c.mount, support: 'unknown', restraint: 'unknown' };
  cabinetStructure(result);
  return result;
}

export function seedGeometry(c: Cabinet): Cabinet {
  const geometry = cabinetGeometry(c);
  if (!geometry) return c;
  // Derived paths can exceed a coordinate limit even when the individual
  // shell dimensions are valid (e.g. rear offset + horizontal run).
  try {
    readGeometry(geometry);
  } catch (err) {
    throw Error(
      'Cabinet outline · ' +
        (err instanceof Error ? err.message : 'Check the generated dimensions.'),
      { cause: err },
    );
  }
  return { ...c, schemaVersion: 13, geometry };
}

export function outlineReview(c: Cabinet): string[] {
  const geometry = c.geometry;
  if (!geometry?.custom.length) return [];
  const issues: string[] = [];
  if (customLayer(c, 'side')) {
    const reference = inspectShell(c.shell);
    const off = reference.anchors.filter(
      (p) => Geo.nearest(geometry.side, { x: p.y, y: p.z }).d > 1e-6,
    );
    if (off.length)
      issues.push(
        'Side outline · ' +
          off.length +
          ' shell reference points lie off the edge. Review the adjacent panel ends and connections.',
      );
    issues.push(
      cabinetSpans(c)
        ? 'Custom sides · Straight spans follow surviving edges. Corner closures are previews only; verify bent or segmented stock, framing, trim and joints before cutting. Shell stations still locate mounted equipment.'
        : 'Custom sides · No unique correspondence with the shell spans. Mating panels remain references; resolve their construction before cutting.',
    );
  }
  if (customLayer(c, 'box') || customLayer(c, 'top')) {
    issues.push(
      'Controller outline · Check supports, latch access, cable paths and overhang with the new box and top.',
    );
    const dock = c.mount?.source;
    if (dock?.kind === 'arcade-builders-dock') {
      const { width, depth } = dock.receiver;
      if (width && depth) {
        for (const k of ['box', 'top'] as const) {
          if (!customLayer(c, k)) continue;
          const ps = geometry[k];
          const corners = rectangle(width, depth);
          const enters = Geo.flatten(ps).some(
            (p) => Math.abs(p.x) < width / 2 - 1e-6 && p.y > 1e-6 && p.y < depth - 1e-6,
          );
          if (enters || corners.some((p) => !Geo.inside(ps, p)))
            issues.push(
              'Dock · Review the receiver footprint against the custom ' + k + ' perimeter.',
            );
        }
      }
      issues.push(
        'Dock · Test removal of each case with the neighboring cases seated. The surround does not change the saved receiver.',
      );
    }
  }
  return issues;
}

// Machine operations use coordinates from the lower corner of the bounding
// blank. Existing rail, trim and panel hardware retain the shell datum.
export function blankOrigin(c: Cabinet, panel: string) {
  const g = c.geometry;
  if (g && (panel === 'left' || panel === 'right') && customLayer(c, 'side')) {
    const { x, y } = Geo.bounds(g.side);
    return { x, y };
  }
  if (
    g &&
    panel === 'deck' &&
    customLayer(c, 'top') &&
    !c.mount &&
    c.players?.mode !== 'removable'
  ) {
    const { x, y } = Geo.bounds(g.top);
    return { x: x + (c.shell.width ?? 0) / 2 - (c.shell.left ?? 0), y };
  }
  return { x: 0, y: 0 };
}
