import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Page } from 'playwright';

export async function captureFailure(pages: readonly Page[]): Promise<void> {
  const directory = process.env['TEST_ARTIFACT_DIR'] ?? 'test-results';
  try {
    await mkdir(directory, { recursive: true });
    for (const page of pages) {
      if (!page.isClosed())
        await page.screenshot({
          path: join(directory, 'failure-' + randomUUID() + '.png'),
          timeout: 5000,
        });
    }
  } catch (error) {
    console.warn('Could not capture test failure:', error);
  }
}
