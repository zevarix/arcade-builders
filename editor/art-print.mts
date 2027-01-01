// Physical inches, independent of the inspector's display units and the creative sheet.
export interface FacePrint {
  bleed: number;
  wrap: number;
  safe: number;
  cuts: boolean;
  rotate: boolean;
}
export interface PrintSettings {
  mode: 'roll' | 'sheet' | 'tile';
  width: number;
  height: number;
  margin: number;
  gap: number;
  rotate: boolean;
  ppi: number;
  panelsOnly: boolean;
  faces: Record<string, FacePrint>;
}
export function facePrint(settings: PrintSettings, id: string): FacePrint {
  const stored = settings.faces[id];
  return stored && Object.hasOwn(settings.faces, id)
    ? { ...stored }
    : { bleed: 0.125, wrap: 0, safe: 0.25, cuts: true, rotate: true };
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function flag(value: unknown): boolean {
  if (typeof value !== 'boolean') throw Error('Invalid artwork print option.');
  return value;
}
function amount(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max)
    throw Error('Artwork print value must be between ' + min + ' and ' + max + '.');
  return value;
}
export function printSettings(value?: unknown): PrintSettings {
  if (value === undefined)
    return {
      mode: 'roll',
      width: 54,
      height: 96,
      margin: 0.25,
      gap: 0.25,
      rotate: true,
      ppi: 150,
      panelsOnly: false,
      faces: {},
    };
  if (!record(value) || !record(value['faces'])) throw Error('Invalid artwork print settings.');
  const mode = value['mode'];
  if (mode !== 'roll' && mode !== 'sheet' && mode !== 'tile') throw Error('Unknown print layout.');
  const faces: Record<string, FacePrint> = {};
  const entries = Object.entries(value['faces']);
  if (entries.length > 1024) throw Error('Too many artwork print settings.');
  for (const [id, edge] of entries) {
    if (!/^[a-z][A-Za-z0-9_-]{0,74}$/.test(id) || !record(edge))
      throw Error('Invalid artwork face settings.');
    faces[id] = {
      bleed: amount(edge['bleed'], 0, 12),
      wrap: amount(edge['wrap'], 0, 12),
      safe: amount(edge['safe'], 0, 12),
      cuts: flag(edge['cuts']),
      rotate: flag(edge['rotate']),
    };
  }
  return {
    mode,
    width: amount(value['width'], 1, 1000),
    height: amount(value['height'], 1, 1000),
    margin: amount(value['margin'], 0, 24),
    gap: amount(value['gap'], 0, 24),
    ppi: amount(value['ppi'], 1, 2400),
    panelsOnly: flag(value['panelsOnly']),
    rotate: flag(value['rotate']),
    faces,
  };
}
