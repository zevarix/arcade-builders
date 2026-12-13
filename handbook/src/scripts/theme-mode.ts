type ThemeMode = 'light' | 'dark';
const storageKey = 'starlight-theme';
const selector = '[data-handbook-mode-control] button[data-mode]';

function parseMode(value: unknown): ThemeMode | null {
  return value === 'light' || value === 'dark' ? value : null;
}

function readPreference(): ThemeMode | null {
  try {
    return parseMode(localStorage.getItem(storageKey));
  } catch {
    return null;
  }
}

export function initializeThemeControls(): void {
  const system = matchMedia('(prefers-color-scheme: dark)');
  let preference = readPreference();

  function render(): void {
    const mode = preference ?? (system.matches ? 'dark' : 'light');
    document.documentElement.dataset['theme'] = mode;
    for (const button of document.querySelectorAll<HTMLButtonElement>(selector))
      button.setAttribute('aria-pressed', String(button.dataset['mode'] === mode));
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>(selector)) {
    button.addEventListener('click', () => {
      const mode = parseMode(button.dataset['mode']);
      if (!mode) return;
      preference = mode;
      try {
        localStorage.setItem(storageKey, mode);
      } catch {
        // An explicit selection still applies for this page.
      }
      render();
    });
  }
  system.addEventListener('change', () => {
    if (preference === null) render();
  });
  window.addEventListener('storage', (event) => {
    if (event.key !== storageKey && event.key !== null) return;
    preference = readPreference();
    render();
  });
  render();
  for (const control of document.querySelectorAll<HTMLElement>('[data-handbook-mode-control]'))
    control.dataset['ready'] = 'true';
}
