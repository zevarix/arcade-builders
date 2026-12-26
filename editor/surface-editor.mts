import { previewOffset } from './equipment-model.mjs';
import { cabinetVersion, inspectShell, type Cabinet } from './cabinet-model.mjs';
import {
  faces,
  artworkBytes,
  ART_LIMIT,
  isTexture,
  initialSurfaces,
  names,
  side,
  textures,
  type Face,
  type Finish,
  type Surfaces,
} from './surface-model.mjs';
import { tile } from './surface-view.mjs';
import { imageData, normalizeImage } from './image-assets.mjs';
import { shown, units } from './dom.mjs';

function node<K extends keyof HTMLElementTagNameMap>(name: K, text = '') {
  const el = document.createElement(name);
  el.textContent = text;
  return el;
}
function button(id: string, text: string, action: () => void) {
  const b = node('button', text);
  b.type = 'button';
  b.id = 'surface-' + id;
  b.onclick = action;
  return b;
}
function row(...children: HTMLElement[]) {
  const group = node('div');
  group.className = 'surface-row';
  group.append(...children);
  return group;
}
function pressed(b: HTMLButtonElement, active: boolean) {
  b.setAttribute('aria-pressed', String(active));
}
export function seated(c: Cabinet): Cabinet {
  if (!c.source || c.mount) return c;
  const surfaces = { ...(c.surfaces ?? initialSurfaces()), preview: true };
  return { ...c, schemaVersion: cabinetVersion({ ...c, surfaces }), surfaces };
}
export function placement(c: Cabinet) {
  if (c.mount)
    return 'A measured mount is active. Detach it under Mount to use a controller preview.';
  if (!c.surfaces?.preview || !c.source)
    return 'Place a snapshot on the angled ledge at its original size.';
  const { inside, length, profile } = inspectShell(c.shell);
  if (!profile.length || inside === null || length === null)
    return 'Complete the shell and both stock thicknesses to see the controller.';
  const { width, depth } = c.source.design.panel;
  const amount = (n: number) => shown(n) + ' ' + units();
  const over = [];
  const { width: outside, left, right } = c.shell;
  if (outside !== null && left !== null && right !== null) {
    const x = previewOffset(c, outside, left, right, width);
    if (x < -1e-6 || x + width > outside + 1e-6)
      over.push(
        'past outside walls · left ' +
          amount(Math.max(0, -x)) +
          ' · right ' +
          amount(Math.max(0, x + width - outside)),
      );
    else if (x < left - 1e-6 || x + width > outside - right + 1e-6)
      over.push('over side stock · check support');
  }
  if (depth > length + 1e-6) over.push(amount(depth - length) + ' past the front');
  return (
    (c.equipment?.center === 'cabinet'
      ? 'Centered on outside width.'
      : 'Centered in the opening.') +
    (over.length ? ' Overhang · ' + over.join(', ') + '.' : '') +
    ' Use Mount to check fit.'
  );
}

export function surfaceEditor(
  panel: HTMLElement,
  commit: (next: Cabinet) => void,
  task: (fn: () => Promise<void>) => void,
  place: () => void,
  toMount: () => void,
) {
  let key: Face = 'right',
    doc: Cabinet | undefined;
  function update(change: (s: Surfaces) => void) {
    if (!doc) return;
    const surfaces = initialSurfaces();
    if (doc.surfaces) {
      surfaces.preview = doc.surfaces.preview;
      for (const k of faces) surfaces.faces[k] = { ...doc.surfaces.faces[k] };
    }
    change(surfaces);
    commit({
      ...doc,
      schemaVersion: cabinetVersion({ ...doc, surfaces }),
      surfaces,
    });
  }
  const finish = (patch: Partial<Finish>) =>
    update((s) => Object.assign(s.faces[key], { visible: true }, patch));
  function togglePanels(visible: boolean) {
    update((s) => {
      for (const k of faces) if (!side(k)) s.faces[k].visible = visible;
    });
  }
  const all = button('all', 'Add all panels', () => togglePanels(true));
  const open = button('open', 'Open shell', () => togglePanels(false));
  const targets = row();
  targets.classList.add('surface-targets');
  const options = faces.map((k) => {
    const b = button('face-' + k, names[k], () => choose(k));
    targets.append(b);
    return { k, b };
  });
  const heading = node('h2');
  const toggle = button('toggle', '', () =>
    update((s) => {
      s.faces[key].visible = !s.faces[key].visible;
    }),
  );
  const samples = row();
  samples.classList.add('surface-samples');
  const palette = Object.keys(textures)
    .filter(isTexture)
    .map((t) => {
      const b = button(t, textures[t], () => finish({ texture: t, color: null }));
      const chip = node('span');
      if (t !== 'plain') chip.style.backgroundImage = 'url(' + tile(t) + ')';
      b.prepend(chip);
      samples.append(b);
      return { b, t };
    });
  const tint = node('input');
  tint.type = 'color';
  tint.id = 'surface-tint';
  tint.setAttribute('aria-label', 'Face color');
  tint.onchange = () => finish({ color: tint.value });
  const clear = button('clear', 'Remove tint', () => finish({ color: null }));
  const copy = button('copy', 'Apply texture and color to all faces', () =>
    update((s) => {
      const { texture, color } = s.faces[key];
      for (const k of faces) Object.assign(s.faces[k], { texture, color });
    }),
  );
  const file = node('input');
  file.type = 'file';
  file.accept = 'image/png,image/jpeg,image/webp';
  file.hidden = true;
  file.id = 'surface-file';
  const usage = node('p');
  usage.id = 'surface-usage';
  const upload = button('upload', 'Add artwork', () => file.click());
  const remove = button('remove', 'Remove artwork', () => finish({ art: null }));
  file.onchange = () => {
    const image = file.files?.[0];
    file.value = '';
    if (!image) return;
    task(async () => {
      const asset = await normalizeImage(image, 1024);
      const art = await imageData(asset.blob);
      finish({ art });
    });
  };
  const use = button('place', 'Use current controller', place);
  const hide = button('hide', 'Hide preview', () =>
    update((s) => {
      s.preview = false;
    }),
  );
  const enclosure = button('enclosure', 'Add controller enclosure', () => {
    toMount();
    document.getElementById('mount-plan-deck')?.click();
  });
  const mount = button('mount', 'Plan measured mount', toMount);
  const note = node('p'),
    hint = node('p');
  panel.append(
    node('h2', 'Cabinet panels'),
    row(all, open),
    hint,
    targets,
    heading,
    toggle,
    samples,
    row(tint, clear),
    copy,
    row(upload, remove),
    usage,
    file,
    node('p', 'Artwork fills the face with a centered crop. Cabinet JSON includes the image.'),
    node('h2', 'Controller'),
    use,
    note,
    enclosure,
    row(hide, mount),
  );
  function choose(k: Face) {
    key = k;
    if (doc) render(doc);
  }
  function render(c: Cabinet) {
    doc = c;
    const s = c.surfaces ?? initialSurfaces(),
      f = s.faces[key];
    const count = faces.filter((k) => s.faces[k].visible).length;
    const measurements = inspectShell(c.shell);
    hint.textContent =
      measurements.inside === null || !measurements.profile.length
        ? 'Complete the shell and both side thicknesses to see all panels.'
        : 'Pick a face below or tap it in 3D. Panels are visual only and excluded from fit checks.';
    all.disabled = count === faces.length;
    open.disabled = count === 2;
    for (const { k, b } of options) {
      pressed(b, k === key);
      b.dataset['visible'] = String(s.faces[k].visible);
      b.setAttribute('aria-label', names[k] + (s.faces[k].visible ? ', visible' : ', hidden'));
    }
    heading.textContent = names[key] + ' finish';
    toggle.hidden = side(key);
    toggle.textContent = (f.visible ? 'Hide ' : 'Add ') + names[key].toLowerCase();
    for (const { b, t } of palette) pressed(b, t === f.texture);
    tint.value = f.color ?? '#344968';
    clear.disabled = f.color === null;
    upload.textContent = f.art ? 'Replace artwork' : 'Add artwork';
    remove.disabled = !f.art;
    const mib = (n: number) => (n / (1024 * 1024)).toFixed(2);
    usage.textContent =
      'Artwork · ' +
      mib(artworkBytes(s)) +
      ' of ' +
      ART_LIMIT / (1024 * 1024) +
      ' MiB used' +
      (f.art ? ' · This face ' + mib(f.art.length) + ' MiB' : '');
    use.disabled = !!c.mount;
    hide.hidden = !s.preview;
    enclosure.hidden = !!c.mount;
    mount.textContent = c.mount ? 'View mount' : 'Plan measured mount';
    note.textContent = placement(c);
  }
  return { render, choose };
}
