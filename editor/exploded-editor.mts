import type { Design } from '../model.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Unit } from './plan-document.mjs';
import { $, loadStyles, showDialog } from './dom.mjs';
import { download } from './downloads.mjs';
import { node, button } from './legend-elements.mjs';
import { cabinetSnapshot } from './sheet-plan.mjs';
import { guideNote, guidePage } from './exploded-view.mjs';
import { emptyArtwork, type ArtProject } from './art-model.mjs';
import { catalog } from './build-parts.mjs';
import { assemblyPanelCodes } from './assembly-trace-model.mjs';
import { stepKits, kitNotes, kitView } from './assembly-kit.mjs';
import { assemblyMotion } from './assembly-motion.mjs';
import { assemblyStock, stockView } from './assembly-stock.mjs';

const views = {
  exploded: 'Exploded',
  steps: 'Guided assembly',
  kit: 'Tools & materials',
  wiring: 'Wiring harness',
  inspect: '3D routes',
  usb: 'USB & devices',
  labels: 'Wire labels',
  stock: 'Stock & BOM',
} as const;
type View = keyof typeof views;
let styles: Promise<void[]> | undefined;
function pane(name: string) {
  const root = node('div');
  root.id = 'assembly-' + name;
  root.hidden = true;
  return root;
}

export async function openExploded(
  c: Cabinet,
  unit: Unit,
  trigger: HTMLButtonElement,
  design: Design,
  existing?: ArtProject,
) {
  styles ??= Promise.all(
    [
      'assembly',
      'assembly-motion',
      'assembly-trace',
      'assembly-usb',
      'assembly-fasteners',
      'assembly-workshop',
      'assembly-inspect',
      'assembly-labels',
    ].map((name) => loadStyles('./' + name + '.css')),
  ).catch((e: unknown) => {
    styles = undefined;
    throw e;
  });
  const [{ doc, digest }] = await Promise.all([cabinetSnapshot(c), styles]);
  // Bring the current unsaved design and cabinet into the same project view.
  // Resolve workshop evidence independently by digest, even on a changed cabinet.
  const prior = existing?.cabinet?.id === doc.id ? existing : undefined;
  const project: ArtProject = {
    version: 1,
    design,
    cabinet: doc,
    artwork: prior?.artwork ?? emptyArtwork(),
    ...(prior?.wiring ? { wiring: prior.wiring } : {}),
    ...(prior?.budget ? { budget: prior.budget } : {}),
    ...(prior?.records ? { records: prior.records } : {}),
  };
  const { drawing: g, parts } = catalog(project, unit);
  const stock = await assemblyStock(project, doc, digest, unit, parts);
  if (document.getElementById('assembly-guide') || !trigger.isConnected) return;
  const codes = assemblyPanelCodes(doc);
  const dialog = node('dialog'),
    title = node('h1', '', 'Assembly Studio'),
    body = node('div', 'dialog-body');
  dialog.id = 'assembly-guide';
  title.id = 'assembly-guide-title';
  dialog.setAttribute('aria-labelledby', title.id);
  const nav = node('div', 'assembly-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', 'Assembly views');
  const main = pane('motion'),
    kit = pane('kit'),
    inspect = pane('inspect'),
    labels = pane('labels'),
    wiring = pane('wiring'),
    usb = pane('usb'),
    materials = pane('stock');
  const buttons = new Map<View, HTMLButtonElement>();
  const roots = {
    exploded: main,
    steps: main,
    kit,
    wiring,
    inspect,
    labels,
    usb,
    stock: materials,
  };
  for (const key of [
    'exploded',
    'steps',
    'kit',
    'wiring',
    'inspect',
    'usb',
    'labels',
    'stock',
  ] as const) {
    const b = button(views[key], () => navigate(key));
    b.id = 'assembly-tab-' + key;
    b.setAttribute('aria-controls', roots[key].id);
    buttons.set(key, b);
    nav.append(b);
  }
  nav.onkeydown = (e) => {
    const list = [...buttons.values()];
    const i = list.findIndex((b) => b === e.target);
    if (i < 0) return;
    const next =
      e.key === 'ArrowRight'
        ? i + 1
        : e.key === 'ArrowLeft'
          ? i - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? list.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    list[(next + list.length) % list.length]?.focus();
  };
  let selected = '',
    lastWire = '',
    contact = '',
    harnessPart = '',
    stepIndex = 0;
  const kits = stepKits(doc, g, stock);
  const motion = assemblyMotion(
    g,
    main,
    (code) => {
      selected = code;
    },
    {
      parts,
      cabinet: doc,
      screws: stock?.screws,
      onStep: (i) => {
        stepIndex = i;
      },
      guided: () => navigate('steps', true),
      wire: () => navigate('wiring', true),
      stock: () => navigate('stock', true),
      hasWire: (code) =>
        !!code &&
        codes.some((p) => p.panelCode === code || p.caseCode === code || p.controlCodes.has(code)),
      hasStock: (code) => !!code && !!stock?.list.some((row) => row.code === code),
      stockNote: (code) => stock?.list.find((row) => row.code === code)?.status,
    },
  );
  selected = motion.selected();
  function locate(code: string) {
    if (!code) return;
    selected = code;
    navigate('exploded', true);
  }
  const tools = kitView(
    kit,
    kits,
    stock,
    (i) => {
      stepIndex = i;
      if (i < g.steps.length) motion.step(i);
    },
    locate,
    (id) => navigate('stock', true, id),
    () => navigate('steps', true),
  );
  const service = node('details');
  service.append(
    node('summary', '', 'Service and reassembly'),
    ...g.service.map((line) => node('p', '', line)),
    button('Review service tools', () => {
      navigate('kit', true);
      tools.service();
    }),
  );
  main.append(
    service,
    node('p', 'assembly-note', guideNote),
    button(
      'Save printable guide',
      () =>
        download(
          guidePage(g, doc.label, digest, kitNotes(kits)),
          'text/html',
          'assembly-guide.html',
        ),
      'primary',
    ),
  );
  interface PartView {
    focusPart: (code: string, contact?: string, wholePart?: boolean) => void;
  }
  let trace: Promise<PartView> | undefined, devices: Promise<void> | undefined;
  const failure = (root: HTMLElement) => {
    const note = node('p', '', 'Could not load this view. Switch views to retry.');
    note.setAttribute('role', 'alert');
    root.replaceChildren(note);
  };
  const extras = new Map<HTMLElement, Promise<PartView>>();
  function navigate(view: View, focus = false, orderId?: string) {
    motion.pause();
    for (const [key, b] of buttons) b.setAttribute('aria-pressed', String(view === key));
    for (const root of Object.values(roots)) root.hidden = roots[view] !== root;
    if (view === 'exploded' || view === 'steps') {
      if (selected && selected !== motion.selected()) motion.select(selected);
      motion.mode(view === 'steps');
    }
    if (view === 'stock') stockView(stock, materials, selected, locate, orderId);
    if (view === 'kit') {
      if (selected && selected !== motion.selected()) motion.select(selected);
      tools.draw(stepIndex);
    }
    if (view === 'inspect' || view === 'labels') {
      const root = roots[view];
      let loading = extras.get(root);
      if (!loading) {
        root.textContent = 'Loading…';
        const load =
          view === 'inspect'
            ? import('./assembly-inspect.mjs').then((m) => m.assemblyInspect)
            : import('./assembly-labels.mjs').then((m) => m.assemblyLabels);
        loading = load.then((render) => {
          root.replaceChildren();
          return render(project, unit, root, locate, (code, target, wholePart) => {
            selected = code;
            contact = target ?? '';
            harnessPart = wholePart ? code : '';
            lastWire = '';
          });
        });
        extras.set(root, loading);
      }
      void loading
        .then((v) => {
          if (!root.hidden && selected) v.focusPart(selected, contact, selected === harnessPart);
        })
        .catch(() => {
          extras.delete(root);
          failure(root);
        });
    }
    if (view === 'wiring') {
      harnessPart = '';
      if (!trace) {
        wiring.textContent = 'Loading harness…';
        trace = import('./assembly-trace.mjs').then(({ assemblyTrace }) => {
          wiring.replaceChildren();
          return assemblyTrace(
            doc,
            unit,
            wiring,
            (code) => {
              lastWire = code;
              harnessPart = code;
              locate(code);
            },
            project.wiring,
            (group, lead) => {
              const part = [...group.controlCodes].find(([, id]) => id === lead.target.part)?.[0];
              const code =
                part ?? (selected && group.caseCode === selected ? selected : group.panelCode);
              if (code) {
                selected = code;
                contact = lead.target.id;
                lastWire = code;
              }
            },
          );
        });
      }
      void trace
        .then((t) => {
          if (!wiring.hidden && selected && selected !== lastWire) {
            t.focusPart(selected, contact);
            lastWire = selected;
          }
        })
        .catch(() => {
          trace = undefined;
          failure(wiring);
        });
    }
    if (view === 'usb') {
      if (!devices) {
        usb.textContent = 'Loading devices…';
        devices = import('./assembly-usb.mjs')
          .then(({ assemblyUsb }) => {
            usb.replaceChildren();
            assemblyUsb(doc, unit, usb, project.wiring);
          })
          .catch(() => {
            devices = undefined;
            failure(usb);
          });
      }
      void devices.then(() => {
        const panel =
          selected && codes.find((g) => g.panelCode === selected || g.caseCode === selected)?.id;
        for (const card of usb.querySelectorAll<HTMLElement>('[data-usb-panel]')) {
          if (panel && card.dataset['usbPanel'] === panel)
            card.setAttribute('aria-current', 'true');
          else card.removeAttribute('aria-current');
        }
      });
    }
    body.scrollTop = 0;
    if (focus) buttons.get(view)?.focus();
  }
  body.append(
    node('div', 'assembly-id', doc.label + ' · ' + digest.slice(0, 12) + ' · Shell ' + g.outside),
    main,
    kit,
    inspect,
    labels,
    wiring,
    usb,
    materials,
  );
  dialog.append(title, nav, body);
  dialog.addEventListener(
    'close',
    () => {
      motion.dispose();
      dialog.remove();
      trigger.focus();
    },
    { once: true },
  );
  $('workspace').append(dialog);
  navigate('exploded');
  showDialog(dialog);
  // Native modal dialogs cannot themselves be fullscreen elements. Use the
  // whole visual viewport, including on tablets without the Fullscreen API.
  const workshop = button('Full screen', () => expand(!dialog.classList.contains('aw-full')));
  workshop.id = 'assembly-fullscreen';
  workshop.setAttribute('aria-pressed', 'false');
  dialog.querySelector('.dialog-close')?.before(workshop);
  function expand(full: boolean) {
    dialog.classList.toggle('aw-full', full);
    workshop.textContent = full ? 'Exit full screen' : 'Full screen';
    workshop.setAttribute('aria-pressed', String(full));
    workshop.focus();
    // A short landscape viewport scrolls the outer dialog, including its title.
    if (dialog.scrollTop) dialog.scrollTop = 0;
  }
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.classList.contains('aw-full') && !e.defaultPrevented) {
      e.preventDefault();
      expand(false);
    }
  });
}
