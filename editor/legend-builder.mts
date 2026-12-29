import { seedGeometry } from './cabinet-geometry.mjs';
import { setupTable } from './series-tables.mjs';
import { setupInstallation } from './series-installation.mjs';
import { setupInputs } from './series-inputs.mjs';
import { framedStarter } from './woodworking-presets.mjs';
import type { Design } from '../model.mjs';
import { examplePart } from './accessory-catalog.mjs';
import { inspectShell, newCabinet, type Cabinet } from './cabinet-model.mjs';
import { lockingCasters } from './caster-set.mjs';
import { emptyEquipment, newDisplay } from './equipment-model.mjs';
import { blankForm } from './form-model.mjs';
import { squareFront } from './form-points.mjs';
import type { Legend } from './legend-catalog.mjs';
import { legendDock, legendPlayers } from './legend-controls.mjs';
import { studySourcePrefix } from './review-checks.mjs';
import { emptyReview } from './review-model.mjs';
import { faces, initialSurfaces, side } from './surface-model.mjs';

const ratios = { '4:3': [4, 3], '3:4': [3, 4], '16:9': [16, 9], '9:16': [9, 16] } as const;

function display(l: Legend) {
  const { width, rearY, rear, rakeY, rakeZ } = l.shell;
  if (width === null || rearY === null || rear === null || rakeY === null || rakeZ === null)
    throw Error('The display needs a complete side profile.');
  const [w, h] = ratios[l.aspect];
  const scale = l.screen / Math.hypot(w, h);
  const d = newDisplay();
  const external = l.style === 'pedestal';
  if (external) d.external = true;
  d.model = (external ? 'Freestanding example · ' : 'Example · ') + l.screen + ' in ' + l.aspect;
  d.active = { width: w * scale, height: h * scale, x: 0, up: 0 };
  // The active diagonal excludes the rim. Translate along the inward
  // normal so each integrated screen follows its own inclined display face.
  const angle = external ? 0 : Math.atan2(rearY - rakeY, rakeZ - rear);
  d.body = {
    width: w * scale + 0.75,
    height: h * scale + 0.75,
    depth: 2,
    x: width / 2,
    y: external ? 1 : (rearY + rakeY) / 2 - 0.5 * Math.cos(angle),
    z: external ? 53 : (rear + rakeZ) / 2 - 0.5 * Math.sin(angle),
    tilt: (angle * 180) / Math.PI,
  };
  return d;
}

function form(l: Legend) {
  const { style, shell } = l;
  if (style === 'wall' || style === 'bartop') {
    const support = blankForm(style);
    if (shell.front === null) throw Error('Enter the ledge height.');
    support.supportHeight = 34.5 - shell.front;
    if (style === 'bartop') {
      support.supportWidth = shell.width;
      support.supportDepth = shell.base;
    }
    return support;
  }
  if (style === 'table' || style === 'seated') return blankForm('accessible');
  return blankForm(style === 'wide' && l.players === 4 ? 'wide' : 'upright');
}

function hardware(l: Legend, c: Cabinet) {
  const parts = [];
  if (l.door) {
    const height = c.shell.returns?.[0]?.z;
    if (!height) throw Error('A working door needs a vertical front.');
    parts.push({ ...examplePart(c, 'coin'), up: height / 2 });
  }
  if (l.style === 'rolling')
    for (const { id, label, x, up, follow } of lockingCasters(c).added)
      parts.push({
        ...examplePart(c, 'caster'),
        id,
        label,
        x,
        up,
        ...(follow ? { follow } : {}),
        brake: 'total' as const,
        inset: 0,
      });
  return parts;
}

export async function buildLegend(l: Legend, controller?: Design): Promise<Cabinet> {
  const shell = structuredClone(l.shell);
  const { depth } = inspectShell(shell);
  const surfaces = initialSurfaces();
  const [body, front, accent] = l.colors;
  surfaces.preview = !!controller;
  for (const key of faces) {
    const face = surfaces.faces[key];
    face.visible = true;
    face.color = side(key)
      ? body
      : key === 'display'
        ? '#17191c'
        : key === 'marquee' || key === 'underside'
          ? accent
          : front;
  }
  const review = emptyReview();
  // The same source boundary as Cabinet references. Adding a tolerance
  // alone must not turn illustrative values into measured observations.
  review.source =
    studySourcePrefix +
    l.title +
    ' · ' +
    [shell.width, depth, shell.height].join(' × ') +
    ' in · illustrative, unverified';
  const cabinet: Cabinet = {
    ...(await newCabinet(false, controller)),
    schemaVersion: 7,
    label: l.title,
    shell,
    form: form(l),
    surfaces,
    review,
    equipment: { ...emptyEquipment(), display: display(l) },
  };
  const c = l.style === 'bartop' || l.style === 'wall' ? cabinet : squareFront(cabinet);
  const parts = hardware(l, c);
  if (parts.length) c.accessories = parts;
  if (!controller) {
    if (l.controls === 'dock') c.mount = await legendDock(l);
    else c.players = legendPlayers(l, c);
  }
  setupTable(l, c);
  setupInstallation(l, c);
  setupInputs(l, c);
  return seedGeometry(framedStarter(c));
}
