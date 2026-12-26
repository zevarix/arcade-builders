// Keep the select as the form control. Read the current options on each open so
// dynamically built dialogs and the Snap field moving between views work alike.
export function initializeSelectMenus(): void {
  if (!('showPopover' in HTMLElement.prototype)) return;
  const list = document.createElement('div');
  list.id = 'studio-options';
  list.role = 'listbox';
  list.tabIndex = -1;
  list.popover = 'manual';
  let owner: HTMLSelectElement | undefined;
  let anchor: DOMRect;
  const observer = new MutationObserver((records) => {
    if (owner && stale(owner, records)) close(true);
  });

  function stale(select: HTMLSelectElement, records = observer.takeRecords()) {
    return (
      !field(select) ||
      !list.isConnected ||
      records.some(
        ({ target, removedNodes }) =>
          select.contains(target) || Array.from(removedNodes).some((node) => node.contains(select)),
      )
    );
  }

  function close(restore = false) {
    if (!owner) return;
    const select = owner;
    owner = undefined;
    observer.disconnect();
    select.removeAttribute('aria-controls');
    select.removeAttribute('aria-expanded');
    if (list.matches(':popover-open')) list.hidePopover();
    list.remove();
    list.replaceChildren();
    list.onkeydown = null;
    if (restore && field(select)) select.focus({ preventScroll: true });
  }

  function open(target: HTMLSelectElement, keyboard: boolean) {
    if (target === owner) {
      close(true);
      return;
    }
    close();
    // Blurring a pending edit can rebuild the panel during this very click.
    // Resolve the replacement once, before taking the menu's option snapshot.
    const panel = target.closest('[role="tabpanel"]');
    target.focus({ preventScroll: true });
    const select = field(target.isConnected ? target : document.getElementById(target.id));
    if (!select) return;
    if (select !== target) {
      if (!panel?.contains(select)) return;
      select.focus({ preventScroll: true });
    }
    const selected = select.selectedIndex;
    const entries: HTMLElement[] = [];
    let current = 0;
    let group: HTMLOptGroupElement | null = null;
    let container = list;
    for (const option of select.options) {
      if (option.hidden || option.parentElement?.hidden) continue;
      const parent =
        option.parentElement instanceof HTMLOptGroupElement ? option.parentElement : null;
      if (group !== parent) {
        group = parent;
        container = list;
        if (group) {
          container = document.createElement('div');
          container.role = 'group';
          container.ariaLabel = group.label;
          const heading = document.createElement('strong');
          heading.textContent = group.label;
          heading.ariaHidden = 'true';
          container.append(heading);
          list.append(container);
        }
      }
      const row = document.createElement('div');
      row.role = 'option';
      row.ariaSelected = String(option.selected);
      row.textContent = option.label;
      container.append(row);
      if (option.matches(':disabled')) {
        row.ariaDisabled = 'true';
        continue;
      }
      row.tabIndex = -1;
      if (option.selected) current = entries.length;
      entries.push(row);
      row.onclick = () => {
        if (owner !== select || !list.contains(row)) return;
        const changed = stale(select);
        close(true);
        if (
          changed ||
          !field(select) ||
          select.selectedIndex !== selected ||
          option.selected ||
          option.matches(':disabled, [hidden]') ||
          option.parentElement?.hidden ||
          option.closest('select') !== select
        )
          return;
        option.selected = true;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      };
    }
    if (!list.childElementCount) return;
    owner = select;
    list.classList.toggle('from-keyboard', keyboard);
    const label = select.labels.item(0);
    const name = [select.ariaLabel, label?.firstChild?.textContent, select.title].find((value) =>
      value?.trim(),
    );
    const labelledBy = select.getAttribute('aria-labelledby');
    if (labelledBy) list.setAttribute('aria-labelledby', labelledBy);
    else list.removeAttribute('aria-labelledby');
    list.ariaLabel = name?.trim() ?? 'Options';
    select.setAttribute('aria-controls', list.id);
    select.setAttribute('aria-expanded', 'true');
    (select.closest('dialog') ?? document.body).append(list);
    const r = select.getBoundingClientRect();
    anchor = r;
    const below = innerHeight - r.bottom - 10;
    const above = r.top - 10;
    list.style.minWidth = Math.min(Math.max(184, r.width), innerWidth - 16) + 'px';
    list.style.maxHeight = Math.min(420, Math.max(above, below)) + 'px';
    list.showPopover();
    list.style.top =
      (list.offsetHeight > below && above > below ? r.top - list.offsetHeight - 3 : r.bottom + 3) +
      'px';
    list.style.left = Math.max(8, Math.min(r.left, innerWidth - list.offsetWidth - 8)) + 'px';
    // Watch only this field and its path to the document while the menu is open.
    observer.observe(select, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
    for (let parent = select.parentElement; parent; parent = parent.parentElement)
      observer.observe(parent, {
        childList: true,
        attributeFilter: ['disabled', 'hidden', 'inert', 'open', 'class', 'style'],
      });
    function focus() {
      const entry = entries[current];
      (entry ?? list).focus({ preventScroll: true });
      entry?.scrollIntoView({ block: 'nearest' });
    }
    focus();
    let prefix = '',
      last = 0;
    list.onkeydown = (event) => {
      const key = event.key;
      list.classList.add('from-keyboard');
      event.stopPropagation();
      if (key === 'Tab') {
        close(true);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.isComposing) return;
      event.preventDefault();
      if (key === 'Escape') return close(true);
      if (key === 'Enter' || key === ' ') return entries[current]?.click();
      if (key === 'ArrowDown') current++;
      else if (key === 'ArrowUp') current--;
      else if (key === 'Home') current = 0;
      else if (key === 'End') current = entries.length - 1;
      else if (key === 'PageDown' || key === 'PageUp') {
        current +=
          (key === 'PageDown' ? 1 : -1) *
          Math.max(1, Math.floor(list.clientHeight / (entries[current]?.offsetHeight ?? 32)));
      } else if (key.length === 1) {
        const now = performance.now();
        prefix = (now - last < 800 ? prefix : '') + key.toLowerCase();
        last = now;
        const match = entries.findIndex((e) => e.textContent.toLowerCase().startsWith(prefix));
        if (match !== -1) current = match;
      } else return;
      current = Math.min(entries.length - 1, Math.max(0, current));
      focus();
    };
  }

  function field(target: EventTarget | null) {
    return target instanceof HTMLSelectElement &&
      target.isConnected &&
      !target.multiple &&
      target.size <= 1 &&
      !target.matches(':disabled') &&
      !target.closest('[hidden], [inert]') &&
      target.getClientRects().length
      ? target
      : null;
  }
  // Avoid invoking the OS picker as well. Activate on click (including taps
  // and associated labels), never on a drag that scrolls past a field.
  document.addEventListener('mousedown', (event) => {
    if (event.button === 0 && field(event.target)) event.preventDefault();
  });
  document.addEventListener('click', (event) => {
    const target = field(event.target);
    if (!target || event.defaultPrevented) return;
    event.preventDefault();
    open(target, event.detail === 0);
  });
  document.addEventListener('keydown', (event) => {
    const target = field(event.target);
    if (!target || event.defaultPrevented || event.ctrlKey || event.metaKey || event.isComposing)
      return;
    if (['Enter', ' ', 'F4'].includes(event.key) || (event.altKey && event.key === 'ArrowDown')) {
      event.preventDefault();
      open(target, true);
    }
  });
  function outside(event: Event) {
    if (
      owner &&
      event.target !== owner &&
      event.target instanceof Node &&
      !list.contains(event.target)
    )
      close();
  }
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside, true);
  // Scrolling a field into view can queue a scroll event until after it opens.
  document.addEventListener(
    'scroll',
    (event) => {
      if (!owner || (event.target instanceof Node && list.contains(event.target))) return;
      const current = owner.getBoundingClientRect();
      if (current.top !== anchor.top || current.left !== anchor.left) close();
    },
    true,
  );
  document.addEventListener('close', outside, true);
  document.addEventListener('change', (event) => {
    if (event.target === owner) close(true);
  });
  // Cabinet handles save and history in capture, before the list sees the key.
  window.addEventListener(
    'keydown',
    (event) => {
      if (
        owner &&
        !event.isComposing &&
        event.ctrlKey !== event.metaKey &&
        ['s', 'z', 'y'].includes(event.key.toLowerCase())
      )
        close(true);
    },
    true,
  );
  window.addEventListener('blur', () => close());
  window.addEventListener('resize', () => close());
}
