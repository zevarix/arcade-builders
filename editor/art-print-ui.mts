import { choiceField, decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { el, errorMessage, shown, units } from './dom.mjs';
import { download } from './downloads.mjs';
import { facePrint, printSettings, type FacePrint, type PrintSettings } from './art-print.mjs';
import { preflight, printPackage, type PrintJob } from './art-print-package.mjs';
import type { PrintPage } from './art-print-layout.mjs';

interface PrintContext extends PrintJob {
  selected: string;
  change: (settings: PrintSettings) => void;
  busy: (state: boolean) => void;
  message: (text: string, problem?: boolean) => void;
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', className = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}
function press(title: string, id: string, run: () => void) {
  const b = node('button', title);
  b.type = 'button';
  b.id = 'art-print-' + id;
  b.onclick = run;
  return b;
}
function measure(value: number) {
  return shown(value) + ' ' + units();
}
function switchField(key: string, title: string, value: boolean, change: (next: boolean) => void) {
  return choiceField(
    'art-print-' + key,
    title,
    [
      ['yes', 'Yes'],
      ['no', 'No'],
    ],
    value ? 'yes' : 'no',
    (v) => change(v === 'yes'),
  );
}
function numberField(
  ctx: PrintContext,
  key: string,
  title: string,
  value: number,
  change: (next: number) => void,
) {
  const input = decimalInput(),
    raw = key === 'ppi';
  input.id = 'art-print-' + key;
  const display = raw ? String(value) : shown(value);
  input.value = display;
  input.onchange = () => {
    const next = raw ? readDecimal(input, value, display, 1) : readDecimal(input, value, display);
    input.value = display;
    if (next === null || next === undefined) ctx.message('Enter a number for ' + title + '.', true);
    else if (next !== value) change(next);
  };
  return labeledField(title, input);
}

// Keep the creative arrangement in the main viewport. This small stock map
// and its text list both show rotations and the selected face.
function stockMap(ctx: PrintContext, pages: PrintPage[]) {
  let index = 0;
  const box = node('div'),
    drawing = node('div');
  const previous = press('Previous', 'previous', () => show(index - 1));
  const next = press('Next', 'next', () => show(index + 1));
  const controls = node('div', '', 'actions');
  if (pages.length > 1) controls.append(previous, next);
  box.append(drawing, controls);
  function show(i: number) {
    const page = pages[i];
    if (!page) return;
    index = i;
    previous.disabled = i === 0;
    next.disabled = i === pages.length - 1;
    const title = node(
      'p',
      'Page ' +
        (i + 1) +
        ' of ' +
        pages.length +
        ' · ' +
        measure(page.width) +
        ' × ' +
        measure(page.height),
      'group-hint',
    );
    title.role = 'status';
    const diagram = el('svg', {
      width: '100%',
      height: 136,
      viewBox: '0 0 ' + page.width + ' ' + page.height,
      'aria-hidden': true,
    });
    diagram.append(
      el('rect', {
        width: page.width,
        height: page.height,
        fill: 'var(--ground)',
        stroke: 'var(--ink-3)',
        'vector-effect': 'non-scaling-stroke',
      }),
    );
    const names = node('ol', '', 'group-hint');
    names.style.listStylePosition = 'inside';
    for (const [j, p] of page.pieces.entries()) {
      const selected = p.id === ctx.selected;
      diagram.append(
        el('rect', {
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.height,
          fill: selected ? 'var(--detail)' : 'var(--ink-3)',
          'fill-opacity': selected ? 0.32 : 0.16,
          stroke: selected ? 'var(--detail)' : 'var(--ink-2)',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
      diagram.append(
        el(
          'text',
          {
            x: p.x + p.width / 2,
            y: p.y + p.height / 2,
            'dominant-baseline': 'middle',
            'text-anchor': 'middle',
            'font-size': Math.min(
              p.width * 0.4,
              p.height * 0.6,
              Math.max(page.width, page.height) * 0.08,
            ),
            fill: 'var(--ink)',
          },
          String(j + 1),
        ),
      );
      const faceObj = ctx.faces.find((f) => f.id === p.id);
      const name = faceObj?.name ?? p.id;
      const tileInfo =
        ctx.artwork.print.mode === 'tile'
          ? ' · ' +
            (p.tileRow && p.tileCol ? 'Row ' + p.tileRow + ' Col ' + p.tileCol + ' · ' : '') +
            'Offset ' +
            measure(p.offsetX) +
            ', ' +
            measure(p.offsetY)
          : '';
      names.append(node('li', name + (p.rotated ? ' · 90° clockwise' : '') + tileInfo));
    }
    drawing.replaceChildren(title, diagram, names);
  }
  show(0);
  return box;
}

export function printInspector(host: HTMLElement, ctx: PrintContext) {
  const settings = ctx.artwork.print;
  function update(values: Partial<PrintSettings>) {
    try {
      ctx.change(printSettings({ ...settings, ...values }));
    } catch (reason) {
      ctx.message(errorMessage(reason), true);
    }
  }
  const stock = (key: 'width' | 'height' | 'margin' | 'gap' | 'ppi', name: string) =>
    numberField(ctx, key, name, settings[key], (value) => update({ [key]: value }));
  const mode = choiceField(
    'art-print-mode',
    'Layout',
    [
      ['roll', 'Roll'],
      ['sheet', 'Sheets'],
      ['tile', 'Tiles'],
    ] as const,
    settings.mode,
    (value) => update({ mode: value }),
  );
  const material = fieldGrid(mode, stock('width', 'Stock width'));
  if (settings.mode !== 'roll') material.append(stock('height', 'Stock height'));
  material.append(
    stock('margin', 'Margin'),
    stock('gap', settings.mode === 'tile' ? 'Tile overlap' : 'Spacing'),
    stock('ppi', 'Minimum ppi'),
    switchField('rotate', 'Allow 90° turns', settings.rotate, (rotate) => update({ rotate })),
    switchField('panels-only', 'Panel files only', settings.panelsOnly, (panelsOnly) =>
      update({ panelsOnly }),
    ),
  );
  host.replaceChildren(
    node('h2', 'Print package'),
    node(
      'p',
      'Sizes in ' + units() + '. Use the printable margin and resolution supplied by your printer.',
      'lead',
    ),
    material,
  );
  if (settings.mode === 'tile') {
    const paper = node('div', '', 'actions');
    paper.append(
      press('US Letter', 'letter', () => update({ width: 8.5, height: 11 })),
      press('A4', 'a4', () => update({ width: 210 / 25.4, height: 297 / 25.4 })),
    );
    host.append(paper);
  }
  const selected = ctx.faces.find((f) => f.id === ctx.selected);
  if (selected) {
    const options = facePrint(settings, selected.id);
    const patch = (value: Partial<FacePrint>) =>
      update({ faces: { ...settings.faces, [selected.id]: { ...options, ...value } } });
    const edge = (key: 'bleed' | 'wrap' | 'safe', title: string) =>
      numberField(ctx, key, title, options[key], (v) => patch({ [key]: v }));
    host.append(
      node('h3', selected.name, 'sub'),
      fieldGrid(
        edge('bleed', 'Bleed'),
        edge('wrap', 'Wrap'),
        edge('safe', 'Safe inset'),
        switchField('cuts', 'Cut file', options.cuts, (cuts) => patch({ cuts })),
        ...(settings.rotate
          ? [switchField('turn', 'Turn this face', options.rotate, (rotate) => patch({ rotate }))]
          : []),
      ),
    );
  }
  host.append(node('h3', 'Material and checks', 'sub'));
  const exportButton = press('Download print ZIP', 'export', () => {
    async function run() {
      exportButton.disabled = true;
      ctx.busy(true);
      try {
        const archive = await printPackage(ctx);
        download(archive, 'application/zip', 'artwork-print.zip');
        ctx.message('Print package ready. Check the scale before ordering.');
      } catch (reason) {
        ctx.message(errorMessage(reason), true);
      } finally {
        exportButton.disabled = false;
        ctx.busy(false);
      }
    }
    void run();
  });
  try {
    const { pages, quantities, warnings, errors, panels } = preflight(ctx);
    const count = quantities.sheetCount;
    const quantity = count
      ? count + (count === 1 ? ' sheet' : ' sheets')
      : measure(quantities.rollLengthIn ?? 0) + ' of roll';
    host.append(
      node(
        'p',
        quantity + ' · ' + quantities.wastePercent.toFixed(1) + '% estimated waste',
        'group-hint',
      ),
      stockMap(ctx, pages),
    );
    const panel = panels.find((p) => p.id === ctx.selected);
    if (panel)
      host.append(
        node(
          'p',
          panel.name +
            ' with bleed and wrap · ' +
            measure(panel.width) +
            ' × ' +
            measure(panel.height) +
            (panel.images.length
              ? ' · ' + panel.images.map((i) => Math.floor(i.ppi) + ' ppi').join(', ')
              : ''),
          'group-hint',
        ),
      );
    if (warnings.length) {
      const review = node('details');
      const list = node('ul');
      list.style.overflowWrap = 'anywhere';
      for (const warning of warnings) list.append(node('li', warning));
      review.append(
        node(
          'summary',
          'Review ' + warnings.length + ' print warning' + (warnings.length === 1 ? '' : 's'),
        ),
        list,
      );
      host.append(review);
    }
    for (const error of errors) host.append(node('p', error, 'problem'));
    exportButton.disabled = errors.length > 0;
  } catch (reason) {
    host.append(node('p', errorMessage(reason), 'problem'));
    exportButton.disabled = true;
  }
  host.append(
    node(
      'p',
      'The proof is scaled. Print SVGs at 100% and measure the scale check. Cut files describe artwork trim and measured openings only. Original images may contain private metadata.',
      'group-hint',
    ),
    exportButton,
  );
}
