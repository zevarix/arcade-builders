import type {
  EnclosureDocument,
  EnclosureFields,
  EnclosureBody,
  PanelPose,
  MountingMode,
  AccessStrategy,
} from './enclosure-model.mjs';

export function createEnclosureFields(unit: 'in' | 'mm', changed: (custom: boolean) => void) {
  const factor = unit === 'mm' ? 25.4 : 1;
  const root = document.createElement('div');
  const controls: (HTMLInputElement | HTMLSelectElement)[] = [];
  function group(parent: HTMLElement, title: string): HTMLFieldSetElement {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'enclosure-fields fields';
    const legend = document.createElement('legend');
    legend.textContent = title;
    fieldset.append(legend);
    parent.append(fieldset);
    return fieldset;
  }
  function field<K extends 'input' | 'select'>(
    parent: HTMLElement,
    id: string,
    label: string,
    tag: K,
  ): HTMLElementTagNameMap[K] {
    const wrap = document.createElement('label'),
      control = document.createElement(tag);
    control.id = 'enclosure-' + id;
    wrap.append(label, control);
    parent.append(wrap);
    controls.push(control);
    control.addEventListener('input', () => {
      visibility();
      changed(parent !== basic && parent !== lid);
    });
    control.addEventListener('change', () => {
      visibility();
      changed(parent !== basic && parent !== lid);
    });
    return control;
  }
  function select(
    parent: HTMLElement,
    id: string,
    label: string,
    options: readonly (readonly [string, string])[],
  ): HTMLSelectElement {
    const control = field(parent, id, label, 'select');
    for (const [value, text] of options) control.add(new Option(text, value));
    return control;
  }
  const basic = document.createElement('div');
  basic.className = 'fields box-identity';
  const lid = document.createElement('div');
  lid.className = 'fields box-access';
  const identity = group(root, 'Custom case and placement');
  const label = field(basic, 'label', 'Enclosure name', 'input');
  label.maxLength = 80;
  const datum = field(identity, 'datum', 'Rigid datum label', 'input');
  datum.maxLength = 80;
  const mounting = select(basic, 'mounting-mode', 'Mounting mode', [
    ['portable', 'Portable'],
    ['dockable', 'Dockable'],
    ['cabinet-mounted', 'Fixed cabinet deck'],
  ]);
  const access = select(lid, 'access', 'Service access', [
    ['unknown', 'Unknown'],
    ['hinged-top', 'Hinged top (not qualified)'],
    ['removable-top', 'Removable top'],
    ['removable-bottom', 'Removable bottom'],
    ['other', 'Other'],
  ]);
  const bodyKind = select(identity, 'body-kind', 'Case geometry', [
    ['unknown', 'Unknown'],
    ['rectangular', 'Measured rectangular body'],
    ['cabinet-provided', 'Cabinet-provided support'],
  ]);
  const poseKind = select(identity, 'pose-kind', 'Panel placement', [
    ['unknown', 'Unknown'],
    ['measured', 'Measured pose'],
  ]);
  const bodyGroup = group(root, 'Measured body exterior (' + unit + ')');
  const poseGroup = group(root, 'Panel placement (' + unit + ')');
  const interiorGroup = group(root, 'Usable interior (' + unit + ')');
  const fields = new Map<string, HTMLInputElement>();
  const original = new Map<HTMLInputElement, { text: string; value: number | null }>();
  function measure(parent: HTMLElement, id: string, name: string): void {
    const input = field(parent, id, name + ' (' + unit + ')', 'input');
    input.type = 'number';
    input.step = 'any';
    input.inputMode = 'decimal';
    fields.set(id, input);
  }
  for (const [id, name] of [
    ['width', 'Body width'],
    ['depth', 'Body depth'],
    ['rearTop', 'Rear body top'],
    ['frontTop', 'Front body top'],
    ['wallThickness', 'Uniform wall stock (optional)'],
    ['baseThickness', 'Base stock (optional)'],
  ] as const)
    measure(bodyGroup, id, name);
  const interiorKind = select(bodyGroup, 'interior-kind', 'Usable interior', [
    ['unknown', 'Unknown'],
    ['measured', 'Measured volume'],
  ]);
  for (const [id, name] of [
    ['x', 'Panel origin X'],
    ['y', 'Panel origin Y'],
    ['zRear', 'Panel rear elevation'],
    ['zFront', 'Panel front elevation'],
  ] as const)
    measure(poseGroup, id, name);
  for (const [id, name] of [
    ['interiorX', 'Interior X'],
    ['interiorY', 'Interior Y'],
    ['interiorZ', 'Interior Z'],
    ['interiorWidth', 'Interior width'],
    ['interiorDepth', 'Interior depth'],
    ['interiorHeight', 'Interior height'],
  ] as const)
    measure(interiorGroup, id, name);
  function get(id: string): HTMLInputElement {
    const input = fields.get(id);
    if (!input) throw Error('Missing enclosure measurement ' + id);
    return input;
  }
  function set(id: string, value: number | null): void {
    const input = get(id);
    input.value = value === null ? '' : String(Math.round(value * factor * 1e8) / 1e8);
    original.set(input, { text: input.value, value });
  }
  function read(id: string, optional = false): number | null {
    const input = get(id),
      prior = original.get(input);
    if (input.validity.badInput) throw Error('Enter a finite measurement for ' + id + '.');
    if (input.value === '') {
      if (optional) return null;
      throw Error('Enter a measured value for ' + id + '.');
    }
    const value = prior?.text === input.value ? prior.value : input.valueAsNumber / factor;
    if (value === null || !Number.isFinite(value))
      throw Error('Enter a finite measurement for ' + id + '.');
    return value;
  }
  function required(id: string): number {
    const value = read(id);
    if (value === null) throw Error('Missing measurement ' + id);
    return value;
  }
  function visibility(): void {
    bodyGroup.hidden = bodyKind.value !== 'rectangular';
    poseGroup.hidden = poseKind.value !== 'measured';
    interiorGroup.hidden = bodyGroup.hidden || interiorKind.value !== 'measured';
  }
  function mountMode(): MountingMode {
    const value = mounting.value;
    if (value === 'portable' || value === 'dockable' || value === 'cabinet-mounted') return value;
    throw Error('Unsupported mounting mode.');
  }
  function accessMode(): AccessStrategy {
    const value = access.value;
    if (
      value === 'unknown' ||
      value === 'hinged-top' ||
      value === 'removable-top' ||
      value === 'removable-bottom' ||
      value === 'other'
    )
      return value;
    throw Error('Unsupported service access.');
  }
  function readBody(): EnclosureBody {
    if (bodyKind.value === 'unknown') return { kind: 'unknown' };
    if (bodyKind.value === 'cabinet-provided') return { kind: 'cabinet-provided' };
    if (bodyKind.value !== 'rectangular') throw Error('Unsupported body kind.');
    return {
      kind: 'rectangular',
      width: required('width'),
      depth: required('depth'),
      rearTop: required('rearTop'),
      frontTop: required('frontTop'),
      wallThickness: read('wallThickness', true),
      baseThickness: read('baseThickness', true),
      usableInterior:
        interiorKind.value === 'measured'
          ? {
              x: required('interiorX'),
              y: required('interiorY'),
              z: required('interiorZ'),
              width: required('interiorWidth'),
              depth: required('interiorDepth'),
              height: required('interiorHeight'),
            }
          : null,
    };
  }
  function readPose(): PanelPose | null {
    if (poseKind.value === 'unknown') return null;
    if (poseKind.value !== 'measured') throw Error('Unsupported panel pose.');
    return {
      x: required('x'),
      y: required('y'),
      zRear: required('zRear'),
      zFront: required('zFront'),
    };
  }
  return {
    root,
    basic,
    lid,
    mounting,
    render(doc: EnclosureDocument): void {
      label.value = doc.label;
      datum.value = doc.datumLabel;
      mounting.value = doc.mountingMode;
      access.value = doc.accessStrategy;
      this.geometry(doc);
    },
    geometry(doc: EnclosureDocument) {
      bodyKind.value = doc.body.kind;
      poseKind.value = doc.pose ? 'measured' : 'unknown';
      for (const id of fields.keys()) set(id, null);
      interiorKind.value = 'unknown';
      if (doc.body.kind === 'rectangular') {
        const body = doc.body;
        for (const id of [
          'width',
          'depth',
          'rearTop',
          'frontTop',
          'wallThickness',
          'baseThickness',
        ] as const)
          set(id, body[id]);
        const i = body.usableInterior;
        if (i) {
          interiorKind.value = 'measured';
          for (const [id, key] of [
            ['interiorX', 'x'],
            ['interiorY', 'y'],
            ['interiorZ', 'z'],
            ['interiorWidth', 'width'],
            ['interiorDepth', 'depth'],
            ['interiorHeight', 'height'],
          ] as const)
            set(id, i[key]);
        }
      }
      if (doc.pose) for (const id of ['x', 'y', 'zRear', 'zFront'] as const) set(id, doc.pose[id]);
      visibility();
    },
    read(id: string, box?: Pick<EnclosureFields, 'body' | 'pose'>): EnclosureFields {
      return {
        id,
        label: label.value.trim(),
        datumLabel: datum.value.trim(),
        mountingMode: mountMode(),
        accessStrategy: accessMode(),
        ...(box ?? { body: readBody(), pose: readPose() }),
      };
    },
    disable(value: boolean, lockCustom: boolean): void {
      for (const c of controls) c.disabled = value || (lockCustom && root.contains(c));
    },
  };
}
