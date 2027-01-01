import type { Accessory } from './accessory-model.mjs';
import { cabinetVersion, inspectShell, type Cabinet } from './cabinet-model.mjs';
import { template, type Operation } from './construction-model.mjs';
import { cleatCode, railCode, type CrossRail } from './structure-model.mjs';
import { frameOpening } from './woodworking-geometry.mjs';
import { structuralMembers } from './structure-geometry.mjs';
import { woodCode, woodLimit, type Attachment, type WoodPiece } from './woodworking-model.mjs';

interface Additions {
  rails: CrossRail[];
  cleats: Operation[];
  pieces: WoodPiece[];
}

function extend(c: Cabinet, { rails, cleats, pieces }: Additions): Cabinet {
  const next = { ...c };
  if (rails.length) next.rails = [...(c.rails ?? []), ...rails];
  if (cleats.length)
    next.construction = {
      stock: c.construction?.stock ?? {},
      ...(c.construction?.returnStock ? { returnStock: c.construction.returnStock } : {}),
      operations: [...(c.construction?.operations ?? []), ...cleats],
    };
  if (pieces.length) next.woodworking = [...(c.woodworking ?? []), ...pieces];
  next.schemaVersion = cabinetVersion(next);
  return next;
}

function attachment(quantity: number, note: string): Attachment {
  return { method: quantity ? 'glue-screws' : 'glue', quantity, note };
}

// The nominal quarter-inch margin starts outside the wider of the cut and cover.
export function frameGap(p: Accessory): number {
  const lip = (cover: number | null, cut: number | null) => (cover && cut ? (cover - cut) / 2 : 0);
  return 0.25 + Math.max(0, lip(p.width, p.openingWidth), lip(p.height, p.openingHeight));
}

// Link each surround to the opening's ID so it follows a move or rename.
function openingFrames(c: Cabinet, add: (piece: WoodPiece) => void) {
  for (const p of c.accessories ?? []) {
    if (
      !frameOpening(p) ||
      !p.width ||
      !p.height ||
      c.woodworking?.some((w) => w.kind === 'frame' && w.opening === p.id)
    )
      continue;
    add({
      kind: 'frame',
      opening: p.id,
      gap: frameGap(p),
      width: 1.25,
      depth: 0.75,
      label: p.label.slice(0, 54) + ' surround',
      attachment: attachment(0, 'Check fasteners, hinge travel and rear access before bonding.'),
    });
  }
}

function fit(c: Cabinet, proposed: Additions, notes: string[]) {
  const clear = (members: ReturnType<typeof structuralMembers>, code: string) => {
    const group = members.filter((s) => s.code === code || s.code.startsWith(code + '-'));
    const issue = group.find((s) => s.issues.length || !s.points.length);
    if (issue)
      notes.push('Skipped ' + issue.label + ' · ' + (issue.issues[0] ?? 'Check the position.'));
    return group.length > 0 && !issue;
  };
  const operations = c.construction?.operations.length ?? 0;
  // A custom rail layout is preserved as a whole. Settle new rails before
  // checking other parts, so discarding a rail cannot expose a new block
  // when the builder repeats the same suggestion.
  const trial = proposed.rails.length ? structuralMembers({ ...c, rails: proposed.rails }) : [];
  const rails = proposed.rails.filter((_, i) => clear(trial, railCode(i)));
  // Each proposed block is vertical. Its entire bottom must sit on the
  // top of a retained or accepted rail, regardless of the rail's name.
  const bearing = c.rails?.length ? c.rails : rails;
  const tolerance = 1e-7;
  const supported = proposed.pieces.filter((piece) => {
    if (piece.kind !== 'block') return true;
    const seated = bearing.some(
      (r) =>
        Math.abs(r.z + r.height - piece.z) <= tolerance &&
        r.y <= piece.y - piece.width / 2 + tolerance &&
        r.y + r.depth >= piece.y + piece.width / 2 - tolerance,
    );
    if (!seated)
      notes.push('Skipped ' + piece.side + ' rear corner block · No rail supports its full base.');
    return seated;
  });
  const members =
    proposed.cleats.length || supported.length
      ? structuralMembers(extend(c, { ...proposed, rails, pieces: supported }))
      : [];
  const cleats = proposed.cleats.filter((_, i) => clear(members, cleatCode(operations + i)));
  const pieces = supported.filter((_, i) =>
    clear(members, woodCode((c.woodworking?.length ?? 0) + i)),
  );
  if (!rails.length && !cleats.length && !pieces.length) {
    notes.unshift('No clear additions. Existing members stay in place.');
    return null;
  }
  notes.unshift(
    'Proposed · Rails ' +
      rails.length +
      ' · Side cleats ' +
      cleats.length +
      ' · Braces, blocks and surrounds ' +
      pieces.length,
  );
  notes.push('Check the real stock, joints, fasteners, loads and service paths before cutting.');
  return extend(c, { rails, cleats, pieces });
}

// Infer the layout from the current project. The original catalog entry need
// not exist and a renamed project with a different shell uses its new shape.
export function suggestFraming(c: Cabinet): { next: Cabinet | null; notes: string[] } {
  const { inside, profile } = inspectShell(c.shell);
  const { left, right, base, height, rearY, front, rear } = c.shell;
  if (
    !inside ||
    !left ||
    !right ||
    !base ||
    !height ||
    rearY === null ||
    !front ||
    !rear ||
    !profile.length
  )
    return { next: null, notes: ['Complete both side thicknesses and the shell profile first.'] };

  const stock = c.construction?.stock;
  const side = Math.min(left, right);
  const low = stock?.base ?? side,
    back = stock?.back ?? side,
    high = height - (stock?.top ?? side);
  const nose = base - (stock?.front ?? side);
  const kind = c.form?.kind;
  const portable = kind === 'case' || height <= 8;
  const compact = portable || kind === 'bartop' || kind === 'wall' || Math.min(front, rear) < 12;
  const rolling = c.accessories?.some((p) => p.kind === 'caster' && p.face === 'base');
  const wide = kind === 'wide' || inside >= 48;
  const docked = c.mount?.source.kind === 'arcade-builders-dock';
  const square = compact ? 0.75 : 1.5;
  const span = rolling ? 4.5 : square;
  const run = nose - back - 2 * span;
  if (inside < 2 || run < 1 || high - low < 3 || Math.min(front, rear) <= low + square)
    return {
      next: null,
      notes: ['This shell has too little room for a standard base. Size the members individually.'],
    };

  const notes: string[] = [];
  if (!stock?.base || !stock.back || !stock.front || (!portable && !stock.top))
    notes.push(
      'Unspecified panel setbacks use the thinner side as an estimate. No stock entries change.',
    );
  const rails: CrossRail[] = [],
    cleats: Operation[] = [],
    pieces: WoodPiece[] = [];
  const rows = c.construction?.operations ?? [];
  const existing = c.woodworking ?? [];
  function add(piece: WoodPiece) {
    if (existing.length + pieces.length < woodLimit) pieces.push(piece);
    else if (!notes.includes('Woodworking list full.')) notes.push('Woodworking list full.');
  }
  if (!c.rails?.length) {
    function rail(label: string, y: number, z: number, depth = square) {
      if (y >= 0 && z >= 0)
        rails.push({
          label,
          y,
          z,
          depth,
          height: square,
          attachment: attachment(4, 'Check end bearing and screw access on both sides.'),
        });
    }
    rail(rolling ? 'Rear caster backing' : 'Rear base rail', back, low, span);
    rail(rolling ? 'Front caster backing' : 'Front base rail', nose - span, low, span);
    if (rolling)
      notes.push('Compare both backing rails to the actual caster plates and bolt pattern.');
    if (!compact) {
      const deck = Math.min(front, rear) - 4;
      const y = Math.min(nose, rearY) - square;
      rail(docked ? 'Receiver tie' : kind === 'accessible' ? 'Low deck tie' : 'Deck tie', y, deck);
      if (docked) notes.push('Check each removal path and cable reach at the receiver.');
      if (wide) {
        rail('Wide rear stretcher', back, deck);
        notes.push('Check long spans for deflection and additional intermediate support.');
      }
    } else if (!portable) rail('Lower back tie', back, Math.min(front, rear) + 1);
    if (!portable && high > Math.max(front, rear) + 6) rail('Upper back tie', back, high - square);
  } else notes.push('Existing rail layout retained.');
  if (c.motion) notes.push('Verify the complete display travel, drive and cable slack.');
  for (const panel of ['left', 'right'] as const) {
    if (!rows.some((o) => o.kind === 'cleat' && o.panel === panel)) {
      if (rows.length + cleats.length < 96)
        cleats.push({
          ...template(panel, 'cleat'),
          x: back + span,
          y: low,
          length: run,
          width: square,
          depth: compact ? 0.5 : 0.75,
          label: 'Base ledger',
          attachment: attachment(2, 'Check pilot depth against the actual side stock.'),
        });
      else notes.push('No operation slot available for the ' + panel + ' ledger.');
    }
    if (!existing.some((p) => p.kind === 'block' && p.side === panel)) {
      const y = back + square / 2,
        z = low + square;
      add({
        kind: 'block',
        side: panel,
        y,
        z,
        endY: y,
        endZ: z + (compact ? 1.25 : 3.5),
        label: 'Rear corner block',
        width: square,
        depth: square,
        attachment: attachment(0, 'Dry-fit to the side, base rail and back.'),
      });
    }
    if (!compact && !existing.some((p) => p.kind === 'brace' && p.side === panel)) {
      add({
        kind: 'brace',
        side: panel,
        y: nose - 1,
        z: low + square + 1,
        endY: back + square,
        endZ: Math.min(front, rear) - 6,
        label: 'Side diagonal',
        width: square,
        depth: 0.75,
        attachment: attachment(2, 'Check end clearances and screw length at the side.'),
      });
    }
  }
  openingFrames(c, add);
  return { next: fit(c, { rails, cleats, pieces }, notes), notes };
}

// Only a fresh worked example supplies illustrative panel measurements.
// Opening a saved project never invokes a starter or fills missing values.
export function framedStarter(c: Cabinet): Cabinet {
  const { left, returns } = c.shell;
  if (!left || c.construction || c.rails || c.woodworking) return c;
  const stock = {
    base: left,
    back: left,
    ...(c.form?.kind === 'case' || c.form?.kind === 'hideaway' ? {} : { top: left }),
    ...(returns?.length ? { front: left } : {}),
  };
  const draft: Cabinet = { ...c, construction: { stock, operations: [] } };
  draft.schemaVersion = cabinetVersion(draft);
  return suggestFraming(draft).next ?? draft;
}
