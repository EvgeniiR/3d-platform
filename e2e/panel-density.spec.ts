import {
  openMethodChoice,
  fillTaskField,
  nextFrames,
  openAppearance,
  openObjectCatalog,
  openStatementEditor,
  openWorkPanel,
  openTaskbookTask,
  touchDrag,
  waitForScene,
} from './helpers';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';

async function resizeProblem(page: Page, width: number): Promise<void> {
  const handle = page.getByRole('separator');
  const current = Number(await handle.getAttribute('aria-valuenow'));
  const bounds = (await handle.boundingBox())!;
  const from = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  const dx = current - width;
  if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) {
    await touchDrag(page, from, dx, 0);
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(handle).toHaveAttribute('aria-valuenow', String(width));
  await nextFrames(page);
}

async function targetSize(control: Locator, minimum: number): Promise<void> {
  const box = (await control.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(minimum);
  expect(box.height).toBeGreaterThanOrEqual(minimum);
}

// 360 px is the public resize floor; 400 px adds a narrow-width stress case below the generous default.
for (const locale of ['ru', 'en'] as const) {
  for (const width of [360, 400]) {
    test(`problem authoring uses the available space at ${width}px in ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width: 1680, height: 1000 });
      await page.goto(`/?lang=${locale}`);
      await waitForScene(page);
      await openWorkPanel(page, 'problem');
      await resizeProblem(page, width);
      const panel = page.locator('.column--right');
      const workPanel = page.locator('.work-panel');
      const outerWidth = (await workPanel.boundingBox())!.width;
      // The splitter's strip is the panel's own padding (`panel-resize.spec.ts`); the problem takes all the rest.
      const frameWidth = await workPanel.evaluate((element) => {
        const style = getComputedStyle(element);
        return (
          parseFloat(style.borderLeftWidth) +
          parseFloat(style.borderRightWidth) +
          parseFloat(style.paddingLeft) +
          parseFloat(style.paddingRight)
        );
      });
      expect(outerWidth).toBe(width);
      expect((await panel.boundingBox())!.width).toBeCloseTo(outerWidth - frameWidth, 3);
      const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
      const minimum = coarse ? 48 : 40;
      const heading = panel.getByRole('heading', { name: locale === 'ru' ? 'Условие' : 'Statement', exact: true });
      const edit = panel.getByRole('button', { name: locale === 'ru' ? 'Редактировать текст' : 'Edit wording', exact: true });
      const header = panel.locator('.statement-mode__head');
      const reading = panel.locator('.statement-editor__surface--reading');
      await expect(reading).toBeVisible();
      const headingBox = (await heading.boundingBox())!;
      const editBox = (await edit.boundingBox())!;
      // Long localized actions may wrap once to retain the board's primary target size.
      const sharedRow = Math.min(headingBox.y + headingBox.height, editBox.y + editBox.height) > Math.max(headingBox.y, editBox.y);
      if (!sharedRow) expect(editBox.y).toBeGreaterThanOrEqual(headingBox.y + headingBox.height);
      expect((await header.boundingBox())!.height).toBeLessThanOrEqual(minimum * 2 + 16);
      const panelBox = (await panel.boundingBox())!;
      for (const box of [headingBox, editBox]) {
        expect(box.x).toBeGreaterThanOrEqual(panelBox.x);
        expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width);
      }
      await targetSize(edit, minimum);
      const headerBox = (await header.boundingBox())!;
      const readingBox = (await reading.boundingBox())!;
      expect(readingBox.y - headerBox.y - headerBox.height).toBeGreaterThanOrEqual(0);
      expect(readingBox.y - headerBox.y - headerBox.height).toBeLessThanOrEqual(12);
      // The canonical fields remain complete independently of the readable statement.
      const fields = panel.locator('#task-data-slots .question-field');
      await expect(fields).toHaveCount(2);
      for (const field of await fields.all()) {
        for (const button of await field.locator('.question-field__actions button').all()) await targetSize(button, minimum);
      }
      await fillTaskField(page, locale === 'ru' ? 'Первая прямая' : 'First line', ['A', 'B']);
      await fillTaskField(page, locale === 'ru' ? 'Вторая прямая' : 'Second line', ['A', 'C']);
      await expect(fields.nth(0).locator('.question-field__value')).toHaveText('AB');
      await expect(fields.nth(1).locator('.question-field__value')).toHaveText('AC');
      const chips = reading.locator('.statement-token--taskField .statement-token__value');
      await expect(chips.locator('.statement-token__label')).toHaveText(['AB', 'AC']);
      // Reading links are compact shortcuts; the primary canonical controls keep 40/48 px targets.
      const overlaps = await chips.evaluateAll((nodes) =>
        nodes.flatMap((node, index) => {
          const a = node.getBoundingClientRect();
          return nodes
            .slice(index + 1)
            .filter((other) => {
              const b = other.getBoundingClientRect();
              return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
            })
            .map(() => index);
        }),
      );
      expect(overlaps).toEqual([]);
      const longCondition =
        locale === 'ru'
          ? 'В правильной четырёхугольной призме ABCDA₁B₁C₁D₁ точки M и N являются серединами рёбер AA₁ и BC. Докажите взаимное расположение указанных прямых и найдите угол между прямыми AB и AC, подробно обосновывая каждое построение.'
          : 'In the right square prism ABCDA₁B₁C₁D₁, points M and N are the midpoints of edges AA₁ and BC. Prove the relative position of the specified lines and find the angle between lines AB and AC, justifying every construction in full.';
      await openStatementEditor(page);
      await panel.getByRole('textbox', { name: /^(Условие, связанное с фигурой|Statement linked to the figure)$/ }).fill(longCondition);
      await panel.getByRole('button', { name: /^(Завершить редактирование|Finish editing)$/, exact: true }).click();
      await expect(reading).toHaveText(longCondition);
      expect(await reading.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      await expect(fields.nth(0).locator('.question-field__value')).toHaveText('AB');
      await expect(fields.nth(1).locator('.question-field__value')).toHaveText('AC');
      const methods = await openMethodChoice(page);
      await methods.scrollIntoViewIfNeeded();
      await expect(methods).toBeVisible();
      await expect(methods.locator('input[type="radio"]:checked')).toHaveCount(1);
      // The splitter's strip leaves the floor width under the chooser's own 260 px threshold: there a method's details stand below it.
      const stacked = (await panel.locator('.solution-method').boundingBox())!.width <= 260;
      expect(stacked).toBe(width === 360);
      for (const method of await methods.locator('.method-option').all()) {
        expect((await method.boundingBox())!.height).toBeGreaterThanOrEqual(minimum);
        const selection = method.locator('.method-option__selection');
        const detail = method.locator('.method-option__details');
        const summary = detail.locator('summary');
        await targetSize(selection, minimum);
        await targetSize(summary, minimum);
        // Both boxes are read in one frame: two protocol round trips can straddle a sub-pixel scroll or reflow.
        const { selectionBox, summaryBox } = await method.evaluate((element) => {
          const rect = (selector: string) => element.querySelector(selector)!.getBoundingClientRect();
          const [selected, opener] = [rect('.method-option__selection'), rect('.method-option__details summary')];
          return {
            selectionBox: { x: selected.x, y: selected.y, width: selected.width, height: selected.height },
            summaryBox: { x: opener.x, y: opener.y, width: opener.width, height: opener.height },
          };
        });
        expect((await method.locator('.method-option__copy').boundingBox())!.width).toBeGreaterThanOrEqual(100);
        if (stacked) expect(summaryBox.y).toBeGreaterThanOrEqual(selectionBox.y + selectionBox.height);
        else {
          expect(summaryBox.x).toBeGreaterThanOrEqual(selectionBox.x + selectionBox.width);
          expect(Math.abs(summaryBox.y - selectionBox.y)).toBeLessThanOrEqual(1);
        }
        expect(await method.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
        await expect(detail).not.toHaveAttribute('open');
        await summary.click();
        await expect(detail).toHaveAttribute('open', '');
        expect(await method.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
        await summary.click();
      }
      const primary = panel.locator('.solve-row .btn--primary');
      await primary.scrollIntoViewIfNeeded();
      await expect(primary).toBeEnabled();
      await targetSize(primary, minimum);
      await expect(primary).toBeInViewport({ ratio: 1 });
      expect(await panel.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    });
  }
}

test('a taskbook segment keeps appearance together behind an explicit secondary disclosure', async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 1000 });
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openTaskbookTask(page, 'Куб: угол между AB₁ и BC₁', { exact: true });
  await openObjectCatalog(page);
  const drawer = page.locator('.column--left');
  await drawer.locator('[data-catalog-group="drawn"]').getByTestId('segment-row').filter({ hasText: 'AB₁' }).click();
  const inspector = drawer.locator('[data-figure-route="inspector"]');
  await expect(inspector.locator('.context-panel__head strong')).toHaveText('Отрезок AB₁');
  const palette = inspector.locator('.segment-colors');
  const bold = inspector.locator('[data-practice-target="bold"]');
  await expect(palette).toBeHidden();
  await expect(inspector.locator('.object-appearance__toggle')).toHaveAttribute('aria-expanded', 'false');
  await openAppearance(inspector);
  await palette.scrollIntoViewIfNeeded();
  await expect(palette).toBeVisible();
  await expect(bold).toBeVisible();
  await expect(inspector.locator('.object-appearance__summary')).toContainText('линия');
  await expect(inspector.locator('.object-appearance__reason')).toHaveText('Объект назван в условии задачи: чертёж обязан его показывать.');
  await expect(inspector.locator('.object-appearance__body .segment-inspector__label')).toHaveText('Цвет');
  await expect(palette.locator('.segment-color[aria-pressed="true"]')).toHaveCount(1);
  await expect(palette.locator('..').locator(':scope > .hint')).toHaveText('Выбран: обычный');
  const positions = await inspector.evaluate((element) => {
    const scroll = element.closest('.column__scroll')!;
    const view = scroll.getBoundingClientRect();
    const palette = element.querySelector('.segment-colors')!.getBoundingClientRect();
    const bold = element.querySelector('[data-practice-target="bold"]')!.getBoundingClientRect();
    const toggle = element.querySelector('.object-appearance__toggle')!.getBoundingClientRect();
    const reason = element.querySelector('.object-appearance__reason')!.getBoundingClientRect();
    const body = element.querySelector('.object-appearance__body')!.getBoundingClientRect();
    const fieldset = element.querySelector('.object-appearance__body .segment-inspector__fieldset')!.getBoundingClientRect();
    const label = element.querySelector('.object-appearance__body .segment-inspector__label')!.getBoundingClientRect();
    const caption = element.querySelector('.segment-colors')!.parentElement!.querySelector(':scope > .hint')!.getBoundingClientRect();
    const thicknessGroup = element.querySelector('[data-practice-target="bold"]')!.closest('.action-group')!.getBoundingClientRect();
    return {
      top: view.top,
      bottom: view.bottom,
      paletteTop: palette.top,
      paletteBottom: palette.bottom,
      boldTop: bold.top,
      boldBottom: bold.bottom,
      toggleBottom: toggle.bottom,
      reasonTop: reason.top,
      reasonBottom: reason.bottom,
      bodyTop: body.top,
      fieldsetTop: fieldset.top,
      labelTop: label.top,
      labelBottom: label.bottom,
      captionTop: caption.top,
      captionBottom: caption.bottom,
      fieldsetBottom: fieldset.bottom,
      thicknessGroupTop: thicknessGroup.top,
    };
  });
  expect(positions.paletteTop).toBeGreaterThanOrEqual(positions.top);
  expect(positions.boldBottom).toBeLessThanOrEqual(positions.bottom);
  expect(positions.reasonTop).toBeGreaterThanOrEqual(positions.toggleBottom);
  expect(positions.reasonTop - positions.toggleBottom).toBeLessThanOrEqual(16);
  expect(positions.bodyTop).toBeGreaterThanOrEqual(positions.reasonBottom);
  expect(positions.bodyTop - positions.reasonBottom).toBeLessThanOrEqual(16);
  expect(positions.fieldsetTop).toBeGreaterThanOrEqual(positions.bodyTop);
  expect(positions.fieldsetTop - positions.bodyTop).toBeLessThanOrEqual(16);
  expect(positions.labelTop).toBeGreaterThanOrEqual(positions.fieldsetTop);
  expect(positions.labelTop - positions.fieldsetTop).toBeLessThanOrEqual(16);
  expect(positions.paletteTop).toBeGreaterThanOrEqual(positions.labelBottom);
  expect(positions.paletteTop - positions.labelBottom).toBeLessThanOrEqual(8);
  expect(positions.captionTop).toBeGreaterThanOrEqual(positions.paletteBottom);
  expect(positions.captionTop - positions.paletteBottom).toBeLessThanOrEqual(8);
  expect(positions.fieldsetBottom).toBeGreaterThanOrEqual(positions.captionBottom);
  expect(positions.fieldsetBottom - positions.captionBottom).toBeLessThanOrEqual(1);
  expect(positions.thicknessGroupTop).toBeGreaterThanOrEqual(positions.fieldsetBottom);
  expect(positions.thicknessGroupTop - positions.fieldsetBottom).toBeLessThanOrEqual(16);
  expect(positions.boldTop).toBeGreaterThanOrEqual(positions.thicknessGroupTop);
  expect(positions.boldTop - positions.thicknessGroupTop).toBeLessThanOrEqual(12);
  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  await targetSize(bold, coarse ? 48 : 40);
  for (const swatch of await palette.locator('.segment-color').all()) await targetSize(swatch, coarse ? 48 : 40);
});
