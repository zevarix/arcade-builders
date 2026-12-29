import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { shown, errorMessage } from './dom.mjs';
import {
  deviceKinds,
  leadKinds,
  isDevice,
  isLead,
  type Location,
  type Device,
  type Lead,
  type Electronics,
  type Value,
} from './electronics-model.mjs';
import {
  blankCable,
  blankHarness,
  dataModes,
  ends,
  harnesses,
  option,
  paths,
  relief,
  returns,
} from './electronics-usb.mjs';
import type { Unit } from './plan-document.mjs';
import type { references } from './electronics-project.mjs';

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', id = '') {
  const e = document.createElement(tag);
  e.textContent = text;
  if (id) e.id = 'el-' + id;
  return e;
}
export function button(text: string, click: () => void, id = '') {
  const b = node('button', text, id);
  b.type = 'button';
  b.onclick = click;
  return b;
}
export function bar(...children: HTMLElement[]) {
  const wrap = node('div');
  wrap.className = 'el-row';
  wrap.append(...children);
  return wrap;
}
export function select(id: string, entries: Iterable<[string, string]>, current: string) {
  const s = node('select', '', id);
  for (const [k, v] of entries) s.add(new Option(v, k));
  s.value = current;
  if (s.selectedIndex < 0 && current) {
    s.add(new Option('Missing · ' + current, current));
    s.value = current;
  }
  return s;
}
export const datum =
  'Measure X from the outside left, Y from the rear toward the player and Z up from the base before caster lift.';
export function recordForm(
  item: Device | Lead,
  plan: Electronics,
  refs: ReturnType<typeof references>,
  unit: Unit,
  apply: (next: Device | Lead) => void,
  cancel: () => void,
) {
  const form = node('form', '', 'form');
  const message = node('p', '', 'error');
  message.role = 'alert';
  const label = (id: string, title: string, value: string, set: (v: string) => void, max = 80) => {
    const n = node('input', '', id);
    n.maxLength = max;
    n.value = value;
    n.oninput = () => set(n.value);
    return labeledField(title, n);
  };
  function amount(
    id: string,
    title: string,
    value: Value,
    set: (v: Value) => void,
    length = false,
  ) {
    const n = decimalInput(node('input', '', id));
    const display = value === null ? '' : length ? shown(value) : String(value);
    n.value = display;
    n.placeholder = 'Unknown';
    n.oninput = () => {
      const next = readDecimal(n, value, display, length && unit === 'mm' ? 25.4 : 1);
      if (next !== undefined) set(next);
    };
    return labeledField(title + (length ? ' (' + unit + ')' : ''), n);
  }
  function at(d: Location, prefix: string) {
    return fieldGrid(
      ...(['x', 'y', 'z'] as const).map((k) =>
        amount(
          prefix + k,
          k.toUpperCase(),
          d[k],
          (n) => {
            d[k] = n;
          },
          true,
        ),
      ),
    );
  }
  const name = label('name', 'Name', item.label, (v) => {
    item.label = v;
  });
  const options = node('div');
  function device(d: Device) {
    const kind = select('kind', Object.entries(deviceKinds), d.kind);
    const ref = select('part', [['', 'Separate device'], ...refs.parts], d.part);
    const status = select(
      'evidence',
      [
        ['unknown', 'Unknown'],
        ['published', 'Published'],
        ['measured', 'Measured'],
      ],
      d.evidence,
    );
    ref.onchange = () => {
      d.part = ref.value;
    };
    status.onchange = () => {
      if (status.value === 'unknown' || status.value === 'measured' || status.value === 'published')
        d.evidence = status.value;
    };
    function render() {
      const output = ['supply', 'rail'].includes(d.kind);
      const light = ['strip', 'button', 'marquee'].includes(d.kind);
      const passive = ['vent', 'filter'].includes(d.kind);
      const ratings = fieldGrid();
      if (!passive) {
        ratings.append(
          amount('inputV', 'Input (V)', d.inputV, (v) => {
            d.inputV = v;
          }),
          amount('amps', 'Load each (A)', d.amps, (v) => {
            d.amps = v;
          }),
          amount('watts', 'Load each (W)', d.watts, (v) => {
            d.watts = v;
          }),
        );
        if (output)
          ratings.append(
            amount('outputV', 'Output (V)', d.outputV, (v) => {
              d.outputV = v;
            }),
            amount('limitA', 'Limit (A)', d.limitA, (v) => {
              d.limitA = v;
            }),
            amount('limitW', 'Limit (W)', d.limitW, (v) => {
              d.limitW = v;
            }),
          );
        if (light || ['driver', 'source', 'speaker', 'amplifier', 'volume', 'sub'].includes(d.kind))
          ratings.append(
            amount('channels', light ? 'Channels each' : 'Channels', d.channels, (v) => {
              d.channels = v;
            }),
          );
        if (light) {
          const qty = amount('quantity', 'Quantity', d.quantity, (v) => {
            d.quantity = v ?? 0;
          });
          ratings.append(qty);
        }
        if (d.kind === 'strip')
          ratings.append(
            amount(
              'length',
              'Segment length',
              d.length,
              (v) => {
                d.length = v;
              },
              true,
            ),
          );
      }
      options.replaceChildren(ratings);
    }
    kind.onchange = () => {
      if (!isDevice(kind.value)) return;
      const input = name.querySelector('input');
      if (input && d.label === deviceKinds[d.kind]) input.value = d.label = deviceKinds[kind.value];
      d.kind = kind.value;
      d.channels = null;
      d.quantity = 1;
      d.length = d.limitA = d.limitW = d.outputV = null;
      if (d.kind === 'filter' || d.kind === 'vent') d.inputV = d.amps = d.watts = null;
      render();
    };
    // Keep the role of an existing part stable so hidden fields cannot retain
    // ratings, quantities or quote units from a previous role.
    kind.disabled = plan.devices.some((t) => t.id === d.id);
    form.append(
      fieldGrid(labeledField('Type', kind), name),
      fieldGrid(labeledField('Attach to', ref), labeledField('Evidence', status)),
      label(
        'source',
        'Reference',
        d.source,
        (v) => {
          d.source = v;
        },
        500,
      ),
      node(
        'p',
        'Record a published reference or measurement conditions. Use separate entries for each voltage. Leave unknown values blank.',
      ),
      options,
      node('h3', 'Connection point'),
      node(
        'p',
        datum +
          ' Leave all three blank to follow the attached part. Enter all three to locate a specific port.',
      ),
      at(d, ''),
      fieldGrid(
        amount(
          'clearance',
          'Free space',
          d.clearance,
          (v) => {
            d.clearance = v;
          },
          true,
        ),
      ),
    );
    render();
  }
  function connection(l: Lead) {
    const kind = select('kind', Object.entries(leadKinds), l.kind);
    kind.disabled = plan.leads.some((t) => t.id === l.id);
    function end(k: 'from' | 'to', title: string) {
      const options = new Map([
        ['', 'Open end'],
        ...plan.devices.map((d) => [d.id, d.label] as const),
      ]);
      const input = select(k, options, l[k]);
      input.onchange = () => {
        l[k] = input.value;
      };
      return labeledField(title, input);
    }
    const link = select('link', [['', 'Separate connection'], ...refs.links], l.link);
    link.onchange = () => {
      l.link = link.value;
    };
    function pick<K extends string>(
      id: string,
      title: string,
      choices: Record<K, string>,
      current: K,
      set: (value: K) => void,
    ) {
      const input = select(id, Object.entries(choices), current);
      input.onchange = () => set(option(choices, input.value));
      return labeledField(title, input);
    }
    function cable() {
      const u = l.usb ?? blankCable;
      const update = (change: Partial<typeof u>) => {
        l.usb = { ...(l.usb ?? blankCable), ...change };
      };
      return [
        node('h3', 'USB cable'),
        node(
          'p',
          'Record each hop from host toward device. Choose the ends on the cable itself. Verify data support separately from connector shape.',
        ),
        fieldGrid(
          pick('usb-path', 'USB path', paths, u.path, (path) => update({ path })),
          pick('usb-data', 'Capability', dataModes, u.data, (data) => update({ data })),
        ),
        fieldGrid(
          pick('usb-from', 'From cable end', ends, u.fromEnd, (fromEnd) => update({ fromEnd })),
          pick('usb-to', 'To cable end', ends, u.toEnd, (toEnd) => update({ toEnd })),
        ),
        pick('usb-relief', 'Strain relief', relief, u.relief, (relief) => update({ relief })),
      ];
    }
    function switches() {
      const h = l.switchHarness ?? blankHarness;
      return [
        node('h3', 'Encoder to switches'),
        node(
          'p',
          'Use Signal for switch wiring and USB for the external cable. Verify terminal order and return arrangement on your board.',
        ),
        fieldGrid(
          pick('switch-style', 'Switch harness', harnesses, h.style, (style) => {
            l.switchHarness = { ...(l.switchHarness ?? blankHarness), style };
          }),
          pick('switch-returns', 'Returns', returns, h.returns, (returns) => {
            l.switchHarness = { ...(l.switchHarness ?? blankHarness), returns };
          }),
        ),
      ];
    }
    const assignment = node('div');
    assignment.append(
      labeledField('Wiring lead', link),
      node('p', 'Open Wiring to add or edit terminal assignments. Numbered channels start at 1.'),
    );
    const wires = node('div');
    wires.append(
      fieldGrid(
        label('fromPort', 'Output port or channel', l.fromPort, (v) => {
          l.fromPort = v;
        }),
        label('toPort', 'Input port', l.toPort, (v) => {
          l.toPort = v;
        }),
      ),
      fieldGrid(
        label('harness', 'Harness', l.harness, (v) => {
          l.harness = v;
        }),
        label('connector', 'Connector', l.connector, (v) => {
          l.connector = v;
        }),
      ),
      options,
      assignment,
      fieldGrid(
        amount(
          'slack',
          'Service loop',
          l.slack,
          (v) => {
            l.slack = v;
          },
          true,
        ),
        amount(
          'cut',
          'Measured cut',
          l.cut,
          (v) => {
            l.cut = v;
          },
          true,
        ),
      ),
    );
    const mode = () => {
      if (l.kind !== 'usb') delete l.usb;
      if (l.kind !== 'signal') delete l.switchHarness;
      options.replaceChildren(
        ...(l.kind === 'usb' ? cable() : l.kind === 'signal' ? switches() : []),
      );
      // Keep an old assignment visible so it can be cleared, without offering
      // switch terminals as new USB endpoints.
      assignment.hidden = l.kind === 'usb' && !l.link;
      for (const item of link.options)
        item.disabled = l.kind === 'usb' && !!item.value && !item.selected;
      wires.hidden = l.kind === 'air';
      for (const el of wires.querySelectorAll('input,select'))
        el.toggleAttribute('disabled', wires.hidden);
    };
    kind.onchange = () => {
      if (!isLead(kind.value)) return;
      const input = name.querySelector('input');
      if (input && l.label === leadKinds[l.kind]) input.value = l.label = leadKinds[kind.value];
      l.kind = kind.value;
      mode();
    };
    mode();
    form.append(
      fieldGrid(labeledField('Path', kind), name),
      fieldGrid(end('from', 'From'), end('to', 'To')),
      wires,
    );
    const points = node('div', '', 'points');
    function renderPoints() {
      points.replaceChildren();
      l.points.forEach((w, i) => {
        const entry = node('fieldset');
        const up = button('Earlier', () => {
          l.points.splice(i, 1);
          l.points.splice(i - 1, 0, w);
          renderPoints();
          points.querySelectorAll('input')[4 * (i - 1)]?.focus();
        });
        up.disabled = !i;
        const remove = button('Remove', () => {
          l.points.splice(i, 1);
          renderPoints();
          add.focus();
        });
        const title = 'Waypoint ' + (i + 1);
        for (const b of [up, remove]) b.setAttribute('aria-label', b.textContent + ' · ' + title);
        entry.append(
          node('legend', title),
          label('point-' + i, 'Anchor', w.label, (v) => {
            w.label = v;
          }),
          at(w, 'p' + i + '-'),
          bar(up, remove),
        );
        points.append(entry);
      });
      add.disabled = l.points.length >= 24;
    }
    const add = button(
      'Add waypoint',
      () => {
        l.points.push({ label: '', x: null, y: null, z: null });
        renderPoints();
        points.lastElementChild?.querySelector('input')?.focus();
      },
      'waypoint',
    );
    renderPoints();
    form.append(node('h3', 'Route'), node('p', datum), points, add);
  }
  if ('from' in item) connection(item);
  else device(item);
  const done = node('button', 'from' in item ? 'Apply connection' : 'Apply device', 'apply');
  done.type = 'submit';
  done.className = 'primary';
  form.append(message, bar(done, button('Cancel', cancel, 'cancel')));
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      if ('from' in item && item.kind === 'air')
        Object.assign(item, {
          link: '',
          slack: null,
          cut: null,
          harness: '',
          connector: '',
          fromPort: '',
          toPort: '',
        });
      apply(item);
    } catch (err) {
      message.textContent = errorMessage(err);
    }
  };
  return form;
}
