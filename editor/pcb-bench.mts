import {
  boardSockets,
  isBrookProfile,
  isPico,
  picoRows,
  position,
  profileEvidenceBoundary,
  profiles,
  type BoardPlacement,
} from './pcb-profile.mjs';

type Pose = Pick<BoardPlacement, 'profile' | 'turn' | 'x' | 'y'>;
type Optional = number | null;
const mm = (n: number) => n / 25.4;
const tolerance = 1e-8;

// Centroid of all twenty H1 pad centers, relative to the bare rectangle in
// the seven source PCBs at OpenStickCommunity/Hardware 99a8e6f, CC BY 4.0.
// See the board guide for the inputs and a comparison with placement data.
export function headerCenter(p: Pose) {
  if (isPico(p.profile) || isBrookProfile(p.profile)) return null;
  const mini = p.profile === 'mini-70' || p.profile === 'mini-75-pt';
  return position(p, mm(mini ? 37 : 22.337), mm(mini ? 21.4 : 41.677));
}

// XFCN PZ254V-12-20P, drawing A1. Use the nominal dimensions from
// the drawing separately from the product listing and populated STEP.
export function headerCheck(thickness: Optional, gap: Optional) {
  if (
    thickness === null ||
    gap === null ||
    !(thickness > 0) ||
    gap < 0 ||
    !Number.isFinite(thickness + gap)
  )
    return null;
  const seat = thickness + gap;
  // Untrimmed nominal tail. A shorter pin can end in the board.
  return {
    rise: seat + mm(8.6),
    drop: Math.max(0, mm(3) - seat),
    through: seat < mm(3) - tolerance,
  };
}

export function plugSpace(p: Pose, b: Optional, c: Optional) {
  // Pitch is independent of the placement. The user can still be entering X and Y.
  const sockets = boardSockets({ ...p, x: 0, y: 0 });
  const first = sockets.find((v) => v.type === 'B'),
    second = sockets.find((v) => v.type === 'C');
  if (!first || first.side !== second?.side) return null;
  const pitch = Math.hypot(first.x - second.x, first.y - second.y);
  return {
    pitch,
    free:
      b !== null && c !== null && b > 0 && c > 0 && Number.isFinite(b + c) ? pitch - b - c : null,
  };
}

export function componentBench(
  root: HTMLElement,
  prefix: string,
  unit: 'in' | 'mm',
  format: (n: number) => string,
) {
  const box = document.createElement('details');
  box.className = 'wide';
  box.id = prefix + 'bench';
  const summary = document.createElement('summary');
  summary.textContent = 'Check fitted components';
  const fields = document.createElement('div');
  fields.className = 'fields wide';
  const info = document.createElement('p');
  info.className = 'group-hint';
  info.textContent =
    'Temporary measurements clear on board change or close. They do not change the placement or export. Check only the named parts you have fitted.';
  const axis = document.createElement('p');
  axis.className = 'group-hint';
  const result = document.createElement('p');
  result.className = 'group-hint';
  result.id = prefix + 'bench-result';
  result.setAttribute('role', 'status');
  const scale = unit === 'mm' ? 25.4 : 1;
  const inputs: HTMLInputElement[] = [];
  function field(id: string, text: string) {
    const label = document.createElement('label'),
      input = document.createElement('input');
    label.className = 'wide';
    input.type = 'number';
    input.step = 'any';
    input.min = '0';
    input.id = prefix + 'bench-' + id;
    label.append(text + ' (' + unit + ')', input);
    fields.append(label);
    inputs.push(input);
    return { label, input };
  }
  const thickness = field('thickness', 'Bare PCB thickness');
  const gap = field('gap', 'H1 gap above PCB (0 if flush)');
  const harness = field('harness', 'Underside to top of connected harness');
  const underside = field('underside', 'Projection below PCB with pins and harness fitted');
  const bore = field('bore', 'Finished mounting hole diameter');
  const seat = field('seat', 'Flat post seat outer diameter');
  const b = field('b', 'USB-B axis to plug edge toward C');
  const c = field('c', 'USB-C axis to plug edge toward B');
  box.append(summary, info, axis, fields, result);
  root.append(box);
  let pose: Pose | undefined,
    rise: Optional = null,
    drop: Optional = null,
    post: Optional = null;
  function render() {
    if (!pose) return;
    const toleranceNote = 'Verify actual leads, tolerances and seating on the build.';
    const pair = plugSpace(pose, null, null);
    b.label.hidden = c.label.hidden = !pair;
    const known = Number.isFinite(pose.x) && Number.isFinite(pose.y);
    const datum = known ? pose : { ...pose, x: 0, y: 0 };
    const at = headerCenter(datum);
    const rows = picoRows(datum);
    const brook = isBrookProfile(pose.profile);
    thickness.label.hidden = gap.label.hidden = !!rows || brook;
    underside.label.hidden = !rows && !brook;
    const origin = known ? '' : 'from rotated rear left ';
    const boreSpec = profiles[pose.profile].bore;
    const holeSize =
      boreSpec === null
        ? 'Mounting hole drill and fastener size unverified (never inferred from PCB hole diameter).'
        : 'Nominal mounting bore ' + format(boreSpec) + '.';
    if (rows) {
      const direction = rows.axis.toUpperCase();
      axis.textContent =
        '20-pin rows ' +
        origin +
        '· 1–20 at ' +
        direction +
        ' ' +
        format(rows.first) +
        ' · 40–21 at ' +
        direction +
        ' ' +
        format(rows.last) +
        ' · pitch ' +
        format(mm(2.54)) +
        '. SWD ' +
        (pose.profile === 'pico-h' ? 'connector' : 'pads') +
        ' · ' +
        rows.debug +
        '. Reserve debug access separately. ' +
        holeSize;
    } else if (brook) {
      axis.textContent = profileEvidenceBoundary(pose.profile).headerSummary + ' ' + holeSize;
    } else if (at) {
      axis.textContent =
        'H1 center ' +
        origin +
        '· X ' +
        format(at.x) +
        ' · Y ' +
        format(at.y) +
        '. ' +
        holeSize +
        (pair
          ? ' USB-B and C pitch ' +
            format(pair.pitch) +
            '. Measure the two inward plug projections at the same depth and height.'
          : '');
    }
    let invalid = false;
    function read(field: { input: HTMLInputElement }, zero = false) {
      const i = field.input;
      if (!i.value && !i.validity.badInput) return null;
      const value = i.valueAsNumber / scale;
      if (!Number.isFinite(value) || value < 0 || (!zero && value === 0) || value > 120) {
        invalid = true;
        return null;
      }
      return value;
    }
    const lines: string[] = [];
    const compare = (label: string, space: Optional, need: number) => {
      if (space === null || !Number.isFinite(space) || space < 0) lines.push(label + ' unknown.');
      else if (space < need - tolerance)
        lines.push(label + ' short by ' + format(need - space) + '.');
      else if (space <= need + tolerance) lines.push(label + ' exactly at the limit.');
      else lines.push(label + ' exceeds this projection by ' + format(space - need) + '.');
    };
    const h = rows || brook ? null : headerCheck(read(thickness), read(gap, true));
    if (rows || brook) {
      const below = read(underside);
      if (below === null) lines.push('Pin and harness projection unknown. Measure below the PCB.');
      else {
        compare('Entered drop', drop, below);
        compare('Post height', post, below);
      }
      lines.push(
        brook
          ? 'Measure fitted headers, screw terminals, breakout, or battery/antenna clearance on the real Brook PCB.'
          : 'Check the post seats against both pin rows and the Micro-B socket.',
      );
    } else if (h) {
      lines.push(
        'XFCN H1 drawing only · nominal rise ' +
          format(h.rise) +
          ' · untrimmed drop ' +
          format(h.drop) +
          '.',
      );
      if (!h.through) lines.push('Nominal tail does not project below the board.');
      compare('Entered rise', rise, h.rise);
      compare('Entered drop', drop, h.drop);
      compare('Post height', post, h.drop);
    } else lines.push('H1 projection unknown. Measure the board and seating gap.');
    const mated = read(harness);
    if (mated !== null) compare('Rise vs connected harness', rise, mated);
    const hole = read(bore),
      outer = read(seat);
    if (hole !== null && outer !== null) {
      const edge = (outer - hole) / 2;
      lines.push(
        edge > tolerance
          ? 'Centered post can cover at most ' +
              format(edge) +
              ' radially beyond the hole. Check the inner bore and nearby traces.'
          : 'Post seat does not extend beyond the hole.',
      );
    } else lines.push('Post overlap unknown.');
    if (pair) {
      const free = plugSpace(pose, read(b), read(c))?.free;
      lines.push(
        free == null
          ? 'Plug spacing unknown.'
          : free < -tolerance
            ? 'Plug projections overlap by ' + format(-free) + '.'
            : free <= tolerance
              ? 'Plug projections touch.'
              : 'Projected plug gap ' + format(free) + '.',
      );
    }
    result.textContent = invalid
      ? 'Enter positive measurements up to 120 inches or equivalent.' +
        (rows || brook ? '' : ' Only a flush gap may be zero.')
      : lines.join(' ') + ' ' + toleranceNote;
  }
  // Comparison fields must not dirty a saved board, controller or cabinet.
  box.addEventListener('input', (e) => {
    e.stopPropagation();
    render();
  });
  box.addEventListener('change', (e) => e.stopPropagation());
  return {
    reset() {
      for (const field of inputs) field.value = '';
    },
    refresh(p: Pose, top: number, bottom: number, height: number) {
      pose = p;
      rise = Number.isFinite(top) ? top / scale : null;
      drop = Number.isFinite(bottom) ? bottom / scale : null;
      post = Number.isFinite(height) ? height / scale : null;
      render();
    },
  };
}
