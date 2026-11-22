import { expect, test } from './fixtures';
import { openFigureEditor, openFigureRoute, waitForScene, waitForStoredWork } from './helpers';

test('a teacher sizes a square pyramid from the perpendicular section area and resumes those givens', async ({ page }) => {
  await page.goto('/?lang=ru');
  await waitForScene(page);
  await openFigureEditor(page);
  await page.getByLabel('Заготовка фигуры').selectOption('pyramid');
  const sides = page.getByLabel('Сторон в основании', { exact: true });
  const apexGiven = page.getByLabel('Вершина задана', { exact: true });
  const sectionMode = apexGiven.locator('option[value="perpendicular-section-area"]');
  await sides.selectOption('3');
  await expect(sectionMode).toHaveCount(0);
  await sides.selectOption('4');
  await expect(sectionMode).toHaveText('площадью перпендикулярного сечения');
  await apexGiven.selectOption('perpendicular-section-area');
  await page.getByLabel('Единица длины', { exact: true }).selectOption('unit:cm');
  await page.getByLabel('Сторона основания, см', { exact: true }).fill('1');
  const area = page.getByLabel('Площадь сечения через центр основания перпендикулярно ребру SC, см²', { exact: true });
  const invalidArea = page
    .getByRole('tabpanel', { name: 'Построение', exact: true })
    .getByText('Площадь этого сечения должна быть меньше половины площади основания.', { exact: true });
  await expect(invalidArea).toBeVisible();
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('4');
  await area.fill('sqrt(2)/3');
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('2');
  await expect(invalidArea).toHaveCount(0);
  await expect(page.getByLabel('Высота, см', { exact: true })).toHaveCount(0);

  await openFigureRoute(page, 'overview');
  await expect(page.locator('.figure-summary__facts')).toContainText('площадь сечения через центр основания перпендикулярно ребру SC');
  await expect(page.locator('.figure-summary__facts')).toContainText('см²');
  await expect(page.locator('.figure-summary__facts')).not.toContainText(/8\s*:\s*1/);
  await waitForStoredWork(page);
  await page.reload();
  await waitForScene(page, false, ['A', 'B', 'C', 'D', 'S']);
  await openFigureEditor(page);
  await expect(apexGiven).toHaveValue('perpendicular-section-area');
  await expect(area).toHaveValue('sqrt(2)/3');
  await expect(page.getByLabel('z вершины S', { exact: true })).toHaveValue('2');
});
