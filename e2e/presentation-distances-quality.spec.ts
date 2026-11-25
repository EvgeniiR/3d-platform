import { expect, test } from './fixtures';
import { dragDiagramHandle, expectDiagramCaptionsToFit, press } from './presentationHelpers';

test('takes the opening attempt straight to fixing Q and keeps the point and plane independent', async ({ page }) => {
  await page.goto('/?lang=en&low=0#presentation=distances');
  const title = page.locator('.present__title');
  const next = page.locator('.present__button--next');
  const grips = page.locator('.present__diagram-handle');
  const answer = page.locator('.present__answer');

  await expect(title).toHaveAttribute('data-step', 'open');
  await press(next);
  await expect(title).toHaveAttribute('data-rest', 'true');
  await expect(answer).toHaveText('Lines a and b are skew: no plane contains both. Move P along a and Q along b. How can you shorten PQ?');
  await expect(grips).toHaveCount(2);
  const reading = page.locator('[data-row="chosen"] .present__diagram-reading');
  const length = await reading.innerText();
  await dragDiagramHandle(page, grips.first(), 68, 0);
  await expect(reading).not.toHaveText(length);
  await press(next);
  await expect(title).toHaveAttribute('data-step', 'fixed-q');
  await expect(title).toHaveAttribute('data-holding', 'true');
  await expect(page.locator('.present__question')).toContainText('If Q stays fixed');
  await expect(answer).toHaveText('Fix Q in the position shown. Discuss how to find the point on line a closest to Q.');
  await expect(grips).toHaveCount(0);

  await press(page.locator('.present__parts').getByRole('button', { name: 'A point and a plane', exact: true }));
  await expect(title).toHaveAttribute('data-step', 'plane-foot');
  await expect(answer).toBeEmpty();
  const marks = page.locator('.present__diagram-annotations');
  await expect(marks.getByText('S', { exact: true })).toBeVisible();
  await expect(marks.getByText('H', { exact: true })).toHaveCount(0);
  await press(next);
  await expect(title).toHaveAttribute('data-holding', 'true');
  await expectDiagramCaptionsToFit(page);
});

test('compares the auxiliary planes and follows the same projection in all three views', async ({ page }) => {
  test.setTimeout(Math.max(test.info().timeout, 70_000));
  await page.goto('/?lang=ru&low=0#presentation=distances');
  const title = page.locator('.present__title');
  const next = page.locator('.present__button--next');
  const annotations = page.locator('.present__diagram-annotations');
  const mark = (name: string) => annotations.getByText(name, { exact: true });
  const reading = (row: string) => page.locator(`[data-row="${row}"] .present__diagram-reading`);
  const holding = async (id: string) => {
    await expect(title).toHaveAttribute('data-step', id);
    await expect(title).toHaveAttribute('data-holding', 'true');
  };
  const rest = async (id: string) => {
    await expect(title).toHaveAttribute('data-step', id);
    await expect(title).toHaveAttribute('data-rest', 'true');
  };

  await press(page.locator('.present__parts').getByRole('button', { name: 'Общий перпендикуляр', exact: true }));
  await expect(title).toHaveAttribute('data-step', 'plane-through-a');
  await expect(mark('β')).toBeVisible();
  await expect(page.locator('.present__answer')).toBeEmpty();
  await press(next);
  await holding('plane-through-a');
  const inclined = page.getByRole('button', { name: 'Наклонная β', exact: true });
  const throughC = page.getByRole('button', { name: 'Через прямую c', exact: true });
  for (const choice of [inclined, throughC]) {
    await expect(choice).toBeVisible();
    const bounds = (await choice.boundingBox())!;
    expect(Math.min(bounds.width, bounds.height)).toBeGreaterThanOrEqual(40);
  }
  const differentHeight = await reading('distanceC').innerText();
  await expect(reading('distanceD')).not.toHaveText(differentHeight);
  await press(throughC);
  await expect(mark('α')).toBeVisible();
  await expect(reading('distanceC')).toHaveText('3 см');
  await expect(reading('distanceD')).toHaveText('3 см');
  await holding('plane-through-a');
  await press(inclined);
  await expect(reading('distanceC')).toHaveText(differentHeight);
  await press(next);
  await expect(page.locator('.present__answer')).toContainText('Какие две пересекающиеся прямые');
  await holding('plane-through-a');
  await expect(next).toHaveText('Проверить');
  await expect(mark('c')).toBeVisible();
  await press(next);
  await rest('plane-through-a');
  await expect(mark('α')).toBeVisible();
  await expect(throughC).toBeHidden();
  await expectDiagramCaptionsToFit(page);

  await press(next);
  await holding('project-b');
  await expect(mark('b′')).toHaveCount(0);
  await press(next);
  await rest('project-b');
  await expect(mark('b′')).toBeVisible();
  await expect(mark('Плоскость через b и b′')).toBeVisible();
  await expectDiagramCaptionsToFit(page);

  await press(next);
  await holding('construct');
  await expect(mark('В плоскости α')).toBeVisible();
  await expect(mark('b′')).toHaveCount(2);
  await expect(mark('M')).toHaveCount(0);
  await expect(mark('N')).toHaveCount(0);
  await press(next);
  await rest('construct');
  await expect(mark('M')).toHaveCount(2);
  await expect(mark('N')).toHaveCount(0);
  await expect(page.locator('.present__answer')).toContainText('Они не параллельны');
  await expectDiagramCaptionsToFit(page);

  await press(next);
  await holding('common-perpendicular');
  await expect(mark('M')).toHaveCount(2);
  await expect(mark('N')).toHaveCount(0);
  await press(next);
  await rest('common-perpendicular');
  await expect(mark('N')).toBeVisible();
  await expect(page.locator('.present__answer')).toContainText('MN ⟂ b');
  await expectDiagramCaptionsToFit(page);

  await press(next);
  await rest('minimum');
  await expect(mark('Треугольник PQQ′')).toBeVisible();
  await expect(reading('height')).toHaveText('3 см');
  const projection = await reading('shadow').innerText();
  const grips = page.locator('.present__diagram-handle');
  await expect(grips).toHaveCount(2);
  await dragDiagramHandle(page, grips.nth(1), -64, 24);
  await expect(reading('shadow')).not.toHaveText(projection);
  await expect(reading('height')).toHaveText('3 см');
  await expect(reading('bound')).toHaveText('3 см');
  const headingBox = (await mark('В плоскости α').boundingBox())!;
  const projectionLineBox = (await mark('b′').last().boundingBox())!;
  expect(projectionLineBox.y - (headingBox.y + headingBox.height)).toBeGreaterThan(8);
  const identity = reading('identity');
  await expect(identity).toHaveText('PQ² = MN² + PQ′²');
  const identityFits = await identity.evaluate((reading) => {
    const box = reading.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(reading);
    return [...range.getClientRects()].every((line) => line.right <= box.right + 1 && line.left >= box.left - 1);
  });
  expect(identityFits).toBe(true);
});
