import type { Component, DrawingMode, MeasurementUnits } from '../model.mjs';
import { legendArtwork } from '../model.mjs';

// Validate the actual markup at the DOM boundary, without unchecked casts.
function requireElement(id: string, type: new () => Element): Element {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw Error('Missing or incorrect editor element: ' + id);
  return element;
}
const Anchor = HTMLAnchorElement,
  Button = HTMLButtonElement,
  DList = HTMLDListElement,
  Details = HTMLDetailsElement,
  Dialog = HTMLDialogElement,
  Div = HTMLDivElement,
  Html = HTMLElement,
  Heading = HTMLHeadingElement,
  Input = HTMLInputElement,
  Label = HTMLLabelElement,
  Paragraph = HTMLParagraphElement,
  Select = HTMLSelectElement,
  Span = HTMLSpanElement,
  UList = HTMLUListElement,
  Svg = SVGSVGElement;
const elementTypes = {
  'theme-palette': Select,
  'theme-mode': Div,
  workspace: Html,
  import: Button,
  save: Button,
  export: Button,
  'export-png': Button,
  'export-pdf': Button,
  'export-archive': Button,
  'share-design': Button,
  'share-dialog': Dialog,
  'share-heading': Heading,
  'share-info': Paragraph,
  'share-message': Paragraph,
  'share-link-field': Label,
  'share-link': Input,
  'share-copy': Button,
  'share-accept': Button,
  'share-close': Button,
  file: Input,
  'design-title': Input,
  'save-state': Paragraph,
  'export-state': Paragraph,
  'keyboard-shortcuts': Button,
  undo: Button,
  redo: Button,
  reset: Button,
  'empty-workspace': Div,
  'empty-add-stick': Button,
  'empty-add-button': Button,
  'empty-open': Button,
  view: Select,
  units: Select,
  snap: Select,
  grid: Input,
  layout: Svg,
  'canvas-remove': Button,
  'size-summary': Span,
  warnings: Div,
  width: Input,
  depth: Input,
  thickness: Input,
  radius: Input,
  wood: Input,
  trim: Input,
  count: Span,
  'add-stick': Button,
  'add-button': Button,
  'add-aux': Button,
  'add-compact-aux': Button,
  'add-trackball': Button,
  'add-spinner': Button,
  'part-list': Select,
  'list-focus-canvas': Button,
  'inspector-focus-canvas': Button,
  'edit-selected': Button,
  'panel-artwork': Button,
  'panel-decals': Button,
  'panel-image': Button,
  'planning-clearances': Button,
  'console-presets': Button,
  'image-state': Paragraph,
  'group-count': Span,
  'group-list': Select,
  'new-group': Button,
  'group-empty': Paragraph,
  'group-editor': Div,
  'group-name': Input,
  'member-count': Span,
  'group-members': Div,
  'group-layout': Button,
  'duplicate-group': Button,
  'group-duplicate-dialog': Dialog,
  'duplicate-group-name': Input,
  'duplicate-group-context': Paragraph,
  'duplicate-group-x': Input,
  'duplicate-group-y': Input,
  'duplicate-group-rename': Input,
  'duplicate-group-label-summary': Paragraph,
  'duplicate-group-labels': UList,
  'duplicate-group-feedback': Paragraph,
  'duplicate-group-preview': Svg,
  'duplicate-group-apply': Button,
  ungroup: Button,
  'group-layout-hint': Paragraph,
  'enclosure-inspector': Details,
  'components-inspector': Details,
  'arrangement-inspector': Details,
  'part-inspector': Details,
  'panel-summary': Span,
  'part-heading': Span,
  'mount-edit': Button,
  'mount-summary': Paragraph,
  'mount-dialog': Dialog,
  'mount-context': Paragraph,
  'mount-rows': Div,
  'mount-add-through': Button,
  'mount-add-blind': Button,
  'mount-add-through-slot': Button,
  'mount-add-blind-slot': Button,
  'mount-preview': Svg,
  'mount-feedback': Paragraph,
  'mount-apply': Button,
  'connect-pockets': Button,
  'connect-dialog': Dialog,
  'connect-list': Div,
  'connect-radius': Input,
  'connect-units': Paragraph,
  'connect-preview': Svg,
  'connect-feedback': Paragraph,
  'connect-apply': Button,
  'panel-pockets': Button,
  'group-pocket': Button,
  'panel-pocket-dialog': Dialog,
  'panel-pocket-select': Select,
  'panel-pocket-owner': Select,
  'panel-pocket-name': Input,
  'panel-pocket-units': Paragraph,
  'panel-pocket-x': Input,
  'panel-pocket-y': Input,
  'panel-pocket-width': Input,
  'panel-pocket-height': Input,
  'panel-pocket-radius': Input,
  'panel-pocket-depth': Input,
  'panel-pocket-preview': Svg,
  'panel-pocket-feedback': Paragraph,
  'panel-pocket-apply': Button,
  'panel-pocket-remove': Button,
  'plate-edit': Button,
  'plate-clear': Button,
  'plate-summary': Paragraph,
  'plate-dialog': Dialog,
  'plate-context': Paragraph,
  'plate-width': Input,
  'plate-depth': Input,
  'plate-offsetX': Input,
  'plate-offsetY': Input,
  'plate-angle': Input,
  'plate-thickness': Input,
  'plate-preview': Svg,
  'plate-feedback': Paragraph,
  'plate-apply': Button,
  'recess-edit': Button,
  'recess-clear': Button,
  'recess-summary': Paragraph,
  'recess-dialog': Dialog,
  'recess-context': Paragraph,
  'recess-diameter': Input,
  'recess-depth': Input,
  'recess-x': Input,
  'recess-y': Input,
  'recess-feedback': Paragraph,
  'recess-preview': Svg,
  'recess-apply': Button,
  'underside-controls': Div,
  'underside-summary': Paragraph,
  'underside-edit': Button,
  'underside-clear': Button,
  'underside-dialog': Dialog,
  'underside-context': Paragraph,
  'underside-width': Input,
  'underside-depth': Input,
  'underside-x': Input,
  'underside-y': Input,
  'underside-height': Input,
  'underside-feedback': Paragraph,
  'underside-apply': Button,
  'part-group': Paragraph,
  'deck-notice': Paragraph,
  'part-name': Input,
  'hardware-controls': Div,
  'hardware-current': Paragraph,
  'hardware-notes': Paragraph,
  'hardware-choose': Button,
  'hardware-clear': Button,
  'hardware-dialog': Dialog,
  'hardware-profile': Select,
  'hardware-context': Paragraph,
  'hardware-evidence': Div,
  'hardware-source': Anchor,
  'hardware-evidence-note': Paragraph,
  'hardware-dimensions': DList,
  'hardware-hole-preview': Html,
  'hardware-outer-preview': Html,
  'hardware-thickness-preview': Html,
  'hardware-unresolved': Paragraph,
  'hardware-feedback': Paragraph,
  'hardware-apply': Button,
  'part-x': Input,
  'part-y': Input,
  'part-diameter': Input,
  'part-hole': Input,
  'part-color': Input,
  'part-rim': Input,
  'legend-controls': Div,
  'legend-choice': Select,
  'legend-text': Input,
  'legend-text-field': Label,
  'legend-ink': Select,
  'legend-preview': Svg,
  'legend-caption': Paragraph,
  swatches: Div,
  duplicate: Button,
  remove: Button,
  'layout-dialog': Dialog,
  'layout-context': Paragraph,
  'layout-preset': Select,
  'layout-description': Paragraph,
  'layout-reference': Paragraph,
  'layout-reference-link': Anchor,
  'layout-reference-note': Span,
  'layout-horizontal-caption': Span,
  'layout-horizontal': Input,
  'layout-vertical-caption': Span,
  'layout-vertical': Input,
  'layout-preview': Svg,
  'layout-feedback': Paragraph,
  'layout-apply': Button,
  status: Paragraph,
};
type ElementId = keyof typeof elementTypes;
type Elements = { [K in ElementId]: InstanceType<(typeof elementTypes)[K]> };
const elements = new Map<string, Element>();
for (const [id, type] of Object.entries(elementTypes)) elements.set(id, requireElement(id, type));
// The registry's constructor is the runtime check for this typed overload.
export function $<K extends ElementId>(id: K): Elements[K];
export function $(id: ElementId): Element {
  const element = elements.get(id);
  if (!element) throw Error('Missing editor element: ' + id);
  return element;
}
export type InputId = {
  [K in ElementId]: Elements[K] extends HTMLInputElement ? K : never;
}[ElementId];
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
        fill: art.filled ? art.color : 'none',
        stroke: art.filled ? 'none' : art.color,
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
