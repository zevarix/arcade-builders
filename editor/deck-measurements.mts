import {
  machiningProjection,
  normalizeDesign,
  outlineDistance,
  plateProjection,
  undersideProjection,
  type Design,
  type UndersideEnvelope,
} from '../model.mjs';
import { getDeckOption } from '../hardware/deck-profiles.mjs';

interface Center {
  x: number;
  y: number;
}
export interface SampleMm {
  opening?: number;
  inserts?: { diameter: number; depth: number; centers: Center[] };
  envelope?: UndersideEnvelope & { height: number };
}

// Match the DXF through-cut and residual stock precision in canonical inches.
const EPS = 1e-7;
const inch = (mm: number) => mm / 25.4;
const label = (distance: number) => Math.round(distance * 1000) / 1000;

// Called only after the selected reference is previewed. A measured operation
// replaces one whole feature. Unchecked features retain their original data.
export function measureDeck(source: Design, id: string, sample: SampleMm) {
  const original = source.parts.find((p) => p.id === id),
    option = original && getDeckOption(original);
  if (!original || !option) throw Error('Select a control configuration first.');
  const { inserts, opening, envelope } = sample;
  const part = { ...original },
    notes: string[] = [];
  if (inserts) {
    if (
      option.profile.kind !== 'trackball' ||
      inserts.centers.length !== option.profile.mounting.fastenerCount
    )
      throw Error('Enter all four measured insert centers.');
    if (source.panel.thickness - inch(inserts.depth) < EPS)
      throw Error('Remaining material is below DXF precision. Reduce the blind depth.');
    part.mounts = inserts.centers.map((c) => ({
      kind: 'blind',
      diameter: inch(inserts.diameter),
      depth: inch(inserts.depth),
      offsetX: inch(c.x),
      offsetY: inch(c.y),
    }));
    const pitches = inserts.centers.map((c, i) => {
      const next = inserts.centers[(i + 1) % inserts.centers.length];
      if (!next) throw Error('Missing insert center.');
      return label(Math.hypot(next.x - c.x, next.y - c.y));
    });
    notes.push(
      'Four measured blind bores. Adjacent distances in entry order (mm) ' +
        pitches.join(' / ') +
        '. Compare with ' +
        option.profile.mounting.spacingMm.x +
        ' mm. Check orientation and engagement.',
    );
  }
  if (opening !== undefined) {
    if (option.profile.kind !== 'spinner')
      throw Error('Choose the trackball opening from the published alternatives.');
    part.hole = inch(opening);
    notes.push('Custom spinner opening · ' + opening + ' mm.');
  }
  if (envelope) {
    part.underside = {
      width: inch(envelope.width),
      depth: inch(envelope.depth),
      height: inch(envelope.height),
      offsetX: inch(envelope.offsetX),
      offsetY: inch(envelope.offsetY),
    };
    notes.push(
      'Measured keep-out · ' +
        [envelope.width, envelope.depth, envelope.height].join(' × ') +
        ' mm.',
    );
  }
  const design = normalizeDesign({
    ...source,
    version: inserts && source.version < 3 ? 3 : source.version,
    parts: source.parts.map((p) => (p.id === id ? part : p)),
  });
  if (inserts || opening !== undefined) {
    // Mount and recess projections do not compare the primary opening
    // with the panel boundary or other primary openings. Use actual bores.
    if (part.hole !== null) {
      const radius = part.hole / 2;
      const { width, depth, radius: corner } = design.panel;
      const panel = { width, height: depth, x: width / 2, y: depth / 2, radius: corner };
      if (outlineDistance(panel, [part.x, part.y]) + radius >= -EPS)
        throw Error(part.label + ' opening touches or extends beyond the panel outline.');
      for (const other of design.parts) {
        if (other.id === id || other.hole === null) continue;
        if (Math.hypot(part.x - other.x, part.y - other.y) <= radius + other.hole / 2 + EPS)
          throw Error(part.label + ' / ' + other.label + ' through cuts overlap or touch.');
      }
    }
    const check = machiningProjection(design);
    if (check.affected.has(id))
      throw Error('Check measured operations. ' + check.warnings.join(' '));
  }
  if (envelope) notes.push(...undersideProjection(design).warnings);
  if (envelope || opening !== undefined || inserts) notes.push(...plateProjection(design).warnings);
  return { design, notes };
}
