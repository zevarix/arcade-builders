import type { Cabinet } from './cabinet-model.mjs';
import { validateConstruction, type Construction } from './construction-model.mjs';
import {
  cornerBentBases,
  cornerEndJoints,
  cornerFastenerStates,
  cornerMethods,
  defaultCornerConstruction,
  panelStockFor,
  validateCornerConstructions,
  type CornerBentBasis,
  type CornerConstruction,
  type CornerEndJoint,
  type CornerFastenerAccess,
  type CornerMethod,
} from './corner-model.mjs';
import { cornerMethodLabel, solveCorners, type SolvedCorner } from './corner-solver.mjs';
import { decimalInput, fieldGrid, labeledField, readDecimal } from './desktop-dom.mjs';
import { errorMessage } from './dom.mjs';
import { measurements, type Unit } from './plan-document.mjs';
import type { Face } from './surface-model.mjs';

export interface CornerEditorActions {
  begin: () => void;
  preview: (draft: Cabinet | null, target?: Face) => void;
  finish: (next: Cabinet | null, notice: string, target?: Face) => void;
}

const JOINT_LABELS: Record<CornerEndJoint, string> = {
  review: 'Review (undecided)',
  butt: 'Butt',
  miter: 'Miter',
  rabbet: 'Rabbet (#602)',
  dado: 'Dado (#602)',
  open: 'Open / separate',
};

const FASTENER_LABELS: Record<CornerFastenerAccess, string> = {
  unknown: 'Unknown — verify access',
  verified: 'Verified tool & fastener access',
  blocked: 'Blocked — redesign support',
};

const BENT_BASIS_LABELS: Record<CornerBentBasis, string> = {
  unknown: 'Unknown — supply bend data',
  measured: 'Measured test coupon',
  manufacturer: 'Manufacturer datasheet',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, id = '', text = '') {
  const n = document.createElement(tag);
  if (id) n.id = id;
  if (text) n.textContent = text;
  return n;
}

function btn(id: string, text: string, click: () => void, primary = false) {
  const b = el('button', id, text);
  b.type = 'button';
  b.onclick = click;
  b.style.cssText = 'min-height:44px;white-space:normal;max-width:100%';
  if (primary) b.className = 'primary';
  return b;
}

function selectEl<T extends string>(
  id: string,
  values: readonly T[],
  labels: Record<T, string>,
  current: T,
) {
  const s = el('select', id);
  s.style.cssText = 'width:100%;min-width:0;min-height:40px';
  for (const v of values) s.add(new Option(labels[v], v));
  s.value = current;
  return s;
}

function textInput(id: string, value: string, maxLength = 120, placeholder = '') {
  const i = el('input', id);
  i.type = 'text';
  i.value = value;
  i.maxLength = maxLength;
  if (placeholder) i.placeholder = placeholder;
  i.style.cssText = 'width:100%;min-width:0';
  return i;
}

function statusBadge(s: SolvedCorner): string {
  switch (s.status) {
    case 'resolved':
      return 'Resolved';
    case 'reference':
      return 'Reference only';
    case 'stale':
      return 'Stale — geometry changed';
    case 'ambiguous':
      return 'Ambiguous outline';
    case 'held':
      return 'Held — missing inputs';
  }
}

function applyCornerSpec(c: Cabinet, spec: CornerConstruction): Cabinet {
  if (!c.geometry)
    throw Error('Custom side outline is required before saving corner construction.');
  const existing = (c.geometry.corners ?? []).filter((item) => item.id !== spec.id);
  const next = validateCornerConstructions([...existing, spec]);
  return { ...c, geometry: { ...c.geometry, corners: next } };
}

function applyReturnStock(c: Cabinet, nextReturnStock: Record<string, number>): Cabinet {
  const base: Construction = c.construction ?? { stock: {}, operations: [] };
  const next: Construction = {
    stock: { ...base.stock },
    operations: base.operations.slice(),
    ...(Object.keys(nextReturnStock).length ? { returnStock: nextReturnStock } : {}),
  };
  const updated: Cabinet = { ...c };
  if (next.operations.length || Object.keys(next.stock).length || next.returnStock)
    updated.construction = validateConstruction(next);
  else delete updated.construction;
  return updated;
}

export function cornerEditor(unit: Unit, actions: CornerEditorActions) {
  const section = el('section', 'cut-corners');
  section.className = 'mount-row';
  const heading = el('h2', 'cut-corners-heading', 'Corners & stepped returns');
  const content = el('div', 'cut-corners-content');
  section.append(heading, content);

  const scale = unit === 'mm' ? 25.4 : 1;
  const m = measurements(unit).length;
  const fmt = (n: number | null) => (n === null ? '' : String(Number((n * scale).toFixed(4))));

  let cancelActive: (() => void) | null = null;

  function numInput(
    id: string,
    val: number | null,
    allowNegative = false,
  ): { input: HTMLInputElement; read: () => number | null } {
    const input = decimalInput(el('input', id));
    const shownText = fmt(val);
    input.value = shownText;
    input.placeholder = 'Unknown';
    input.style.cssText = 'width:100%;min-width:0';
    if (!allowNegative) input.min = '0';
    return {
      input,
      read() {
        const parsed = readDecimal(input, val, shownText, scale);
        if (parsed === undefined || !input.validity.valid)
          throw Error('Check numeric input in ' + id + '.');
        return parsed;
      },
    };
  }

  function openCornerForm(c: Cabinet, target: SolvedCorner, face: Face) {
    actions.begin();
    const geom = target.geometry;
    let draftSpec: CornerConstruction = structuredClone(target.spec);
    // Refresh geometry signature in the working draft so applying reconfirms stale edits.
    draftSpec.signature = geom.signature;

    const form = el('form', 'cut-corner-form');
    form.style.cssText = 'display:grid;gap:12px;min-width:0';

    const header = el(
      'p',
      'cut-corner-title',
      geom.code +
        ' · ' +
        geom.prevLabel +
        ' → ' +
        geom.nextLabel +
        ' (' +
        geom.kind +
        ', ' +
        geom.orientation +
        (geom.geometricRadius !== null ? ', geom R ' + m(geom.geometricRadius) : '') +
        ')',
    );
    const tangentNote = el(
      'p',
      'cut-corner-tangents',
      'Tangent setbacks · start ' +
        m(geom.tangentSetbackStart) +
        ' · end ' +
        m(geom.tangentSetbackEnd) +
        ' · chord ' +
        m(geom.chordLength) +
        ' · arc ' +
        m(geom.arcLength) +
        '. Never infer bend allowance or strength from a radius.',
    );
    const methodLabels: Record<CornerMethod, string> = {
      reference: cornerMethodLabel('reference'),
      purchased: cornerMethodLabel('purchased'),
      segmented: cornerMethodLabel('segmented'),
      bent: cornerMethodLabel('bent'),
    };
    const methodSel = selectEl('cut-corner-method', cornerMethods, methodLabels, draftSpec.method);
    const materialIn = textInput(
      'cut-corner-material',
      draftSpec.material,
      120,
      'e.g. Baltic birch plywood',
    );
    const stockField = numInput('cut-corner-stock', draftSpec.stock);
    const sourceIn = textInput(
      'cut-corner-source',
      draftSpec.source,
      120,
      'Supplier, datasheet or sheet batch',
    );
    const supportIn = textInput(
      'cut-corner-support',
      draftSpec.support,
      120,
      'Cleats, splines or rib backing',
    );
    const fastenerSel = selectEl(
      'cut-corner-fastener',
      cornerFastenerStates,
      FASTENER_LABELS,
      draftSpec.fastenerAccess,
    );

    const sbStart = numInput('cut-corner-setback-start', draftSpec.setbackStart);
    const jStart = selectEl(
      'cut-corner-joint-start',
      cornerEndJoints,
      JOINT_LABELS,
      draftSpec.startJoint,
    );
    const dStart = numInput('cut-corner-depth-start', draftSpec.startDepth);
    const gStart = numInput('cut-corner-gap-start', draftSpec.startGap);

    const sbEnd = numInput('cut-corner-setback-end', draftSpec.setbackEnd);
    const jEnd = selectEl(
      'cut-corner-joint-end',
      cornerEndJoints,
      JOINT_LABELS,
      draftSpec.endJoint,
    );
    const dEnd = numInput('cut-corner-depth-end', draftSpec.endDepth);
    const gEnd = numInput('cut-corner-gap-end', draftSpec.endGap);

    const sharedBox = el('div', 'cut-corner-shared');
    const recessStartBox = fieldGrid(
      labeledField('Start recess depth (' + unit + ')', dStart.input),
      labeledField('Start end gap (' + unit + ')', gStart.input),
    );
    const recessEndBox = fieldGrid(
      labeledField('End recess depth (' + unit + ')', dEnd.input),
      labeledField('End end gap (' + unit + ')', gEnd.input),
    );
    sharedBox.append(
      fieldGrid(
        labeledField('Material', materialIn),
        labeledField('Stock thickness (' + unit + ')', stockField.input),
        labeledField('Source / datasheet', sourceIn),
        labeledField('Internal support', supportIn),
        labeledField('Fastener & tool access', fastenerSel),
      ),
      fieldGrid(
        labeledField('Start extra setback (' + unit + ')', sbStart.input),
        labeledField('Start joint (' + geom.prevLabel + ')', jStart),
        labeledField('End extra setback (' + unit + ')', sbEnd.input),
        labeledField('End joint (' + geom.nextLabel + ')', jEnd),
      ),
      recessStartBox,
      recessEndBox,
    );

    const methodBox = el('div', 'cut-corner-method-fields');
    const livePreview = el('div', 'cut-corner-preview');
    livePreview.setAttribute('role', 'status');
    livePreview.style.cssText = 'padding:10px;border:1px solid var(--border);border-radius:8px';

    let readMethodPayload = (): Partial<CornerConstruction> => ({});

    function buildMethodFields(method: CornerMethod) {
      sharedBox.hidden = method === 'reference';
      if (method === 'reference') {
        methodBox.replaceChildren(
          el(
            'p',
            '',
            'Reference-only closures stay dashed in Assembly Studio and are withheld from sheet cutting and purchasing outputs.',
          ),
        );
        readMethodPayload = () => ({});
        return;
      }
      if (method === 'purchased') {
        const cur = draftSpec.purchased ?? {
          profile: '',
          length: null,
          unitBasis: unit,
          overlap: null,
        };
        const profileIn = textInput(
          'cut-corner-profile',
          cur.profile,
          120,
          'e.g. 1/2 in quarter-round molding',
        );
        const lenF = numInput('cut-corner-length', cur.length);
        const overlapF = numInput('cut-corner-overlap', cur.overlap);
        methodBox.replaceChildren(
          fieldGrid(
            labeledField('Purchased profile description', profileIn),
            labeledField('Length (' + unit + ')', lenF.input),
            labeledField('Overlap (' + unit + ')', overlapF.input),
          ),
        );
        readMethodPayload = () => ({
          purchased: {
            profile: profileIn.value.trim(),
            length: lenF.read(),
            unitBasis: unit,
            overlap: overlapF.read(),
          },
        });
        return;
      }
      if (method === 'segmented') {
        const cur = draftSpec.segmented ?? {
          segments: 4,
          facetWidth: null,
          kerf: null,
          backing: '',
        };
        const segIn = el('input', 'cut-corner-segments');
        segIn.type = 'number';
        segIn.min = '2';
        segIn.max = '32';
        segIn.step = '1';
        segIn.value = String(cur.segments);
        segIn.style.cssText = 'width:100%;min-width:0';
        const facetF = numInput('cut-corner-facet', cur.facetWidth);
        const kerfF = numInput('cut-corner-kerf', cur.kerf);
        const backIn = textInput(
          'cut-corner-backing',
          cur.backing,
          120,
          'e.g. 1/2 in plywood spline & glue blocks',
        );
        methodBox.replaceChildren(
          fieldGrid(
            labeledField('Segments (2–32)', segIn),
            labeledField('Measured facet width (' + unit + ')', facetF.input),
            labeledField('Saw kerf (' + unit + ')', kerfF.input),
            labeledField('Backing / spline', backIn),
          ),
        );
        readMethodPayload = () => {
          const segCount = Number(segIn.value);
          if (!Number.isInteger(segCount) || segCount < 2 || segCount > 32)
            throw Error('Segments must be a whole number between 2 and 32.');
          return {
            segmented: {
              segments: segCount,
              facetWidth: facetF.read(),
              kerf: kerfF.read(),
              backing: backIn.value.trim(),
            },
          };
        };
        return;
      }
      // Bent skin: require explicit builder-supplied or manufacturer-documented bend data.
      const cur = draftSpec.bent ?? {
        developedLength: null,
        bendAllowance: null,
        kFactor: null,
        minRadius: null,
        basis: 'unknown' as const,
        note: '',
      };
      const devF = numInput('cut-corner-devlen', cur.developedLength);
      const allowF = numInput('cut-corner-allowance', cur.bendAllowance, true);
      const minRF = numInput('cut-corner-minradius', cur.minRadius);
      const kIn = decimalInput(el('input', 'cut-corner-kfactor'));
      const kShown = cur.kFactor === null ? '' : String(cur.kFactor);
      kIn.value = kShown;
      kIn.placeholder = 'Optional 0–1';
      kIn.min = '0';
      kIn.max = '1';
      kIn.style.cssText = 'width:100%;min-width:0';
      const basisSel = selectEl('cut-corner-basis', cornerBentBases, BENT_BASIS_LABELS, cur.basis);
      const noteIn = textInput(
        'cut-corner-note',
        cur.note,
        120,
        'Test coupon date, die radius or sheet direction',
      );
      methodBox.replaceChildren(
        el(
          'p',
          '',
          'Supply developed blank length and bend allowance from a test coupon or datasheet. Bend allowance is never inferred from radius.',
        ),
        fieldGrid(
          labeledField('Developed blank length (' + unit + ')', devF.input),
          labeledField('Bend allowance (' + unit + ')', allowF.input),
          labeledField('Bend data basis', basisSel),
          labeledField('Minimum bend radius (' + unit + ')', minRF.input),
          labeledField('K-factor (optional)', kIn),
          labeledField('Coupon / forming note', noteIn),
        ),
      );
      readMethodPayload = () => {
        const kRaw = readDecimal(kIn, cur.kFactor, kShown, 1);
        if (kRaw === undefined || (kRaw !== null && (kRaw < 0 || kRaw > 1)))
          throw Error('K-factor must be between 0 and 1.');
        return {
          bent: {
            developedLength: devF.read(),
            bendAllowance: allowF.read(),
            kFactor: kRaw,
            minRadius: minRF.read(),
            basis: cornerBentBases.includes(basisSel.value as CornerBentBasis)
              ? (basisSel.value as CornerBentBasis)
              : 'unknown',
            note: noteIn.value.trim(),
          },
        };
      };
    }

    function readDraft(): CornerConstruction {
      const method = cornerMethods.includes(methodSel.value as CornerMethod)
        ? (methodSel.value as CornerMethod)
        : 'reference';
      if (method === 'reference') {
        return defaultCornerConstruction(geom.id, geom.signature, 'reference');
      }
      const startJoint = cornerEndJoints.includes(jStart.value as CornerEndJoint)
        ? (jStart.value as CornerEndJoint)
        : 'review';
      const endJoint = cornerEndJoints.includes(jEnd.value as CornerEndJoint)
        ? (jEnd.value as CornerEndJoint)
        : 'review';
      const startRecessed = startJoint === 'rabbet' || startJoint === 'dado';
      const endRecessed = endJoint === 'rabbet' || endJoint === 'dado';
      recessStartBox.hidden = !startRecessed;
      recessEndBox.hidden = !endRecessed;
      const fastenerAccess = cornerFastenerStates.includes(
        fastenerSel.value as CornerFastenerAccess,
      )
        ? (fastenerSel.value as CornerFastenerAccess)
        : 'unknown';
      return {
        id: geom.id,
        signature: geom.signature,
        method,
        material: materialIn.value.trim(),
        stock: stockField.read(),
        source: sourceIn.value.trim(),
        setbackStart: sbStart.read(),
        setbackEnd: sbEnd.read(),
        startJoint,
        endJoint,
        startDepth: startRecessed ? dStart.read() : null,
        startGap: startRecessed ? gStart.read() : null,
        endDepth: endRecessed ? dEnd.read() : null,
        endGap: endRecessed ? gEnd.read() : null,
        support: supportIn.value.trim(),
        fastenerAccess,
        ...readMethodPayload(),
      };
    }

    function refreshPreview() {
      try {
        draftSpec = readDraft();
        const candidate = applyCornerSpec(c, draftSpec);
        const solved = solveCorners(candidate, unit).byId.get(geom.id);
        actions.preview(candidate, face);
        if (!solved) return;
        const nodes: HTMLElement[] = [
          el(
            'p',
            'cut-corner-state',
            'Preview · ' + cornerMethodLabel(solved.spec.method) + ' · ' + statusBadge(solved),
          ),
        ];
        if (solved.blanks.length) {
          const b = solved.blanks[0];
          nodes.push(
            el(
              'p',
              'cut-corner-output',
              'Derived sheet output · ' +
                solved.blanks.length +
                ' × ' +
                (b ? m(b.width) + ' × ' + m(b.span) + ' × ' + m(b.thickness) : '') +
                (b?.miterDeg !== undefined ? ' · bevel ' + b.miterDeg + '°' : ''),
            ),
          );
        } else if (solved.purchased) {
          nodes.push(
            el(
              'p',
              'cut-corner-output',
              'Purchased profile · 1 × ' +
                solved.purchased.profile +
                ' (' +
                m(solved.purchased.length) +
                ') · excluded from sheet blanks',
            ),
          );
        }
        if (solved.missing.length) {
          const ul = el('ul', 'cut-corner-missing');
          for (const item of solved.missing) ul.append(el('li', '', 'Remaining: ' + item));
          nodes.push(ul);
        }
        if (solved.holds.length && solved.status !== 'reference') {
          const ul = el('ul', 'cut-corner-holds');
          for (const item of solved.holds) ul.append(el('li', '', 'Hold: ' + item));
          nodes.push(ul);
        }
        livePreview.replaceChildren(...nodes);
      } catch (err) {
        actions.preview(null, face);
        livePreview.replaceChildren(el('p', 'cut-corner-error', errorMessage(err)));
      }
    }

    const applyBtn = btn(
      'cut-corner-apply',
      'Apply corner',
      () => {
        try {
          const next = applyCornerSpec(c, readDraft());
          cancelActive = null;
          actions.finish(next, geom.code + ' corner construction updated.', face);
        } catch (err) {
          livePreview.replaceChildren(el('p', 'cut-corner-error', errorMessage(err)));
        }
      },
      true,
    );
    const cancelBtn = btn('cut-corner-cancel', 'Cancel', () => {
      cancelActive = null;
      actions.finish(null, 'Corner edit cancelled.', face);
    });
    const bar = el('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
    bar.append(applyBtn, cancelBtn);

    methodSel.onchange = () => {
      const mNext = cornerMethods.includes(methodSel.value as CornerMethod)
        ? (methodSel.value as CornerMethod)
        : 'reference';
      draftSpec = { ...draftSpec, method: mNext };
      buildMethodFields(mNext);
      refreshPreview();
    };
    form.oninput = () => refreshPreview();
    form.onchange = () => refreshPreview();
    form.onsubmit = (e) => {
      e.preventDefault();
      applyBtn.click();
    };

    form.append(
      header,
      tangentNote,
      labeledField('Construction method', methodSel),
      methodBox,
      sharedBox,
      livePreview,
      bar,
    );
    buildMethodFields(draftSpec.method);
    recessStartBox.hidden = !(draftSpec.startJoint === 'rabbet' || draftSpec.startJoint === 'dado');
    recessEndBox.hidden = !(draftSpec.endJoint === 'rabbet' || draftSpec.endJoint === 'dado');
    content.replaceChildren(form);
    cancelActive = () => cancelBtn.click();
    refreshPreview();
    methodSel.focus();
  }

  function render(c: Cabinet, face: Face) {
    cancelActive = null;
    const solution = solveCorners(c, unit);
    const returns = c.shell.returns ?? [];
    const activeIds = new Set(solution.corners.map((s) => s.geometry.id));
    const orphaned = (c.geometry?.corners ?? []).filter((spec) => !activeIds.has(spec.id));
    const hasCorners =
      solution.corners.length > 0 || !!solution.inspection.ambiguousMessage || orphaned.length > 0;
    section.inert = false;
    section.hidden = !hasCorners && returns.length === 0;
    if (section.hidden) {
      content.replaceChildren();
      return;
    }

    const nodes: HTMLElement[] = [];
    if (solution.inspection.ambiguousMessage) {
      nodes.push(el('p', 'cut-corners-ambiguous', solution.inspection.ambiguousMessage));
    }
    if (solution.corners.length) {
      nodes.push(
        el(
          'p',
          'cut-corners-summary',
          solution.resolvedCount +
            ' resolved · ' +
            solution.heldCount +
            ' held/reference · Specify purchased, segmented or bent construction so adjoining spans can clear for cutting.',
        ),
      );
      for (const solved of solution.corners) {
        const g = solved.geometry;
        const p = el('p');
        p.style.cssText = 'margin:8px 0;overflow-wrap:anywhere';
        const editBtn = btn(
          'cut-corner-edit-' + g.code,
          'Edit ' + g.code + ' · ' + g.prevLabel + ' → ' + g.nextLabel,
          () => openCornerForm(c, solved, face),
        );
        const detail = [
          cornerMethodLabel(solved.spec.method),
          statusBadge(solved),
          g.kind + ' (' + g.orientation + ')',
          ...(solved.missing.length ? ['Remaining: ' + solved.missing[0]] : []),
        ].join(' · ');
        p.append(editBtn, document.createElement('br'), detail);
        nodes.push(p);
      }
    }
    if (orphaned.length) {
      nodes.push(
        el(
          'p',
          'cut-corners-orphaned',
          'Saved corner specifications no longer match an active curved or chamfered corner:',
        ),
      );
      for (const spec of orphaned) {
        const p = el('p');
        p.style.cssText = 'margin:8px 0;overflow-wrap:anywhere';
        const removeBtn = btn(
          'cut-corner-orphan-remove-' + spec.id,
          'Remove orphaned spec · ' + spec.id,
          () => {
            if (!c.geometry) return;
            const rest = (c.geometry.corners ?? []).filter((item) => item.id !== spec.id);
            const nextGeo = { ...c.geometry };
            if (rest.length) nextGeo.corners = rest;
            else delete nextGeo.corners;
            actions.finish(
              { ...c, geometry: nextGeo },
              'Removed orphaned corner spec ' + spec.id + '.',
              face,
            );
          },
        );
        p.append(removeBtn, ' · ', cornerMethodLabel(spec.method));
        nodes.push(p);
      }
    }

    if (returns.length) {
      const retTitle = el('h3', 'cut-returns-heading', 'Stepped front return stock');
      const retHint = el(
        'p',
        '',
        'Record independent stock thickness for each front return (' + unit + ').',
      );
      const inputs: { id: string; read: () => number | null; field: HTMLElement }[] = [];
      for (let i = 0; i < returns.length; i++) {
        const id = 'return-' + (i + 1);
        const field = numInput('cut-return-stock-' + (i + 1), panelStockFor(c, id));
        inputs.push({
          id,
          read: field.read,
          field: labeledField('Front return ' + (i + 1) + ' (' + unit + ')', field.input),
        });
      }
      const retStatus = el('p', 'cut-return-status');
      retStatus.role = 'status';
      const saveRet = btn('cut-return-save', 'Set return stock', () => {
        try {
          const nextStock: Record<string, number> = {};
          for (const item of inputs) {
            const val = item.read();
            if (val !== null) {
              if (val <= 0 || val > 24) throw Error('Return stock must be between 0 and 24 in.');
              nextStock[item.id] = val;
            }
          }
          actions.finish(applyReturnStock(c, nextStock), 'Front return stock updated.', face);
        } catch (err) {
          retStatus.textContent = errorMessage(err);
        }
      });
      nodes.push(retTitle, retHint, fieldGrid(...inputs.map((x) => x.field)), saveRet, retStatus);
    }

    content.replaceChildren(...nodes);
  }

  return {
    section,
    render,
    cancelDraft() {
      if (!cancelActive) return false;
      cancelActive();
      return true;
    },
  };
}
