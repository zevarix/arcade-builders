import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { captureFailure } from './browser-diagnostics.mts';

declare global {
  interface Window {
    readLayoutTrace?: () => unknown;
  }
}

// Both cases reload before asserting on page errors. Preserve the first observer
// failure while its document is still available. Never forward a raw page error.
const observerFailures = new WeakMap<Page, Promise<unknown>>();
function snapshot(page: Page) {
  return page.evaluate(() => window.readLayoutTrace?.()).catch(() => null);
}

export async function traceLayout(page: Page, versions: number[] = [7, 1]) {
  page.on('pageerror', (error) => {
    if (error.message.includes('ResizeObserver') && !observerFailures.has(page))
      observerFailures.set(page, snapshot(page));
  });
  await page.addInitScript((versions: number[]) => {
    document.addEventListener(
      'DOMContentLoaded',
      () => {
        const svg = document.querySelector<SVGSVGElement>('#layout');
        if (!svg?.parentElement) return;
        const pointer: object[] = [],
          layout: object[] = [];
        function record(events: object[], data: object) {
          if (events.length >= 32) events.shift();
          events.push({ ms: Math.round(performance.now()), ...data });
        }
        const box = () => {
          const b = svg.viewBox.baseVal;
          return [b.x, b.y, b.width, b.height];
        };
        const geometry = () => {
          const m = svg.getScreenCTM(),
            r = svg.getBoundingClientRect();
          return {
            ctm: m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null,
            bounds: [r.x, r.y, r.width, r.height],
            viewBox: box(),
            scroll: [scrollX, scrollY],
          };
        };
        for (const event of [
          'pointerdown',
          'pointermove',
          'pointerup',
          'pointercancel',
          'gotpointercapture',
          'lostpointercapture',
        ] as const) {
          document.addEventListener(
            event,
            (e) => {
              if (event === 'pointermove' && !e.buttons) return;
              const t = e.target;
              const target =
                !(t instanceof Element) || !svg.contains(t)
                  ? 'outside'
                  : t.closest('[data-id="b2"]')
                    ? 'b2'
                    : t.closest('.component')
                      ? 'component'
                      : 'layout';
              record(pointer, {
                event,
                target,
                id: e.pointerId,
                buttons: e.buttons,
                at: [e.clientX, e.clientY],
                captured: svg.hasPointerCapture(e.pointerId),
                editorX: document.querySelector<HTMLInputElement>('#part-x')?.valueAsNumber,
                // Avoid forcing layout on moves or while resize callbacks are running.
                ...(event === 'pointerdown' ? geometry() : {}),
              });
            },
            { capture: true, passive: true },
          );
        }
        const observer = new ResizeObserver((entries) => {
          for (const { target, contentRect } of entries)
            record(layout, {
              event: target === svg ? 'layout-resize' : 'canvas-resize',
              size: [contentRect.width, contentRect.height],
              viewBox: box(),
            });
        });
        observer.observe(svg);
        observer.observe(svg.parentElement);
        // Observe layout-affecting changes without wrapping application callbacks.
        const remove = document.getElementById('canvas-remove');
        const mutations = new MutationObserver((changes) => {
          record(layout, {
            event: 'mutation',
            viewBox: box(),
            layout: changes.some((c) => c.target === svg),
            removeButton: changes.some((c) => c.target === remove),
            guides: !!svg.querySelector('[data-viewport-guides]'),
          });
        });
        mutations.observe(svg, { attributes: true, attributeFilter: ['viewBox'], childList: true });
        if (remove)
          mutations.observe(remove, { attributes: true, attributeFilter: ['hidden', 'style'] });
        window.addEventListener('error', (e) => {
          if (e.message.includes('ResizeObserver')) record(layout, { event: 'observer-error' });
        });
        function savedX() {
          try {
            const source = versions
              .map((v) => localStorage.getItem('arcade-planner/design-v' + v))
              .find((value) => value !== null);
            if (!source) return null;
            const d: unknown = JSON.parse(source);
            if (d && typeof d === 'object' && 'parts' in d && Array.isArray(d.parts)) {
              const parts: unknown[] = d.parts;
              for (const part of parts)
                if (
                  part &&
                  typeof part === 'object' &&
                  'id' in part &&
                  part.id === 'b2' &&
                  'x' in part &&
                  typeof part.x === 'number'
                )
                  return part.x;
            }
          } catch {
            // Broken or inaccessible storage must not hide the original failure.
          }
          return null;
        }
        window.readLayoutTrace = () => ({
          pointer,
          layout,
          ...geometry(),
          viewport: [innerWidth, innerHeight],
          saved:
            document.getElementById('save-state')?.textContent === 'Saved locally on this device',
          savedB2X: savedX(),
        });
      },
      { once: true },
    );
  }, versions);
}

export async function captureLayoutFailure(
  page: Page,
  scenario: 'controller-drag' | 'connect-recesses',
) {
  try {
    const failure = await snapshot(page);
    const observer = await observerFailures.get(page);
    const out = JSON.stringify({ scenario, observer, failure });
    const directory = process.env['TEST_ARTIFACT_DIR'] ?? 'test-results';
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, scenario + '-' + randomUUID() + '.json'), out);
  } catch {
    console.warn('Could not save the layout trace.');
  }
  await captureFailure([page]);
}
