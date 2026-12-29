import type { ArtProject } from './art-model.mjs';
import { assemblyManual, documentSource } from './build-manual.mjs';
import { documentationPackage, options } from './build-print-pack.mjs';
import { publicCopy, type Privacy } from './build-privacy.mjs';
import { errorMessage, units } from './dom.mjs';
import { download } from './downloads.mjs';

export function documentation(
  host: HTMLElement,
  p: ArtProject,
  privacy: () => Privacy,
  say: (message: string, problem?: boolean) => void,
  omitted: Set<string>,
): void {
  const intro = document.createElement('p');
  intro.className = 'build-note';
  intro.textContent =
    'Open the HTML manual offline and print in your browser. For a ZIP, choose sections and extract the files together. Start with index.html.';
  if (p.workshop)
    intro.append(
      ' To include private workshop stock and cut order, select Fabrication references, Evidence and workshop records, and all three private groups. Select Part and wire labels for stock tags. Cabinet → Workshop Ready → Shop packet ZIP also includes paper patterns.',
    );
  const fields = document.createElement('fieldset');
  fields.className = 'build-fields';
  const legend = document.createElement('legend');
  legend.textContent = 'Include in ZIP';
  fields.append(legend);
  const inputs = options.map(([key, title]) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !omitted.has(key);
    input.onchange = () => {
      if (input.checked) omitted.delete(key);
      else omitted.add(key);
    };
    input.id = 'build-doc-' + key;
    label.append(input, ' ' + title);
    fields.append(label);
    return { key, input };
  });
  const selected = () => inputs.filter((v) => v.input.checked).map((v) => v.key);
  const notice = document.createElement('p');
  notice.className = 'build-note';
  notice.textContent =
    'Design dimensions, labels, routing and connector instructions may appear in shared sheets. Private records need both Evidence and the matching sharing permission. Check labels before sharing.';
  const summary = document.createElement('p');
  summary.id = 'build-doc-summary';
  summary.setAttribute('aria-live', 'polite');
  const actions = document.createElement('div');
  actions.className = 'build-row';
  const manual = document.createElement('button');
  manual.id = 'build-manual';
  manual.type = 'button';
  manual.textContent = 'Download assembly manual';
  const zip = document.createElement('button');
  zip.id = 'build-docs';
  zip.type = 'button';
  zip.className = 'primary';
  zip.textContent = 'Download documentation ZIP';
  actions.append(manual, zip);
  host.append(intro, fields, notice, summary, actions);

  function refresh() {
    const count = selected().length;
    summary.textContent = count
      ? count + ' of ' + options.length + ' sections selected.'
      : 'Choose a section for the ZIP.';
    zip.disabled = !count || fields.disabled;
  }
  async function save(standalone: boolean) {
    if (fields.disabled) return;
    fields.disabled = manual.disabled = zip.disabled = true;
    const permissions = { ...privacy() };
    const unit = units();
    const dialog = host.closest('dialog');
    say(standalone ? 'Preparing manual…' : 'Preparing documentation…');
    try {
      const contents = standalone
        ? assemblyManual(
            await documentSource(
              p,
              selected().includes('evidence') ? permissions : publicCopy(),
              unit,
            ),
          )
        : await documentationPackage(p, permissions, unit, selected());
      if (!manual.isConnected || (dialog && !dialog.open)) return;
      const now = privacy();
      if (
        permissions.notes !== now.notes ||
        permissions.costs !== now.costs ||
        permissions.measurements !== now.measurements
      )
        throw Error('Sharing choices changed. Start the download again.');
      if (standalone) download(contents, 'text/html;charset=utf-8', 'arcade-assembly-manual.html');
      else download(contents, 'application/zip', 'arcade-build-docs.zip');
      say(
        standalone
          ? 'Manual downloaded. Open the HTML file to print.'
          : 'Documentation downloaded. Extract the ZIP and open index.html.',
      );
    } catch (error) {
      say(errorMessage(error), true);
    } finally {
      fields.disabled = manual.disabled = false;
      refresh();
    }
  }
  fields.addEventListener('change', refresh);
  manual.addEventListener('click', () => void save(true));
  zip.addEventListener('click', () => void save(false));
  refresh();
}
