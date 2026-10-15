import { expect, test } from './fixtures';
import type { Locator, Page } from '@playwright/test';
import { openTaskFields, waitForScene, SHOWN_NAME_PATTERN } from './helpers';

/**
 * The point picker (“+ point”) printed the stored ASCII name (`A1`) while every
 * other list beside it — the chips of the same slot, the construction panel's own
 * lists — already prints the display form (`A₁`). The default cube's top face
 * (A, B, C, D) has no subscript to get wrong, which is how the earlier tests that pick
 * from it (`statement.spec.ts`) never caught this: the sweep below reaches the indexed
 * bottom vertices too.
 */
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await waitForScene(page);
  await openTaskFields(page);
});

const namePattern = new RegExp(`^${SHOWN_NAME_PATTERN}$`);
const pickerFor = (page: Page, label: string): Locator => page.getByLabel(`Добавить точку: ${label}`);

/** Every option but the leading placeholder is a point name, read straight from the DOM. */
async function nameOptions(picker: Locator): Promise<{ value: string; text: string }[]> {
  const options = await picker.locator('option').all();
  const withValues = await Promise.all(
    options.map(async (option) => ({
      value: (await option.getAttribute('value')) ?? '',
      text: ((await option.textContent()) ?? '').trim(),
    })),
  );
  return withValues.filter((option) => option.value !== '');
}

for (const label of ['Первая прямая', 'Вторая прямая']) {
  test(`«${label}»: the picker's options read like the chips they become`, async ({ page }) => {
    const picker = pickerFor(page, label);
    await expect(picker).toBeVisible();

    // Sweep every option, not the first lucky one: the cube offers eight vertices and
    // half of them are subscripted.
    const options = await nameOptions(picker);
    expect(options.length).toBeGreaterThanOrEqual(8);
    for (const option of options) expect(option.text, `option for ${option.value}`).toMatch(namePattern);

    // The sweep must actually reach a subscripted vertex, or the check above would be
    // vacuously true on an all-ASCII default scene.
    const subscripted = options.find((option) => /[₀₁₂₃₄₅₆₇₈₉]/.test(option.text));
    expect(subscripted, 'no subscripted vertex among the options — the sweep proves nothing').toBeDefined();

    // The option text is exactly what the resulting chip then shows — the two views of
    // one slot must never disagree.
    await picker.selectOption(subscripted!.value);
    const slot = page.locator('.slot').filter({ has: page.getByText(label, { exact: true }) });
    const chip = slot.locator('.chip').last();
    const chipName = await chip.evaluate((element) => element.childNodes[0]?.textContent?.trim() ?? '');
    expect(chipName).toBe(subscripted!.text);
  });
}
