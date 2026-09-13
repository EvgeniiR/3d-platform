import { type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { nextFrames, useCoarsePointer, waitForScene, waitForSavedDraft, waitForStoredWork, canvas, touchDrag } from './helpers';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const guide = (page: Page) => page.getByRole('region', { name: 'Практическое знакомство' });
const click = (page: Page, name: string, touch = false) => touch ? page.getByRole('button', { name, exact: true }).tap() : page.getByRole('button', { name, exact: true }).click();
async function start(page: Page, url = '/') {
  await page.goto(url); await waitForScene(page, false);
  await click(page, 'Начать знакомство'); await expect(guide(page)).toBeVisible();
}
async function targetPoint(page: Page, touch = false) {
  const marker = page.locator('.practice-point-target'); await expect(marker).toBeVisible(); await nextFrames(page, 2);
  const box = (await marker.boundingBox())!; const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}
async function chooseFigure(page: Page, touch = false) {
  await click(page, 'Изменить', touch);
  await page.getByLabel('Шаблон многогранника').selectOption('box');
  await expect(guide(page)).toHaveAttribute('data-phase', '1');
}
async function drawDiagonal(page: Page, touch = false) {
  await chooseFigure(page, touch);
  const draw = page.locator('.tool[aria-label^="Построить отрезок"]'); if(touch) await draw.tap(); else await draw.click();
  await targetPoint(page, touch); await expect(page.locator('.practice-callout')).toContainText('Первый конец отмечен');
  await targetPoint(page, touch); await expect(guide(page)).toHaveAttribute('data-phase', '2');
}
async function finishPractice(page: Page, touch = false) {
  const select = page.locator('.tool[aria-label^="Выбрать —"]'); if(touch) await select.tap(); else await select.click();
  await click(page, 'Развёртка', touch); await expect(guide(page)).toHaveAttribute('data-phase', '4');
  await click(page, 'Проекция', touch);
  await page.getByLabel('Относительно чего строить чертёж').selectOption('v:A');
  await expect(guide(page)).toHaveAttribute('data-phase', '6');
  await click(page, 'Фигура', touch); await click(page, 'Оформление ▾', touch);
  await click(page, 'Каркас', touch); await expect(guide(page)).toHaveAttribute('data-phase', '8');
  if (touch) { await click(page, 'Оформление ▾', touch); await expect(page.locator('.display-settings')).toHaveCount(0); await click(page, 'Оформление ▾', touch); }
  await click(page, 'По умолчанию', touch);
  await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  await expect(page.locator('.scene-readout__name')).toHaveCount(0);
}
for (const width of [1280, 1920]) test(`guided appearance keeps keyboard focus on the enabled command at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1080 });
  await start(page); await drawDiagonal(page);
  await page.locator('.tool[aria-label^="Выбрать —"]').click();
  await click(page, 'Развёртка'); await click(page, 'Проекция');
  await page.getByLabel('Относительно чего строить чертёж').selectOption('v:A');
  await click(page, 'Фигура'); await expect(guide(page)).toHaveAttribute('data-phase', '7');
  const trigger = page.locator('.center-status .popover__button');
  const menu = page.locator('.popover__panel');
  const wireframe = menu.locator('[data-practice-target="wireframe"]');
  const normal = menu.locator('[data-practice-target="normal"]');
  // Reach the opener through native Tab from the just-used Figure tab.
  for (let count = 0; count < 30 && !(await trigger.evaluate((node) => node === document.activeElement)); count++) await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Tab');
  const successor = await page.locator(':focus').elementHandle();
  await page.keyboard.press('Shift+Tab'); await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(normal).toHaveAttribute('inert', ''); await expect(wireframe).toBeFocused();
  const evidence = 'walkthrough/2026-09-13-school-methods-ui/popover-focus-recovery';
  mkdirSync(evidence, { recursive: true });
  await page.waitForSelector('.viewport canvas'); await nextFrames(page);
  await page.screenshot({ path: `${evidence}/guide-${width}-wireframe-focused.png` });
  await page.keyboard.press('Shift+Tab'); await expect(menu).toBeHidden(); await expect(trigger).toBeFocused();
  await page.keyboard.press('Space'); await expect(wireframe).toBeFocused();
  await page.keyboard.press('Tab'); await expect(menu).toBeHidden();
  expect(await page.evaluate((node) => node === document.activeElement, successor)).toBe(true);
  await page.keyboard.press('Shift+Tab'); await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter'); await expect(wireframe).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(guide(page)).toHaveAttribute('data-phase', '8');
  await expect(wireframe).toHaveAttribute('inert', ''); await expect(normal).toBeFocused();
  await nextFrames(page);
  await page.screenshot({ path: `${evidence}/guide-${width}-normal-focused.png` });
  await page.keyboard.press('Escape'); await expect(menu).toBeHidden(); await expect(trigger).toBeFocused();
  await page.keyboard.press('Space'); await expect(normal).toBeFocused();
  // An intentional move to Help must win over the panel's pending focus repair.
  await click(page, 'Справка'); await expect(menu).toBeHidden();
  const dialog = page.getByRole('dialog'); await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((node) => node.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape'); await expect(dialog).toBeHidden();
  for (let count = 0; count < 30 && !(await trigger.evaluate((node) => node === document.activeElement)); count++) await page.keyboard.press('Tab');
  await expect(trigger).toBeFocused(); await page.keyboard.press('Enter'); await expect(normal).toBeFocused();
  await page.keyboard.press('Space');
  await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  await expect(menu).toBeHidden(); await expect(trigger).toBeFocused();
  await nextFrames(page);
  await page.screenshot({ path: `${evidence}/guide-${width}-complete.png` });
  writeFileSync(`${evidence}/guide-${width}.json`, JSON.stringify({
    profile: await page.evaluate(() => ({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio, coarse: matchMedia('(pointer: coarse)').matches, noHover: matchMedia('(hover: none)').matches, touchPoints: navigator.maxTouchPoints })),
    nativeEntryAndExit: true, initialGatedFocus: 'Каркас', advancedGatedFocus: 'По умолчанию', helpFocusRetained: true, completionTriggerFocus: true,
  }, null, 2));
});
for (const width of [1280, 1920]) {
  test(`interface practice retains a real scene diagonal and observed views at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1080 }); await start(page); const height = (await guide(page).boundingBox())!.height;
    await drawDiagonal(page); await finishPractice(page);
    expect(height).toBeLessThan(width <= 1400 ? 180 : 1100);
    await click(page, 'Продолжить работу с этим примером');
    await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
    await waitForStoredWork(page); await page.reload(); await waitForScene(page, false);
    await expect(guide(page)).toHaveCount(0); await expect(page.locator('.practice-target,.practice-unavailable,.practice-point-target')).toHaveCount(0); await expect(page.locator('.column--right')).toHaveCount(1); await expect(page.locator('.column--left')).toContainText('отрезки: 1');
    await expect(page.locator('.column--left')).toContainText('Прямоугольный параллелепипед');
    await click(page, 'Оформление ▾');
    await expect(page.getByRole('button', { name: 'По умолчанию', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: 'Чистый чертёж', exact: true })).toHaveAttribute('aria-pressed', 'false');
    for (const name of ['Названия вершин', 'Невидимые — пунктиром', 'Заливка поверхностей', 'Оси', 'Сетка']) {
      await expect(page.getByRole('checkbox', { name, exact: true })).toBeChecked();
    }
    await expect(page.getByRole('checkbox', { name: 'Координаты', exact: true })).not.toBeChecked();
  });
}
test('ordinary work and history survive restricted practice, help, resume, restart and reload', async ({ page }) => {
  await page.goto('/'); await waitForScene(page); await page.getByLabel('Название задачи').fill('Retained teacher lesson');
  await click(page, 'Справка'); await click(page, 'Начать знакомство'); await drawDiagonal(page);
  for(const key of ['Control+z', 'Control+s', 'Delete', 'F10', '2']) await page.keyboard.press(key);
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await click(page, 'Справка'); await page.keyboard.press('Control+z'); await page.keyboard.press('Escape');
  await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await click(page, 'Вернуться к работе'); await expect(page.getByLabel('Название задачи')).toHaveValue('Retained teacher lesson');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await click(page, 'Справка'); await click(page, 'Продолжить знакомство'); await expect(guide(page)).toHaveAttribute('data-phase', '2');
  await guide(page).getByRole('button', { name: 'Начать заново' }).click();
  const confirm = page.getByRole('dialog'); await expect(confirm).not.toContainText('вернёт всё обратно'); await confirm.getByRole('button', { name: 'Начать заново' }).click();
  await expect(guide(page)).toHaveAttribute('data-phase', '0'); expect(await page.locator('.viewport canvas').count()).toBe(1);
  await page.reload(); await waitForScene(page, false); await expect(page.getByLabel('Название задачи')).toHaveValue('Retained teacher lesson');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('the coach replaces unrelated task controls and keeps the actual drawing action reachable', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 }); await start(page); await chooseFigure(page);
  await expect(page.locator('.column--right')).toHaveCount(0);
  await expect(page.getByText('Формула и метод', { exact: true })).toHaveCount(0);
  const pointTool = page.locator('.tool[aria-label^="Поставить точку"]');
  await expect(pointTool).toHaveAttribute('inert', '');
  await page.locator('.tool[aria-label^="Построить отрезок"]').click();
  await targetPoint(page); await expect(page.locator('.practice-callout')).toContainText('Первый конец отмечен');
  await click(page, 'Справка'); await expect(page.getByRole('dialog', { name: 'Как работать с площадкой' })).toBeVisible();
});
test('completion action keeps every word inside its compact button', async ({ page }) => {
  await start(page); await drawDiagonal(page); await finishPractice(page);
  const action = page.getByRole('button', { name: 'Продолжить работу с этим примером', exact: true });
  for (const width of [768, 900, 1024, 1280, 1399, 1920]) {
    await page.setViewportSize({ width, height: width <= 1024 ? 768 : 1080 }); await nextFrames(page, 2);
    await expect(action).toBeVisible();
    const bounds = await action.evaluate((el) => {
      const button = el.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(el);
      return { button: { left: button.left, right: button.right, top: button.top, bottom: button.bottom },
        text: [...range.getClientRects()].map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })) };
    });
    expect(bounds.button.left).toBeGreaterThanOrEqual(0); expect(bounds.button.right).toBeLessThanOrEqual(width);
    for (const rect of bounds.text) { expect(rect.left).toBeGreaterThanOrEqual(bounds.button.left); expect(rect.right).toBeLessThanOrEqual(bounds.button.right); expect(rect.top).toBeGreaterThanOrEqual(bounds.button.top); expect(rect.bottom).toBeLessThanOrEqual(bounds.button.bottom); }
  }
  await action.click(); await expect(guide(page)).toHaveCount(0);
});
test('blocked draft storage keeps ordinary work distinct', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError'); }; });
  await start(page); await drawDiagonal(page); await expect(page.locator('.practice-storage')).toContainText('Перезагрузка может удалить изменения');
  await click(page, 'Вернуться к работе'); await expect(page.locator('.column--left')).toContainText('отрезки: 0');
});
test('the real packaged file completes the interface lesson', async ({ page }) => {
  await start(page, pathToFileURL(resolve(process.env.E2E_BUILD_DIR || 'dist', 'app.html')).href); await drawDiagonal(page); await finishPractice(page);
});
test('undismissed meaningful restored work and incoming copies suppress automatic welcome', async ({ page, browser }) => {
  await page.goto('/'); await waitForScene(page); await page.getByLabel('Название задачи').fill('Meaningful recovered work'); await waitForStoredWork(page);
  await page.evaluate(() => localStorage.removeItem('stereometry.help-welcome.dismissed')); await page.reload(); await waitForScene(page, false);
  await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.getByLabel('Название задачи')).toHaveValue('Meaningful recovered work');
  await click(page, 'Поделиться'); await click(page, 'Создать ссылку'); const link = await page.getByRole('dialog').locator('input[readonly]').inputValue();
  const context = await browser.newContext(); const incoming = await context.newPage(); await incoming.goto(link); await waitForScene(incoming, false);
  await expect(incoming.getByRole('dialog', { name: 'Знакомство с площадкой' })).toHaveCount(0);
  expect(await incoming.evaluate(() => localStorage.getItem('stereometry.help-welcome.dismissed'))).toBeNull(); await context.close();
});
test.describe('coarse touch interface practice', () => {
  test.use({ hasTouch: true });
  test('all scene and view actions use touch; native select choices have an explicit automation boundary', async ({ page }) => {
    await useCoarsePointer(page); await page.setViewportSize({ width: 1024, height: 768 }); await start(page); await drawDiagonal(page, true); await finishPractice(page, true);
    const heights = await guide(page).locator('button').evaluateAll((items) => items.map((item) => item.getBoundingClientRect().height)); expect(heights.every((height) => height >= 48)).toBe(true);
  });
  test('wrong taps and hover make no construction promise; camera drags work before and after a pending endpoint', async ({ page }) => {
    await useCoarsePointer(page); await start(page); await chooseFigure(page, true);
    await page.locator('.tool[aria-label^="Построить отрезок"]').tap();
    const view = canvas(page); const box = (await view.boundingBox())!;
    for (const pending of [false, true]) {
      if (pending) await targetPoint(page, true);
      for (const spot of [[.5,.5],[.65,.7]]) {
        await page.mouse.move(box.x+box.width*spot[0],box.y+box.height*spot[1]); await nextFrames(page,2);
        await expect(page.locator('.scene-label--preview')).toHaveCount(0);
        await page.touchscreen.tap(box.x+box.width*spot[0],box.y+box.height*spot[1]); await expect(guide(page)).toHaveAttribute('data-phase','1');
      }
      for (const source of ['vertex', 'face']) for (const [dx, dy] of [[45, 20], [-35, 30], [0, -35]]) {
        const marker = (await page.locator('.practice-point-target').boundingBox())!;
        const from = source === 'vertex' ? { x: marker.x + marker.width / 2, y: marker.y + marker.height / 2 }
          : { x: box.x + box.width * .55, y: box.y + box.height * .55 };
        const before = await page.locator('[data-point-label="C"]').boundingBox();
        await touchDrag(page, from, dx, dy); await nextFrames(page, 3);
        const after = await page.locator('[data-point-label="C"]').boundingBox();
        expect(Math.abs(after!.x - before!.x) + Math.abs(after!.y - before!.y)).toBeGreaterThan(1);
        await expect(guide(page)).toHaveAttribute('data-phase', '1');
      }
      if(pending) await click(page,'Отменить отрезок',true);
    }
    await targetPoint(page,true); await targetPoint(page,true); await expect(guide(page)).toHaveAttribute('data-phase','2');
  });
});

test('a delayed named save acknowledges only ordinary work while its detached renderer is suspended', async ({ page }) => {
  await page.goto('/'); await waitForScene(page);
  await page.getByLabel('Название задачи').fill('Lesson before practice');
  await waitForSavedDraft(page, 'Lesson before practice');
  const position = await page.locator('.scene-label__name').filter({ hasText: /^A$/ }).boundingBox();
  await page.evaluate(() => {
    const original = document.querySelector('canvas');
    const check = window as unknown as { ordinaryFrames: number; releaseSave?: () => void };
    check.ordinaryFrames = 0;
    const clear = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function (mask) { if (this.canvas === original) check.ordinaryFrames++; return clear.call(this, mask); };
    const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete')!;
    let delayed = false;
    Object.defineProperty(IDBTransaction.prototype, 'oncomplete', { ...descriptor, set(callback: (event: Event) => void) {
      const transaction = this as IDBTransaction;
      if (!delayed && transaction.mode === 'readwrite' && transaction.objectStoreNames.contains('scenes')) {
        delayed = true;
        descriptor.set!.call(this, (event: Event) => { check.releaseSave = () => callback.call(transaction, event); });
      } else descriptor.set!.call(this, callback);
    } });
  });
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  const save = page.getByRole('dialog', { name: 'Сохранить сцену', exact: true });
  await save.getByRole('textbox', { name: 'Название сцены' }).fill('Named lesson acknowledged later');
  await save.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as { releaseSave?: () => void }).releaseSave))).toBe(true);
  await save.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.getByRole('button', { name: 'Справка', exact: true }).click();
  await page.getByRole('button', { name: 'Начать знакомство', exact: true }).click();
  await drawDiagonal(page);
  const frames = await page.evaluate(() => (window as unknown as { ordinaryFrames: number }).ordinaryFrames);
  await nextFrames(page, 8);
  expect(await page.evaluate(() => (window as unknown as { ordinaryFrames: number }).ordinaryFrames)).toBe(frames);
  await page.evaluate(() => (window as unknown as { releaseSave: () => void }).releaseSave());
  await nextFrames(page, 3);
  await expect(page.locator('.practice-callout')).toContainText('Диагональ AB₁ проведена');
  await page.getByRole('button', { name: 'Вернуться к работе', exact: true }).click();
  await expect(page.getByLabel('Название задачи')).toHaveValue('Named lesson acknowledged later');
  await expect(page.locator('.viewport-labels')).not.toContainText('M');
  await expect(page.getByRole('button', { name: 'Отменить', exact: true })).toBeEnabled();
  await nextFrames(page, 3);
  const returned = await page.locator('.scene-label__name').filter({ hasText: /^A$/ }).boundingBox();
  expect(Math.abs(returned!.x - position!.x)).toBeLessThan(1);
  expect(Math.abs(returned!.y - position!.y)).toBeLessThan(1);
});


test('completion reference routes keep the finished example ready for ordinary work', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await start(page); await drawDiagonal(page); await finishPractice(page);
  await expect(page.locator('.display-settings')).toHaveCount(0);
  await expect(guide(page)).toContainText('нажмите «Сохранить»');
  for (const [link, topic] of [['Как задать и решить задачу →', 'Задать и решить задачу'], ['Как сохранить и показать →', 'Сохранить и показать']]) {
    await guide(page).getByRole('button', { name: link, exact: true }).click();
    const help = page.getByRole('dialog', { name: 'Как работать с площадкой' });
    await expect(help.getByRole('tab', { selected: true })).toHaveAccessibleName(topic);
    await help.getByRole('button', { name: 'Закрыть', exact: true }).click();
    await expect(guide(page)).toHaveAttribute('data-phase', 'complete');
  }
  await click(page, 'Продолжить работу с этим примером');
  await expect(page.locator('.practice-target,.practice-unavailable')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Задача и решение', exact: true })).toBeEnabled();
});
