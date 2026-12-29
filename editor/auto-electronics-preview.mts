import { decimalInput, labeledField, readDecimal } from './desktop-dom.mjs';
import { errorMessage } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import type { Wiring } from './wire-model.mjs';
import type { Electronics } from './electronics-model.mjs';
import { bar, button, node } from './electronics-fields.mjs';
import { endpoint } from './electronics-guide.mjs';
import { routeInfo, routeScene, routeSvg } from './electronics-routes.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import { autoElectronics } from './auto-electronics.mjs';

export function autoElectronicsPreview(
  c: Cabinet,
  current: Electronics,
  wiring: Wiring | undefined,
  unit: Unit,
  commit: (plan: Electronics, id: string) => void,
  cancel: () => void,
) {
  const preview = node('section', '', 'auto-preview');
  const title = node('h2', 'Review auto wiring');
  title.tabIndex = -1;
  const loop = decimalInput(node('input', '', 'auto-loop'));
  loop.min = '0';
  loop.placeholder = 'Unknown';
  const summary = node('p', '', 'auto-summary');
  summary.role = 'status';
  const changes = node('div', '', 'detail');
  const scene = routeScene(c);
  const measurement = measurements(unit).length;
  const cancelButton = button('Cancel', cancel, 'auto-cancel');
  const apply = button(
    'Apply proposals',
    () => {
      if (proposed && first) commit(proposed, first);
    },
    'auto-apply',
  );
  apply.className = 'primary';
  preview.append(
    title,
    node(
      'p',
      'Propose missing USB, lighting, audio and documented power connections up to 24 V. Check voltage type, polarity, plugs, channels and ratings on the hardware. Mains and protection stay manual.',
    ),
    labeledField('Service loop per routed cable (' + unit + ')', loop),
    node(
      'p',
      'Leave blank for unknown or enter 0 for no extra cable. Existing waypoints, loops and measured cuts stay unchanged. Undo the whole edit in Cabinet.',
    ),
    summary,
    changes,
    bar(apply, cancelButton),
  );
  let proposed: Electronics | undefined;
  let first: string | undefined;

  function update() {
    apply.disabled = true;
    proposed = undefined;
    changes.replaceChildren();
    const slack = readDecimal(loop, null, '', unit === 'mm' ? 25.4 : 1);
    if (
      slack === undefined ||
      (slack !== null && (!Number.isFinite(slack) || slack < 0 || slack > 100000))
    ) {
      loop.setAttribute('aria-invalid', 'true');
      summary.textContent =
        'Enter a service loop from 0 to ' + measurement(100000) + ' or leave it blank.';
      return;
    }
    loop.removeAttribute('aria-invalid');
    try {
      const { plan, added, routed, held } = autoElectronics(c, current, wiring, slack);
      const all = [...added, ...routed];
      const devices = plan.devices.length - current.devices.length;
      summary.textContent =
        (devices ? 'New encoders · ' + devices + ' / ' : '') +
        'New connections · ' +
        added.length +
        ' / Updated routes · ' +
        routed.length +
        ' / For review · ' +
        held.length;
      if (all.length) {
        changes.append(
          node('h3', 'Proposed changes'),
          node(
            'p',
            'Centerlines use entered ports or part origins. Verify openings, bends, clearance and removal travel. Estimates are not measured cuts.',
          ),
        );
        const list = node('ul');
        list.className = 'el-notes';
        for (const lead of all) {
          const row = node('li');
          const { distance, estimate } = routeInfo(c, plan, lead, scene);
          const description =
            endpoint(plan, lead.from, lead.fromPort) + ' → ' + endpoint(plan, lead.to, lead.toPort);
          row.append(
            node('strong', (added.includes(lead) ? 'Add · ' : 'Route · ') + lead.label),
            node('p', description),
            node('p', 'Bends · ' + lead.points.length + ' / Estimate · ' + measurement(estimate)),
          );
          if (distance) {
            const diagram = node('div');
            diagram.hidden = true;
            const show = button('Show route', () => {
              if (!diagram.firstChild)
                diagram.append(
                  new DOMParser().parseFromString(routeSvg(c, plan, lead, scene), 'image/svg+xml')
                    .documentElement,
                );
              diagram.hidden = !diagram.hidden;
              show.textContent = diagram.hidden ? 'Show route' : 'Hide route';
              show.setAttribute('aria-expanded', String(!diagram.hidden));
            });
            show.setAttribute('aria-expanded', 'false');
            row.append(show, diagram);
          }
          list.append(row);
        }
        changes.append(list);
      } else
        changes.append(
          node(
            'p',
            'No changes to apply. Check device roles and evidence, or enter a loop for an unmeasured route.',
          ),
        );
      if (held.length) {
        const issues = node('ul');
        issues.className = 'el-notes';
        for (const note of held) issues.append(node('li', note));
        changes.append(node('h3', 'Needs manual review'), issues);
      }
      proposed = plan;
      first = all[0]?.id;
      apply.disabled = !first;
    } catch (err) {
      summary.textContent = errorMessage(err);
    }
  }
  loop.oninput = update;
  update();
  return preview;
}
