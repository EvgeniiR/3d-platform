import { openTaskFields } from './helpers';
import { expect, test } from './fixtures';
import { openTaskField, taskFieldToken, waitForScene, SHOWN_NAME_PATTERN } from './helpers';

/** Indexed point names read identically in the actual field picker and the linked field token. */
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
});

const namePattern = new RegExp(`^${SHOWN_NAME_PATTERN}$`);

for (const label of ['Первая прямая', 'Вторая прямая']) {
  test(`«${label}»: the picker's options read like the chips they become`, async ({ page }) => {
    const picker = await openTaskField(page, label);
    const points = picker.locator('.question-operand-picker').getByRole('button', { name: /^Точка / });
    const options = (await points.allTextContents()).map((text) => text.replace(/^Точка /, '').trim());
    // Sweep all vertices, including the indexed bottom face, rather than an all-ASCII sample.
    expect(options.length).toBeGreaterThanOrEqual(8);
    for (const name of options) expect(name).toMatch(namePattern);
    const subscripted = options.find((name) => /[₀₁₂₃₄₅₆₇₈₉]/.test(name));
    expect(subscripted, 'no subscripted vertex among the options — the sweep proves nothing').toBeDefined();
    await points.filter({ hasText: `Точка ${subscripted!}` }).click();
    await openTaskFields(page);
    await expect(picker.locator('.slot__chips .chip')).toContainText(subscripted!);
    await expect(taskFieldToken(page, label)).toHaveText(label.toLocaleLowerCase('ru-RU'));
  });
}
