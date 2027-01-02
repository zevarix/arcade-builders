// Lazy Shopping & Procurement Studio modal (#792).
// Provides offline multi-quote management, lazy #771 curated offer import, supplier terms,
// manual order/receipt ledger, consolidated vs split basket comparison, lock pinning,
// #716/#772 hardware substitution preview/blocking, stale-plan recovery, and one-step
// atomic reversible apply. Never performs remote checkout, live fetching, or auto-install.
import type { ArtProject } from './art-model.mjs';
import { $, errorMessage, loadStyles, showDialog } from './dom.mjs';
import { download } from './downloads.mjs';
import { button, node } from './legend-elements.mjs';
import type { ProcurementBasket } from './procurement-baskets.mjs';
import {
  cancelOrder,
  deriveProcurementDemand,
  recordOrder,
  recordOrderReceipt,
  type DemandLineDetail,
} from './procurement-demand.mjs';
import {
  QUOTE_AVAILABILITIES,
  QUOTE_MATCH_STATUSES,
  addCatalogQuoteNonDestructively,
  assessQuoteForRequirement,
  emptyProcurementState,
  importCatalogOfferAsQuote,
  isSafeProcurementUrl,
  markQuoteRetired,
  selectQuoteForRequirement,
  setQuoteExcluded,
  validateProcurementQuote,
  validateProcurementState,
  validateSupplierTerms,
  type ProcurementObjective,
  type ProcurementQuote,
  type ProcurementState,
  type SupplierTerms,
} from './procurement-model.mjs';
import {
  NON_AUTOMATED_DISCLOSURE,
  applyBasketToState,
  applyProcurementPlan,
  computeDemandRevision,
  previewProcurementPlan,
  refreshProcurementSnapshots,
  type PlanLineChangeKind,
  type ProcurementPlanPreview,
} from './procurement-preview.mjs';

export interface ProcurementStudioOptions {
  readonly current: () => ArtProject;
  readonly apply: (next: ArtProject) => Promise<void> | void;
  readonly focusRequirementId?: string | undefined;
  readonly trigger?: HTMLElement | null | undefined;
  readonly onExport?: ((kind: 'csv' | 'html', project: ArtProject) => void) | undefined;
}

type TabKey = 'quotes' | 'orders' | 'compare';

let stylesPromise: Promise<void> | undefined;

const CHANGE_LABELS: Readonly<Record<PlanLineChangeKind, string>> = {
  unchanged: 'Unchanged',
  'seller-switch': 'Seller switch (purchasing only)',
  'hardware-substitution': 'Hardware substitution (blocked)',
  'pack-or-terms': 'Pack / terms update',
  'selection-added': 'Selection added',
  'selection-cleared': 'Selection cleared',
  'exclusion-changed': 'Exclusion changed',
};

function todayIso(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function slugId(raw: string, fallback: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return s || fallback;
}

function moneyText(amount: number | null, currency: string | null): string {
  if (amount === null) return 'Unknown';
  const c = currency ?? '';
  if (!c) return amount.toFixed(2);
  return c === 'USD' ? `$${amount.toFixed(2)}` : `${c} ${amount.toFixed(2)}`;
}

function deltaText(delta: number | null, currency: string): string {
  if (delta === null) return 'Unknown';
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
  const abs = Math.abs(delta).toFixed(2);
  return currency === 'USD' ? `${sign}$${abs}` : `${sign}${currency} ${abs}`;
}

function qtyText(n: number | null, unit = ''): string {
  if (n === null) return 'Unknown';
  const num = String(Number(n.toPrecision(10)));
  return unit && unit !== 'each' ? `${num} ${unit}` : num;
}

function badge(text: string, tone: 'ok' | 'warn' | 'conflict' | 'info' | '' = ''): HTMLSpanElement {
  return node('span', tone ? 'ps-badge ' + tone : 'ps-badge', text);
}

function callout(
  title: string,
  lines: readonly string[],
  tone: 'ok' | 'warn' | 'conflict' | 'info' | '' = '',
  id?: string,
): HTMLDivElement {
  const box = node('div', tone ? 'ps-callout ' + tone : 'ps-callout');
  if (id) box.id = id;
  box.append(node('strong', '', title));
  if (lines.length === 1 && lines[0]) box.append(node('p', '', lines[0]));
  else if (lines.length > 1) {
    const ul = node('ul', 'ps-list');
    for (const line of lines) ul.append(node('li', '', line));
    box.append(ul);
  }
  return box;
}

function field(labelText: string, control: HTMLElement): HTMLLabelElement {
  const wrap = node('label', 'ps-field', labelText);
  wrap.append(control);
  return wrap;
}

function inputEl(id: string, type = 'text', value = ''): HTMLInputElement {
  const el = node('input');
  el.id = id;
  el.type = type;
  el.value = value;
  return el;
}

function selectEl(id: string): HTMLSelectElement {
  const el = node('select');
  el.id = id;
  return el;
}

function optNumber(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`Invalid number "${t}".`);
  return n;
}

function makeTable(
  captionText: string,
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  id?: string,
): HTMLDivElement {
  const wrap = node('div', 'ps-table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', captionText);
  const tbl = node('table');
  if (id) tbl.id = id;
  tbl.append(node('caption', '', captionText));
  const head = tbl.createTHead().insertRow();
  for (const h of headers) {
    const th = node('th', '', h);
    th.scope = 'col';
    head.append(th);
  }
  const tbody = tbl.createTBody();
  for (const row of rows) {
    const tr = tbody.insertRow();
    for (const cell of row) tr.insertCell().textContent = cell;
  }
  wrap.append(tbl);
  return wrap;
}

function positionGroups(lines: readonly DemandLineDetail[]): readonly string[] {
  const groups = new Set<string>();
  for (const line of lines) {
    const m = line.position.match(/Player\s*\d+/gi);
    if (m) for (const tok of m) groups.add(tok.replace(/\s+/g, ' '));
    if (/cabinet/i.test(line.position)) groups.add('Cabinet');
  }
  return [...groups].sort();
}

function uniqueQuoteId(
  reqId: string,
  supplierId: string,
  quotes: readonly ProcurementQuote[],
): string {
  const taken = new Set(quotes.map((q) => q.id));
  const base = `priv:${slugId(supplierId, 'seller')}:${slugId(reqId, 'item')}`.slice(0, 220);
  if (!taken.has(base)) return base;
  for (let i = 2; i <= quotes.length + 5; i++) {
    const cand = `${base}-${i}`;
    if (!taken.has(cand)) return cand;
  }
  return `${base}-${Date.now()}`;
}

export async function openProcurementStudio(options: ProcurementStudioOptions): Promise<void> {
  const opened = options.current();
  stylesPromise ??= loadStyles('./procurement.css').catch((err: unknown) => {
    stylesPromise = undefined;
    throw err;
  });
  await stylesPromise;
  if (
    options.current() !== opened ||
    (options.trigger && !options.trigger.isConnected) ||
    document.getElementById('procurement-studio')
  ) {
    return;
  }

  const returnFocus =
    options.trigger ??
    (document.activeElement instanceof HTMLElement ? document.activeElement : null);

  let draft: ProcurementState = opened.records?.procurement
    ? validateProcurementState(structuredClone(opened.records.procurement))
    : emptyProcurementState();
  let baselineRevision = computeDemandRevision(
    deriveProcurementDemand(opened, opened.records?.procurement),
  );
  let compatGroups: readonly { readonly label: string; readonly checks: readonly string[] }[] = [];
  const unlockedIds = new Set<string>();
  let tab: TabKey = 'quotes';
  let filterText = '';
  let filterPos = '';
  let selectedReqId =
    options.focusRequirementId && options.focusRequirementId !== '__procurement__'
      ? options.focusRequirementId
      : '';
  let selectedSupplierId = '';
  let busy = false;

  const dialog = node('dialog');
  dialog.id = 'procurement-studio';
  const eyebrow = node('p', 'eyebrow', 'Offline supplier comparison & order planning');
  const title = node('h1', '', 'Shopping & Procurement Studio');
  title.id = 'proc-title';
  dialog.setAttribute('aria-labelledby', title.id);

  const body = node('div', 'dialog-body');
  const disclosure = callout(
    'Offline planning only',
    [NON_AUTOMATED_DISCLOSURE],
    'info',
    'proc-disclosure',
  );

  const nav = node('div', 'ps-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', 'Procurement studio sections');
  const tabDefs: readonly (readonly [TabKey, string])[] = [
    ['quotes', 'Quotes & Suppliers'],
    ['orders', 'Orders & Stock'],
    ['compare', 'Compare & Preview Plan'],
  ];
  const tabButtons = tabDefs.map(([key, label]) => {
    const b = button(label, () => {
      if (tab === key) return;
      tab = key;
      render();
    });
    b.id = `proc-tab-${key}`;
    nav.append(b);
    return { key, b };
  });

  const pane = node('div', 'ps-stack');
  pane.id = 'proc-pane';
  body.append(disclosure, nav, pane);

  const footer = node('div', 'ps-footer');
  const status = node('p', 'ps-status');
  status.id = 'proc-status';
  status.setAttribute('role', 'status');
  const say = (msg: string, problem = false): void => {
    status.textContent = msg;
    status.classList.toggle('problem', problem);
  };

  function triggerExport(kind: 'csv' | 'html'): void {
    if (options.onExport) {
      options.onExport(kind, options.current());
      return;
    }
    const snapProject = options.current();
    const snapDraft = draft;
    const snapRev = computeDemandRevision(
      deriveProcurementDemand(snapProject, snapProject.records?.procurement),
    );
    const filterDesc = [filterPos, filterText.trim()].filter(Boolean).join(' · ');
    const exportOpts = {
      privacy: 'private-order-list' as const,
      objective: snapDraft.objective,
      uiFilterActive: Boolean(filterDesc),
      uiFilterDescription: filterDesc || undefined,
    };
    say(kind === 'csv' ? 'Preparing private supplier CSV…' : 'Preparing private printable sheet…');
    void import('./procurement-output.mjs')
      .then(({ procurementCsv, procurementSheetHtml }) => {
        if (!dialog.isConnected) return;
        if (kind === 'csv') {
          download(
            procurementCsv(snapProject, snapDraft, exportOpts),
            'text/csv;charset=utf-8',
            `procurement-order-list-${snapRev}.csv`,
          );
          say('Exported complete private supplier CSV (keep local; shareable copies omit quotes).');
        } else {
          download(
            procurementSheetHtml(snapProject, snapDraft, exportOpts),
            'text/html;charset=utf-8',
            `procurement-order-list-${snapRev}.html`,
          );
          say('Prepared complete private printable shopping sheet (keep local).');
        }
      })
      .catch((e: unknown) => {
        if (dialog.isConnected) say(errorMessage(e), true);
      });
  }

  const csvBtn = button('Export CSV', () => triggerExport('csv'));
  csvBtn.dataset['procurementExport'] = 'csv';
  const htmlBtn = button('Print plan', () => triggerExport('html'));
  htmlBtn.dataset['procurementExport'] = 'html';

  const cancelBtn = button('Cancel', () => {
    if (!busy) dialog.close();
  });
  cancelBtn.id = 'proc-cancel';

  const applyBtn = button(
    'Apply shopping plan',
    () => {
      if (busy) return;
      busy = true;
      say('Applying shopping plan…');
      try {
        const res = applyProcurementPlan(options.current(), draft, {
          expectedDemandRevision: baselineRevision,
          unlockedRequirementIds: [...unlockedIds],
          compatibilityGroups: compatGroups,
        });
        void Promise.resolve(options.apply(res.project))
          .then(() => {
            busy = false;
            dialog.close();
          })
          .catch((e: unknown) => {
            busy = false;
            say(errorMessage(e), true);
            render();
          });
      } catch (e) {
        busy = false;
        say(errorMessage(e), true);
        render();
      }
    },
    'primary',
  );
  applyBtn.id = 'proc-apply';

  const footerActions = node('div', 'ps-row');
  footerActions.append(csvBtn, htmlBtn, cancelBtn, applyBtn);
  footer.append(status, footerActions);

  dialog.append(eyebrow, title, body, footer);
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
  };
  dialog.onclose = () => {
    dialog.remove();
    if (returnFocus?.isConnected) returnFocus.focus();
  };

  if (opened.cabinet) {
    const cab = opened.cabinet;
    void Promise.all([import('./first-compatibility.mjs'), import('./ready-record.mjs')])
      .then(([{ compatibility }, { newWorkshop }]) => {
        if (!dialog.isConnected || options.current() !== opened) return;
        compatGroups = compatibility(
          cab,
          opened.workshop?.record ?? newWorkshop(cab, ''),
          'in',
          opened.design,
          opened,
        );
        render();
      })
      .catch(() => {
        // Optional #716 context unavailable; core #772 and terminal checks remain active.
      });
  }

  function getPreview(): ProcurementPlanPreview {
    return previewProcurementPlan(options.current(), draft, {
      expectedDemandRevision: baselineRevision,
      unlockedRequirementIds: [...unlockedIds],
      compatibilityGroups: compatGroups,
    });
  }

  function setDraft(next: ProcurementState, message?: string): void {
    draft = validateProcurementState(next);
    if (message !== undefined) say(message, false);
    render();
  }

  function toggleRequirementLock(reqId: string): void {
    const existing = draft.selections.find((s) => s.requirementId === reqId);
    const nextLocked = !(existing?.locked ?? false);
    if (nextLocked) unlockedIds.delete(reqId);
    else unlockedIds.add(reqId);
    const selections = existing
      ? draft.selections.map((s) => (s.requirementId === reqId ? { ...s, locked: nextLocked } : s))
      : [
          ...draft.selections,
          { requirementId: reqId, acceptedQuoteId: null, locked: nextLocked, excluded: false },
        ];
    setDraft(
      { ...draft, selections },
      nextLocked ? 'Selection locked against basket overwrite.' : 'Selection unlocked.',
    );
  }

  function renderQuotesTab(preview: ProcurementPlanPreview): void {
    const demand = preview.proposedDemand;
    const allLines = demand.lines.filter((l) => !l.excluded);
    const posOpts = positionGroups(allLines);
    const q = filterText.trim().toLowerCase();
    const filtered = allLines.filter((l) => {
      if (filterPos && !l.position.toLowerCase().includes(filterPos.toLowerCase())) return false;
      if (
        q &&
        ![l.label, l.requirementId, l.position, l.variantId ?? ''].some((t) =>
          t.toLowerCase().includes(q),
        )
      ) {
        return false;
      }
      return true;
    });

    if (!filtered.some((l) => l.requirementId === selectedReqId)) {
      selectedReqId =
        filtered.find((l) => l.requirementId.startsWith('wiring:board:'))?.requirementId ??
        filtered.find((l) => l.remainingToBuyUnits !== 0)?.requirementId ??
        filtered[0]?.requirementId ??
        '';
    }
    const activeLine = filtered.find((l) => l.requirementId === selectedReqId);

    // 1. Requirement selector card
    const filterCard = node('section', 'ps-card');
    filterCard.append(node('h2', '', '1. Requirement & competing quotes'));
    const search = inputEl('proc-filter-text', 'search', filterText);
    search.placeholder = 'Filter by item, variant, or position';
    search.oninput = () => {
      filterText = search.value;
      render();
    };
    const posSel = selectEl('proc-filter-pos');
    posSel.append(new Option('All positions', ''));
    for (const p of posOpts) posSel.append(new Option(p, p));
    posSel.value = filterPos;
    posSel.onchange = () => {
      filterPos = posSel.value;
      render();
    };
    const reqSel = selectEl('proc-req-select');
    for (const line of filtered) {
      const qCount = draft.quotes.filter(
        (item) => item.requirementId === line.requirementId,
      ).length;
      const optLabel = [
        line.label,
        line.position,
        `Need ${qtyText(line.grossNeeded, line.unit)}`,
        `${qCount} quote${qCount === 1 ? '' : 's'}`,
      ]
        .filter(Boolean)
        .join(' · ');
      reqSel.append(new Option(optLabel, line.requirementId));
    }
    reqSel.value = selectedReqId;
    reqSel.disabled = filtered.length === 0;
    reqSel.onchange = () => {
      selectedReqId = reqSel.value;
      render();
    };
    const topGrid = node('div', 'ps-grid');
    topGrid.append(field('Search requirements', search), field('Filter by position', posSel));
    filterCard.append(topGrid, field('Active requirement', reqSel));

    if (activeLine) {
      const sel = draft.selections.find((s) => s.requirementId === activeLine.requirementId);
      const summary = node('div', 'ps-item');
      summary.id = 'proc-req-summary';
      const head = node('div', 'ps-head');
      head.append(
        node('strong', '', `${activeLine.label} (${activeLine.requirementId})`),
        badge(
          activeLine.variantId ?? 'Generic / unpinned variant',
          activeLine.variantId ? 'info' : 'warn',
        ),
      );
      summary.append(
        head,
        node(
          'p',
          'ps-meta',
          [
            `Position: ${activeLine.position || 'Project'}`,
            `Gross: ${qtyText(activeLine.grossNeeded, activeLine.unit)}`,
            `On hand: ${qtyText(activeLine.onHand, activeLine.unit)}`,
            activeLine.kitSupplied
              ? `Kit: ${qtyText(activeLine.kitSupplied, activeLine.unit)}`
              : '',
            `Committed: ${qtyText(activeLine.committedUnits, activeLine.unit)}`,
            `Received: ${qtyText(activeLine.receivedUnits, activeLine.unit)}`,
            `Remaining: ${qtyText(activeLine.remainingToBuyUnits, activeLine.unit)}`,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      );
      const reqBtns = node('div', 'ps-row');
      const lockBtn = button(sel?.locked ? 'Unlock selection' : 'Lock selection', () =>
        toggleRequirementLock(activeLine.requirementId),
      );
      lockBtn.id = 'proc-req-lock';
      lockBtn.setAttribute('aria-pressed', String(sel?.locked ?? false));
      reqBtns.append(lockBtn);
      if (sel?.acceptedQuoteId) {
        const clearBtn = button('Clear selection', () => {
          try {
            setDraft(
              selectQuoteForRequirement(draft, activeLine.requirementId, null, {
                revision: demand.revision,
                unit: activeLine.unit,
                qty: activeLine.grossNeeded,
                variantId: activeLine.variantId,
              }),
              `Cleared quote selection for ${activeLine.label}.`,
            );
          } catch (e) {
            say(errorMessage(e), true);
          }
        });
        clearBtn.id = 'proc-clear-selection';
        reqBtns.append(clearBtn);
      }
      const importBtn = button('Import curated #771 catalog offers…', () => {
        void import('../hardware/supplier-catalog.mjs')
          .then(({ supplierCatalog }) => {
            if (!dialog.isConnected) return;
            const matches = activeLine.variantId
              ? supplierCatalog.offersForVariant(activeLine.variantId)
              : supplierCatalog.dataset.offers
                  .filter((o) =>
                    o.title
                      .toLowerCase()
                      .includes(activeLine.label.toLowerCase().split(' ')[0] ?? ''),
                  )
                  .slice(0, 6);
            if (!matches.length) {
              say(
                `No curated #771 offers matched "${activeLine.variantId ?? activeLine.label}". Add a private quote below.`,
              );
              return;
            }
            let next = draft;
            for (const offer of matches) {
              const qObj = importCatalogOfferAsQuote(
                offer,
                activeLine.requirementId,
                activeLine.unit,
                next.quotes,
              );
              next = addCatalogQuoteNonDestructively(next, qObj);
            }
            setDraft(
              next,
              `Imported ${matches.length} curated catalog reference${matches.length === 1 ? '' : 's'} (prices stay Unknown until you enter a dated quote).`,
            );
          })
          .catch((e: unknown) => {
            if (dialog.isConnected) say(errorMessage(e), true);
          });
      });
      importBtn.id = 'proc-import-catalog';
      reqBtns.append(importBtn);
      summary.append(reqBtns);
      filterCard.append(summary);

      // Existing quotes list for this requirement
      const reqQuotes = draft.quotes.filter(
        (item) => item.requirementId === activeLine.requirementId,
      );
      const qList = node('div', 'ps-stack');
      qList.id = 'proc-quotes-list';
      if (!reqQuotes.length) {
        qList.append(
          node(
            'p',
            'ps-meta',
            'No quotes recorded for this requirement yet. Add competing seller quotes below.',
          ),
        );
      } else {
        const termsBySup = new Map(draft.suppliers.map((s) => [s.supplierId, s] as const));
        for (const quote of reqQuotes) {
          const isSelected = sel?.acceptedQuoteId === quote.id;
          const assess = assessQuoteForRequirement(
            quote,
            {
              requirementId: activeLine.requirementId,
              unit: activeLine.unit,
              variantId: activeLine.variantId,
            },
            { asOfDate: draft.asOfDate ?? null, supplierTerms: termsBySup.get(quote.supplierId) },
          );
          const item = node('div', isSelected ? 'ps-item selected' : 'ps-item');
          item.dataset['quoteId'] = quote.id;
          const qHead = node('div', 'ps-head');
          qHead.append(
            node('strong', '', `${quote.supplierName} — ${quote.label}`),
            node('div', 'ps-row'),
          );
          const badges = qHead.lastElementChild;
          if (badges) {
            badges.append(
              badge(
                quote.matchStatus,
                quote.matchStatus === 'exact-match'
                  ? 'ok'
                  : quote.matchStatus === 'incompatible'
                    ? 'conflict'
                    : 'warn',
              ),
              badge(
                quote.availability,
                quote.availability === 'in-stock'
                  ? 'ok'
                  : quote.availability === 'retired' || quote.availability === 'out-of-stock'
                    ? 'conflict'
                    : 'warn',
              ),
            );
            if (isSelected) badges.append(badge('Selected', 'info'));
            if (quote.excluded) badges.append(badge('Excluded', 'warn'));
          }
          item.append(
            qHead,
            node(
              'p',
              'ps-meta',
              [
                `Pack of ${qtyText(quote.packQty, quote.unit)}`,
                `Price: ${moneyText(quote.packPrice, quote.currency)}`,
                quote.variantId ? `Variant: ${quote.variantId}` : '',
                quote.sku ? `SKU: ${quote.sku}` : '',
                quote.quoteDate ? `Dated ${quote.quoteDate}` : '',
                quote.validUntil ? `Valid until ${quote.validUntil}` : '',
              ]
                .filter(Boolean)
                .join(' · '),
            ),
          );
          if (assess.notes.length) {
            item.append(node('p', 'ps-meta', assess.notes.join(' ')));
          }
          const qBtns = node('div', 'ps-row');
          const pickBtn = button(isSelected ? 'Selected' : 'Select for line', () => {
            try {
              const next = selectQuoteForRequirement(draft, activeLine.requirementId, quote.id, {
                revision: demand.revision,
                unit: activeLine.unit,
                qty: activeLine.grossNeeded,
                variantId: activeLine.variantId,
              });
              setDraft(
                next,
                `Staged "${quote.supplierName}" for ${activeLine.label}. Check Compare & Preview Plan.`,
              );
            } catch (e) {
              say(errorMessage(e), true);
            }
          });
          pickBtn.dataset['procSelectQuote'] = quote.id;
          pickBtn.setAttribute('aria-pressed', String(isSelected));
          const exclBtn = button(quote.excluded ? 'Restore quote' : 'Exclude quote', () => {
            try {
              setDraft(
                setQuoteExcluded(draft, quote.id, !quote.excluded),
                quote.excluded ? `Restored "${quote.label}".` : `Excluded "${quote.label}".`,
              );
            } catch (e) {
              say(errorMessage(e), true);
            }
          });
          exclBtn.dataset['procExcludeQuote'] = quote.id;
          const retireBtn = button('Mark retired', () => {
            try {
              setDraft(markQuoteRetired(draft, quote.id), `Marked "${quote.label}" retired.`);
            } catch (e) {
              say(errorMessage(e), true);
            }
          });
          retireBtn.dataset['procRetireQuote'] = quote.id;
          retireBtn.disabled = quote.availability === 'retired';
          qBtns.append(pickBtn, exclBtn, retireBtn);
          item.append(qBtns);
          qList.append(item);
        }
      }
      filterCard.append(qList);
    }
    pane.append(filterCard);

    // 2. Add private dated quote form
    if (activeLine) {
      const qCard = node('section', 'ps-card');
      qCard.id = 'proc-quote-form';
      qCard.append(node('h2', '', '2. Add private dated quote'));
      const qSup = inputEl('proc-q-supplier', 'text', '');
      qSup.placeholder = 'e.g. Focus Attack';
      const qLabel = inputEl('proc-q-label', 'text', activeLine.label);
      const qSku = inputEl('proc-q-sku', 'text', '');
      const qVar = inputEl('proc-q-variant', 'text', activeLine.variantId ?? '');
      const qMatch = selectEl('proc-q-match');
      for (const m of QUOTE_MATCH_STATUSES) qMatch.append(new Option(m, m));
      const qUnit = inputEl('proc-q-unit', 'text', activeLine.unit || 'each');
      const qPack = inputEl('proc-q-pack', 'number', '1');
      qPack.min = '0.001';
      qPack.step = 'any';
      const qCur = inputEl('proc-q-currency', 'text', options.current().budget?.currency ?? 'USD');
      qCur.maxLength = 3;
      const qPrice = inputEl('proc-q-price', 'number', '');
      qPrice.min = '0';
      qPrice.step = '0.01';
      qPrice.placeholder = 'Leave blank if unknown';
      const qDate = inputEl('proc-q-date', 'date', todayIso());
      const qValid = inputEl('proc-q-valid', 'date', '');
      const qAvail = selectEl('proc-q-avail');
      for (const a of QUOTE_AVAILABILITIES) qAvail.append(new Option(a, a));
      const qUrl = inputEl('proc-q-url', 'url', '');
      qUrl.placeholder = 'https://… (optional)';
      const qNotes = inputEl('proc-q-notes', 'text', '');
      qNotes.placeholder = 'Private notes (stripped when sharing without notes)';

      const g1 = node('div', 'ps-grid-3');
      g1.append(
        field('Supplier name', qSup),
        field('Offer label', qLabel),
        field('SKU (optional)', qSku),
        field('Variant ID', qVar),
        field('Match status', qMatch),
        field('Availability', qAvail),
        field('Unit', qUnit),
        field('Pack size', qPack),
        field('Currency (ISO)', qCur),
        field('Pack price', qPrice),
        field('Quote date', qDate),
        field('Valid until (optional)', qValid),
      );
      const g2 = node('div', 'ps-grid');
      g2.append(field('Offer URL (http/https)', qUrl), field('Private notes', qNotes));
      const addQuoteBtn = button(
        'Add private quote',
        () => {
          try {
            const supName = qSup.value.trim();
            if (!supName) throw new Error('Enter a supplier name.');
            const rawUrl = qUrl.value.trim();
            if (rawUrl && !isSafeProcurementUrl(rawUrl)) {
              throw new Error(
                'URL must be a safe http:// or https:// address without credentials.',
              );
            }
            const supplierId = slugId(supName, 'supplier');
            const matchStatus =
              QUOTE_MATCH_STATUSES.find((m) => m === qMatch.value) ?? 'exact-match';
            const availability = QUOTE_AVAILABILITIES.find((a) => a === qAvail.value) ?? 'in-stock';
            const packQty = optNumber(qPack.value);
            if (packQty === null || packQty <= 0) throw new Error('Pack size must be positive.');
            const packPrice = optNumber(qPrice.value);
            const variantId = qVar.value.trim() || null;
            const validUntil = qValid.value.trim() || null;
            const quote = validateProcurementQuote({
              id: uniqueQuoteId(activeLine.requirementId, supplierId, draft.quotes),
              requirementId: activeLine.requirementId,
              ...(variantId !== null ? { variantId } : {}),
              sourceKind: 'private-quote',
              supplierId,
              supplierName: supName,
              sku: qSku.value.trim(),
              label: qLabel.value.trim() || activeLine.label,
              url: rawUrl,
              unit: qUnit.value.trim() || activeLine.unit,
              packQty,
              currency: qCur.value.trim().toUpperCase(),
              packPrice,
              quoteDate: qDate.value.trim(),
              ...(validUntil !== null ? { validUntil } : {}),
              availability,
              availabilityNote: '',
              matchStatus,
              excluded: false,
              notes: qNotes.value.trim(),
            });
            setDraft(
              { ...draft, quotes: [...draft.quotes, quote] },
              `Added quote from ${supName} for ${activeLine.label}.`,
            );
          } catch (e) {
            say(errorMessage(e), true);
          }
        },
        'primary',
      );
      addQuoteBtn.id = 'proc-q-add';
      qCard.append(g1, g2, node('div', 'ps-row'));
      qCard.lastElementChild?.append(addQuoteBtn);
      pane.append(qCard);
    }

    // 3. Supplier terms & shipping card
    const sCard = node('section', 'ps-card');
    sCard.id = 'proc-supplier-form';
    sCard.append(node('h2', '', '3. Supplier shipping, minimums, discounts & contingency'));
    const knownSuppliers = new Map<string, { name: string; terms?: SupplierTerms }>();
    for (const s of draft.suppliers)
      knownSuppliers.set(s.supplierId, { name: s.supplierName, terms: s });
    for (const qItem of draft.quotes) {
      if (!knownSuppliers.has(qItem.supplierId)) {
        knownSuppliers.set(qItem.supplierId, { name: qItem.supplierName });
      }
    }
    const sSel = selectEl('proc-s-select');
    sSel.append(new Option('New supplier…', ''));
    for (const [sid, info] of knownSuppliers) {
      sSel.append(new Option(`${info.name} (${sid})`, sid));
    }
    if (selectedSupplierId && !knownSuppliers.has(selectedSupplierId)) selectedSupplierId = '';
    sSel.value = selectedSupplierId;
    sSel.onchange = () => {
      selectedSupplierId = sSel.value;
      render();
    };
    const activeSup = selectedSupplierId ? knownSuppliers.get(selectedSupplierId) : undefined;
    const t = activeSup?.terms;

    const sName = inputEl('proc-s-name', 'text', t?.supplierName ?? activeSup?.name ?? '');
    const sCur = inputEl(
      'proc-s-currency',
      'text',
      t?.currency ?? options.current().budget?.currency ?? 'USD',
    );
    sCur.maxLength = 3;
    const sShip = inputEl(
      'proc-s-shipping',
      'number',
      t?.shipping != null ? String(t.shipping) : '',
    );
    sShip.min = '0';
    sShip.step = '0.01';
    const sFree = inputEl(
      'proc-s-free-over',
      'number',
      t?.freeShippingOver != null ? String(t.freeShippingOver) : '',
    );
    sFree.min = '0';
    sFree.step = '0.01';
    const sMin = inputEl(
      'proc-s-min-order',
      'number',
      t?.minOrderSubtotal != null ? String(t.minOrderSubtotal) : '',
    );
    sMin.min = '0';
    sMin.step = '0.01';
    const sDiscAmt = inputEl(
      'proc-s-disc-amt',
      'number',
      t?.discountAmount != null ? String(t.discountAmount) : '',
    );
    sDiscAmt.min = '0';
    sDiscAmt.step = '0.01';
    const sDiscPct = inputEl(
      'proc-s-disc-pct',
      'number',
      t?.discountPercent != null ? String(t.discountPercent) : '',
    );
    sDiscPct.min = '0';
    sDiscPct.max = '100';
    sDiscPct.step = '0.1';
    const sTax = inputEl(
      'proc-s-tax',
      'number',
      t?.taxRatePercent != null ? String(t.taxRatePercent) : '',
    );
    sTax.min = '0';
    sTax.max = '100';
    sTax.step = '0.01';
    const sTaxShip = inputEl('proc-s-tax-ship', 'checkbox');
    sTaxShip.checked = t?.taxIncludesShipping === true;
    const sTaxShipLabel = node('label', 'ps-check');
    sTaxShipLabel.append(sTaxShip, 'Tax includes shipping');
    const sNotes = inputEl('proc-s-notes', 'text', t?.notes ?? '');

    const sGrid = node('div', 'ps-grid-3');
    sGrid.append(
      field('Supplier', sSel),
      field('Supplier name', sName),
      field('Currency (ISO)', sCur),
      field('Flat shipping', sShip),
      field('Free shipping over', sFree),
      field('Minimum order subtotal', sMin),
      field('Order discount amount', sDiscAmt),
      field('Order discount %', sDiscPct),
      field('Tax rate %', sTax),
    );
    const sSaveBtn = button('Save supplier terms', () => {
      try {
        const name = sName.value.trim();
        if (!name) throw new Error('Enter a supplier name.');
        const supplierId = selectedSupplierId || slugId(name, 'supplier');
        const terms = validateSupplierTerms({
          supplierId,
          supplierName: name,
          currency: sCur.value.trim().toUpperCase(),
          shipping: optNumber(sShip.value),
          freeShippingOver: optNumber(sFree.value),
          minOrderSubtotal: optNumber(sMin.value),
          discountAmount: optNumber(sDiscAmt.value),
          discountPercent: optNumber(sDiscPct.value),
          taxRatePercent: optNumber(sTax.value),
          taxIncludesShipping: sTaxShip.checked,
          notes: sNotes.value.trim(),
        });
        const suppliers = [
          ...draft.suppliers.filter((item) => item.supplierId !== supplierId),
          terms,
        ];
        selectedSupplierId = supplierId;
        setDraft({ ...draft, suppliers }, `Saved supplier terms for ${name}.`);
      } catch (e) {
        say(errorMessage(e), true);
      }
    });
    sSaveBtn.id = 'proc-s-save';

    const contInput = inputEl(
      'proc-contingency',
      'number',
      draft.contingencyPercent != null ? String(draft.contingencyPercent) : '',
    );
    contInput.min = '0';
    contInput.max = '100';
    contInput.step = '0.5';
    const contBtn = button('Update contingency %', () => {
      try {
        const val = optNumber(contInput.value);
        setDraft(
          {
            ...draft,
            ...(val !== null ? { contingencyPercent: val } : { contingencyPercent: null }),
          },
          val !== null ? `Updated contingency to ${val}%.` : 'Cleared contingency %.',
        );
      } catch (e) {
        say(errorMessage(e), true);
      }
    });
    contBtn.id = 'proc-contingency-save';
    const sBottom = node('div', 'ps-grid');
    sBottom.append(field('Supplier notes', sNotes), field('Basket contingency %', contInput));
    const sActions = node('div', 'ps-row');
    sActions.append(sTaxShipLabel, sSaveBtn, contBtn);
    sCard.append(sGrid, sBottom, sActions);
    pane.append(sCard);
  }

  function renderOrdersTab(preview: ProcurementPlanPreview): void {
    const demand = preview.proposedDemand;
    const activeLines = demand.lines.filter((l) => !l.excluded);

    const stockCard = node('section', 'ps-card');
    stockCard.append(
      node('h2', '', 'Remaining packs after stock, kit credits & manual offline orders'),
      node(
        'p',
        'ps-meta',
        'Manual offline ledger only — receiving packs credits procurement supply and never marks parts installed.',
      ),
      makeTable(
        'Stock and pack reconciliation',
        [
          'Requirement',
          'Position',
          'Gross',
          'On hand',
          'Kit',
          'Open',
          'Recv',
          'Rem.',
          'Pack',
          'Packs',
          'Surplus',
        ],
        activeLines.map((l) => [
          l.label,
          l.position,
          qtyText(l.grossNeeded, l.unit),
          qtyText(l.onHand),
          qtyText(l.kitSupplied),
          qtyText(l.committedUnits),
          qtyText(l.receivedUnits),
          qtyText(l.remainingToBuyUnits, l.unit),
          qtyText(l.selectedPackQty),
          l.packsToBuy === null ? 'Unknown' : String(l.packsToBuy),
          l.surplusUnits === null ? 'Unknown' : qtyText(l.surplusUnits),
        ]),
        'proc-demand-table',
      ),
    );
    pane.append(stockCard);

    // Manual offline order form
    const formCard = node('section', 'ps-card');
    formCard.id = 'proc-order-form';
    formCard.append(node('h2', '', 'Record manual offline order'));
    const oReq = selectEl('proc-o-req');
    for (const l of activeLines) {
      oReq.append(new Option(`${l.label} · ${l.position}`, l.requirementId));
    }
    if (selectedReqId && activeLines.some((l) => l.requirementId === selectedReqId)) {
      oReq.value = selectedReqId;
    }
    const reqLine = activeLines.find((l) => l.requirementId === oReq.value);
    const oSup = inputEl('proc-o-supplier', 'text', '');
    oSup.placeholder = 'Supplier name';
    const oPack = inputEl('proc-o-pack', 'number', String(reqLine?.selectedPackQty ?? 1));
    oPack.min = '0.001';
    oPack.step = 'any';
    const oPacks = inputEl('proc-o-packs', 'number', String(Math.max(1, reqLine?.packsToBuy ?? 1)));
    oPacks.min = '1';
    oPacks.step = '1';
    const oPrice = inputEl('proc-o-price', 'number', '');
    oPrice.min = '0';
    oPrice.step = '0.01';
    const oCur = inputEl('proc-o-currency', 'text', options.current().budget?.currency ?? 'USD');
    oCur.maxLength = 3;
    const oDate = inputEl('proc-o-date', 'date', todayIso());
    const oRef = inputEl('proc-o-ref', 'text', '');
    const oNotes = inputEl('proc-o-notes', 'text', '');
    oReq.onchange = () => {
      selectedReqId = oReq.value;
      render();
    };
    const oGrid = node('div', 'ps-grid-3');
    oGrid.append(
      field('Requirement', oReq),
      field('Supplier name', oSup),
      field('Pack size', oPack),
      field('Packs ordered', oPacks),
      field('Pack price at order', oPrice),
      field('Currency', oCur),
      field('Ordered on', oDate),
      field('Order reference', oRef),
      field('Order notes', oNotes),
    );
    const addOrdBtn = button(
      'Record offline order',
      () => {
        try {
          const line = activeLines.find((l) => l.requirementId === oReq.value);
          if (!line) throw new Error('Select a requirement.');
          const supName = oSup.value.trim();
          if (!supName) throw new Error('Enter a supplier name.');
          const packQty = optNumber(oPack.value);
          const packsOrdered = optNumber(oPacks.value);
          if (packQty === null || packQty <= 0) throw new Error('Pack size must be positive.');
          if (packsOrdered === null || !Number.isSafeInteger(packsOrdered) || packsOrdered < 1) {
            throw new Error('Packs ordered must be a positive whole number.');
          }
          const next = recordOrder(draft, {
            requirementId: line.requirementId,
            variantId: line.variantId,
            supplierId: slugId(supName, 'supplier'),
            supplierName: supName,
            unit: line.unit,
            packQty,
            packsOrdered,
            packPriceAtOrder: optNumber(oPrice.value),
            currency: oCur.value.trim().toUpperCase(),
            status: 'ordered',
            orderedOn: oDate.value.trim(),
            orderRef: oRef.value.trim(),
            notes: oNotes.value.trim(),
          });
          setDraft(next, `Recorded offline order (${packsOrdered} packs from ${supName}).`);
        } catch (e) {
          say(errorMessage(e), true);
        }
      },
      'primary',
    );
    addOrdBtn.id = 'proc-o-add';
    const oRow = node('div', 'ps-row');
    oRow.append(addOrdBtn);
    formCard.append(oGrid, oRow);
    pane.append(formCard);

    // Recorded orders list
    const listCard = node('section', 'ps-card');
    listCard.id = 'proc-orders-list';
    listCard.append(node('h2', '', `Tracked offline orders · ${draft.orders.length}`));
    if (!draft.orders.length) {
      listCard.append(node('p', 'ps-meta', 'No manual procurement orders recorded yet.'));
    } else {
      for (const ord of draft.orders) {
        const box = node('div', 'ps-item');
        const head = node('div', 'ps-head');
        head.append(
          node('strong', '', `${ord.supplierName} · ${ord.requirementId}`),
          badge(
            ord.status,
            ord.status === 'received' ? 'ok' : ord.status === 'cancelled' ? 'conflict' : 'info',
          ),
        );
        box.append(
          head,
          node(
            'p',
            'ps-meta',
            [
              `${ord.packsReceived} / ${ord.packsOrdered} packs received (${qtyText(ord.packQty, ord.unit)}/pack)`,
              `Price/pack: ${moneyText(ord.packPriceAtOrder, ord.currency)}`,
              ord.orderedOn ? `Ordered ${ord.orderedOn}` : '',
              ord.receivedOn ? `Received ${ord.receivedOn}` : '',
              ord.orderRef ? `Ref: ${ord.orderRef}` : '',
            ]
              .filter(Boolean)
              .join(' · '),
          ),
        );
        const rem = ord.packsOrdered - ord.packsReceived;
        if (
          ord.status !== 'cancelled' &&
          ord.status !== 'received' &&
          ord.status !== 'planned' &&
          rem > 0
        ) {
          const btns = node('div', 'ps-row');
          const r1 = button('Receive 1 pack', () => {
            try {
              setDraft(
                recordOrderReceipt(draft, ord.id, 1, todayIso()),
                `Recorded delivery of 1 pack on ${ord.id}.`,
              );
            } catch (e) {
              say(errorMessage(e), true);
            }
          });
          r1.dataset['procReceiveOne'] = ord.id;
          const rAll = button(`Receive remaining (${rem})`, () => {
            try {
              setDraft(
                recordOrderReceipt(draft, ord.id, rem, todayIso()),
                `Recorded full delivery on ${ord.id}.`,
              );
            } catch (e) {
              say(errorMessage(e), true);
            }
          });
          rAll.dataset['procReceiveAll'] = ord.id;
          const cBtn = button('Cancel order', () => {
            try {
              setDraft(cancelOrder(draft, ord.id), `Cancelled order ${ord.id}.`);
            } catch (e) {
              say(errorMessage(e), true);
            }
          });
          cBtn.dataset['procCancelOrder'] = ord.id;
          btns.append(r1, rAll, cBtn);
          box.append(btns);
        }
        listCard.append(box);
      }
    }
    pane.append(listCard);
  }

  function renderBasketCard(
    basket: ProcurementBasket,
    heading: string,
    preview: ProcurementPlanPreview,
  ): HTMLElement {
    const card = node('div', 'ps-item');
    card.dataset['basketStrategy'] = basket.strategy;
    card.dataset['basketCompleteness'] = basket.completeness;
    const head = node('div', 'ps-head');
    head.append(
      node('strong', '', heading),
      badge(
        basket.completeness === 'complete' ? 'Complete' : 'Partial / Incomplete',
        basket.completeness === 'complete' ? 'ok' : 'warn',
      ),
    );
    const totalLine =
      basket.deliveredTotal !== null && basket.currency !== null
        ? `Delivered: ${moneyText(basket.deliveredTotal, basket.currency)}`
        : Object.keys(basket.knownTotalsByCurrency).length
          ? `Known by currency: ${Object.entries(basket.knownTotalsByCurrency)
              .map(([c, amt]) => moneyText(amt, c))
              .join(' · ')}`
          : 'Delivered total: Unknown';
    card.append(
      head,
      node(
        'p',
        'ps-meta',
        [
          totalLine,
          `${basket.supplierCount} supplier${basket.supplierCount === 1 ? '' : 's'}`,
          `${basket.totalPacks} packs`,
          `${qtyText(basket.totalSurplusUnits)} surplus units`,
          `${basket.assignedLineCount}/${basket.totalActiveLineCount} active lines`,
        ].join(' · '),
      ),
    );
    const details = node('ul', 'ps-list');
    for (const sup of basket.supplierOrders) {
      details.append(
        node(
          'li',
          '',
          `${sup.supplierName}: ${sup.lines.length} line${sup.lines.length === 1 ? '' : 's'}, merch ${moneyText(sup.merchandiseSubtotal, sup.currency)}, ship ${moneyText(sup.shipping, sup.currency)}, total ${moneyText(sup.orderTotal, sup.currency)}`,
        ),
      );
    }
    card.append(details);
    if (basket.incompletenessReasons.length) {
      const concise = basket.incompletenessReasons.map((r) => {
        const m = /^(\d+ active demand lines? (?:is|are) unassigned) \(.*\)\.$/.exec(r);
        if (m?.[1]) return `${m[1]} (see Excluded & unresolved lines below).`;
        return r.length > 140 ? r.slice(0, 137).replace(/[,; ]+$/, '') + '…' : r;
      });
      card.append(callout('Missing / incomplete terms', concise, 'warn'));
    }
    const stageBtn = button('Stage basket in preview', () => {
      try {
        const next = applyBasketToState(draft, basket, preview.proposedDemand);
        setDraft(
          next,
          `Staged ${heading} in preview (locked lines preserved). Review Preview Changes before applying.`,
        );
      } catch (e) {
        say(errorMessage(e), true);
      }
    });
    stageBtn.dataset['procStageBasket'] = basket.basketKey;
    const row = node('div', 'ps-row');
    row.append(stageBtn);
    card.append(row);
    return card;
  }

  function renderCompareTab(preview: ProcurementPlanPreview): void {
    const baskets = preview.proposedBaskets;
    const objective: ProcurementObjective = draft.objective ?? 'lowest-cost';

    // 1. Objective & basket comparison
    const cmpCard = node('section', 'ps-card');
    cmpCard.append(node('h2', '', 'Compare consolidated vs split baskets'));
    const objRow = node('div', 'ps-row');
    const costObj = button('Lowest delivered cost', () =>
      setDraft({ ...draft, objective: 'lowest-cost' }, 'Objective set to lowest delivered cost.'),
    );
    costObj.id = 'proc-obj-cost';
    costObj.setAttribute('aria-pressed', String(objective === 'lowest-cost'));
    const supObj = button('Fewest suppliers', () =>
      setDraft({ ...draft, objective: 'fewest-suppliers' }, 'Objective set to fewest suppliers.'),
    );
    supObj.id = 'proc-obj-suppliers';
    supObj.setAttribute('aria-pressed', String(objective === 'fewest-suppliers'));
    objRow.append(costObj, supObj);
    cmpCard.append(
      objRow,
      callout(
        baskets.recommended ? 'Recommendation' : 'Comparison status',
        [
          baskets.recommendationReason,
          baskets.searchMetadata.disclosure,
          ...baskets.doubleCountGuards,
        ],
        baskets.recommended ? 'ok' : 'info',
        'proc-rec-callout',
      ),
    );

    const grid = node('div', 'ps-baskets');
    grid.id = 'proc-baskets-grid';
    const shownKeys = new Set<string>();
    const addBasketCard = (b: ProcurementBasket, heading: string): void => {
      const k = `${b.strategy}:${b.currency ?? 'multi'}:${b.supplierIds.join(',')}`;
      if (shownKeys.has(k)) return;
      shownKeys.add(k);
      grid.append(renderBasketCard(b, heading, preview));
    };
    if (baskets.bestConsolidated) {
      addBasketCard(baskets.bestConsolidated, 'Best Consolidated (1 supplier)');
    }
    if (baskets.bestSplit) {
      addBasketCard(baskets.bestSplit, `Best Split (${baskets.bestSplit.supplierCount} suppliers)`);
    }
    const completeCurCount = new Set(baskets.completeBaskets.map((b) => b.currency).filter(Boolean))
      .size;
    if (
      baskets.completeBaskets.length &&
      (!baskets.bestConsolidated || !baskets.bestSplit || completeCurCount > 1)
    ) {
      for (const b of baskets.completeBaskets) {
        if (grid.children.length >= 4) break;
        addBasketCard(
          b,
          `${b.strategy === 'consolidated' ? 'Consolidated' : 'Split'} (${b.currency ?? 'Multi'})`,
        );
      }
    }
    if (grid.children.length) cmpCard.append(grid);

    if (baskets.partialBaskets.length) {
      const partialBox = node('details');
      partialBox.open = baskets.completeBaskets.length === 0;
      partialBox.append(
        node(
          'summary',
          '',
          `Partial / incomplete baskets (${baskets.partialBaskets.length}) — not ranked with complete plans`,
        ),
      );
      const pStack = node('div', 'ps-baskets');
      for (const pb of baskets.partialBaskets.slice(0, 4)) {
        pStack.append(
          renderBasketCard(
            pb,
            `${pb.strategy === 'consolidated' ? 'Consolidated' : 'Split'} · ${pb.supplierIds.join(', ')}`,
            preview,
          ),
        );
      }
      partialBox.append(pStack);
      cmpCard.append(partialBox);
    }

    if (baskets.excludedOffers.length || baskets.unresolvedDemand.length) {
      const exclDet = node('details');
      exclDet.append(
        node(
          'summary',
          '',
          `Excluded offers (${baskets.excludedOffers.length}) & unresolved lines (${baskets.unresolvedDemand.length})`,
        ),
      );
      const ul = node('ul', 'ps-list');
      for (const ex of baskets.excludedOffers) {
        ul.append(
          node(
            'li',
            '',
            `Excluded ${ex.supplierName} (${ex.requirementId}): ${ex.messages.join(' ')}`,
          ),
        );
      }
      for (const un of baskets.unresolvedDemand) {
        ul.append(node('li', '', `Unresolved ${un.label} (${un.kind}): ${un.reasons.join(' ')}`));
      }
      exclDet.append(ul);
      cmpCard.append(exclDet);
    }
    pane.append(cmpCard);

    // 2. Preview Changes before applying
    const prevCard = node('section', 'ps-card');
    prevCard.id = 'proc-preview-section';
    prevCard.append(node('h2', '', 'Preview changes before applying'));

    if (preview.stale) {
      const staleBox = callout(
        'Stale plan or outdated assumptions — review before applying',
        preview.staleReasons,
        'warn',
        'proc-stale-banner',
      );
      const refreshBtn = button('Refresh & re-compare', () => {
        const live = options.current();
        const baselineLive = deriveProcurementDemand(live, live.records?.procurement);
        baselineRevision = computeDemandRevision(baselineLive);
        const draftDemand = deriveProcurementDemand(live, draft);
        setDraft(
          refreshProcurementSnapshots(draft, draftDemand),
          'Refreshed demand baseline; review any retired or changed offers before applying.',
        );
      });
      refreshBtn.id = 'proc-refresh';
      const sRow = node('div', 'ps-row');
      sRow.append(refreshBtn);
      staleBox.append(sRow);
      prevCard.append(staleBox);
    }

    if (preview.blocked) {
      const blockLines = [
        ...preview.blockReasons,
        ...preview.hardwareDifferences,
        ...preview.compatibilityFindings,
        ...preview.harnessFindings,
      ];
      prevCard.append(
        callout(
          'Blocked — silent hardware or locked-line mutation prevented',
          blockLines,
          'conflict',
          'proc-preview-blocked',
        ),
      );
    }

    // Metrics strip
    const metrics = node('div', 'ps-metrics');
    const addMetric = (k: string, v: string, id?: string): void => {
      const m = node('div', 'ps-metric');
      if (id) m.id = id;
      m.append(node('span', '', k), node('strong', '', v));
      metrics.append(m);
    };
    addMetric(
      'Plan status',
      preview.blocked
        ? 'Blocked (review required)'
        : preview.stale
          ? 'Stale (refresh required)'
          : preview.hasChanges
            ? 'Ready to apply'
            : 'No changes staged',
    );
    addMetric('Changed lines', String(preview.changedLines.length));
    addMetric(
      'Affected positions',
      preview.affectedPositions.length ? preview.affectedPositions.join('; ') : 'None',
      'proc-affected-positions',
    );
    const deltaSummary = preview.costDeltaByCurrency.length
      ? preview.costDeltaByCurrency.map((d) => deltaText(d.delta, d.currency)).join(' · ')
      : preview.merchandiseDeltaByCurrency.length
        ? preview.merchandiseDeltaByCurrency.map((d) => deltaText(d.delta, d.currency)).join(' · ')
        : 'No spend delta';
    addMetric('Delivered cost delta', deltaSummary, 'proc-cost-delta');
    prevCard.append(metrics);

    if (preview.untouchedSiblingPositions.length) {
      const sib = node(
        'p',
        'ps-meta',
        `Untouched positions: ${preview.untouchedSiblingPositions.slice(0, 6).join(' · ')}`,
      );
      sib.id = 'proc-untouched-positions';
      prevCard.append(sib);
    }

    if (preview.changedLines.length) {
      prevCard.append(
        makeTable(
          'Changed requirement lines',
          [
            'Requirement',
            'Position',
            'Change',
            'Supplier',
            'Packs & Surplus',
            'Line spend',
            'Status',
          ],
          preview.changedLines.map((d) => [
            d.label,
            d.position,
            CHANGE_LABELS[d.changeKind],
            `${d.beforeSupplier ?? 'None'} -> ${d.afterSupplier ?? 'None'}`,
            `${d.beforePacksToBuy ?? '?'} (pk ${d.beforePackQty}) -> ${d.afterPacksToBuy ?? '?'} (pk ${d.afterPackQty})`,
            `${moneyText(d.beforeSpend, d.beforeCurrency)} -> ${moneyText(d.afterSpend, d.afterCurrency)}`,
            d.blocked ? 'Blocked' : d.lockedAfter ? 'Locked' : 'OK',
          ]),
          'proc-diff-table',
        ),
      );
    } else {
      prevCard.append(
        node(
          'p',
          'ps-meta',
          preview.hasChanges
            ? 'Quote library, supplier terms, or manual order records updated (no line selection diff).'
            : 'No plan changes staged yet. Stage a basket above or select quotes on tab 1.',
        ),
      );
    }

    if (preview.perOrderCharges.length) {
      prevCard.append(
        makeTable(
          'Per-order supplier charges',
          ['Supplier', 'Shipping', 'Discount', 'Tax', 'Order total', 'Notes'],
          preview.perOrderCharges.map((c) => [
            c.supplierName,
            `${moneyText(c.beforeShipping, c.currency)} -> ${moneyText(c.afterShipping, c.currency)}`,
            `${moneyText(c.beforeDiscount, c.currency)} -> ${moneyText(c.afterDiscount, c.currency)}`,
            `${moneyText(c.beforeTax, c.currency)} -> ${moneyText(c.afterTax, c.currency)}`,
            `${moneyText(c.beforeOrderTotal, c.currency)} -> ${moneyText(c.afterOrderTotal, c.currency)}`,
            c.notes.join(' ') || '—',
          ]),
          'proc-charges-table',
        ),
      );
    }

    if (preview.remainingReviews.length) {
      const revBox = callout(
        `Remaining reviews (${preview.remainingReviews.length})`,
        preview.remainingReviews.slice(0, 8),
        'info',
        'proc-remaining-reviews',
      );
      prevCard.append(revBox);
    }

    const activeSelected = draft.selections.filter((s) => s.acceptedQuoteId !== null || s.locked);
    if (activeSelected.length) {
      const lockBox = node('div', 'ps-stack');
      lockBox.id = 'proc-locks-list';
      lockBox.append(node('h3', '', 'Pinned / locked selections'));
      const linesById = new Map(
        preview.proposedDemand.lines.map((l) => [l.requirementId, l] as const),
      );
      const quotesById = new Map(draft.quotes.map((q) => [q.id, q] as const));
      for (const sel of activeSelected) {
        const line = linesById.get(sel.requirementId);
        const quote = sel.acceptedQuoteId ? quotesById.get(sel.acceptedQuoteId) : undefined;
        const row = node('div', 'ps-row');
        const btn = button(sel.locked ? 'Unlock' : 'Lock', () =>
          toggleRequirementLock(sel.requirementId),
        );
        btn.dataset['procLockReq'] = sel.requirementId;
        btn.setAttribute('aria-pressed', String(sel.locked));
        row.append(
          node(
            'span',
            'ps-meta',
            `${line?.label ?? sel.requirementId} (${line?.position ?? ''}) · ${quote?.supplierName ?? 'None'}`,
          ),
          btn,
        );
        lockBox.append(row);
      }
      prevCard.append(lockBox);
    }

    pane.append(prevCard);
  }

  function render(): void {
    const focused = document.activeElement;
    const keepFilterFocus =
      focused instanceof HTMLInputElement && focused.id === 'proc-filter-text';
    const selStart = keepFilterFocus ? focused.selectionStart : null;
    const selEnd = keepFilterFocus ? focused.selectionEnd : null;

    const preview = getPreview();
    for (const { key, b } of tabButtons) {
      b.setAttribute('aria-pressed', String(key === tab));
    }
    pane.replaceChildren();
    if (tab === 'quotes') renderQuotesTab(preview);
    else if (tab === 'orders') renderOrdersTab(preview);
    else renderCompareTab(preview);

    if (keepFilterFocus) {
      const nextInput = document.getElementById('proc-filter-text');
      if (nextInput instanceof HTMLInputElement) {
        nextInput.focus();
        if (selStart !== null && selEnd !== null) nextInput.setSelectionRange(selStart, selEnd);
      }
    }

    applyBtn.disabled = busy || !preview.canApply || !preview.hasChanges;
    if (preview.blocked) {
      say('Blocked: resolve hardware substitution or lock conflict before applying.', true);
    } else if (preview.stale) {
      say('Stale plan: refresh and review outdated assumptions before applying.', true);
    } else if (!status.textContent) {
      say(
        preview.hasChanges
          ? 'Review changes and click Apply shopping plan to commit as one undoable step.'
          : 'No pending changes.',
      );
    }
  }

  render();
  $('workspace').append(dialog);
  showDialog(dialog);
  const close = dialog.querySelector('.dialog-close');
  if (close) close.id = 'proc-close';
  tabButtons[0]?.b.focus();
}
