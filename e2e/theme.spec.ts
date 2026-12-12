import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  closeMore,
  libraryButton,
  libraryDialog,
  nextFrames,
  openMore,
  openMoreViewSettings,
  openViewMenu,
  openWalkthrough,
  openWorkPanel,
  waitForScene,
} from './helpers';
import { illegibleText } from './legibility';

/**
 * The two themes, as a teacher meets them.
 *
 * The theme a first visit opens with, and — on each theme — every piece of text on the main
 * screens measured against what is really behind it. The contrast unit test reads the token
 * sets; only the drawn page shows a token laid on the wrong surface, a rule that never used
 * the tokens, or a label whose veil lets the canvas through.
 */

async function chooseTheme(page: Page, label: 'Светлая' | 'Тёмная'): Promise<void> {
  const panel = await openMore(page);
  await panel.getByRole('group', { name: 'Тема оформления' }).getByRole('button', { name: label, exact: true }).click();
  await closeMore(page);
}

async function legible(page: Page, screen: string, scope = 'body'): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await nextFrames(page);
  await expect.poll(() => illegibleText(page, scope), { message: screen }).toEqual([]);
}

test('the stored theme is painted by the page itself, before any application script has run', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
  // The document as served, with its module script taken out: what the page shows then is
  // only what the head and the stylesheet do on their own.
  await page.route('**/', async (route) => {
    const response = await route.fetch();
    const html = (await response.text()).replace(/<script type="module"[\s\S]*?<\/script>/, '');
    await route.fulfill({ response, body: html });
  });
  await page.goto('/', { waitUntil: 'domcontentloaded' });

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // The dark `--bg` token, not the white of an unpainted page.
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 18, 32)');
  await expect(page.locator('.site-intro')).toHaveCount(1);
  await expect(page.locator('.site-intro')).toBeHidden();
  await expect(page.getByRole('link')).toHaveCount(0);
});

test('a first visit opens light even when the system prefers dark, and a chosen theme is kept', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await waitForScene(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await chooseTheme(page, 'Тёмная');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await waitForScene(page, false);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

for (const theme of ['light', 'dark'] as const) {
  test(`every visible text reads against what is behind it — ${theme} theme`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.addInitScript((chosen) => localStorage.setItem('theme', chosen), theme);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

    const welcome = page.getByRole('dialog', { name: 'Знакомство с площадкой' });
    await expect(welcome).toBeVisible();
    await legible(page, 'welcome', '.modal');
    await welcome.getByRole('button', { name: 'Сразу к работе', exact: true }).click();
    await waitForScene(page, false);
    await legible(page, 'construction');
    await openWorkPanel(page, 'problem');
    // Canonical question fields and the linked statement share the Problem panel.
    await legible(page, 'problem');
    await openMore(page);
    await legible(page, 'More menu', '.topbar__panel');
    await closeMore(page);

    await libraryButton(page).click();
    const library = libraryDialog(page);
    await library.getByText('Куб: M — середина CC', { exact: false }).first().click();
    const open = library.getByRole('button', { name: 'Открыть копию', exact: true }).first();
    await expect(open).toBeVisible();
    await legible(page, 'library', '.modal');
    await open.click();
    await expect(library).toBeHidden();
    await openWalkthrough(page);
    await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
    await page.locator('.step').nth(1).click();
    await expect(page.locator('.viewport-labels .scene-label--cue').first()).toBeVisible();
    // The solved board: primary buttons, statement tokens in their accents, cue labels.
    await legible(page, 'solved');

    await openViewMenu(page);
    await openMoreViewSettings(page);
    await legible(page, 'view menu', '.popover__panel');
    await page.keyboard.press('Escape');

    for (const [tab, drawing] of [
      ['Развёртка', '.net-svg'],
      ['Проекция', '.proj-svg'],
      ['Набросок', '.sketch-svg'],
    ] as const) {
      await page.locator('.center-tabs').getByRole('button', { name: tab }).first().click();
      await expect(page.locator(drawing)).toBeVisible();
      await legible(page, tab);
    }
    // The sketch's authoring tools are reached through the same visible Construction tab.
    await openWorkPanel(page, 'construction');
    // A ready sketch puts the pencil on the paper.
    await page.getByRole('button', { name: 'Готовые схемы', exact: true }).click();
    await page.locator('.sketch-preset-item').first().click();
    await expect(page.locator('.sketch-svg .sketch-name').first()).toBeVisible();
    await legible(page, 'sketch');

    await page.locator('.center-tabs').getByRole('button', { name: 'Фигура' }).first().click();
    await page.getByRole('button', { name: 'Рисовать поверх', exact: true }).click();
    await expect(page.getByRole('button', { name: 'К фигуре', exact: true })).toBeVisible();
    await legible(page, 'notes');
    await page.getByRole('button', { name: 'К фигуре', exact: true }).click();

    await page.getByRole('button', { name: 'Справка', exact: true }).click();
    await legible(page, 'help', '.modal');
    await page.getByRole('button', { name: 'Начать знакомство', exact: true }).click();
    await expect(page.locator('.practice-guide')).toBeVisible();
    await legible(page, 'guided lesson');
  });
}
