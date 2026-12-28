import {
  blankForm,
  validateForm,
  supportFields,
  supportKeys,
  type SupportKey,
} from './form-model.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { readout, shown, units } from './dom.mjs';
import type { Cabinet } from './cabinet-model.mjs';
import {
  validateInstallation,
  applicableSupport,
  wallMounted,
  supportPrompt,
} from './series-model.mjs';
import { familyChecks, settings } from './series-fit.mjs';

// Preserve the plan's original measurements behind a keyboard and touch disclosure.
export function checkItem(message: string) {
  const item = document.createElement('li');
  const compact = message.replace(
    /-?\d+\.\d{5,}(?= (?:in|mm)\b)/gu,
    (raw) => '≈' + readout(Number(raw), 4),
  );
  if (compact === message) item.textContent = message;
  else {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = compact;
    details.append(summary, 'Full precision · ' + message);
    item.append(details);
  }
  return item;
}

export function familyEditor(
  size: HTMLElement,
  h: { commit: (doc: Cabinet) => void; say: (m: string, problem?: boolean) => void },
) {
  const box = document.createElement('details'),
    title = document.createElement('summary');
  box.id = 'cab-family';
  const grid = fieldGrid(),
    checks = document.createElement('ul');
  checks.id = 'cab-family-checks';
  box.append(title, grid, checks);
  size.prepend(box);
  const inputs = new Map<string, HTMLInputElement>();
  let latest: Cabinet | undefined;
  return function render(c: Cabinet) {
    const i = c.installation;
    const rows = familyChecks(c, units());
    if (latest?.id !== c.id) box.open = false;
    if (i?.kind !== latest?.installation?.kind) {
      grid.replaceChildren();
      inputs.clear();
    }
    latest = c;
    box.hidden = !rows.length && !i;
    grid.hidden = !i;
    title.textContent = 'Family details' + (i ? ' · ' + units() : '');
    if (i)
      for (const { key, label, value, count } of settings(i)) {
        let field = inputs.get(key);
        if (!field) {
          const input = decimalInput();
          input.id = 'cab-family-' + key;
          input.min = count ? '1' : '0';
          if (count) {
            input.step = '1';
            input.max = '64';
            input.inputMode = 'numeric';
          }
          input.onchange = () => {
            if (!latest?.installation) return;
            const prior = settings(latest.installation).find((r) => r.key === key);
            if (!prior) return;
            const n = count
              ? readDecimal(input, prior.value, String(prior.value), 1)
              : readDecimal(input, prior.value);
            if (n === prior.value) return;
            try {
              const installation = validateInstallation({ ...latest.installation, [key]: n });
              const next = { ...latest, installation };
              if (next.form && installation.kind === 'wall' && key === 'standoff')
                next.form = { ...next.form, backClearance: installation.standoff };
              h.commit(next);
            } catch (error) {
              h.say(
                error instanceof Error ? error.message : 'Check installation dimensions.',
                true,
              );
              render(latest);
            }
          };
          inputs.set(key, input);
          grid.append(labeledField(label, input));
          field = input;
        }
        field.value = count ? String(value) : shown(value);
      }
    checks.replaceChildren(...rows.map(checkItem));
  };
}

export function supportGrid(h: Parameters<typeof familyEditor>[1]) {
  let latest: Cabinet | undefined;
  const grid = fieldGrid();
  const fields = new Map<SupportKey, HTMLInputElement>();
  for (const key of supportKeys) {
    const input = decimalInput();
    input.id = 'cab-form-' + key;
    input.placeholder = 'Unknown';
    if (key !== 'overhang') input.min = '0';
    input.onchange = () => {
      if (!latest) return;
      const form = latest.form ?? blankForm('upright');
      const n = readDecimal(input, form[key]);
      if (n === form[key]) return;
      try {
        if (key === 'backClearance' && latest.installation?.kind === 'wall' && n === null)
          throw Error('Enter the wall gap.');
        if (n === undefined) throw Error('Enter a measurement or leave it blank.');
        h.commit({
          ...latest,
          schemaVersion: latest.schemaVersion >= 7 ? latest.schemaVersion : 7,
          form: validateForm({ ...form, [key]: n }),
          ...(key === 'backClearance' && latest.installation?.kind === 'wall' && n !== null
            ? { installation: { ...latest.installation, standoff: n } }
            : {}),
        });
      } catch (e) {
        h.say(e instanceof Error ? e.message : 'Check dimensions.', true);
        fill(latest);
      }
    };
    fields.set(key, input);
    grid.append(labeledField(supportFields[key], input));
  }

  const hint = document.createElement('p');
  function fill(c: Cabinet) {
    hint.textContent = wallMounted(c)
      ? supportPrompt(c) +
        ' Measure the shell base above the floor.' +
        (c.installation?.kind === 'wall'
          ? ' Rear clearance tracks the wall gap in Family details.'
          : ' Enter the gap behind the shell.')
      : c.installation?.kind === 'pedestal'
        ? 'Enter the pedestal height, bearing width and depth. Compare the two halves in Family details.'
        : c.form?.kind === 'bartop' || c.form?.kind === 'case'
          ? 'Measure the support from the floor. Enter the centered bearing area, then the full usable tabletop. Front overhang runs from its front support edge to the base. A negative value sets the base back.'
          : 'Measure the shell support from the floor. Use zero for a floor-standing base. Loaded feet and casters add lift separately.';

    latest = c;
    const f = c.form ?? blankForm('upright');
    for (const [key, input] of fields) {
      const v = f[key];
      input.value = v === null ? '' : shown(v);
      const holder = input.parentElement;
      if (holder) {
        holder.hidden = !applicableSupport(c, key);
        if (key === 'supportHeight' && holder.firstChild instanceof Text)
          holder.firstChild.data = wallMounted(c) ? 'Base above floor' : supportFields[key];
      }
    }
  }
  return { grid, fill, hint };
}
