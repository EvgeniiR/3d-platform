import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseScale, nextFrames, waitForScene, openTaskFields } from './helpers';

/**
 * Показ решения классом. Проверяется то, чего не видит модуль: что раскрытые шаги
 * переживают пересчёт, а ответ не появляется и не исчезает сам по себе.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** Угол между прямыми AB и AC — задача по умолчанию, заполняется двумя списками. */
async function solveAngleLines(page: Page): Promise<void> {
  // The rows of task data are folded while the statement names every field.
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
}

/** Open one fully prepared fixture so the drawing receives its real solution cues. */
async function openLibraryTask(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Библиотека' });
  await dialog.getByRole('tab', { name: 'Задачник' }).click();
  await dialog.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await dialog.locator('.library-item').filter({ hasText: title }).click();
  await dialog.getByRole('button', { name: 'Открыть задачу', exact: true }).click();
  await waitForScene(page);
}

/** Visible intersections involving a cue label; touching edges are allowed. */
async function cueLabelCollisions(page: Page): Promise<string[]> {
  return page.locator('.viewport-labels').evaluate((root) => {
    const labels = [...root.querySelectorAll<HTMLElement>('.scene-label')]
      .filter((element) => {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return style.visibility !== 'hidden' && style.display !== 'none' && box.width > 0 && box.height > 0;
      })
      .map((element) => ({
        cue: element.classList.contains('scene-label--cue'),
        text: element.textContent?.trim() || element.className,
        box: element.getBoundingClientRect(),
      }));
    const hits: string[] = [];
    for (let first = 0; first < labels.length; first += 1) {
      for (let second = first + 1; second < labels.length; second += 1) {
        const a = labels[first];
        const b = labels[second];
        if (!a.cue && !b.cue) continue;
        if (a.box.left < b.box.right && a.box.right > b.box.left && a.box.top < b.box.bottom && a.box.bottom > b.box.top) {
          hits.push(`${a.text} × ${b.text}`);
        }
      }
    }
    return hits;
  });
}

/** Cue labels whose rectangle escaped the visible label canvas. */
async function cueLabelsOutside(page: Page): Promise<string[]> {
  return page.locator('.viewport-labels').evaluate((root) => {
    const host = root.getBoundingClientRect();
    return [...root.querySelectorAll<HTMLElement>('.scene-label--cue')]
      .filter((element) => getComputedStyle(element).visibility !== 'hidden')
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.left < host.left + 3 || box.right > host.right - 3 || box.top < host.top + 3 || box.bottom > host.bottom - 3;
      })
      .map((element) => element.textContent?.trim() || element.className);
  });
}

/** Reveal at least one step, then return to the complete annotated drawing. */
async function showFinalCues(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await page.getByRole('button', { name: 'Итоговый чертёж' }).click();
  await nextFrames(page);
}

test('solution labels join point and axis collision layout', async ({ page }) => {
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await showFinalCues(page);

  const cues = page.locator('.viewport-labels .scene-label--cue');
  await expect(cues.filter({ hasText: /^d$/ })).toBeVisible();
  await expect(cues.filter({ hasText: /^BDC₁$/ })).toBeVisible();
  expect(await cueLabelCollisions(page)).toEqual([]);
  expect(await cueLabelsOutside(page)).toEqual([]);
});

test('angle annotation also keeps clear of drawing labels', async ({ page }) => {
  await openLibraryTask(page, 'Куб: угол между AB₁ и BC₁');
  await showFinalCues(page);

  await expect(page.locator('.viewport-labels .scene-label--cue').filter({ hasText: /^φ$/ })).toBeVisible();
  expect(await cueLabelCollisions(page)).toEqual([]);
  expect(await cueLabelsOutside(page)).toEqual([]);
});

test('единица длины пересчитывает решение, не сворачивая показанное классу', async ({ page }) => {
  await solveAngleLines(page);

  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await page.getByRole('button', { name: 'Следующий шаг' }).click();
  const shown = await page.locator('.step__title').allTextContents();
  expect(shown).toHaveLength(2);

  // Подсвечиваем второй шаг и открываем ответ — так выглядит подготовленный показ.
  const secondStep = page.locator('.step').nth(1);
  await secondStep.click();
  await expect(secondStep).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  const answer = page.locator('.answer__value');
  await expect(answer).toBeVisible();

  await chooseScale(page, 'масштаб a');

  // Решение осталось на экране и уже в новых единицах.
  await expect(page.locator('.solution__question')).toHaveCount(1);
  await expect(page.getByText('Задача изменилась — решите заново.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Решить' })).toHaveCount(0);
  await expect(answer).toBeVisible();

  // Показанные шаги на месте, к ним добавилась нормировка масштаба, подсветка сохранена.
  const after = await page.locator('.step__title').allTextContents();
  expect(after).toEqual(['Нормировка масштаба', ...shown]);
  await expect(page.locator('.step[aria-pressed="true"] .step__title')).toHaveText(shown[1]);
});

test('выключение единицы длины возвращает исходное решение', async ({ page }) => {
  await chooseScale(page, 'масштаб a');
  await solveAngleLines(page);
  await page.getByRole('button', { name: 'Показать все шаги' }).click();
  const withScale = await page.locator('.step__title').allTextContents();
  expect(withScale[0]).toBe('Нормировка масштаба');

  await chooseScale(page, 'без единицы');

  await expect(page.locator('.solution__question')).toHaveCount(1);
  const plain = await page.locator('.step__title').allTextContents();
  expect(plain).toEqual(withScale.slice(1));
});


/**
 * The word in the statement and the line on the figure are one gesture.
 *
 * Both tokens of «угол между прямыми» used to be the same lilac — coloured by what kind of
 * object they were, not by which object — so a teacher pointing at a word in the sentence
 * had nothing to connect it to the blue and the violet on the drawing.
 */
test('a task field token wears the accent its own object has in the drawing', async ({ page }) => {
  await solveAngleLines(page);
  // A solved question with every step still folded puts no step colours on the figure, and
  // so may promise none in the text either.
  await expect(page.locator('.statement-token--cue-a')).toHaveCount(0);
  await expect(page.locator('.statement-token--cue-b')).toHaveCount(0);

  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await page.getByRole('button', { name: 'Следующий шаг' }).click();
  await nextFrames(page);
  await expect(page.locator('.statement-token--cue-a .statement-token__value')).toHaveText('AB');
  await expect(page.locator('.statement-token--cue-b .statement-token__value')).toHaveText('AC');

  // Not merely «some colour»: the same colour the drawing gave that object.
  for (const accent of ['a', 'b']) {
    const token = await page.locator(`.statement-token--cue-${accent}`)
      .evaluate((element) => getComputedStyle(element).borderTopColor);
    const drawn = await page.locator(`.viewport-labels .scene-label--cue-${accent}`).first()
      .evaluate((element) => getComputedStyle(element).color);
    expect(token, accent).toBe(drawn);
  }

  // The accent belongs to the solution and leaves with it: a question that changed has no
  // drawing to point at any more.
  await page.locator('.column--right').getByRole('button', { name: 'Изменить' }).click();
  await page.locator('.task-panel').getByRole('button', { name: /Убрать точку .* из поля/ }).first().click();
  await expect(page.getByText('Задача изменилась — решите заново.')).toBeVisible();
  await expect(page.locator('.statement-token--cue-a')).toHaveCount(0);
  await expect(page.locator('.statement-token--cue-b')).toHaveCount(0);
});
