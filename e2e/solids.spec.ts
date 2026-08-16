import { expect, test } from './fixtures';
import { canvas, clickScene, copyShareLink, waitForScene } from './helpers';

/**
 * Круглые тела: цилиндр, конус и шар.
 *
 * Само тело живёт в WebGL, и проверить пиксели нечем. Проверяется то, что видно
 * снаружи: заготовка строит тело, а не пустую сцену; тело, собранное из точек сцены,
 * называет себя своим определением; вписанный шар не жалуется; и всё это переживает
 * ссылку.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

async function openSection(page: import('@playwright/test').Page, name: string): Promise<void> {
  const toggle = page.getByRole('button', { name, exact: true });
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

test('заготовка конуса даёт тело и ни одной вершины', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cone');

  await openSection(page, 'Круглые тела');
  await expect(page.getByTestId('body-def')).toHaveText([
    'конус с вершиной S и основанием O, радиус 2',
  ]);
  // Вершин у конуса нет, и площадка не выдумывает их ради непустой оболочки.
  await expect(page.locator('.coords tbody tr')).toHaveCount(0);
  await expect(page.locator('.point-list__error').filter({ hasText: /./ })).toHaveCount(0);
});

test('шар строится по точке сцены и остаётся вписанным при смене размера', async ({ page }) => {
  await openSection(page, 'Дополнительные точки');
  await page.getByLabel('Способ задания точки').selectOption('coords');
  for (const [axis, value] of [['x', '2'], ['y', '2'], ['z', '2']] as const) {
    await page.getByLabel(`Координата ${axis} новой точки`).fill(value);
  }
  await page.getByRole('button', { name: 'Добавить точку' }).click();

  await openSection(page, 'Круглые тела');
  await page.getByLabel('Вид круглого тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Способ задания радиуса').selectOption('to-point');
  await page.getByLabel('Точка на поверхности').selectOption({ label: 'A' });
  await page.getByRole('button', { name: 'Построить тело' }).click();

  await expect(page.getByTestId('body-def')).toHaveText(['шар с центром M, радиус MA']);
  await expect(page.locator('.point-list__error').filter({ hasText: /./ })).toHaveCount(0);

  // Радиус — определение, а не число: у куба вдвое больше он тоже становится вдвое больше,
  // и описанный шар остаётся описанным.
  await page.getByLabel('Длина ребра').fill('8');
  await expect(page.getByTestId('body-def')).toHaveText(['шар с центром M, радиус MA']);
  await expect(page.locator('.point-list__error').filter({ hasText: /./ })).toHaveCount(0);
});

test('шар внутри куба закрыт им и на сцене, и на выносном чертеже', async ({ page }) => {
  await openSection(page, 'Дополнительные точки');
  await page.getByLabel('Способ задания точки').selectOption('coords');
  for (const [axis, value] of [['x', '2'], ['y', '2'], ['z', '2']] as const) {
    await page.getByLabel(`Координата ${axis} новой точки`).fill(value);
  }
  await page.getByRole('button', { name: 'Добавить точку' }).click();

  await openSection(page, 'Круглые тела');
  await page.getByLabel('Вид круглого тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Радиус тела').fill('2');
  await page.getByRole('button', { name: 'Построить тело' }).click();

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  await expect(page.getByTestId('projection-body')).toHaveCount(1);
  // Шар внутри тела: его очерк закрыт гранями куба, а закрытое рисуется пунктиром.
  await expect(page.getByTestId('projection-body-hidden')).toHaveCount(1);
  await expect(page.getByTestId('projection-body-arc')).toHaveCount(0);
});

test('выносной чертёж круглого тела называет настоящую причину', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cylinder');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();

  // Не «нужен замкнутый выпуклый многогранник»: у цилиндра его нет и быть не должно.
  await expect(page.locator('.proj-panel')).toContainText('Выносной чертёж круглого тела пока не строится');

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.locator('.net-panel')).toContainText('Развёртка круглого тела пока не строится');
});

test('условие сцены с телом начинается с самого тела', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cone');

  // Не «фигура не задана»: фигура задана, она просто не многогранник.
  const statement = page.locator('.statement-editor');
  await expect(statement).toContainText('конус с вершиной S');
  await expect(statement).not.toContainText('фигура не задана');
});

test('щелчок по телу вставляет его в условие', async ({ page }) => {
  // Куб с вписанным шаром: стартовое условие говорит про многогранник и шара не
  // называет — значит появившийся текст может прийти только от щелчка.
  await openSection(page, 'Дополнительные точки');
  await page.getByLabel('Способ задания точки').selectOption('coords');
  for (const [axis, value] of [['x', '2'], ['y', '2'], ['z', '2']] as const) {
    await page.getByLabel(`Координата ${axis} новой точки`).fill(value);
  }
  await page.getByRole('button', { name: 'Добавить точку' }).click();
  await openSection(page, 'Круглые тела');
  await page.getByLabel('Вид круглого тела').selectOption('sphere');
  await page.getByLabel('Центр').selectOption({ label: 'M' });
  await page.getByLabel('Радиус тела').fill('2');
  await page.getByRole('button', { name: 'Построить тело' }).click();

  const statement = page.locator('.statement-editor');
  await expect(statement).not.toContainText('шар с центром M');

  await page.getByRole('button', { name: 'Вставить объект' }).click();
  await page.getByRole('button', { name: /на чертеже/ }).first().click();
  await clickScene(page, [0.5, 0.5]);

  await expect(statement).toContainText('шар с центром M');
});

test('тело переживает ссылку', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cylinder');
  await openSection(page, 'Круглые тела');
  const before = await page.getByTestId('body-def').allTextContents();

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const url = await copyShareLink(page);
  await page.goto(url);
  const dialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  // Не `waitForScene`: он ждёт восемь вершин стартового куба, а у цилиндра их нет вовсе.
  await expect(canvas(page)).toBeVisible();

  await openSection(page, 'Круглые тела');
  await expect(page.getByTestId('body-def')).toHaveText(before);
});
