// Compile-only contract checks. These deliberately invalid calls must remain
// TypeScript errors; the test is never executed or emitted.
import { defaultDesign, normalizeDesign, createPart, movePart, createGroup } from '../model.mjs';
import { svgDocument } from '../svg-model.mjs';
import { pngImage, buildPlan } from '../exports.mjs';
import type { Design, Component, Point, MeasurementUnits } from '../model.mjs';
import type * as pdf from 'pdf-lib';

declare const imported: unknown;
declare const library: typeof pdf;
const design: Design = normalizeDesign(imported);
const point: Point = [1, 2];
const component: Component = createPart('button', 'test', ...point);
const units: MeasurementUnits = 'mm';
movePart(design, component.id, 1, 2);
createGroup(design, 'actions', 'Action buttons', [component.id]);
void buildPlan(design, library, units);
void pngImage(design, 'drill');

// @ts-expect-error Unvalidated input may not enter editing operations.
movePart(imported, 'stick', 1, 2);
// @ts-expect-error Coordinates are numbers in inches.
movePart(design, 'stick', '1', 2);
// @ts-expect-error Unknown component kind.
createPart('unsupported', 'test', 1, 2);
// @ts-expect-error Unknown measurement unit.
void buildPlan(defaultDesign(), library, 'cm');
// @ts-expect-error Unknown drawing mode.
svgDocument(design, 'other');
// @ts-expect-error Group membership uses component IDs, not component objects.
createGroup(design, 'actions', 'Action buttons', [component]);
// @ts-expect-error Unsupported future design version.
const invalid: Design = { ...defaultDesign(), version: 12 };
void invalid;
