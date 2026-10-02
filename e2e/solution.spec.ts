import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { chooseMethod, chooseScale, nextFrames, waitForScene, openTaskFields } from './helpers';

/**
 * Showing a solution to the class. Checks what the module does not see: that the opened steps
 * survive a recalculation, and the answer neither appears nor disappears by itself.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

/** The angle between lines AB and AC — the default task, filled in with two lists. */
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
  await dialog.getByRole('button', { name: 'Все задачи' }).click();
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
  // The task opens with its school method; this check reads the coordinate method's own drawing.
  await chooseMethod(page, 'coordinate');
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

test('a unit of length recalculates the solution without collapsing what is shown to the class', async ({ page }) => {
  await solveAngleLines(page);

  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  await page.getByRole('button', { name: 'Следующий шаг' }).click();
  const shown = await page.locator('.step__title').allTextContents();
  expect(shown).toHaveLength(2);

  // Highlight the second step and open the answer — this is what a prepared show looks like.
  const secondStep = page.locator('.step').nth(1);
  await secondStep.click();
  await expect(secondStep).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  const answer = page.locator('.answer__value');
  await expect(answer).toBeVisible();

  await chooseScale(page, 'масштаб a');

  // The solution stayed on screen and is already in the new units.
  await expect(page.locator('.solution__question')).toHaveCount(1);
  await expect(page.getByText('Задача изменилась — решите заново.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Решить' })).toHaveCount(0);
  await expect(answer).toBeVisible();

  // The shown steps are in place, scale normalisation was added to them, the highlight is kept.
  const after = await page.locator('.step__title').allTextContents();
  expect(after).toEqual(['Нормировка масштаба', ...shown]);
  await expect(page.locator('.step[aria-pressed="true"] .step__title')).toHaveText(shown[1]);
});

test('switching off the unit of length restores the original solution', async ({ page }) => {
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
  // The coordinate method opens with steps that paint only muted background cues (the frame,
  // the point coordinates): walk on to the first step whose drawing gives the lines their
  // own accents, instead of assuming it is the second.
  const accented = page.locator('.viewport-labels .scene-label--cue-a');
  for (let opened = 1; opened < 6 && await accented.count() === 0; opened += 1) {
    await page.getByRole('button', { name: 'Следующий шаг' }).click();
    await nextFrames(page);
  }
  await expect(accented.first()).toBeVisible();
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

/**
 * One place of the screen for the whole show.
 *
 * The controls used to stand above the steps: every press opened a step below the fold, so
 * the teacher scrolled down after it and back up after the button — and on the last step
 * «Свернуть шаги» took over the very pixels «Следующий шаг» had just been pressed in, one
 * repeated press away from erasing the lesson. The place of the press, the arrival of the
 * step and the emptiness of that place at the end are checked on every step of a solution,
 * not on one chosen step: each of them is a separate chance for the column to move.
 */
test('the reveal control holds one place and brings every opened step into view', async ({ page }) => {
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  // The task opens with its school method; this check reads the coordinate method's own drawing.
  await chooseMethod(page, 'coordinate');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();

  const scroll = page.locator('.column--right .column__scroll');
  const controls = page.locator('.steps-controls');
  const counter = page.locator('.steps-controls__counter');
  await expect(counter).toHaveText(/^шаг 0 из \d+$/);
  const total = Number(/из (\d+)/.exec((await counter.textContent()) ?? '')?.[1]);
  expect(total).toBeGreaterThan(2);

  const pressed: { x: number; y: number; width: number; height: number }[] = [];
  for (let opened = 1; opened <= total; opened += 1) {
    const reveal = page.getByRole('button', { name: opened === 1 ? 'Показать первый шаг' : 'Следующий шаг', exact: true });
    const place = (await reveal.boundingBox())!;
    const column = (await scroll.boundingBox())!;
    // The press itself never asks for a scroll: the button is whole inside the column.
    expect(place.y, `the button of step ${opened} is wholly inside the column`).toBeGreaterThanOrEqual(column.y - 1);
    expect(place.y + place.height, `the button of step ${opened} is wholly inside the column`).toBeLessThanOrEqual(column.y + column.height + 1);
    pressed.push(place);

    await reveal.click();
    await expect(page.locator('.step')).toHaveCount(opened);

    // What the press opened arrives on screen, and its end stays clear of the controls.
    const step = (await page.locator('.step').nth(opened - 1).boundingBox())!;
    const row = (await controls.boundingBox())!;
    const view = (await scroll.boundingBox())!;
    expect(step.y + step.height, `the end of step ${opened} did not go under the buttons`).toBeLessThanOrEqual(row.y + 1);
    expect(step.y + step.height, `the end of step ${opened} is visible in the column`).toBeGreaterThan(view.y);
    await expect(counter).toHaveText(`шаг ${opened} из ${total}`);
  }

  // Every repeat of the same press lands in the same place, to the pixel.
  for (const place of pressed.slice(2)) expect(place).toEqual(pressed[1]);

  // And that place holds no button once the solution is open to the end: the press a
  // teacher repeats cannot become «Свернуть шаги».
  const repeated = pressed[pressed.length - 1];
  const button = await page.evaluate(
    (spot) => document.elementFromPoint(spot.x, spot.y)?.closest('button')?.textContent?.trim() ?? null,
    { x: repeated.x + repeated.width / 2, y: repeated.y + repeated.height / 2 },
  );
  expect(button, 'no button should remain under the last press').toBeNull();
  await expect(page.getByText('Все шаги показаны')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Свернуть шаги', exact: true })).toBeVisible();
});

/**
 * The keyboard reaches the end of the solution and does not collapse it.
 *
 * The button that opens steps disappears with the last step it had to open, and a keyboard
 * standing on it used to be dropped to the page — with the whole application to tab through
 * before the solution was reachable again. Pressing Enter once too often must also stay
 * harmless, which it is only while no button takes the place the reveal button had.
 */
test('a keyboard walking the solution with Enter never lands on collapsing it', async ({ page }) => {
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  const total = Number(/из (\d+)/.exec((await page.locator('.steps-controls__counter').textContent()) ?? '')?.[1]);

  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).focus();
  for (let opened = 1; opened <= total; opened += 1) {
    await page.keyboard.press('Enter');
    await expect(page.locator('.step')).toHaveCount(opened);
  }

  // The keyboard is on the step the last press opened, so one press too many only
  // re-selects that step.
  await expect(page.locator('.step').nth(total - 1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.step')).toHaveCount(total);
  await expect(page.locator('.step').nth(total - 1)).toHaveAttribute('aria-pressed', 'true');
});

/**
 * A recalculation does not take the class away from the place being read.
 *
 * Switching the length unit inserts a scale step at the front of the solution, and every
 * step below it moves down by that step's height. Nothing about the reveal changed, so the
 * step under discussion has to stay where it was on the screen rather than slide out from
 * under the class.
 */
test('a recomputed solution keeps the step under discussion in its place', async ({ page }) => {
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await page.getByRole('button', { name: 'Решить', exact: true }).click();
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const discussed = page.locator('.step').last();
  await discussed.click();
  await expect(discussed).toHaveAttribute('aria-pressed', 'true');
  const before = (await discussed.boundingBox())!;

  await chooseScale(page, 'масштаб a');
  await expect(page.locator('.step__title').first()).toHaveText('Нормировка масштаба');

  const active = page.locator('.step[aria-pressed="true"]');
  await expect(active).toBeInViewport();
  const after = (await active.boundingBox())!;
  expect(Math.abs(after.y - before.y), 'the step stayed at the same place on the screen').toBeLessThan(3);
});
