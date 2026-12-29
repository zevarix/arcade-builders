import type { Cabinet } from './cabinet-model.mjs';
import { shellSchedule, type Blank } from './construction-stock.mjs';
import { sourceOf } from './dock-model.mjs';
import type { MeasuredEnclosure } from './enclosure-measurements.mjs';
import { node } from './legend-elements.mjs';
import { measurements, table, paragraph, type Unit } from './plan-document.mjs';
import { fastenerReview, fastenerSources } from './ready-fasteners.mjs';
import { copyId, sameStock, type Workshop } from './ready-record.mjs';
import { memberDetail, structuralMembers } from './structure-geometry.mjs';
import { trimSchedule } from './trim-geometry.mjs';

type Length = number | null;
type Size = [Length, Length, Length];
export interface FittedPart {
  id: string;
  label: string;
  kind: 'reference' | 'component' | 'hardware';
  width: Length;
  span: Length;
  thickness: Length;
  count: number;
  note: string;
}
export interface Section {
  material: string;
  face: number;
  depth: number;
  ids: string[];
  length: Length;
  kerf: number;
  total: Length;
}
const sep = ' · ';
const unknown: Size = [null, null, null];
function fitted(c: Cabinet, w: Workshop, unit: Unit, rows: Blank[]) {
  const parts: FittedPart[] = [];
  const holds: string[] = [];
  const m = measurements(unit).length;
  function item(
    id: string,
    label: string,
    size: Size,
    note: string,
    kind: FittedPart['kind'] = 'reference',
    count = 1,
  ) {
    const [width, span, thickness] = size;
    parts.push({ id, label, kind, width, span, thickness, note, count });
  }
  function ref(i: number) {
    const p = w.pieces[i];
    return p ? copyId(p) + ' · ' + (w.decisions[i] ?? 'Review') : 'Check source';
  }
  const deck = rows.findIndex((r) => r.key === 'deck' && !r.separate);
  const top = rows.findIndex((r) => r.outline === 'top');
  const bottom = rows.findIndex((r) => r.outline === 'box');
  const a = rows[deck];
  const q = c.players;
  const source = c.mount?.source;
  const ledge = shellSchedule(c)[deck];
  function topNote(width: Length, depth: Length) {
    const extra = width !== null && c.shell.width !== null ? (width - c.shell.width) / 2 : 0;
    return [
      extra > 1e-6 ? 'Centered overhang beyond each side ' + m(extra) : '',
      depth !== null && ledge?.span && depth > ledge.span + 1e-6
        ? 'Extra depth beyond ledge ' + m(depth - ledge.span)
        : '',
      'Verify bearing, retention and clearance.',
    ]
      .filter(Boolean)
      .join(sep);
  }
  if (a)
    item(
      'D1',
      a.label,
      [a.width, a.span, a.thickness],
      ref(deck) +
        ' · ' +
        (source || q?.mode === 'removable'
          ? 'Support beneath the removable assembly'
          : 'One shell blank'),
    );
  if (top >= 0 && top !== deck) {
    const r = rows[top];
    if (r)
      item(
        'D2',
        'Shaped controller top',
        [r.width, r.span, r.thickness],
        ref(top) + ' · Separate from the ledge. Verify actual outline and overhang.',
      );
  }
  if (q && top === -1) {
    if (q.mode === 'removable') {
      item(
        'D2',
        'Removable player top',
        [q.width, q.depth, q.thickness],
        'Independent of ' + ref(deck) + sep + topNote(q.width, q.depth),
        'component',
      );
      if (!q.width || !q.depth || !q.thickness)
        holds.push('D2 · Measure the independent player panel width, depth and thickness.');
    } else if (
      !q.width ||
      !q.depth ||
      !ledge?.width ||
      !ledge.span ||
      Math.abs(q.width - ledge.width) > 1e-6 ||
      Math.abs(q.depth - ledge.span) > 1e-6
    ) {
      holds.push('D1 · Check the integrated player footprint against the supporting deck.');
    }
  }
  if (q?.mode === 'removable') {
    const latches = c.accessories?.filter((p) => p.kind === 'latch' && p.face === 'deck') ?? [];
    item(
      'D3',
      'Top supports and release hardware',
      unknown,
      latches.length
        ? latches.map((a) => a.label).join(', ') + ' · check on both sides'
        : 'Specify bearing, locators and retention as one set',
      latches.length ? 'reference' : 'hardware',
    );
    if (!latches.length || q.lift === null || q.travel === null)
      holds.push('D3 · Verify bearing, retention and lift travel for the detachable top.');
  }
  if (bottom !== -1 && c.geometry) {
    const r = rows[bottom];
    if (r) {
      item('B1', 'Shaped box bottom', [r.width, r.span, r.thickness], ref(bottom));
      const height = c.geometry.height - c.geometry.thickness;
      item(
        'B2',
        'Box walls',
        [null, height, null],
        'One perimeter set · gross height below the top. Check corner joints, bottom seating and curve construction.',
        'component',
      );
      holds.push(
        'B2 · Specify the wall stock, bottom seating and each wall length against the custom footprint.',
      );
      if (height <= 0 || (r.thickness !== null && r.thickness >= height))
        holds.push('B1 · Top and bottom leave no inside box height.');
    }
  }
  // Count physical slots, even when they pin the same saved enclosure.
  function addCase(id: string, title: string, part: MeasuredEnclosure) {
    const p = part.source.design.panel;
    const b = part.body;
    item(
      id + '-T',
      title + ' lid',
      [p.width, p.depth, p.thickness],
      'Controller panel · ' + part.accessStrategy + ' · Combined budget',
    );
    if (b.kind === 'rectangular') {
      const h = Math.max(b.rearTop, b.frontTop);
      const note = 'Outside blank · ' + title + ' · Combined budget';
      item(
        id + '-S',
        title + ' side walls',
        [b.depth, h, b.wallThickness],
        note + ' · rear / front ' + m(b.rearTop) + ' / ' + m(b.frontTop),
        'reference',
        2,
      );
      item(id + '-F', title + ' front wall', [b.width, b.frontTop, b.wallThickness], note);
      item(id + '-R', title + ' rear wall', [b.width, b.rearTop, b.wallThickness], note);
      item(id + '-B', title + ' base', [b.width, b.depth, b.baseThickness], note);
      if (source?.kind === 'arcade-builders-dock') {
        for (const row of parts.filter((r) => r.id.startsWith(id + '-')))
          row.note += ' · See Dock for net blanks and stock.';
        return;
      }
      if (!b.wallThickness || !b.baseThickness)
        holds.push(id + ' · Confirm ' + title + ' wall and base thicknesses.');
      if (
        (b.wallThickness && 2 * b.wallThickness >= Math.min(b.width, b.depth)) ||
        (b.baseThickness && b.baseThickness >= Math.min(b.rearTop, b.frontTop))
      )
        holds.push(id + ' · Case stock leaves no inside clearance.');
      holds.push(
        id +
          ' · Verify case wall ownership, lid pitch and bottom seating before cutting the outside blanks.',
      );
    } else if (b.kind === 'unknown') {
      item(id + '-B', title + ' case', unknown, 'Combined budget · measure walls and base');
      holds.push(id + ' · Measure case body and support.');
    }
  }
  if (source?.kind === 'arcade-builders-dock') {
    const d = source.receiver;
    item(
      'RX',
      'Shared dock receiver',
      [d.width, d.depth, d.height],
      'One assembly · receiver envelope, shared by ' +
        source.slots.length +
        ' stations · verify shelf and finish',
    );
    if (
      !d.width ||
      !d.depth ||
      !d.height ||
      c.mount?.support !== 'measured' ||
      c.mount.restraint !== 'secured'
    )
      holds.push('RX · Measure the receiver envelope, supports and cabinet restraints.');
    for (const [i, slot] of source.slots.entries()) {
      const id = 'C' + (i + 1);
      addCase(id, slot.label, sourceOf(source, slot));
      item(
        id + '-H',
        slot.label + ' support and latch set',
        unknown,
        'Receiver hardware · support ' +
          (slot.support ? 'specified' : 'unknown') +
          ' · retention ' +
          slot.retained +
          ' · release ' +
          (slot.release ? 'specified' : 'unknown'),
      );
      if (!slot.support || !slot.locator || !slot.release || slot.retained !== 'yes')
        holds.push(
          id +
            ' · ' +
            slot.label +
            ' needs verified bearing, a locator, release clearance and retention.',
        );
    }
  } else if (source) addCase('C1', source.label, source);
  else if (c.source && c.surfaces?.preview) {
    const p = c.source.design.panel;
    item(
      'C1-T',
      'Controller reference',
      [p.width, p.depth, p.thickness],
      'Preview only · confirm fit, support and whether this panel replaces the ledge.',
    );
    holds.push('C1 · Confirm placement and support for the controller reference.');
  }
  const d = c.equipment?.display;
  if (d) {
    const external = !!d.external;
    item(
      'V1',
      external ? 'Freestanding display' : 'Main display',
      [d.body.width, d.body.height, d.body.depth],
      d.model + ' · ' + (external ? 'Separate from cabinet' : 'Body envelope'),
    );
    if (!external && d.model.startsWith('Freestanding example · ')) {
      holds.push(
        'V1 · Confirm placement. For a separate screen, select Freestanding display in Equipment.',
      );
    }
    if (external) {
      item(
        'V2',
        'Separate display stand or wall mount',
        unknown,
        'One mounting set · verify loaded support and attachment',
        'hardware',
      );
      holds.push(
        'V2 · Verify freestanding screen support and stability separately from the cabinet.',
      );
    }
    const k = rows.findIndex((r) => r.key === 'display');
    const cover = d.cover;
    if (cover) {
      const { width, height } = cover.size;
      // A sourced insert pays for the cover. A backing sheet or a bare
      // opening does not provide a second layer of glazing.
      const separate = external || w.decisions[k] === 'Opening' || w.decisions[k] === 'Include';
      item(
        'V3',
        'Bezel cover',
        [width, height, cover.thickness],
        ref(k) +
          ' · opening ' +
          m(cover.opening.width) +
          ' × ' +
          m(cover.opening.height) +
          ' · ' +
          (cover.retention || 'verify retention') +
          (separate ? ' · additional layer' : ' · confirm included in the insert'),
        separate ? 'component' : 'reference',
      );
      if (
        !width ||
        !height ||
        !cover.thickness ||
        !cover.opening.width ||
        !cover.opening.height ||
        !cover.retention.trim() ||
        cover.gap === null ||
        cover.pull === null
      )
        holds.push('V3 · Confirm bezel thickness, opening, gap, withdrawal and retention.');
      if (
        width &&
        height &&
        cover.opening.width &&
        cover.opening.height &&
        (cover.opening.width >= width || cover.opening.height >= height)
      )
        holds.push('V3 · The opening leaves no bezel around the display.');
      if (
        !separate &&
        rows[k]?.disposition === 'resolved' &&
        !sameStock(cover.thickness, rows[k]?.thickness)
      )
        holds.push('V3 · Reconcile the sourced insert thickness with the display cover.');
    } else if (!external) {
      const r = rows[k];
      if (r)
        item(
          'V3',
          'Bezel or opening',
          [r.width, r.span, r.thickness],
          ref(k) +
            ' · nominal face · ' +
            (r.explanation?.trim() ? r.explanation : 'confirm viewing aperture'),
        );
      if (w.decisions[k] !== 'Opening' && rows[k]?.disposition !== 'resolved')
        holds.push(
          'V3 · Verify the actual aperture, surround, cover and retention against the active display.',
        );
    }
  }
  const k = rows.findIndex((r) => r.key === 'marquee');
  const marquee = c.equipment?.marquee;
  if (marquee) {
    const insert = marquee[marquee.mode];
    item(
      'M1',
      'Marquee housing',
      [marquee.body.width, marquee.body.height, marquee.body.depth],
      ref(k) + ' · outside envelope',
    );
    item(
      'M2',
      marquee.mode === 'screen' ? 'Marquee screen' : 'Printed insert',
      [insert.width, insert.height, insert.depth],
      insert.label + ' · ' + (insert.retention || 'Check retention') + ' · ' + ref(k),
      marquee.mode === 'printed' && (w.decisions[k] === 'Opening' || w.decisions[k] === 'Include')
        ? 'component'
        : 'reference',
    );
    if (
      !insert.width ||
      !insert.height ||
      !insert.depth ||
      !insert.retention.trim() ||
      insert.pull === null
    )
      holds.push('M2 · Measure insert layers and their retention.');
  } else if (rows[k])
    item(
      'M1',
      'Marquee face',
      [rows[k].width, rows[k].span, rows[k].thickness],
      ref(k) + ' · check print, lens or solid face',
    );
  if (c.installation?.kind === 'pedestal') {
    const i = c.installation;
    item(
      'A1',
      'Detachable pedestal',
      [c.form?.supportWidth ?? null, c.form?.supportDepth ?? null, c.form?.supportHeight ?? null],
      'Separate base assembly · two pins at ' +
        m(i.spacing) +
        ' spacing · one connector pair · ' +
        i.fasteners +
        ' removable fasteners',
    );
    holds.push(
      'A1 · Source the separate pedestal or prepare its own measured panel and framing schedule.',
    );
  }
  return { parts, holds };
}

export function workshopManifest(
  c: Cabinet,
  w: Workshop,
  unit: Unit,
  rows: Blank[],
  fasteners = fastenerReview(c, w.joints.screws, unit),
) {
  const { parts, holds } = fitted(c, w, unit, rows);
  const m = measurements(unit).length;
  const notes: string[] = [];
  const groups = new Map<string, Section>();
  const cuts: { id: string; name: string; detail: string; note: string }[] = [];
  const frameStatus = new Map<string, string>();
  const members = structuralMembers(c);
  const fittings = fastenerSources(c, members).map((s, i) => {
    const r = fasteners[i];
    const note = r ? [r.verdict, r.details, ...r.issues].join(sep) : 'Check the attachment plan.';
    return { id: s.code, label: s.title, count: s.count, note };
  });
  const byCode = new Map(w.joints.screws.map((item, i) => [item.code, fasteners[i]]));
  for (const [i, s] of members.entries()) {
    const index = rows.length + i,
      record = w.pieces[index],
      part = w.parts[index];
    if (s.code !== record?.id || s.code !== part?.id)
      throw Error('Check framing records for this revision.');
    const id = copyId(record);
    const face = s.wood?.width ?? s.cleat?.width ?? s.depth;
    const depth = s.wood?.depth ?? s.cleat?.depth ?? s.height;
    const material = part.material.trim();
    const key = JSON.stringify([material, face, depth]);
    const group = groups.get(key) ?? {
      material,
      face,
      depth,
      ids: [],
      length: 0,
      kerf: 0,
      total: 0,
    };
    group.ids.push(id);
    group.length = group.length !== null && s.length !== null ? group.length + s.length : null;
    group.kerf += w.stock.kerf;
    group.total = group.length !== null ? group.length + group.kerf : null;
    groups.set(key, group);
    const failed = !s.length || !face || !depth || s.issues.length > 0 || !material;
    const attachment = byCode.get(s.code);
    const manual =
      !s.attachment || (!!s.attachment.quantity && (!attachment || !!attachment.issues.length));
    if (failed || manual) {
      const state = failed ? 'Held · check framing' : 'Held · verify attachment';
      frameStatus.set(s.code, state);
      holds.push(id + sep + state);
    }
    const note = [
      part.basis,
      material || 'Unspecified material',
      part.source,
      ...s.issues,
      frameStatus.get(s.code),
    ]
      .filter(Boolean)
      .join(sep);
    cuts.push({
      id,
      name: s.label,
      detail: [s.length, face, depth].map(m).join(' × ') + sep + memberDetail(s, unit),
      note,
    });
  }
  if (members.length)
    notes.push(
      'Linear stock uses the entered section and one saw kerf per piece. Confirm available lengths, defects and end waste separately. A fastening count does not place pilot holes.',
    );
  for (const t of trimSchedule(c)) {
    if (t.run.finish === 'bare') continue;
    notes.push(
      t.name +
        ' · trim length ' +
        m(t.net) +
        ' · purchased length ' +
        m(t.purchase) +
        ' · join allowance ' +
        m(t.run.allowance),
    );
    for (const msg of t.issues) holds.push(t.name + sep + msg);
  }
  return { unit, parts, linear: [...groups.values()], cuts, fittings, holds, notes, frameStatus };
}
type Manifest = ReturnType<typeof workshopManifest>;
function sections(manifest: Manifest) {
  const m = measurements(manifest.unit).length;
  const size = (values: Size) => values.map(m).join(' × ');
  return [
    {
      title: 'Fitted parts and assemblies',
      labels: ['Part', 'Count', 'Outside dimensions', 'Supply'],
      rows: manifest.parts.map((p) => [
        p.id + sep + p.label,
        String(p.count),
        size([p.width, p.span, p.thickness]),
        (p.kind === 'reference' ? 'Reference only' : 'Separate item') + sep + p.note,
      ]),
    },
    {
      title: 'Linear stock estimate',
      labels: [
        'Material and section',
        'Pieces',
        'Length before kerf',
        'Kerf total',
        'Planned length',
      ],
      rows: manifest.linear.map((g) => [
        (g.material || 'Unspecified') + sep + m(g.face) + ' × ' + m(g.depth),
        g.ids.join(', '),
        m(g.length),
        m(g.kerf),
        m(g.total),
      ]),
    },
    {
      title: 'Framing cuts',
      labels: ['Part', 'Length × face × projection and location', 'Source and checks'],
      rows: manifest.cuts.map((x) => [x.id + sep + x.name, x.detail, x.note]),
    },
    {
      title: 'Attachment and pilot plan',
      labels: ['Group', 'Count', 'Specification and checks'],
      rows: manifest.fittings.map((x) => [x.id + sep + x.label, String(x.count), x.note]),
    },
  ];
}
export function manifestTables(manifest: Manifest) {
  return (
    manifest.notes.map(paragraph).join('') +
    sections(manifest)
      .map((s) => table(s.title, s.labels, s.rows))
      .join('')
  );
}
export function manifestPanel(
  manifest: Manifest,
  show?: (element: HTMLElement, text: string) => void,
) {
  const root = node('div');
  const text = (content: string) => {
    const p = node('p', '', content);
    show?.(p, content);
    return p;
  };
  for (const s of sections(manifest)) {
    if (!s.rows.length) continue;
    const details = node('details');
    details.append(node('summary', '', s.title + sep + s.rows.length));
    for (const row of s.rows) {
      details.append(
        node('h3', '', row[0]),
        text(
          row
            .slice(1)
            .map((value, i) => s.labels[i + 1] + ' · ' + value)
            .join(' · '),
        ),
      );
    }
    root.append(details);
  }
  for (const n of manifest.notes) root.append(text(n));
  return root;
}
