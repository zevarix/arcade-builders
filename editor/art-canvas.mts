import { artPreview } from './art-preview.mjs';
import type { ArtFace, ArtSeamLink } from './art-masks.mjs';
import { bounds, placement, type ArtLayer, type ArtProject } from './art-model.mjs';
import { previewBody, renderArtwork, layerTransform } from './art-render.mjs';
import { proofOverlaySvg } from './artwork-proof.mjs';
import { escapeText } from './plan-document.mjs';
import { button, element, iconAction, viewSwitcher } from './desktop-dom.mjs';
import { shown, units } from './dom.mjs';

export type Tool = 'Move' | 'Scale' | 'Rotate' | 'Crop' | 'Align' | 'Pan';
type View = 'sheet' | 'face' | '3d';
export interface ArtFrame {
  project: ArtProject;
  faces: ArtFace[];
  seams?: readonly ArtSeamLink[];
  selected: string;
  layer: ArtLayer | undefined;
  urls: Map<string, string>;
  proportional: boolean;
  openings: boolean;
  guides: boolean;
  proofOverlay?: boolean;
  staleFaces?: ReadonlySet<string>;
}
export function sizeLabel(f: ArtFace) {
  return shown(f.width) + ' × ' + shown(f.height) + ' ' + units();
}

function sheet(frame: ArtFrame, solo: boolean, render: (face: ArtFace) => string) {
  const faces = solo ? frame.faces.filter((f) => f.id === frame.selected) : frame.faces;
  const box = bounds(faces);
  const pad = Math.max(box.width, box.height) * 0.04;
  const plates = faces.map((face) => {
    const f = frame.layer;
    const active = frame.selected === face.id;
    const editing = f && !f.hidden && f.faces.includes(face.id) && active;
    const w = f ? f.width * (1 - f.crop / 50) : 0,
      h = f ? f.height * (1 - f.crop / 50) : 0;
    const width = Math.min(
      face.width / Math.max(8, face.name.length * 0.68),
      face.height * 0.21,
      pad * 0.48,
    );
    const tag =
      !solo &&
      faces.length > 1 &&
      width > pad * 0.24 &&
      !frame.project.artwork.layers.some((l) => !l.hidden && l.faces.includes(face.id))
        ? `<g class="art-tag" pointer-events="none" font-size="${width}" transform="translate(${face.width / 2} ${face.height / 2})"><rect x="${-width * face.name.length * 0.34}" y="${-width * 0.85}" width="${width * face.name.length * 0.68}" height="${width * 1.7}" rx="${width * 0.25}"/><text text-anchor="middle" y="${width * 0.33}">${escapeText(face.name)}</text></g>`
        : '';
    const proofOverlay = frame.proofOverlay
      ? proofOverlaySvg(
          face,
          frame.project.artwork.print,
          frame.seams ?? [],
          frame.staleFaces?.has(face.id) ?? false,
        )
      : '';
    return `<g data-face="${face.id}" transform="translate(${face.x} ${face.y})"><title>${escapeText(face.name + ' · ' + sizeLabel(face))}</title>
    ${render(face)}
    ${proofOverlay}
    <path class="art-trim${active ? ' current' : ''}" vector-effect="non-scaling-stroke" d="${face.path}"/>
    ${editing ? `<rect class="art-selection" transform="${layerTransform(f, face, frame.faces)}" vector-effect="non-scaling-stroke" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" clip-path="none"/>` : ''}
    ${tag}</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${solo ? 'Selected artwork surface' : 'Developed artwork overview'}" viewBox="${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}">${plates.join('')}</svg>`;
}
interface Gesture {
  project: ArtProject;
  selected: string;
  pointer: number;
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  scale: number;
  layer: ArtLayer | undefined;
  flip: boolean;
  pan?: { left: number; top: number };
}
export function artCanvas(
  current: () => ArtFrame,
  select: (face: string, id?: string) => void,
  commit: (layer: ArtLayer) => void,
  message: (s: string, problem?: boolean) => void,
  preview: (layer: ArtLayer) => void,
) {
  const canvas = element('art-canvas'),
    stage = element('art-page'),
    hint = element('art-hint');
  const touch = matchMedia('(pointer: coarse)');
  let mode: View = 'sheet',
    tool: Tool = 'Move',
    zoom = 1,
    yaw = -32,
    pitch = 20;
  let drag: Gesture | undefined, pending: ArtLayer | undefined;
  const views = viewSwitcher(
    element('art-views'),
    'Artwork view',
    [
      ['sheet', 'Overview'],
      ['face', 'Face'],
    ] as const,
    (view) => {
      cancel();
      mode = view;
      fit();
    },
  );
  function stale(frame: ArtFrame) {
    // An inspector edit can replace a layer while retaining its ID.
    return (
      drag &&
      !drag.pan &&
      mode !== '3d' &&
      (drag.project !== frame.project ||
        drag.layer !== frame.layer ||
        drag.selected !== frame.selected)
    );
  }
  function clearGesture() {
    drag = undefined;
    pending = undefined;
  }
  function draw() {
    const frame = current();
    if (stale(frame)) clearGesture();
    if (pending) {
      frame.layer = pending;
      frame.project = {
        ...frame.project,
        artwork: {
          ...frame.project.artwork,
          layers: frame.project.artwork.layers.map((l) => (l.id === pending?.id ? pending : l)),
        },
      };
    }
    if (frame.layer?.source) preview(frame.layer);
    const {
      faces,
      project: { artwork, design, cabinet },
      urls,
    } = frame;
    views(mode);
    element('art-tools').hidden = mode === '3d';
    if (touch.matches) {
      hint.textContent =
        mode === '3d'
          ? 'Drag to orbit. Tap Fit to reset the camera.'
          : tool === 'Pan'
            ? 'Zoom in, then drag to pan. Tap Fit to see the whole sheet.'
            : tool === 'Move'
              ? 'Drag a layer to move it. Tap Undo to restore its position.'
              : tool === 'Align'
                ? 'Tap a point or use the alignment buttons to place the layer center.'
                : 'Drag horizontally to ' + tool.toLowerCase() + '. Tap Undo to go back.';
    } else
      hint.textContent =
        mode === '3d'
          ? 'Drag or use arrows to orbit. Home resets the camera.'
          : tool === 'Pan'
            ? 'Zoom in, then drag or use arrows to pan. Home fits the view.'
            : tool === 'Move'
              ? 'Drag a layer or use arrow keys. Shift moves farther. Escape cancels.'
              : tool === 'Align'
                ? 'Tap a point or use the alignment buttons to place the layer center.'
                : 'Drag horizontally or use arrow keys to ' +
                  tool.toLowerCase() +
                  '. Escape cancels.';
    if (!faces.length) {
      stage.textContent = 'Finish the cabinet measurements to see printable surfaces.';
      return;
    }
    const ink = renderArtwork(artwork, faces, design, cabinet);
    const render = (f: ArtFace) => {
      const id = 'artwork-' + f.id;
      return previewBody(f, ink(f, urls, id), id, design, cabinet, frame.openings, frame.guides);
    };
    const markup =
      mode === '3d' ? artPreview(faces, render, yaw, pitch) : sheet(frame, mode === 'face', render);
    const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
    if (!(svg instanceof SVGSVGElement)) throw Error('Could not draw artwork.');
    stage.replaceChildren(document.importNode(svg, true));
  }
  function magnify(z: number) {
    zoom = Math.max(1, Math.min(6, z));
    stage.style.width = stage.style.height = zoom * 100 + '%';
    button('art-zoom-out').disabled = zoom <= 1;
    button('art-zoom-in').disabled = zoom >= 6;
    element('art-zoom').textContent = Math.round(zoom * 100) + '%';
  }
  function fit() {
    yaw = -32;
    pitch = current().project.cabinet ? 20 : 55;
    magnify(1);
    draw();
  }
  for (const [id, name, title, run] of [
    ['art-zoom-in', 'zoom', 'Zoom in', () => magnify(zoom + 0.5)],
    ['art-zoom-out', 'minus', 'Zoom out', () => magnify(zoom - 0.5)],
    ['art-fit', 'fit', 'Fit artwork', fit],
  ] as const) {
    const control = button(id);
    iconAction(control, name, title);
    control.onclick = run;
  }
  const tools: Tool[] = ['Move', 'Scale', 'Rotate', 'Crop', 'Align', 'Pan'];
  for (const name of tools) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = name;
    b.ariaPressed = String(tool === name);
    b.onclick = () => {
      tool = name;
      for (const item of element('art-tools').children) item.ariaPressed = String(item === b);
      draw();
      canvas.focus();
    };
    element('art-tools').append(b);
  }
  function transform(layer: ArtLayer, dx: number, dy: number, step: number, flip: boolean) {
    const next = { ...layer };
    if (tool === 'Scale') {
      const ratio = Math.min(
        10000 / Math.max(layer.width, layer.height),
        Math.max(0.001 / Math.min(layer.width, layer.height), Math.exp(step * 0.01)),
      );
      next.width *= ratio;
      if (current().proportional) next.height *= ratio;
    } else if (tool === 'Rotate') next.angle = (layer.angle + step) % 360;
    else if (tool === 'Crop') next.crop = Math.min(49, Math.max(0, layer.crop + step * 0.25));
    else {
      next.x += flip ? -dx : dx;
      next.y += dy;
    }
    return next;
  }
  function cancel() {
    if (!drag) return;
    if (drag.pan) canvas.scrollTo(drag.pan.left, drag.pan.top);
    yaw = drag.yaw;
    pitch = drag.pitch;
    clearGesture();
    draw();
  }
  function orbit(x: number, y: number) {
    yaw = x % 360;
    pitch = Math.max(-85, Math.min(85, y));
    draw();
  }
  canvas.onpointerdown = (event) => {
    if (event.button || drag || !(event.target instanceof Element)) return;
    const target = event.target,
      faceId = target.closest('[data-face]')?.getAttribute('data-face');
    canvas.focus({ preventScroll: true });
    const frame = current();
    const pan = mode !== '3d' && (tool === 'Pan' || !faceId);
    if (!pan && mode !== '3d' && faceId) {
      const id = target.closest('[data-layer]')?.getAttribute('data-layer') ?? undefined;
      if (frame.selected !== faceId || (id && frame.layer?.id !== id && tool === 'Move'))
        select(faceId, tool === 'Move' ? id : undefined);
    }
    const { project, layer, selected, faces } = current();
    const face = faces.find((f) => f.id === selected);
    if (
      !pan &&
      mode !== '3d' &&
      (!face || !layer || layer.hidden || !layer.faces.includes(selected) || layer.locked)
    ) {
      if (layer?.locked) message('Unlock this layer before editing.');
      return;
    }
    const svg = stage.querySelector('svg');
    const matrix = svg?.getScreenCTM();
    if (!matrix) return;
    const reflected = !!(
      face &&
      layer?.mirror &&
      face.id === 'right' &&
      layer.faces.includes('left')
    );
    if (!pan && mode !== '3d' && tool === 'Align' && layer && face) {
      const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
      const center = placement(layer, face, faces);
      commit(
        transform(layer, local.x - face.x - center.x, local.y - face.y - center.y, 0, reflected),
      );
      return;
    }
    canvas.setPointerCapture(event.pointerId);
    drag = {
      project,
      selected,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      yaw,
      pitch,
      scale: matrix.a,
      layer,
      flip: reflected,
      ...(pan ? { pan: { left: canvas.scrollLeft, top: canvas.scrollTop } } : {}),
    };
  };
  canvas.onpointermove = (event) => {
    if (drag?.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (drag.pan) canvas.scrollTo(drag.pan.left - dx, drag.pan.top - dy);
    else if (mode === '3d') orbit(drag.yaw + dx * 0.5, drag.pitch - dy * 0.4);
    else if (drag.layer) {
      pending = transform(drag.layer, dx / drag.scale, dy / drag.scale, dx, drag.flip);
      draw();
    }
  };
  canvas.onpointerup = (event) => {
    if (drag?.pointer !== event.pointerId) return;
    if (stale(current())) return cancel();
    const next = pending;
    clearGesture();
    if (next) commit(next);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = cancel;
  canvas.onkeydown = (event) => {
    if (event.key === 'Escape') {
      cancel();
      return;
    }
    if (event.key === 'Home') {
      fit();
      return;
    }
    const step = event.shiftKey ? 10 : 1;
    const x = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const y = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!x && !y) return;
    event.preventDefault();
    if (mode === '3d') {
      orbit(yaw + x * 5, pitch - y * 5);
      return;
    }
    if (tool === 'Pan') {
      canvas.scrollBy(x * 24, y * 24);
      return;
    }
    const { layer, selected } = current();
    if (layer && !layer.hidden && !layer.locked && layer.faces.includes(selected))
      commit(
        transform(
          layer,
          x / 16,
          y / 16,
          x - y,
          layer.mirror && selected === 'right' && layer.faces.includes('left'),
        ),
      );
  };
  magnify(1);
  return { draw, cancel, fit };
}
