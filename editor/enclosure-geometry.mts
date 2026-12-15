import type { EnclosureDocument, EnclosureBody, PanelPose } from './enclosure-model.mjs';
import type { Design } from '../model.mjs';

export interface Point2 {
  x: number;
  y: number;
}
export interface Point3 {
  x: number;
  y: number;
  z: number;
}
export interface PanelPoint {
  x: number;
  y: number;
  belowTop: number;
}
export interface PanelFrame {
  origin: Point3;
  depth: number;
  horizontalRun: number;
  slopeDegrees: number;
  sine: number;
  cosine: number;
}
export interface Bounds3 {
  min: Point3;
  max: Point3;
}
export interface Slab {
  // Uncut reference rectangle corners, not a rounded or machined solid.
  top: Point3[];
  underside: Point3[];
  bounds: Bounds3;
}
export interface ControlCenter {
  id: string;
  position: Point2;
  // Dimension in the original panel plane, not a projected circle.
  holeDiameterInPanelPlane: number | null;
}
export interface OrthographicView {
  horizontalAxis: 'X' | 'Y';
  verticalAxis: 'Y' | 'Z';
  verticalPositive: 'down' | 'up';
  referenceFace: 'top' | 'underside' | null;
  panelFaceOutline: Point2[];
  panelOutline: Point2[];
  bodyOutline: Point2[];
  interiorOutline: Point2[];
  controlCenters: ControlCenter[];
}
export interface GeometryCheck {
  status: 'unknown' | 'conflict' | 'meets-modeled-condition';
  message: string;
}
export interface PlaneCheck extends GeometryCheck {
  // Signed vertical separation of nominal underside and body-top envelope.
  gap: { min: number; max: number } | null;
}
export interface EnclosureGeometry {
  units: 'in';
  sourceSha256: string;
  datumLabel: string;
  panelDimensions: { width: number; depth: number; normalThickness: number };
  frame: PanelFrame | null;
  slab: Slab | null;
  bodyBounds: Bounds3 | null;
  interiorBounds: Bounds3 | null;
  views: Record<'top' | 'front' | 'side' | 'underside', OrthographicView>;
  checks: {
    footprint: GeometryCheck;
    mountingPlane: PlaneCheck;
    supports: GeometryCheck;
    serviceAccess: GeometryCheck;
  };
  qualification: 'not-qualified';
}

function finite(...values: number[]): void {
  if (!values.every(Number.isFinite)) throw Error('Nonfinite enclosure geometry.');
}
export function createPanelFrame(depth: number, pose: PanelPose): PanelFrame {
  finite(depth, pose.x, pose.y, pose.zRear, pose.zFront);
  const drop = pose.zRear - pose.zFront;
  if (depth <= 0 || Math.abs(drop) >= depth) throw Error('Impossible or degenerate panel slope.');
  // Equivalent to sqrt(D²−h²), without cancellation of the two squares.
  const horizontalRun = Math.sqrt((depth - drop) * (depth + drop));
  const sine = drop / depth,
    cosine = horizontalRun / depth;
  finite(horizontalRun, sine, cosine);
  if (horizontalRun <= 0 || cosine <= 0) throw Error('Impossible or degenerate panel slope.');
  return {
    origin: { x: pose.x, y: pose.y, z: pose.zRear },
    depth,
    horizontalRun,
    slopeDegrees: (Math.atan2(drop, horizontalRun) * 180) / Math.PI,
    sine,
    cosine,
  };
}
export function toAssembly(frame: PanelFrame, local: PanelPoint): Point3 {
  finite(local.x, local.y, local.belowTop);
  const { origin, sine, cosine } = frame;
  const p = {
    x: origin.x + local.x,
    y: origin.y + local.y * cosine - local.belowTop * sine,
    z: origin.z - local.y * sine - local.belowTop * cosine,
  };
  finite(p.x, p.y, p.z);
  return p;
}
export function toPanel(frame: PanelFrame, p: Point3): PanelPoint {
  finite(p.x, p.y, p.z);
  const { origin, sine, cosine } = frame;
  const y = p.y - origin.y,
    z = p.z - origin.z;
  const local = { x: p.x - origin.x, y: cosine * y - sine * z, belowTop: -sine * y - cosine * z };
  finite(local.x, local.y, local.belowTop);
  return local;
}

function bounds(points: readonly Point3[]): Bounds3 | null {
  if (!points.length) return null;
  return {
    min: {
      x: Math.min(...points.map((p) => p.x)),
      y: Math.min(...points.map((p) => p.y)),
      z: Math.min(...points.map((p) => p.z)),
    },
    max: {
      x: Math.max(...points.map((p) => p.x)),
      y: Math.max(...points.map((p) => p.y)),
      z: Math.max(...points.map((p) => p.z)),
    },
  };
}
export function rectangle(width: number, depth: number): Point2[] {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: depth },
    { x: 0, y: depth },
  ];
}
function slabFor(frame: PanelFrame, design: Design): Slab {
  const rect = rectangle(design.panel.width, design.panel.depth);
  const top = rect.map((p) => toAssembly(frame, { ...p, belowTop: 0 }));
  const underside = rect.map((p) => toAssembly(frame, { ...p, belowTop: design.panel.thickness }));
  const extent = bounds([...top, ...underside]);
  if (!extent) throw Error('Missing slab reference geometry.');
  return { top, underside, bounds: extent };
}
type RectangularBody = Extract<EnclosureBody, { kind: 'rectangular' }>;
export function bodyPoints(body: RectangularBody): Point3[] {
  const plan = rectangle(body.width, body.depth);
  return [
    ...plan.map((p) => ({ ...p, z: 0 })),
    ...plan.map((p) => ({ ...p, z: p.y === 0 ? body.rearTop : body.frontTop })),
  ];
}
function interiorPoints(body: RectangularBody): Point3[] {
  const i = body.usableInterior;
  if (!i) return [];
  return rectangle(i.width, i.depth).flatMap((p) => [
    { x: i.x + p.x, y: i.y + p.y, z: i.z },
    { x: i.x + p.x, y: i.y + p.y, z: i.z + i.height },
  ]);
}

// Convex silhouette of reference vertices; never a machining contour.
function outline(points: readonly Point2[]): Point2[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const unique = sorted.filter(
    (p, i) => i === 0 || p.x !== sorted[i - 1]?.x || p.y !== sorted[i - 1]?.y,
  );
  if (unique.length <= 2) return unique;
  function half(input: readonly Point2[]): Point2[] {
    const chain: Point2[] = [];
    for (const p of input) {
      while (chain.length >= 2) {
        const a = chain[chain.length - 2],
          b = chain[chain.length - 1];
        if (!a || !b) throw Error('Missing silhouette vertex.');
        const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        if (cross > 0) break;
        chain.pop();
      }
      chain.push(p);
    }
    chain.pop();
    return chain;
  }
  return [...half(unique), ...half([...unique].reverse())];
}
type ViewName = 'top' | 'front' | 'side' | 'underside';
function viewOf(
  name: ViewName,
  slab: Slab | null,
  frame: PanelFrame | null,
  design: Design,
  exterior: readonly Point3[],
  interior: readonly Point3[],
): OrthographicView {
  const referenceFace = name === 'top' ? 'top' : name === 'underside' ? 'underside' : null;
  // Both plan views retain X-right/Y-player. An underside reference is not
  // a mirrored view as seen from under the case. Elevations retain Z up.
  const project = (p: Point3): Point2 => ({
    x: name === 'side' ? p.y : p.x,
    y: referenceFace ? p.y : p.z,
  });
  const projectOutline = (points: readonly Point3[]): Point2[] => outline(points.map(project));
  const panelFaceOutline = slab && referenceFace ? slab[referenceFace].map(project) : [];
  const controlCenters =
    frame && referenceFace
      ? design.parts.map((part) => ({
          id: part.id,
          position: project(
            toAssembly(frame, {
              x: part.x,
              y: part.y,
              belowTop: referenceFace === 'top' ? 0 : design.panel.thickness,
            }),
          ),
          holeDiameterInPanelPlane: part.hole,
        }))
      : [];
  return {
    horizontalAxis: name === 'side' ? 'Y' : 'X',
    verticalAxis: referenceFace ? 'Y' : 'Z',
    verticalPositive: referenceFace ? 'down' : 'up',
    referenceFace,
    panelFaceOutline,
    panelOutline: slab ? projectOutline([...slab.top, ...slab.underside]) : [],
    bodyOutline: projectOutline(exterior),
    interiorOutline: projectOutline(interior),
    controlCenters,
  };
}

// Numerical comparison only; no manufacturing clearance is implied.
const EPSILON = 1e-9;
const check = (status: GeometryCheck['status'], message: string): GeometryCheck => ({
  status,
  message,
});
function footprint(slab: Slab | null, body: RectangularBody | null): GeometryCheck {
  if (!slab || !body)
    return check('unknown', 'A measured panel pose and rectangular body are required.');
  const { min, max } = slab.bounds;
  if (
    min.x < -EPSILON ||
    min.y < -EPSILON ||
    max.x > body.width + EPSILON ||
    max.y > body.depth + EPSILON
  )
    return check(
      'conflict',
      'The conservative slab reference extends outside the body plan. Review any intended overhang; rounded contours and supports are not evaluated.',
    );
  return check(
    'meets-modeled-condition',
    'The conservative slab reference is within the nominal rectangular body plan only.',
  );
}
function plane(slab: Slab | null, body: RectangularBody | null): PlaneCheck {
  if (!slab || !body)
    return {
      ...check('unknown', 'A measured panel pose and rectangular body are required.'),
      gap: null,
    };
  const rear = slab.underside[0],
    front = slab.underside[3];
  if (!rear || !front) throw Error('Missing slab underside reference.');
  const left = Math.max(0, slab.bounds.min.x),
    right = Math.min(body.width, slab.bounds.max.x);
  const start = Math.max(0, rear.y),
    end = Math.min(body.depth, front.y);
  if (right - left <= EPSILON || end - start <= EPSILON)
    return {
      ...check(
        'conflict',
        'The nominal underside and body have no positive shared plan area; no seating relationship is established.',
      ),
      gap: null,
    };
  const panelZ = (y: number): number =>
    rear.z + ((front.z - rear.z) * (y - rear.y)) / (front.y - rear.y);
  const bodyZ = (y: number): number =>
    body.rearTop + ((body.frontTop - body.rearTop) * y) / body.depth;
  const gaps = [panelZ(start) - bodyZ(start), panelZ(end) - bodyZ(end)];
  const gap = { min: Math.min(...gaps), max: Math.max(...gaps) };
  finite(gap.min, gap.max);
  if (gap.min < -EPSILON)
    return {
      ...check(
        'conflict',
        'The nominal panel underside falls below the body-top envelope somewhere in the shared plan; review potential interference.',
      ),
      gap,
    };
  if (gap.max > EPSILON)
    return {
      ...check(
        'unknown',
        'The nominal underside has a positive separation from the body-top envelope; support and intended gap are unverified.',
      ),
      gap,
    };
  return {
    ...check(
      'meets-modeled-condition',
      'The nominal underside and body-top envelope align over the shared plan; this is not a support or fit qualification.',
    ),
    gap,
  };
}

// Internal projection of an already validated enclosure document. No hashing,
// storage, rendering, model mutation or inference of unseen physical features.
export function deriveEnclosureGeometry(doc: EnclosureDocument): EnclosureGeometry {
  const design = doc.source.design;
  const { width, depth, thickness } = design.panel;
  const frame = doc.pose ? createPanelFrame(depth, doc.pose) : null;
  const slab = frame ? slabFor(frame, design) : null;
  const body = doc.body.kind === 'rectangular' ? doc.body : null;
  const exterior = body ? bodyPoints(body) : [];
  const interior = body ? interiorPoints(body) : [];
  const view = (name: ViewName) => viewOf(name, slab, frame, design, exterior, interior);
  return {
    units: 'in',
    sourceSha256: doc.source.sha256,
    datumLabel: doc.datumLabel,
    panelDimensions: { width, depth, normalThickness: thickness },
    frame,
    slab,
    bodyBounds: bounds(exterior),
    interiorBounds: bounds(interior),
    views: {
      top: view('top'),
      front: view('front'),
      side: view('side'),
      underside: view('underside'),
    },
    checks: {
      footprint: footprint(slab, body),
      mountingPlane: plane(slab, body),
      supports: check(
        'unknown',
        'Record rigid contacts under Hardware, clearance and supports. Measure joinery and verify the actual support separately.',
      ),
      serviceAccess: check(
        'unknown',
        'Hinge, latch, cable and access envelopes require separate measurements and qualification.',
      ),
    },
    qualification: 'not-qualified',
  };
}
