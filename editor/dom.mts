import type { Component, DrawingMode, MeasurementUnits } from '../model.mjs';
import { legendArtwork } from '../model.mjs';

// Validate the actual markup at the DOM boundary, without unchecked casts.
function requireElement<T extends Element>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw Error('Missing or incorrect editor element: ' + id);
  return element;
}
const elements = {
  'theme-palette': requireElement('theme-palette', HTMLSelectElement),
  'theme-mode': requireElement('theme-mode', HTMLDivElement),
  workspace: requireElement('workspace', HTMLElement),
  import: requireElement('import', HTMLButtonElement),
  save: requireElement('save', HTMLButtonElement),
  export: requireElement('export', HTMLButtonElement),
  'export-png': requireElement('export-png', HTMLButtonElement),
  'export-pdf': requireElement('export-pdf', HTMLButtonElement),
  'export-archive': requireElement('export-archive', HTMLButtonElement),
  'share-design': requireElement('share-design', HTMLButtonElement),
  'share-dialog': requireElement('share-dialog', HTMLDialogElement),
  'share-heading': requireElement('share-heading', HTMLHeadingElement),
  'share-info': requireElement('share-info', HTMLParagraphElement),
  'share-message': requireElement('share-message', HTMLParagraphElement),
  'share-link-field': requireElement('share-link-field', HTMLLabelElement),
  'share-link': requireElement('share-link', HTMLInputElement),
  'share-copy': requireElement('share-copy', HTMLButtonElement),
  'share-accept': requireElement('share-accept', HTMLButtonElement),
  'share-close': requireElement('share-close', HTMLButtonElement),
  file: requireElement('file', HTMLInputElement),
  'design-title': requireElement('design-title', HTMLInputElement),
  'save-state': requireElement('save-state', HTMLParagraphElement),
  'export-state': requireElement('export-state', HTMLParagraphElement),
  undo: requireElement('undo', HTMLButtonElement),
  redo: requireElement('redo', HTMLButtonElement),
  reset: requireElement('reset', HTMLButtonElement),
  view: requireElement('view', HTMLSelectElement),
  units: requireElement('units', HTMLSelectElement),
  snap: requireElement('snap', HTMLSelectElement),
  grid: requireElement('grid', HTMLInputElement),
  layout: requireElement('layout', SVGSVGElement),
  'canvas-remove': requireElement('canvas-remove', HTMLButtonElement),
  'size-summary': requireElement('size-summary', HTMLSpanElement),
  warnings: requireElement('warnings', HTMLDivElement),
  width: requireElement('width', HTMLInputElement),
  depth: requireElement('depth', HTMLInputElement),
  thickness: requireElement('thickness', HTMLInputElement),
  radius: requireElement('radius', HTMLInputElement),
  wood: requireElement('wood', HTMLInputElement),
  trim: requireElement('trim', HTMLInputElement),
  count: requireElement('count', HTMLSpanElement),
  'add-stick': requireElement('add-stick', HTMLButtonElement),
  'add-button': requireElement('add-button', HTMLButtonElement),
  'add-aux': requireElement('add-aux', HTMLButtonElement),
  'add-compact-aux': requireElement('add-compact-aux', HTMLButtonElement),
  'add-trackball': requireElement('add-trackball', HTMLButtonElement),
  'add-spinner': requireElement('add-spinner', HTMLButtonElement),
  'part-list': requireElement('part-list', HTMLSelectElement),
  'group-count': requireElement('group-count', HTMLSpanElement),
  'group-list': requireElement('group-list', HTMLSelectElement),
  'new-group': requireElement('new-group', HTMLButtonElement),
  'group-empty': requireElement('group-empty', HTMLParagraphElement),
  'group-editor': requireElement('group-editor', HTMLDivElement),
  'group-name': requireElement('group-name', HTMLInputElement),
  'member-count': requireElement('member-count', HTMLSpanElement),
  'group-members': requireElement('group-members', HTMLDivElement),
  'group-layout': requireElement('group-layout', HTMLButtonElement),
  'duplicate-group': requireElement('duplicate-group', HTMLButtonElement),
  'group-duplicate-dialog': requireElement('group-duplicate-dialog', HTMLDialogElement),
  'duplicate-group-name': requireElement('duplicate-group-name', HTMLInputElement),
  'duplicate-group-context': requireElement('duplicate-group-context', HTMLParagraphElement),
  'duplicate-group-x': requireElement('duplicate-group-x', HTMLInputElement),
  'duplicate-group-y': requireElement('duplicate-group-y', HTMLInputElement),
  'duplicate-group-rename': requireElement('duplicate-group-rename', HTMLInputElement),
  'duplicate-group-label-summary': requireElement(
    'duplicate-group-label-summary',
    HTMLParagraphElement,
  ),
  'duplicate-group-labels': requireElement('duplicate-group-labels', HTMLUListElement),
  'duplicate-group-feedback': requireElement('duplicate-group-feedback', HTMLParagraphElement),
  'duplicate-group-preview': requireElement('duplicate-group-preview', SVGSVGElement),
  'duplicate-group-apply': requireElement('duplicate-group-apply', HTMLButtonElement),
  ungroup: requireElement('ungroup', HTMLButtonElement),
  'group-layout-hint': requireElement('group-layout-hint', HTMLParagraphElement),
  'enclosure-inspector': requireElement('enclosure-inspector', HTMLDetailsElement),
  'components-inspector': requireElement('components-inspector', HTMLDetailsElement),
  'arrangement-inspector': requireElement('arrangement-inspector', HTMLDetailsElement),
  'part-inspector': requireElement('part-inspector', HTMLDetailsElement),
  'panel-summary': requireElement('panel-summary', HTMLSpanElement),
  'part-heading': requireElement('part-heading', HTMLSpanElement),
  'mount-edit': requireElement('mount-edit', HTMLButtonElement),
  'mount-summary': requireElement('mount-summary', HTMLParagraphElement),
  'mount-dialog': requireElement('mount-dialog', HTMLDialogElement),
  'mount-context': requireElement('mount-context', HTMLParagraphElement),
  'mount-rows': requireElement('mount-rows', HTMLDivElement),
  'mount-add-through': requireElement('mount-add-through', HTMLButtonElement),
  'mount-add-blind': requireElement('mount-add-blind', HTMLButtonElement),
  'mount-add-through-slot': requireElement('mount-add-through-slot', HTMLButtonElement),
  'mount-add-blind-slot': requireElement('mount-add-blind-slot', HTMLButtonElement),
  'mount-preview': requireElement('mount-preview', SVGSVGElement),
  'mount-feedback': requireElement('mount-feedback', HTMLParagraphElement),
  'mount-apply': requireElement('mount-apply', HTMLButtonElement),
  'connect-pockets': requireElement('connect-pockets', HTMLButtonElement),
  'connect-dialog': requireElement('connect-dialog', HTMLDialogElement),
  'connect-list': requireElement('connect-list', HTMLDivElement),
  'connect-radius': requireElement('connect-radius', HTMLInputElement),
  'connect-units': requireElement('connect-units', HTMLParagraphElement),
  'connect-preview': requireElement('connect-preview', SVGSVGElement),
  'connect-feedback': requireElement('connect-feedback', HTMLParagraphElement),
  'connect-apply': requireElement('connect-apply', HTMLButtonElement),
  'panel-pockets': requireElement('panel-pockets', HTMLButtonElement),
  'group-pocket': requireElement('group-pocket', HTMLButtonElement),
  'panel-pocket-dialog': requireElement('panel-pocket-dialog', HTMLDialogElement),
  'panel-pocket-select': requireElement('panel-pocket-select', HTMLSelectElement),
  'panel-pocket-owner': requireElement('panel-pocket-owner', HTMLSelectElement),
  'panel-pocket-name': requireElement('panel-pocket-name', HTMLInputElement),
  'panel-pocket-units': requireElement('panel-pocket-units', HTMLParagraphElement),
  'panel-pocket-x': requireElement('panel-pocket-x', HTMLInputElement),
  'panel-pocket-y': requireElement('panel-pocket-y', HTMLInputElement),
  'panel-pocket-width': requireElement('panel-pocket-width', HTMLInputElement),
  'panel-pocket-height': requireElement('panel-pocket-height', HTMLInputElement),
  'panel-pocket-radius': requireElement('panel-pocket-radius', HTMLInputElement),
  'panel-pocket-depth': requireElement('panel-pocket-depth', HTMLInputElement),
  'panel-pocket-preview': requireElement('panel-pocket-preview', SVGSVGElement),
  'panel-pocket-feedback': requireElement('panel-pocket-feedback', HTMLParagraphElement),
  'panel-pocket-apply': requireElement('panel-pocket-apply', HTMLButtonElement),
  'panel-pocket-remove': requireElement('panel-pocket-remove', HTMLButtonElement),
  'plate-edit': requireElement('plate-edit', HTMLButtonElement),
  'plate-clear': requireElement('plate-clear', HTMLButtonElement),
  'plate-summary': requireElement('plate-summary', HTMLParagraphElement),
  'plate-dialog': requireElement('plate-dialog', HTMLDialogElement),
  'plate-context': requireElement('plate-context', HTMLParagraphElement),
  'plate-width': requireElement('plate-width', HTMLInputElement),
  'plate-depth': requireElement('plate-depth', HTMLInputElement),
  'plate-offsetX': requireElement('plate-offsetX', HTMLInputElement),
  'plate-offsetY': requireElement('plate-offsetY', HTMLInputElement),
  'plate-angle': requireElement('plate-angle', HTMLInputElement),
  'plate-thickness': requireElement('plate-thickness', HTMLInputElement),
  'plate-preview': requireElement('plate-preview', SVGSVGElement),
  'plate-feedback': requireElement('plate-feedback', HTMLParagraphElement),
  'plate-apply': requireElement('plate-apply', HTMLButtonElement),
  'recess-edit': requireElement('recess-edit', HTMLButtonElement),
  'recess-clear': requireElement('recess-clear', HTMLButtonElement),
  'recess-summary': requireElement('recess-summary', HTMLParagraphElement),
  'recess-dialog': requireElement('recess-dialog', HTMLDialogElement),
  'recess-context': requireElement('recess-context', HTMLParagraphElement),
  'recess-diameter': requireElement('recess-diameter', HTMLInputElement),
  'recess-depth': requireElement('recess-depth', HTMLInputElement),
  'recess-x': requireElement('recess-x', HTMLInputElement),
  'recess-y': requireElement('recess-y', HTMLInputElement),
  'recess-feedback': requireElement('recess-feedback', HTMLParagraphElement),
  'recess-preview': requireElement('recess-preview', SVGSVGElement),
  'recess-apply': requireElement('recess-apply', HTMLButtonElement),
  'underside-controls': requireElement('underside-controls', HTMLDivElement),
  'underside-summary': requireElement('underside-summary', HTMLParagraphElement),
  'underside-edit': requireElement('underside-edit', HTMLButtonElement),
  'underside-clear': requireElement('underside-clear', HTMLButtonElement),
  'underside-dialog': requireElement('underside-dialog', HTMLDialogElement),
  'underside-context': requireElement('underside-context', HTMLParagraphElement),
  'underside-width': requireElement('underside-width', HTMLInputElement),
  'underside-depth': requireElement('underside-depth', HTMLInputElement),
  'underside-x': requireElement('underside-x', HTMLInputElement),
  'underside-y': requireElement('underside-y', HTMLInputElement),
  'underside-height': requireElement('underside-height', HTMLInputElement),
  'underside-feedback': requireElement('underside-feedback', HTMLParagraphElement),
  'underside-apply': requireElement('underside-apply', HTMLButtonElement),
  'part-group': requireElement('part-group', HTMLParagraphElement),
  'deck-notice': requireElement('deck-notice', HTMLParagraphElement),
  'part-name': requireElement('part-name', HTMLInputElement),
  'hardware-controls': requireElement('hardware-controls', HTMLDivElement),
  'hardware-current': requireElement('hardware-current', HTMLParagraphElement),
  'hardware-notes': requireElement('hardware-notes', HTMLParagraphElement),
  'hardware-choose': requireElement('hardware-choose', HTMLButtonElement),
  'hardware-clear': requireElement('hardware-clear', HTMLButtonElement),
  'hardware-dialog': requireElement('hardware-dialog', HTMLDialogElement),
  'hardware-profile': requireElement('hardware-profile', HTMLSelectElement),
  'hardware-context': requireElement('hardware-context', HTMLParagraphElement),
  'hardware-evidence': requireElement('hardware-evidence', HTMLDivElement),
  'hardware-source': requireElement('hardware-source', HTMLAnchorElement),
  'hardware-evidence-note': requireElement('hardware-evidence-note', HTMLParagraphElement),
  'hardware-dimensions': requireElement('hardware-dimensions', HTMLDListElement),
  'hardware-hole-preview': requireElement('hardware-hole-preview', HTMLElement),
  'hardware-outer-preview': requireElement('hardware-outer-preview', HTMLElement),
  'hardware-thickness-preview': requireElement('hardware-thickness-preview', HTMLElement),
  'hardware-unresolved': requireElement('hardware-unresolved', HTMLParagraphElement),
  'hardware-feedback': requireElement('hardware-feedback', HTMLParagraphElement),
  'hardware-apply': requireElement('hardware-apply', HTMLButtonElement),
  'part-x': requireElement('part-x', HTMLInputElement),
  'part-y': requireElement('part-y', HTMLInputElement),
  'part-diameter': requireElement('part-diameter', HTMLInputElement),
  'part-hole': requireElement('part-hole', HTMLInputElement),
  'part-color': requireElement('part-color', HTMLInputElement),
  'part-rim': requireElement('part-rim', HTMLInputElement),
  'legend-controls': requireElement('legend-controls', HTMLDivElement),
  'legend-choice': requireElement('legend-choice', HTMLSelectElement),
  'legend-text': requireElement('legend-text', HTMLInputElement),
  'legend-text-field': requireElement('legend-text-field', HTMLLabelElement),
  'legend-ink': requireElement('legend-ink', HTMLSelectElement),
  'legend-preview': requireElement('legend-preview', SVGSVGElement),
  'legend-caption': requireElement('legend-caption', HTMLParagraphElement),
  swatches: requireElement('swatches', HTMLDivElement),
  duplicate: requireElement('duplicate', HTMLButtonElement),
  remove: requireElement('remove', HTMLButtonElement),
  'layout-dialog': requireElement('layout-dialog', HTMLDialogElement),
  'layout-context': requireElement('layout-context', HTMLParagraphElement),
  'layout-preset': requireElement('layout-preset', HTMLSelectElement),
  'layout-description': requireElement('layout-description', HTMLParagraphElement),
  'layout-reference': requireElement('layout-reference', HTMLParagraphElement),
  'layout-reference-link': requireElement('layout-reference-link', HTMLAnchorElement),
  'layout-reference-note': requireElement('layout-reference-note', HTMLSpanElement),
  'layout-horizontal-caption': requireElement('layout-horizontal-caption', HTMLSpanElement),
  'layout-horizontal': requireElement('layout-horizontal', HTMLInputElement),
  'layout-vertical-caption': requireElement('layout-vertical-caption', HTMLSpanElement),
  'layout-vertical': requireElement('layout-vertical', HTMLInputElement),
  'layout-preview': requireElement('layout-preview', SVGSVGElement),
  'layout-feedback': requireElement('layout-feedback', HTMLParagraphElement),
  'layout-apply': requireElement('layout-apply', HTMLButtonElement),
  status: requireElement('status', HTMLParagraphElement),
};
export function $<K extends keyof typeof elements>(id: K): (typeof elements)[K] {
  return elements[id];
}
export type InputId = {
  [K in keyof typeof elements]: (typeof elements)[K] extends HTMLInputElement ? K : never;
}[keyof typeof elements];
export function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean> = {},
  text?: string,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}
export function legendElement(part: Component, scale: number): SVGGElement | undefined {
  const art = legendArtwork(part);
  if (!art) return undefined;
  const group = el('g', {
    'data-legend': 'true',
    transform: 'scale(' + scale + ')',
    'aria-hidden': 'true',
    'pointer-events': 'none',
  });
  if (art.kind === 'path')
    group.append(
      el('path', {
        d: art.path,
        fill: 'none',
        stroke: art.color,
        'stroke-width': 1.8,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }),
    );
  else
    group.append(
      el(
        'text',
        {
          x: 0,
          y: art.size * 0.34,
          'text-anchor': 'middle',
          'font-family': 'monospace',
          'font-weight': 'bold',
          'font-size': art.size,
          fill: art.color,
          stroke: 'none',
        },
        art.text,
      ),
    );
  return group;
}
export const round = (value: number): number => Math.round(value * 10000) / 10000;
export const units = (): MeasurementUnits => ($('units').value === 'mm' ? 'mm' : 'in');
export const drawingMode = (): DrawingMode => {
  const mode = $('view').value;
  return mode === 'drill' || mode === 'clearance' ? mode : 'layout';
};
export const factor = (): number => (units() === 'mm' ? 25.4 : 1);
export const shown = (value: number): string => String(round(value * factor()));
export const snap = (): number => Number($('snap').value);
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
export function componentTarget(event: Event): SVGGElement | undefined {
  const target = event.target;
  if (!(target instanceof Element)) return undefined;
  const group = target.closest('.component');
  return group instanceof SVGGElement && group.dataset['id'] ? group : undefined;
}
