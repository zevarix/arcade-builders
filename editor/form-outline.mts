import { maxReturns, type Cabinet, type Shell, type Station } from './cabinet-model.mjs';
import { ends, squareFront, reshape } from './form-points.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { round, shown, units, errorMessage } from './dom.mjs';

export function frontEditor(h: {
  current: () => Cabinet | undefined;
  choose: (n: number) => void;
  commit: (c: Cabinet, selection: number) => void;
  error: (s: string) => void;
  ask: (title: string, details: string, button: string, apply: () => void) => void;
}) {
  const host = document.createElement('details');
  host.id = 'cab-step';
  const title = document.createElement('summary');
  const help = document.createElement('p');
  help.textContent =
    'Reduce Base depth to project the deck. Vertical front adds a flat coin-door panel and two corners below the player edge. Drag points in Side or enter depth from the rear and height above the base.';
  const controls = fieldGrid();
  const segment = document.createElement('select');
  segment.id = 'cab-split';
  const point = document.createElement('select');
  point.id = 'cab-step-point';
  const fields = fieldGrid();
  const y = decimalInput(),
    z = decimalInput();
  y.id = 'cab-step-depth';
  z.id = 'cab-step-height';
  function action(id: string, label: string, fn: () => void) {
    const b = document.createElement('button');
    b.id = 'cab-' + id;
    b.textContent = label;
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  let index = 0;
  function edit(fn: (c: Cabinet, points: Station[]) => void) {
    const c = h.current();
    if (!c) return;
    try {
      fn(c, [...(c.shell.returns ?? [])]);
    } catch (e) {
      h.error(errorMessage(e));
      render(c.shell, 8 + index);
    }
  }
  const square = action('step-square', 'Vertical front', () =>
    edit((c, points) => {
      const next = squareFront(c);
      const apply = () => {
        host.open = true;
        h.commit(next, 8);
      };
      if (points.length)
        h.ask(
          'Replace front points?',
          'This replaces the added outline and its edge trim. The base and ledge stay in place. Undo restores the old outline.',
          'Replace points',
          apply,
        );
      else apply();
    }),
  );
  const add = action('step-add', 'Add point', () =>
    edit((c, points) => {
      const edge = ends(c.shell);
      if (!edge) return;
      const i = segment.selectedIndex;
      const a = points[i - 1] ?? edge.floor,
        b = points[i] ?? edge.ledge;
      points.splice(i, 0, { y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 });
      h.commit(reshape(c, points, i, 1), 8 + i);
    }),
  );
  const remove = action('step-remove', 'Remove point', () =>
    edit((c, points) => {
      const i = index;
      points.splice(i, 1);
      const next = reshape(c, points, i, -1);
      const apply = () => h.commit(next, points.length ? 8 + Math.min(i, points.length - 1) : 1);
      if (c.trim?.length !== next.trim?.length)
        h.ask(
          'Remove point and trim?',
          'The edge beginning here has a trim run. Removing this point also removes that run.',
          'Remove both',
          apply,
        );
      else apply();
    }),
  );
  for (const [input, key] of [
    [y, 'y'],
    [z, 'z'],
  ] as const)
    input.onchange = () =>
      edit((c, points) => {
        const p = points[index];
        if (!p) return;
        const v = readDecimal(input, p[key]);
        if (v == null) throw Error('Enter both coordinates or remove this point.');
        if (v === p[key]) return;
        points[index] = { ...p, [key]: v };
        h.commit(reshape(c, points, index), 8 + index);
      });
  point.onchange = () => h.choose(8 + point.selectedIndex);
  const row = fieldGrid();
  row.append(labeledField('Split edge', segment), add);
  controls.append(labeledField('Front point', point), remove);
  fields.append(labeledField('Depth', y), labeledField('Height', z));
  host.append(title, help, square, row, controls, fields);
  let count = -1;
  function render(s: Shell, selection: number) {
    const edge = ends(s),
      points = s.returns ?? [];
    if (selection >= 8 && points[selection - 8]) {
      index = selection - 8;
      host.open = true;
    }
    index = Math.min(index, Math.max(points.length - 1, 0));
    title.textContent =
      'Front profile' +
      (edge && edge.ledge.y > edge.floor.y
        ? ' · ' + shown(round(edge.ledge.y - edge.floor.y)) + ' ' + units() + ' overhang'
        : points.length
          ? ' · ' + points.length + ' points'
          : '');
    if (count !== points.length) {
      count = points.length;
      segment.replaceChildren();
      point.replaceChildren();
      for (let n = 0; n <= count; n++) {
        if (n < count) point.add(new Option('Point ' + (n + 1), String(n)));
        segment.add(
          new Option(
            (n ? 'P' + n : 'Base') + ' → ' + (n === count ? 'Ledge' : 'P' + (n + 1)),
            String(n),
          ),
        );
      }
      segment.selectedIndex = count;
    }
    controls.hidden = fields.hidden = !count;
    point.selectedIndex = index;
    add.disabled = segment.disabled = !edge || count >= maxReturns;
    square.disabled = !edge;
    const p = points[index];
    if (p) {
      y.value = shown(p.y);
      z.value = shown(p.z);
    }
  }
  return { host, render };
}
