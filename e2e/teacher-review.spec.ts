import { openTaskFields } from './helpers';
import { openWorkPanel } from './helpers';
import { expect, test } from './fixtures';
import {
  methodLine,
  openStatementEditor,
  nextFrames,
  openFigureEditor,
  useCoarsePointer,
  waitForScene,
  waitForStoredWork,
  openWalkthrough,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

test.use({ hasTouch: true });

for (const template of ['cylinder', 'cone', 'sphere'] as const) {
  test(`a teacher-created ${template} task states its subject and givens once before reveal`, async ({ page }) => {
    await page.goto('/');
    await waitForScene(page);
    await openFigureEditor(page);
    await page.getByLabel('Заготовка фигуры').selectOption(template);
    await openTaskFields(page);
    await page.getByLabel('Что найти', { exact: true }).selectOption('solid-volume');
    const card = await openWalkthrough(page, { tap: true });
    const text = (await card.locator('.statement--linked-view').textContent())!;
    const noun = template === 'cylinder' ? 'цилиндр' : template === 'cone' ? 'конус' : 'шар';
    expect(text.split(noun).length - 1).toBe(1);
    if (template !== 'sphere') expect(text).toContain('высота равна 5');
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await waitForStoredWork(page);
    await page.reload();
    await page.waitForSelector('.viewport canvas');
    // A reopened lesson goes straight to teaching: the walkthrough returns as it was left, and prepares the
    // same hidden solution once the saved progress is checked again.
    const reopened = walkthroughCard(page);
    await expect(reopened).toBeVisible({ timeout: 60_000 });
    await expect(reopened.locator('.statement--linked-view')).toHaveText(text);
    await expect(page.locator('.answer__value')).toHaveCount(0);
    await expect(page.locator('.step')).toHaveCount(0);
  });
}

for (const profile of [
  { width: 1920, height: 1080, coarse: false },
  { width: 1280, height: 800, coarse: false },
  { width: 900, height: 700, coarse: true },
  { width: 390, height: 844, coarse: true },
]) {
  test(`plain-text task data uses the available width and keeps primary controls operable at ${profile.width}`, async ({ page }) => {
    await page.setViewportSize(profile);
    if (profile.coarse) await useCoarsePointer(page);
    await page.goto('/');
    await waitForScene(page);
    if (profile.width === 900) {
      expect((await page.locator('.topbar').boundingBox())!.height).toBeLessThan(180);
      await page.getByRole('button', { name: 'Ещё', exact: true }).tap();
      await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Справка', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Ещё', exact: true }).tap();
    }
    if (profile.width === 1920) {
      const objects = await page.getByRole('button', { name: 'Добавить построение', exact: true }).boundingBox();
      expect(objects!.height).toBeGreaterThanOrEqual(40);
    }
    await openWorkPanel(page, 'problem');
    await expect(page.getByRole('heading', { name: 'Данные задачи', exact: true })).toHaveCount(0);
    await openStatementEditor(page);
    await page.locator('.statement-text-options summary').click();
    await page.getByRole('button', { name: 'Обычный текст', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Сделать условие обычным текстом?' })
      .getByRole('button', { name: 'Заменить связанный текст', exact: true })
      .click();
    const section = page.locator('[data-practice-target="task-data"]');
    // The explanation of the block is read on request; opened, it spans the block.
    await section.getByRole('button', { name: 'Пояснение: Вопрос задачи', exact: true }).click();
    const block = await section.boundingBox();
    const explanation = await section.locator('.explanation').boundingBox();
    expect(explanation!.width).toBeGreaterThan(block!.width * 0.95);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    for (const control of await page.locator('.task-panel button, .task-panel select, .task-panel summary').all()) {
      if (!(await control.isVisible())) continue;
      const bounds = await control.boundingBox();
      // The small "?" of a heading is drawn at the icon size and takes its press zone from
      // `.hit-target`: its zone, not its drawing, is what a finger meets.
      const zone = await control.evaluate((element) => {
        const after = getComputedStyle(element, '::after');
        return element.classList.contains('hit-target') && after.content !== 'none'
          ? { width: Number.parseFloat(after.width) || 0, height: Number.parseFloat(after.height) || 0 }
          : { width: 0, height: 0 };
      });
      const label = (await control.innerText()) || (await control.getAttribute('aria-label')) || '';
      expect(Math.max(bounds!.height, zone.height), label).toBeGreaterThanOrEqual(40);
      expect(Math.max(bounds!.width, zone.width), label).toBeGreaterThanOrEqual(40);
    }
    await methodLine(page).scrollIntoViewIfNeeded();
    await expect(methodLine(page)).toBeVisible();
    await walkthroughEntry(page).scrollIntoViewIfNeeded();
    await expect(walkthroughEntry(page)).toBeVisible();
    await nextFrames(page);
  });
}
