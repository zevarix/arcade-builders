import {
  canonicalJson,
  enclosureDigest,
  freeze,
  readEnclosureJson,
  validateEnclosure,
  MAX_FILE,
} from './enclosure-model.mjs';
import type { EnclosureDocument } from './enclosure-model.mjs';
import { property, record } from './enclosure-input.mjs';
import { validateLayerPlan } from './enclosure-layers.mjs';
import type { LayerPlan } from './enclosure-layers.mjs';
import { validateInstalledPlan } from './enclosure-installed.mjs';
import type { InstalledPlan } from './enclosure-installed.mjs';
import { validateServicePlan } from './enclosure-service.mjs';
import type { ServicePlan } from './enclosure-service.mjs';

interface Measurements {
  contextSha256: string;
  layers: LayerPlan | null;
  installation: InstalledPlan | null;
  service: Omit<ServicePlan, 'installation'> | null;
}

export interface MeasuredEnclosure extends Omit<EnclosureDocument, 'schemaVersion'> {
  schemaVersion: 2;
  measurements: Measurements;
}

// An independent identity for the measurement frame. Renames alone are harmless.
// The source digest already covers the normalized panel, including its metadata.
function contextDigest(doc: EnclosureDocument): Promise<string> {
  const { id, mountingMode, accessStrategy, datumLabel, body, pose, source } = doc;
  return enclosureDigest(
    canonicalJson({
      id,
      mountingMode,
      accessStrategy,
      datumLabel,
      body,
      pose,
      sourceSha256: source.sha256,
    }),
  );
}

function serviceOf(
  base: EnclosureDocument,
  installation: InstalledPlan | null,
  raw: unknown,
): Measurements['service'] {
  if (raw === null) return null;
  if (!installation) throw Error('Service measurements require installation data.');
  const fields = record(raw, [
    'bindings',
    'closedSupportIds',
    'motion',
    'latchEngaged',
    'holdOpen',
    'pinchReview',
    'cable',
  ]);
  const { bindings, closedSupportIds, motion, latchEngaged, holdOpen, pinchReview, cable } =
    validateServicePlan(base, { ...fields, installation });
  return { bindings, closedSupportIds, motion, latchEngaged, holdOpen, pinchReview, cable };
}

function measured(base: EnclosureDocument, measurements: Measurements): MeasuredEnclosure {
  const result: MeasuredEnclosure = { ...base, schemaVersion: 2, measurements };
  // Leave room for the portable file's final newline, even on preview.
  canonicalJson(result, MAX_FILE - 1);
  return freeze(result);
}

function empty(contextSha256: string): Measurements {
  return { contextSha256, layers: null, installation: null, service: null };
}

export async function validateMeasuredEnclosure(raw: unknown): Promise<MeasuredEnclosure> {
  // Snapshot before any await. In particular, do not spread untrusted objects.
  const copy: unknown = JSON.parse(canonicalJson(raw));
  const r = record(copy, [
    'kind',
    'schemaVersion',
    'id',
    'label',
    'mountingMode',
    'accessStrategy',
    'datumLabel',
    'body',
    'pose',
    'source',
    'measurements',
  ]);
  const { schemaVersion, measurements, ...fields } = r;
  if (schemaVersion !== 2) throw Error('Expected an enclosure v2 document.');
  const base = await validateEnclosure({ ...fields, schemaVersion: 1 });
  const input = record(measurements, ['contextSha256', 'layers', 'installation', 'service']);
  const contextSha256 = await contextDigest(base);
  if (contextSha256 !== input['contextSha256'])
    throw Error(
      'The measurement context has changed. Review the enclosure before reusing evidence.',
    );
  const layers = input['layers'] === null ? null : validateLayerPlan(base, input['layers']);
  const installation =
    input['installation'] === null ? null : validateInstalledPlan(base, input['installation']);
  const service = serviceOf(base, installation, input['service']);
  return measured(base, { contextSha256, layers, installation, service });
}

export async function parseEnclosureFile(
  text: string,
): Promise<EnclosureDocument | MeasuredEnclosure> {
  const raw = readEnclosureJson(text);
  return property(raw, 'schemaVersion') === 1
    ? validateEnclosure(raw)
    : validateMeasuredEnclosure(raw);
}
export async function serializeMeasuredEnclosure(doc: MeasuredEnclosure): Promise<string> {
  return canonicalJson(await validateMeasuredEnclosure(doc), MAX_FILE - 1) + '\n';
}

// Pure previews. Only a separate explicit save/export may persist the result.
export async function previewEnclosureUpgrade(doc: EnclosureDocument) {
  const before = await validateEnclosure(doc);
  return Object.freeze({ before, after: measured(before, empty(await contextDigest(before))) });
}
const evidence = ['layers', 'installation', 'service'] as const;
export async function previewMeasurementChange(
  doc: MeasuredEnclosure,
  proposed: EnclosureDocument,
) {
  const [before, base] = await Promise.all([
    validateMeasuredEnclosure(doc),
    validateEnclosure(proposed),
  ]);
  if (before.id !== base.id) throw Error('Cannot rebind a different enclosure.');
  const next = await contextDigest(base);
  const changed = next !== before.measurements.contextSha256;
  const reset = changed ? evidence.filter((key) => before.measurements[key] !== null) : [];
  return Object.freeze({
    before,
    after: measured(base, changed ? empty(next) : before.measurements),
    reset: Object.freeze(reset),
  });
}

export async function current(
  doc: EnclosureDocument | MeasuredEnclosure,
): Promise<MeasuredEnclosure> {
  return doc.schemaVersion === 1 ? (await previewEnclosureUpgrade(doc)).after : doc;
}

export function reference(doc: MeasuredEnclosure): EnclosureDocument {
  const { kind, id, label, mountingMode, accessStrategy, datumLabel, body, pose, source } = doc;
  return {
    kind,
    id,
    label,
    mountingMode,
    accessStrategy,
    datumLabel,
    body,
    pose,
    source,
    schemaVersion: 1,
  };
}
