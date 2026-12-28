import type { Cabinet } from './cabinet-model.mjs';
import { formName, applicableSupport, wallMounted } from './series-model.mjs';
import { supportFields, supportKeys } from './form-model.mjs';
import { measurements, section, table, paragraph, type Unit } from './plan-document.mjs';
import { formReview } from './form-geometry.mjs';
import { motionPlan, stationPlan } from './plan-layouts.mjs';
import { partsContent } from './accessory-plan.mjs';
import { downloadCabinetPlan } from './sheet-plan.mjs';
export function formPlan(c: Cabinet, unit: Unit) {
  const f = c.form;
  const { length: m } = measurements(unit);
  const result = formReview(c, unit);
  return (
    section(formName(c) + ' · Installation') +
    paragraph(
      'Front ledge above room floor · ' +
        m(result.frontHeight) +
        '. Check the actual playing surface, support and attachment separately.',
    ) +
    (f
      ? table(
          'Support and surroundings',
          ['Measurement', 'Value'],
          supportKeys
            .filter((k) => applicableSupport(c, k))
            .map((k) => [
              wallMounted(c) && k === 'supportHeight' ? 'Base above floor' : supportFields[k],
              m(f[k]),
            ]),
        )
      : '') +
    table(
      'Space and clearance',
      ['Status', 'Observation'],
      result.checks.map((r) => [r.level, r.message]),
    ) +
    (c.players ? stationPlan(c, unit) : '') +
    (c.motion ? motionPlan(c, unit) : '') +
    (c.accessories?.length || c.trim?.length
      ? section('Parts and edge trim') + partsContent(c, unit)
      : '')
  );
}
export async function exportPlan(c: Cabinet, unit: Unit) {
  await downloadCabinetPlan(c, unit, formPlan(c, unit));
}
