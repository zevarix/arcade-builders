import { isEmoji } from '../decal-model.mjs';

interface Entry {
  emoji: string;
  name: string;
  group: string;
}
const PAGE_SIZE = 60;
let catalog: Promise<Entry[]> | undefined;
async function loadCatalog(): Promise<Entry[]> {
  const response = await fetch(new URL('../vendor/emoji-17.0.json', import.meta.url));
  if (!response.ok) throw Error('Emoji list unavailable.');
  const raw: unknown = await response.json();
  if (typeof raw !== 'object' || raw === null || !('groups' in raw) || !Array.isArray(raw.groups))
    throw Error('Invalid emoji list.');
  const groups: unknown[] = raw.groups;
  const entries: Entry[] = [];
  for (const group of groups) {
    if (
      typeof group !== 'object' ||
      group === null ||
      !('name' in group) ||
      typeof group.name !== 'string' ||
      !('entries' in group) ||
      !Array.isArray(group.entries)
    )
      throw Error('Invalid emoji category.');
    const items: unknown[] = group.entries;
    for (const item of items) {
      if (
        !Array.isArray(item) ||
        item.length !== 2 ||
        !isEmoji(item[0]) ||
        typeof item[1] !== 'string'
      )
        throw Error('Invalid emoji entry.');
      entries.push({ emoji: item[0], name: item[1], group: group.name });
    }
  }
  if (entries.length !== 3944) throw Error('Incomplete Unicode 17.0 emoji list.');
  return entries;
}

export async function mountEmojiPicker(
  container: HTMLElement,
  input: HTMLInputElement,
): Promise<void> {
  const entries = await (catalog ??= loadCatalog().catch((error: unknown) => {
    catalog = undefined;
    throw error;
  }));
  if (!container.isConnected) return;
  const search = document.createElement('input'),
    searchLabel = document.createElement('label');
  search.id = 'emoji-search';
  search.type = 'search';
  search.placeholder = 'e.g. video game, heart, cat';
  searchLabel.className = 'layout-field';
  searchLabel.append('Search emoji', search);
  const category = document.createElement('select'),
    categoryLabel = document.createElement('label');
  categoryLabel.className = 'layout-field';
  categoryLabel.append('Emoji category', category);
  category.add(new Option('All categories', ''));
  for (const name of new Set(entries.map((entry) => entry.group)))
    category.add(new Option(name, name));
  const results = document.createElement('div');
  results.className = 'actions';
  results.style.cssText = 'max-height:260px;overflow:auto;align-items:start;padding:8px 2px';
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.className = 'group-hint';
  const previous = document.createElement('button'),
    next = document.createElement('button');
  previous.type = next.type = 'button';
  previous.textContent = 'Previous emoji';
  next.textContent = 'Next emoji';
  const navigation = document.createElement('div');
  navigation.className = 'actions';
  navigation.append(previous, next);
  let offset = 0;
  function render(): void {
    const query = search.value.trim().toLowerCase();
    const matches = entries.filter(
      ({ emoji, name, group }) =>
        (!category.value || group === category.value) &&
        (!query || (emoji + ' ' + name.toLowerCase()).includes(query)),
    );
    results.replaceChildren();
    for (const { emoji, name } of matches.slice(offset, offset + PAGE_SIZE)) {
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = emoji;
      choice.title = name;
      choice.setAttribute('aria-label', emoji + ' ' + name);
      choice.style.cssText = 'font-size:24px;width:48px;height:48px;padding:2px';
      choice.addEventListener('click', () => {
        input.value = emoji;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
      });
      results.append(choice);
    }
    status.textContent = matches.length
      ? offset +
        1 +
        '–' +
        Math.min(offset + PAGE_SIZE, matches.length) +
        ' of ' +
        matches.length +
        ' emoji'
      : 'No matching emoji.';
    previous.disabled = offset === 0;
    next.disabled = offset + PAGE_SIZE >= matches.length;
  }
  function filter(event: Event): void {
    event.stopPropagation();
    offset = 0;
    render();
  }
  search.addEventListener('input', filter);
  category.addEventListener('change', filter);
  previous.addEventListener('click', () => {
    offset -= PAGE_SIZE;
    render();
  });
  next.addEventListener('click', () => {
    offset += PAGE_SIZE;
    render();
  });
  container.replaceChildren(searchLabel, categoryLabel, status, results, navigation);
  render();
}
