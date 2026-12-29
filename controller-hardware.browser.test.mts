import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { references, validateProject } from './.build/editor/editor/art-model.mjs';
import { buildArtArchive, openArtArchive } from './.build/editor/editor/art-archive.mjs';
import { ArtSources } from './.build/editor/editor/art-sources.mjs';
import { hardwarePositions } from './.build/editor/editor/controller-hardware-model.mjs';
import { checkAccessibility } from './tests/accessibility.mts';
import { hardwareFixture } from './tests/controller-hardware.mts';
import { inStudio } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';

for (const size of ['desktop', 'phone'] as const) {
  void test(
    'Controller board links, switch harnesses and shared Budget stay independent · ' + size,
    async () => {
      const project = await hardwareFixture();
      const zip = await buildArtArchive(project, references(project), new ArtSources());
      const rows = hardwarePositions(project);
      const left = required(rows[0]),
        right = required(rows[1]);
      await inStudio(size, async (p) => {
        await studioChoice(p, 'Wiring');
        await p.click('#wire-tab-project');
        const [file] = await Promise.all([p.waitForEvent('filechooser'), p.click('#art-open')]);
        await file.setFiles({
          name: 'sticks.zip',
          mimeType: 'application/zip',
          buffer: Buffer.from(await zip.arrayBuffer()),
        });
        await p.click('#art-confirm');
        await p.selectOption('#wire-panel', right.panel.id);
        await p.press('#wire-controller-studio', 'Enter');
        const root = p.locator('#controller-hardware');
        await root.waitFor();
        const cards = root.locator('.ch-board');
        assert.equal(await cards.count(), 2);
        for (const [i, row] of rows.entries()) {
          const card = cards.nth(i);
          assert.equal(await card.getAttribute('data-panel'), row.panel.id);
          assert.equal(await card.locator('.ch-path li').count(), 3);
          assert.match(await card.innerText(), /Micro-B plug/);
        }
        const confirm = cards.first().locator('[data-link-board]');
        if (size === 'phone') await confirm.tap();
        else await confirm.press('Enter');
        assert.equal(await cards.first().locator('.ch-status:focus').count(), 1);
        assert.match(await cards.first().innerText(), /Linked · one board in Combined/);
        assert.match(await cards.last().innerText(), /Unlinked/);
        assert.equal(await p.inputValue('#ch-panel'), right.panel.id);
        const id = await p.inputValue('#ch-lead');
        await p.selectOption('#ch-blade', '2.8 mm');
        await p.selectOption('#ch-socket', '4.8 mm');
        await p.selectOption('#ch-adapter', 'Direct');
        await p.press('#ch-save', 'Enter');
        assert.equal(await p.locator('#ch-save:focus').count(), 1);
        assert.match(await root.locator('.ch-switches').innerText(), /Mismatch/);
        await p.selectOption('#ch-panel', left.panel.id);
        assert.equal(await p.inputValue('#ch-blade'), 'unknown');
        await p.selectOption('#ch-panel', right.panel.id);
        await p.selectOption('#ch-lead', id);
        assert.equal(await p.inputValue('#ch-socket'), '4.8 mm');
        assert.match(await root.locator('.ch-switches').innerText(), /Mismatch/);
        assert.deepEqual(
          await root.evaluate((el: Element) =>
            [el, ...el.querySelectorAll('.ch-switches,.ch-board')]
              .filter((item) => item.scrollWidth > item.clientWidth + 1)
              .map((item) => item.className),
          ),
          [],
        );
        await checkAccessibility(p, 'Linked and unlinked controller hardware · ' + size);
        await p.keyboard.press('Escape');
        await root.waitFor({ state: 'detached' });
        await p.click('#wire-tab-project');
        const download = p.waitForEvent('download');
        await p.click('#art-zip');
        const bytes = await readFile(required(await (await download).path()));
        const saved = await openArtArchive(
          new Blob([bytes]),
          validateProject,
          references,
          new ArtSources(),
        );
        assert.deepEqual(
          saved.wiring?.boards.flatMap((b) => (b.mount ? [b.mount.panel] : [])),
          [left.panel.id],
        );
        assert.deepEqual(
          saved.wiring?.links.flatMap((l) => (l.disconnect ? [l.id] : [])),
          [id],
        );
        await studioChoice(p, 'Budget');
        await p.locator('[data-item="wiring:wire"]').waitFor();
        assert.equal(await p.locator('[data-item^="pcb:controller-"]').count(), 2);
        const encoder = p.locator('[data-item^="wiring:board:"]');
        assert.equal(await encoder.count(), 1);
        assert.equal(
          await encoder.getAttribute('data-item'),
          'wiring:board:' + required(right.encoder).id,
        );
      });
    },
  );
}
