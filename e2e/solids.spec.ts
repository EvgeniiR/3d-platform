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

test('выносной чертёж строится по самому телу: поперёк оси и вдоль неё', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cylinder');
  await page.getByRole('button', { name: 'Проекция', exact: true }).click();

  // База у тела своя: грани и вершины у него нет, а два вида — есть.
  const base = page.locator('.proj-panel select').first();
  await expect(base.locator('option')).toHaveText([
    'цилиндр OO₁ радиуса 2: поперёк оси',
    'цилиндр OO₁ радиуса 2: вдоль оси',
  ]);
  // Поперёк оси цилиндр — прямоугольник: две образующие и два основания с ребра.
  await expect(page.getByTestId('projection-body')).toHaveCount(1);
  await expect(page.locator('.proj-empty')).toHaveCount(0);

  // Развёртка цилиндра — прямоугольник и два основания, а не отказ.
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-solid-rect')).toHaveCount(1);
  await expect(page.getByTestId('net-solid-circle')).toHaveCount(2);
  await expect(page.locator('.net-empty')).toHaveCount(0);
});

test('a round-solid net pairs conventional symbols with exact values', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cylinder');
  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();

  await expect(page.getByTestId('net-solid-measure')).toHaveText([
    '2πr = 4π',
    'h = 5',
  ]);
});

test('surface points can be created on the projection and the net', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cylinder');
  await openSection(page, 'Дополнительные точки');
  await page.getByRole('button', { name: 'Ставить точки' }).click();

  await page.getByRole('button', { name: 'Проекция', exact: true }).click();
  const projected = page.getByTestId('projection-body');
  const projectionBox = await projected.boundingBox();
  if (!projectionBox) throw new Error('The projected cylinder is not visible');
  await page.mouse.click(projectionBox.x + projectionBox.width * 0.6, projectionBox.y + projectionBox.height * 0.5);
  // O and O1 are template anchors; the third entry is the new dependent surface point.
  await expect(page.getByTestId('point-def')).toHaveCount(3);
  await expect(page.getByTestId('point-def').filter({ hasText: 'боковой поверхности' })).toHaveCount(1);

  await page.getByRole('button', { name: 'Развёртка', exact: true }).click();
  await expect(page.getByTestId('net-point')).toHaveCount(1);
  const rect = page.getByTestId('net-solid-rect');
  const netBox = await rect.boundingBox();
  if (!netBox) throw new Error('The cylinder net is not visible');
  await page.mouse.click(netBox.x + netBox.width * 0.25, netBox.y + netBox.height * 0.65);
  await expect(page.getByTestId('point-def')).toHaveCount(4);
  await expect(page.getByTestId('net-point')).toHaveCount(2);
});

test('volume and total surface area solve the selected round solid', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cone');
  await page.getByLabel('Тип задачи').selectOption('solid-volume');
  await page.getByLabel('Круглое тело').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toContainText('20,944');

  await page.getByRole('button', { name: 'Изменить' }).click();
  await page.getByLabel('Тип задачи').selectOption('solid-surface-area');
  const confirm = page.getByRole('dialog', { name: 'Изменить тип задачи?' });
  await confirm.getByRole('button', { name: 'Создать новый шаблон' }).click();
  await page.getByLabel('Круглое тело').selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.answer__value')).toContainText('46,4024');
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
  await page.getByRole('button', { name: 'Выбрать на фигуре', exact: true }).click();
  await expect(page.getByText(/Выберите на чертеже.*круглое тело/)).toBeVisible();
  // Stay away from centre M: point references intentionally have priority over bodies.
  await clickScene(page, [0.5, 0.38]);

  await expect(page.locator('.statement-token--body')).toHaveCount(1);
  await expect(statement).toContainText('шар с центром M');
});

test('сечение цилиндра плоскостью даёт круг с π в ответе', async ({ page }) => {
  await page.getByLabel('Шаблон многогранника').selectOption('cylinder');

  await openSection(page, 'Дополнительные точки');
  for (const [x, y] of [['3', '0'], ['0', '3'], ['-3', '0']] as const) {
    await page.getByLabel('Способ задания точки').selectOption('coords');
    await page.getByLabel('Координата x новой точки').fill(x);
    await page.getByLabel('Координата y новой точки').fill(y);
    await page.getByLabel('Координата z новой точки').fill('2');
    await page.getByRole('button', { name: 'Добавить точку' }).click();
  }

  await page.getByLabel('Тип задачи').selectOption('section');
  await page.getByLabel('Что сечём').selectOption({ index: 1 });
  for (const name of ['M', 'N', 'K']) {
    await page.getByLabel('Добавить точку: Секущая плоскость').selectOption({ label: name });
  }
  await page.getByRole('button', { name: 'Решить' }).click();
  await page.getByRole('button', { name: 'Показать ответ' }).click();

  // Круг радиуса 2: πR² = 4π. π остаётся в ответе, десятичное приближение — рядом.
  await expect(page.locator('.answer__value')).toContainText('12,5664');
  await expect(page.locator('.column--right')).toContainText('Сечение цилиндра перпендикулярно оси');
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
