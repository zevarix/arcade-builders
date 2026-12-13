import assert from 'node:assert/strict';
import { normalizeDesign } from '../.build/editor/model.mjs';
import type { Design, Component } from '../.build/editor/model.mjs';

export function required<T>(value: T | null | undefined, message = 'Expected a value'): T {
  assert.ok(value !== null && value !== undefined, message);
  return value;
}
export function component(design: Design, id: string): Component {
  return required(
    design.parts.find((p) => p.id === id),
    'Missing component ' + id,
  );
}
export function parseDesign(text: string): Design {
  const raw: unknown = JSON.parse(text);
  const design = normalizeDesign(raw);
  assert.deepEqual(raw, design);
  return design;
}
export function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw Error('Expected an object');
  return value as Record<string, unknown>;
}
export function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw Error('Expected an array');
  return value;
}
