import { expect, test } from './fixtures';
import {
  ON_EDGE,
  ON_FACE_FREE,
  ON_FACE_SNAPPED,
  SPOT,
  addPointByCoords,
  clickScene,
  closeDisplayMenu,
  copyShareLink,
  displaySwitch,
  faceSpots,
  previewAt,
  findPointSpot,
  openExtraPoints,
  pointDefs,
  sceneSwitch,
  vertexInputs,
  waitForScene,
} from './helpers';

/**
 * Проверяется только то, чего не видно модульным тестам: попадание луча по грани,
 * живая сцена three.js и круг «построил — сохранил — открыл заново».
 * Вся арифметика и редьюсер закрыты тестами в src/.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openExtraPoints(page);
});

test('точка по координатам не становится вершиной и не ломает грани', async ({ page }) => {
  await addPointByCoords(page, '2', '-1', '3/2');

  await expect(pointDefs(page)).toHaveText(['координаты']);
  // Вершин по-прежнему восемь: свободная точка в выпуклую оболочку не попадает.
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

test('щелчок по грани ставит точку с параметрами по четвертям', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);

  await expect(pointDefs(page)).toHaveText([ON_FACE_SNAPPED]);
});

test('точку можно поставить на любой грани, а не только на передних', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();

  // Верхняя грань: у неё обход вершин противоположен передним, и односторонний
  // материал делал её невидимой для луча — щелчки по ней пропадали молча.
  await clickScene(page, SPOT.topFace);
  await expect(pointDefs(page)).toHaveCount(1);

  await clickScene(page, SPOT.rightFace);
  await expect(pointDefs(page)).toHaveCount(2);
});

test('щелчок у ребра ставит точку на ребре, а не на грани', async ({ page }) => {
  // Экранные места вершин ищем по подписям — так же, как в проверках перетаскивания.
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const a = await findPointSpot(page, 'A');
  const b = await findPointSpot(page, 'B');

  await page.getByRole('button', { name: 'Ставить точки' }).click();
  // Пятая часть ребра AB, сдвинутая на пару процентов внутрь грани, чтобы луч наверняка
  // попал. Дальше от середины, чем кажется по экрану: перспектива растягивает ближний конец.
  await clickScene(page, [a[0] + (b[0] - a[0]) * 0.2, a[1] + (b[1] - a[1]) * 0.2 - 0.02]);

  await expect(pointDefs(page).first()).toHaveText(ON_EDGE);
});

test('без граней поверхность не выбирается, а дальнее ребро доступно насквозь', async ({ page }) => {
  // DD₁ проходит за видимыми гранями куба. Запоминаем его экранное положение до
  // перехода в режим точек: координаты берутся по настоящим вершинам, не на глаз.
  await page.getByRole('button', { name: 'Двигать точки' }).click();
  const d = await findPointSpot(page, 'D');
  const d1 = await findPointSpot(page, 'D1');
  const hiddenEdge = [
    d[0] + (d1[0] - d[0]) * 0.3,
    d[1] + (d1[1] - d[1]) * 0.3,
  ] as const;

  await page.getByRole('button', { name: 'Ставить точки' }).click();
  // Места внутри граней выбирает сама сцена: доля от размеров канваса попадала бы
  // то на грань, то на ребро — смотря как поделён центр.
  const onFace = await faceSpots(page);
  await (await displaySwitch(page, 'грани')).click();
  await closeDisplayMenu(page);
  await expect(page.locator('.center-status')).toContainText('Каркас');

  // Пустое место бывшей поверхности больше не создаёт точку на грани. Берём то из
  // них, за которым не оказалось дальнего ребра: сквозная доступность рёбер — предмет
  // отдельной проверки ниже.
  let empty: [number, number] | null = null;
  for (const spot of onFace) {
    if ((await previewAt(page, spot)) === null) {
      empty = spot;
      break;
    }
  }
  expect(empty, 'в каркасе не нашлось пустого места бывшей грани').not.toBeNull();

  await clickScene(page, empty as [number, number]);
  await expect(pointDefs(page)).toHaveCount(0);

  // Та же поверхность больше не заслоняет дальнее ребро.
  await clickScene(page, hiddenEdge);
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(pointDefs(page).first()).toHaveText(ON_EDGE);

  // В режиме построения пустая поверхность также ничего не начинает, а уже
  // доступная точка на дальнем ребре может стать концом отрезка.
  await page.getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, empty as [number, number]);
  await expect(page.locator('.segment-end')).toBeHidden();
  await clickScene(page, hiddenEdge);
  await expect(page.locator('.segment-end')).toBeVisible();
});

test('без привязки точка встаёт ровно туда, куда щёлкнули', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await sceneSwitch(page, 'К характерным точкам').click();
  await clickScene(page, SPOT.faceFree);

  // Приближённые значения вместо дробей — признак того, что округления не было.
  await expect(pointDefs(page).first()).toHaveText(ON_FACE_FREE);
});

test('повторный щелчок по тому же месту не плодит точки', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFree);

  await expect(pointDefs(page)).toHaveCount(1);
});

test('центр выбирается только по настоящей валидированной грани', async ({ page }) => {
  await page.getByLabel('Способ задания точки').selectOption('face-center');
  const faces = page.getByLabel('Грань для центра');
  await expect(faces).toBeVisible();
  const labels = await faces.locator('option').allTextContents();
  expect(labels.some((label) => label.includes('ABCA1'))).toBe(false);
  expect(labels.some((label) => label.includes('пересечение диагоналей'))).toBe(true);
});

test('the incentre of a face is offered with its radius and named as itself', async ({ page }) => {
  await page.getByLabel('Способ задания точки').selectOption('face-incenter');
  const faces = page.getByLabel('Грань для центра');
  // Cube of edge 4: every face is a square, and its inscribed circle has radius 2.
  const labels = await faces.locator('option').allTextContents();
  expect(labels.some((label) => label.includes('r = 2'))).toBe(true);

  await faces.selectOption({ index: 1 });
  await page.getByRole('button', { name: 'Добавить точку' }).click();

  await expect(pointDefs(page).first()).toHaveText(/^центр вписанной окружности грани [A-Z0-9]+$/);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});

test('a face with no inscribed circle says so instead of offering one', async ({ page }) => {
  // Ребро 4×3×5: каждая грань — прямоугольник, в который окружность не вписывается,
  // а описанная около него есть.
  await page.getByLabel('Шаблон многогранника').selectOption('box');
  await page.getByLabel('Способ задания точки').selectOption('face-incenter');

  await expect(page.getByLabel('Грань для центра').locator('option')).toHaveCount(1);
  await expect(page.locator('.derived-form .hint').first()).toContainText('вписать окружность');

  await page.getByLabel('Способ задания точки').selectOption('face-circumcenter');
  await expect(page.getByLabel('Грань для центра').locator('option')).not.toHaveCount(1);
});

test('отрезок от точки на грани до точки, заданной координатами', async ({ page }) => {
  await page.getByRole('button', { name: 'Строить отрезки' }).click();
  await clickScene(page, SPOT.rightFace);

  // Пока второй конец не указан, под сценой предлагают задать его координатами.
  const form = page.locator('.segment-end');
  await expect(form).toBeVisible();
  await expect(page.locator('.center-status')).toContainText('Начало — точка');

  await page.getByLabel('Координата z второго конца отрезка').fill('8');
  await page.getByRole('button', { name: 'провести' }).click();

  await expect(form).toBeHidden();
  const drawn = page.locator('.segment-group').filter({ hasText: 'Построенные' }).getByTestId('segment-row');
  await expect(drawn).toHaveCount(1);
  // Концы: точка на грани и свободная точка — обе дополнительные.
  await expect(pointDefs(page)).toHaveCount(2);
});

test('новый размер ребра применяется сразу и сохраняет точку на грани', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  const before = await pointDefs(page).first().textContent();
  expect(before).toMatch(ON_FACE_SNAPPED);

  // Кнопки «Построить» больше нет — фигура перестраивается на ввод, без подтверждения.
  await page.getByLabel('Длина ребра').fill('6');

  // Точка описана относительно вершин, поэтому переезжает вместе с гранью.
  await expect(pointDefs(page)).toHaveText([before ?? '']);
  // Фигура стала больше: у вершины напротив A теперь координата 6, а не 4.
  const values = await vertexInputs(page).evaluateAll((els) =>
    els.map((el) => (el as HTMLInputElement).value),
  );
  expect(values).toContain('6');
  expect(values).not.toContain('4');
});

test('смена заготовки спрашивает, прежде чем стереть построенное', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(1);

  await page.getByLabel('Шаблон многогранника').selectOption('pyramid');
  const dialog = page.getByRole('dialog', { name: 'Это другая фигура' });
  await expect(dialog).toBeVisible();

  // Передумали — фигура и точка на месте.
  await dialog.getByRole('button', { name: 'Оставить как есть' }).click();
  await expect(pointDefs(page)).toHaveCount(1);
  await expect(page.locator('.coords tbody tr')).toHaveCount(8);

  await page.getByLabel('Шаблон многогранника').selectOption('pyramid');
  await page.getByRole('button', { name: 'Собрать заново' }).click();
  await expect(pointDefs(page)).toHaveCount(0);
  await expect(page.locator('.coords tbody tr')).toHaveCount(5);
});

test('«Новая задача» оставляет предыдущую работу в recovery', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  await expect(pointDefs(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Новая задача' }).click();
  const confirmShare = page.getByRole('button', { name: 'Открыть сцену' });
  if (await confirmShare.isVisible()) await confirmShare.click();
  await expect(pointDefs(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Задачи', exact: true }).click();
  await page.getByRole('button', { name: 'Недавние замены' }).click();
  await page.getByRole('button', { name: 'Вернуть предыдущую работу' }).click();
  const confirmRecovery = page.getByRole('button', { name: 'Открыть сцену' });
  if (await confirmRecovery.isVisible()) await confirmRecovery.click();
  await expect(pointDefs(page)).toHaveCount(1);
});

test('ссылка восстанавливает точки на гранях и построенный отрезок', async ({ page }) => {
  await page.getByRole('button', { name: 'Ставить точки' }).click();
  await clickScene(page, SPOT.faceFree);
  await clickScene(page, SPOT.faceFreeOther);
  const before = await pointDefs(page).allTextContents();
  expect(before).toHaveLength(2);

  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const originalUrl = page.url();
  const url = await copyShareLink(page);
  // Адрес рабочей вкладки ссылка не трогает.
  expect(page.url()).toBe(originalUrl);
  expect(url).toContain('#s=');

  await page.goto(url);
  expect(page.url()).toContain('#s=');
  const sharedFormat = await page.evaluate(() => {
    const token = location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
    const padded = token + '='.repeat((4 - (token.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return (JSON.parse(new TextDecoder().decode(bytes)) as { format?: string }).format;
  });
  expect(sharedFormat).toBe('stereometry-document');
  const linkDialog = page.getByRole('dialog', { name: 'Открыть задачу из ссылки?' });
  await expect(linkDialog).toBeVisible();
  await linkDialog.getByRole('button', { name: 'Открыть', exact: true }).click();
  await expect(linkDialog).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
  await waitForScene(page);
  await openExtraPoints(page);

  await expect(pointDefs(page)).toHaveText(before);
  await expect(page.locator('.coords__error')).toHaveCount(0);
});
