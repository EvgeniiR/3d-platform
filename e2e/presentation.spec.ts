import { type Locator, type Page } from '@playwright/test';
import { expect, test } from './fixtures';
import {
  addPointByCoords,
  chooseScale,
  clickScene,
  drawerSettled,
  findPointSpot,
  nextFrames,
  openFigureEditor,
  openObjectCatalog,
  openTaskFields,
  pointDefs,
  stopsOffScreen,
  tabRoute,
  waitForScene,
} from './helpers';

/**
 * Что площадка говорит, когда авторской обвязки на экране нет.
 *
 * В режиме показа обе колонки свёрнуты в створки, рельс держит только те инструменты,
 * которые ничего не строят, а любое построение отклоняется. Подсказка, написанная для
 * стола, в этот момент врёт целиком: она зовёт к кнопкам, которых класс не видит.
 * Проверяется поэтому не отдельная фраза, а связка — строка называет только то, что в
 * показе действительно есть, и названное открывается щелчком.
 */

const strip = (page: Page): Locator => page.locator('.center-status__text');

async function enterPresentation(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  await nextFrames(page);
}

/** Угол между прямыми AB и AC — задача по умолчанию, заполняется двумя списками. */
async function solveAngleLines(page: Page): Promise<void> {
  await openTaskFields(page);
  const first = page.getByLabel('Добавить точку: Первая прямая');
  await first.selectOption({ label: 'A' });
  await first.selectOption({ label: 'B' });
  const second = page.getByLabel('Добавить точку: Вторая прямая');
  await second.selectOption({ label: 'A' });
  await second.selectOption({ label: 'C' });
  await page.getByRole('button', { name: 'Решить' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

test('the status strip in presentation names the panel it can open, not the columns it folded away', async ({ page }) => {
  await expect(strip(page)).toContainText('Выберите, что хотите построить или найти');

  await enterPresentation(page);
  await expect(strip(page)).not.toContainText('слева');
  await expect(strip(page)).not.toContainText('справа');
  await expect(strip(page)).not.toContainText('Выберите, что хотите построить или найти');

  // The strip names one control, and that control is on the screen: the drawer opens
  // from the panel ribbon above the drawing, which is where presentation keeps it.
  await expect(strip(page)).toContainText('«Задача и решение»');
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(page.locator('.column--right')).toBeInViewport();
});

test('a solved task in presentation stops sending the class to the right column', async ({ page }) => {
  await solveAngleLines(page);
  // At the desk the right column is already open, so the strip does not send anyone to it.
  await expect(strip(page)).toContainText('Задача решена');
  await expect(strip(page)).not.toContainText('правой колонке');

  await enterPresentation(page);
  await expect(strip(page)).toContainText('Задача решена');
  await expect(strip(page)).not.toContainText('правой колонке');
  // The strip drives the steps itself now (e2e/step-remote.spec.ts); the drawer stays one
  // press away on the ribbon for the conditions and the method.
  await expect(page.locator('.step-remote').getByRole('button', { name: 'Показать первый шаг', exact: true })).toBeVisible();

  const drawer = page.locator('.column--right');
  await expect(drawer).not.toBeInViewport();
  await page.locator('.workspace__tabs').getByRole('button', { name: 'Задача и решение', exact: true }).click();
  await expect(drawer).toBeInViewport();
  await expect(drawer.locator('.task-summary')).toBeVisible();
});

test('the sketch page in presentation says what it has instead of going silent', async ({ page }) => {
  await page.getByRole('button', { name: 'Набросок', exact: true }).click();
  await enterPresentation(page);

  // The rail here keeps «Обзор» and «Выбрать» and nothing else, so the strip must not
  // send anyone to a drawing tool — but it should not leave the strip blank either.
  await expect(strip(page)).toContainText('«Задача и решение»');
  await expect(strip(page)).not.toContainText('инструмент');
  // Nor may it promise a rotation: the sheet under the pointer here is flat, and moving
  // it belongs to «Обзор». The companion figure is a second drawing, not this one.
  await expect(strip(page)).not.toContainText('повернуть');
});

test('the «Построение» drawer leaves out what a presentation can never use', async ({ page }) => {
  const overview = page.locator('.column--left .figure-overview');
  const unit = overview.getByRole('combobox', { name: 'Единица длины' });
  const openDrawer = async (): Promise<void> => {
    await page.locator('.workspace__tabs').getByRole('button', { name: 'Построение', exact: true }).click();
    await expect(page.locator('.column--left')).toBeInViewport();
    await expect(overview).toBeVisible();
  };

  // A document without a unit: the presentation has nothing to say about it.
  await enterPresentation(page);
  await openDrawer();
  // Neither editing entry is drawn, not even greyed out: a disabled button in front of
  // the class is a control that can do nothing.
  await expect(overview.getByRole('button', { name: 'Изменить', exact: true })).toHaveCount(0);
  await expect(overview.getByRole('button', { name: '+ Добавить', exact: true })).toHaveCount(0);
  await expect(unit).toHaveCount(0);
  await expect(overview).not.toContainText('Единица длины');
  // Looking stays: the list of objects opens as in authoring.
  await expect(overview.getByRole('button', { name: 'Все объекты', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Завершить показ' }).click();

  // With a unit, the presentation states it instead of offering a list to change it.
  await chooseScale(page, 'см');
  await expect(unit).toHaveValue('unit:cm');
  await enterPresentation(page);
  await openDrawer();
  await expect(unit).toHaveCount(0);
  await expect(overview.locator('.overview-unit')).toHaveText('Единица длины: см');

  // Leaving the presentation gives the control back.
  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await expect(overview.getByRole('button', { name: 'Изменить', exact: true })).toBeVisible();
  await expect(unit).toHaveValue('unit:cm');
});

test('«Новая задача» asks about starting a task, not about opening a scene', async ({ page }) => {
  await addPointByCoords(page, '1', '1', '1');
  await expect(pointDefs(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Новая задача', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Начать новую задачу?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Открыть сцену' })).toHaveCount(0);
  // The sentence that makes a destructive action undoable has to survive the new wording.
  await expect(dialog).toContainText('Восстановление');

  await dialog.getByRole('button', { name: 'Оставить текущую работу' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(pointDefs(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Новая задача', exact: true }).click();
  await page.getByRole('dialog', { name: 'Начать новую задачу?' })
    .getByRole('button', { name: 'Начать новую задачу' })
    .click();
  await expect(pointDefs(page)).toHaveCount(0);

  // And the promise the dialog made holds: the replaced work is in «Недавние замены».
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const scenes = page.getByRole('dialog', { name: 'Библиотека' });
  await expect(scenes.getByRole('tab', { name: /Восстановление/ })).toBeVisible();
});

test('opening a saved scene keeps its own question', async ({ page }) => {
  await addPointByCoords(page, '1', '1', '1');
  await page.getByLabel('Название задачи').fill('Сохранённая задача');
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await page.getByRole('dialog', { name: 'Сохранить сцену' })
    .getByRole('button', { name: 'Сохранить', exact: true })
    .click();
  await expect(page.locator('.toast')).toContainText('Сцена сохранена');

  await addPointByCoords(page, '2', '2', '2');
  await page.getByRole('button', { name: 'Библиотека', exact: true }).click();
  const scenes = page.getByRole('dialog', { name: 'Библиотека' });
  await scenes.locator('.scene-card').filter({ hasText: 'Сохранённая задача' })
    .getByRole('button', { name: 'Открыть' }).click();

  const dialog = page.getByRole('dialog', { name: 'Открыть другую сцену?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Открыть сцену' })).toBeVisible();
});

/**
 * The lesson screen keeps the bad news and takes away the author's answer to it.
 *
 * «Вернуть как было» and the «Отменить» beside a removal notice are the same `undo` over
 * the document. Presentation refuses every construction, folds both columns and leaves
 * the rail only the tools that build nothing, so an undo button beside the drawing was the
 * one authoring control the class could still reach — and on an interactive whiteboard it
 * is one accidental tap. What the teacher needs instead is already there: «Завершить
 * показ» over the drawing, one press away from the editor and its undo.
 */

test('a broken figure in presentation keeps the reason and loses «Вернуть как было»', async ({ page }) => {
  await openFigureEditor(page);
  await page.getByLabel('x вершины B', { exact: true }).fill('2+');

  const status = page.locator('.center-status');
  const revert = status.getByRole('button', { name: 'Вернуть как было' });
  await expect(status.locator('.status--error')).toContainText('Координаты точки B');
  await expect(revert).toBeVisible();

  await enterPresentation(page);
  // The news survives: a broken drawing is news in the middle of a lesson too.
  await expect(status.locator('.status--error')).toContainText('Координаты точки B');
  await expect(revert).toHaveCount(0);
  // And the way out of it is on the screen, not hidden behind the folded columns.
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();

  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await expect(revert).toBeVisible();
});

test('a figure warning in presentation loses the button too, and the sentence stays', async ({ page }) => {
  await openFigureEditor(page);
  // B moved to the middle of the cube: the hull still builds, and B is no longer on it.
  for (const [axis, value] of [['x', '1/2'], ['y', '1/2'], ['z', '1/2']] as const) {
    await page.getByLabel(`${axis} вершины B`, { exact: true }).fill(value);
  }

  const status = page.locator('.center-status');
  const revert = status.getByRole('button', { name: 'Вернуть как было' });
  await expect(status.locator('.status--warning')).toContainText('внутри выпуклой оболочки');
  await expect(revert).toBeVisible();

  await enterPresentation(page);
  await expect(status.locator('.status--warning')).toContainText('внутри выпуклой оболочки');
  await expect(revert).toHaveCount(0);
});

test('a removal notice does not follow the teacher into the lesson', async ({ page }) => {
  // The catalog is where a drawn segment is counted, and it is the route the removal
  // leaves the column on.
  await openObjectCatalog(page);
  await page.locator('.toolrail').getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b1 = await findPointSpot(page, 'B1');
  await page.locator('.toolrail').getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, a);
  await clickScene(page, b1);
  const drawn = page.locator('[data-catalog-group="drawn"]').getByTestId('segment-row');
  await expect(drawn).toHaveCount(1);

  await page.locator('.toolrail').getByRole('button', { name: 'Выбор объектов' }).click();
  await clickScene(page, [(a[0] + b1[0]) / 2, (a[1] + b1[1]) / 2]);
  await page.keyboard.press('Delete');
  await expect(drawn).toHaveCount(0);

  const notice = page.getByTestId('removal-notice');
  const undo = page.locator('.center-status').getByRole('button', { name: 'Отменить', exact: true });
  await expect(notice).toBeVisible();
  await expect(undo).toBeVisible();

  // The line lives on `state.message`, which the platform retires by itself after a few
  // seconds. Presentation is entered and left again around it, and the notice is required
  // back afterwards: without that second half a run slow enough for the message to expire
  // would pass on an empty strip and prove nothing about the mode.
  await page.getByRole('button', { name: 'Режим показа' }).click();
  await expect(page.getByRole('button', { name: 'Завершить показ' })).toBeVisible();
  // A report of an authoring step with its own way back is authoring: the class never saw
  // the object, and the button beside the line would edit the document.
  await expect(notice).toHaveCount(0);
  await expect(undo).toHaveCount(0);

  await page.getByRole('button', { name: 'Завершить показ' }).click();
  await expect(notice).toBeVisible();
  await expect(undo).toBeVisible();
});

/*
 * A drawer closed in a lesson slides past the edge of the screen and stays mounted, so its
 * scroll and contents survive. The keyboard must not follow it there: Tab used to walk from
 * «Завершить показ» into the folded «Построение» at x < 0 and lose the focus from sight.
 */
test('the keyboard stays on the screen while presentation drawers are closed', async ({ page }) => {
  await enterPresentation(page);
  const tabs = page.locator('.workspace__tabs');
  await expect(tabs.getByRole('button', { name: 'Построение', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(tabs.getByRole('button', { name: 'Задача и решение', exact: true })).toHaveAttribute('aria-expanded', 'false');

  const closed = await tabRoute(page);
  expect(closed.length).toBeGreaterThan(3);
  expect(await stopsOffScreen(page, closed)).toEqual([]);
  expect(closed.filter((stop) => stop.column !== null).map((stop) => stop.label)).toEqual([]);

  // An open drawer is part of the route again, and all of it is on the screen.
  const toggle = tabs.getByRole('button', { name: 'Построение', exact: true });
  await toggle.click();
  await drawerSettled(page.locator('.column--left'));
  const open = await tabRoute(page);
  expect(open.filter((stop) => stop.column === 'left').map((stop) => stop.label))
    .toContain('Скрыть колонку «Построение»');
  expect(await stopsOffScreen(page, open)).toEqual([]);

  // Focus inside a drawer that closes goes back to the button that opened it, not to the page.
  await page.getByRole('button', { name: 'Скрыть колонку «Построение»' }).focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
});
