import { blankOrigin } from './cabinet-geometry.mjs';
import { inspectShell, type Cabinet } from './cabinet-model.mjs';
import { inspectPanel, type Mark } from './construction-geometry.mjs';
import { cleatCode, railCode } from './structure-model.mjs';
import type { Point3 } from './enclosure-geometry.mjs';
import type { Operation } from './construction-model.mjs';
import { names, type Face } from './surface-model.mjs';
import type { Attachment, WoodPiece } from './woodworking-model.mjs';
import {
  perimeterCleat,
  checkMembers,
  woodMembers,
  memberDetail,
} from './woodworking-geometry.mjs';
export { memberDetail };
import { paragraph, table, type Unit } from './plan-document.mjs';

export interface StructuralMember {
  code: string;
  label: string;
  kind: 'rail' | 'cleat' | WoodPiece['kind'];
  panel?: Face;
  mark?: Mark;
  wood?: WoodPiece;
  cleat?: Operation;
  attachment?: Attachment | undefined;
  tilt: number;
  side?: 'left' | 'right';
  points: Point3[];
  length: number | null;
  depth: number;
  height: number;
  y: number;
  z: number;
  width: number | null;
  issues: string[];
}

function prism(
  x: number | null,
  y: number,
  z: number,
  width: number | null,
  depth: number,
  height: number,
): Point3[] {
  if (x === null || width === null) return [];
  return [z, z + height].flatMap((level) => [
    { x, y, z: level },
    { x: x + width, y, z: level },
    { x: x + width, y: y + depth, z: level },
    { x, y: y + depth, z: level },
  ]);
}

export function structuralMembers(c: Cabinet): StructuralMember[] {
  const operations = c.construction?.operations ?? [];
  const cleats = operations.flatMap((op, i) =>
    op.kind === 'cleat' ? [{ op, code: cleatCode(i) }] : [],
  );
  const wood = woodMembers(c);
  if (!c.rails?.length && !cleats.length && !wood.length) return [];
  const { inside, width } = inspectShell(c.shell);
  const { left, right } = c.shell;
  const members: StructuralMember[] = [];
  for (const [i, rail] of (c.rails ?? []).entries()) {
    const { y, z, depth, height } = rail;
    members.push({
      ...rail,
      code: railCode(i),
      kind: 'rail',
      tilt: 0,
      length: inside,
      width: inside,
      points: prism(left, y, z, inside, depth, height),
      issues: [],
    });
  }
  for (const { op, code } of cleats) {
    if (op.panel !== 'left' && op.panel !== 'right') {
      members.push(perimeterCleat(c, op, code));
      continue;
    }
    const x =
      op.panel === 'left'
        ? left
        : width === null || right === null
          ? null
          : width - right - op.depth;
    const origin = blankOrigin(c, op.panel),
      y = op.x + origin.x,
      z = op.y + origin.y;
    const along = op.direction === 'along';
    const depth = along ? op.width : op.length;
    const height = along ? op.length : op.width;
    members.push({
      code,
      kind: 'cleat',
      panel: op.panel,
      cleat: op,
      attachment: op.attachment,
      tilt: 0,
      side: op.panel === 'left' ? 'left' : 'right',
      label: op.label,
      y,
      z,
      width: op.depth,
      depth,
      height,
      length: op.length,
      points: prism(x, y, z, op.depth, depth, height),
      issues: [],
    });
  }
  members.push(...wood);
  // Match by source index. Names may repeat, and a rail has one end on each side.
  const byCode = new Map(members.map((member) => [member.code, member]));
  const touched = new Set<Face>(['left', 'right']);
  for (const row of members) if (row.panel) touched.add(row.panel);
  for (const face of touched) {
    const panel = inspectPanel(c, face, wood);
    for (const feature of panel.features) {
      if (!feature.member) continue;
      const member = byCode.get(feature.member);
      for (const issue of feature.issues) member?.issues.push(panel.label + ' · ' + issue);
    }
  }
  checkMembers(c, members);
  return members;
}

export function structuralSchedule(c: Cabinet, unit: Unit, members = structuralMembers(c)) {
  if (!members.length) return '';
  return (
    table(
      'Structural members · one piece per row',
      ['Part', 'Stock, position and attachment', 'Review'],
      members.map((s) => [
        s.code +
          ' · ' +
          (s.wood
            ? ''
            : (s.kind === 'rail'
                ? 'Cross rail'
                : s.side === 'left'
                  ? 'Left cleat'
                  : s.side === 'right'
                    ? 'Right cleat'
                    : s.panel
                      ? names[s.panel] + ' cleat'
                      : 'Cleat') + ' · ') +
          s.label,
        memberDetail(s, unit),
        s.issues.join(' ') || 'Check bearing and attachment.',
      ]),
    ) +
    paragraph(
      'Measure from the shell. Rails end at the inside faces. Cleats also appear in the hardware count. Frame positions use panel coordinates. Confirm actual stock, joints, loads, bracing and service travel. Attachments are per piece. They do not add pilot holes or joint allowances.',
    )
  );
}
