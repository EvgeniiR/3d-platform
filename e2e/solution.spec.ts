import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  chooseMethod,
  chooseScale,
  exitWalkthrough,
  libraryButton,
  libraryDialog,
  nextFrames,
  openTaskFields,
  openWorkPanel,
  fillTaskField,
  openWalkthrough,
  waitForScene,
  walkthroughCard,
  walkthroughEntry,
} from './helpers';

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
  // Fill the mathematical fields directly in the linked statement.
  await openTaskFields(page);
  await fillTaskField(page, 'Первая прямая', ['A', 'B']);
  await fillTaskField(page, 'Вторая прямая', ['A', 'C']);
  await openWalkthrough(page);
}

/** Open one fully prepared fixture so the drawing receives its real solution cues. */
async function openLibraryTask(page: Page, title: string): Promise<void> {
  await libraryButton(page).click();
  const dialog = libraryDialog(page);
  await dialog.getByRole('tab', { name: 'Задачник' }).click();
  await dialog.getByRole('button', { name: 'Готовые задачи', exact: true }).click();
  await dialog.locator('.library-item').filter({ hasText: title }).click();
  await dialog.getByRole('complementary', { name: 'Просмотр задачи' }).getByRole('button', { name: 'Открыть копию', exact: true }).click();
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
  await openWalkthrough(page);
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

// The geometric argument draws the angle it measures by its rays; the coordinate one draws the angle between the lines.
for (const [method, label] of [
  ['synthetic', /∠B₁AD₁$/],
  ['coordinate', /^φ$/],
] as const)
  test(`angle annotation also keeps clear of drawing labels: ${method}`, async ({ page }) => {
    await openLibraryTask(page, 'Куб: угол между AB₁ и BC₁');
    await chooseMethod(page, method);
    await showFinalCues(page);

    await expect(page.locator('.viewport-labels .scene-label--cue').filter({ hasText: label })).toBeVisible();
    expect(await cueLabelCollisions(page)).toEqual([]);
    expect(await cueLabelsOutside(page)).toEqual([]);
  });

test('a unit of length recalculates the solution without collapsing what is shown to the class', async ({ page }) => {
  await solveAngleLines(page);

  const card = walkthroughCard(page);
  const counter = card.locator('.walkthrough__counter');
  await expect(counter).toHaveText(/^Шагов: \d+$/u);
  const total = Number((await counter.textContent())!.match(/\d+$/u)![0]);
  expect(total).toBeGreaterThan(0);
  const expectedRevealed = Math.min(2, total);
  const rows = card.locator('.steps > li');
  const navigation = card.locator('[data-practice-target="solution-step"]');
  // Each actual step takes one or two presses according to its prepared reveal mode.
  for (let count = 1; count <= expectedRevealed; count += 1) {
    await navigation.click();
    await expect(rows).toHaveCount(count);
    const current = rows.last().locator('button.step');
    await expect(current).toHaveAttribute('data-step-stage', /^(question|full)$/u);
    if ((await current.getAttribute('data-step-stage')) === 'question') {
      await navigation.click();
      await expect(rows).toHaveCount(count);
      await expect(current).toHaveAttribute('data-step-stage', 'full');
    }
  }
  await expect(rows).toHaveCount(expectedRevealed);
  const shown = await card.locator('.step__title').allTextContents();
  expect(shown).toHaveLength(expectedRevealed);

  // Keep the actual last discussed step active, including a complete one-step argument.
  const discussed = page.locator('.step').nth(shown.length - 1);
  await discussed.click();
  await expect(discussed).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  const answer = page.locator('.answer__value');
  await expect(answer).toBeVisible();

  await chooseScale(page, 'масштаб a');
  await openWorkPanel(page, 'solution');

  // Returning to the retained Solution tab restores the disclosed argument in the new units.
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(walkthroughCard(page).locator('.statement--linked-view')).toBeVisible();
  await expect(walkthroughCard(page).locator('.statement--linked-view')).toContainText('AB');
  await expect(walkthroughCard(page).locator('.statement--linked-view')).toContainText('AC');
  await expect(walkthroughEntry(page)).toHaveCount(0);
  await expect(answer).toBeVisible();

  // The shown steps are in place, scale normalisation was added to them, the highlight is kept.
  await expect(page.locator('.step__title')).toHaveText(['Нормировка масштаба', ...shown]);
  await expect(page.locator('.step[aria-pressed="true"] .step__title')).toHaveText(shown.at(-1)!);
});

test('switching off the unit of length restores the original solution', async ({ page }) => {
  await chooseScale(page, 'масштаб a');
  await solveAngleLines(page);
  await page.getByRole('button', { name: 'Показать все шаги' }).click();
  const withScale = await page.locator('.step__title').allTextContents();
  expect(withScale[0]).toBe('Нормировка масштаба');

  await chooseScale(page, 'без единицы');
  await openWorkPanel(page, 'solution');

  await expect(walkthroughCard(page)).toBeVisible();
  await expect(walkthroughCard(page).locator('.statement--linked-view')).toBeVisible();
  await expect(walkthroughCard(page).locator('.statement--linked-view')).toContainText('AB');
  await expect(walkthroughCard(page).locator('.statement--linked-view')).toContainText('AC');
  await expect(page.locator('.step__title')).toHaveText(withScale.slice(1));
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
  // The geometric proof of this angle is one triangle step that draws both lines in one accent; the coordinate
  // argument gives the two lines their own accents, which is what the tokens must follow.
  await chooseMethod(page, 'coordinate');
  // A solved question with every step still folded puts no step colours on the figure, and
  // so may promise none in the text either.
  await expect(page.locator('.statement-token--cue-a')).toHaveCount(0);
  await expect(page.locator('.statement-token--cue-b')).toHaveCount(0);

  await page.getByRole('button', { name: 'Показать первый шаг' }).click();
  // The coordinate method opens with steps that paint only muted background cues (the frame,
  // the point coordinates): walk on to the first step whose drawing gives the lines their
  // own accents, instead of assuming it is the second.
  const accented = page.locator('.viewport-labels .scene-label--cue-a');
  for (let opened = 1; opened < 6 && (await accented.count()) === 0; opened += 1) {
    await page.getByRole('button', { name: 'Следующий шаг' }).click();
    await nextFrames(page);
  }
  await expect(accented.first()).toBeVisible();
  await expect(walkthroughCard(page).locator('.statement-token--cue-a .statement-token__value')).toHaveText('AB');
  await expect(walkthroughCard(page).locator('.statement-token--cue-b .statement-token__value')).toHaveText('AC');

  // Not merely «some colour»: the same colour the drawing gave that object.
  for (const accent of ['a', 'b']) {
    const token = await walkthroughCard(page)
      .locator(`.statement-token--cue-${accent}`)
      .evaluate((element) => getComputedStyle(element).borderTopColor);
    const drawn = await page
      .locator(`.viewport-labels .scene-label--cue-${accent}`)
      .first()
      .evaluate((element) => getComputedStyle(element).color);
    expect(token, accent).toBe(drawn);
  }

  // The accent belongs to the solution and leaves with it: a question that changed has no
  // drawing to point at any more.
  await exitWalkthrough(page);
  await openTaskFields(page);
  const field = page.locator('.question-field[data-slot-key="l1"]');
  const edit = field.getByRole('button', { name: 'Изменить поле «Первая прямая»', exact: true });
  if (await edit.isVisible()) await edit.click();
  await field.getByRole('button', { name: 'Убрать точку A из поля «Первая прямая»', exact: true }).click();
  await expect(walkthroughEntry(page)).toBeDisabled();
  await expect(page.locator('.statement-token--cue-a')).toHaveCount(0);
  await expect(page.locator('.statement-token--cue-b')).toHaveCount(0);
});

/**
 * One place of the screen for the whole show.
 *
 * The controls stand in a bar under the scrolling list of steps: a press that opened a step
 * below the fold would otherwise send the teacher scrolling down after it and back up after
 * the button, and a button that changed its meaning on the last step would stand one
 * repeated press away from erasing the lesson. The place of the press, the arrival of the
 * step and what that place holds at the end are checked on every step of a solution, not on
 * one chosen step: each of them is a separate chance for the card to move.
 */
test('the reveal control holds one place and brings every opened step into view', async ({ page }) => {
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  // The task opens with its school method; this check reads the coordinate method's own drawing.
  await chooseMethod(page, 'coordinate');
  await openWalkthrough(page);

  const card = walkthroughCard(page);
  const scroll = card.locator('.walkthrough__scroll');
  const controls = card.locator('.walkthrough__nav');
  const counter = card.locator('.walkthrough__counter');
  await expect(counter).toHaveText(/^Шагов: \d+$/);
  const total = Number(/(\d+)$/.exec((await counter.textContent()) ?? '')?.[1]);
  expect(total).toBeGreaterThan(2);

  const pressed: { x: number; y: number; width: number; height: number }[] = [];
  for (let opened = 1; opened <= total; opened += 1) {
    const reveal = card.getByRole('button', { name: opened === 1 ? 'Показать первый шаг' : 'Следующий шаг', exact: true });
    const place = (await reveal.boundingBox())!;
    const column = (await card.boundingBox())!;
    // The press itself never asks for a scroll: the button is whole inside the card.
    expect(place.y, `the button of step ${opened} is wholly inside the card`).toBeGreaterThanOrEqual(column.y - 1);
    expect(place.y + place.height, `the button of step ${opened} is wholly inside the card`).toBeLessThanOrEqual(
      column.y + column.height + 1,
    );
    pressed.push(place);

    await reveal.click();
    await expect(card.locator('button.step')).toHaveCount(opened);

    // What the press opened arrives on screen, and its end stays clear of the controls.
    await expect
      .poll(
        async () => {
          const step = (await card
            .locator('.steps > li')
            .nth(opened - 1)
            .boundingBox())!;
          const row = (await controls.boundingBox())!;
          const view = (await scroll.boundingBox())!;
          return step.y + step.height <= row.y + 1 && step.y + step.height > view.y;
        },
        { message: `the end of step ${opened} is visible in the card and clear of the buttons` },
      )
      .toBe(true);
    await expect(counter).toHaveText(`Шаг ${opened} из ${total}`);
  }

  // Every repeat of the same press lands in the same place, to the pixel.
  for (const place of pressed.slice(2)) expect(place).toEqual(pressed[1]);

  // And that place holds only a disabled button once the solution is open to the end: the
  // press a teacher repeats cannot become anything else.
  const repeated = pressed[pressed.length - 1];
  const button = await page.evaluate(
    (spot) => {
      const found = document.elementFromPoint(spot.x, spot.y)?.closest('button');
      return found ? { text: found.textContent?.trim() ?? '', disabled: found.disabled } : null;
    },
    { x: repeated.x + repeated.width / 2, y: repeated.y + repeated.height / 2 },
  );
  expect(button, 'only the finished, disabled button remains under the last press').toEqual({ text: 'Все шаги показаны', disabled: true });
});

/**
 * The keyboard reaches the end of the solution and does not collapse it.
 *
 * The button that opens steps is disabled with the last step it had to open, and a keyboard
 * standing on it would be dropped to the page — with the whole application to tab through
 * before the solution was reachable again. Focus moves to the step the last press opened, and
 * pressing Enter once too often stays harmless: nothing takes the place of the reveal button.
 */
test('a keyboard walking the solution with Enter never lands on collapsing it', async ({ page }) => {
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await openWalkthrough(page);
  const total = Number(/(\d+)$/.exec((await walkthroughCard(page).locator('.walkthrough__counter').textContent()) ?? '')?.[1]);

  await page.getByRole('button', { name: 'Показать первый шаг', exact: true }).focus();
  for (let opened = 1; opened <= total; opened += 1) {
    await page.keyboard.press('Enter');
    await expect(page.locator('.step')).toHaveCount(opened);
  }

  // The last press leaves a disabled button, so the keyboard is moved to the step it opened and
  // one press too many only re-selects that step.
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
  // A window the list does not fit in: where it fits, the new step only makes room above and
  // nothing the class reads can slide out of sight.
  await page.setViewportSize({ width: 1920, height: 640 });
  await openLibraryTask(page, 'Куб: расстояние от A до плоскости BDC₁');
  await openWalkthrough(page);
  await page.getByRole('button', { name: 'Показать все шаги', exact: true }).click();
  const discussed = page.locator('.step').last();
  await discussed.click();
  await expect(discussed).toHaveAttribute('aria-pressed', 'true');
  const scroll = walkthroughCard(page).locator('.walkthrough__scroll');
  expect(await scroll.evaluate((node) => node.scrollHeight > node.clientHeight), 'the steps overflow the card').toBe(true);
  await expect(discussed).toBeInViewport();
  const discussedTitle = await discussed.locator('.step__title').textContent();
  const before = (await discussed.boundingBox())!;

  await chooseScale(page, 'масштаб a');
  await openWorkPanel(page, 'solution');
  await expect(walkthroughCard(page)).toBeVisible();
  await expect(page.locator('.step__title').first()).toHaveText('Нормировка масштаба');

  const active = page.locator('.step[aria-pressed="true"]');
  await expect(active).toHaveCount(1);
  await expect(active.locator('.step__title')).toHaveText(discussedTitle!);
  await expect(active).toBeInViewport();
  const after = (await active.boundingBox())!;
  expect(Math.abs(after.y - before.y), 'the step stayed at the same place on the screen').toBeLessThan(3);
});
