import { purchaseStatus, type AssemblyStock } from './assembly-stock.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import { shellSchedule } from './construction-stock.mjs';
import { geometry } from './equipment-geometry.mjs';
import type { AssemblyStage, Guide } from './exploded-model.mjs';
import { button, node } from './legend-elements.mjs';

const tools: Record<AssemblyStage, string[]> = {
  sides: ['Marking pencil', 'Tape measure', 'Square', 'Calipers'],
  base: ['Square', 'Tape measure', 'Clamps', 'Matching driver'],
  supports: ['Clamps', 'Square', 'Depth gauge', 'Matching driver'],
  frame: ['Clamps', 'Square', 'Tape measure', 'Angle gauge'],
  equipment: ['Support blocks', 'Matching driver', 'Cable tags', 'Tape measure'],
  controls: ['Calipers', 'Matching driver', 'Connector tools', 'Continuity tester'],
  close: ['Cable tags', 'Fastener tray', 'Matching driver', 'Inspection light'],
};

type Materials = NonNullable<AssemblyStock>['list'];

// Budget contains project totals. A shared sheet or allowance can appear at several
// steps. Keep the original row intact, with no allocation by area or part count.
function ordersFor(
  c: Cabinet,
  stock: NonNullable<AssemblyStock>,
  stage: AssemblyStage,
  codes: Set<string>,
  materials: Materials,
  fittings: Set<string>,
  target?: string,
) {
  if (stock.purchases.scope === 'controller') return [];
  const ids = new Set(materials.map((r) => r.id));
  const items = new Set<string>();
  const shell = shellSchedule(c);
  for (const code of codes) {
    const index = Number(code) - 1;
    const row = shell[index];
    if (row)
      items.add('stock:' + (row.key === 'front' && index > 3 ? 'return-' + (index - 3) : row.key));
    if (/^A\d+$/.test(code)) {
      const part = c.accessories?.[Number(code.slice(1)) - 1];
      if (part) {
        items.add('accessory:' + part.id);
        items.add('fasteners:' + part.id);
      }
    }
  }
  for (const id of ids) items.add('shop:insert:' + id.replace(/-R\d+$/, ''));
  for (const code of fittings) items.add('shop:fitting:' + code);
  return stock.purchases.rows.filter(({ line }) => {
    const id = line.id;
    if (line.custom) return false;
    if (items.has(id)) return true;
    const shared = stock.sharedStock.get(id);
    if (shared) return shared.some((key) => ids.has(key));
    if (id === 'shop:excluded')
      return materials.some((r) => stock.excluded.has(r.id + ' · ' + r.name));
    if (id === 'hardware:shell') return stage !== 'controls' && stage !== 'equipment';
    if (id.startsWith('installation:'))
      return stage === (c.installation?.kind === 'pedestal' ? 'base' : 'controls');
    if (stage === 'sides') return id === 'trim:sides' || /^edge:(left|right):/.test(id);
    if (stage === 'frame') return id === 'finish:shell' || /^edge:(?!left:|right:)/.test(id);
    if (stage === 'equipment') {
      if (target === 'display')
        return /^(display:(?!marquee$).+|shop:part:V\d(?:-[A-Z])?|motion:.+)$/.test(id);
      if (target === 'marquee') return /^(display:marquee|shop:part:M\d)$/.test(id);
      if (target) return id === 'module:' + target || id === 'pcb:cabinet:' + target;
      return /^(display:|module:|motion:|pcb:cabinet:|electronics:(device|connector|cable):|shop:part:[VM])/.test(
        id,
      );
    }
    if (stage === 'controls') {
      if (
        /^(shop:(receiver|case):|shop:part:[DBC]|dock:|station:|stock:station$|stock:controller-(bottom|top)$)/.test(
          id,
        )
      )
        return true;
      if (id.startsWith('wiring:')) return !!(c.mount ?? c.source ?? c.players);
      return (
        !!(c.mount ?? c.source) &&
        /^(control:|board:|pcb:controller|modular:controller|(stock|finish|trim|walls|base|mounts|electronics):controller)/.test(
          id,
        )
      );
    }
    return false;
  });
}

export function stepKits(c: Cabinet, g: Guide, stock: AssemblyStock) {
  const shell = shellSchedule(c);
  const equipment = c.equipment ? geometry(c.equipment).parts : [];
  function make(stage: AssemblyStage, title: string, action: string, target?: string) {
    const step = g.steps.find((s) => s.stage === stage);
    const parts = (step?.parts ?? []).filter((p) => {
      if (!target) return true;
      if (target === 'display' && p.code.startsWith('T')) return true;
      const item = p.code.startsWith('E') && equipment[Number(p.code.slice(1)) - 1];
      return item && (item.owner === target || (target === 'display' && item.owner === 'cover'));
    });
    const codes = new Set(parts.map((p) => p.code));
    const materials =
      stock?.list.filter(
        (r) =>
          codes.has(r.code) ||
          (stage === 'controls' &&
            !r.code &&
            (r.group === 'Controllers' || r.group === 'Receiver')),
      ) ?? [];
    const fittings =
      stock?.fittings.filter((f) => {
        const pilot = /^Pilot (\d+)$/.exec(f.id);
        if (!pilot) return codes.has(f.id);
        const op = c.construction?.operations[Number(pilot[1]) - 1];
        if (!op) return false;
        // A shaped top may replace the deck with GT or P1 instead of a numbered face.
        const owner = stock.list[shell.findIndex((row) => row.key === op.panel)];
        return !!owner && codes.has(owner.code);
      }) ?? [];
    const orders = stock
      ? ordersFor(c, stock, stage, codes, materials, new Set(fittings.map((f) => f.id)), target)
      : [];
    const checks = [...(step?.checks ?? [])];
    if (target && !parts.length)
      checks.push(
        'Removal target has no matching placed geometry. Verify the component in Review.',
      );
    return { title, action, tools: tools[stage], parts, materials, fittings, orders, checks };
  }
  return {
    steps: g.steps.map((s) => make(s.stage, s.title, s.action)),
    service: g.servicePlan.map((s, i) =>
      make(s.stage, 'Service ' + (i + 1) + ' · ' + s.title, s.action, s.target),
    ),
  };
}

type Kits = ReturnType<typeof stepKits>;

// Only planning information goes into the portable cabinet guide. Keep private
// material sources, purchase history and workshop notes in the current session.
export function kitNotes(kits: Kits) {
  return kits.steps.map((k) => [
    'Suggested tools · ' + k.tools.join(', '),
    ...k.fittings.map(
      (f) => f.id + ' · ' + f.label + ' × ' + f.count + ' · confirm type and dimensions.',
    ),
  ]);
}

export function kitView(
  root: HTMLElement,
  kits: Kits,
  stock: AssemblyStock,
  changeStep: (i: number) => void,
  locate: (code: string) => void,
  openOrder: (id: string) => void,
  showStep: () => void,
) {
  const picker = node('select'),
    content = node('div', 'ak-content');
  const heading = node('h2', '', 'Tools & materials');
  const label = node('label', '', 'Assembly or service step');
  picker.id = 'assembly-kit-step';
  label.append(picker);
  const entries = [...kits.steps, ...kits.service];
  const count = kits.steps.length;
  for (const [i, entry] of entries.entries())
    picker.add(new Option(i < count ? i + 1 + ' · ' + entry.title : entry.title, String(i)));
  const previous = button('Previous step', () => choose(picker.selectedIndex - 1));
  const next = button('Next step', () => choose(picker.selectedIndex + 1), 'primary');
  const bar = node('div', 'ak-bar');
  const position = node('span', 'am-meta');
  position.setAttribute('role', 'status');
  bar.append(previous, position, next);

  function draw(i: number) {
    const kit = entries[i];
    if (!kit) return;
    picker.selectedIndex = i;
    const focus = document.activeElement;
    previous.disabled = i === 0;
    next.disabled = i === entries.length - 1;
    if (focus === previous && previous.disabled) next.focus();
    if (focus === next && next.disabled) previous.focus();
    const service = i >= count;
    position.textContent = service
      ? 'Service ' + (i - count + 1) + ' of ' + kits.service.length
      : 'Assembly ' + (i + 1) + ' of ' + count;
    const lead = node('div', 'ak-lead'),
      kitTools = node('ul', 'ak-tools');
    kitTools.append(...kit.tools.map((t) => node('li', '', t)));
    lead.append(
      node('h3', '', kit.title),
      node('p', '', kit.action),
      node('strong', '', 'Suggested tools'),
      kitTools,
    );
    if (!service) lead.append(button('View guided step', showStep));
    const scope = node('div', 'ak-review');
    if (stock) {
      scope.append(
        node(
          'strong',
          '',
          stock.revision
            ? 'Workshop ' + stock.revision.slice(0, 12)
            : 'Example layout · no matching workshop saved',
        ),
        node('p', '', stock.gates.materials + ' · ' + stock.gates.construction),
      );
      function review(title: string, lines: string[]) {
        if (!lines.length) return;
        const checks = node('details');
        const list = node('ul');
        list.append(...lines.map((text) => node('li', '', text)));
        checks.append(node('summary', '', title + ' · ' + lines.length), list);
        scope.append(checks);
      }
      review('Step checks', kit.checks);
      review('Workshop checks', [...new Set([...stock.gates.missing, ...stock.issues])]);
    } else
      scope.append(
        node('strong', '', 'Workshop unavailable. Stock and purchasing quantities withheld.'),
        ...kit.checks.map((s) => node('p', '', s)),
      );
    const top = node('div', 'ak-top');
    top.append(lead, scope);
    content.replaceChildren(top);
    function group(name: string) {
      const list = node('ul', 'ak-grid');
      content.append(node('h3', '', name), list);
      return list;
    }
    if (kit.parts.length) {
      const parts = group('Parts and references');
      for (const p of kit.parts) {
        const li = node('li');
        li.dataset['kitPart'] = p.code;
        li.append(
          node('strong', '', p.code + ' · ' + p.name),
          node(
            'span',
            '',
            (p.reference ? 'Reference only · ' : !p.faces.length ? 'Position unknown · ' : '') +
              p.detail,
          ),
          button('Inspect ' + p.code, () => locate(p.code)),
        );
        parts.append(li);
      }
    } else
      content.append(
        node('p', '', 'No placed parts for this step. Check the dimensions and service plan.'),
      );
    if (!stock) return;
    if (kit.materials.length) {
      const rows = group('Workshop stock');
      for (const r of kit.materials) {
        const li = node('li');
        li.dataset['kitStock'] = r.id;
        li.append(
          node('strong', '', r.id + ' · ' + r.name),
          node('span', '', r.status),
          node('span', '', r.detail),
        );
        rows.append(li);
      }
    }
    if (kit.fittings.length) {
      const rows = group('Fittings');
      for (const f of kit.fittings) {
        const li = node('li');
        li.append(
          node('strong', '', f.id + ' · ' + f.label + ' × ' + f.count),
          node('span', '', f.note),
        );
        rows.append(li);
      }
    }
    content.append(
      node('h3', '', 'Budget · ' + stock.purchases.scope),
      node(
        'p',
        '',
        'Whole-project quantities in this scope. Shared rows repeat across steps. Count each once. Check other purchases in Stock & BOM.',
      ),
    );
    if (!kit.orders.length)
      content.append(
        node(
          'p',
          '',
          'No linked purchases in this scope. Confirm supplies and fasteners separately.',
        ),
      );
    else {
      const list = node('ul', 'ak-grid');
      for (const row of kit.orders) {
        const li = node('li');
        li.dataset['kitOrder'] = row.line.id;
        const b = button('Show in BOM', () => openOrder(row.line.id));
        b.setAttribute('aria-label', 'Show in BOM · ' + row.line.name);
        li.append(
          node('strong', '', row.line.name),
          node('span', '', purchaseStatus(row)),
          node('span', '', row.line.source),
          b,
        );
        list.append(li);
      }
      content.append(list);
    }
  }
  function choose(i: number) {
    if (i < 0 || i >= entries.length) return;
    changeStep(i);
    draw(i);
  }
  picker.onchange = () => choose(picker.selectedIndex);
  root.append(heading, label, bar, content);
  return { draw, service: () => choose(count) };
}
