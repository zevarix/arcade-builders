import { choiceField, decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { factor, shown, units } from './dom.mjs';
import {
  bounds,
  newLayer,
  separateAll,
  targets,
  unlink,
  validateLayer,
  type ArtLayer,
  type LayerKind,
} from './art-model.mjs';
import { label } from './art-render.mjs';
import { imageCoverage, imagePpi, sizeImage, type ImageFit } from './art-fit.mjs';
import { sizeLabel } from './art-canvas.mjs';
import { artWarnings } from './art-masks.mjs';
import { canonicalJson } from './enclosure-model.mjs';
import type { ArtState } from './art-state.mjs';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  if (className) item.className = className;
  return item;
}
export function action(id: string, text: string, run?: () => void, disabled = false) {
  const button = node('button', text);
  button.type = 'button';
  button.id = 'art-' + id;
  button.disabled = disabled;
  if (run) button.onclick = run;
  return button;
}
export function group(...children: HTMLElement[]) {
  const g = node('div', '', 'art-actions');
  g.append(...children);
  return g;
}
function check(id: string, text: string, value: boolean, run: (state: boolean) => void) {
  const box = node('input');
  box.type = 'checkbox';
  box.id = 'art-' + id;
  box.checked = value;
  box.onchange = () => run(box.checked);
  const label = node('label', '', 'art-check');
  label.append(box, text);
  return label;
}
export interface LayerActions {
  run: (fn: () => void) => void;
  refresh: (rebuild?: boolean) => void;
  select: (face: string, id?: string) => void;
  chooseFile: (operation: 'add' | 'replace' | 'relink') => void;
  confirm: (title: string, detail: string, label: string, apply: () => void) => void;
  warning: (text: string, problem?: boolean) => void;
  markProofs?: () => void;
}
const warnNode = (text: string) => node('p', text, 'art-warning');
function notes(s: ArtState) {
  const box = node('div', '', 'art-notes'),
    { cabinet, design } = s.project;
  if (cabinet?.source && canonicalJson(cabinet.source.design) !== canonicalJson(design))
    box.append(
      warnNode(
        'Controller changed. Preview retains the cabinet snapshot. Review the source in Cabinet before updating.',
      ),
    );
  if (s.dormant.length)
    box.append(
      warnNode(
        `Retained off sheet: ${s.dormant.map((id) => s.faceName(id)).join(', ')}. Restore those measurements or reassign their layers.`,
      ),
    );
  for (const text of artWarnings(cabinet)) box.append(warnNode(text));
  return box;
}
export function facesPanel(host: HTMLElement, s: ArtState, h: LayerActions) {
  const face = s.face,
    report = s.proofReport,
    staleIds = new Set(report.stale.map((r) => r.faceId));
  host.replaceChildren(
    node('h2', 'Surfaces'),
    node('p', 'Choose a face on the sheet or from the list. Sizes follow the build.', 'lead'),
    notes(s),
  );
  const list = node('div', '', 'art-faces');
  for (const f of s.faces) {
    const control = action('face-' + f.id, f.name, () => h.select(f.id));
    control.ariaPressed = String(f === face);
    control.append(
      node(
        'small',
        `${sizeLabel(f)} · ${f.orientation}${f.partId && f.partId !== f.id ? ' · ' + f.partId : ''}${staleIds.has(f.id) ? ' · Needs realignment' : ''}`,
      ),
    );
    list.append(control);
  }
  host.append(list);
  if (s.held.length) {
    const heldBox = node('div', '', 'art-notes');
    heldBox.id = 'art-held-faces';
    heldBox.append(
      node('h3', 'Withheld corner closures · ' + s.held.length, 'sub'),
      ...s.held.map((item) => warnNode(item.partId + ' · ' + item.reason)),
    );
    host.append(heldBox);
  }
  if (!face) return;
  host.append(
    node('h3', 'Proof and openings', 'sub'),
    check('proof-overlay', 'Show bleed, trim, safe & seam proof', s.proofOverlay, (on) => {
      s.proofOverlay = on;
      h.refresh(false);
    }),
    check('holes', 'Show verified drawing cutouts', s.openings, (on) => {
      s.openings = on;
      h.refresh(false);
    }),
    check('guides', 'Show placement guides', s.guides, (on) => {
      s.guides = on;
      h.refresh(false);
    }),
  );
  const proofBox = node('div', '', 'art-notes'),
    sN = report.stale.length,
    cN = report.currentCount,
    uN = report.unreviewedCount;
  proofBox.id = 'art-proof-status';
  if (sN)
    proofBox.append(
      warnNode(
        `${sN} surface${sN === 1 ? '' : 's'} changed since proof review: ${report.stale.map((r) => r.name).join(', ')}.`,
      ),
    );
  else if (cN > 0)
    proofBox.append(
      node(
        'p',
        uN === 0
          ? `All ${cN} surface proofs match current geometry.`
          : `${cN} proof${cN === 1 ? '' : 's'} current · ${uN} unreviewed.`,
        uN ? 'art-warning' : '',
      ),
    );
  if (h.markProofs)
    proofBox.append(
      group(
        action('mark-proofs', sN ? 'Reconfirm proofs' : 'Mark proofs reviewed', () =>
          h.markProofs?.(),
        ),
      ),
    );
  host.append(
    proofBox,
    ...face.warnings.map(warnNode),
    ...face.openings.map((o) =>
      node('p', o.name + ' · ' + (o.verified ? 'Measured cut' : 'Guide only')),
    ),
  );
}
// Canvas gestures report the working transform here before it enters history.
// Only update the live region when the displayed result actually changes.
export function imageStatus(host: HTMLElement, state: ArtState, layer: ArtLayer) {
  const source = layer.source;
  if (!source) return;
  const print = state.art.print,
    ppi = imagePpi(source, layer),
    short = ppi < print.ppi,
    lines = [
      `${source.pixelWidth} × ${source.pixelHeight} px · ${Math.floor(ppi)} ppi${short ? ' · below ' : ' · meets '}${print.ppi} ppi target`,
    ];
  if (short)
    lines.push(
      `At target, size up to ${shown(source.pixelWidth / print.ppi)} × ${shown(source.pixelHeight / print.ppi)} ${units()} before crop.`,
    );
  const missing = !state.sources.has(source),
    hidden = layer.hidden || !layer.opacity;
  if (missing) lines.push('Original missing. Resolution uses saved dimensions only.');
  if (hidden) lines.push('Hidden or zero opacity. Excluded from print.');
  const notes = {
    outside: 'Outside trim',
    partial: 'Trim gaps possible',
    trim: 'Spans trim box',
    extended: 'Spans trim, bleed and wrap',
    short: 'Spans trim box only. Extend for bleed or wrap.',
    unavailable: 'Surface unavailable',
  };
  let warn = missing || short;
  for (const { name, state: result } of imageCoverage(layer, state.faces, print)) {
    if ((hidden || missing) && result !== 'unavailable') continue;
    if (result !== 'trim' && result !== 'extended') warn = true;
    lines.push(name + ' · ' + notes[result]);
  }
  if (!hidden && !missing) {
    if (layer.opacity < 1) lines.push('Partial opacity lets lower layers show through.');
    if (source.type !== 'image/jpeg') lines.push('Check for transparent pixels.');
  }
  const text = lines.join('\n');
  if (host.textContent !== text) host.textContent = text;
  host.classList.toggle('art-warning', warn);
}

export function layersPanel(host: HTMLElement, s: ArtState, h: LayerActions) {
  const face = s.face,
    hasFace = (id: string) => s.faces.some((f) => f.id === id);
  host.replaceChildren(node('h2', 'Layers'));
  if (face)
    host.append(
      choiceField(
        'art-face',
        'Surface',
        s.faces.map((f) => [f.id, f.name + ' · ' + sizeLabel(f)] as const),
        face.id,
        (id) => h.select(id),
      ),
    );
  const add = (kind: LayerKind) => {
    if (face)
      h.run(() => {
        s.insert([newLayer(kind, [face])]);
        h.refresh();
      });
  };
  host.append(
    group(
      action('image', 'Image…', () => h.chooseFile('add'), !face),
      action('text', 'Text', () => add('text'), !face),
      action('color', 'Color', () => add('color'), !face),
      action('pattern', 'Pattern', () => add('pattern'), !face),
    ),
  );
  const rows = s.art.layers;
  if (!rows.length)
    host.append(
      node(
        'p',
        'Drop a local image on the sheet or start with a color, stripes or lettering.',
        'lead',
      ),
    );
  const list = node('div', '', 'art-stack'),
    active = s.layer;
  function updateRow(a: HTMLButtonElement, l: ArtLayer) {
    const swatch = node('span', '', 'art-swatch');
    if (l.source) {
      const preview = s.urls.get(l.source.id);
      if (preview) swatch.style.backgroundImage = 'url("' + preview + '")';
      else swatch.textContent = '!';
    } else if (l.kind === 'text') swatch.textContent = 'T';
    else
      swatch.style.background =
        l.kind === 'pattern'
          ? `repeating-linear-gradient(125deg,${l.color} 0px 5px,${l.accent} 5px 8px)`
          : l.color;
    swatch.ariaHidden = 'true';
    const info = node('span', label(l));
    info.append(
      node(
        'small',
        l.faces.map((id) => s.faceName(id)).join(' + ') +
          (l.hidden ? ' · Hidden' : '') +
          (l.locked ? ' · Locked' : ''),
      ),
    );
    a.replaceChildren(swatch, info);
  }
  for (const l of [...rows].reverse()) {
    const a = action('layer-' + l.id, '', () =>
      h.select(
        l.faces.includes(s.selected) ? s.selected : (l.faces.find(hasFace) ?? s.selected),
        l.id,
      ),
    );
    updateRow(a, l);
    a.ariaPressed = String(active === l);
    list.append(a);
  }
  host.append(list);
  if (!active) {
    if (!face) host.append(notes(s));
    return;
  }
  let l = active;
  const index = rows.indexOf(l),
    resolution = node('p');
  resolution.id = 'art-coverage';
  resolution.role = 'status';
  const change = (patch: Partial<ArtLayer>, rebuild = true) =>
    h.run(() => {
      if (s.layer?.id !== l.id) return;
      s.edit({ ...s.layer, ...patch });
      l = s.layer;
      if (!rebuild) {
        const row = document.getElementById('art-layer-' + l.id);
        if (row instanceof HTMLButtonElement) updateRow(row, l);
        imageStatus(resolution, s, l);
      }
      h.refresh(rebuild);
    });
  const reorder = (delta: number) =>
    h.run(() => {
      const layers = s.art.layers.filter((x) => x.id !== l.id);
      layers.splice(index + delta, 0, l);
      s.change({ ...s.art, layers });
      h.refresh();
    });
  host.append(
    group(
      action('lock', l.locked ? 'Unlock' : 'Lock', () => change({ locked: !l.locked })),
      action(
        'visibility',
        l.hidden ? 'Show' : 'Hide',
        () => change({ hidden: !l.hidden }),
        l.locked,
      ),
      action('up', 'Raise', () => reorder(1), l.locked || index === rows.length - 1),
      action('down', 'Lower', () => reorder(-1), l.locked || index === 0),
    ),
  );
  const missing = !!l.source && !s.sources.has(l.source);
  if (missing && l.source)
    host.append(
      warnNode('Missing ' + l.source.name + '. Choose the exact original file.'),
      action('relink', 'Relink original…', () => h.chooseFile('relink')),
    );
  if (l.source) {
    const unavailable = l.faces.some((id) => !hasFace(id)),
      disabled = l.locked || l.hidden || !l.opacity || missing || unavailable,
      size = (mode: ImageFit, title: string) =>
        action(
          'image-' + mode,
          title,
          () =>
            h.run(() => {
              if (s.layer?.id !== l.id) return;
              s.edit(sizeImage(s.layer, s.faces, s.art.print, mode));
              h.refresh();
            }),
          disabled,
        );
    imageStatus(resolution, s, l);
    host.append(
      node('h3', 'Image bounds', 'sub'),
      group(size('fit', 'Fit'), size('fill', 'Fill'), size('bleed', 'Fill bleed')),
      resolution,
      node(
        'p',
        unavailable
          ? 'Restore or unlink unavailable surfaces to size this image.'
          : 'Fit centers the cropped image inside the selection. Fill spans each face. Fill bleed includes wrap. Outlines and openings can clip the image.',
      ),
    );
  }
  if (l.locked) return;
  host.append(
    group(
      action('duplicate', 'Duplicate', () =>
        h.run(() => {
          s.insert([{ ...l, id: crypto.randomUUID() }]);
          h.refresh();
        }),
      ),
      action('remove', 'Remove', () =>
        h.confirm(
          'Remove layer?',
          `${label(l)} will be removed from ${l.faces.map((id) => s.faceName(id)).join(', ')}. Undo restores it.`,
          'Remove layer',
          () =>
            h.run(() => {
              s.change({ ...s.art, layers: s.art.layers.filter((x) => x.id !== l.id) }, '');
              h.refresh();
            }),
        ),
      ),
    ),
  );
  if (l.source) host.append(action('replace', 'Replace image…', () => h.chooseFile('replace')));
  if ((l.kind === 'image' || l.kind === 'pattern') && l.faces.length === 1)
    host.append(check('flip', 'Flip horizontally', !!l.flipped, (on) => change({ flipped: on })));
  if (l.kind === 'text') {
    const input = Object.assign(node('input'), {
      id: 'art-lettering',
      type: 'text',
      value: l.text,
      maxLength: 120,
      onchange: () => change({ text: input.value }, false),
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter') input.blur();
      },
    });
    host.append(labeledField('Lettering', input));
  }
  function paint(key: 'color' | 'accent', title: string) {
    const input = Object.assign(node('input'), {
      type: 'color',
      value: l[key],
      id: 'art-ink-' + key,
      onchange: () => change({ [key]: input.value }, false),
    });
    return labeledField(title, input);
  }
  if (l.kind !== 'image')
    host.append(
      fieldGrid(
        paint('color', 'Ink'),
        ...(l.kind === 'pattern' ? [paint('accent', 'Stripe')] : []),
      ),
    );
  function field(
    key: 'x' | 'y' | 'width' | 'height' | 'angle' | 'opacity' | 'crop' | 'spacing',
    title: string,
    raw = false,
  ) {
    const input = decimalInput(),
      scale = raw ? 1 : factor(),
      fmt = (v: number) => (raw ? String(v) : shown(v));
    input.id = 'art-' + key;
    input.value = fmt(l[key]);
    function edit(layer: ArtLayer) {
      const n = readDecimal(input, layer[key], fmt(layer[key]), scale);
      if (n === null || n === undefined) return;
      const patch: Partial<ArtLayer> = { [key]: n };
      if (s.proportional && key === 'width') patch.height = (layer.height * n) / layer.width;
      if (s.proportional && key === 'height') patch.width = (layer.width * n) / layer.height;
      return patch;
    }
    if (l.source)
      input.oninput = () => {
        const layer = s.layer;
        if (layer?.id !== l.id) return;
        const patch = edit(layer);
        if (patch) {
          try {
            imageStatus(resolution, s, validateLayer({ ...layer, ...patch }));
            return;
          } catch {
            // Do not show stale print estimates for an unfinished edit.
          }
        }
        resolution.textContent = 'Finish editing ' + title + ' to check the image.';
      };
    input.onchange = () => {
      const layer = s.layer;
      if (layer?.id !== l.id) return;
      const patch = edit(layer);
      if (!patch) {
        input.value = fmt(layer[key]);
        imageStatus(resolution, s, layer);
        h.warning('Enter a number for ' + title + '.', true);
        return;
      }
      // Crossing zero changes which image sizing commands are available.
      change(patch, key === 'opacity' && !!layer.opacity !== !!patch.opacity);
    };
    return labeledField(title, input);
  }
  host.append(
    node('h3', 'Position · ' + units(), 'sub'),
    fieldGrid(
      field('x', 'Center X'),
      field('y', 'Center Y'),
      field('width', 'Width'),
      field('height', 'Height'),
      field('angle', 'Angle (°)', true),
      field('crop', 'Crop per edge (%)', true),
      field('opacity', 'Opacity (0–1)', true),
      ...(l.kind === 'pattern' ? [field('spacing', 'Stripe repeat')] : []),
    ),
    check('ratio', 'Keep proportions', s.proportional, (on) => {
      s.proportional = on;
    }),
  );
  const linked = targets(l, s.faces);
  if (linked.length) {
    const box = bounds(linked);
    const align = (key: 'x' | 'y', k: number) => {
      const layer = s.layer;
      if (!layer) return;
      const dim = key === 'x' ? 'width' : 'height',
        rad = (layer.angle * Math.PI) / 180,
        across = key === 'x' ? layer.height : layer.width,
        extent =
          (Math.abs(Math.cos(rad)) * layer[dim] + Math.abs(Math.sin(rad)) * across) *
          (1 - layer.crop / 50);
      change({ [key]: (k * (box[dim] - extent)) / 2 });
    };
    host.append(
      group(
        action('left', 'Left', () => align('x', -1)),
        action('middle', 'Center', () => change({ x: 0, y: 0 })),
        action('right', 'Right', () => align('x', 1)),
        action('top', 'Top', () => align('y', -1)),
        action('bottom', 'Bottom', () => align('y', 1)),
        action('reset', 'Reset fit', () => {
          const fresh = newLayer(l.kind, linked, l.source);
          change({
            x: 0,
            y: 0,
            width: fresh.width,
            height: fresh.height,
            angle: 0,
            crop: 0,
            flipped: false,
          });
        }),
      ),
    );
  }
  if (s.faces.length > 1 || s.dormant.length) {
    host.append(
      node('h3', 'Span surfaces', 'sub'),
      node('p', 'Linked faces share a center. Reset fit covers the selection.'),
    );
    for (const f of s.faces) {
      const chosen = l.faces.includes(f.id),
        box = check('link-' + f.id, f.name, chosen, (on) => {
          const ids = on ? [...l.faces, f.id] : l.faces.filter((id) => id !== f.id);
          if (!ids.length) {
            h.refresh();
            return;
          }
          change({ faces: ids, mirror: l.mirror && ids.includes('left') && ids.includes('right') });
        });
      const input = box.querySelector('input');
      if (input) input.disabled = chosen && l.faces.length === 1;
      host.append(box);
    }
    if (
      hasFace('right') &&
      hasFace('left') &&
      (l.faces.includes('left') || l.faces.includes('right'))
    )
      host.append(
        check('mirror', 'Mirror sides · keep text readable', l.mirror, (on) =>
          change({ mirror: on, faces: on ? [...new Set([...l.faces, 'left', 'right'])] : l.faces }),
        ),
      );
    if (face && l.faces.includes(face.id) && l.faces.length > 1)
      host.append(
        action('unlink', 'Unlink ' + face.name, () =>
          h.run(() => {
            const split = unlink(l, face, s.faces),
              layers = [...s.art.layers];
            layers.splice(index, 1, ...split);
            s.change({ ...s.art, layers }, split[1]?.id);
            h.refresh();
          }),
        ),
      );
    if (face && l.faces.includes(face.id) && l.faces.length > 2)
      host.append(
        action('separate', 'Separate all faces', () =>
          h.confirm(
            'Separate all faces?',
            `Create ${l.faces.length} independent layers in place. Undo restores the linked layer.`,
            'Separate all',
            () =>
              h.run(() => {
                const copies = separateAll(l, s.faces),
                  layers = [...s.art.layers];
                layers.splice(index, 1, ...copies);
                s.change({ ...s.art, layers }, copies.find((row) => row.faces[0] === face.id)?.id);
                h.refresh();
              }),
          ),
        ),
      );
    if (face && l.faces.some((id) => !hasFace(id)))
      host.append(
        action('recover', 'Move to ' + face.name, () =>
          change({ faces: [face.id], mirror: false }),
        ),
      );
  }
}
