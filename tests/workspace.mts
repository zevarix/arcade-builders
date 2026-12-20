import type { Page } from 'playwright';

// Exercise the same menu and inspector paths as someone using the editor.
export async function menu(page: Page, section: string, command: string) {
  await page.locator('#menus').getByRole('button', { name: section, exact: true }).click();
  await page.locator('#flyout button').filter({ hasText: command }).click();
}
export async function tab(
  page: Page,
  name: 'panel' | 'selected' | 'controls' | 'groups' | 'artwork',
) {
  const button = page.locator('#tab-' + name);
  if ((await button.getAttribute('aria-selected')) !== 'true') await button.click();
}
export async function chooseControl(page: Page, id: string) {
  await tab(page, 'controls');
  await page.locator('#part-list').selectOption(id);
}
export async function view(page: Page, name: string) {
  // Narrow 3D toolbars expose the drawing options through the 2D switch.
  if (name !== '2d' && name !== '3d' && (await page.locator('#view').inputValue()) === '3d')
    await page.locator('#views [data-view="2d"]').click();
  await page.locator('#views [data-view="' + name + '"]').click();
}

export async function studioChoice(
  page: Page,
  label: 'Controller' | 'Cabinet' | 'Inches' | 'Millimeters',
) {
  const anchor = label === 'Controller' || label === 'Cabinet' ? '#studio-subject' : '#units';
  await page.locator(anchor).click();
  await page.locator('#flyout').getByRole('menuitemradio', { name: label, exact: true }).click();
}

export async function cameraChoice(page: Page, name: string, cabinet = false) {
  const trigger = page.locator(cabinet ? '#cab-camera-face' : '#model-face');
  await trigger.click();
  await page.locator('#flyout').getByRole('menuitemradio', { name, exact: true }).click();
}

// Use the actual inspector and reference chooser, retaining the saved opening.
export async function chooseButtonReference(page: Page, id: string, profile: string) {
  await chooseControl(page, id);
  await tab(page, 'selected');
  await page.locator('#hardware-choose').click();
  await page.locator('#hardware-profile').selectOption(profile);
  await page.locator('#hardware-apply').click();
}
