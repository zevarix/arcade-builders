import AxeBuilder from '@axe-core/playwright';
import type { Page } from 'playwright';
import assert from 'node:assert/strict';

export async function checkAccessibility(page: Page, name: string): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const failures = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    description: v.description,
    nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
  }));
  console.log(
    JSON.stringify({
      accessibility: name,
      violations: failures,
      incomplete: results.incomplete.map((v) => v.id),
    }),
  );
  assert.deepEqual(failures, [], name + ': accessibility violations');
}
