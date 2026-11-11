import { expect, test } from './fixtures';
import { closeMore, languageSelect, openWalkthrough, openTaskbookTask, walkthroughCard, waitForScene } from './helpers';
import english from '../src/i18n/en.json' with { type: 'json' };

const catalog: Record<string, string> = english;
for (const locale of ['ru', 'en'] as const) {
  test(`a geometric parallelism proof displays its checked supporting relationships in ${locale}`, async ({ page }) => {
    await page.goto('/?lang=ru');
    await waitForScene(page);
    await openTaskbookTask(page, 'Прямоугольный параллелепипед: ребро AA₁ и плоскость DD₁C₁');
    if (locale === 'en') {
      await (await languageSelect(page)).selectOption('en');
      await closeMore(page);
    }
    const label = (source: string) => (locale === 'en' ? catalog[source] : source);
    await openWalkthrough(page);
    const card = walkthroughCard(page);
    await expect(card).toBeVisible();
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await card.getByRole('button', { name: label('Показать первый шаг'), exact: true }).click();
    await expect(card.locator('.steps .step')).toHaveCount(1);
    const step = card.getByTestId('walkthrough-step');
    await expect(step).toHaveAttribute('data-step-stage', 'full');
    await expect
      .poll(async () => (await step.locator('annotation[encoding="application/x-tex"]').allTextContents()).join('\n'))
      .toContain('\\overrightarrow{AA_{1}}\\parallel \\overrightarrow{CC_{1}}');
    await expect
      .poll(async () => (await step.locator('annotation[encoding="application/x-tex"]').allTextContents()).join('\n'))
      .toContain('CC_{1}\\subset DD_{1}C_{1}');
    await expect(step).toContainText('∥');
    await expect(step).toContainText('⊂');
    await expect(card.locator('.answer__value')).toHaveCount(0);
    await card.getByRole('button', { name: label('Показать ответ'), exact: true }).click();
    await expect(card.locator('.answer__value')).toBeVisible();
  });
}
