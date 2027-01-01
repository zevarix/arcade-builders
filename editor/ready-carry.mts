import { cabinetCodec, CABINET_FILE_LIMIT, type Cabinet } from './cabinet-model.mjs';
import { stockSchedule } from './construction-stock.mjs';
import { panelCornerSignature } from './corner-plan.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { carryFabrication } from './ready-fabrication-model.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import {
  fileLimit,
  inspection,
  kerfCheck,
  newWorkshop,
  readWorkshop,
  revise,
  workshopDigest,
  type Workshop,
  type PartStock,
} from './ready-record.mjs';
import { zipLimits } from './archive.mjs';

export interface Origin {
  doc: Cabinet;
  work: Workshop;
  revision: string;
}
export async function previousWorkshop(cabinet: string, workshop: string): Promise<Origin> {
  const { doc, digest } = await cabinetSnapshot(await cabinetCodec.parse(cabinet));
  const work = readWorkshop(workshop, doc, digest);
  return { doc, work, revision: await workshopDigest(work) };
}

export async function fromFiles(files: File[]) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const first = files[0];
  if (first && files.length === 1 && first.size <= zipLimits.print.bytes) {
    const { readStoredArchive } = await import('./archive-import.mjs');
    const entries = readStoredArchive(new Uint8Array(await first.arrayBuffer()), 'print');
    const cabinet = entries.get('cabinet.json'),
      work = entries.get('workshop.json');
    if (!cabinet || !work || cabinet.length > CABINET_FILE_LIMIT || work.length > fileLimit)
      throw Error('Choose a Shop packet ZIP with matching cabinet and workshop files.');
    return previousWorkshop(decoder.decode(cabinet), decoder.decode(work));
  }
  const second = files[1];
  if (
    !first ||
    !second ||
    files.length !== 2 ||
    Math.max(first.size, second.size) > CABINET_FILE_LIMIT ||
    Math.min(first.size, second.size) > fileLimit
  )
    throw Error('Choose one private Shop packet ZIP or both JSON files together.');
  const a = decoder.decode(await first.arrayBuffer()),
    b = decoder.decode(await second.arrayBuffer());
  const data: unknown = JSON.parse(a);
  return data && typeof data === 'object' && 'cabinet' in data
    ? previousWorkshop(b, a)
    : previousWorkshop(a, b);
}

function stockTargets(c: Cabinet) {
  const faces = stockSchedule(c);
  const panels = faces.map((face, i) => {
    const side = i < 2;
    const operations = c.construction?.operations.filter((op) => op.panel === face.key);
    // A bounding box alone cannot identify an outline, operation or player panel.
    const shape = side
      ? [c.shell, c.geometry?.side]
      : face.key === 'deck'
        ? [
            c.geometry?.custom.filter((k) => k !== 'side'),
            c.geometry?.top,
            c.geometry?.box,
            c.geometry?.thickness,
            c.players,
            c.mount,
            c.source,
          ]
        : null;
    const cornerSig = !side && !face.separate ? panelCornerSignature(c, i - 2) : null;
    return {
      name: face.label,
      signature: JSON.stringify([
        face,
        shape,
        cornerSig,
        operations,
        c.accessories?.filter((a) => a.face === face.key),
        face.key === 'display' ? c.equipment : null,
      ]),
    };
  });
  return panels.concat(
    structuralMembers(c).map((m) => ({ name: m.label, signature: JSON.stringify(m) })),
  );
}
function slots(c: Cabinet) {
  return c.mount?.source.kind === 'arcade-builders-dock' ? c.mount.source.slots : [];
}
function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
interface Candidate {
  id: string;
  label: string;
  detail: string;
  reason: string;
  requires?: string[];
  copy: (result: Workshop) => void;
}
function describe(p: PartStock, unit: Unit) {
  return [
    p.material || 'No material',
    measurements(unit).length(p.thickness),
    p.basis,
    p.grain,
    p.source,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function compareWorkshop(source: Origin, c: Cabinet, w: Workshop, unit: Unit) {
  const { doc, work, revision } = source;
  if (doc.id !== c.id)
    throw Error('Choose an earlier revision of this cabinet. A new preset has a different ID.');
  if (work.cabinet === w.cabinet)
    throw Error('Same revision. Use Open JSON to restore its workshop.');
  const old = stockTargets(doc),
    current = stockTargets(c);
  const rows: Candidate[] = [];
  const fresh = newWorkshop(c, w.cabinet);
  for (const [index, part] of work.parts.entries()) {
    const previous = old[index],
      now = current[index],
      target = w.parts[index];
    const match = previous && target?.id === part.id && previous.signature === now?.signature;
    const reason = !match
      ? 'Changed geometry or part'
      : part.basis !== 'Measured' ||
          !part.material ||
          (index < work.decisions.length && part.thickness === null)
        ? 'No measured stock'
        : same(part, target)
          ? 'Already recorded'
          : !same(target, fresh.parts[index])
            ? 'Current record protected'
            : work.decisions[index] !== w.decisions[index]
              ? 'Supply changed'
              : '';
    rows.push({
      id: part.id,
      label: part.id + ' · ' + (previous?.name ?? ''),
      reason,
      detail: target ? describe(part, unit) + ' → ' + describe(target, unit) : 'Removed',
      copy(result) {
        result.parts[index] = { ...part };
      },
    });
  }
  const before = slots(doc),
    after = slots(c);
  for (const [i, slot] of before.entries()) {
    const next = after.find((s) => s.id === slot.id);
    const saved = work.fabrication?.cases.find((s) => s.slot === slot.id);
    const existing = w.fabrication?.cases.find((s) => s.slot === slot.id);
    const specifications = saved
      ? [
          saved.joint,
          saved.floor,
          ...[saved.top, saved.walls, saved.base].map((s) =>
            [s.material, measurements(unit).length(s.thickness), s.source]
              .filter(Boolean)
              .join(' '),
          ),
        ]
      : [];
    const recorded = (x: typeof saved) =>
      x && [x.top, x.walls, x.base].some((s) => !!s.material || s.thickness !== null || !!s.source);
    const reason =
      next?.digest !== slot.digest
        ? 'Controller revision changed'
        : !recorded(saved)
          ? 'No case stock'
          : recorded(existing) ||
              existing?.marks.some((m) => m !== 'Pending') ||
              (existing && (existing.joint !== 'Undecided' || existing.floor !== 'Undecided'))
            ? 'Current record protected'
            : '';
    rows.push({
      id: 'C' + (i + 1),
      label: 'C' + (i + 1) + ' · ' + slot.label,
      reason,
      detail:
        slot.digest.slice(0, 8) +
        ' → ' +
        (next?.digest.slice(0, 8) ?? 'Removed') +
        (specifications.length ? ' · ' + specifications.join(' / ') : ''),
      copy(result) {
        carryFabrication(work, result, c, [slot.id]);
      },
    });
  }
  // Observations are history, never a pass. Cabinet-wide trials require identical physical inputs.
  const physical = (d: Cabinet) => ({ ...d, label: '' });
  const unchanged = same(physical(doc), physical(c));
  const checks = inspection(doc),
    nextChecks = inspection(c);
  // A kerf observation belongs to the stock that was cut, even if the saw setting is identical.
  const changedStock = work.parts
    .filter((part, i) => !same(part, w.parts[i]))
    .map((part) => part.id);
  const canMatchStock =
    same(work.stock, w.stock) &&
    same(work.decisions, w.decisions) &&
    work.parts.length === w.parts.length &&
    changedStock.every((id) => rows.some((row) => row.id === id && !row.reason));
  const history = new Map((work.trials ?? []).map((t) => [t.check, t]));
  for (const [check, trial] of history) {
    const title = checks[check];
    const compatible =
      title === kerfCheck
        ? canMatchStock
        : unchanged &&
          same(
            [
              work.stock,
              work.parts,
              work.joints,
              work.decisions,
              work.fabrication,
              work.hardware,
              work.corners,
            ],
            [w.stock, w.parts, w.joints, w.decisions, w.fabrication, w.hardware, w.corners],
          );
    const reason =
      w.trials?.length === 200
        ? 'History full'
        : trial.revision !== revision || !compatible || title !== nextChecks[check]
          ? 'Check inputs changed'
          : w.trials?.some((t) => t.check === check)
            ? 'Current record protected'
            : '';
    rows.push({
      id: 'T' + check,
      label: title ?? 'Observation',
      requires: title === kerfCheck ? changedStock : [],
      detail:
        trial.date +
        ' · ' +
        trial.observation +
        (title === kerfCheck && canMatchStock && changedStock.length
          ? ' · Also select ' + changedStock.join(', ')
          : ''),
      reason,
      copy(result) {
        (result.trials ??= []).push({ ...trial });
      },
    });
  }
  return rows;
}

export function carrySelected(
  source: Origin,
  c: Cabinet,
  w: Workshop,
  selected: ReadonlySet<string>,
) {
  const result = structuredClone(w);
  const rows = compareWorkshop(source, c, w, 'in').filter((r) => selected.has(r.id));
  if (!rows.length || rows.length !== selected.size || rows.some((r) => r.reason))
    throw Error('Select only unchanged measurements.');
  if (rows.some((row) => row.requires?.some((id) => !selected.has(id))))
    throw Error('Select the matching stock measurements with the kerf observation.');
  for (const row of rows) row.copy(result);
  revise(result);
  return readWorkshop(JSON.stringify(result), c, w.cabinet);
}
