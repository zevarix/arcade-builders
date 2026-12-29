import type { Component, DrawingMode, MeasurementUnits } from '../model.mjs';
import { legendArtwork } from '../model.mjs';

// Validate the actual markup at the DOM boundary, without unchecked casts.
function requireElement(id: string, type: new () => Element): Element {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw Error('Missing or incorrect editor element: ' + id);
  return element;
}
// Each row lists IDs sharing a checked element constructor. This keeps
// the runtime registry compact without weakening the typed DOM boundary.
const registry = [
  [
    HTMLSelectElement,
    'theme-palette view snap part-list group-list panel-pocket-select panel-pocket-owner hardware-profile legend-choice legend-ink layout-preset',
  ],
  [
    HTMLDivElement,
    'enclosure-inspector components-inspector arrangement-inspector part-inspector theme-mode empty-workspace warnings group-editor group-members mount-rows connect-list underside-controls hardware-controls hardware-evidence legend-controls swatches layout-run layout-extras',
  ],
  [
    HTMLElement,
    'workspace hardware-hole-preview hardware-outer-preview hardware-thickness-preview',
  ],
  [
    HTMLButtonElement,
    'units project-library plan-enclosure plan-dock import save export export-png export-pdf export-archive print-actual export-dxf share-design share-copy share-accept share-close keyboard-shortcuts multi-select group-selection transform-selection undo redo reset empty-add-stick empty-add-button empty-open canvas-remove add-stick add-button add-aux add-compact-aux add-trackball add-spinner list-focus-canvas inspector-focus-canvas edit-selected panel-artwork panel-decals panel-image planning-clearances console-presets new-group group-layout duplicate-group duplicate-group-apply ungroup mount-edit mount-add-through mount-add-blind mount-add-through-slot mount-add-blind-slot mount-apply connect-pockets connect-apply panel-machining part-machining panel-pockets group-pocket panel-pocket-apply panel-pocket-remove plate-edit plate-clear plate-apply recess-edit recess-clear recess-apply underside-edit underside-clear underside-apply hardware-choose hardware-clear hardware-apply duplicate remove layout-apply',
  ],
  [
    HTMLDialogElement,
    'share-dialog group-duplicate-dialog mount-dialog connect-dialog panel-pocket-dialog plate-dialog recess-dialog underside-dialog hardware-dialog layout-dialog',
  ],
  [HTMLHeadingElement, 'share-heading'],
  [
    HTMLParagraphElement,
    'share-info share-message save-state export-state image-state group-empty duplicate-group-context duplicate-group-label-summary duplicate-group-feedback group-layout-hint mount-summary mount-context mount-feedback connect-units connect-feedback panel-pocket-units panel-pocket-feedback plate-summary plate-context plate-feedback recess-summary recess-context recess-feedback underside-summary underside-context underside-feedback part-group deck-notice hardware-current hardware-notes hardware-context hardware-evidence-note hardware-unresolved hardware-feedback legend-caption layout-context layout-description layout-reference layout-feedback status',
  ],
  [HTMLLabelElement, 'share-link-field legend-text-field layout-gap-label'],
  [
    HTMLInputElement,
    'share-link file design-title grid width depth thickness radius wood trim group-name duplicate-group-name duplicate-group-x duplicate-group-y duplicate-group-rename connect-radius panel-pocket-name panel-pocket-x panel-pocket-y panel-pocket-width panel-pocket-height panel-pocket-radius panel-pocket-depth plate-width plate-depth plate-offsetX plate-offsetY plate-angle plate-thickness recess-diameter recess-depth recess-x recess-y underside-width underside-depth underside-x underside-y underside-height part-name part-x part-y part-diameter part-hole part-color part-rim legend-text layout-horizontal layout-vertical layout-run-x layout-run-y layout-gap layout-outer-x layout-outer-y layout-thumb-x layout-thumb-y',
  ],
  [
    SVGSVGElement,
    'layout duplicate-group-preview mount-preview connect-preview panel-pocket-preview plate-preview recess-preview legend-preview layout-preview',
  ],
  [
    HTMLSpanElement,
    'member-count layout-reference-note layout-horizontal-caption layout-vertical-caption layout-run-x-caption layout-run-y-caption layout-gap-caption',
  ],
  [HTMLUListElement, 'duplicate-group-labels'],
  [HTMLAnchorElement, 'hardware-source layout-reference-link'],
  [HTMLDListElement, 'hardware-dimensions'],
] as const;
type Entry = (typeof registry)[number];
type Words<S extends string, Acc extends string = never> = S extends `${infer Head} ${infer Tail}`
  ? Words<Tail, Acc | Head>
  : Acc | S;
type ElementId = Words<Entry[1]>;
type ElementFor<K extends ElementId, E extends Entry = Entry> = E extends Entry
  ? K extends Words<E[1]>
    ? InstanceType<E[0]>
    : never
  : never;
type Elements = { [K in ElementId]: ElementFor<K> };
const elements = new Map<string, Element>();
for (const [type, ids] of registry)
  for (const id of ids.split(' ')) elements.set(id, requireElement(id, type));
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

// Keep custom title bars and scroll regions, such as the logo and the planner footer.
function frameDialog(dialog: HTMLDialogElement): void {
  let bar = dialog.querySelector(':scope > .dialog-titlebar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'dialog-titlebar';
    const title = dialog.querySelector('h1');
    if (!title) throw Error('Missing dialog title: ' + dialog.id);
    const labels = document.createElement('div');
    const eyebrow = title.previousElementSibling;
    if (eyebrow?.matches('.eyebrow')) labels.append(eyebrow);
    labels.append(title);
    bar.append(labels);
  }
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'dialog-close';
  close.setAttribute('aria-label', 'Close dialog');
  close.title = 'Close';
  const icon = el('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': true });
  icon.append(
    el('path', {
      d: 'M5 5l14 14M19 5 5 19',
      stroke: 'currentColor',
      'stroke-width': 2,
      'stroke-linecap': 'round',
    }),
  );
  close.append(icon);
  // Honor the same cancellation guards as Escape, including unsaved drafts.
  close.addEventListener('click', () => {
    if (typeof dialog.requestClose === 'function') dialog.requestClose();
    else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  });
  bar.append(close);
  if (!dialog.querySelector(':scope > .dialog-body')) {
    const body = document.createElement('div');
    body.className = 'dialog-body';
    body.append(...dialog.childNodes);
    dialog.append(body);
  }
  dialog.prepend(bar);
}

export function showDialog(dialog: HTMLDialogElement): void {
  if (!dialog.querySelector(':scope > .dialog-titlebar > .dialog-close')) frameDialog(dialog);
  dialog.showModal();
  const body = dialog.querySelector('.dialog-body');
  if (body) body.scrollTop = 0;
}

export function setDialogBusy(dialog: HTMLDialogElement, busy: boolean): void {
  dialog.querySelector('.dialog-close')?.toggleAttribute('disabled', busy);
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
// Display only. Keep the canonical value for editing, calculations and serialization.
export function readout(value: number, decimals = 3): string {
  const nearest = Number(value.toFixed(decimals));
  if (nearest === 0 && value !== 0) return String(Number(value.toPrecision(2)));
  return String(nearest);
}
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

export function loadStyles(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => reject(Error('Could not load ' + href));
    document.head.append(link);
  });
}
