import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAccessibility } from '../accessibility.mts';
import { inStudio, exportCabinet } from '../legend-browser.mts';
import { required } from '../tooling-helpers.mts';
import { menu, studioChoice } from '../workspace.mts';
import { defaultDesign } from '../../.build/editor/model.mjs';
import { buildLegend } from '../../.build/editor/editor/legend-builder.mjs';
import { legends } from '../../.build/editor/editor/legend-catalog.mjs';
import {
  emptyArtwork,
  references,
  type ArtProject,
} from '../../.build/editor/editor/art-model.mjs';
import { buildArtArchive } from '../../.build/editor/editor/art-archive.mjs';
import { ArtSources } from '../../.build/editor/editor/art-sources.mjs';
import { newLink, gpEncoder } from '../../.build/editor/editor/wire-model.mjs';
import { cabinetPanels } from '../../.build/editor/editor/wire-targets.mjs';

void test('Auto wiring previews optional service loops and applies two cables in one undoable cabinet edit', () =>
  inStudio('desktop', async (p) => {
    await studioChoice(p, 'Cabinet');
    await p.click('#cab-example');
    await menu(p, 'Edit', 'Electronics Studio');
    for (const [kind, x] of [
      ['host', '3'],
      ['hub', '6'],
      ['usb', '10'],
    ] as const) {
      await p.click('#el-add-device');
      await p.selectOption('#el-kind', kind);
      await p.fill('#el-x', x);
      await p.fill('#el-y', '4');
      await p.fill('#el-z', '6');
      await p.click('#el-apply');
    }
    await p.press('#el-auto', 'Enter');
    assert.match(await p.innerText('#el-auto-summary'), /New connections · 2/);
    await p.fill('#el-auto-loop', '-1');
    assert.ok(await p.isDisabled('#el-auto-apply'));
    await p.keyboard.press('Escape');
    await p.locator('#el-auto-preview').waitFor({ state: 'detached' });
    assert.match(await p.innerText('#el-content'), /0 connections/);
    await p.press('#el-auto', 'Enter');
    await p.fill('#el-auto-loop', '2');
    assert.match(await p.innerText('#el-auto-preview'), /Estimate · 5 in/);
    await p.getByRole('button', { name: 'Show route' }).first().click();
    await p.locator('#el-auto-preview svg').waitFor();
    await checkAccessibility(p, 'Automatic route preview');
    await p.click('#el-auto-apply');
    await p.click('#el-auto');
    assert.ok(await p.isDisabled('#el-auto-apply'));
    await p.click('#el-auto-cancel');
    await p.keyboard.press('Escape');
    const saved = await exportCabinet(p);
    assert.deepEqual(
      saved.electronics?.leads.map((l) => [l.slack, l.cut]),
      [
        [2, null],
        [2, null],
      ],
    );
    await p.click('#cab-undo');
    assert.equal((await exportCabinet(p)).electronics?.leads.length, 0);
    await p.click('#cab-redo');
    assert.deepEqual(await exportCabinet(p), saved);
  }));

void test('Phone preview connects both dock slots to their assigned encoders in a reopened project', () =>
  inStudio('phone', async (p) => {
    const cabinet = await buildLegend(required(legends.find((l) => l.id === 'dock-32')));
    const docks = cabinetPanels(cabinet).filter((panel) => panel.id.startsWith('dock:'));
    assert.equal(docks.length, 2);
    const boards = docks.map((_, i) => ({ ...gpEncoder(), name: 'Stick ' + (i + 1) }));
    const links = docks.map((panel, i) => {
      const board = required(boards[i]);
      const signal = required(panel.targets.find((t) => t.kind === 'signal'));
      return {
        ...newLink(signal),
        board: board.id,
        pin: required(board.terminals[8]).id,
        tag: 'P' + (i + 1),
      };
    });
    const project: ArtProject = {
      version: 1,
      design: defaultDesign(),
      artwork: emptyArtwork(),
      cabinet,
      wiring: { boards: [...boards].reverse(), links },
    };
    const zip = await buildArtArchive(project, references(project), new ArtSources());
    await studioChoice(p, 'Wiring');
    await p.tap('#wire-tab-project');
    const [file] = await Promise.all([p.waitForEvent('filechooser'), p.tap('#art-open')]);
    await file.setFiles({
      name: 'dock.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(await zip.arrayBuffer()),
    });
    await p.tap('#art-confirm');
    await p.locator('#wire-panel').waitFor();
    await studioChoice(p, 'Cabinet');
    await p.tap('#cab-tab-cab-equipment');
    await p.tap('#cab-electronics');
    await p.tap('#el-draft');
    await p.tap('#el-auto');
    const text = await p.innerText('#el-auto-preview');
    assert.match(text, /Player 1 → Stick 1/);
    assert.match(text, /Player 2 → Stick 2/);
    assert.ok(await p.locator('#el-body').evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await checkAccessibility(p, 'Two automatic plug assignments on a phone');
    await p.tap('#el-auto-apply');
    await p.tap('#el-wiring');
    await p.locator('#el-dialog').waitFor({ state: 'detached' });
    await p.locator('#desk.wiring').waitFor();
    assert.equal(await p.inputValue('#wire-board'), boards[0]?.id);
  }));
