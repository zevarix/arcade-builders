import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inStudio, openGallery, exportCabinet } from './tests/legend-browser.mts';
import { required } from './tests/tooling-helpers.mts';
import { studioChoice } from './tests/workspace.mts';
import { Geo } from './.build/editor/editor/outline-math.mjs';

for (const device of ['desktop', 'phone'] as const)
  void test('Cabinet rail, history and saved project recovery on ' + device, () =>
    inStudio(device, async (p) => {
      const gallery = await openGallery(p);
      await gallery.locator('[data-preset="mk2"]').click();
      await gallery.locator('.primary:enabled').click();
      await gallery.waitFor({ state: 'hidden' });
      const button = (key: string) => p.locator('#cab-' + key);
      for (const key of [
        'edit-history',
        'outline-side',
        'outline-box',
        'outline-top',
        'undo',
        'redo',
        'save',
        'viewport',
      ]) {
        const r = required(await button(key).boundingBox());
        const size = required(p.viewportSize());
        assert.ok(
          r.x >= 0 && r.x + r.width <= size.width + 1 && r.width >= 24 && r.height >= 24,
          key,
        );
      }
      const edit = async (layer: string, value: string) => {
        await button('outline-' + layer).click();
        const input = p.locator('#outline-width');
        await p.locator('#outline-editor[open]').waitFor();
        if (!(await input.isVisible())) await p.locator('#outline-inspect').click();
        await input.fill(value);
        await input.press('Tab');
        await p.locator('#outline-apply').click();
        await p.locator('#outline-editor').waitFor({ state: 'hidden' });
      };
      await edit('top', '44');
      await edit('box', '40');
      await button('construction').press('Enter');
      await p.selectOption('#cut-panel', 'deck');
      assert.ok(await p.locator('#cut-stock').isDisabled());
      assert.equal(await p.locator('#cut-stock').inputValue(), '0.75');
      assert.ok(await p.locator('#cut-save-stock').isHidden());
      await p.keyboard.press('Escape');
      const width = async () => Geo.bounds(required((await exportCabinet(p)).geometry).top).w;
      await button('edit-history').click();
      assert.match(await button('timeline').innerText(), /Top panel/);
      await button('step-0').click();
      assert.notEqual(await width(), 44);
      await button('edit-history').click();
      await button('step-2').click();
      assert.equal(await width(), 44);
      await button('undo').click();
      assert.notEqual(Geo.bounds(required((await exportCabinet(p)).geometry).box).w, 40);
      await button('redo').click();
      await button('save').click();
      await p.waitForFunction(() =>
        document.getElementById('cab-status')?.textContent?.includes('Local revision'),
      );
      await p.reload();
      const resume = p.locator('#resume-cabinet');
      await resume.waitFor({ state: 'attached' });
      await p.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
      await studioChoice(p, 'Artwork');
      await p.locator('#desk.artwork').waitFor();
      await studioChoice(p, 'Controller');
      await p.locator('#desk:not(.artwork)').waitFor();
      await p.waitForFunction(() => !document.getElementById('resume-cabinet')?.hidden);
      if (await resume.isVisible()) await resume.click();
      else await studioChoice(p, 'Cabinet');
      await button('outline-top').waitFor();
      const restored = await exportCabinet(p);
      assert.equal(Geo.bounds(required(restored.geometry).box).w, 40);
      assert.equal(Geo.bounds(required(restored.geometry).top).w, 44);
      assert.equal(restored.shell.width, 32);
      assert.ok(await button('undo').isDisabled());
    }),
  );
